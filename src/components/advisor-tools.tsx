import { useEffect, useState } from "react";
import type { Device } from "@/data/devices";
import { feedback, reasons } from "@/lib/feedback";
import { InputError } from "@/lib/validation";

const storageKey = "cukwise:devices";
export function RegularDevices({
  directory,
  selected,
  apply,
}: {
  directory: Device[];
  selected: string[];
  apply: (ids: string[]) => void;
}) {
  const [saved, setSaved] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey) || "[]");
      if (!Array.isArray(ids) || ids.length > 4 || !ids.every((id) => typeof id === "string"))
        throw new Error();
      setSaved(ids);
    } catch {
      setMessage("无法读取常用设备，仍可直接查询。");
    }
  }, []);
  function save(ids: string[]) {
    try {
      if (ids.length) localStorage.setItem(storageKey, JSON.stringify(ids));
      else localStorage.removeItem(storageKey);
      setSaved(ids);
      setMessage(ids.length ? "已保存在本机。" : "已移除全部常用设备。");
    } catch {
      setMessage("浏览器无法保存，请检查本地存储权限。");
    }
  }
  return (
    <details className="regular-devices">
      <summary>常用设备{saved.length ? ` · ${saved.length}` : ""}</summary>
      <p>
        只在此浏览器保存一组设备，不保存对话。使用后会替换本次设备，其他条件保留。启用 AI
        后提交会发送已选设备。
      </p>
      {saved.map((id, index) => (
        <div className="submit-line" key={index}>
          <select
            aria-label={`常用设备 ${index + 1}`}
            value={id}
            onChange={(event) => save(saved.map((old, i) => (i === index ? event.target.value : old)))}
          >
            {!directory.some((d) => d.id === id) && <option value={id}>暂不可用</option>}
            {directory.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="text-button"
            onClick={() => save(saved.filter((_, i) => i !== index))}
          >
            移除常用设备 {index + 1}
          </button>
        </div>
      ))}
      <div className="prompt-list">
        {saved.length > 0 && (
          <button
            type="button"
            disabled={saved.some((id) => !directory.some((d) => d.id === id))}
            onClick={() => apply([...saved])}
          >
            使用这组设备
          </button>
        )}
        {selected.length > 0 ? (
          <button type="button" onClick={() => save(selected)}>
            {saved.length ? "用当前设备替换常用设备" : "保存当前设备"}
          </button>
        ) : (
          <p>先输入设备并查询，再在这里保存。</p>
        )}
      </div>
      <p role="status">{message}</p>
    </details>
  );
}

export function Feedback({ origin, missing = false }: { origin: string; missing?: boolean }) {
  const [kind, setKind] = useState<keyof typeof reasons>("有用");
  const [detail, setDetail] = useState("");
  const [id, setId] = useState("");
  const [status, setStatus] = useState("");
  const pending = status === "正在提交…",
    sent = status === "已收到反馈。";
  return (
    <details className="feedback">
      <summary>{missing ? "没找到设备？提交型号" : "这些结果有用吗？"}</summary>
      <p>
        {missing
          ? "只向瓦选提交手填的公开设备型号，请勿填写序列号或个人信息。"
          : "只向瓦选提交评价和下方原因。"}
        附随机编号防止重复，不发对话或设备清单，不调用模型。
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending || sent) return;
          try {
            const nonce = id || crypto.randomUUID();
            const body = feedback({ id: nonce, kind: missing ? "缺设备" : kind, detail });
            setId(nonce);
            setStatus("正在提交…");
            const response = await fetch(`${origin}/feedback`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
              credentials: "omit",
              redirect: "error",
              referrerPolicy: "no-referrer",
              signal: AbortSignal.timeout(8000),
            });
            if (!response.ok) throw new Error();
            setStatus("已收到反馈。");
          } catch (error) {
            setStatus(
              error instanceof InputError ? error.message : "未能确认提交。请稍后重试，重复提交只记录一次。",
            );
          }
        }}
      >
        <fieldset
          disabled={pending || sent}
          onChange={() => {
            setId("");
            setStatus("");
          }}
        >
          {missing ? (
            <label>
              公开设备型号
              <input
                required
                value={detail}
                maxLength={48}
                placeholder="例如 Pixel 9"
                onChange={(e) => setDetail(e.target.value)}
              />
            </label>
          ) : (
            <>
              <label>
                评价
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as keyof typeof reasons);
                    setDetail("");
                  }}
                >
                  <option>有用</option>
                  <option>无用</option>
                </select>
              </label>
              <label>
                主要原因
                <select required value={detail} onChange={(e) => setDetail(e.target.value)}>
                  <option value="">请选择</option>
                  {reasons[kind].map((reason) => (
                    <option key={reason}>{reason}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button type="submit" className="button">
            {missing ? "自愿提交型号" : "提交评价"}
          </button>
        </fieldset>
        <p role="status">{status}</p>
      </form>
    </details>
  );
}

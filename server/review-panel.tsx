import { useState } from "react";
import type { PanelProps } from "./editor";
import { extractReadings } from "../src/lib/extract";
import { InputError } from "../src/lib/validation";

export function ReviewPanel({ state, busy, status, change, request, leave }: PanelProps) {
  const { products, outputs } = state.library;
  const [id, setId] = useState("");
  const [rows, setRows] = useState<ReturnType<typeof extractReadings>>([]);
  const [error, setError] = useState("");
  const [reviewId, setReviewId] = useState<number>();
  const [index, setIndex] = useState(0);
  const product = products.find((p) => p.id === id);
  const item = state.queue.find((r) => r.id === reviewId);
  const current = item ?? rows[index];
  return (
    <>
      <p>只补充已收录型号的常规单口固定 PD 档。多口、低压、私有协议或版本冲突请在资料管理核实。</p>
      <form
        onChange={change}
        onSubmit={(e) => {
          e.preventDefault();
          if (!product || !current) return;
          const data = new FormData(e.currentTarget);
          void request(
            "review",
            {
              action: item ? "通过" : "送审",
              revision: state.revision,
              id: item?.id,
              productId: product.id,
              model: product.model,
              port: data.get("port"),
              volts: Number(data.get("volts")),
              amps: Number(data.get("amps")),
              source: data.get("source"),
              note: data.get("note"),
              confirmed: data.has("confirmed"),
            },
            item ? "已审核入库，前台刷新后生效。" : "已加入待审队列，尚未公开。",
          );
        }}
      >
        <fieldset disabled={busy}>
          {!item ? (
            <>
              <label>
                核对产品版本
                <select
                  value={id}
                  required
                  onChange={(e) => {
                    setId(e.target.value);
                    setRows([]);
                    setIndex(0);
                  }}
                >
                  <option value="">选择确切版本</option>
                  {products
                    .filter((p) => outputs[p.id]?.single.some((x) => x.pd))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.model} · {p.name} · {p.id}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                公开资料或已获授权的转写文本
                <textarea rows={4} maxLength={32000} placeholder="格式示例　型号 USB-C1 固定 PD 15 V / 2 A" />
              </label>
              <p>
                仅在浏览器提取，不上传原文，不调用模型。每句写明型号和端口，仅提交下方选中的一条。请先人工核对原文和单位。
              </p>
              <button
                type="button"
                disabled={!product}
                onClick={(e) => {
                  setError("");
                  setRows([]);
                  setIndex(0);
                  try {
                    setRows(
                      extractReadings(e.currentTarget.form!.querySelector("textarea")!.value, product!),
                    );
                  } catch (err) {
                    setError(err instanceof InputError ? err.message : "提取失败，请检查文本。");
                  }
                }}
              >
                本地提取候选
              </button>
              {rows.length > 0 && (
                <label>
                  选择档位
                  <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
                    {rows.map((r, i) => (
                      <option key={i} value={i}>
                        {r.port} · {r.volts} V / {r.amps} A
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  if (leave()) {
                    setReviewId(undefined);
                    setRows([]);
                  }
                }}
              >
                ← 返回提取
              </button>
              <h2>
                审核 {item.model} · {product?.name}
              </h2>
              <p>
                版本 {item.productId} · 原候选 {item.port} {item.volts} V / {item.amps} A
              </p>
              <a href={item.source} target="_blank" rel="noreferrer">
                查阅原始来源 ↗
              </a>
            </>
          )}
          {current && (
            <div key={item?.id ?? `new-${index}`}>
              <div className="pair">
                <label>
                  端口编号
                  <input name="port" required defaultValue={current.port} />
                </label>
                <label>
                  固定电压 V<input name="volts" type="number" required defaultValue={current.volts} />
                </label>
                <label>
                  电流 A<input name="amps" type="number" step="any" required defaultValue={current.amps} />
                </label>
              </div>
              <label>
                公开证据链接
                <input name="source" type="url" required defaultValue={item?.source} placeholder="https://" />
              </label>
              <label>
                证据位置与适用条件
                <input
                  name="note"
                  required
                  maxLength={200}
                  defaultValue={item?.note}
                  placeholder="图号或时间码、输入电压、测试模式"
                />
              </label>
              {item && (
                <label className="check">
                  <input type="checkbox" required name="confirmed" />
                  已核实具体版本、单口固定档与来源，批准公开
                </label>
              )}
              <div className="actions">
                <button className="primary">{item ? "按核实值入库" : "提交待审"}</button>
                {item && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      confirm("驳回这条候选？不会更改公开资料。") &&
                      request(
                        "review",
                        { action: "驳回", id: item.id, revision: state.revision },
                        "已驳回，公开资料未变。",
                      )
                    }
                  >
                    驳回候选
                  </button>
                )}
              </div>
            </div>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {status}
      </form>
      <h2>审核队列</h2>
      <p>待审优先，最多显示最近 200 条。驳回后可按正确版本重新提取。</p>
      <section>
        {state.queue.map((r) => (
          <button
            className="item"
            key={r.id}
            disabled={busy || r.status !== "待审"}
            onClick={() => {
              if (!leave()) return;
              setId(r.productId);
              setReviewId(r.id);
              setError("");
              window.scrollTo(0, 0);
            }}
          >
            <span>
              {r.model} · {r.port} · {r.volts} V / {r.amps} A
              <small>
                {r.productId} · {r.note}
              </small>
            </span>
            <span>{r.status}</span>
          </button>
        ))}
        {!state.queue.length && <p className="empty">暂无候选。</p>}
      </section>
    </>
  );
}

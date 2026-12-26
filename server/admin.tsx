import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { createRoot } from "react-dom/client";
import { ArrowLeft, LogOut, Search, ChevronRight } from "lucide-react";
import { matchesQuery } from "../src/lib/search";
import { money } from "../src/lib/domain";
import { centsFromInput, InputError } from "../src/lib/validation";
import type { AdminState } from "./store";
import { LibraryPanel } from "./editor";
import { ReviewPanel } from "./review-panel";
import { Monitor } from "./monitor";
import "./admin.css";

type Row = AdminState["products"][number];
const version = (p: Row) => `${p.brand} · ${p.model || p.id} · ${p.edition ? "限定版" : "标准款"}`;
function App() {
  const [state, setState] = useState<AdminState | null>(null);
  const [page, setPage] = useState("prices");
  const [panelVersion, setPanelVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("keep");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);
  const [dirty, setDirty] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const model = state?.model;
  const row = state?.products.find((p) => p.id === page);
  const rows = state?.products.filter((p) => matchesQuery(`${version(p)} ${p.name} ${p.id}`, query)) ?? [];
  function leave() {
    return !busy && (!dirty || confirm("放弃尚未保存的修改？"));
  }
  function navigate(to: string) {
    setError("");
    setNotice("");
    setDirty(false);
    setPage(to);
    setAction("keep");
    requestAnimationFrame(() => heading.current?.focus());
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    void request("session");
  }, []);
  async function request(path: string, data?: unknown, success = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/admin/${path}`, {
        method: data ? "POST" : "GET",
        headers: { "X-CW-Admin": "1", "Content-Type": "application/json" },
        body: JSON.stringify(data),
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          setState(null);
          navigate("prices");
        }
        setError(body.error);
        return;
      }
      setState(body);
      setPanelVersion((v) => v + 1);
      navigate(
        path === "model" || path === "test"
          ? "model"
          : path === "library" || path === "review"
            ? path
            : path === "session" && body && page === "monitor"
              ? "monitor"
              : "prices",
      );
      setNotice(success);
      if (path === "logout") setQuery("");
    } catch {
      setError("无法确认服务响应。请检查网络，刷新核对后重试。");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    if (!state) return void request("login", { password: form.get("password") });
    if (row) {
      try {
        const amountCents = centsFromInput(String(form.get("amount")));
        void request(
          "price",
          {
            id: row.id,
            revision: row.revision,
            price: {
              productId: row.id,
              amountCents,
              recordedAt: form.get("date"),
              sourceLabel: form.get("label"),
              sourceUrl: form.get("source"),
            },
          },
          `${row.name} 的建议好价已更新为 ¥${money(amountCents)}。`,
        );
      } catch (error) {
        setError(error instanceof InputError ? error.message : "请核对金额。");
      }
    } else {
      if (action === "clear" && !confirm("确认清除模型密钥？再次启用时需要重新填写。")) return;
      void request(
        "model",
        {
          revision: state.model.revision,
          enabled: form.has("enabled"),
          url: form.get("url"),
          model: form.get("model"),
          rates: {
            currency: form.get("currency"),
            input: form.get("inputRate") === "" ? null : Number(form.get("inputRate")),
            output: form.get("outputRate") === "" ? null : Number(form.get("outputRate")),
          },
          action,
          ...(action === "replace" && { key: form.get("key") }),
        },
        "配置已保存，将用于下一次请求。",
      );
    }
  }
  const status = (
    <>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </>
  );
  const Panel = page === "review" ? ReviewPanel : LibraryPanel;
  const panel = state && (
    <Panel
      key={panelVersion}
      state={state}
      busy={busy}
      status={status}
      change={() => {
        setDirty(true);
        setNotice("");
        setError("");
      }}
      leave={() => {
        if (!leave()) return false;
        navigate(page);
        return true;
      }}
      request={request}
    />
  );
  const save = (label: string) => (
    <button className="primary" disabled={busy}>
      {busy ? "正在提交…" : label}
    </button>
  );
  return (
    <>
      <header>
        <div>
          <b>
            <img src="/admin/icon.svg" width="26" height="26" alt="" />
            WattPick 瓦选
          </b>
          <span>选购管理</span>
          {state && (
            <button disabled={busy} onClick={() => leave() && request("logout", {}, "已退出登录。")}>
              退出登录 <LogOut size={16} />
            </button>
          )}
        </div>
      </header>
      <main className={!state ? "login" : ""}>
        {!state ? (
          <form method="post" onSubmit={submit}>
            <h1>管理员登录</h1>
            <p>请使用服务器初始化时设置的口令。</p>
            <label>
              管理员口令
              <input
                required
                type="password"
                name="password"
                autoComplete="current-password"
                maxLength={256}
              />
            </label>
            {status}
            {save("登录")}
          </form>
        ) : (
          <>
            <nav aria-label="管理功能">
              {[
                ["prices", "建议好价"],
                ["library", "资料管理"],
                ["review", "资料审核"],
                ["model", "模型配置"],
                ["monitor", "运营统计"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  disabled={busy}
                  aria-current={(row ? "prices" : page) === id ? "page" : undefined}
                  onClick={() => page !== id && leave() && navigate(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
            {page === "library" || page === "review" ? (
              <>
                <h1 ref={heading} tabIndex={-1}>
                  {page === "library" ? "资料管理" : "资料审核"}
                </h1>
                {panel}
              </>
            ) : page === "monitor" ? (
              <>
                <h1 ref={heading} tabIndex={-1}>
                  运营统计
                </h1>
                {status}
                <Monitor report={state.report} refresh={() => !busy && request("session")} />
              </>
            ) : page === "prices" ? (
              <>
                <div className="toolbar">
                  <div>
                    <h1 ref={heading} tabIndex={-1}>
                      建议好价
                    </h1>
                    <p>
                      共 {state.products.length} 个版本，已定价 {state.products.filter((p) => p.price).length}{" "}
                      个
                    </p>
                  </div>
                  <search>
                    <Search size={18} />
                    <input
                      type="search"
                      aria-label="搜索品牌、型号或版本"
                      placeholder="搜索品牌、型号或版本"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </search>
                </div>
                {status}
                <section aria-label="产品版本" aria-busy={busy}>
                  {rows.map((p) => (
                    <button className="item" key={p.id} onClick={() => navigate(p.id)} disabled={busy}>
                      <span>
                        {p.name}
                        <small>
                          {version(p)} · {p.id}
                        </small>
                      </span>
                      <span>
                        {p.price ? (
                          <>
                            ¥{money(p.price.amountCents)}
                            <small>{p.price.recordedAt}</small>
                          </>
                        ) : (
                          <small>未定价</small>
                        )}
                      </span>
                      <ChevronRight size={18} />
                    </button>
                  ))}
                  {!rows.length && <p className="empty">没有匹配的版本，请缩短型号或更换关键词。</p>}
                </section>
              </>
            ) : (
              <form
                key={row?.id ?? model?.revision}
                method="post"
                onSubmit={submit}
                onChange={(e) => {
                  if (e.target instanceof HTMLInputElement && ["url", "model"].includes(e.target.name)) {
                    for (const name of ["inputRate", "outputRate"])
                      (e.currentTarget.elements.namedItem(name) as HTMLInputElement).value = "";
                  }
                  setDirty(true);
                  setError("");
                  setNotice("");
                }}
              >
                <fieldset disabled={busy}>
                  {row ? (
                    <>
                      <button type="button" onClick={() => leave() && navigate("prices")}>
                        <ArrowLeft size={16} />
                        返回列表
                      </button>
                      <h1 ref={heading} tabIndex={-1}>
                        {row.name}
                      </h1>
                      <p>
                        {version(row)} · {row.id}
                      </p>
                      <div className="pair">
                        <label>
                          建议入手价（元）
                          <input
                            name="amount"
                            required
                            inputMode="decimal"
                            maxLength={10}
                            defaultValue={row.price ? String(row.price.amountCents / 100) : ""}
                            placeholder="最多两位小数"
                          />
                        </label>
                        <label>
                          收录日期（UTC）
                          <input
                            name="date"
                            type="date"
                            required
                            max={new Date().toISOString().slice(0, 10)}
                            defaultValue={row.price?.recordedAt ?? new Date().toISOString().slice(0, 10)}
                          />
                        </label>
                      </div>
                      <label>
                        依据名称
                        <input
                          name="label"
                          required
                          maxLength={100}
                          defaultValue={row.price?.sourceLabel}
                          placeholder="注明来源和具体版本"
                        />
                      </label>
                      <label>
                        依据链接
                        <input
                          name="source"
                          required
                          maxLength={1000}
                          defaultValue={row.price?.sourceUrl}
                          placeholder="https://"
                        />
                      </label>
                      <p>依据将公开展示。请填公开 HTTPS 资料链接，或保留本款原有截图路径。</p>
                      {status}
                      <div className="actions">
                        {save("保存好价")}
                        {row.price && (
                          <button
                            type="button"
                            className="danger"
                            onClick={() =>
                              confirm(`清空 ${row.name} 的建议好价和依据？未定价时无法确认预算。`) &&
                              request(
                                "price",
                                { id: row.id, revision: row.revision, price: null },
                                `${row.name} 的好价已清空。`,
                              )
                            }
                          >
                            清空好价
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    model && (
                      <>
                        <h1 ref={heading} tabIndex={-1}>
                          模型配置
                        </h1>
                        <p>
                          当前{model.enabled ? "已启用" : "已停用"} ·{" "}
                          {model.hasKey ? "已保存密钥" : "未设置密钥"} · 保存时不调用模型
                        </p>
                        <label className="check">
                          <input type="checkbox" name="enabled" defaultChecked={model.enabled} />
                          允许用户授权后调用模型
                        </label>
                        <label>
                          兼容接口地址
                          <input
                            type="url"
                            name="url"
                            maxLength={1000}
                            defaultValue={model.url}
                            placeholder="https://model.example.com/v1/chat/completions"
                          />
                        </label>
                        <p>填写完整的 Chat Completions 地址。更改地址时请更换或清除密钥。</p>
                        <label>
                          模型名
                          <input name="model" maxLength={160} defaultValue={model.model} />
                        </label>
                        <label>
                          密钥操作
                          <select name="action" value={action} onChange={(e) => setAction(e.target.value)}>
                            <option value="keep">保留当前设置</option>
                            <option value="replace">设置或更换密钥</option>
                            <option value="clear">清除密钥</option>
                          </select>
                        </label>
                        {action === "replace" && (
                          <label>
                            新密钥
                            <input
                              name="key"
                              type="password"
                              autoComplete="new-password"
                              maxLength={2048}
                              required
                            />
                          </label>
                        )}
                        <p>密钥保存后无法查看。清除前请取消启用。实际请求可能产生费用。</p>
                        <h2>费用估算</h2>
                        <p>按每百万 token 填写，未知留空。修改地址或模型名会清空单价，请重新填写。</p>
                        <label>
                          计价币种
                          <select name="currency" defaultValue={model.rates.currency}>
                            <option>CNY</option>
                            <option>USD</option>
                          </select>
                        </label>
                        <div className="pair">
                          <label>
                            输入单价
                            <input
                              type="number"
                              step="any"
                              min="0"
                              name="inputRate"
                              defaultValue={model.rates.input ?? ""}
                            />
                          </label>
                          <label>
                            输出单价
                            <input
                              type="number"
                              step="any"
                              min="0"
                              name="outputRate"
                              defaultValue={model.rates.output ?? ""}
                            />
                          </label>
                        </div>
                        {status}
                        <div className="actions">
                          {save("保存配置")}
                          <button
                            type="button"
                            disabled={dirty || !model.hasKey || !model.model}
                            onClick={() =>
                              confirm("使用已保存配置发送一次固定 JSON 测试，可能产生费用。确认调用？") &&
                              request(
                                "test",
                                { revision: model.revision, confirmCharge: true },
                                "连接成功，已收到有效 JSON。尚未验证推荐质量。",
                              )
                            }
                          >
                            测试连接（可能计费）
                          </button>
                        </div>
                        <p>测试使用已保存的配置，停用时也可执行，仅发送固定内容。</p>
                      </>
                    )
                  )}
                </fieldset>
              </form>
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("app")!).render(<App />);

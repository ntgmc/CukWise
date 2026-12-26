import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, X } from "lucide-react";
import { ppsSource } from "@/data/devices";
import { categories, money, type Product, type PriceRecord, type PublicReview } from "@/lib/domain";
import { sourceHref } from "@/lib/paths";
import { defaultRules, rulesFor, initialNeed, parseRequest, type Need } from "@/lib/request";
import { alternatives, recommend, type Candidate } from "@/lib/recommend";
import {
  bindExplanation,
  evidence,
  followup,
  role,
  suggestedChange,
  tradeoff,
  type Explanation,
} from "@/lib/evidence";
import { conditions, context, fields, focuses, turnRequest, type Focus, type Turn } from "@/lib/turn";
import { choice } from "@/lib/validation";
import { Feedback, RegularDevices } from "./advisor-tools";
import { ProductArt } from "./product-art";
import { CompareButton } from "./selection";
import Link from "./link";
import { apiOrigin, usePrices } from "./feed";

const api = apiOrigin ? `${apiOrigin}/explain` : import.meta.env.PUBLIC_ASSISTANT_URL;
const examples = [
  "iPhone 16，通勤，100 元以内的充电器",
  "65W 笔记本和 iPhone 15 同充，选充电宝",
  "三星 S24 Ultra，想要轻便的充电头",
];
const followups = ["再加 iPad 10", "预算改为 150 元", "优先轻便", "预算不限"];
const replies: Record<Focus, string[]> = {
  device: ["65W PD 笔记本", "MacBook Air M3", "iPhone 16", "iPad 10"],
  budget: ["预算 100 元", "预算 150 元", "预算不限"],
  category: ["改查充电器", "改查充电宝"],
  cable: ["只有 3A 线", "有 5A 线", "按建议配线"],
  preference: ["优先轻便", "优先便宜", "自带线", "均衡"],
};
type Props = { products: Product[]; prices: PriceRecord[]; reviews: PublicReview[] };
export function RecommendationForm({ products: builtin, prices: seed, reviews }: Props) {
  const { prices, tag, status, library, message: priceMessage } = usePrices(seed);
  const products = useMemo(
    () => library?.products.filter((p) => p.category === "charger" || p.category === "powerbank") ?? builtin,
    [library, builtin],
  );
  const rules = useMemo(
    () =>
      library
        ? rulesFor(
            library.devices,
            library.outputs,
            library.products.map((p) => p.brand),
          )
        : defaultRules,
    [library],
  );
  const { devices, deviceById } = rules;
  const [ready, setReady] = useState(false);
  const [input, setInput] = useState("");
  const [need, setNeed] = useState(initialNeed);
  const [target, setTarget] = useState<Product>();
  const [question, setQuestion] = useState("");
  const [inputError, setInputError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof recommend>>();
  const [ai, setAi] = useState<Explanation>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<Focus>();
  const [optIn, setOptIn] = useState(false);
  const [history, setHistory] = useState<{ need: Need; target?: Product; question: string; focus?: Focus }[]>(
    [],
  );
  const field = useRef<HTMLTextAreaElement>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (status === "loading") return;
    const params = new URLSearchParams(location.search);
    const product = products.find((p) => p.id === params.get("product"));
    setTarget(product);
    setReady(true);
    if ((product?.category ?? params.get("category")) === "powerbank")
      setNeed({ ...initialNeed, category: "powerbank" });
    return () => request.current?.abort();
  }, [products, status]);
  function cancel() {
    request.current?.abort();
    setMessage("");
    setInputError("");
    setAi(undefined);
    setBusy(false);
  }
  function reset() {
    cancel();
    setHistory([]);
    setOptIn(false);
    setFocus(undefined);
    setTarget(undefined);
    setInput("");
    setQuestion("");
    setNeed(initialNeed);
    setResult(undefined);
    field.current?.focus();
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    cancel();
    setHistory(history.slice(0, -1));
    setFocus(last.focus);
    setTarget(last.target);
    show(last.need, last.question, true, last.target?.id);
  }
  function show(current: Need, query = "", restoring = false, targetId?: string) {
    if (!restoring) setHistory([...history.slice(-19), { need, target, question, focus }]);
    setNeed(current);
    setInput("");
    setQuestion(query);
    if (!restoring && target && current.category !== target.category) setTarget(undefined);
    if (query || !current.devices.length) {
      setResult(undefined);
      requestAnimationFrame(() => {
        field.current?.focus();
        field.current?.scrollIntoView({ block: "center" });
      });
      return;
    }
    setResult(recommend(products, prices, current, restoring ? targetId : target?.id, rules));
    requestAnimationFrame(() => {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "start" });
    });
  }
  function correct(next: Need) {
    cancel();
    const pending = question && next.devices.length && next.devices === need.devices;
    if (!pending) setFocus(undefined);
    show(next, pending ? question : next.devices.length ? "" : "请补充要充电的设备型号。");
  }
  function applyParsed(text: string, fallback = false) {
    const parsed = parseRequest(text, need, rules);
    if (
      fallback &&
      parsed.question &&
      !parsed.need.devices.length &&
      !Object.keys(context(parsed.need)).length
    )
      throw new Error();
    const pending =
      question && parsed.need.devices.join() === need.devices.join() && !/只留|只带|只充/.test(text);
    const ask = parsed.question || (pending ? question : "");
    setFocus(ask && parsed.need.devices.length ? "device" : undefined);
    show(parsed.need, ask);
  }
  function local(text: string) {
    cancel();
    setFocus(undefined);
    try {
      applyParsed(text);
    } catch (error) {
      setInputError(error instanceof Error ? error.message : "请核对输入。");
      field.current?.focus();
    }
  }
  async function explain(payload: Turn | { need: Need }) {
    cancel();
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(tag && { "If-Match": tag }) },
        body: JSON.stringify(payload),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(28000)]),
      });
      if (response.status === 412) {
        setInputError("资料或好价已更新，请保留输入并刷新页面后重试。");
        return;
      }
      if (!response.ok) throw new Error(response.status === 503 ? "未配置模型" : "服务不可用");
      const output = fields(await response.json(), [
        "need",
        "focus",
        "question",
        "explanation",
        "citations",
        "error",
      ]);
      if (controller.signal.aborted) return;
      const current = conditions(output.need, rules);
      if ("need" in payload && JSON.stringify(payload.need) !== JSON.stringify(current)) throw new Error();
      if ("focus" in output && "turn" in payload) {
        fields(output, ["need", "focus", "question"]);
        const next = choice(output.focus, focuses, "待补充项");
        show(current, followup(output.question, next));
        setFocus(next);
        return;
      }
      if (!current.devices.length) throw new Error();
      const ranking = recommend(products, prices, current, target?.id, rules);
      if ("turn" in payload) show(current);
      else heading.current?.focus();
      setFocus(undefined);
      try {
        fields(output, ["need", "explanation", "citations"]);
        const bound = bindExplanation(output.explanation, evidence(current, ranking, reviews, rules));
        if (JSON.stringify(bound.citations) !== JSON.stringify(output.citations)) throw new Error();
        setAi(bound.explanation);
        setFocus(bound.explanation.focus ?? undefined);
      } catch {
        setMessage("AI 解读失败或证据不符，已按当前条件显示本地结果。");
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const unavailable =
        error instanceof Error && error.message === "未配置模型" ? "服务端未配置模型。" : "AI 请求失败。";
      if ("turn" in payload) {
        try {
          applyParsed(payload.turn, true);
          setMessage(unavailable + "已尝试本地识别，请核对条件。");
        } catch {
          setInputError(unavailable + "本地也无法确认本轮需求。请修改后重试，或按支持列表填写型号和功率。");
          field.current?.focus();
        }
      } else setMessage(unavailable + "已保留本地结果。");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function submit() {
    if (busy || !ready || status === "loading") return;
    if (/^(?:撤销|撤回|回到上一步|退一步)(?:上一步|上轮|刚才的修改)?$/.test(input.trim()) && history.length)
      return undo();
    if (ai?.question && /^(?:好|可以|行|可以的|同意|是的|没问题)[。！!]*$/.test(input.trim())) {
      if (proposal) return correct(proposal.next);
    }
    if (ai?.question && /^(?:不行|不可以|不同意|不用|算了|否)[。！!]*$/.test(input.trim())) {
      setInput("");
      setFocus(undefined);
      setAi({ ...ai, question: null, focus: null });
      setMessage("已保留原条件，仍无确认满足项。");
      heading.current?.focus();
      return;
    }
    if (!api || !optIn) return local(input);
    try {
      void explain(turnRequest({ turn: input, context: context(need), focus }, rules));
    } catch (error) {
      setInputError(error instanceof Error ? error.message : "请核对输入。");
      field.current?.focus();
    }
  }
  const suggestions = useMemo(
    () => (result?.matched === 0 ? alternatives(products, prices, need, rules) : []),
    [products, prices, need, result, rules],
  );
  const proposal = suggestedChange(suggestions, need);
  const alert = inputError || question;
  const data = result && evidence(need, result, reviews, rules);
  const active = need.devices.length > 0;
  const prompts = focus ? replies[focus] : question ? replies.device : active ? followups : examples;
  const settings = [
    categories[need.category],
    need.brand,
    need.scene,
    need.category === "charger" && `${need.voltage} V`,
    need.budget ? `预算 ¥${money(need.budget)}` : "预算不限",
    need.preference,
    need.cable,
    need.maxWeight && `≤ ${need.maxWeight} g`,
    need.capacity && `≥ ${need.capacity} mAh`,
  ]
    .filter(Boolean)
    .join(" · ");
  const changes: [string, Partial<Need>][] = [];
  if (need.category === "powerbank") changes.push(["充电宝", { category: "charger", capacity: null }]);
  if (need.budget) changes.push([`预算 ¥${money(need.budget)}`, { budget: null }]);
  if (need.brand) changes.push([need.brand, { brand: "" }]);
  if (need.scene !== "日常") changes.push([need.scene, { scene: "日常" }]);
  if (need.preference !== "均衡") changes.push([need.preference, { preference: "均衡" }]);
  if (need.cable !== "按建议配线") changes.push([need.cable, { cable: "按建议配线" }]);
  if (need.capacity) changes.push([`≥ ${need.capacity} mAh`, { capacity: null }]);
  if (need.maxWeight) changes.push([`≤ ${need.maxWeight} g`, { maxWeight: null }]);
  if (need.voltage !== 220) changes.push([`${need.voltage} V`, { voltage: 220 }]);
  function card(c: Candidate, label: string) {
    const p = c.product;
    const row = data?.candidates.find((x) => x.id === p.id),
      point = ai?.points.find((x) => x.id === p.id);
    const review = reviews.find((x) => x.productId === p.id);
    const comparison = result && tradeoff(c, result, need);
    return (
      <article className={`match-row ${c.status === "满足" ? "confirmed" : ""}`} key={p.id}>
        <Link className="match-image" href={`/products/${p.id}`}>
          <ProductArt product={p} />
        </Link>
        <div>
          <span className="match-label">{label}</span>
          <h3>
            <Link href={`/products/${p.id}`}>
              {p.brand} {p.name}
              {!p.name.includes(p.model) && ` · ${p.model}`}
            </Link>
          </h3>
          <p className="muted">
            {p.capacityMah && `${p.capacityMah.toLocaleString("zh-CN")} mAh · `}
            {p.weightG ? `${p.weightG} g` : "重量未核实"} · {p.ports}
          </p>
          <ul>
            {c.checks.map((check, i) => (
              <li key={i}>{check.reason}</li>
            ))}
          </ul>
          {comparison && <p className="muted">{comparison}</p>}
          {row && point && (
            <p className="ai-note">
              <b>AI 解读</b>　{point.reason}。{row.facts[point.fact]}
              <br />
              {point.caution}。{row.tradeoffs[point.tradeoff]}
            </p>
          )}
          <div className="match-links">
            <a href={p.sourceUrl} target="_blank" rel="noreferrer">
              {review?.sourceUrl === p.sourceUrl ? "规格与评测原文 ↗" : "规格来源 ↗"}
            </a>
            {rules.outputs[p.id]?.readings?.map((r, i) => (
              <a key={i} href={r.source} target="_blank" rel="noreferrer">
                {r.port} {r.volts} V 证据 ↗
              </a>
            ))}
            {rules.outputs[p.id]?.source && rules.outputs[p.id].source !== p.sourceUrl && (
              <a href={rules.outputs[p.id].source} target="_blank" rel="noreferrer">
                端口依据 ↗
              </a>
            )}
            {review && review.sourceUrl !== p.sourceUrl && (
              <a href={review.sourceUrl} target="_blank" rel="noreferrer">
                评测原文 ↗
              </a>
            )}
            <Link href={`/products/${p.id}`}>详细参数</Link>
          </div>
        </div>
        <div className="match-cost">
          {c.price ? (
            <a href={sourceHref(c.price.sourceUrl)} target="_blank" rel="noreferrer">
              建议好价 <strong>¥{money(c.price.amountCents)}</strong>
              <small>{c.price.recordedAt} · 依据 ↗</small>
            </a>
          ) : (
            <span>{priceMessage ? "好价暂不可用" : "暂无建议好价"}</span>
          )}
          <CompareButton product={p} compact />
        </div>
      </article>
    );
  }
  return (
    <section className="advisor">
      <div className="advisor-top">
        <div className="advisor-intro">
          <Link href="/products" className="intro-label">
            {new Set(products.map((p) => p.brand)).size} 个品牌 · {products.length} 款充电器与充电宝{" "}
            <ArrowUpRight size={15} />
          </Link>
          <h1>告诉我你用什么设备，我来帮你选充电器。</h1>
          <p>也可以选充电宝。输入型号、用途和预算，核对每个接口的功率和线材。</p>
          {!active && (
            <div className="hero-pair" aria-hidden="true">
              {["6-mini", "10-power"].map((id) => {
                const p = products.find((x) => x.id === id);
                return p && <ProductArt key={id} product={p} priority />;
              })}
            </div>
          )}
        </div>
        <div className="advisor-form">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {target && (
              <p>
                单独核对 {target.brand} {target.name} · {target.model}
              </p>
            )}
            {(active || changes.length > 0) && (
              <div className="need-list">
                {need.devices.map((id, i) => (
                  <button
                    type="button"
                    key={i}
                    onClick={() => correct({ ...need, devices: need.devices.filter((_, j) => j !== i) })}
                    aria-label={`移除${deviceById.get(id)!.name}`}
                  >
                    {deviceById.get(id)!.name}
                    <X size={14} />
                  </button>
                ))}
              </div>
            )}
            {changes.length > 0 && (
              <div className="need-list conditions">
                {changes.map(([label, change]) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={`取消${label}`}
                    onClick={() => correct({ ...need, ...change })}
                  >
                    {label}
                    <X size={14} />
                  </button>
                ))}
              </div>
            )}
            <label htmlFor="need">{active || focus ? "继续补充或修改需求" : "你的充电需求"}</label>
            {alert && (
              <p className="question" id="need-question" role="alert">
                {alert}
              </p>
            )}
            <textarea
              ref={field}
              id="need"
              aria-describedby={
                [alert ? "need-question" : "", optIn ? "ai-disclosure" : ""].join(" ").trim() || undefined
              }
              rows={3}
              maxLength={400}
              placeholder={
                focus || question
                  ? `例如，${prompts.slice(0, 2).join(" 或 ")}`
                  : active
                    ? "例如，去掉 iPhone 16，预算改为 200 元"
                    : "例如，出差带 65W 笔记本和 iPhone 16，想一起充，预算 150 元"
              }
              value={input}
              readOnly={busy}
              onChange={(e) => {
                setInput(e.target.value);
                setInputError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {priceMessage && <p role="status">{priceMessage}</p>}
            {api && status !== "failed" && (
              <div className="model-opt">
                <label>
                  <input
                    type="checkbox"
                    disabled={status === "loading"}
                    checked={optIn}
                    onChange={(e) => {
                      cancel();
                      setOptIn(e.target.checked);
                      if (!question) setFocus(undefined);
                    }}
                  />{" "}
                  启用 AI，允许发送本轮文字和已有选购条件给服务及模型提供方
                </label>
                {optIn && (
                  <p id="ai-disclosure">
                    请删去私人信息。点击发送或按 Enter 会提交本轮文字和已选条件{focus ? "，以及待补充项" : ""}
                    。历史原文、收藏和对比清单留在本地。每轮最多调用两次模型，可能产生费用。
                  </p>
                )}
                <Link href="/privacy">查看隐私说明</Link>
              </div>
            )}
            <div className="submit-line">
              <span role="status">
                {busy
                  ? "正在理解需求并核对证据…"
                  : !result && message
                    ? message
                    : api
                      ? optIn
                        ? "AI 模式"
                        : "仅本地核对"
                      : "本地规则 · 未配置模型"}
              </span>
              <button
                type="submit"
                disabled={!ready || busy || status === "loading"}
                className="button button-dark"
              >
                {optIn ? "发送本轮给 AI" : active ? "更新结果" : "帮我选"} <ArrowRight size={17} />
              </button>
            </div>
            <div className="prompt-list">
              {prompts.map((ex) => (
                <button
                  type="button"
                  disabled={busy || status === "loading"}
                  key={ex}
                  onClick={() => {
                    if (optIn) {
                      setInputError("");
                      setInput(ex);
                      field.current?.focus();
                    } else local(ex);
                  }}
                >
                  {ex}
                </button>
              ))}
            </div>
            <div className="advisor-tools">
              <details>
                <summary>支持的设备与写法</summary>
                <p>
                  默认选 220 V 充电器，可写“充电宝”“日本 100 V”“仅用 3A 线”“重量 200 克以内”“预算不限”。按
                  Enter 提交，Shift + Enter 换行。
                </p>
                <p>{devices.map((d) => d.name).join("、")}</p>
              </details>
              {history.length > 0 && (
                <button className="text-button" type="button" onClick={undo}>
                  撤回上一步
                </button>
              )}
              {(active || target || alert || optIn || changes.length > 0) && (
                <button type="button" className="text-button" onClick={reset}>
                  重新开始
                </button>
              )}
            </div>
            {question && active && (
              <button
                type="button"
                className="text-link"
                onClick={() => correct({ ...need, devices: [...need.devices] })}
              >
                仅核对已识别设备
              </button>
            )}
            {ready && (
              <RegularDevices
                selected={need.devices}
                directory={devices}
                apply={(ids) => correct({ ...need, devices: ids })}
              />
            )}
            <noscript>请启用 JavaScript 进行本地匹配，或直接查看产品参数。</noscript>
          </form>
          {apiOrigin && <Feedback origin={apiOrigin} missing />}
        </div>
      </div>
      {result && data && (
        <section className="advisor-results">
          <div className="submit-line">
            <h2 tabIndex={-1} ref={heading}>
              推荐结果
            </h2>
            <button type="button" className="text-button" onClick={() => field.current?.focus()}>
              修改需求 ↑
            </button>
          </div>
          <p>
            {data.devices.map((d) => d.name).join(" + ")} · {settings}
          </p>
          <details>
            <summary>设备要求和资料来源</summary>
            {data.devices.map((d, i) => (
              <p key={i}>
                <a href={d.source} target="_blank" rel="noreferrer">
                  {d.name} ↗
                </a>{" "}
                · {d.protocol} {d.watts} W · {d.note} · {d.cable}
                {d.id === "s24" && (
                  <a href={ppsSource} target="_blank" rel="noreferrer">
                    {" "}
                    · 适配器档位 ↗
                  </a>
                )}
              </p>
            ))}
          </details>
          <p className="muted">
            按所列接法与线材核对供电能力，实际功率会随电量和温度变化。建议好价仅作入手参考。
          </p>
          <div role="status">
            {priceMessage && <p>{priceMessage}</p>}
            {busy
              ? "正在根据证据生成解读…"
              : message || (ai ? "AI 根据本次证据撰写建议，请核对识别条件。" : "由本地规则核对。")}
            {api && optIn && !busy && !ai && !question && (
              <button type="button" className="text-button" onClick={() => void explain({ need })}>
                {message ? "重试解读" : "解读本次结果"}
              </button>
            )}
            {ai?.question && proposal && (
              <p>
                {ai.question}回答“可以”将在本地应用“{proposal.label}”。{" "}
                <button type="button" className="text-link" onClick={() => field.current?.focus()}>
                  补充回答 ↑
                </button>
              </p>
            )}
          </div>
          {result.checked && card(result.checked, `指定型号 · ${result.checked.status}`)}
          {result.matched === 0 && (
            <div className="question">
              没有能确认满足全部要求的型号。
              {suggestions.length
                ? suggestions.slice(0, 3).map((suggestion) => (
                    <div key={suggestion.label}>
                      <p>
                        {suggestion.label}后，有 {suggestion.matched} 款符合调整后的条件。首选{" "}
                        <Link href={`/products/${suggestion.first.product.id}`}>
                          {suggestion.first.product.model}
                        </Link>
                        {suggestion.first.price
                          ? ` · 建议好价 ¥${money(suggestion.first.price.amountCents)}`
                          : " · 仍需另行核价"}
                        。
                      </p>
                      <button type="button" className="text-link" onClick={() => correct(suggestion.next)}>
                        {suggestion.label}，本地重查
                      </button>
                    </div>
                  ))
                : result.pending.length
                  ? "请先核对下方缺项，确认对应版本的供电档位和价格。"
                  : need.devices.length > 1
                    ? "若可以分开充电，移除一台设备后分别核对。"
                    : "请检查排除原因，调整品牌、线材或预算。"}
            </div>
          )}
          {result.results
            .filter((c) => c.product.id !== result.checked?.product.id)
            .map((c) => card(c, role(c, result)))}
          {result.results.length > 1 && (
            <Link
              className="button"
              href={`/compare?ids=${result.results.map((c) => c.product.id).join(",")}`}
            >
              对比这 {result.results.length} 款候选
            </Link>
          )}
          {result.pending.length > 0 && (
            <>
              <h3>待核实 · {result.pending.length} 款</h3>
              {result.pending
                .filter((c) => c.product.id !== result.checked?.product.id)
                .slice(0, 2)
                .map((c) => card(c, "待核实"))}
            </>
          )}
          {[result.pending, result.excluded].map(
            (group, i) =>
              group.length > (i ? 0 : 2) && (
                <details key={i}>
                  <summary>
                    {i ? "排除原因" : "所有待核实项"} · {group.length} 款
                  </summary>
                  {group.map((c) => (
                    <p key={c.product.id}>
                      <Link href={`/products/${c.product.id}`}>
                        {c.product.brand} {c.product.model}
                      </Link>
                      　{c.checks.map((x) => x.reason).join("。")}
                    </p>
                  ))}
                </details>
              ),
          )}
          {apiOrigin && <Feedback key={JSON.stringify(need)} origin={apiOrigin} />}
          <button type="button" className="text-link" onClick={() => field.current?.focus()}>
            继续调整需求 ↑
          </button>
        </section>
      )}
    </section>
  );
}

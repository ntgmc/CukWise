import { useEffect, useRef, useState, type SubmitEvent } from "react";
import Link from "./link";
import { ArrowRight, ArrowUpRight, Check, RotateCcw } from "lucide-react";
import {
  deviceProfiles,
  scenarios,
  validateRecommendation,
  recommend,
  type RecommendationInput,
} from "@/lib/recommend";
import { money, dateLabel } from "@/lib/domain";
import { centsFromInput } from "@/lib/validation";
import { CompareButton } from "./selection";
import { ProductArt } from "./product-art";
import { EmptyState } from "./ui";
import type { Product, PriceRecord } from "@/lib/domain";
type Result = ReturnType<typeof recommend>;
export function RecommendationForm({ products, prices }: { products: Product[]; prices: PriceRecord[] }) {
  const [category, setCategory] = useState("powerbank");
  const [ready, setReady] = useState(false);
  const [target, setTarget] = useState<Product>();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const errorMessage = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (result) {
      resultTitle.current?.focus();
      resultTitle.current?.scrollIntoView({ block: "start" });
    }
  }, [result]);
  useEffect(() => {
    if (error) errorMessage.current?.focus();
  }, [error]);
  function edit() {
    setResult(null);
    setError("");
    form.current?.querySelector<HTMLInputElement>('input[name="category"]:checked')?.focus();
    form.current?.scrollIntoView({ block: "start" });
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const product = products.find((p) => p.id === params.get("product"));
    setTarget(product);
    setReady(true);
    setCategory(product?.category ?? (params.get("category") === "charger" ? "charger" : "powerbank"));
  }, [products]);
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const f = new FormData(event.currentTarget);
    try {
      const payload: RecommendationInput = {
        category: category as RecommendationInput["category"],
        device: String(f.get("device")),
        model: String(f.get("model")),
        scenario: String(f.get("scenario")) as RecommendationInput["scenario"],
        budgetCents: f.get("budget") ? centsFromInput(String(f.get("budget"))) : null,
        maxWeight: f.get("weight") ? Number(f.get("weight")) : null,
        preferCable: f.get("cable") === "on",
        multipleDevices: f.get("multiple") === "on",
      };
      setResult(recommend(products, prices, validateRecommendation(payload), target?.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "推荐生成失败，请重试。");
    }
  }
  return (
    <div className="recommend-layout">
      <form
        ref={form}
        className="recommend-form"
        onSubmit={submit}
        onChange={() => {
          setResult(null);
          setError("");
        }}
      >
        <h2>先说说你的需求</h2>
        {target?.category === category && (
          <p className="detail-callout">同时核对「{target.name}」是否符合要求</p>
        )}
        <fieldset>
          <legend>想找哪类产品</legend>
          <div className="segmented-control">
            {[
              ["powerbank", "移动电源"],
              ["charger", "充电器"],
            ].map(([value, label]) => (
              <label key={value} className={category === value ? "selected" : ""}>
                <input
                  type="radio"
                  name="category"
                  value={value}
                  checked={category === value}
                  onChange={() => {
                    setCategory(value);
                    setResult(null);
                  }}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          主要充电设备
          <select name="device" defaultValue="iphone">
            {deviceProfiles.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          具体机型 <span className="optional">选填，仅作备注，不影响匹配</span>
          <input name="model" placeholder="例如 iPhone 16、MacBook Air" maxLength={100} />
        </label>
        <label>
          主要使用场景
          <select name="scenario" defaultValue="commute">
            {Object.entries(scenarios).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="form-two">
          <label>
            预算上限 <span className="optional">元</span>
            <input name="budget" inputMode="decimal" placeholder="不限" pattern="[0-9]+([.][0-9]{1,2})?" />
          </label>
          <label>
            重量上限 <span className="optional">g</span>
            <input name="weight" type="number" min="1" max="100000" placeholder="不限" />
          </label>
        </div>
        <fieldset>
          <legend>使用偏好</legend>
          <label className="checkbox-label">
            <input type="checkbox" name="cable" />
            优先选择自带线
          </label>
          <label className="checkbox-label">
            <input type="checkbox" name="multiple" />
            经常同时给多台设备充电
          </label>
        </fieldset>
        {error && (
          <p ref={errorMessage} tabIndex={-1} className="form-error" role="alert">
            {error}
          </p>
        )}
        {/* Native GET submission would put the device note in the URL before hydration. */}
        <button type="submit" disabled={!ready} className="button button-dark">
          看看适合哪款
          <ArrowRight size={17} />
        </button>
      </form>
      <div className="recommend-results">
        {result ? (
          <>
            <div className="section-heading">
              <div>
                <h2 ref={resultTitle} tabIndex={-1}>
                  推荐结果
                </h2>
                <p>
                  {result.profile} · {result.considered} 款标准产品中有 {result.matched}{" "}
                  款候选，按条件完整度和场景排序
                </p>
              </div>
              <button className="text-button" onClick={edit}>
                <RotateCcw size={15} />
                调整条件
              </button>
            </div>
            {result.checked && (
              <section
                className={`target-check${result.checked.issues || !result.checked.constraintsConfirmed ? " needs-review" : ""}`}
              >
                <h3>{result.checked.product.name} · 适配核对</h3>
                {result.checked.issues ? (
                  <p>{result.checked.issues.join("。")}</p>
                ) : (
                  <>
                    <p>{result.checked.reasons.join("。")}</p>
                    <p>{result.checked.notes.join("。")}</p>
                  </>
                )}
                <Link className="text-link" href={`/products/${result.checked.product.id}#specs`}>
                  核对原始参数 <ArrowUpRight size={15} />
                </Link>
              </section>
            )}
            {result.results.length > 1 && (
              <Link
                className="text-link"
                href={`/compare?ids=${result.results.map((r) => r.product.id).join(",")}`}
              >
                对比这 {result.results.length} 款候选 <ArrowRight size={16} />
              </Link>
            )}
            {result.results.length ? (
              result.results.map((r, index) => (
                <article className="recommend-result" key={r.product.id}>
                  <div className="recommend-result-top">
                    <span className={`badge ${r.constraintsConfirmed ? "badge-green" : ""}`}>
                      {!r.constraintsConfirmed
                        ? "预算或重量待核对"
                        : index === 0
                          ? "优先考虑"
                          : `备选 ${index}`}
                    </span>
                    <span className="muted">{r.match}</span>
                  </div>
                  <div className="recommend-product">
                    <div className="recommend-art">
                      <ProductArt product={r.product} />
                    </div>
                    <div>
                      <span className="product-model">{r.product.model || r.product.series}</span>
                      <h3>
                        <Link href={`/products/${r.product.id}`}>{r.product.name}</Link>
                      </h3>
                      <p>{r.product.summary}</p>
                      {r.price && (
                        <Link className="text-link" href={`/products/${r.product.id}#prices`}>
                          好价 ¥{money(r.price.amountCents)} · {dateLabel(r.price.recordedAt)} 收录
                        </Link>
                      )}
                    </div>
                  </div>
                  <ul className="recommend-reasons">
                    {r.reasons.map((reason) => (
                      <li key={reason}>
                        <Check size={16} />
                        {reason}
                      </li>
                    ))}
                  </ul>
                  {r.notes.length > 0 && (
                    <div className="recommend-notes">
                      <strong>适用条件</strong>
                      <ul>
                        {r.notes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="recommend-actions">
                    <Link className="text-link" href={`/products/${r.product.id}`}>
                      查看产品档案 <ArrowUpRight size={16} />
                    </Link>
                    <CompareButton product={r.product} compact />
                  </div>
                </article>
              ))
            ) : (
              <EmptyState title="暂时没有匹配的产品" description="可以调整预算、功率或重量要求，再找找看。" />
            )}
          </>
        ) : (
          <section className="recommend-welcome">
            <h2>怎么确定设备功率？</h2>
            <dl>
              <div>
                <dt>笔记本</dt>
                <dd>
                  先确认支持 USB-C PD 输入。原装电源标注 20 V / 3.25 A 时，选 65 W
                  档。多口同时使用要再看功率分配。
                </dd>
              </div>
              <div>
                <dt>手机和平板</dt>
                <dd>按设备支持的协议选。三星 PPS、小米私有快充还要核对具体机型和线材。</dd>
              </div>
              <div>
                <dt>预算和重量</dt>
                <dd>优先展示有价格、重量依据的产品。好价按普通用户收录记录计算，活动可能已结束。</dd>
              </div>
            </dl>
            <Link className="text-link" href="/guides/laptop-pd">
              查看笔记本选购指南 <ArrowRight size={16} />
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}

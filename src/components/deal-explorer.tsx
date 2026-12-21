import Link from "./link";
import { matchesQuery } from "@/lib/search";
import { budgets } from "@/lib/filters";
import { useMemo, useRef, useState } from "react";
import { ArrowUpRight, Tag } from "lucide-react";
import {
  categories,
  dateLabel,
  eligibilityLabels,
  isCurrentDeal,
  money,
  type Product,
  type PriceRecord,
} from "@/lib/domain";
import { sourceHref } from "@/lib/paths";
import { ProductArt } from "./product-art";
import { EmptyState } from "./ui";
type DealProduct = Pick<Product, "id" | "name" | "model" | "category" | "image">;
export function DealExplorer({ products, prices }: { products: DealProduct[]; prices: PriceRecord[] }) {
  const directory = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const [query, setQuery] = useState("");
  const [budget, setBudget] = useState("");
  const categorySelect = useRef<HTMLSelectElement>(null);
  const [scope, setScope] = useState("all");
  const [category, setCategory] = useState("all");
  const [eligibility, setEligibility] = useState("all");
  const scoped = prices.filter(
    (p) =>
      scope === "all" ||
      (scope === "current" && isCurrentDeal(p)) ||
      (scope === "history" && p.kind === "deal" && !isCurrentDeal(p)) ||
      (scope === "reference" && p.kind === "reference"),
  );
  const filtered = scoped.filter((p) => {
    const product = directory.get(p.productId ?? "");
    return (
      (!budget || p.amountCents <= Number(budget)) &&
      (!query ||
        matchesQuery(
          [product?.name, product?.model, p.productName, p.platform, p.store, p.conditions].join(" "),
          query,
        )) &&
      (category === "all" || category === product?.category) &&
      (eligibility === "all" || eligibility === p.eligibility)
    );
  });
  const hasFilters = category !== "all" || eligibility !== "all" || query || budget;
  function clearFilters() {
    setQuery("");
    setBudget("");
    setCategory("all");
    setEligibility("all");
    categorySelect.current?.focus();
  }
  return (
    <>
      <div className="filter-tabs" role="group" aria-label="价格记录类型">
        {[
          ["all", "全部记录"],
          ["current", "当前好价"],
          ["history", "历史好价"],
          ["reference", "参考报价"],
        ].map(([key, label]) => (
          <button
            key={key}
            className={scope === key ? "active" : ""}
            aria-pressed={scope === key}
            onClick={() => setScope(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="deal-filter-row">
        <label>
          查找报价
          <input
            type="search"
            value={query}
            placeholder="型号、平台或券名"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          产品分类
          <select ref={categorySelect} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">全部分类</option>
            {Object.entries(categories).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          适用条件
          <select value={eligibility} onChange={(e) => setEligibility(e.target.value)}>
            <option value="all">全部条件</option>
            {Object.entries(eligibilityLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          报价上限
          <select value={budget} onChange={(e) => setBudget(e.target.value)}>
            <option value="">不限</option>
            {budgets.map((value) => (
              <option key={value} value={value}>
                ¥{Number(value) / 100}
              </option>
            ))}
          </select>
        </label>
        {hasFilters && (
          <button className="text-button" onClick={clearFilters}>
            清空条件
          </button>
        )}
        <span className="muted" aria-live="polite">
          {filtered.length} 条记录
        </span>
      </div>
      {filtered.length ? (
        <div className="deal-list">
          {filtered.map((price) => {
            const p = directory.get(price.productId ?? "");
            return (
              <article className="deal-card" key={price.id}>
                {p ? (
                  <Link href={`/products/${p.id}`} className="deal-art">
                    <ProductArt product={p} />
                  </Link>
                ) : (
                  <div className="deal-art" aria-label="截图商品，型号待确认">
                    <Tag className="product-art" viewBox="-24 -24 72 72" />
                  </div>
                )}
                <div className="deal-main">
                  <div className="deal-badges">
                    <span className={`badge ${isCurrentDeal(price) ? "badge-green" : ""}`}>
                      {price.kind === "reference" ? "参考报价" : isCurrentDeal(price) ? "好价" : "历史好价"}
                    </span>
                    {!p && <span className="badge">型号待确认</span>}
                    {p && <span>{p.model}</span>}
                    <span>
                      收录于 {dateLabel(price.recordedAt)}
                      {price.expiresAt && ` · 截至 ${dateLabel(price.expiresAt)}`}
                    </span>
                  </div>
                  <h2>{p ? <Link href={`/products/${p.id}`}>{p.name}</Link> : price.productName}</h2>
                  <p>{price.conditions}</p>
                  <div className="deal-platform">
                    <Tag size={14} />
                    {price.platform} · {price.store}
                    <span>{eligibilityLabels[price.eligibility]}</span>
                  </div>
                </div>
                <div className="deal-value">
                  <strong>¥{money(price.amountCents)}</strong>
                  <a className="button" href={sourceHref(price.sourceUrl)} target="_blank" rel="noreferrer">
                    查看来源
                    <ArrowUpRight size={15} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={scoped.length ? "没有符合条件的记录" : "暂未收录这类价格记录"}
          description={
            scoped.length
              ? "清空搜索和筛选，继续查看当前类型的记录。"
              : prices.length
                ? "可以查看其他类型的记录。"
                : "可以先到产品库了解型号与参数。"
          }
          href={prices.length ? undefined : "/products"}
          label="浏览产品库"
        >
          {scoped.length ? (
            <button className="button" onClick={clearFilters}>
              清空条件，继续查看
            </button>
          ) : (
            prices.length > 0 && (
              <button
                className="button"
                onClick={() => {
                  setScope("all");
                  clearFilters();
                }}
              >
                查看全部记录
              </button>
            )
          )}
        </EmptyState>
      )}
    </>
  );
}

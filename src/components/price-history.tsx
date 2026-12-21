import { ArrowUpRight } from "lucide-react";
import { dateLabel, eligibilityLabels, isCurrentDeal, money, type PriceRecord } from "@/lib/domain";
import { sourceHref } from "@/lib/paths";

function PublicHistory({ prices }: { prices: PriceRecord[] }) {
  const deals = prices
    .filter((p) => p.kind === "deal" && p.eligibility === "public")
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  if (!deals.length) return null;
  const first = deals[0].recordedAt;
  const last = deals[deals.length - 1].recordedAt;
  if (first === last)
    return <p className="detail-callout">普通用户好价仅收录了 {dateLabel(first)} 一天，暂时无法判断走势。</p>;
  const amounts = deals.map((p) => p.amountCents);
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  return (
    <figure className="price-chart">
      <figcaption>
        普通用户好价 · 最低 ¥{money(min)}{" "}
        <span>
          {dateLabel(first)} 至 {dateLabel(last)}
        </span>
      </figcaption>
      <svg viewBox="0 0 480 124" role="img" aria-label="普通用户好价按收录日分布，逐条报价见下方">
        <line x1="80" y1="104" x2="460" y2="104" />
        <text x="0" y="108">
          ¥{money(min)}
        </text>
        {max !== min && (
          <>
            <line x1="80" y1="20" x2="460" y2="20" />
            <text x="0" y="24">
              ¥{money(max)}
            </text>
          </>
        )}
        {deals.map((p) => {
          const x =
            80 +
            ((Date.parse(p.recordedAt) - Date.parse(first)) / (Date.parse(last) - Date.parse(first))) * 380;
          const y = 104 - ((p.amountCents - min) / (max - min || 1)) * 84;
          return (
            <circle key={p.id} cx={x} cy={y} r="5">
              <title>{`${dateLabel(p.recordedAt)} · ¥${money(p.amountCents)} · 普通用户`}</title>
            </circle>
          );
        })}
      </svg>
    </figure>
  );
}

export function PriceHistory({ prices }: { prices: PriceRecord[] }) {
  return (
    <>
      <PublicHistory prices={prices} />
      <div className="record-list">
        {prices.map((p) => (
          <article className="price-record" key={p.id}>
            <div className="record-amount">
              <strong>¥{money(p.amountCents)}</strong>
              <span className={`badge ${isCurrentDeal(p) ? "badge-green" : ""}`}>
                {p.kind === "reference" ? "参考报价" : isCurrentDeal(p) ? "好价" : "历史好价"}
              </span>
            </div>
            <div className="record-body">
              <h3>
                {p.platform} · {p.store}
              </h3>
              <p>{p.conditions}</p>
              <div className="record-meta">
                <span>收录于 {dateLabel(p.recordedAt)}</span>
                <span>{eligibilityLabels[p.eligibility]}</span>
                {p.expiresAt && <span>截至 {dateLabel(p.expiresAt)}</span>}
              </div>
            </div>
            <a className="text-link" href={sourceHref(p.sourceUrl)} target="_blank" rel="noreferrer">
              查看来源
              <ArrowUpRight size={15} />
            </a>
          </article>
        ))}
      </div>
    </>
  );
}

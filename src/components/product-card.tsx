import { memo } from "react";
import type { Listing } from "@/data/catalog";
import { categories, dateLabel, money } from "@/lib/domain";
import Link from "./link";
import { CompareButton, FavoriteButton } from "./selection";
import { ProductArt } from "./product-art";

function keyFacts(p: Listing) {
  const facts = [
    p.capacityMah && `${p.capacityMah.toLocaleString("zh-CN")} mAh`,
    p.length,
    p.pdOutputW ? `单口 PD ${p.pdOutputW} W` : p.maxOutputW && `标称 ${p.maxOutputW} W`,
    p.weightG && `${p.weightG} g`,
  ].filter(Boolean);
  return facts.length >= 2 ? facts.join(" · ") : p.summary;
}

export const ProductCard = memo(function ProductCard({ product: p, unavailable }: { product: Listing; unavailable?: boolean }) {
  const quote = p.price;
  const href = `/products/${p.id}`;
  return (
    <article className="product-card">
      <div className="product-image">
        <Link href={href} aria-label={`查看${p.name}`}>
          <ProductArt product={p} />
        </Link>
        <span className="category-label">{p.baseProductId ? "限定版" : categories[p.category]}</span>
        <FavoriteButton id={p.id} />
      </div>
      <div className="product-card-body">
        <span className="product-model">
          {p.brand} · {p.model || p.series}
          {p.alias && ` · 目录 ${p.alias}`}
        </span>
        <h3>
          <Link href={href}>{p.name}</Link>
        </h3>
        <p className="product-summary">{keyFacts(p)}</p>
        <div className="product-card-bottom">
          {quote ? (
            <Link href={`${href}#prices`}>
              <strong className="price">¥{money(quote.amountCents)}</strong>
              <small>
                建议好价 · {dateLabel(quote.recordedAt)}
              </small>
            </Link>
          ) : (
            <span className="price-missing">{unavailable ? "好价暂不可用" : "暂无建议好价"}</span>
          )}
          <CompareButton product={p} compact />
        </div>
      </div>
    </article>
  );
});

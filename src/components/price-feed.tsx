import { useMemo } from "react";
import type { Listing } from "@/data/catalog";
import { money, dateLabel, type PriceRecord } from "@/lib/domain";
import { sourceHref } from "@/lib/paths";
import { apiOrigin, usePrices } from "./feed";
import { listing } from "@/lib/search";
import { ProductCard } from "./product-card";

export function useListings(seed: Listing[]) {
  const { prices, message, library } = usePrices();
  const products = useMemo(() => {
    if (!apiOrigin) return seed;
    const byId = new Map(prices.map((p) => [p.productId, p]));
    return library
      ? library.products.map((p) => listing(p, byId.get(p.id)))
      : seed.map((p) => ({ ...p, price: byId.get(p.id) }));
  }, [seed, prices, library]);
  return { products, message };
}
export function Deals({ listings, home = false }: { listings: Listing[]; home?: boolean }) {
  const { products, message } = useListings(listings);
  if (message) return <p role="status">{message}</p>;
  const picks = ["6-mini", "10-charger-se", "10-mini", "25-se"];
  const priced = products.filter((p) => p.price);
  const display = home
    ? [...picks.map((id) => priced.find((p) => p.id === id)), ...priced.filter((p) => !picks.includes(p.id))]
        .filter((p) => !!p)
        .slice(0, 4)
    : priced.sort((a, b) => a.price!.amountCents - b.price!.amountCents);
  return display.length ? (
    <div className="product-grid">
      {display.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  ) : (
    <p>暂未收录有可靠依据的建议好价。</p>
  );
}
export function DetailPrice({
  id,
  seed,
  detail = false,
}: {
  id: string;
  seed?: PriceRecord;
  detail?: boolean;
}) {
  const { prices, message } = usePrices(seed ? [seed] : []);
  const quote = prices.find((p) => p.productId === id);
  if (detail)
    return (
      <p className="detail-callout">
        {quote ? (
          <>
            ¥{money(quote.amountCents)} · {dateLabel(quote.recordedAt)}{" "}
            收录。仅供判断入手时机，不保证能以此价买到。
            <br />
            <a href={sourceHref(quote.sourceUrl)} target="_blank" rel="noreferrer">
              {quote.sourceLabel} ↗
            </a>
          </>
        ) : (
          message || "尚无可靠好价，预算是否足够待确认。"
        )}
      </p>
    );
  return (
    <div className="detail-price">
      <div>
        {quote ? (
          <>
            <span>建议好价 · {dateLabel(quote.recordedAt)} 收录</span>
            <strong>¥{money(quote.amountCents)}</strong>
          </>
        ) : (
          <span>{message || "暂无建议好价"}</span>
        )}
      </div>
      {quote && (
        <a className="text-link" href="#prices">
          好价依据 ↓
        </a>
      )}
    </div>
  );
}

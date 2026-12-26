import { useEffect, useState } from "react";
import type { Product } from "@/lib/domain";
import { CompareButton, FavoriteButton, useLiveSelection } from "./selection";
import { DetailPrice } from "./price-feed";
import ProductDetails from "./product-details";
import Link from "./link";

export function LiveDetail({ seed }: { seed?: Product }) {
  const { library, status } = useLiveSelection();
  const [id, setId] = useState(seed?.id);
  useEffect(() => {
    if (!seed) setId(new URLSearchParams(location.search).get("id") ?? "");
  }, [seed]);
  const p = library?.products.find((p) => p.id === id) ?? seed;
  useEffect(() => {
    if (p) document.title = `${p.brand} ${p.name} ${p.model} 参数与好价 · WattPick 瓦选`;
  }, [p]);
  if (!p)
    return status === "loading" || id === undefined ? (
      <p role="status">正在读取版本资料…</p>
    ) : (
      <p role="alert">
        暂时无法查看该版本。<Link href="/products">返回产品库</Link>
      </p>
    );
  return (
    <ProductDetails
      product={p}
      products={library?.products}
      output={library?.outputs[p.id]}
      quote={<DetailPrice id={p.id} />}
      basis={<DetailPrice id={p.id} detail />}
      favorite={<FavoriteButton id={p.id} />}
      compare={<CompareButton product={p} />}
      sidebar={<CompareButton product={p} />}
    />
  );
}

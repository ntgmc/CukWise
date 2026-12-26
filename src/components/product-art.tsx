import type { Product } from "@/lib/domain";

type Props = {
  product: Pick<Product, "id" | "image" | "name" | "model" | "category">;
  priority?: boolean;
};

export function ProductArt({ product, priority }: Props) {
  if (!product.image) {
    const battery = product.category === "powerbank";
    return (
      <svg
        className="product-art product-diagram"
        viewBox="0 0 360 260"
        role="img"
        aria-label={`${product.model} 品类示意图`}
      >
        <g stroke="#303b46" strokeWidth="4" fill="none">
          {battery ? (
            <>
              <rect x="121" y="33" width="118" height="158" rx="21" />
              <rect x="140" y="52" width="80" height="24" rx="10" fill="#303b46" />
            </>
          ) : (
            <>
              <path d="M158 74V34M202 74V34" strokeWidth="11" />
              <rect x="116" y="75" width="128" height="116" rx="22" />
            </>
          )}
          <path d="M189 101l-25 33h17l-9 28 26-36h-17z" fill="#303b46" />
        </g>
        <text x="180" y="223" textAnchor="middle" fill="currentColor" fontSize="15">
          {product.model} · 示意图
        </text>
      </svg>
    );
  }
  return (
    <img
      src={`${import.meta.env.BASE_URL}${product.image}`}
      srcSet={
        priority
          ? undefined
          : `${import.meta.env.BASE_URL}thumbs/${product.id}.webp 1x, ${import.meta.env.BASE_URL}${product.image} 2x`
      }
      alt={product.name}
      width="720"
      height="520"
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      className="product-art product-photo"
    />
  );
}

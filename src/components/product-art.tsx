import type { Product } from "@/lib/domain";

type Props = {
  product: Pick<Product, "id" | "image" | "name">;
  priority?: boolean;
};

export function ProductArt({ product, priority }: Props) {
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

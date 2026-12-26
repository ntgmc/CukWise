import { categories, type PriceRecord, type Product } from "./domain";

function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·・\-_/]/g, "");
}

function termsFor(query: string) {
  const compact = normalize(query);
  if (/^[a-z]+\d+[a-z0-9]*$/.test(compact)) return [compact];
  return query.normalize("NFKC").trim().split(/\s+/).map(normalize);
}

export function matchesQuery(value: string, query: string) {
  const text = normalize(value);
  return termsFor(query).every((term) => text.includes(term));
}

// Build once in Astro. The search dialog needs no sources, images or full product objects.
export function searchEntry(p: Product) {
  const { id, name, brand, model, series } = p;
  const text = normalize(
    [
      brand,
      name,
      model,
      categories[p.category],
      series,
      p.summary,
      ...p.tags,
      ...p.protocols,
      p.ports,
      p.maxOutputW && `${p.maxOutputW}W`,
      p.pdOutputW && `PD${p.pdOutputW}W`,
      p.capacityMah && `${p.capacityMah}mAh`,
      ...Object.values(p.specs),
    ].join(" "),
  );
  return { id, name, brand, model, series, text, alias: p.specs["官网目录标识"] ?? "" };
}
export function listing(p: Product, price?: PriceRecord) {
  return {
    ...searchEntry(p),
    category: p.category,
    image: p.image,
    tags: p.tags,
    protocols: p.protocols,
    baseProductId: p.baseProductId,
    capacityMah: p.capacityMah,
    weightG: p.weightG,
    pdOutputW: p.pdOutputW,
    maxOutputW: p.maxOutputW,
    summary: p.summary,
    length: p.specs["线材长度"],
    price,
  };
}
export type SearchEntry = ReturnType<typeof searchEntry>;

export function searchProducts<T extends SearchEntry>(entries: T[], query: string) {
  const compact = normalize(query);
  if (!compact) return entries;
  const terms = termsFor(query);
  const rank = (p: SearchEntry) => {
    const model = normalize(p.model);
    if (model === compact || normalize(p.name) === compact || normalize(p.alias) === compact) return 0;
    if (model.startsWith(compact) || normalize(p.name).includes(compact)) return 1;
    return 2;
  };
  return entries
    .filter((p) => terms.every((term) => p.text.includes(term)))
    .sort((a, b) => rank(a) - rank(b));
}

export function matchesProduct(product: Product, query: string) {
  return searchProducts([searchEntry(product)], query).length > 0;
}

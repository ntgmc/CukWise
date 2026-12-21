import type { Listing } from "../data/catalog";
import { categories, currentPrice } from "./domain";
import { searchProducts } from "./search";

export const powers = ["20", "45", "65", "100", "140"];
export const budgets = ["5000", "10000", "20000", "30000"];
export const protocols = ["PD", "PPS", "小米澎湃秒充", "UFCS"];
export const capacities = ["10000", "15000", "20000", "25000"];

export function readFilters(params: URLSearchParams) {
  function option(key: string, options: string[], fallback = "") {
    const value = params.get(key);
    return value && options.includes(value) ? value : fallback;
  }
  return {
    category: option("category", Object.keys(categories), "all"),
    favorites: params.get("favorites") === "1",
    editions: params.get("editions") === "1",
    q: params.get("q") ?? "",
    tag: params.get("tag") ?? "",
    power: option("power", powers),
    budget: option("budget", budgets),
    capacity: option("capacity", capacities),
    protocol: option("protocol", protocols),
    sort: option("sort", ["weight", "power", "pd", "price"], "default"),
  };
}
export const defaults = readFilters(new URLSearchParams());
export type Filters = typeof defaults;

export function writeFilters(params: URLSearchParams, filters: Filters) {
  for (const key of Object.keys(defaults) as (keyof Filters)[]) {
    const value = filters[key];
    if (value === defaults[key]) params.delete(key);
    else params.set(key, value === true ? "1" : String(value));
  }
}

export function filterListings(products: Listing[], f: Filters, favorites: string[]) {
  const price = (p: Listing) => currentPrice(p.prices, p.id)?.amountCents ?? Infinity;
  const filtered = searchProducts(products, f.q).filter(
    (p) =>
      (f.category === "all" || p.category === f.category) &&
      (!f.favorites || favorites.includes(p.id)) &&
      (!f.tag || p.tags.includes(f.tag)) &&
      (f.editions || f.favorites || f.q.trim() || !p.baseProductId) &&
      (!f.power || (p.pdOutputW ?? 0) >= Number(f.power)) &&
      (!f.capacity || (p.capacityMah ?? 0) >= Number(f.capacity)) &&
      (!f.budget || price(p) <= Number(f.budget)) &&
      (!f.protocol || p.protocols.some((value) => value.startsWith(f.protocol))),
  );
  switch (f.sort) {
    case "weight":
      return filtered.sort((a, b) => (a.weightG ?? Infinity) - (b.weightG ?? Infinity));
    case "power":
      return filtered.sort((a, b) => (b.maxOutputW ?? 0) - (a.maxOutputW ?? 0));
    case "pd":
      return filtered.sort((a, b) => (b.pdOutputW ?? 0) - (a.pdOutputW ?? 0));
    case "price":
      return filtered
        .map((p) => ({ p, price: price(p) }))
        .sort((a, b) => a.price - b.price)
        .map((row) => row.p);
    default:
      return filtered;
  }
}

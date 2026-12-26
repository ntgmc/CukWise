import productData from "./products.json" with { type: "json" };
import priceData from "./prices.json" with { type: "json" };
import readingData from "./readings.json" with { type: "json" };
import reviewData from "./reviews.json" with { type: "json" };
import type { PublicReview, Reading, PriceRecord } from "../lib/domain";
import { readingKinds } from "../lib/domain";
import { listing } from "../lib/search";
import { choice, day, object, safeUrl, text, validatePrice, validateProduct } from "../lib/validation";

function uniqueIds<T extends { id: string }>(items: T[], label: string): T[] {
  if (new Set(items.map(item => item.id)).size !== items.length) throw new Error(`${label}存在重复标识。`);
  return items;
}
const products = uniqueIds(productData.map(validateProduct), "产品");
const ids = new Set(products.map(p => p.id));
function requireProduct(id: string) {
  if (!ids.has(id)) throw new Error(`产品标识不存在：${id}`);
  return id;
}
for (const p of products) {
  if (p.baseProductId) {
    requireProduct(p.baseProductId);
    if (p.baseProductId === p.id || products.find(base => base.id === p.baseProductId)?.baseProductId) throw new Error(`产品版本关联无效：${p.id}`);
  }
}
const prices = new Map<string, PriceRecord>();
// Only the standalone static site and the Node initializer consume seed prices.
const seed = import.meta.env?.PUBLIC_API_URL ? [] : priceData;
for (const price of seed.map(validatePrice)) {
  if (prices.has(price.productId)) throw new Error(`同一版本只能收录一个建议好价：${price.productId}`);
  prices.set(requireProduct(price.productId), price);
}
const readings: Reading[] = uniqueIds(readingData.map(value => {
  const v = object(value);
  if (!Array.isArray(v.productIds)) throw new Error("文章关联产品必须为数组。");
  return { id: text(v.id, "文章标识", 80), productIds: v.productIds.map(id => requireProduct(text(id, "关联产品", 80))),
    title: text(v.title, "文章标题", 160), description: text(v.description, "文章简介", 1000), author: text(v.author, "作者", 100), date: day(v.date, "文章日期"), url: safeUrl(v.url),
    kind: choice(v.kind ?? "guide", Object.keys(readingKinds) as (keyof typeof readingKinds)[], "资料类型") };
}), "文章");
const publicReviewKeys = new Set(["id", "productId", "nickname", "device", "title", "content", "createdAt", "sourceUrl", "sourceLabel"]);
export function validatePublicReview(value: unknown): PublicReview {
  const v = object(value);
  if (Object.keys(v).some(key => !publicReviewKeys.has(key))) throw new Error("评价文件只能包含公开字段，请移除其他信息。");
  return { id: text(v.id,"评价标识",80), productId:requireProduct(text(v.productId,"关联产品",80)), nickname:text(v.nickname,"署名",100),
    device:text(v.device,"设备",200,0), title:text(v.title,"评价标题",160), content:text(v.content,"评价正文",5000), createdAt:day(v.createdAt,"评价日期"),
    sourceUrl:safeUrl(v.sourceUrl),sourceLabel:text(v.sourceLabel,"评价来源",100) };
}
const reviews = uniqueIds((reviewData as unknown[]).map(validatePublicReview), "评价");
const published = new Map(products.filter(p => p.status === "published").map(p => [p.id, p]));
export const getProducts = () => [...published.values()];
export const getProduct = (id: string) => published.get(id);
export const getPrices = () => [...prices.values()].filter(p => published.has(p.productId));
export const getPrice = (id: string) => prices.get(id);

export function getListings() {
  return getProducts().map(p => listing(p,getPrice(p.id)));
}
export type Listing = ReturnType<typeof getListings>[number];
export function getDealListings() {
  // Deals never search the full specification index.
  return getListings().filter(p => import.meta.env?.PUBLIC_API_URL || p.price).map(p => ({ ...p, text: "" }));
}
export const getReadings = () => [...readings].sort((a, b) => b.date.localeCompare(a.date));
export const getPublicReviews = (productId?: string) => reviews.filter(r => getProduct(r.productId) && (!productId || r.productId === productId));

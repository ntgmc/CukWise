import productData from "./products.json";
import priceData from "./prices.json";
import readingData from "./readings.json";
import reviewData from "./reviews.json";
import purchaseData from "./purchase-links.json";
import type { PublicReview, Reading, PriceRecord } from "../lib/domain";
import { priceDay, readingKinds } from "../lib/domain";
import { searchEntry } from "../lib/search";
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
const purchaseLinks = new Map(Object.entries(purchaseData).map(([id, url]) => [requireProduct(id), safeUrl(url)]));
const prices = uniqueIds(priceData.map(value => {
  const price = { ...validatePrice(value), id: text(value.id, "价格标识", 80) };
  if (price.productId !== null) requireProduct(price.productId);
  return price;
}), "价格");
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
export function getPrices(): PriceRecord[] {
  const today = priceDay();
  return prices.filter(p => !p.archived && p.recordedAt <= today && (p.productId === null || published.has(p.productId)))
    .sort((a,b) => b.recordedAt.localeCompare(a.recordedAt));
}

export function getListings() {
  const prices = getPrices().filter(price => price.eligibility === "public");
  return getProducts().map(p => ({
    ...searchEntry(p), category: p.category, image: p.image, tags: p.tags, protocols: p.protocols,
    baseProductId: p.baseProductId, capacityMah: p.capacityMah, weightG: p.weightG,
    pdOutputW: p.pdOutputW, maxOutputW: p.maxOutputW, summary: p.summary,
    length: p.specs["线材长度"], prices: prices.filter(price => price.productId === p.id),
  }));
}
export type Listing = ReturnType<typeof getListings>[number];
export const getReadings = () => [...readings].sort((a, b) => b.date.localeCompare(a.date));
export const getPurchaseUrl = (id: string) => purchaseLinks.get(id);
export const getPublicReviews = (productId?: string) => reviews.filter(r => getProduct(r.productId) && (!productId || r.productId === productId));

import { test } from "node:test";
import assert from "node:assert/strict";
import archive from "../docs/archive/prices.json";
import {
  getProducts,
  getPrices,
  getPrice,
  getProduct,
  getPublicReviews,
  getReadings,
  validatePublicReview,
} from "../src/data/catalog";
import { guides, guidesForCategory } from "../src/data/guides";
import { compareRows, specValue } from "../src/lib/domain";
import { centsFromInput, validateProduct, validatePrice } from "../src/lib/validation";
import { withBase, withoutBase, sourceHref } from "../src/lib/paths";
const product = (id: string) => getProduct(id)!;
test("project paths preserve queries, fragments and local proof images", () => {
  assert.equal(
    withBase("/products/15-ultra?source=compare#prices", "/CukWise/"),
    "/CukWise/products/15-ultra/?source=compare#prices",
  );
  assert.equal(withBase("/", "/CukWise"), "/CukWise/");
  assert.equal(withBase("/compare?ids=6-power,15-ultra", "/"), "/compare/?ids=6-power,15-ultra");
  assert.equal(withBase("https://example.com/a", "/CukWise"), "https://example.com/a");
  assert.equal(withBase("#prices", "/CukWise"), "#prices");
  assert.equal(withoutBase("/CukWise/products/", "/CukWise/"), "/products/");
  assert.equal(withoutBase("/CukWise-other/products/", "/CukWise"), "/CukWise-other/products/");
  for (const base of ["/", "/WattPick/", "/CukWise/"])
    assert.equal(
      sourceHref("images/prices/1025-discount-guide.webp", base),
      base + "images/prices/1025-discount-guide.webp",
    );
  assert.equal(sourceHref("https://example.com/source", "/CukWise"), "https://example.com/source");
});
test("all 74 screenshot records remain in the archive, not in live data", () => {
  const imported = archive.filter((p) => p.id.startsWith("shot-1025-"));
  assert.equal(imported.length, 74);
  assert.equal(imported.filter((p) => p.kind === "deal").length, 29);
  assert.equal(imported.filter((p) => p.kind === "reference").length, 45);
  const record = (id: string) => imported.find((p) => p.id === `shot-1025-${id}`)!;
  assert.equal(record("r04-oct25-1").amountCents, 1500);
  assert.equal(record("r04-oct25-2").amountCents, 1170);
  assert.equal(record("r13-oct25").productId, "6-card");
  assert.equal(record("r13-double11").productId, null);
  assert.equal(record("r25-double11").productId, "cp26-cable");
  assert.equal(record("r26-oct25").productId, "10-charger-se");
  assert.equal(record("r41-double11").productId, null);
  assert.equal(record("r46-double11").amountCents, 23600);
  assert(imported.every((p) => p.conditions.includes("购买用券：") && p.expiresAt === null));
  assert.equal(getPrice("cp26-cable"), undefined);
  assert.equal(getPrice("energy600"), undefined);
  assert.equal(getPrice("10-charger-se")?.amountCents, 7000);
  assert.equal(getPrice("6-card-2026"), undefined);
  assert.equal(getPrices().length, new Set(getPrices().map((x) => x.productId)).size);
  for (const old of imported) assert.throws(() => validatePrice(old));
});
test("suggested prices require a specific version, cents, date and a trusted source format", () => {
  const p = getPrices()[0];
  assert.equal(centsFromInput("12.30"), 1230);
  for (const v of ["-1", "1.234", "1e3", ""]) assert.throws(() => centsFromInput(v));
  for (const bad of [
    { productId: null },
    { amountCents: 1.1 },
    { amountCents: 0 },
    { recordedAt: "2026-02-30" },
    { recordedAt: "2099-01-01" },
    { conditions: "旧活动" },
    { sourceLabel: "" },
  ])
    assert.throws(() => validatePrice({ ...p, ...bad }));
  for (const sourceUrl of [
    "images/prices/../private.webp",
    "images/prices/source.svg",
    "//example.com/source.webp",
    "javascript:alert(1)",
  ])
    assert.throws(() => validatePrice({ ...p, sourceUrl }));
});
test("comparison includes brand and union of custom fields", () => {
  const rows = compareRows([
    { ...product("6-card"), specs: { 线材长度: "数据线：1 m" } },
    { ...product("qb826"), specs: { 电池技术: "硅碳负极" } },
  ]);
  assert.deepEqual(rows.find((r) => r.key === "brand")?.values, ["酷态科", "紫米"]);
  assert.deepEqual(rows.find((r) => r.key === "extra:线材长度")?.values, ["数据线：1 m", "—"]);
  assert.deepEqual(rows.find((r) => r.key === "extra:电池技术")?.values, ["—", "硅碳负极"]);
});
test("catalog keeps port power, editions and cable ratings distinct", () => {
  assert.equal(product("10-power").maxOutputW, 150);
  assert.equal(product("10-power").pdOutputW, 100);
  assert.equal(product("10-plus").pdOutputW, 70);
  assert.equal(product("15-ultra").inputW, 165);
  assert.equal(product("car6").ports, "自带伸缩 USB-C 线 × 1 / USB-A × 1");
  assert.equal(product("car6").maxOutputW, 77);
  assert.equal(product("cable-atoc").model, "CTC310N");
  assert.equal(product("cable-atoc").ports, "USB-C 转 USB-C");
  assert.equal(product("6-card-2024").model, "AC65B2");
  assert.equal(product("6-card-2026").model, "AD652S");
  assert.notEqual(product("6-card-2026").image, product("6-card").image);
  assert.equal(product("cable-240").specs["最大电流"], "6 A");
  assert.equal(product("cable-240-braid").specs["最大电流"], "5 A");
  assert.equal(product("cable-100-15").maxOutputW, 100);
});
test("specifications distinguish unknown, inapplicable and battery energy", () => {
  assert.equal(specValue(product("energy600"), "capacityMah"), "512 Wh（25.6 V，20 Ah）");
  assert.equal(specValue(product("6-card-2026"), "weightG"), "未公开");
  assert.equal(specValue(product("6-card"), "capacityMah"), "不适用");
  assert.equal(specValue(product("6-card"), "inputW"), "见输入规格");
  assert.equal(specValue(product("battery-aa"), "capacityMah"), "未公开");
  assert.equal(specValue(product("fan-desk"), "maxOutputW"), "不适用");
  assert.equal(specValue(product("cable-240"), "pdOutputW"), "不适用");
});
test("only safe media paths and public review fields are accepted", () => {
  const p = product("6-card");
  for (const image of ["https://example.com/p.webp", "images/products/../p.webp", "images/products/p.svg"])
    assert.throws(() => validateProduct({ ...p, image }));
  for (const invalid of [{ brand: "" }, { specImages: ["../private.webp"] }, { sourceUrl: "javascript:alert(1)" }])
    assert.throws(() => validateProduct({ ...p, ...invalid }));
  assert.equal(validateProduct(p).image, p.image);
  assert.throws(() => validatePublicReview({ ...getPublicReviews()[0], privateNote: "hidden" }));
  assert(guides.length >= 8 && getReadings().length >= 65 && getPublicReviews().length >= 20);
  assert(getProducts().every((p) => guidesForCategory(p.category).length));
});

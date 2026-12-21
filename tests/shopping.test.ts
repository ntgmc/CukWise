import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PriceHistory } from "../src/components/price-history";
import assert from "node:assert/strict";
import { getListings, getProducts, getPrices } from "../src/data/catalog";
import { publicQuote, priceDay } from "../src/lib/domain";
import { defaults, filterListings, readFilters, writeFilters } from "../src/lib/filters";
import { searchProducts } from "../src/lib/search";
import { recommend, validateRecommendation } from "../src/lib/recommend";

const listings = getListings();
const products = getProducts();
const prices = getPrices();

test("exact model and official aliases precede related editions and remain searchable with separators", () => {
  assert.equal(searchProducts(listings, "AD 653")[0].id, "6-mini");
  assert.equal(searchProducts(listings, "AD652S-NY")[0].id, "6-card-2026");
  assert.deepEqual(
    searchProducts(listings, "ＰＢ２００Ｕ").map((p) => p.id),
    ["15-ultra", "15-ultra-2025"],
  );
});

test("catalog filters round trip and never use a reference quote to pass the budget", () => {
  const params = new URLSearchParams(
    "category=powerbank&capacity=20000&power=65&sort=pd&budget=20000&source=guide",
  );
  const filters = readFilters(params);
  const matches = filterListings(listings, filters, []);
  assert.deepEqual(
    matches.map((p) => p.id),
    ["25-se"],
  );
  const noBudget = filterListings(listings, { ...filters, budget: "" }, []);
  assert(noBudget.some((p) => p.id === "15-power"));
  assert.equal(noBudget[0].pdOutputW, 140);
  writeFilters(params, defaults);
  assert.equal(params.toString(), "source=guide");
  writeFilters(params, filters);
  assert.deepEqual(readFilters(params), filters);
  assert.deepEqual(readFilters(new URLSearchParams("capacity=NaN&sort=bad&category=unknown")), defaults);
});

test("quotation eligibility, recorded day and expiration are independent", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-10-31T16:00:00Z") });
  assert.equal(priceDay(), "2026-11-01");
  const deal = prices.find((p) => p.productId === "10-power" && p.kind === "deal")!;
  const expired = { ...deal, expiresAt: "2026-10-31" };
  const member = { ...deal, eligibility: "member" as const, amountCents: 100 };
  const future = { ...deal, recordedAt: "2026-11-02" };
  assert.equal(publicQuote([member, future], "10-power"), undefined);
  assert.equal(publicQuote([member, expired, future], "10-power")?.label, "历史低价");
  assert.equal(publicQuote([member, expired, deal], "10-power")?.record, deal);
});

test("a chart needs public deals on distinct days and excludes other conditions", () => {
  const deal = prices.find((p) => p.kind === "deal" && p.eligibility === "public")!;
  const records = [
    deal,
    { ...deal, id: "member", eligibility: "member" as const, recordedAt: "2026-10-29" },
    { ...deal, id: "reference", kind: "reference" as const, recordedAt: "2026-10-28" },
  ];
  const render = () => renderToStaticMarkup(createElement(PriceHistory, { prices: records }));
  assert.doesNotMatch(render(), /<svg[^>]+role="img"/);
  records.push({ ...deal, id: "earlier", recordedAt: "2026-10-25" });
  const chart = render().split("</figure>")[0];
  assert.equal(chart.match(/<circle /g)?.length, 2);
  assert.match(chart, /<title>2026\.10\.25 · ¥.+ · 普通用户<\/title>/);
  assert.doesNotMatch(chart, /2026.10.2[89]|NaN/);
});

test("the requested model is assessed even when excluded from the top three", () => {
  const input = validateRecommendation({
    category: "charger",
    device: "laptop100",
    scenario: "desk",
    preferCable: false,
    multipleDevices: false,
  });
  const result = recommend(products, prices, input, "6-mini");
  assert.match(result.checked?.issues?.join("") ?? "", /65 W.*100 W/);
  assert(result.results.every((r) => r.product.pdOutputW! >= 100));
  const limited = recommend(products, prices, { ...input, device: "laptop65", maxWeight: 100 }, "6-card-2026");
  assert.equal(limited.checked?.constraintsConfirmed, false);
  assert(limited.results.every((r) => !r.product.baseProductId));
  const unknown = recommend(products, prices, { ...input, category: "powerbank" }, "cp26-cable");
  assert.match(unknown.checked?.issues?.join("") ?? "", /未公开/);
});

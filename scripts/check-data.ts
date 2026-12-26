import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getProducts, getPrices, getReadings, getPublicReviews } from "../src/data/catalog";
import { guides, guidesForCategory } from "../src/data/guides";
import { day, safeUrl, text } from "../src/lib/validation";
import { devices, deviceById, ppsSource } from "../src/data/devices";
import { outputs } from "../src/data/outputs";
import { brands, parseRequest } from "../src/lib/request";

assert.equal(devices.length, deviceById.size, "Duplicate device ID");
safeUrl(ppsSource);
for (const d of devices) {
  safeUrl(d.source);
  assert.deepEqual(parseRequest(d.name).need.devices, [d.id], `Unrecognized device ${d.name}`);
  assert(d.watts > 0 && (d.protocol !== "PD" || d.volts));
}
for (const p of getProducts()) assert(brands.includes(p.brand), `Missing brand ${p.brand}`);
for (const [id, paths] of Object.entries(outputs)) {
  const p = getProducts().find((p) => p.id === id);
  assert(p && ["charger", "powerbank"].includes(p.category), `Unknown power source ${id}`);
  for (const group of [paths.single, ...(paths.simultaneous ?? []), ...(paths.lowPairs ?? []), paths.low || []]) {
    assert.equal(new Set(group.map((port) => port.name)).size, group.length, `Repeated port ${id}`);
    for (const port of group) {
      assert(port.limit > 0);
      for (const [v, a] of Object.entries(port.pd ?? {}))
        assert(Number(v) * a <= (p.pdOutputW ?? 0) + 0.05 && a > 0, `Invalid PDO ${id} ${v} V / ${a} A`);
    }
  }
}

for (const file of new Set([
  ...getProducts().flatMap((p) => [p.image, ...p.specImages].filter(Boolean)),
  ...getPrices()
    .map((p) => p.sourceUrl)
    .filter((source) => source.startsWith("images/")),
])) {
  const bytes = readFileSync(new URL(`../public/${file}`, import.meta.url));
  assert(
    bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP",
    `${file} must be a WebP image`,
  );
}
assert(new Set(guides.map((guide) => guide.id)).size === guides.length, "Duplicate guide ID");
for (const guide of guides) {
  assert(/^[a-z0-9-]+$/.test(guide.id), `Invalid guide ID: ${guide.id}`);
  text(guide.title, "指南标题", 160);
  day(guide.updatedAt, "指南核对日期");
  assert(guide.sections.length && guide.checklist.length && guide.sources.length, `Incomplete guide: ${guide.id}`);
  assert(guide.picks.length <= 4, "Comparison supports at most four products");
  for (const pick of guide.picks)
    assert(
      getProducts().some((p) => p.id === pick.productId),
      `Unknown guide product: ${pick.productId}`,
    );
  for (const source of guide.sources) safeUrl(source.url);
}
for (const product of getProducts())
  assert(guidesForCategory(product.category).length > 0, `No category guide: ${product.id}`);
console.log(
  `Data valid: ${getProducts().length} products, ${getPrices().length} prices, ${getReadings().length} readings, ${getPublicReviews().length} summaries, ${guides.length} guides.`,
);
console.log(
  `Coverage: ${new Set(getProducts().map((p) => p.brand)).size} brands, ${getProducts().filter((p) => !p.image).length} category illustrations.`,
);

import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const site = "https://wattpick.aktools.cn";
const api = "https://wattpick-api.aktools.cn";
const sha = process.env.GITHUB_SHA;
const mode = process.argv[2];
assert.ok(mode === "dist" || mode === "live", "Specify dist or live");
assert.match(sha ?? "", /^[0-9a-f]{40}$/);

if (mode === "live") {
  for (let i = 0; i < 24; i++) {
    const res = await fetch(`${site}/`, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (res.ok && res.headers.get("x-wattpick-commit") === sha) {
      assert.ok((await res.text()).includes(`rel="canonical" href="${site}/"`));
      break;
    }
    if (i === 23) throw new Error("正式域名仍未返回本次提交，请核对部署和边缘缓存。");
    await delay(5000);
  }
}

const preflight = await fetch(`${api}/feedback`, {
  method: "OPTIONS", redirect: "error", signal: AbortSignal.timeout(10000),
  headers: { Origin: site, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
});
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get("access-control-allow-origin"), site);
assert.match(preflight.headers.get("access-control-allow-methods") ?? "", /POST/);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET") return route.abort();
    if (url.href === `${api}/prices`) return route.continue();
    if (url.origin !== site) return route.abort();
    if (mode === "live") return route.continue();
    return route.fulfill({ path: `dist${url.pathname}${url.pathname.endsWith("/") ? "index.html" : ""}` });
  });
  const [response, document] = await Promise.all([
    page.waitForResponse(`${api}/prices`, { timeout: 15000 }),
    page.goto(`${site}/deals/`),
  ]);
  assert.equal(document.status(), 200);
  if (mode === "live") assert.equal(await document.headerValue("x-wattpick-commit"), sha);
  assert.equal(response.status(), 200);
  assert.equal(await response.request().headerValue("accept"), "application/vnd.wattpick.catalog+json");
  assert.ok(await response.headerValue("etag"));
  assert.equal(await response.headerValue("access-control-allow-origin"), site);
  const { prices, library } = await response.json();
  assert.ok(library?.products?.length && library.devices?.length && library.outputs && prices?.length,
    "需要支持动态目录和好价的新版后端。");
  const displayed = page.locator(".product-card .price");
  await displayed.nth(prices.length - 1).waitFor({ state: "visible", timeout: 10000 });
  const amounts = (await displayed.allTextContents()).map((text) => Math.round(Number(text.replace(/[¥,]/g, "")) * 100));
  assert.deepEqual(amounts, prices.map((price) => price.amountCents).sort((a, b) => a - b));
  console.log(`${mode} · ${site} · ${library.products.length} versions · ${prices.length} live prices verified`);
} finally {
  await browser.close();
}

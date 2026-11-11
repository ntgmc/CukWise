import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

for (const width of [320, 375, 768, 1440]) {
  test(`home product actions and prices fit enlarged text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const feature = await page.locator(".hero-product").boundingBox();
    const power = await page.locator(".hero-product-spec").boundingBox();
    expect(power!.x + power!.width).toBeLessThanOrEqual(feature!.x + feature!.width);
    for (const card of await page.locator(".product-card").all()) {
      const frame = await card.boundingBox();
      const action = await card.getByRole("button", { name: "加入对比", exact: true }).boundingBox();
      expect(action!.x + action!.width).toBeLessThanOrEqual(frame!.x + frame!.width);
    }
    for (const row of await page.locator(".price-list-row").all()) {
      const frame = await row.boundingBox();
      expect(frame!.x + frame!.width).toBeLessThanOrEqual(width);
    }
    const preview = page.locator(".decision-preview");
    expect(await preview.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    if (width < 400) expect((await page.locator(".preview-products > div").first().boundingBox())!.width).toBeGreaterThanOrEqual(100);
    await page.locator(".product-card").first().getByRole("button", { name: "加入对比", exact: true }).click();
    await expect(page.locator(".tray-title b")).toHaveText("1");
    await page.locator(".preview-link").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".compare-product-head")).toHaveCount(2);
    await page.goto(`${base}/`);
    await page.locator(".price-list-row").first().click();
    await expect(page).toHaveURL(/\/products\/[^/]+\/#prices$/);
    await expect(page.locator("#prices h2")).toBeInViewport();
  });
}

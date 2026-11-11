import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

for (const width of [320, 375, 1440]) {
  test(`product details remain readable with enlarged text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const id of ["10-plus", "10-fusion", "fan-plus-clip", "cable-ultra", "lightning-adapter", "6-power"]) {
      await page.goto(`${base}/products/${id}/`);
      await expect(page.locator(".product-detail")).toBeVisible();
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id).toBe(true);
      for (const action of await page.locator(".detail-actions .button").all()) {
        const box = await action.boundingBox();
        expect(box!.x, id).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, id).toBeLessThanOrEqual(width);
      }
      if (width < 400) {
        const value = await page.locator(".spec-list dd").first().boundingBox();
        expect(value!.width, id).toBeGreaterThanOrEqual(180);
        const alternative = page.locator(".alternative-list > div > span").first();
        if (await alternative.count()) expect((await alternative.boundingBox())!.width, id).toBeGreaterThanOrEqual(180);
      }
      const specifications = page.locator('.detail-tabs a[href="#specs"]');
      await specifications.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#specs h2")).toBeInViewport();
      await page.locator(".official-specs summary").click();
      await expect(page.locator(".official-specs img").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id).toBe(true);
    }
  });
}

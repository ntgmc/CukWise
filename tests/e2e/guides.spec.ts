import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
const guides = ["phone-power", "laptop-pd", "desk-charging", "usb-cables", "travel-kit", "car-charging", "modular-accessories", "portable-station"];

for (const width of [320, 375, 1440]) {
  test(`guides reflow and open their product comparisons at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const id of guides) {
      await page.goto(`${base}/guides/${id}/`);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id).toBe(true);
      const compare = page.locator(".guide-checklist .button");
      const action = await compare.boundingBox();
      const panel = await page.locator(".guide-checklist").boundingBox();
      expect(action!.x + action!.width, id).toBeLessThanOrEqual(panel!.x + panel!.width);
      if (width < 400) expect((await page.locator(".guide-picks > a > span").first().boundingBox())!.width, id).toBeGreaterThanOrEqual(180);
    }
    const ids = new URL(await page.locator(".guide-checklist .button").getAttribute("href") || "", page.url()).searchParams.get("ids")!.split(",");
    await page.locator(".guide-checklist .button").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".compare-product-head")).toHaveCount(ids.length);
  });
}

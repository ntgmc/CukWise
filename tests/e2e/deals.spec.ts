import { test, expect } from "@playwright/test";
const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
for (const width of [320, 375, 768, 1440])
  test(`curated prices fit ${width}px and lead back to evidence`, async ({ page }) => {
    await page.setViewportSize({ width, height: 830 });
    await page.goto(`${base}/deals/`);
    await expect(page.locator(".product-card")).toHaveCount(14);
    await expect(page.locator("main")).not.toContainText("SP012");
    await expect(page.locator("main")).not.toContainText(/用券|参考报价|历史低价|当前好价/);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const card = page.locator(".product-card").filter({ hasText: "PB1165MI" });
    await expect(card).toContainText("¥179");
    await card.locator(".product-card-bottom a").click();
    await expect(page.locator("#prices a")).toHaveAttribute("href", `${base}/images/prices/pb1165mi.webp`);
  });

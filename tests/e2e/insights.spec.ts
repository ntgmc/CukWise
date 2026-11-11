import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

for (const width of [320, 375, 1440]) {
  test(`reading search is directly reachable and recoverable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${base}/insights/`);
    await page.locator('astro-island[component-url*="insights"]:not([ssr])').waitFor();
    const nav = page.getByRole("navigation", { name: "选购资料栏目" });
    await nav.getByRole("link", { name: "外部资料", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#sources$/);
    const search = page.getByRole("textbox", { name: "搜索选购资料" });
    await expect(search).toBeInViewport();
    await page.keyboard.press("Tab");
    await expect(search).toBeFocused();
    const sources = page.locator("#sources");
    const allCount = await sources.locator(".reading-card").count();
    await page.getByLabel("资料品类").selectOption("powerbank");
    const review = page.getByRole("button", { name: "深度评测", exact: true });
    await review.click();
    await search.fill("不存在的很长型号ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
    await expect(sources.locator(".empty-state")).toBeVisible();
    await search.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "清除搜索" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await expect(review).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("资料品类")).toHaveValue("powerbank");
    await expect(sources.locator(".reading-card")).not.toHaveCount(0);
    await search.fill("仍然不存在的型号");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "清空条件，重新查找" }).click();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue("");
    await expect(page.getByLabel("资料品类")).toHaveValue("all");
    await expect(page.getByRole("button", { name: "全部资料", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(sources.locator(".reading-card")).toHaveCount(allCount);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await nav.getByRole("link", { name: "评测摘要", exact: true }).click();
    await expect(page).toHaveURL(/#summaries$/);
    await expect(page.getByRole("heading", { name: "评测重点，先读几条" })).toBeInViewport();
  });
}

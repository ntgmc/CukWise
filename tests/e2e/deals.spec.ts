import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

test("empty deal filters recover without leaving the selected price type", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/deals/`);
  await page.locator("astro-island[component-export='DealExplorer']:not([ssr])").waitFor();
  const reference = page.getByRole("button", { name: "参考报价", exact: true });
  await reference.click();
  await expect(reference).toHaveAttribute("aria-pressed", "true");
  const count = await page.locator(".deal-card").count();
  expect(count).toBeGreaterThan(0);
  await page.getByLabel("产品分类").selectOption("charger");
  await page.getByLabel("适用条件").selectOption("member");
  await expect(page.locator(".empty-state")).toContainText("没有符合条件的记录");
  await expect(page.locator(".empty-state")).not.toContainText("好价还在整理");
  await page.getByRole("button", { name: "清空条件，继续查看" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("产品分类")).toBeFocused();
  await expect(page.getByLabel("产品分类")).toHaveValue("all");
  await expect(page.getByLabel("适用条件")).toHaveValue("all");
  await expect(reference).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".deal-card")).toHaveCount(count);
  await page.getByRole("button", { name: "历史好价", exact: true }).click();
  await expect(page.locator(".empty-state")).toContainText("暂未收录这类价格记录");
  await page.getByRole("button", { name: "查看全部记录", exact: true }).click();
  await expect(page.getByRole("button", { name: "全部记录", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".deal-card")).not.toHaveCount(0);
});

for (const width of [320, 375, 768, 1440]) {
  test(`deal cards and source actions reflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${base}/deals/`);
    await page.locator("astro-island[component-export='DealExplorer']:not([ssr])").waitFor();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const first = page.locator(".deal-card").first();
    const source = first.getByRole("link", { name: "查看来源" });
    await source.focus();
    await expect(source).toBeFocused();
    const card = await first.boundingBox();
    const action = await source.boundingBox();
    expect(action!.x).toBeGreaterThanOrEqual(card!.x);
    expect(action!.x + action!.width).toBeLessThanOrEqual(card!.x + card!.width);
    await expect(source).toHaveAttribute("href", /^(https:\/\/|\/CukWise\/images\/|\/images\/)/);
    await page.getByLabel("适用条件").selectOption("member");
    await expect(page.locator(".empty-state")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
const route = (query = "") => `${base}/products/${query}`;

for (const width of [320, 375]) {
  test(`mobile filters preserve selections while collapsed at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(route());
    const toggle = page.getByRole("button", { name: /筛选条件|收起筛选/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("combobox", { name: "单口 PD 最低功率" })).not.toBeVisible();
    await expect(page.locator(".product-card")).toHaveCount(96);
    await page.evaluate(() => document.fonts.ready);
    expect((await page.locator(".product-card").first().boundingBox())!.y).toBeLessThan(812);
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("combobox", { name: "单口 PD 最低功率" }).selectOption("65");
    await page.getByRole("combobox", { name: "筛选快充协议" }).selectOption("PD");
    const count = await page.locator(".product-card").count();
    expect(count).toBeGreaterThan(0);
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
    await expect(page.getByLabel("已选条件")).toHaveText("已选：单口 PD ≥ 65 W · PD");
    await expect(page.locator(".product-card")).toHaveCount(count);
    await page.reload();
    await expect(page.getByLabel("已选条件")).toContainText("65 W");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".product-card")).toHaveCount(count);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(toggle).not.toBeVisible();
    await expect(page.getByRole("combobox", { name: "单口 PD 最低功率" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "单口 PD 最低功率" })).toHaveValue("65");
    await page.setViewportSize({ width, height: 812 });
    await toggle.click();
    await page.setViewportSize({ width: 1440, height: 900 });
    const preferences = (await page.locator(".catalog-subfilters").boundingBox())!;
    const scope = (await page.locator(".catalog-filter-heading").boundingBox())!;
    expect(Math.abs(preferences.y - scope.y)).toBeLessThan(1);
    expect(preferences.x + preferences.width).toBeLessThanOrEqual(scope.x);
    await page.setViewportSize({ width, height: 812 });
    await toggle.click();
    await page.getByRole("checkbox", { name: "只看收藏" }).check();
    await expect(page.locator(".empty-state")).toContainText("还没有收藏产品");
    await page.getByRole("button", { name: "清空筛选", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "只看收藏" })).toBeChecked();
    await expect(page.getByLabel("已选条件")).toHaveCount(0);
    await expect(page).toHaveURL(/\?favorites=1$/);
  });
}

test("shared mobile filters expose all selected conditions and recover from no results", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(route("?tag=很长的未知使用偏好ABCDEFGHIJKLMNOPQRSTUVWXYZ&editions=1&power=140&protocol=PD&budget=5000"));
  const toggle = page.getByRole("button", { name: /筛选条件|收起筛选/ });
  const summary = page.getByLabel("已选条件");
  await expect(toggle).toHaveText(/筛选条件（5）/);
  await expect(summary).toContainText("很长的未知使用偏好ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  await expect(summary).toContainText("包含限定版本 · 单口 PD ≥ 140 W · PD · 建议好价 ≤ ¥50");
  await expect(page.locator(".empty-state")).toBeVisible();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await toggle.click();
  await expect(page.getByLabel("包含限定版本")).toBeChecked();
  await expect(page.getByRole("combobox", { name: "建议好价预算" })).toHaveValue("5000");
  await toggle.click();
  await page.getByRole("button", { name: "清空条件，重新查找" }).click();
  await expect(page.getByRole("textbox", { name: "搜索产品名称或型号" })).toBeFocused();
  await expect(page.locator(".product-card")).toHaveCount(96);
  await expect(summary).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page).toHaveURL(new RegExp(`${base}/products/$`));
});

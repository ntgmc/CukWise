import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

for (const width of [320, 375, 1440]) {
  test(`comparison fields fit and restore at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${base}/compare/?ids=10-plus,20-power`);
    await expect(page.locator(".compare-product-head")).toHaveCount(2);
    const summary = page.locator(".field-picker summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    const model = page.locator(".field-picker").getByLabel("产品型号", { exact: true });
    await model.uncheck();
    await expect(page.getByRole("rowheader", { name: "产品型号", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "恢复全部参数" }).click();
    await expect(model).toBeChecked();
    await expect(page.getByRole("rowheader", { name: "产品型号", exact: true })).toBeVisible();
    await model.focus();
    await page.keyboard.press("Escape");
    await expect(summary).toBeFocused();
    await expect(model).not.toBeVisible();
    await page.keyboard.press("Space");
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const panel = await page.locator(".field-picker > div").boundingBox();
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.x + panel!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const last = page.locator(".field-picker input").last();
    await last.uncheck();
    await last.focus();
    await page.keyboard.press("Escape");
    await expect(summary).toBeFocused();
    await expect(page.locator(".compare-product-head")).toHaveCount(2);
  });
}

test("single-product comparisons retain parameters and the differences preference", async ({ page }) => {
  await page.goto(`${base}/compare/?ids=10-plus,20-power`);
  await expect(page.locator(".compare-product-head")).toHaveCount(2);
  const differences = page.getByLabel("只看不同项");
  await differences.check();
  await page.locator(".compare-product-head").last().getByRole("button", { name: /^移除/ }).click();
  await expect(differences).toBeDisabled();
  await expect(differences).toBeChecked();
  await expect(page.getByRole("rowheader", { name: "产品型号", exact: true })).toBeVisible();
  await expect(page.locator(".inline-note")).toContainText("再加入一款");
  await page.getByRole("combobox", { name: "添加对比产品" }).selectOption("20-power");
  await expect(differences).toBeEnabled();
  await expect(differences).toBeChecked();
});

test("all hidden parameters can be restored without changing selected products", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/compare/?ids=10-plus,20-power`);
  await expect(page.locator(".compare-product-head")).toHaveCount(2);
  const ids = await page.evaluate(() => localStorage.getItem("cukwise:compare"));
  await page.getByText("自定义参数", { exact: true }).click();
  for (const field of await page.locator(".field-picker input").all()) await field.uncheck();
  await page.keyboard.press("Escape");
  await expect(page.locator(".comparison-table tbody")).toHaveCount(0);
  const restore = page.getByRole("button", { name: "显示全部参数", exact: true });
  await restore.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".compare-scroll")).toBeFocused();
  await expect(page.getByRole("rowheader", { name: "产品型号", exact: true })).toBeVisible();
  await expect(page.locator(".comparison-empty")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cukwise:compare"))).toBe(ids);
});

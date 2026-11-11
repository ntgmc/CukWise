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

test("detail sidebar comparison adds to the existing selection and respects its limit", async ({ page }) => {
  await page.goto(`${base}/compare/?ids=6-power,20-power`);
  await expect(page.locator(".compare-product-head")).toHaveCount(2);
  await page.goto(`${base}/products/10-plus/`);
  const sidebar = page.locator(".detail-sidebar");
  await sidebar.getByRole("button", { name: "加入对比", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`${base}/products/10-plus/$`));
  await expect(sidebar.getByRole("button", { name: "已加入", exact: true })).toBeFocused();
  await expect(page.locator(".detail-actions").getByRole("button", { name: "已加入", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cukwise:compare")!))).toEqual(["6-power", "20-power", "10-plus"]);
  await page.reload();
  await expect(sidebar.getByRole("button", { name: "已加入", exact: true })).toHaveAttribute("aria-pressed", "true");
  await sidebar.getByRole("button", { name: "已加入", exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cukwise:compare")!))).toEqual(["6-power", "20-power"]);
  await page.goto(`${base}/compare/?ids=6-power,20-power,10-mini,15-ultra`);
  await expect(page.locator(".compare-product-head")).toHaveCount(4);
  await page.goto(`${base}/products/10-plus/`);
  await expect(sidebar.getByRole("button", { name: "对比已满", exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const panel = await sidebar.boundingBox();
  const button = await sidebar.getByRole("button", { name: "对比已满", exact: true }).boundingBox();
  expect(button!.x + button!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
});

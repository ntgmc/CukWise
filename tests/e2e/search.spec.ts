import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

test("composition keys do not select a search result until text is committed", async ({ page }) => {
  await page.goto(`${base}/products/`);
  await page.getByRole("button", { name: "搜索产品", exact: true }).click();
  const input = page.getByRole("combobox", { name: "搜索产品", exact: true });
  await input.fill("10");
  const selected = await input.getAttribute("aria-activedescendant");
  await input.dispatchEvent("compositionstart");
  await input.dispatchEvent("keydown", { key: "ArrowDown", code: "ArrowDown", isComposing: true });
  await expect(input).toHaveAttribute("aria-activedescendant", selected!);
  await input.dispatchEvent("keydown", { key: "Enter", code: "Enter", isComposing: true });
  await expect(page.getByRole("dialog", { name: "找一款产品" })).toBeVisible();
  await expect(input).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`${base}/products/$`));
  await input.dispatchEvent("compositionend", { data: "10" });
  await page.keyboard.press("ArrowDown");
  await expect(input).not.toHaveAttribute("aria-activedescendant", selected!);
  const href = await page.locator(".search-result.selected").getAttribute("href");
  await page.keyboard.press("Enter");
  await page.waitForURL(`**${href}`);
});

for (const height of [500, 812]) {
  test(`enlarged mobile search keeps results and actions reachable at ${height}px tall`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${base}/products/`);
    const open = page.getByRole("button", { name: "搜索产品", exact: true });
    await open.click();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    const dialog = page.getByRole("dialog", { name: "找一款产品" });
    const input = page.getByRole("combobox", { name: "搜索产品", exact: true });
    await input.fill("10号");
    expect((await page.locator(".search-results").boundingBox())!.height).toBeGreaterThanOrEqual(80);
    for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowDown");
    await expect(input).toBeFocused();
    const list = page.locator(".search-results");
    expect(await list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    const all = dialog.getByRole("link", { name: /查看全部 .* 款结果/ });
    await all.focus();
    await expect(all).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "搜索产品名称或型号" })).toHaveValue("10号");
    await open.click();
    await input.fill("不存在的型号");
    await expect(dialog.locator(".empty-small")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(open).toBeFocused();
  });
}

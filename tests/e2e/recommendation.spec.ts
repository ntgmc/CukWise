import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

for (const width of [375, 1440]) {
  test(`recommendation results and editing preserve inputs and focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${base}/recommend/?category=charger`);
    await expect(page.getByRole("radio", { name: "充电器", exact: true })).toBeChecked();
    await page.locator("select[name=device]").selectOption("laptop65");
    await page.locator("input[name=model]").fill("用于学习的笔记本");
    await page.locator("select[name=scenario]").selectOption("desk");
    await page.locator("input[name=budget]").fill("300");
    await page.locator("input[name=multiple]").check();
    await page.getByRole("button", { name: "看看适合哪款" }).click();
    const heading = page.getByRole("heading", { name: "推荐结果" });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".recommend-result")).not.toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "调整条件", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("radio", { name: "充电器", exact: true })).toBeFocused();
    await expect(page.getByRole("heading", { name: "先说说你的需求" })).toBeInViewport({ ratio: 1 });
    await expect(page.locator("input[name=model]")).toHaveValue("用于学习的笔记本");
    await expect(page.locator("input[name=budget]")).toHaveValue("300");
    await expect(page.locator("input[name=multiple]")).toBeChecked();
    await expect(page.locator("select[name=device]")).toHaveValue("laptop65");
    await expect(page.locator("select[name=scenario]")).toHaveValue("desk");
    await expect(page.locator(".recommend-result")).toHaveCount(0);
    await page.locator("input[name=budget]").fill("0");
    await page.getByRole("button", { name: "看看适合哪款" }).click();
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(page.getByRole("alert")).toContainText("有效的预算");
    await expect(page.locator("input[name=model]")).toHaveValue("用于学习的笔记本");
    await page.locator("input[name=budget]").fill("300");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "看看适合哪款" }).click();
    await expect(heading).toBeFocused();
  });
}

test("empty recommendations provide a route back to the existing requirements", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/recommend/`);
  await page.locator("astro-island[component-export='RecommendationForm']:not([ssr])").waitFor();
  await page.locator("select[name=device]").selectOption("laptop140");
  await page.locator("input[name=weight]").fill("1");
  await page.getByRole("button", { name: "看看适合哪款" }).click();
  await expect(page.getByRole("heading", { name: "推荐结果" })).toBeFocused();
  await expect(page.locator(".empty-state")).toContainText("暂时没有匹配的产品");
  await page.getByRole("button", { name: "调整条件", exact: true }).click();
  await expect(page.locator("input[name=weight]")).toHaveValue("1");
  await expect(page.getByRole("radio", { name: "移动电源", exact: true })).toBeFocused();
  await page.locator("input[name=weight]").fill("");
  await page.getByRole("button", { name: "看看适合哪款" }).click();
  await expect(page.locator(".recommend-result")).not.toHaveCount(0);
});

test("recommendation inputs and results reflow with enlarged text", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/recommend/`);
  await page.locator("astro-island[component-export='RecommendationForm']:not([ssr])").waitFor();
  await page.locator("select[name=device]").selectOption("laptop65");
  await page.locator("input[name=budget]").fill("300");
  await page.locator("input[name=model]").fill("很长的笔记本名称ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789");
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await page.getByRole("button", { name: "看看适合哪款" }).click();
  await expect(page.getByRole("heading", { name: "推荐结果" })).toBeFocused();
  await expect(page.locator(".recommend-result")).not.toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "调整条件" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

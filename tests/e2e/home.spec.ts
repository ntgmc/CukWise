import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

test("WattPick branding, share metadata, issue link and existing selections survive a base change", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("cukwise:compare", JSON.stringify(["6-mini"]));
    localStorage.setItem("cukwise:favorites", JSON.stringify(["10-power"]));
  });
  await page.goto(`${base}/`);
  const title = "WattPick 瓦选 · AI 充电选购助手";
  await expect(page).toHaveTitle(title);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute("content", "WattPick 瓦选");
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", `${base}/icon.svg`);
  await expect(page.locator("h1")).toHaveText("告诉我你用什么设备，我来帮你选充电器。");
  await expect(page.locator(".tray-title b")).toHaveText("1");
  await page.getByRole("link", { name: "我的收藏" }).click();
  await expect(page.locator(".product-card")).toHaveCount(1);
  await expect(page.locator(".product-card a").first()).toHaveAttribute("href", `${base}/products/10-power/`);
  await page.goto(`${base}/about/`);
  const repo = process.env.GITHUB_REPOSITORY || process.env.PUBLIC_REPOSITORY || "ntgmc/CukWise";
  await expect(page.getByText("GitHub 提交问题")).toHaveAttribute("href", `https://github.com/${repo}/issues`);
  await page.locator("header").getByRole("link", { name: "WattPick 瓦选首页" }).click();
  await expect(page).toHaveTitle(title);
});

for (const width of [320, 375, 768, 1440]) {
  test(`home product actions and prices fit enlarged text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const feature = await page.locator(".advisor-form").boundingBox();
    const power = await page.locator("textarea").boundingBox();
    expect(power!.x + power!.width).toBeLessThanOrEqual(feature!.x + feature!.width);
    for (const card of await page.locator(".product-card").all()) {
      const frame = await card.boundingBox();
      const action = await card.getByRole("button", { name: "加入对比", exact: true }).boundingBox();
      expect(action!.x + action!.width).toBeLessThanOrEqual(frame!.x + frame!.width);
    }
    expect(await page.locator('.advisor-form').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
    await page.locator(".product-card").first().getByRole("button", { name: "加入对比", exact: true }).click();
    await expect(page.locator(".tray-title b")).toHaveText("1");
    await page.locator('.product-card-bottom a').first().focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/products\/[^/]+\/#prices$/);
    await expect(page.locator("#prices h2")).toBeInViewport();
  });
}

test("home categories reflow when enlarged and keep their filter destinations", async ({ page }) => {
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${base}/`);
    await page.evaluate(() => document.fonts.ready);
    const columns = await page.locator(".category-rail").evaluate(e => getComputedStyle(e).gridTemplateColumns.split(" ").filter(value => parseFloat(value) > 0).length);
    expect(columns).toBe(width < 768 ? 2 : 4);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    for (const label of await page.locator(".category-rail a > span").all()) {
      expect((await label.boundingBox())!.width).toBeGreaterThanOrEqual(110);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  for (const [category, name] of [["powerbank", "移动电源"], ["charger", "充电器"], ["cable", "数据线"], ["car", "车载充电"]]) {
    await page.goto(`${base}/`);
    await page.locator(".category-rail").getByRole("link", { name: new RegExp(`^${name}`) }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`category=${category}$`));
    await expect(page.getByRole("button", { name, exact: true })).toHaveClass("active");
    await expect(page.locator(".product-card")).not.toHaveCount(0);
  }
});

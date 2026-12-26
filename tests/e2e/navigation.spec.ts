import { test, expect } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
const route = (path: string) => `${base}/${path}`;

test("mobile navigation marks the current section and dismisses without losing keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(route("products/15-ultra/"));
  await page.locator("astro-island[component-export='Header']:not([ssr])").waitFor();
  const toggle = page.getByLabel("网站导航", { exact: true });
  const menu = page.locator(".mobile-menu");
  const navigation = page.getByRole("navigation", { name: "手机导航" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("open");
  await expect(navigation.getByRole("link", { name: "产品库", exact: true })).toHaveAttribute("aria-current", "location");
  await page.keyboard.press("Tab");
  await expect(navigation.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).not.toHaveAttribute("open");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Enter");
  await navigation.getByRole("link").last().focus();
  await page.keyboard.press("Tab");
  await expect(menu).not.toHaveAttribute("open");
  await expect(page.getByRole("navigation", { name: "主导航" }).getByRole("link").first()).toBeFocused();
  await toggle.click();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(menu).not.toHaveAttribute("open");
  await toggle.click();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(menu).not.toHaveAttribute("open");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await toggle.click();
  await navigation.getByRole("link", { name: "产品库", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${base}/products/$`));
  await toggle.click();
  await expect(navigation.getByRole("link", { name: "产品库", exact: true })).toHaveAttribute("aria-current", "page");
  await page.goto(route("guides/laptop-pd/"));
  await toggle.click();
  await expect(navigation.getByRole("link", { name: "选购指南", exact: true })).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "选购指南", exact: true })).toHaveClass("active");
});

for (const width of [320, 375, 768, 1440]) {
  test(`header controls fit ${width}px with enlarged text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(route("products/"));
    await page.locator("astro-island[component-export='Header']:not([ssr])").waitFor();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await page.evaluate(() => document.fonts.ready);
    const controls = page.locator(".header-main").getByRole("link").or(page.locator(".search-trigger"));
    for (const control of await controls.all()) {
      if (!await control.isVisible()) continue;
      const box = (await control.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    if (width < 640) {
      const toggle = page.getByLabel("网站导航", { exact: true });
      await expect(toggle).toBeInViewport({ ratio: 1 });
      await toggle.click();
      const navigation = page.getByRole("navigation", { name: "手机导航" });
      const box = (await navigation.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await navigation.getByRole("link", { name: "建议好价", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${base}/deals/$`));
    }
    await page.getByRole("link", { name: "我的收藏", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "只看收藏" })).toBeChecked();
  });
}

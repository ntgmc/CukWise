import { expect, test } from "@playwright/test";

const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");

test("verify the current product independently, then compare the proposed alternatives", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/products/6-mini/`);
  await page.getByRole("link", { name: "适合我的设备吗" }).click();
  await expect(page.locator(".recommend-form")).toContainText("6号充电器 Mini");
  await page.selectOption('[name="device"]', "laptop100");
  await page.getByRole("button", { name: "看看适合哪款" }).click();
  await expect(page.locator(".target-check")).toContainText("单口 PD 65 W，低于所需的 100 W");
  await page.getByRole("link", { name: "对比这 3 款候选" }).click();
  await expect(page.locator(".compare-product-head")).toHaveCount(3);
  await expect(page.locator(".comparison-table")).not.toContainText("6号充电器 Mini");
});

test("sibling editions with the same model remain distinguishable", async ({ page }) => {
  await page.goto(`${base}/products/15-ultra/`);
  await page.locator(".related-editions summary").click();
  await page.getByRole("link", { name: /与.*2025 新年版对比/ }).click();
  await expect(page.locator(".compare-summary")).toContainText("2025 新年版 · 未公开");
  await expect(page.locator(".compare-summary")).toContainText("Ultra · 590 g");
  await expect(page.locator(".compare-quote").first()).toContainText("参考报价");
  await page.locator(".compare-quote").first().click();
  await expect(page.locator("#prices h2")).toBeInViewport();
});

test("catalog filters survive a reload and keep the live tab subscription after cards unmount", async ({
  page,
  context,
}) => {
  await page.goto(`${base}/products/`);
  await page.getByLabel("电池容量至少").selectOption("20000");
  await page.getByLabel("产品排序").selectOption("pd");
  await page.reload();
  await expect(page.getByLabel("电池容量至少")).toHaveValue("20000");
  await expect(page.locator(".product-card").first()).toContainText("单口 PD 140 W");
  await page.getByLabel("搜索产品名称或型号").fill("PB200U");
  await expect(page.locator(".product-card")).toHaveCount(2);
  const other = await context.newPage();
  await other.goto(`${base}/products/15-ultra/`);
  await other.getByRole("button", { name: "收藏产品" }).click();
  await expect(page.getByRole("button", { name: "取消收藏" })).toHaveCount(1);
  await other.close();
});

test("price filters keep unmatched records and distinguish reference quotes", async ({ page }) => {
  await page.goto(`${base}/deals/`);
  await page.getByLabel("查找报价").fill("AD1003");
  await expect(page.locator(".deal-card")).toHaveCount(2);
  await page.getByLabel("报价上限").selectOption("5000");
  await expect(page.locator(".empty-state")).toBeVisible();
  await page.getByLabel("报价上限").selectOption("10000");
  await page.getByRole("button", { name: "参考报价" }).click();
  await expect(page.locator(".deal-card")).toHaveCount(1);
  await expect(page.locator(".deal-card")).toContainText("¥71");
  await page.getByRole("button", { name: "清空条件", exact: true }).click();
  await expect(page.locator(".deal-card").filter({ hasText: "型号待确认" }).first()).toBeVisible();
});

test("invalid comparison links preserve existing selections and blocked storage reports temporary changes", async ({
  page,
}) => {
  await page.goto(`${base}/compare/?ids=6-power,10-plus`);
  await expect(page.locator(".compare-product-head")).toHaveCount(2);
  await page.goto(`${base}/compare/?ids=invalid`);
  await expect(page.locator(".compare-product-head")).toHaveCount(2);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("Storage disabled");
    };
  });
  await page.getByLabel("添加对比产品").selectOption("15-ultra");
  await expect(page.locator(".storage-warning")).toContainText("仅在本页有效");
  await expect(page.locator(".compare-product-head")).toHaveCount(3);
});

test("without JavaScript the site serves details and never submits private device notes", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  await page.goto(`${base}/products/15-ultra/`);
  await expect(page.locator(".detail-glance")).toContainText("140 W");
  await expect(page.locator("#prices")).toContainText("参考报价");
  await page.goto(`${base}/recommend/`);
  await expect(page.locator("button[type=submit]")).toBeDisabled();
  await page.locator("input[name=model]").fill("个人备注");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/recommend\/$/);
  await page.close();
});

test("metadata uses published paths and omits live sales claims", async ({ page, request }) => {
  const sitemap = await (await request.get(`${base}/sitemap.xml`)).text();
  expect(sitemap).toContain(`${base}/products/15-ultra/</loc>`);
  expect(sitemap).not.toContain("404.html");
  await page.goto(`${base}/products/15-ultra/`);
  const entity = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
  expect(entity).toMatchObject({ "@type": "Product", model: "PB200U" });
  expect(entity).not.toHaveProperty("offers");
  if (process.env.SITE_URL) {
    expect(entity.url).toBe(`${process.env.SITE_URL.replace(/\/$/, "")}${base}/products/15-ultra/`);
    expect(entity.image).toContain(`${base}/images/products/`);
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", entity.url);
  }
});

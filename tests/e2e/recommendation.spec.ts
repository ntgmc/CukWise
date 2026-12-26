import { test, expect } from "@playwright/test";
const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
for (const width of [320, 375, 768, 1440])
  test(`multi-device requests, corrections, keyboard and reset at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(`${base}/`);
    await expect(page.locator("button[type=submit]")).toBeEnabled();
    const field = page.locator("textarea");
    await field.fill("出差 65W 笔记本 + iPhone 16 同充，预算100元");
    await field.press("Enter");
    const heading = page.getByRole("heading", { name: "推荐结果" });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(page.locator(".confirmed")).toHaveCount(0);
    await expect(page.locator(".match-row").first()).toContainText("AD1003");
    await page.getByText(/排除原因/).click();
    await expect(page.locator(".advisor-results details[open]")).toContainText("AD652S");
    await page.getByRole("button", { name: "修改需求 ↑" }).click();
    await expect(field).toBeFocused();
    await field.fill("改为充电宝，预算不限");
    await field.press("Enter");
    const match = page.locator(".match-row.confirmed");
    await expect(match).toHaveCount(1);
    await expect(match).toContainText("QB826");
    await expect(match).toContainText("C2 → iPhone 16");
    await page.getByRole("button", { name: "移除iPhone 16" }).click();
    await expect(page.locator(".need-list:not(.conditions) button")).toHaveCount(1);
    await page.getByText("再加 iPad 10", { exact: true }).click();
    await expect(page.locator(".need-list:not(.conditions) button")).toHaveCount(2);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "重新开始" }).click();
    await expect(field).toBeFocused();
    await expect(heading).toHaveCount(0);
    await field.fill("我的手机和笔记本");
    await field.press("Enter");
    await expect(page.getByRole("alert")).toContainText("请补充");
    await field.fill("iPhone 16");
    await field.press("Enter");
    await expect(heading).toBeFocused();
    expect(page.url()).toBe(`http://127.0.0.1:4321${base}/`);
  });

test("relax only the verified constraints, undo a filter and correct the device", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/`);
  const field = page.locator("textarea");
  await field.fill("65W笔记本和 iPhone 16 同充，100元");
  await field.press("Enter");
  const change = page.getByRole("button", { name: "改查充电宝并取消预算上限，本地重查" });
  await expect(change).toBeVisible();
  await change.click();
  await expect(page.locator(".confirmed")).toContainText("QB826");
  await field.fill("只留 iPhone 16，轻便，预算 150 元");
  await field.press("Enter");
  await expect(page.locator(".need-list:not(.conditions) button")).toHaveCount(1);
  await page.getByRole("button", { name: "取消预算 ¥150" }).click();
  await expect(page.locator(".advisor-results")).toContainText("预算不限");
  await expect(page.getByRole("button", { name: "取消轻便" })).toBeVisible();
});

test("mobile clarification stays above the active comparison tray", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/compare/?ids=qb826,sp170,25-se`);
  await expect(page.locator(".compare-product-head")).toHaveCount(3);
  await page.goto(`${base}/`);
  await expect(page.locator(".tray-title b")).toHaveText("3");
  const field = page.locator("textarea");
  await field.fill("iPhone 16 和 Pixel 9");
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription(/请补充/);
  const alert = await page.getByRole("alert").boundingBox(),
    tray = await page.locator(".compare-tray").boundingBox();
  expect(alert!.y + alert!.height).toBeLessThan(tray!.y);
});

test("keep an unresolved device, undo locally and reuse only explicitly saved IDs", async ({ page }) => {
  await page.goto(`${base}/`);
  const field = page.locator("#need");
  async function submit(text: string) {
    await field.fill(text);
    await field.press("Enter");
  }
  await submit("iPhone 16 和 Pixel 9 同充");
  await submit("预算100元");
  await expect(page.getByRole("alert")).toContainText("未识别设备");
  await page.getByText("仅核对已识别设备").click();
  await submit("那就两百吧");
  await expect(page.locator(".advisor-results")).toContainText("预算 ¥200");
  await submit("撤回");
  await expect(page.locator(".advisor-results")).toContainText("预算 ¥100");
  await page.locator(".regular-devices summary").click();
  await page.getByText("保存当前设备").click();
  await page.getByLabel("常用设备 1", { exact: true }).selectOption("ipad10");
  expect(await page.evaluate(() => localStorage.getItem("cukwise:devices"))).toBe('["ipad10"]');
  await page.reload();
  await page.locator(".regular-devices summary").click();
  await page.getByText("使用这组设备").click();
  await expect(page.locator(".advisor-results")).toContainText("iPad 第 10 代");
  await page.getByText("移除常用设备 1").click();
  expect(await page.evaluate(() => localStorage.getItem("cukwise:devices"))).toBeNull();
});

import { simulatedAssistant, colloquial, unclear, answer, remove, question } from "../mock-provider";
if (process.env.PUBLIC_ASSISTANT_URL)
  for (const width of [375, 1440])
    test(`opt in to two model stages through the Node service at ${width}px`, async ({ page, baseURL }) => {
      const app = await simulatedAssistant(new URL(baseURL!).origin);
      const requests: string[] = [];
      let tamper = false;
      try {
        await page.setViewportSize({ width, height: 900 });
        await page.route(process.env.PUBLIC_ASSISTANT_URL!, async (route) => {
          const req = route.request();
          requests.push(req.postData()!);
          if (app.mode === "timeout") {
            await page.locator(".model-opt input").waitFor({ state: "attached" });
            await expect(page.locator(".model-opt input")).not.toBeChecked();
            return route.abort();
          }
          const response = await fetch(app.endpoint, {
            method: "POST",
            body: req.postData(),
            headers: { origin: req.headers()["origin"], "content-type": "application/json" },
          });
          const json = await response.json();
          if (tamper) json.citations[0][0] = "虚构价格";
          await route.fulfill({
            status: response.status,
            json,
            headers: { "access-control-allow-origin": new URL(baseURL!).origin },
          });
        });
        await page.goto(`${base}/`);
        const field = page.locator("textarea"),
          opt = page.locator(".model-opt input");
        const submit = async (s: string) => {
          await field.fill(s);
          await field.press("Enter");
        };
        const shot = async (name: string) => {
          if (process.env.CW_REVIEW_SCREENSHOTS)
            await page.screenshot({ path: `artifacts/ui-review/ai-${name}-${width}.png` });
        };
        await submit(colloquial + " 私人备注");
        await expect(page.getByRole("alert")).toBeVisible();
        await opt.check();
        await submit("联系 138 0000 0000");
        await expect(page.getByRole("alert")).toContainText("个人信息");
        expect(requests).toHaveLength(0);
        await field.fill(colloquial);
        await shot("consent");
        await field.press("Enter");
        const first = page.locator(".ai-note").first();
        await expect(first).toContainText("随身携带");
        await expect(first).toContainText("¥8");
        await expect(page.locator(".advisor-results")).toContainText("预算 ¥100");
        expect(JSON.parse(requests[0])).toEqual({ turn: colloquial, context: {} });
        await shot("reasons");
        await submit(unclear);
        await expect(page.getByRole("alert")).toHaveText(question);
        await shot("question");
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "";
        });
        await submit(answer);
        await expect(page.locator(".advisor-results")).toContainText(
          "可以更换充电器或充电宝并调整预算上限吗",
        );
        expect(JSON.parse(requests[2])).toMatchObject({
          focus: "device",
          turn: answer,
          context: { devices: ["iphone16"], budget: 10000 },
        });
        await expect(page.locator(".confirmed")).toHaveCount(0);
        await shot("pending");
        await page.getByText("补充回答 ↑", { exact: true }).click();
        await expect(field).toBeFocused();
        await submit("那就两百吧");
        await expect(page.locator(".advisor-results")).toContainText("预算 ¥200");
        expect(JSON.parse(requests[3]).focus).toBe("category");
        await submit("可以");
        await expect(page.locator(".confirmed")).toContainText("QB826");
        await submit("撤回");
        expect(requests).toHaveLength(4);
        app.mode = "claim";
        await submit(remove);
        const retry = page.getByText("重试解读", { exact: true });
        await expect(retry).toBeVisible();
        await expect(page.locator(".confirmed").first()).toContainText("AD652S");
        await expect(first).toHaveCount(0);
        await shot("fallback");
        app.mode = "ok";
        tamper = true;
        await retry.click();
        await expect(retry).toBeVisible();
        await expect(first).toHaveCount(0);
        tamper = false;
        await retry.click();
        await expect(first).toBeVisible();
        await shot("recovered");
        expect(Object.keys(JSON.parse(requests.at(-1)!))).toEqual(["need"]);
        expect(requests.slice(1).join("")).not.toMatch(/地铁|私人备注|138 0000|收藏/);
        await expect(page.locator("body")).not.toContainText(/保证不发热|虚构价格/);
        await opt.uncheck();
        await expect(first).toHaveCount(0);
        await opt.check();
        app.mode = "unknown";
        await submit("iPhone 16 预算100元");
        await expect(page.locator(".advisor-results")).toContainText("已尝试本地识别");
        await expect(page.locator(".confirmed").first()).toBeVisible();
        await expect(field).toHaveValue("");
        await expect(page.locator(".need-list:not(.conditions) button")).toHaveCount(1);
        await page.getByRole("button", { name: "取消预算 ¥100" }).click();
        await expect(page.locator(".advisor-results")).toContainText("预算不限");
        expect(requests.at(-1)).toContain("iPhone 16 预算100元");
        await page.getByText("重新开始", { exact: true }).click();
        await expect(opt).not.toBeChecked();
        await opt.check();
        await submit(colloquial);
        await expect(page.getByRole("alert")).toContainText("修改后重试");
        await expect(field).toHaveValue(colloquial);
        app.mode = "ok";
        await field.press("Enter");
        await expect(first).toBeVisible();
        app.mode = "timeout";
        await submit(unclear);
        await expect(page.getByRole("button", { name: "发送本轮给 AI" })).toBeDisabled();
        await opt.uncheck();
        await expect(page.getByRole("button", { name: "更新结果" })).toBeEnabled();
        await expect(field).toHaveValue(unclear);
        await expect(first).toHaveCount(0);
        await expect(page.locator(".advisor-results")).toContainText("由本地规则核对");
      } finally {
        app.close();
      }
    });

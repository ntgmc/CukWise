import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { simulatedAssistant, colloquial, unclear, question, answer } from "../mock-provider";

const api = "http://127.0.0.1:18787";
const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
test.skip(process.env.PUBLIC_API_URL !== api, "Requires the local API build");
test.use({ trace: "off" });
test("production backend, admin and static site share live prices and authorized chat", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(75000);
  const site = new URL(baseURL!).origin;
  const dir = mkdtempSync(join(tmpdir(), "cw-e2e-"));
  const env = { DATA_DIR: dir, SITE_ORIGIN: site, ADMIN_ORIGIN: api, PORT: "18787" };
  const password = randomUUID(),
    key = randomUUID(),
    replacement = randomUUID();
  const first = await simulatedAssistant(site),
    second = await simulatedAssistant(site);
  const file = "runtime/server.mjs";
  const init = () => spawnSync(process.execPath, [file, "init"], { env, input: password }).status;
  const start = async () => {
    const child = spawn(process.execPath, [file], { env });
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("API startup failed");
      }),
    ]);
    return child;
  };
  let child: Awaited<ReturnType<typeof start>> | undefined;
  async function stop() {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
  }
  const admin = await browser.newPage();
  const errors: string[] = [];
  for (const p of [admin, page]) p.on("pageerror", (e) => errors.push(e.name));
  const snap = async (name: string, p = admin) => {
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.CW_REVIEW_SCREENSHOTS)
      await p.screenshot({
        path: `artifacts/wattpick-next/screenshots/${base.slice(1) || "root"}-${name}.png`,
      });
  };
  const login = async () => {
    await admin.goto(api + "/admin/");
    const field = admin.getByLabel("管理员口令");
    await expect(admin.getByRole("button", { name: "登录" })).toBeEnabled();
    await field.fill(password);
    await field.press("Enter");
    await expect(admin.getByRole("heading", { name: "建议好价" })).toBeVisible();
  };
  const go = (path: string) => page.goto(`${base}/${path}`);
  const type = async (text: string) => {
    const field = page.locator("textarea");
    await expect(page.locator(".advisor-form .submit-line button[type=submit]")).toBeEnabled();
    await field.fill(text);
    await field.press("Enter");
  };
  try {
    expect(init()).toBe(0);
    child = await start();
    expect((await fetch(api + "/healthz")).ok).toBe(true);
    const built = readdirSync("dist", { recursive: true })
      .map(String)
      .filter((f) => /\.(html|js)$/.test(f));
    for (const path of built) {
      const contents = readFileSync(join("dist", path), "utf8");
      expect(
        /1025-discount-guide|images\/prices\/pb1165mi|"offers"|\/admin\/session|MODEL_KEY|¥53/.test(contents),
        path,
      ).toBe(false);
    }
    const noScript = await browser.newPage({ javaScriptEnabled: false });
    await noScript.goto(new URL("products/6-mini/", baseURL).href);
    expect(await noScript.locator("main").innerText()).toContain("请启用 JavaScript");
    await expect(noScript.locator("#prices")).not.toContainText("¥53");
    await noScript.close();
    await admin.setViewportSize({ width: 375, height: 812 });
    await admin.goto(api + "/admin/");
    await expect(admin.getByRole("button", { name: "登录" })).toBeEnabled();
    await expect(admin).toHaveTitle("选购管理 · WattPick 瓦选");
    await expect(admin.locator("header")).toContainText("WattPick 瓦选");
    await expect
      .poll(() => admin.locator("header img").evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
    await snap("login");
    await admin.getByLabel("管理员口令").fill("incorrect");
    await admin.keyboard.press("Enter");
    await expect(admin.getByRole("alert")).toContainText("不正确");
    await login();
    await admin.setViewportSize({ width: 1440, height: 900 });
    await snap("catalog");
    const search = admin.getByRole("searchbox");
    await search.fill("PB200U 限定版");
    await expect(admin.locator(".item").first()).toContainText("限定版");
    await search.fill("酷态科 AD653");
    const edit = admin.locator(".item").filter({ hasText: "6-mini" });
    await edit.focus();
    await admin.keyboard.press("Enter");
    await expect(admin.getByRole("heading")).toBeFocused();
    const amount = admin.getByLabel("建议入手价");
    await expect(amount).toHaveValue("53");
    await amount.fill("23.456");
    await admin.getByText("保存好价").click();
    await expect(admin.getByRole("alert")).toContainText("两位小数");
    await amount.fill("23.45");
    await admin.getByLabel("依据名称").fill("本地核对样例");
    await admin.getByLabel("依据链接").fill("https://example.com/quote");
    await admin.setViewportSize({ width: 320, height: 820 });
    await snap("price");
    await admin.getByText("保存好价").click();
    await expect(edit).toContainText("23.45");
    await admin.getByText("模型配置").click();
    const url = admin.getByLabel("兼容接口地址"),
      model = admin.getByLabel("模型名"),
      action = admin.getByLabel("密钥操作"),
      save = admin.getByText("保存配置");
    await url.fill(first.url);
    await model.fill("mock-one");
    await admin.getByRole("checkbox").check();
    await action.selectOption("replace");
    await admin.getByLabel("新密钥").fill(key);
    await admin.getByLabel("输入单价").fill("2");
    await admin.getByLabel("输出单价").fill("8");
    await save.click();
    await expect(admin.getByRole("status")).toContainText("已保存");
    await expect(admin.getByLabel("新密钥")).toHaveCount(0);
    await admin.setViewportSize({ width: 1440, height: 900 });
    await snap("model");
    admin.once("dialog", (d) => d.dismiss());
    await admin.getByRole("button", { name: /测试连接/ }).click();
    expect(first.calls.length).toBe(0);
    const state = await admin.evaluate(async () =>
      (await fetch("/admin/session", { headers: { "X-CW-Admin": "1" } })).text(),
    );
    expect(state.includes(key)).toBe(false);
    expect(await admin.evaluate(() => document.cookie)).toBe("");
    const publicData = await (await fetch(api + "/prices")).text();
    expect([key, "mock-one", first.url, "revision", "enabled"].some((s) => publicData.includes(s))).toBe(
      false,
    );
    let requests = 0;
    page.on("request", (req) => {
      if (req.url() === api + "/prices" && req.method() === "GET") requests++;
    });
    await go("");
    await expect(page.locator(".product-card").first()).toContainText("¥23.45");
    expect(requests).toBe(1);
    await type("iPhone16，预算35元");
    await expect(page.locator(".confirmed")).toContainText("¥23.45");
    expect(first.calls.length).toBe(0);
    await page.locator(".model-opt input").check();
    await type("iPhone 16");
    await expect(page.locator(".ai-note").first()).toBeVisible();
    expect(first.calls.length).toBe(2);
    expect(first.calls.every((c) => c.auth === `Bearer ${key}` && c.model === "mock-one")).toBe(true);
    expect(first.calls[1].content).toContain("23.45");
    admin.once("dialog", (d) => d.accept());
    await admin.getByRole("button", { name: /测试连接/ }).click();
    await expect(admin.getByRole("status")).toContainText("连接成功");
    expect(first.calls[2].content).toBe('{"test":true}');
    await url.fill(second.url);
    await save.click();
    await expect(admin.getByRole("alert")).toContainText("更换或清除");
    expect(second.calls.length).toBe(0);
    await model.fill("mock-two");
    await action.selectOption("replace");
    await admin.getByLabel("新密钥").fill(replacement);
    await save.click();
    await expect(admin.getByRole("status")).toContainText("已保存");
    await go("recommend/");
    await page.locator(".model-opt input").check();
    await type(colloquial);
    await expect(page.locator(".ai-note").first()).toBeVisible();
    await type(unclear);
    await expect(page.getByRole("alert")).toHaveText(question);
    await type(answer);
    await expect(page.locator(".advisor-results")).toContainText("调整预算");
    expect(second.calls.length).toBe(5);
    expect(second.calls.every((c) => c.auth === `Bearer ${replacement}` && c.model === "mock-two")).toBe(
      true,
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await go("products/6-mini/");
    await expect(page.locator("#prices")).toContainText("本地核对样例");
    await snap("detail", page);
    await go("products/?budget=5000");
    await expect(page.locator(".product-grid")).toContainText("¥23.45");
    await go("compare/?ids=6-mini,6-screen");
    await expect(page.locator(".compare-quote").first()).toContainText("¥23.45");
    await go("deals/");
    await expect(page.locator(".product-card").first()).toContainText("¥23.45");
    await admin.getByText("建议好价", { exact: true }).click();
    await edit.click();
    admin.once("dialog", (d) => d.accept());
    await admin.getByText("清空好价").click();
    await expect(edit).toContainText("未定价");
    await page.reload();
    await expect(page.locator(".product-card")).toHaveCount(13);
    await stop();
    expect(init()).not.toBe(0);
    child = await start();
    await login();
    await admin.getByText("模型配置").click();
    await expect(model).toHaveValue("mock-two");
    await go("");
    await expect(page.locator(".product-card")).toHaveCount(4);
    await expect(page.locator(".product-grid")).not.toContainText("6号充电器 Mini");
    await go("products/6-mini/");
    await expect(page.locator("#prices")).toContainText("尚无可靠好价");
    await go("compare/?ids=6-mini,6-screen");
    await expect(page.locator(".compare-quote").first()).toContainText("暂无建议好价");
    await go("products/?budget=5000");
    await expect(page.locator(".product-grid")).toContainText("¥49");
    await expect(page.locator(".product-grid")).not.toContainText("6号充电器 Mini");
    await go("recommend/?product=6-mini");
    await type("iPhone16，预算35元");
    await expect(page.locator(".match-row").first()).toContainText("待核实");
    await page.locator(".model-opt input").check();
    await type("iPhone 16");
    await expect(page.locator(".advisor-results")).toContainText("调整预算");
    expect(second.calls.at(-1)?.content).not.toContain("23.45");
    await admin.getByText("建议好价", { exact: true }).click();
    await search.fill("AD653");
    await edit.click();
    await expect(amount).toHaveValue("");
    await amount.fill("34.80");
    await admin.getByLabel("依据名称").fill("重新核对");
    await admin.getByLabel("依据链接").fill("https://example.com/revised");
    await admin.getByText("保存好价").click();
    await expect(edit).toContainText("34.80");
    const calls = second.calls.length;
    await type("iPhone 16");
    await expect(page.getByRole("alert")).toContainText("好价已更新");
    expect(second.calls.length).toBe(calls);
    await page.reload();
    await page.locator(".model-opt input").check();
    await admin.getByText("模型配置").click();
    await admin.getByRole("checkbox").uncheck();
    await action.selectOption("clear");
    admin.once("dialog", (d) => d.accept());
    await save.click();
    await expect(admin.locator("main")).toContainText("未设置密钥");
    await type("iPhone 16");
    await expect(page.locator(".advisor-results")).toContainText("未配置模型");
    await go("");
    await type("通勤，iPhone 16，预算 100 元");
    await expect(page.locator(".advisor-results")).toContainText("多花");
    await expect(page.locator(".advisor-results h2")).toBeFocused();
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await snap("advisor-mobile", page);
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.locator(".advisor-results h2").evaluate((node) => node.scrollIntoView());
    await snap("advisor-desktop", page);
    const posts: string[] = [];
    await page.route(api + "/feedback", async (route) => {
      posts.push(route.request().postData()!);
      const response = await route.fetch();
      if (posts.length === 1) return route.abort();
      return route.fulfill({ response });
    });
    await page.getByText("这些结果有用吗？").click();
    await page.getByLabel("主要原因").selectOption("解释了取舍");
    const vote = page.getByRole("button", { name: "提交评价" });
    await vote.click();
    await expect(page.locator(".advisor-results .feedback")).toContainText("未能确认提交");
    await vote.click();
    await expect(page.locator(".advisor-results .feedback")).toContainText("已收到反馈");
    expect(posts[0]).toBe(posts[1]);
    expect(posts[0]).not.toContain("iPhone");
    await page.getByText("没找到设备？提交型号").click();
    await page.getByLabel("公开设备型号").fill("Pixel 9");
    await page.getByText("自愿提交型号").click();
    await expect(page.locator(".advisor-form .feedback")).toContainText("已收到反馈");
    await admin.getByRole("button", { name: "运营统计" }).click();
    await admin.getByRole("button", { name: "刷新统计" }).click();
    await expect(admin.locator("main")).toContainText("Pixel 9");
    await expect(admin.locator("main")).toContainText("解释了取舍");
    await expect(admin.locator("main")).toContainText("测试 · CNY");
    await snap("monitor");
    await admin.getByRole("button", { name: "资料管理" }).click();
    await admin.getByText("设备与别名", { exact: true }).click();
    await admin.getByLabel("查找资料").fill("iphone16");
    await admin.locator(".item").first().click();
    await admin.getByLabel("设备别名").fill("苹果16，ip16，样机十六");
    await admin.getByRole("checkbox").check();
    await admin.setViewportSize({ width: 375, height: 900 });
    await snap("device");
    await admin.getByText("核实并保存资料").click();
    await expect(admin.getByRole("status")).toContainText("已保存");
    await admin.getByLabel("查找资料").fill("6-mini");
    await admin.locator(".item").filter({ hasText: "AD653" }).first().click();
    await admin.getByLabel("版本简介").fill("已核对的本地样品说明");
    await admin.getByLabel("端口证据 HTTPS").fill("https://example.org/ports");
    await admin.getByLabel("证据位置").fill("隔离环境核对样例");
    await admin.getByRole("checkbox").check();
    await snap("ports");
    await admin.getByText("核实并保存资料").click();
    await expect(admin.getByRole("status")).toContainText("已保存");
    await go("recommend/?product=6-mini");
    await type("样机十六");
    await expect(page.locator(".match-row").first()).toContainText("iPhone 16");
    await page.getByRole("link", { name: "详细参数" }).first().click();
    await expect(page.locator(".detail-summary")).toContainText("本地样品说明");
    await expect(page.locator("#specs")).toContainText("隔离环境核对样例");
    await admin.setViewportSize({ width: 1440, height: 950 });
    await admin.getByRole("button", { name: "资料审核" }).click();
    const submitted: string[] = [];
    admin.on("request", (req) => {
      if (req.url() === api + "/admin/review") submitted.push(req.postData()!);
    });
    await admin.getByLabel("核对产品版本").selectOption("charger-30-ac");
    await admin
      .locator("textarea")
      .fill("转写原文不外传。AC30S USB-C1 固定 PD 5 V / 2 A。AC30S USB-C1 固定 PD 5 V / 2 A");
    await admin.getByText("本地提取候选").click();
    await expect(admin.getByLabel("选择档位").locator("option")).toHaveCount(1);
    await admin.getByLabel("公开证据链接").fill("https://www.cuktech.com.cn/products/ac30s.html");
    await admin.getByLabel("证据位置与适用条件").fill("官网规格图 · 100–240 V 单口输出");
    await admin.getByRole("button", { name: "提交待审" }).click();
    await expect(admin.getByRole("status")).toContainText("尚未公开");
    expect(submitted[0]).not.toContain("原文不外传");
    await go("products/charger-30-ac/");
    await expect(page.locator("#specs")).not.toContainText("官网规格图 · 100–240 V 单口输出");
    await admin.locator(".item").first().click();
    await admin.getByLabel("电流 A").fill("3");
    await admin.getByRole("checkbox").check();
    await snap("review");
    await admin.getByRole("button", { name: "按核实值入库" }).click();
    await expect(admin.getByRole("status")).toContainText("已审核入库");
    await page.reload();
    await expect(page.locator("#specs")).toContainText("官网规格图 · 100–240 V 单口输出");
    await admin.getByRole("button", { name: "资料管理" }).click();
    await admin.getByRole("button", { name: "新增版本" }).click();
    for (const [name, value] of Object.entries({
      id: "test-local",
      name: "仅供联调样品",
      model: "TEST-Q1",
      brand: "模拟",
      series: "样品",
      summary: "本地测试资料",
      sourceLabel: "联调模拟",
      sourceUrl: "https://example.org/spec",
    }))
      await admin.locator(`[name="${name}"]`).fill(value);
    await admin.getByRole("checkbox").check();
    await admin.getByText("核实并保存资料").click();
    await expect(admin.getByRole("status")).toContainText("已保存");
    await go("products/?q=TEST-Q1");
    await page
      .getByRole("link", { name: /仅供联调样品/ })
      .first()
      .click();
    await expect(page.locator("h1")).toHaveText("仅供联调样品");
    await go("compare/?ids=test-local,6-mini");
    await expect(page.locator(".compare-product-head").first()).toContainText("仅供联调样品");
    await admin.getByText("退出登录").click();
    await expect(admin.getByLabel("管理员口令")).toBeVisible();
    await admin.reload();
    await expect(admin.getByRole("button", { name: "登录" })).toBeEnabled();
    await go("products/6-mini/");
    await expect(page.locator("#prices")).toContainText("34.80");
    await stop();
    await go("products/6-mini/");
    await expect(page.locator("#prices")).toContainText("好价加载失败");
    await go("");
    await expect(page.locator(".advisor-form")).toContainText("好价加载失败");
    await type("iPhone16，预算35元");
    await expect(page.locator(".confirmed")).toHaveCount(0);
    await expect(page.locator(".advisor-results")).toContainText("待核实");
    const failure = page.locator(".advisor-results > [role=status]");
    await expect(failure).toContainText("好价加载失败");
    await expect(failure).toBeInViewport();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    await snap("offline", page);
    expect(errors).toEqual([]);
  } finally {
    await stop();
    await admin.close();
    first.close();
    second.close();
    rmSync(dir, { recursive: true });
  }
});

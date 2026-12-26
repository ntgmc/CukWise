import test from "node:test";
import assert from "node:assert/strict";
import { getListings, getProducts, getPrices } from "../src/data/catalog";
import { defaults, filterListings, readFilters, writeFilters } from "../src/lib/filters";
import { searchProducts } from "../src/lib/search";
import { recommend } from "../src/lib/recommend";
import { parseRequest, validateNeed, initialNeed } from "../src/lib/request";
const listings = getListings(),
  products = getProducts(),
  prices = getPrices();
function run(text: string, target?: string) {
  const { need, question } = parseRequest(text);
  assert.equal(question, null, text);
  return recommend(products, prices, need, target);
}

test("brand and exact model searches preserve aliases and editions", () => {
  assert.equal(searchProducts(listings, "AD 653")[0].id, "6-mini");
  assert.equal(searchProducts(listings, "AD652S-NY")[0].id, "6-card-2026");
  assert.deepEqual(
    searchProducts(listings, "ＰＢ２００Ｕ").map((p) => p.id),
    ["15-ultra", "15-ultra-2025"],
  );
  assert.equal(searchProducts(listings, "绿联 CD289")[0].brand, "绿联");
});
test("brand filters round trip and never use a reference quote to pass the budget", () => {
  const params = new URLSearchParams(
    "brand=酷态科&category=powerbank&capacity=20000&power=65&sort=pd&budget=20000&source=guide",
  );
  const filters = readFilters(params);
  assert.deepEqual(
    filterListings(listings, filters, []).map((p) => p.id),
    ["25-se"],
  );
  const noBudget = filterListings(listings, { ...filters, budget: "" }, []);
  assert(noBudget.some((p) => p.id === "15-power"));
  assert.equal(noBudget[0].pdOutputW, 140);
  writeFilters(params, defaults);
  assert.equal(params.toString(), "source=guide");
  writeFilters(params, filters);
  assert.deepEqual(readFilters(params), filters);
  assert.deepEqual(readFilters(new URLSearchParams("capacity=NaN&sort=bad&category=unknown")), defaults);
});
test("two independent PDO tables support 65+20, unlike ports or shared wattage alone", () => {
  const q = "出差，65 W 笔记本和 iPhone 16 同充";
  const r = run(q + "，预算100元");
  assert.equal(r.results.length, 0);
  for (const id of ["6-card", "6-mini"])
    assert(r.excluded.some((c) => c.product.id === id && c.checks.some((x) => x.reason.includes("45"))));
  assert.equal(r.pending[0].product.model, "AD1003");
  assert.match(r.pending[0].checks[0].reason, /20 V/);
  const bank = run("iPhone 16 + 65W笔记本，选充电宝");
  assert.deepEqual(
    bank.results.map((c) => c.product.model),
    ["QB826"],
  );
  assert.match(bank.results[0].checks[0].reason, /C2.*9 V/);
  assert.match(bank.results[0].checks[1].reason, /C1.*3.25 A/);
  assert.equal(run(q + " 充电宝 预算500元", "qb826").checked?.status, "待核实");
  assert.equal(run(q + " 充电宝 只有3A线", "qb826").checked?.status, "排除");
  assert.equal(run("两台 iPhone 16 和一台65W笔记本同充，充电宝", "qb826").checked?.status, "待核实");
});
test("fixed PD, PPS ranges, private modes, voltage, EPR and cables are independent", () => {
  for (const [text, id, expected] of [
    ["65W笔记本 日本", "6-card", "排除"],
    ["65W笔记本 国内", "6-card", "满足"],
    ["65W笔记本 110V", "a15zm", "排除"],
    ["100W笔记本", "6-mini", "排除"],
    ["140W笔记本 5A线", "cd289", "排除"],
    ["140W笔记本 EPR", "cd289", "满足"],
    ["三星 S24 Ultra", "ccgan45cc", "满足"],
    ["三星 S24 Ultra 3A线", "ccgan45cc", "排除"],
    ["三星 S24 Ultra", "p0018", "排除"],
    ["Mate70", "p0018", "满足"],
    ["小米15", "mdy-17-ep", "待核实"],
    ["小米15 110V", "mdy-17-ep", "排除"],
    ["iPhone16", "6-card-2026", "待核实"],
    ["iPhone16 充电宝", "cp26-cable", "待核实"],
    ["iPhone16", "cp16", "待核实"],
    ["iPhone16 和 iPad10 充电宝", "25-se", "排除"],
    ["三星 S24 Ultra", "a07zmeu", "待核实"],
  ] as const)
    assert.equal(run(text, id).checked?.status, expected, text + " " + id);
});
test("add, remove, change preferences and ask about unrecognized models", () => {
  let n = parseRequest("苹果16 Pro Max，通勤，100元以内，充电宝").need;
  assert.deepEqual(n.devices, ["iphone16promax"]);
  assert.equal(n.scene, "通勤");
  assert.equal(n.budget, 10000);
  n = parseRequest("再加 iPad 10，预算改为 199.9 元", n).need;
  assert.deepEqual(n.devices, ["iphone16promax", "ipad10"]);
  assert.equal(n.budget, 19990);
  n = parseRequest("移除 iPhone16ProMax，优先轻便", n).need;
  assert.deepEqual(n.devices, ["ipad10"]);
  assert.equal(n.preference, "轻便");
  assert.equal(n.category, "powerbank");
  for (const text of [
    "iPhone 19",
    "小米 15 Pro",
    "iPhone 16 和未知笔记本",
    "MacBook Air M9",
    "一起充",
    "iPhone16 + Pixel 9",
    "iPhone16和耳机",
    "iPhone 16 需要45W",
  ])
    assert(parseRequest(text).question, text);
  assert.equal(parseRequest("iPhone16 预算不超过100").need.budget, 10000);
  assert.equal(parseRequest("三台苹果16").need.devices.length, 3);
  assert.throws(() => parseRequest("苹果 16，预算 80-100元"), /上限/);
  assert.equal(parseRequest("苹果16，两万毫安").need.capacity, 20000);
  assert.equal(parseRequest("苹果16，1.5万毫安").need.capacity, 15000);
  assert.deepEqual(parseRequest("65 W PD 的笔记本和 20 W PD iPhone 16 同充，预算 100 元").need.devices, [
    "pd65",
    "iphone16",
  ]);
  assert.equal(run("苹果16和iPad10同充，选充电宝", "pb720").checked?.status, "排除");
  assert.throws(() => parseRequest("iPhone16 要无线充"));
  assert.match(run("140W笔记本 充电宝", "30-power").checked!.checks[0].reason, /C2.*28 V/);
  assert.throws(() => validateNeed({ ...initialNeed, devices: ["made-up"] }));
  assert.throws(() => parseRequest("5台iPhone16"));
  assert.throws(() => parseRequest("iPhone 16 预算0元"));
});
test("correct one device without losing other devices, category or budget", () => {
  let need = parseRequest("iPhone 16 和 iPad 10，预算 100 元，充电宝").need;
  need = parseRequest("把 iPhone 16 换成 iPhone 16 Pro", need).need;
  assert.deepEqual(need.devices, ["iphone16pro", "ipad10"]);
  assert.equal(need.budget, 10000);
  assert.equal(need.category, "powerbank");
  need = parseRequest("不要充电宝，换成充电器，预算改到两百", need).need;
  assert.equal(need.category, "charger");
  assert.equal(need.budget, 20000);
  assert.match(parseRequest("再加个本子", need).question!, /笔记本型号/);
  need = parseRequest("再加一台 iPad 10", need).need;
  assert.equal(need.devices.length, 3);
  assert.deepEqual(parseRequest("去掉一台 iPad 10", need).need.devices, ["iphone16pro", "ipad10"]);
  assert.throws(() => parseRequest("移除 iPhone 15", need), /没有找到/);
  assert.throws(() => parseRequest("预算0元，手机型号不清楚"));
});
test("priced kits and integrated cable use only their own version and input range", () => {
  assert.deepEqual(
    run("100W笔记本 160元").results.map((x) => x.product.id),
    ["10-charger-se", "iqoo-124335", "vivo-125455"],
  );
  assert.equal(run("100W笔记本 150元", "vivo-125455").checked?.status, "排除");
  assert.equal(run("100W笔记本 159元", "v12060l1h0-cn").checked?.status, "待核实");
  assert.equal(run("100W笔记本 120V", "iqoo-124335").checked?.status, "排除");
  assert.equal(run("65W笔记本 120V", "vivo-125455").checked?.status, "满足");
  assert.equal(run("65W笔记本 125V", "vivo-125455").checked?.status, "排除");
  assert.match(run("小米 65W笔记本 充电宝 179元").results[0].checks[0].reason, /自带线.*3.25 A/);
  assert.equal(run("65W笔记本和 iPhone16 同充 充电宝", "pb1165mi").checked?.status, "待核实");
  assert(!prices.some((p) => p.productId === "sp012"));
});
test("known budgets, weights and preferred cable affect ranking", () => {
  assert.equal(run("iPhone 16 预算49元").results.length, 1);
  assert.equal(run("iPhone 16 预算48元").results.length, 0);
  assert.equal(run("iPhone16 自带线 100元").results[0].product.model, "AD653W");
  assert.equal(run("iPhone16 预算100元 轻便").results[0].product.model, "AD652S");
  assert.equal(run("iPhone16 80克以内", "cp6-mini").checked?.status, "待核实");
});

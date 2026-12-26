import type { Device } from "../data/devices";
import type { Port, Output } from "../data/outputs";
import { money, type PriceRecord, type Product } from "./domain";
import { defaultRules, validateNeed, type Need } from "./request";
export type Status = "满足" | "待核实" | "排除";
export type Check = { status: Status; reason: string };
export type Candidate = {
  product: Product;
  price?: PriceRecord;
  status: Status;
  checks: Check[];
  score: number;
};
const pass = (reason: string): Check => ({ status: "满足", reason });
const fail = (reason: string): Check => ({ status: "排除", reason });
const uncertain = (reason: string): Check => ({ status: "待核实", reason });
const order: Status[] = ["满足", "待核实", "排除"];
function status(checks: Check[]) {
  return checks.some((c) => c.status === "排除")
    ? "排除"
    : checks.some((c) => c.status === "待核实")
      ? "待核实"
      : "满足";
}
function connect(d: Device, port: Port, need: Need): Check {
  const built = port.name === "自带线";
  const line = `${port.name} → ${d.name}（${d.watts} W）`;
  const cable = built ? "使用自带线" : `需 ${d.cable}`;
  if (port.limit + 0.05 < d.watts && (d.protocol === "PD" || !port.pd))
    return fail(`${line}，该口上限 ${port.limit} W`);
  if (
    !built &&
    need.cable === "3A" &&
    (d.watts > 60 || (d.amps ?? 0) > 3 || (d.protocol === "PD" && d.watts > d.volts! * 3 + 0.05))
  )
    return fail(`${line}，3 A 线不足，${cable}`);
  if (!built && d.watts > 100 && need.cable === "5A") return fail(`${line}，普通 5 A 线不足，${cable}`);
  if (d.protocol === "PD") {
    const v = d.volts!,
      a = port.pd?.[v];
    if (!a) return uncertain(`${line}，${port.limit} W 分配下的 ${v} V 固定 PD 档未核实，${cable}`);
    if (v * a + 0.05 < d.watts) return fail(`${line}，${v} V 仅 ${a} A`);
    return pass(`${line}，PD ${v} V / ${a} A，${cable}`);
  }
  if (d.protocol === "PPS") {
    if (!port.pps) return uncertain(`${line}，需核实 PPS 范围和电流，${cable}`);
    const [min, max, amps] = port.pps;
    const desc = `${line}，PPS ${min}–${max} V / ${amps} A，${cable}`;
    if (min > d.minVolts! || max < d.volts! || amps < d.amps! || port.limit + 0.5 < d.watts)
      return fail(desc + "，未覆盖目标档位");
    return pass(desc + "，实际功率取决于握手");
  }
  if (!built && ["5A", "EPR"].includes(need.cable))
    return uncertain(`${line}，普通 PD 线无法确认私有快充，${cable}`);
  const mode = port.privateMode;
  if (mode?.[0] === d.protocol) {
    if (mode[1] * mode[2] + 0.05 < d.watts) return fail(`${line}，${mode[1]} V / ${mode[2]} A 不足`);
    if (d.volts === mode[1] && d.amps && mode[2] >= d.amps)
      return pass(`${line}，${d.protocol} ${mode[1]} V / ${mode[2]} A，${cable}`);
  }
  return uncertain(`${line}，${d.protocol} 的机型握手和电压档待核实，${cable}`);
}
function wiring(p: Product, ds: Device[], n: Need, data?: Output): Check[] {
  const multi = ds.length > 1;
  const low = p.category === "charger" && n.voltage <= 130;
  if (
    p.category === "charger" &&
    (n.voltage < (data?.minInput ?? 100) ||
      (low && (data?.low === false || n.voltage > (data?.lowMax ?? 130))))
  )
    return [fail(`${n.voltage} V 不符合输入条件`)];
  if (p.category === "charger" && n.voltage > 130 && n.voltage < 200)
    return [uncertain(`${n.voltage} V 下的输出档位待核实`)];
  for (const d of ds) {
    if (p.maxOutputW && p.maxOutputW < d.watts)
      return [fail(`${d.name} 需要 ${d.watts} W，整机最大 ${p.maxOutputW} W`)];
    if (d.protocol === "PD" && p.pdOutputW && p.pdOutputW < d.watts)
      return [fail(`${d.name} 需要 ${d.watts} W，单口 PD 上限 ${p.pdOutputW} W`)];
  }
  const total = ds.reduce((sum, d) => sum + d.watts, 0);
  const ceiling = multi ? (data?.sharedLimit ?? p.maxOutputW) : p.maxOutputW;
  if (multi && ceiling && total > ceiling)
    return [fail(`所需总功率 ${total} W 超过 ${ceiling} W。${p.specs["多口输出"] ?? ""}`)];
  if (multi && p.ports === "USB-C × 1") return [fail("只有一个输出口")];
  const unknown = ds.find((d) => !p.protocols.some((s) => s.startsWith(d.protocol)));
  if (unknown) return [uncertain(`${unknown.name} 需要 ${unknown.protocol}，该版本尚无对应协议依据`)];
  if (!data) return [uncertain("该版本的逐口档位尚未核实")];
  const single = low && data.low ? data.low : data.single;
  const combos = multi
    ? ((low ? (data.lowPairs ?? data.simultaneous) : data.simultaneous)?.filter(
        (ports) => ports.length === ds.length,
      ) ?? [])
    : single.map((port) => [port]);
  if (!combos.length) {
    return [
      uncertain(
        `${multi ? `${ds.length} 台同充的分配和协议` : "单口固定档"}待核实${multi && p.specs["多口输出"] ? "。" + p.specs["多口输出"] : ""}`,
      ),
    ];
  }
  // Try every distinct assignment, never mix ports from two different sharing modes.
  const plans: Check[][] = [];
  function assign(remaining: Port[], checks: Check[]) {
    if (!remaining.length) {
      plans.push(checks);
      return;
    }
    for (const port of remaining)
      assign(
        remaining.filter((candidate) => candidate !== port),
        [...checks, connect(ds[checks.length], port, n)],
      );
  }
  for (const ports of combos) assign(ports, []);
  const best = plans.sort((a, b) => order.indexOf(status(a)) - order.indexOf(status(b)))[0];
  if (multi && p.specs["多口输出"]) best.push(pass(p.specs["多口输出"]));
  if (p.specs["充电宝模式输出"])
    best.push(pass("按接入交流电的充电器模式核对，不适用于离线供电或 Turbo 模式。"));
  return best;
}
export function recommend(
  products: Product[],
  prices: PriceRecord[],
  input: Need,
  targetId?: string,
  rules = defaultRules,
) {
  const { deviceById, outputs } = rules;
  const need = validateNeed(input, false, rules),
    ds = need.devices.map((id) => deviceById.get(id)!);
  function assess(product: Product): Candidate {
    const price = prices.find((row) => row.productId === product.id);
    const checks = wiring(product, ds, need, outputs[product.id]);
    if (need.budget !== null) {
      if (!price) checks.push(uncertain("暂无建议好价，无法确认预算"));
      else if (price.amountCents > need.budget)
        checks.push(fail(`建议好价 ¥${money(price.amountCents)} 超出预算`));
    }
    if (need.maxWeight) {
      if (!product.weightG) checks.push(uncertain("重量待核实"));
      else if (product.weightG > need.maxWeight) checks.push(fail(`重量 ${product.weightG} g 超出限制`));
    }
    if (need.capacity && (!product.capacityMah || product.capacityMah < need.capacity))
      checks.push(product.capacityMah ? fail("容量未达要求") : uncertain("容量未核实"));
    if (need.brand && need.brand !== product.brand) checks.push(fail("不符合品牌要求"));
    const light = need.preference === "轻便" || need.scene === "通勤";
    const score =
      (need.preference === "自带线" && product.ports.includes("自带") ? 10 : 0) +
      (need.scene === "差旅" && (product.capacityMah ?? 0) >= 15000 ? 2 : 0) +
      (need.scene === "桌面" && product.tags.includes("桌面") ? 2 : 0) +
      (price ? 1 : 0) +
      (checks.some((c) => c.reason.includes("→")) ? 5 : 0) +
      (light && product.weightG && product.weightG <= 200 ? 3 : 0);
    return { product, price, checks, status: status(checks), score };
  }
  const target = products.find(
    (p) => p.id === targetId && p.category === need.category && p.status === "published",
  );
  const weight = (c: Candidate) => c.product.weightG ?? Infinity;
  const cost = (c: Candidate) => c.price?.amountCents ?? Infinity;
  const ranked = products
    .filter(
      (p) =>
        p.category === need.category &&
        p.status === "published" &&
        !p.baseProductId &&
        (!need.brand || p.brand === need.brand),
    )
    .map(assess)
    .sort(
      (a, b) =>
        order.indexOf(a.status) - order.indexOf(b.status) ||
        (need.preference === "轻便"
          ? weight(a) - weight(b)
          : need.preference === "便宜"
            ? cost(a) - cost(b)
            : 0) ||
        b.score - a.score ||
        cost(a) - cost(b) ||
        weight(a) - weight(b),
    );
  const matched = ranked.filter((c) => c.status === "满足");
  const cheapest = matched.filter((c) => c.price).sort((a, b) => cost(a) - cost(b))[0];
  const results = [...new Set([matched[0], cheapest, ...matched].filter(Boolean))].slice(0, 3);
  return {
    results,
    cheapest: cheapest?.product.id,
    checked: target && assess(target),
    pending: ranked.filter((c) => c.status === "待核实"),
    excluded: ranked.filter((c) => c.status === "排除"),
    matched: matched.length,
  };
}

// Offer a change only after rechecking all the other constraints.
export function alternatives(products: Product[], prices: PriceRecord[], need: Need, rules = defaultRules) {
  const other = need.category === "charger" ? "powerbank" : "charger";
  const options: [string, Partial<Need>][] = [];
  if (need.brand) options.push(["不限品牌", { brand: "" }]);
  if (need.maxWeight) options.push(["不限重量", { maxWeight: null }]);
  if (need.capacity) options.push(["不限容量", { capacity: null }]);
  if (need.cable !== "按建议配线") options.push(["按建议配线", { cable: "按建议配线" }]);
  if (need.budget) options.push(["取消预算上限", { budget: null }]);
  if (!need.capacity) {
    const label = other === "powerbank" ? "改查充电宝" : "改查充电器";
    options.push([label, { category: other }]);
    if (need.budget) options.push([label + "并取消预算上限", { category: other, budget: null }]);
  }
  return options.flatMap(([label, change]) => {
    const next = { ...need, ...change };
    let ranking = recommend(products, prices, next, undefined, rules);
    if (!ranking.matched) return [];
    if (
      change.category &&
      change.budget === null &&
      ranking.results.some((c) => c.price && c.price.amountCents <= need.budget!)
    )
      return [];
    if (change.budget === null && ranking.cheapest) {
      next.budget = ranking.results.find((c) => c.product.id === ranking.cheapest)!.price!.amountCents;
      label = label.replace("取消预算上限", `预算调至 ¥${money(next.budget)}`);
      ranking = recommend(products, prices, next, undefined, rules);
    }
    return [{ label, next, matched: ranking.matched, first: ranking.results[0] }];
  });
}

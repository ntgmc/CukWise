import { currentPrice, money, type PriceRecord, type Product } from "./domain";
import { choice, object, text, InputError } from "./validation";

export const deviceProfiles = [
  { id: "iphone", name: "iPhone / iPad（USB-C PD）", protocol: "PD", power: 20 },
  { id: "xiaomi", name: "小米 / REDMI", protocol: "小米澎湃秒充", power: 0 },
  { id: "samsung", name: "三星 Galaxy（PD / PPS）", protocol: "PPS", power: 0 },
  { id: "pd-phone", name: "其他支持 USB-C PD 的手机", protocol: "PD", power: 18 },
  { id: "laptop65", name: "USB-C PD 笔记本 · 65 W", protocol: "PD", power: 65 },
  { id: "laptop100", name: "USB-C PD 笔记本 · 100 W", protocol: "PD", power: 100 },
  { id: "laptop140", name: "USB-C PD 3.1 笔记本 · 140 W", protocol: "PD", power: 140 },
] as const;
export const scenarios = {
  commute: "日常通勤",
  travel: "出差旅行",
  desk: "桌面常驻",
  emergency: "随身应急",
} as const;
export type RecommendationInput = {
  category: "powerbank" | "charger";
  device: string;
  model: string;
  scenario: keyof typeof scenarios;
  budgetCents: number | null;
  maxWeight: number | null;
  preferCable: boolean;
  multipleDevices: boolean;
};
export function validateRecommendation(value: unknown): RecommendationInput {
  const v = object(value);
  for (const key of ["budgetCents", "maxWeight"] as const) {
    if (
      v[key] !== null &&
      v[key] !== undefined &&
      (typeof v[key] !== "number" ||
        !Number.isFinite(v[key]) ||
        Number(v[key]) <= 0 ||
        Number(v[key]) > 10000000)
    )
      throw new InputError("请填写有效的预算或重量。");
  }
  if (typeof v.preferCable !== "boolean" || typeof v.multipleDevices !== "boolean")
    throw new InputError("请选择使用偏好。");
  return {
    category: choice(v.category, ["powerbank", "charger"] as const, "产品分类"),
    device: choice(
      v.device,
      deviceProfiles.map((d) => d.id),
      "设备类型",
    ),
    model: text(v.model ?? "", "设备型号", 100, 0),
    scenario: choice(v.scenario, Object.keys(scenarios) as (keyof typeof scenarios)[], "使用场景"),
    budgetCents: (v.budgetCents as number | null) ?? null,
    maxWeight: (v.maxWeight as number | null) ?? null,
    preferCable: v.preferCable,
    multipleDevices: v.multipleDevices,
  };
}
export function recommend(
  products: Product[],
  prices: PriceRecord[],
  input: RecommendationInput,
  targetId?: string,
) {
  const profile = deviceProfiles.find((d) => d.id === input.device)!;
  const candidates = products.filter(
    (p) => p.category === input.category && p.status === "published" && !p.baseProductId,
  );
  function assess(product: Product) {
    const price = currentPrice(prices, product.id);
    const issues: string[] = [];
    if (!product.protocols.some((p) => p.startsWith(profile.protocol)))
      issues.push(`未确认支持 ${profile.protocol} 协议`);
    if (profile.protocol === "PD") {
      if (product.pdOutputW === null) issues.push("单口 PD 固定档功率未公开");
      else if (product.pdOutputW < profile.power)
        issues.push(`单口 PD ${product.pdOutputW} W，低于所需的 ${profile.power} W`);
    }
    if (price && input.budgetCents && price.amountCents > input.budgetCents)
      issues.push(`收录好价 ¥${money(price.amountCents)}，超出预算`);
    if (input.maxWeight && product.weightG !== null && product.weightG > input.maxWeight)
      issues.push(`重量 ${product.weightG} g，超过上限`);
    if (input.multipleDevices) {
      const ports = [...product.ports.matchAll(/×\s*(\d+)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
      if (ports < 2 && !(product.ports.includes("无线充") && product.specs["多口输出"]?.includes("无线")))
        issues.push("未确认可同时为多台设备充电");
    }
    if (issues.length) return { product, issues };
    const reasons: string[] = [];
    const notes: string[] = [];
    let score = 0;
    reasons.push(`支持${profile.protocol.startsWith("PD") ? " USB-C PD" : ` ${profile.protocol}`}协议`);
    if (profile.protocol !== "PD")
      notes.push(
        profile.protocol === "PPS"
          ? "三星 45 W 等快充档需匹配机型的 PPS 电压和电流范围"
          : "小米 / REDMI 高功率快充需搭配对应机型、接口和 6A 线",
      );
    if (profile.protocol === "PD")
      reasons.push(`单口 PD 固定档最高 ${product.pdOutputW} W，满足 ${profile.power} W 需求`);
    if (input.scenario === "commute" || input.scenario === "emergency") {
      if (product.capacityMah !== null && product.capacityMah <= 15000) {
        score += 5;
        reasons.push("容量适合日常随身补能");
      }
      if (product.weightG !== null && product.weightG <= 300) {
        score += 4;
        reasons.push(`重量 ${product.weightG} g，方便随身携带`);
      }
      if (product.tags.includes("轻便")) score += 2;
    }
    if (
      input.scenario === "travel" &&
      product.capacityMah !== null &&
      product.capacityMah >= 15000 &&
      product.capacityMah <= 25000
    ) {
      score += 5;
      reasons.push("容量适合差旅备用");
    }
    if (input.scenario === "desk" && product.tags.includes("桌面")) {
      score += 5;
      reasons.push("适合固定在桌面使用");
    }
    if (input.preferCable) {
      if (product.tags.includes("自带线") || product.ports.includes("自带")) {
        score += 6;
        reasons.push("自带线，出门少带一根线");
      } else notes.push("需要另配合适的充电线");
    }
    if (input.multipleDevices) {
      notes.push(`同充时单口功率可能下降。${product.specs["多口输出"] || "请核对所用接口组合的功率分配"}`);
    }
    if (product.specs["低压输入输出上限"]) notes.push(`低压交流输入：${product.specs["低压输入输出上限"]}`);
    if (product.tags.includes("二合一")) notes.push("插电、移动电源与 Turbo 模式各有输出档位");
    if (input.maxWeight && product.weightG === null) notes.push(`重量未公开，${input.maxWeight} g 上限待确认`);
    if (!price) notes.push(input.budgetCents ? "暂无普通用户好价，预算待确认" : "暂无普通用户好价");
    else {
      score += 2;
      notes.push(`报价来自${price.platform}，请核对店铺和优惠条件`);
    }
    if (input.model) notes.push(`${input.model} 的实际充电功率以对应机型与线材实测为准`);
    const constraintsConfirmed =
      (!input.budgetCents || !!price) && (!input.maxWeight || product.weightG !== null);
    return {
      product,
      price: price ?? null,
      score,
      reasons,
      notes,
      constraintsConfirmed,
      match: profile.protocol === "PD" ? "协议与固定 PD 功率匹配" : "支持协议 · 机型功率待核对",
    };
  }
  const target = products.find(
    (p) => p.id === targetId && p.status === "published" && p.category === input.category,
  );
  const checked = target && assess(target);
  const ranked = candidates
    .map(assess)
    .filter((item) => item.issues === undefined)
    .sort(
      (a, b) =>
        Number(b.constraintsConfirmed) - Number(a.constraintsConfirmed) ||
        b.score - a.score ||
        (a.product.weightG ?? Infinity) - (b.product.weightG ?? Infinity) ||
        a.product.id.localeCompare(b.product.id),
    );
  return {
    checked,
    results: ranked.slice(0, 3),
    matched: ranked.length,
    profile: profile.name,
    considered: candidates.length,
  };
}

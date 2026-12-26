import type { PublicReview } from "./domain";
import { money } from "./domain";
import type { Candidate, recommend, alternatives } from "./recommend";
import { defaultRules, type Need } from "./request";
import { choice, InputError, text } from "./validation";
import { fields, focuses, type Focus } from "./turn";

type Ranking = ReturnType<typeof recommend>;
export function role(c: Candidate, r: Ranking) {
  if (c.status !== "满足") return c.status;
  if (c === r.results[0]) return c.product.id === r.cheapest ? "首选 · 已知好价最低" : "首选";
  return c.product.id === r.cheapest ? "性价比之选" : "备选";
}
export function suggestedChange(choices: ReturnType<typeof alternatives>, need: Need) {
  return choices
    .slice(0, 3)
    .find(
      ({ next }) =>
        next.category !== need.category || next.budget !== need.budget || next.cable !== need.cable,
    );
}
export function decisionQuestion(choices: ReturnType<typeof alternatives>, need: Need) {
  const option = suggestedChange(choices, need);
  if (!option) return null;
  const { next } = option;
  if (next.category !== need.category)
    return {
      focus: "category" as const,
      question:
        next.budget !== need.budget
          ? "可以更换充电器或充电宝并调整预算上限吗？"
          : "可以更换充电器或充电宝吗？",
    };
  if (next.budget !== need.budget) return { focus: "budget" as const, question: "可以调整预算上限吗？" };
  if (next.cable !== need.cable) return { focus: "cable" as const, question: "可以更换充电线吗？" };
  return null;
}
export function tradeoff(candidate: Candidate, ranking: Ranking, need: Need) {
  if (candidate.status !== "满足") return;
  const cheap = ranking.results.find((other) => other.product.id === ranking.cheapest);
  const p = candidate.product;
  if (!cheap?.price) return;
  if (!candidate.price) return `该版本缺少好价，暂时无法和 ${cheap.product.model} 比较入手成本。`;
  const delta = candidate.price.amountCents - cheap.price.amountCents;
  if (delta <= 0) return;
  const base = cheap.product;
  const differences: string[] = [];
  if (base.weightG && p.weightG && base.weightG !== p.weightG)
    differences.push(
      `标注重量${p.weightG < base.weightG ? "轻" : "重"} ${Math.abs(p.weightG - base.weightG)} g`,
    );
  if (base.capacityMah && p.capacityMah && base.capacityMah !== p.capacityMah)
    differences.push(
      `标称容量${p.capacityMah > base.capacityMah ? "多" : "少"} ${Math.abs(p.capacityMah - base.capacityMah)} mAh`,
    );
  if (base.ports !== p.ports) differences.push(`接口从 ${base.ports} 换成 ${p.ports}`);
  if (!base.weightG || !p.weightG) differences.push("重量资料不全，无法比较轻重");
  return `${need.scene}使用，比 ${base.model} 多花 ¥${money(delta)}，${differences.join("，") || "目前没有可确认的重量、容量或接口优势"}。两款都满足本次${need.devices.length > 1 ? "同充" : "供电"}要求，不能据此认定充得更快。`;
}
// Keep product claims and their citations together, separate from the model's advice.
export function evidence(need: Need, r: Ranking, reviews: PublicReview[], rules = defaultRules) {
  const { deviceById, outputs } = rules;
  const rows = [...r.results, ...r.pending.slice(0, r.results.length ? 1 : 2)];
  const candidates = rows.map((c) => {
    const p = c.product,
      review = reviews.find((x) => x.productId === p.id);
    const facts: Record<string, string> = {
      wiring:
        c.checks
          .filter((x) => x.status === "满足" && x.reason.includes("→"))
          .map((x) => x.reason)
          .join("。") ||
        `设备需要${need.devices
          .map((id) => {
            const d = deviceById.get(id)!;
            return `${d.name} 的 ${d.watts} W ${d.protocol} 档`;
          })
          .join("和")}。`,
      ports: p.ports,
    };
    if (c.price)
      facts.price = `建议入手价 ¥${money(c.price.amountCents)}（${c.price.recordedAt}），实际售价需自行核对。`;
    if (p.weightG) facts.weight = `重量 ${p.weightG} g。`;
    if (p.capacityMah) facts.capacity = `标称容量 ${p.capacityMah} mAh。`;
    if (review) facts.review = `${review.nickname} 在 ${review.device} 条件下的记录：${review.content}`;
    const tradeoffs: Record<string, string> = { cable: "须核对手头线材与设备的实际握手条件。" };
    if (!c.price) tradeoffs.cost = "没有建议好价，暂时无法判断入手成本。";
    if (!p.weightG) tradeoffs.weight = "未核实重量。";
    if (p.specs["多口输出"]) tradeoffs.shared = p.specs["多口输出"];
    if (p.specs["低压输入输出上限"]) tradeoffs.voltage = p.specs["低压输入输出上限"];
    if (c.status === "待核实") {
      const missing = new Set(
        c.checks
          .filter((x) => x.status === "待核实")
          .map(({ reason }) => {
            if (reason.includes("建议好价")) return "该版本的入手价";
            if (reason.includes("重量")) return "重量";
            if (reason.includes("容量")) return "容量";
            return need.devices.length > 1 ? "同时使用各接口时的协议与档位" : "对应设备的协议与档位";
          }),
      );
      tradeoffs.missing = `仍需确认${[...missing].join("和")}。`;
    }
    const peer = c.status === "满足" ? r.results.find((other) => other.product.id !== p.id) : undefined;
    if (peer) {
      const other = peer.product;
      if (p.weightG && other.weightG && p.weightG !== other.weightG) {
        const delta = p.weightG - other.weightG;
        (delta < 0 ? facts : tradeoffs).weightGap =
          `与 ${other.model} 相比，机身${delta < 0 ? "轻" : "重"} ${Math.abs(delta)} g。`;
      }
      if (c.price && peer.price && c.price.amountCents !== peer.price.amountCents) {
        const delta = c.price.amountCents - peer.price.amountCents;
        (delta < 0 ? facts : tradeoffs).priceGap =
          `建议好价比 ${other.model} ${delta < 0 ? "低" : "高"} ¥${money(Math.abs(delta))}。`;
      }
    }
    return {
      id: p.id,
      name: `${p.brand} ${p.model}`,
      role: role(c, r),
      checks: c.checks,
      facts,
      tradeoffs,
      source: p.sourceUrl,
      portSource: outputs[p.id]?.source,
      readings: outputs[p.id]?.readings,
      price: c.price,
      review: review?.sourceUrl,
    };
  });
  return { need, devices: need.devices.map((id) => deviceById.get(id)!), candidates };
}
export type Evidence = ReturnType<typeof evidence>;
// Only advice and questions may be generated. Product assertions must be verbatim catalog values.
export const adviceWords =
  "你 您 的 和 与 或 再 也 先 要 把 将 在 为 从 按 带上 出门 出发前 随身 背包 放进 收纳 时 前 后 里 还 可 可以 建议 请 更 优先 留意 看 看看 关注 对照 比较 考虑 核实 确认 核对 检查 预留 权衡 记得 别忘了 看重 在意 需要 如果 经常 每天 一起 同时 使用 携带 充电 设备 手机 电脑 平板 笔记本 充电器 充电宝 插座 接口 接法 接线 分配 功率 供电 线材 充电线 手头 已有 原装 重量 容量 体积 便携性 预算 价格 成本 花费 入手前 选购时 下单前 出行 电压 插头 占用 空间 位置 需求 条件 限制 实测 表现 差异 取舍 缺项 档位 是否 适合 合用 习惯 安排 这款 搭配 优势 依据 多口 同充 负担 方便 轻便 便宜 自带线";
export const questionWords =
  "你 您 的 和 与 或 并 想 是 哪 什么 具体 完整 型号 设备 手机 笔记本 平板 电脑 充电器 充电宝 哪款 哪种 几台 需要 一起 同时 同充 使用 充电 供电 功率 预算 上限 最多 多少 元 可以 能 接受 调整 放宽 更换 品牌 品类 补充 请 请问 是否 必须 手头 现有 有 线材 充电线 规格 电流 多大 哪些 更 在意 看重 优先 考虑 偏好 重量 容量 价格 便携 轻便 便宜 自带线 还是 吗 呢 是不是 愿意 确认 选择 输入 电压 场景 通勤 差旅 桌面 日常 携带 时 还 要 另 一台 加上 那台 这台 另外 只 保留 去掉";
function prose(value: unknown, words: string) {
  const s = text(value, "建议", 64, 5);
  const tokens = words.split(" ");
  const ends = new Set([0]);
  for (const i of ends) for (const word of tokens) if (s.startsWith(word, i)) ends.add(i + word.length);
  if (!ends.has(s.length)) throw new InputError("解读含未核实的内容。");
  return s;
}
const topics = {
  device: /设备|型号|手机|电脑|平板|笔记本|功率|几台/,
  budget: /预算|多少元/,
  cable: /线材|充电线|电流/,
  category: /充电器|充电宝|品类/,
  preference: /偏好|重量|价格|容量|轻便|在意|看重/,
};
export function followup(value: unknown, focus?: Focus) {
  const s = prose(value, questionWords + " ， ？");
  if (
    !/^[^？]+？$/.test(s) ||
    !/(?:哪|什么|几台|多少|是否|吗|呢|还是|多大)/.test(s) ||
    (focus && !topics[focus].test(s))
  )
    throw new InputError("请补充需求。");
  return s;
}
const subjects: Record<string, RegExp> = {
  weight: /重量|负担|便携|携带|背包/,
  price: /价格|成本|花费|预算/,
  capacity: /容量/,
  ports: /接口|接线|插座/,
  wiring: /接法|线材|设备|接口|同充|供电|功率|档位|充电线/,
  review: /实测|表现|设备|功率/,
  shared: /分配|多口|同充|同时|接口/,
  voltage: /电压|插头/,
  cable: /线材|充电线/,
  missing: /缺项|档位|限制|条件|分配|价格|预算|功率|重量|供电|接法/,
};
function matchesAdvice(s: string, key: string) {
  const subject = subjects[key === "cost" ? "price" : key.replace("Gap", "")];
  return (
    subject?.test(s) &&
    !/(?:这款|更)(?:轻便|适合|便宜|方便|合用)|可以(?:同时|一起|给|充电|供电)|，{2}|(.{2,})\1\1/.test(s)
  );
}
export function validateExplanation(value: unknown, data: Evidence) {
  const v = fields(value, ["points", "question", "focus"]);
  if (!Array.isArray(v.points) || v.points.length !== data.candidates.length)
    throw new InputError("候选不符。");
  const points = v.points.map((point, i) => {
    const p = fields(point, ["id", "reason", "fact", "caution", "tradeoff"]),
      row = data.candidates[i];
    const id = choice(p.id, [row.id], "证据型号");
    const words = adviceWords + " ， " + data.need.scene;
    const reason = prose(p.reason, words),
      caution = prose(p.caution, words);
    if (
      !reason.includes(data.need.scene) ||
      ![reason, caution].every((s) => /看|留意|关注|对照|核实|确认|检查|考虑|核对|比较|权衡|预留/.test(s)) ||
      reason === caution
    )
      throw new InputError("缺少场景建议。");
    const fact = choice(p.fact, Object.keys(row.facts), "事实"),
      tradeoff = choice(p.tradeoff, row.role === "待核实" ? ["missing"] : Object.keys(row.tradeoffs), "取舍");
    if (!matchesAdvice(reason, fact) || !matchesAdvice(caution, tradeoff))
      throw new InputError("建议与依据不符。");
    return { id, reason, fact, caution, tradeoff };
  });
  if (v.question === null && v.focus === null) return { points, question: null, focus: null };
  const focus = choice(v.focus, focuses, "待补充项");
  if (focus === "budget" && !data.need.budget) throw new InputError("预算已经不限。");
  return { points, question: followup(v.question, focus), focus };
}
export type Explanation = ReturnType<typeof validateExplanation>;
export function bindExplanation(value: unknown, data: Evidence) {
  const explanation = validateExplanation(value, data);
  const citations = explanation.points.map(({ fact, tradeoff }, i) => {
    const c = data.candidates[i];
    return [
      c.facts[fact],
      c.tradeoffs[tradeoff],
      c.source,
      c.portSource ?? null,
      c.readings ?? null,
      c.review ?? null,
      c.price?.sourceUrl ?? null,
      c.checks,
    ];
  });
  return { explanation, citations };
}

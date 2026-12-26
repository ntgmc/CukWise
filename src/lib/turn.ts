import { defaultRules, initialNeed, parseRequest, validateNeed, type Need } from "./request";
import { choice, InputError, object, text } from "./validation";

// Apply the same boundary before the browser request and before forwarding to the provider.
export function shoppingText(value: unknown) {
  const s = text(value, "本轮需求", 400);
  if (
    /@|https?:|www\.|(?:\d[\s-]*){7}|地址|住在|收件|联系|电话|微信|邮箱|姓名|我叫|学号|工号|身份证|订单|单号|密码|密钥|令牌|个人信息|私人|备注|公司|学校|街道|小区|门牌|[省市区县路街巷号栋室]\d|\d+号楼|\b(?:token|secret|key|bearer)\b/i.test(
      s
        .normalize("NFKC")
        .replace(/[\u200b-\u200d\ufeff]/g, "")
        .replace(/(?<=\d)[.，,·() ]+(?=\d)/g, ""),
    )
  )
    throw new InputError("可能含个人信息，请删去无关内容再使用 AI，或取消勾选在本地查询。");
  return s;
}
export function context(need: Need) {
  return Object.fromEntries(
    Object.entries(need).filter(([k, v]) =>
      k === "devices" ? need.devices.length : v !== initialNeed[k as keyof Need],
    ),
  );
}
export function fields(value: unknown, allowed: string[]) {
  const v = object(value);
  if (Object.keys(v).some((k) => !allowed.includes(k))) throw new InputError("请求字段无效。");
  return v;
}
export function conditions(value: unknown, rules = defaultRules) {
  const v = fields(value, Object.keys(initialNeed));
  const merged = { ...initialNeed, ...v };
  // An incomplete turn can retain a budget or scene while awaiting a device.
  const need = validateNeed(merged, true, rules);
  if (need.category === "charger" && need.capacity !== null) throw new InputError("请核对充电宝容量。");
  return need;
}
export const focuses = ["device", "budget", "cable", "category", "preference"] as const;
export type Focus = (typeof focuses)[number];
export function turnRequest(value: unknown, rules = defaultRules) {
  const v = fields(value, ["turn", "context", "focus"]);
  return {
    turn: shoppingText(v.turn),
    context: context(conditions(v.context, rules)),
    focus: v.focus === undefined ? undefined : choice(v.focus, focuses, "待补充项"),
  };
}
export type Turn = ReturnType<typeof turnRequest>;
export function interpret(value: unknown, turn: Turn, rules = defaultRules) {
  const { deviceById } = rules;
  const v = fields(value, ["changes", "replace", "add", "remove", "focus", "question"]);
  const changes = fields(
    v.changes,
    Object.keys(initialNeed).filter((k) => k !== "devices"),
  );
  if (
    typeof v.replace !== "boolean" ||
    !Array.isArray(v.add) ||
    !Array.isArray(v.remove) ||
    (v.replace && v.remove.length) ||
    [...v.add, ...v.remove].some((id) => !deviceById.has(id))
  )
    throw new InputError("请核对设备。");
  const previous = conditions(turn.context, rules);
  const devices = v.replace ? [] : previous.devices.slice();
  for (const id of v.remove) {
    const i = devices.indexOf(id);
    if (i < 0) throw new InputError("未找到要移除的设备。");
    devices.splice(i, 1);
  }
  devices.push(...v.add);
  const need = conditions(
    {
      ...turn.context,
      ...(changes.category === "charger" ? { capacity: null } : {}),
      ...changes,
      devices,
    },
    rules,
  );
  const focus = v.focus === null ? null : choice(v.focus, focuses, "待补充项");
  if (
    !focus &&
    (!devices.length || v.question !== null || /无线充|边充边放|轮流充|分开充|双擎|turbo/i.test(turn.turn))
  )
    throw new InputError("请明确设备和有线充电需求。");
  // A provider cannot silently replace an explicit model, budget or electrical constraint.
  let local;
  try {
    local = parseRequest(turn.turn, previous, rules);
  } catch (error) {
    if (!focus && /(?:预算|¥|￥)\s*[-−]|\d\s*[-~至到]\s*\d|\d+\s*(?:元|伏|[vV])/.test(turn.turn)) throw error;
  }
  if (local) {
    for (const key of ["budget", "voltage", "cable", "capacity", "maxWeight"] as const)
      if (local.need[key] !== previous[key] && need[key] !== local.need[key])
        throw new InputError("条件与原文不一致。");
    if (
      !focus &&
      local.question &&
      /iphone|苹果\s*\d|小米\s*\d|pixel|macbook|galaxy|ipad|redmi|华为\s*mate|一加\s*\d/i.test(turn.turn)
    )
      throw new InputError("请核对完整型号。");
    if (
      !local.question &&
      !focus &&
      local.need.devices.join() !== previous.devices.join() &&
      [...local.need.devices].sort().join() !== [...devices].sort().join()
    )
      throw new InputError("设备型号与原文不一致。");
  }
  if (!focus && JSON.stringify(need) === JSON.stringify(previous) && !local)
    throw new InputError("没有识别到新条件。");
  if (
    turn.focus === "device" &&
    !focus &&
    devices.join() === previous.devices.join() &&
    !/只留|只充|不带|算了|只带/.test(turn.turn)
  )
    throw new InputError("请先核对未识别的设备。");
  if (
    focus === "device" &&
    local &&
    !local.question &&
    local.need.devices.length &&
    (turn.focus !== "device" || local.need.devices.join() !== previous.devices.join())
  )
    return { need: local.need, focus: null, question: null };
  return { need, focus, question: v.question };
}

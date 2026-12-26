import { devices, deviceById, type Device } from "../data/devices";
import { outputs } from "../data/outputs";
import { centsFromInput, choice, InputError, object } from "./validation";

export const brands = [
  "酷态科",
  "小米",
  "安克",
  "绿联",
  "倍思",
  "紫米",
  "闪极",
  "华为",
  "OPPO",
  "vivo",
  "iQOO",
];
export const defaultRules = { devices, deviceById, outputs, brands };
export function rulesFor(devices: Device[], ports: typeof outputs, brandNames: string[]) {
  return {
    devices,
    deviceById: new Map(devices.map((d) => [d.id, d])),
    outputs: ports,
    brands: [...new Set([...brands, ...brandNames])],
  };
}
export type Need = {
  devices: string[];
  category: "charger" | "powerbank";
  budget: number | null;
  brand: string;
  scene: "通勤" | "差旅" | "桌面" | "日常";
  preference: "轻便" | "便宜" | "自带线" | "均衡";
  voltage: number;
  cable: "按建议配线" | "3A" | "5A" | "EPR" | "原装";
  maxWeight: number | null;
  capacity: number | null;
};
export const initialNeed: Need = {
  devices: [],
  category: "charger",
  budget: null,
  brand: "",
  scene: "日常",
  preference: "均衡",
  voltage: 220,
  cable: "按建议配线",
  maxWeight: null,
  capacity: null,
};
export function validateNeed(value: unknown, allowEmpty = false, rules = defaultRules): Need {
  const { deviceById, brands } = rules;
  const v = object(value);
  if (
    !Array.isArray(v.devices) ||
    (!allowEmpty && !v.devices.length) ||
    v.devices.length > 4 ||
    v.devices.some((id) => !deviceById.has(id))
  )
    throw new InputError("请指定 1 至 4 台已收录设备。");
  function number(k: string, max: number) {
    const n = v[k];
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1 || n > max)
      throw new InputError("请核对预算、重量、电压或容量。");
    return n;
  }
  const voltage = number("voltage", 240);
  if (voltage < 100) throw new InputError("请提供 100 至 240 V 的交流输入电压。");
  return {
    devices: v.devices,
    category: choice(v.category, ["charger", "powerbank"] as const, "类别"),
    budget: v.budget === null ? null : number("budget", 10000000),
    brand: choice(v.brand, ["", ...brands], "品牌"),
    scene: choice(v.scene, ["通勤", "差旅", "桌面", "日常"] as const, "场景"),
    preference: choice(v.preference, ["轻便", "便宜", "自带线", "均衡"] as const, "偏好"),
    voltage,
    cable: choice(v.cable, ["按建议配线", "3A", "5A", "EPR", "原装"] as const, "线材"),
    maxWeight: v.maxWeight === null ? null : number("maxWeight", 100000),
    capacity: v.capacity === null ? null : number("capacity", 1000000),
  };
}
export const compact = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·-]/g, "");
export function parseRequest(raw: string, previous = initialNeed, rules = defaultRules) {
  const { devices, deviceById, brands } = rules;
  const aliases = devices
    .flatMap((d) => [d.name, ...d.aliases].map((a) => ({ id: d.id, alias: compact(a) })))
    .sort((a, b) => b.alias.length - a.alias.length);
  if (!raw.trim() || raw.length > 400) throw new InputError("请用 400 字以内描述设备和用途。");
  const need = { ...previous, devices: [...previous.devices] };
  let text = raw.normalize("NFKC").trim();
  if (need.budget)
    text = text.replace(
      /^(?:那就|改到|改成|换成)?(\d+(?:\.\d+)?|[一二两三四五六七八九]百)(?:吧|就行)?$/,
      "预算$1",
    );
  if (/^(?:去掉|移除)最后一台$/.test(text) && need.devices.length)
    text = `去掉${deviceById.get(need.devices.at(-1)!)!.name}`;
  if (/\d\s*(?:元|块)?\s*[-−~至到–—]\s*\d/.test(text))
    throw new InputError("请只写一个上限，例如“预算 100 元”或“重量 200 克以内”。");
  if (/(?:预算|¥)\s*[-−]|[-−]\s*\d+(?:\.\d+)?元/.test(text)) throw new InputError("预算需大于零。");
  let s = compact(text.replace(/(\d)\s+(?=\d)/g, "$1，"))
    .replace(/(\d+w(?:pd)?)的(?=笔记本|电脑|手机)/g, "$1")
    .replace(/(\d+a)的线/g, "$1线")
    .replace(/(?:不要|不用|不选|不考虑)(充电宝|移动电源|充电器|充电头|墙充)/g, (_, category: string) =>
      /充电宝|移动电源/.test(category) ? "充电器" : "充电宝",
    )
    .replace(
      /(预算(?:改为|改到|改成|上调到|降到|提高到|是|为)?)([一二两三四五六七八九])百(?=元|块|以内|以下|[，,。]|$)/g,
      (_, prefix: string, n: string) => prefix + "〇一二三四五六七八九".indexOf(n.replace("两", "二")) * 100,
    )
    .replace(/([一两二三四五])万(?=毫安|mah)/g, (_, digit: string) =>
      String("〇一二三四五".indexOf(digit.replace("两", "二")) * 10000),
    );
  if (/turbo|双擎|无线充|边充边放|分开充|轮流充/.test(s))
    throw new InputError("暂只核对有线输出，多台设备按同时充电处理。分开使用时请逐台查询。");
  const found: { id: string; index: number; remove: boolean }[] = [];
  for (const { alias, id } of aliases) {
    let start = 0;
    while (start < s.length) {
      const i = s.indexOf(alias, start);
      if (i < 0) break;
      start = i + alias.length;
      if (
        /^(?:pro|plus|ultra|max|mini|se|e\b|s\b)/.test(s.slice(start)) ||
        (/\d$/.test(alias) && /^\d/.test(s.slice(start)))
      )
        continue;
      const prefix = s.slice(0, i);
      const remove =
        /(?:移除|去掉|不要|删掉|删除|不带|减去)(?:[一两二三四\d]+(?:台|部|个))?$/.test(prefix) ||
        /^(?:不要了|不用了|不充了)/.test(s.slice(start));
      const quantity = prefix.match(/(\d+|[两二三四五六七八九十])(?:台|部|个)$/)?.[1];
      const count = quantity
        ? Number(quantity.replace("两", "二")) ||
          "〇一二三四五六七八九十".indexOf(quantity.replace("两", "二"))
        : 1;
      if (count < 1 || count > 4) throw new InputError("一次最多核对四台设备，请分组查询。");
      for (let n = 0; n < count; n++) found.push({ id, index: i, remove });
      s = prefix + " ".repeat(alias.length) + s.slice(start);
    }
  }
  found.sort((a, b) => a.index - b.index);
  const swapping =
    found.length === 2 && /^(?:换成|改成|改为|换为)$/.test(s.slice(found[0].index, found[1].index).trim());
  if (swapping) {
    const index = need.devices.indexOf(found[0].id);
    if (index < 0) throw new InputError("没有找到要替换的设备，请核对已选机型。");
    need.devices[index] = found[1].id;
  } else if (/只(?:带|留|充|要给)|设备改成|(?:换成|改用|改成)\s+/.test(s) && found.length) need.devices = [];
  const added = new Set<string>();
  for (const { id, remove } of swapping ? [] : found) {
    if (remove) {
      const i = need.devices.indexOf(id);
      if (i < 0) throw new InputError("没有找到要移除的设备，请核对已选机型。");
      need.devices.splice(i, 1);
    } else if (!need.devices.includes(id) || added.has(id) || /再加|加一|增加/.test(s)) {
      need.devices.push(id);
      added.add(id);
    }
  }
  const category = s.match(/充电宝|移动电源|充电器|充电头|墙充|插座/g)?.at(-1);
  if (category === "充电宝" || category === "移动电源") need.category = "powerbank";
  else if (category) {
    need.category = "charger";
    need.capacity = null;
  }
  if (/日常|场景不限/.test(s)) need.scene = "日常";
  else if (/通勤|上班/.test(s)) need.scene = "通勤";
  else if (/出差|旅行|旅游|差旅/.test(s)) need.scene = "差旅";
  else if (/桌面|办公室|常驻/.test(s)) need.scene = "桌面";
  if (/不要自带线|不考虑重量|取消偏好|均衡/.test(s)) need.preference = "均衡";
  else if (/轻便|轻巧|便携|轻一点|轻点|轻薄|最轻/.test(s)) need.preference = "轻便";
  else if (/自带线|带线款/.test(s)) need.preference = "自带线";
  else if (/便宜|省钱|性价比|低价/.test(s)) need.preference = "便宜";
  if (/不限品牌|品牌不限|所有品牌|取消品牌/.test(s)) need.brand = "";
  else for (const b of brands) if (s.includes(b.toLowerCase())) need.brand = b;
  const budget =
    s.match(
      /(?:预算(?:不超过|最多|上限|控制在|改为|改到|改成|上调到|降到|提高到|是|为|≤)?|[¥￥])[:¥￥]?(\d+(?:\.\d+)?)(?![\d.wvg])/i,
    )?.[1] ?? s.match(/(\d+(?:\.\d+)?)(?:元|块|以内|以下)/)?.[1];
  if (/不[限设]预算|预算不限|取消预算|不看价格/.test(s)) need.budget = null;
  else if (budget) need.budget = centsFromInput(budget);
  else if (/预算/.test(s)) throw new InputError("请写明预算，例如“预算 150 元”或“预算不限”。");
  const voltage = s.match(/(\d{3})(?:v(?!ivo)|伏)/)?.[1];
  if (voltage) need.voltage = Number(voltage);
  else if (s.includes("日本")) need.voltage = 100;
  else if (s.includes("美国")) need.voltage = 120;
  else if (s.includes("国内")) need.voltage = 220;
  const weight = s.match(/(\d+)(?:克|g)(?![a-z])/i)?.[1];
  if (weight) need.maxWeight = Number(weight);
  else if (/重量不限|不限重量|不考虑重量|取消重量/.test(s)) need.maxWeight = null;
  const capacity = s.match(/(\d+(?:\.\d+)?)(万)?(?:mah|毫安)/);
  if (capacity) {
    need.capacity = Number(capacity[1]) * (capacity[2] ? 10000 : 1);
    need.category = "powerbank";
  } else if (/不限容量|容量不限|取消容量/.test(s)) need.capacity = null;
  if (/按建议配线|线材不限|取消线材/.test(s)) need.cable = "按建议配线";
  else if (/epr|240w线/.test(s)) need.cable = "EPR";
  else if (/3a线|60w线|只有3a/.test(s)) need.cable = "3A";
  else if (/5a线|100w线|只有5a/.test(s)) need.cable = "5A";
  else if (/原装线/.test(s)) need.cable = "原装";
  if (need.devices.length > 4) throw new InputError("一次最多核对四台设备，请分组查询。");
  const remaining = s.replace(/(?:pd)?\d+w线|\d+(?:\.\d+)?万?mah|\d+[wa]线|\d{3}v/g, "");
  const extraWatts = [...remaining.matchAll(/(\d+)(?:w|瓦)/g)].some(
    ([, w]) => !need.devices.some((id) => deviceById.get(id)?.watts === Number(w)),
  );
  const unknown =
    extraWatts ||
    /(iphone|ipad|macbook|苹果\d|小米\d|华为mate|galaxy|redmi|findx|vivo[xs]|thinkpad|surface|pixel|airpods|watch|耳机|手表|相机|掌机|游戏机|[a-z]+\d+|荣耀|魅族|联想|戴尔|华硕|拯救者|平板|笔记本|本子|手机|电脑)/i.test(
      remaining.replace(/(?:pd)?\d+w/g, ""),
    );
  const multi = /(同充|一起充|同时|两台|多台)/.test(s);
  let question: string | null = null;
  if (extraWatts) question = "请补充该功率对应的机型或有线 PD 需求。手机和笔记本的目标功率要分别写明。";
  else if (unknown && /笔记本|本子|电脑|macbook|thinkpad|surface/i.test(remaining))
    question = "请补充笔记本型号，或写明已确认的输入要求，例如“65W PD 笔记本”。";
  else if (unknown) question = "请补充未识别设备的完整型号，或已确认的 PD 功率。可以展开下方支持列表核对。";
  else if (multi && need.devices.length === 1)
    question = "请补充要一起充电的另一台设备型号或已确认的 PD 功率。";
  else if (!need.devices.length)
    question = "请补充设备型号或已确认的 PD 功率，例如“iPhone 16”或“65W 笔记本”。";
  if (!question && JSON.stringify(need) === JSON.stringify(previous) && !found.length)
    throw new InputError("没有识别到新条件。可以写“再加 iPad 10”“去掉 iPhone 16”或“预算改为 200 元”。");
  return { need: validateNeed(need, !!question, rules), question };
}

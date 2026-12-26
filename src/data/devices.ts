const iphone = "https://support.apple.com/zh-cn/102574";
const mac = "https://support.apple.com/zh-cn/102378";
const pd = "https://www.usb.org/usb-charger-pd";
const galaxy = "https://www.chongdiantou.com/archives/313633.html";
export type Protocol = "PD" | "PPS" | "小米澎湃秒充" | "华为超级快充" | "SUPERVOOC" | "vivo闪充";
export type Device = {
  id: string;
  name: string;
  aliases: string[];
  watts: number;
  protocol: Protocol;
  source: string;
  cable: string;
  volts?: number;
  amps?: number;
  minVolts?: number;
  note: string;
};
// Voltages are adapter screening points, not a claim about sustained draw.
function fixed(id: string, name: string, aliases: string[], watts: number, source: string, note: string): Device {
  return {
    id,
    name,
    aliases,
    watts,
    protocol: "PD",
    source,
    volts: watts === 140 ? 28 : watts > 20 ? 20 : 9,
    cable: watts > 100 ? "240 W EPR 线" : watts > 60 ? "5 A 电子标记线" : "USB-C 线",
    note,
  };
}
export const devices: Device[] = [
  ...["15", "15 Plus", "15 Pro", "15 Pro Max", "16", "16 Plus", "16 Pro", "16 Pro Max", "16e"].map((model) =>
    fixed(
      "iphone" + model.toLowerCase().replaceAll(" ", ""),
      `iPhone ${model}`,
      [`苹果${model}`, `ip${model}`],
      20,
      iphone,
      "按 Apple 20 W 有线快充测试适配器筛选",
    ),
  ),
  fixed(
    "ipad10",
    "iPad 第 10 代",
    ["ipad10", "ipad第十代", "苹果平板10"],
    20,
    "https://support.apple.com/zh-cn/111840",
    "按原配 20 W USB-C 适配器筛选",
  ),
  ...[2, 3, 4].map((n) =>
    fixed(
      `airm${n}`,
      `MacBook Air M${n}`,
      [`mba m${n}`, `m${n} air`, `air m${n}`, `m${n} macbook air`],
      70,
      mac,
      "按 Apple 70 W 快充方案筛选，USB-C 或 MagSafe 3",
    ),
  ),
  ...[65, 100, 140].map((w) =>
    fixed(
      `pd${w}`,
      `${w}W PD 笔记本`,
      [
        `${w}w笔记本`,
        `${w}瓦笔记本`,
        `笔记本${w}w`,
        `笔记本${w}瓦`,
        `笔记本pd${w}w`,
        `pd${w}w笔记本`,
        `pd${w}w`,
        `电脑${w}w`,
        `${w}w电脑`,
      ],
      w,
      pd,
      "通用需求，按你指定的固定 PD 档筛选",
    ),
  ),
  {
    ...fixed("pd30-15v", "30W PD 平板（15V）", ["15v2a平板", "15v/2a平板", "15v30wpd平板", "30wpd平板15v"], 30, pd,
      "通用需求，仅适用于已确认需要 15 V / 2 A 固定 PD 档的设备"),
    volts: 15,
  },
  fixed(
    "pd20",
    "20W PD 手机",
    ["20w手机", "手机20w", "20瓦手机", "pd20w", "手机pd20w"],
    20,
    pd,
    "按你指定的 PD 快充档筛选",
  ),
  {
    id: "s24",
    name: "三星 Galaxy S24",
    aliases: ["s24", "三星s24", "galaxy s24"],
    watts: 25,
    protocol: "PPS",
    source: galaxy,
    minVolts: 3.3,
    volts: 11,
    amps: 2.25,
    cable: "USB-C 线",
    note: "按三星 25 W 适配器 PPS 3.3–11 V / 2.25 A 筛选",
  },
  ...["+", "Ultra"].map((s) => ({
    id: s === "+" ? "s24plus" : "s24ultra",
    name: "三星 Galaxy S24" + s,
    aliases: ["s24" + s, "三星s24" + s, "galaxy s24" + s, ...(s === "+" ? ["s24plus"] : [])],
    watts: 45,
    protocol: "PPS" as const,
    source: galaxy,
    minVolts: 3.3,
    volts: 11,
    amps: 4.05,
    cable: "5 A 电子标记线",
    note: "按 45 W 级大电流 PPS 方案筛选，需 5 A 线",
  })),
  {
    id: "mate70",
    name: "华为 Mate 70",
    aliases: ["mate70"],
    watts: 66,
    protocol: "华为超级快充",
    volts: 11,
    amps: 6,
    cable: "华为 6 A 快充线",
    source: "https://consumer.huawei.com/cn/phones/mate70/specs/",
    note: "按 66 W 超级快充套装筛选",
  },
  {
    id: "mi15",
    name: "小米 15",
    aliases: ["xiaomi15", "mi15"],
    watts: 90,
    protocol: "小米澎湃秒充",
    cable: "小米原装快充线",
    source: "https://www.mi.com/global/product/xiaomi-15/specs/",
    note: "国际版 90 W HyperCharge 目标，需核对地区与握手",
  },
  {
    id: "x200",
    name: "vivo X200",
    aliases: ["x200"],
    watts: 90,
    protocol: "vivo闪充",
    cable: "vivo 原装闪充线",
    source: "https://www.vivo.com.cn/vivo/param/x200",
    note: "按 90 W 闪充筛选",
  },
  {
    id: "findx8",
    name: "OPPO Find X8",
    aliases: ["findx8"],
    watts: 80,
    protocol: "SUPERVOOC",
    cable: "OPPO 原装闪充线",
    source: "https://www.oppo.com/cn/smartphones/series-find-x/find-x8/specs/",
    note: "按 80 W 超级闪充筛选",
  },
  {
    id: "oneplus13",
    name: "一加 13",
    aliases: ["oneplus13"],
    watts: 100,
    protocol: "SUPERVOOC",
    cable: "一加原装闪充线",
    source: "https://www.oneplus.com/cn/13/specs/",
    note: "按国行 100 W 超级闪充筛选",
  },
];
export const deviceById = new Map(devices.map((d) => [d.id, d]));
export const ppsSource = "https://www.samsung.com/uk/mobile-accessories/25w-power-adapter-black-ep-t2510nbeggb/";

// Only documented USB-C paths are listed. A wattage limit alone never supplies a PDO.
// Sources are the exact version's sourceUrl and associated reviews. Never inherit from a base model.
export type Port = {
  name: string;
  limit: number;
  pd?: Record<number, number>;
  pps?: [number, number, number]; // min V, max V, max A
  privateMode?: [string, number, number];
};
export type Output = {
  source?: string;
  note?: string;
  readings?: {port:string;volts:number;amps:number;source:string;note:string}[];
  single: Port[];
  sharedLimit?: number;
  simultaneous?: Port[][];
  low?: Port[] | false;
  lowPairs?: Port[][];
  minInput?: number;
  lowMax?: number;
};
function fixed(
  name: string,
  pd: Record<number, number>,
  pps?: Port["pps"],
  privateMode?: Port["privateMode"],
): Port {
  return {
    name,
    pd,
    pps,
    privateMode,
    limit: Math.max(
      ...Object.entries(pd).map(([v, a]) => Number(v) * a),
      privateMode ? privateMode[1] * privateMode[2] : 0,
    ),
  };
}
const c = (a: number, pps?: Port["pps"], privateMode?: Port["privateMode"]) =>
  fixed("C1", { 9: 3, 20: a }, pps, privateMode);
const epr = (pps?: Port["pps"]) => fixed("C1", { 9: 3, 20: 5, 28: 5 }, pps);
const two = (port: Port) => [port, { ...port, name: "C2" }];
const pair = (first: number, second: number, start = "C1", end = "C2"): Port[] => [
  { name: start, limit: first },
  { name: end, limit: second },
];
const card: Output = {
  single: [c(3.25), fixed("C2", { 9: 2.22 })],
  simultaneous: [pair(45, 20)],
  low: [
    { name: "C1", limit: 45 },
    { name: "C2", limit: 22.5 },
  ],
  lowPairs: [pair(25, 20)],
};
const phone = fixed("C1", { 9: 3 });
const high = [c(5)];
const pps5: [number, number, number] = [3.3, 21, 5];
const singlePortKit: Output = {
  single: [c(5, [5, 20, 5])],
  low: [c(3.25, [5, 20, 3.25])],
  lowMax: 120,
};
const dualCable = (port: Port) => [port, { ...port, name: "自带线" }];
export const outputs: Record<string, Output> = {
  "6-card": card,
  "6-card-air": card,
  "6-mini": { single: two(c(3.25)), simultaneous: [pair(45, 20)] },
  "6-screen": { single: two(c(3.25)), simultaneous: [pair(67, 22)], lowPairs: [pair(45, 22)] },
  "cp6-retract": { single: dualCable(c(3.25)), simultaneous: [pair(45, 20, "自带线", "C1")] },
  "cp6-mini": { single: two(c(3.25)), low: [c(3), c2(3)], simultaneous: [pair(33, 10)] },
  "charger-65": { single: [c(3.25)], simultaneous: [pair(45, 20)], low: [], lowPairs: [], minInput: 110 },
  "10-charger-mini": { single: two(c(5)), simultaneous: [pair(67, 55)], lowPairs: [] },
  "10-charger-se": { single: two(c(5)), simultaneous: [pair(67, 33)] },
  "10-charger-ultra": { single: high, low: [] },
  "15-charger": { single: [epr()], simultaneous: [pair(100, 33), pair(65, 45)], minInput: 110 },
  "30-desktop": { single: two(epr()), low: [] },
  "15-station": {
    single: [
      { ...epr(), name: "C2" },
      { ...c(5), name: "自带线" },
    ],
  },
  "10-base": { single: high, low: false },
  "10-fusion": { single: [], simultaneous: [pair(45, 22)], minInput: 110 },
  cp16: { single: [fixed("C1", { 20: 3.25 })], simultaneous: [pair(45, 18)], minInput: 110, low: [] },
  "charger-30-ac": {
    source: "https://www.cuktech.com.cn/products/ac30s.html",
    note: "AC30S 官网规格图，100–240 V 输入，单口标注 15 V / 2 A，最高 30 W。",
    single: [fixed("C1", { 9: 3, 15: 2, 20: 1.5 })],
  },
  "charger-30-a18": { single: [fixed("C1", { 9: 3 }, [5, 11, 3])] },
  cp3: {
    source: "https://www.cuktech.com.cn/products/ac301.html",
    note: "AC301 官网产品参数图，100–240 V 输入，单口标注 15 V / 2.66 A，最高 40 W。",
    single: [fixed("C1", { 9: 3, 15: 2.66, 20: 2 })],
  },
  "6-power": { single: [phone], sharedLimit: 15 },
  "10-magnetic": { single: [phone], sharedLimit: 15 },
  "10-power": { single: high },
  "10-mini": { single: two(c(2)), sharedLimit: 20 },
  "15-air": { single: [c(3.25)] },
  "10-plus": { single: [c(3.5)] },
  "15-power": { single: high },
  "15-se": { single: [c(3.25)] },
  "15-ultra": { single: [epr()] },
  "20-power": { single: [epr()] },
  "25-se": { single: dualCable(c(5)), sharedLimit: 20 },
  "30-power": { single: [c(5), { ...epr(), name: "C2" }] },
  "cp12-cable": { single: dualCable(fixed("C1", { 9: 2.22 })), sharedLimit: 15 },
  "cp12-stand": { single: [fixed("C1", { 9: 2.22 })], sharedLimit: 15 },
  "cp13-pocket": { single: [phone], sharedLimit: 15 },
  "cp13-pin": { single: [phone], sharedLimit: 20 },
  "cp13-cable": { single: dualCable(phone), sharedLimit: 20 },
  "cp24-cable": { single: dualCable(phone), sharedLimit: 20 },
  "cp24-dual": { single: dualCable(phone), sharedLimit: 20 },
  "cp25-cable": { single: dualCable(c(2.25)), sharedLimit: 15 },
  "cp25-dual": { single: dualCable(c(2.25)), sharedLimit: 20 },
  "cp26-cable": { single: [], sharedLimit: 20 },
  "mdy-17-ep": {
    single: two(c(3.25, [3.6, 11, 5], ["小米澎湃秒充", 20, 4.5])),
    low: two(c(3.25, undefined, ["小米澎湃秒充", 11, 6.1])),
    simultaneous: [pair(67, 18)],
    lowPairs: [pair(45, 18)],
  },
  a07zmeu: { single: two(c(3.25)), simultaneous: [pair(45, 18)], low: false },
  p03mi: { single: [epr([5, 20, 5]), c2(2.25)] },
  a2697: {
    single: [...two(epr([4.5, 20, 5])), { ...c(2), name: "C3" }],
    simultaneous: [pair(70, 70), pair(100, 40, "C1", "C3"), [...pair(65, 45), { name: "C3", limit: 30 }]],
  },
  a1289: { single: two(epr([4.5, 21, 5])) },
  cd289: { single: [epr(pps5), { ...c(5, pps5), name: "C2" }], simultaneous: [pair(65, 65)] },
  pb720: { sharedLimit: 30, single: [c(5, pps5), fixed("C2", { 9: 3, 12: 2.5 })] },
  ccgan45cc: { single: [c(2.25, [3.3, 11, 5])] },
  ppcxz1030: { sharedLimit: 15, single: [fixed("C1", { 9: 3, 15: 2 }, [3.3, 11, 3])] },
  a15zm: { single: two(c(3.25, [5, 20, 3.25])), simultaneous: [pair(45, 18), pair(18, 45)], low: false },
  // Both simultaneous PDO tables are visible in the original POWER-Z photo.
  qb826: { single: [c(5, [5, 20, 5]), c2(2.25)], simultaneous: [[c(3.25), c2(2.25)]] },
  sp170: { single: two(epr(pps5)), simultaneous: [pair(100, 65)] },
  p0018: {
    single: two(c(3.25, [3.4, 21, 3.25], ["华为超级快充", 11, 6])),
    low: false,
    simultaneous: [pair(88, 18), pair(66, 40)],
  },
  osa00cb9bc: {
    single: [c(5, [5, 20, 5], ["SUPERVOOC", 11, 9.1])],
    low: [c(2.25, [5, 11, 5], ["SUPERVOOC", 11, 7.3])],
  },
  pbsv06: { sharedLimit: 25, single: [c(2.25, [3.3, 21, 2.25], ["SUPERVOOC", 11, 7.3])] },
  "v12060l1h0-cn": { single: [c(5, [5, 20, 5], ["vivo闪充", 20, 6])] },
  pb2451: { sharedLimit: 15, single: [fixed("自带线", { 9: 2.5 }, [5, 10, 2.25])] },
  "vivo-125455": singlePortKit,
  "iqoo-124335": singlePortKit,
  pb1165mi: {
    single: [fixed("自带线", { 9: 3, 20: 3.25 }, [5, 20, 3]), fixed("OUT2", { 9: 3, 20: 2.25 }, [5, 11, 3])],
    simultaneous: [pair(120, 45, "自带线", "OUT2")],
  },
};
function c2(a: number) {
  return { ...c(a), name: "C2" };
}

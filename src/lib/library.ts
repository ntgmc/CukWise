import type { Device } from "../data/devices";
import type { Output, Port } from "../data/outputs";
import type { Product } from "./domain";
import { compact } from "./request";
import { fields } from "./turn";
import { choice, InputError, object, safeUrl, text, validateProduct } from "./validation";

export type Library = { products: Product[]; devices: Device[]; outputs: Record<string, Output> };
export type RecordEdit =
  { kind: "device"; device: Device } | { kind: "product"; product: Product; output: Output | null };
const protocols = ["PD", "PPS", "小米澎湃秒充", "华为超级快充", "SUPERVOOC", "vivo闪充"] as const;
function number(value: unknown, max: number, label: string) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > max)
    throw new InputError(`请核对${label}，应大于 0 且不超过 ${max}。`);
  return value;
}
function list(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max) throw new InputError(`请填写数组，最多 ${max} 项。`);
  return value as unknown[];
}
export function validateDevice(value: unknown): Device {
  const d = fields(value, [
    "id",
    "name",
    "aliases",
    "watts",
    "protocol",
    "source",
    "cable",
    "volts",
    "amps",
    "minVolts",
    "note",
  ]);
  const id = text(d.id, "设备标识", 64),
    protocol = choice(d.protocol, protocols, "设备协议");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new InputError("设备标识请用小写字母、数字和短横线。");
  const device: Device = {
    id,
    name: text(d.name, "设备名称", 80),
    aliases: list(d.aliases, 32).map((a) => text(a, "别名", 80)),
    protocol,
    watts: number(d.watts, 240, "设备功率"),
    cable: text(d.cable, "适用线材", 120),
    note: text(d.note, "核对依据", 400),
    source: safeUrl(d.source),
  };
  if (d.volts !== undefined || protocol === "PD" || protocol === "PPS")
    device.volts = number(d.volts, 48, "目标电压");
  if (d.amps !== undefined || protocol === "PPS") device.amps = number(d.amps, 12, "目标电流");
  if (protocol === "PPS") {
    device.minVolts = number(d.minVolts, device.volts!, "PPS 最低电压");
    if (device.amps! > 5 || device.volts! > 21 || device.amps! * device.volts! + 0.5 < device.watts)
      throw new InputError("PPS 电压、电流无法覆盖目标功率。");
  }
  if (
    protocol !== "PPS" &&
    protocol !== "PD" &&
    ((device.volts === undefined) !== (device.amps === undefined) ||
      (device.volts && device.amps && device.volts * device.amps + 0.05 < device.watts))
  )
    throw new InputError("私有协议请同时核对电压和电流，未知时两项均留空。");
  if (protocol === "PD" && (device.watts > device.volts! * 5 || device.amps || d.minVolts !== undefined))
    throw new InputError("固定 PD 只需目标电压和功率，电流不得超过 5 A。");
  return device;
}
function port(value: unknown): Port {
  const p = fields(value, ["name", "limit", "pd", "pps", "privateMode"]);
  const result: Port = { name: text(p.name, "端口", 32), limit: number(p.limit, 300, "端口上限") };
  if (!/^(?:C[1-9]\d?|OUT[1-9]\d?|自带线)$/.test(result.name))
    throw new InputError("端口请按 C1、C2、OUT2 或自带线填写，同一物理口只用一个编号。");
  if (p.pd !== undefined) {
    result.pd = Object.fromEntries(
      Object.entries(object(p.pd)).map(([v, a]) => {
        if (!/^(5|9|12|15|20|28|36|48)$/.test(v) || Number(v) * number(a, 5, "PD 电流") > result.limit + 0.05)
          throw new InputError("固定 PD 电压无效或超出端口上限。");
        return [v, a as number];
      }),
    );
  }
  if (p.pps !== undefined) {
    const [low, high, a] = list(p.pps, 3);
    const max = number(high, 21, "PPS 最高电压");
    result.pps = [number(low, max, "PPS 最低电压"), max, number(a, 5, "PPS 电流")];
  }
  if (p.privateMode !== undefined) {
    const [name, v, a] = list(p.privateMode, 3);
    result.privateMode = [
      choice(name, protocols.slice(2), "私有协议"),
      number(v, 48, "私有电压"),
      number(a, 12, "私有电流"),
    ];
    if (result.privateMode[1] * result.privateMode[2] > result.limit + 0.05)
      throw new InputError("私有档位超过端口上限。");
  }
  return result;
}
function group(value: unknown, multi = false) {
  const ports = list(value, multi ? 4 : 12).map(port);
  if ((multi && ports.length < 2) || new Set(ports.map((p) => compact(p.name))).size !== ports.length)
    throw new InputError("请分别填写不同的物理端口，同充至少两个端口。");
  return ports;
}
export function validateOutput(value: unknown): Output {
  const o = fields(value, [
    "single",
    "sharedLimit",
    "simultaneous",
    "low",
    "lowPairs",
    "minInput",
    "lowMax",
    "source",
    "note",
    "readings",
  ]);
  const out: Output = { single: group(o.single) };
  if (o.readings !== undefined)
    out.readings = list(o.readings, 100).map((value) => {
      const r = fields(value, ["port", "volts", "amps", "source", "note"]);
      return {
        port: text(r.port, "端口", 32),
        volts: number(r.volts, 48, "电压"),
        amps: number(r.amps, 5, "电流"),
        source: safeUrl(r.source),
        note: text(r.note, "记录位置", 200),
      };
    });
  if (o.source !== undefined) out.source = safeUrl(o.source);
  if (o.note !== undefined) out.note = text(o.note, "端口证据", 500);
  if (o.sharedLimit !== undefined) out.sharedLimit = number(o.sharedLimit, 1000, "共享上限");
  if (o.minInput !== undefined) out.minInput = number(o.minInput, 240, "最低输入电压");
  if (o.lowMax !== undefined) out.lowMax = number(o.lowMax, 130, "低压上限");
  if (
    (out.minInput ?? 100) < 100 ||
    (out.lowMax ?? 130) < 100 ||
    (o.low === false && o.lowPairs !== undefined)
  )
    throw new InputError("请核对低压范围与同充条件。");
  if (o.low !== undefined) out.low = o.low === false ? false : group(o.low);
  for (const k of ["simultaneous", "lowPairs"] as const)
    if (o[k] !== undefined) out[k] = list(o[k], 24).map((v) => group(v, true));
  return out;
}
export function checkNames(devices: Device[]) {
  const names = new Map<string, string>();
  for (const d of devices)
    for (const name of [d.name, ...d.aliases]) {
      const key = compact(name);
      if (!key || key.length < 2 || (names.has(key) && names.get(key) !== d.id))
        throw new InputError("设备名称或别名冲突，请核对型号和地区。");
      names.set(key, d.id);
    }
}
export function validateLibrary(value: unknown): Library {
  const v = fields(value, ["devices", "products", "outputs"]);
  const devices = list(v.devices, 10000).map(validateDevice),
    products = list(v.products, 10000).map(validateProduct);
  checkNames(devices);
  const ids = new Set(products.map((p) => p.id));
  if (
    ids.size !== products.length ||
    new Set(devices.map((d) => d.id)).size !== devices.length ||
    products.some((p) => p.status !== "published")
  )
    throw new InputError("目录无效。");
  const outputs = Object.fromEntries(
    Object.entries(object(v.outputs)).map(([id, o]) => {
      if (!ids.has(id)) throw new InputError("端口缺少对应版本。");
      return [id, validateOutput(o)];
    }),
  );
  return { devices, products, outputs };
}

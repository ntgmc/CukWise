import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { getProducts } from "../src/data/catalog";
import { devices } from "../src/data/devices";
import { outputs } from "../src/data/outputs";
import {
  checkNames,
  validateDevice,
  validateOutput,
  type RecordEdit,
  type Library,
} from "../src/lib/library";
import { InputError, validateProduct, object } from "../src/lib/validation";
import { fields } from "../src/lib/turn";
import { compact } from "../src/lib/request";

export class Conflict extends Error {}
function replace<T extends { id: string }>(rows: T[], next: T) {
  return rows.some((r) => r.id === next.id)
    ? rows.map((r) => (r.id === next.id ? next : r))
    : [...rows, next];
}
export function revision(db: DatabaseSync) {
  return Number(db.prepare("SELECT COALESCE(MAX(revision),0) AS rev FROM library").get()!.rev);
}
export function readLibrary(db: DatabaseSync): Library {
  const data = { products: getProducts(), devices, outputs: { ...outputs } };
  const rows = db
    .prepare(
      `SELECT record FROM library WHERE revision IN
    (SELECT MAX(revision) FROM library GROUP BY kind,id) ORDER BY revision`,
    )
    .all();
  for (const row of rows) {
    const record: RecordEdit = JSON.parse(String(row.record));
    if (record.kind === "device") data.devices = replace(data.devices, validateDevice(record.device));
    else {
      const p = validateProduct(record.product);
      data.products = replace(data.products, p);
      if (record.output) data.outputs[p.id] = validateOutput(record.output);
      else delete data.outputs[p.id];
    }
  }
  checkNames(data.devices);
  return data;
}
export function checkedEdit(data: Library, value: unknown, existingId: string | null): RecordEdit {
  const v = object(value);
  if (v.kind === "device") {
    fields(v, ["kind", "device"]);
    const d = validateDevice(v.device);
    if ((data.devices.find((old) => old.id === d.id)?.id ?? null) !== existingId)
      throw new InputError("请核对设备标识，新增时不能覆盖已有设备。");
    checkNames(replace(data.devices, d));
    return { kind: "device", device: d };
  }
  fields(v, ["kind", "product", "output"]);
  if (v.kind !== "product") throw new InputError("请选择资料类型。");
  const p = validateProduct(v.product);
  const old = data.products.find((item) => item.id === p.id);
  if (
    (old?.id ?? null) !== existingId ||
    p.status !== "published" ||
    !p.model ||
    ["live", "index", "constructor", "prices", "model", "library", "review", "monitor"].includes(p.id)
  )
    throw new InputError("请核对产品标识和具体型号，不可覆盖已有版本。");
  if (
    old &&
    (old.category !== p.category ||
      old.brand !== p.brand ||
      old.model !== p.model ||
      old.baseProductId !== p.baseProductId)
  )
    throw new InputError("已有版本的品牌、型号、类别和标准款关联不可更换，请另建版本。");
  if (
    !old &&
    data.products.some(
      (row) =>
        compact(row.brand) === compact(p.brand) &&
        compact(row.model) === compact(p.model) &&
        (!p.baseProductId || compact(row.name) === compact(p.name)),
    )
  )
    throw new InputError("已有相同型号，请核实具体版本或关联标准款。");
  if (
    p.baseProductId &&
    !data.products.some(
      (base) =>
        base.id === p.baseProductId &&
        !base.baseProductId &&
        base.category === p.category &&
        base.brand === p.brand,
    )
  )
    throw new InputError("请关联同品牌、同类别的标准款。");
  if (
    p.image !== (old?.image ?? "") ||
    JSON.stringify(p.specImages) !== JSON.stringify(old?.specImages ?? [])
  )
    throw new InputError("图片需随静态站核实发布，新品请留空。");
  if (
    p.updatedAt > new Date().toISOString().slice(0, 10) ||
    (p.pdOutputW && p.maxOutputW && p.pdOutputW > p.maxOutputW)
  )
    throw new InputError("请核对日期和功率上限。");
  const output = v.output === null ? null : validateOutput(v.output);
  const prior = data.outputs[p.id];
  if (
    prior &&
    output &&
    isDeepStrictEqual(validateOutput(JSON.parse(JSON.stringify(prior))), output) &&
    isDeepStrictEqual(old?.protocols, p.protocols) &&
    old?.pdOutputW === p.pdOutputW &&
    old.maxOutputW === p.maxOutputW &&
    old.sourceUrl === p.sourceUrl
  )
    return { kind: "product", product: p, output };
  if (output && (!output.source || !output.note)) throw new InputError("请填写本版本的端口来源和适用条件。");
  if (output) {
    const ports = [
      ...output.single,
      ...(output.low || []),
      ...(output.simultaneous ?? []).flat(),
      ...(output.lowPairs ?? []).flat(),
    ];
    for (const port of ports) {
      if (
        (p.maxOutputW && port.limit > p.maxOutputW + 0.5) ||
        (port.pd && !p.protocols.some((s) => s.startsWith("PD"))) ||
        (port.pps && !p.protocols.some((s) => s.startsWith("PPS"))) ||
        (port.privateMode && !p.protocols.some((s) => s.startsWith(port.privateMode![0])))
      )
        throw new InputError("端口与版本的协议或整机功率不符。");
      if (p.pdOutputW && Object.entries(port.pd ?? {}).some(([v, a]) => +v * a > p.pdOutputW! + 0.05))
        throw new InputError("固定档超出该版本单口 PD 上限。");
    }
  }
  return { kind: "product", product: p, output };
}
// Called inside the same write transaction as the review decision.
export function saveRecord(db: DatabaseSync, input: unknown) {
  const v = fields(input, ["revision", "existingId", "record", "confirmed"]);
  if (v.revision !== revision(db)) throw new Conflict();
  if (v.confirmed !== true || !(v.existingId === null || typeof v.existingId === "string"))
    throw new InputError("请确认已核对型号、版本及原文依据。");
  const record = checkedEdit(readLibrary(db), v.record, v.existingId);
  const id = record.kind === "device" ? record.device.id : record.product.id;
  db.prepare("INSERT INTO library(kind,id,record) VALUES (?,?,?)").run(
    record.kind,
    id,
    JSON.stringify(record),
  );
  if (record.kind === "product") db.prepare("INSERT OR IGNORE INTO prices(id) VALUES (?)").run(id);
}

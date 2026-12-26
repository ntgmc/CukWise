import type { DatabaseSync } from "node:sqlite";
import { choice, InputError, safeUrl, text } from "../src/lib/validation";
import { fields } from "../src/lib/turn";
import { Conflict, readLibrary, revision, saveRecord } from "./library";

export function reviewQueue(db: DatabaseSync) {
  return db.prepare(`SELECT * FROM candidates ORDER BY status='待审' DESC,id DESC LIMIT 200`).all() as {
    id: number;
    status: string;
    productId: string;
    model: string;
    port: string;
    volts: number;
    amps: number;
    source: string;
    note: string;
  }[];
}
export function review(db: DatabaseSync, input: unknown) {
  const v = fields(input, [
    "action",
    "id",
    "revision",
    "confirmed",
    "productId",
    "model",
    "port",
    "volts",
    "amps",
    "source",
    "note",
  ]);
  const action = choice(v.action, ["送审", "驳回", "通过"] as const, "审核操作");
  if (v.revision !== revision(db)) throw new Conflict();
  if (action !== "送审") {
    if (typeof v.id !== "number" || !Number.isSafeInteger(v.id)) throw new InputError("缺少候选标识。");
    const original = db.prepare("SELECT * FROM candidates WHERE id=? AND status='待审'").get(v.id);
    if (!original) throw new Conflict();
    if (action === "驳回") {
      db.prepare("UPDATE candidates SET status='驳回' WHERE id=?").run(v.id);
      return;
    }
    if (v.confirmed !== true || original.productId !== v.productId || original.model !== v.model)
      throw new InputError("请核对原始候选的版本，型号错误请驳回后重新提交。");
  }
  const library = readLibrary(db),
    product = library.products.find((p) => p.id === v.productId);
  if (!product || product.model !== v.model) throw new InputError("请确认具体产品版本和型号。");
  const output = library.outputs[product.id],
    port = output?.single.find((p) => p.name === v.port);
  const source = safeUrl(v.source),
    note = text(v.note, "证据位置与适用条件", 200);
  const { volts, amps } = v;
  if (
    !port ||
    !port.pd ||
    typeof volts !== "number" ||
    ![5, 9, 12, 15, 20, 28, 36, 48].includes(volts) ||
    typeof amps !== "number" ||
    amps <= 0 ||
    amps > 5 ||
    volts * amps > port.limit + 0.05 ||
    volts * amps > (product.pdOutputW ?? 0) + 0.05
  )
    throw new InputError("请选择已核对的单口固定 PD，电压、电流须符合该版本上限。");
  if (port.pd[volts] !== undefined)
    throw new InputError(
      port.pd[volts] === amps ? "此版本已有相同档位。" : "与当前档位冲突，请核实后在资料管理纠正。",
    );
  if (
    db
      .prepare(
        "SELECT 1 FROM candidates WHERE status='待审' AND productId=? AND port=? AND volts=? AND amps=? AND id!=?",
      )
      .get(product.id, port.name, volts, amps, action === "通过" ? (v.id as number) : -1)
  )
    throw new InputError("该档位已在待审队列。");
  if (action === "送审") {
    if (db.prepare("SELECT 1 FROM candidates WHERE status='待审' LIMIT 1 OFFSET 199").get())
      throw new InputError("请先处理待审队列。");
    db.prepare(
      "INSERT INTO candidates (productId,model,port,volts,amps,source,note,status) VALUES(?,?,?,?,?,?,?,'待审')",
    ).run(product.id, product.model, port.name, volts, amps, source, note);
    return;
  }
  const reading = { port: port.name, volts, amps, source, note };
  // Do not upgrade the low-input table on the basis of a regular-input reading.
  const single = structuredClone(output.single);
  single.find((p) => p.name === port.name)!.pd![volts] = amps;
  const next = {
    ...output,
    single,
    source: output.source ?? product.sourceUrl,
    note: output.note ?? "原档位见产品资料，新增档位另列证据。",
    readings: [...(output.readings ?? []), reading],
  };
  if (product.category === "charger" && next.low === undefined) next.low = output.single;
  saveRecord(db, {
    existingId: product.id,
    confirmed: true,
    revision: v.revision,
    record: {
      kind: "product",
      product: { ...product, updatedAt: new Date().toISOString().slice(0, 10) },
      output: next,
    },
  });
  db.prepare(`UPDATE candidates SET status='通过',port=?,volts=?,amps=?,source=?,note=? WHERE id=?`).run(
    port.name,
    volts,
    amps,
    source,
    note,
    v.id as number,
  );
}

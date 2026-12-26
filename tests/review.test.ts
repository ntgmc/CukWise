import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { getProduct, getProducts } from "../src/data/catalog";
import { extractReadings } from "../src/lib/extract";
import { recommend } from "../src/lib/recommend";
import { parseRequest } from "../src/lib/request";
import { initialize, openStore, Conflict } from "../server/store";

test("verified 15 V points are specific to each version, distinct from lone output ratings", () => {
  const need = parseRequest("15V/2A 平板").need;
  for (const [id, amps] of [
    ["charger-30-ac", 2],
    ["cp3", 2.66],
  ] as const) {
    const product = getProduct(id)!;
    const line = `${product.model} USB-C1 固定 PD 15 V / ${amps} A`;
    assert.deepEqual(extractReadings(line + "。" + line, product), [{ port: "C1", volts: 15, amps }]);
    for (const invalid of [
      line.replace(product.model, product.model + "X"),
      "低压 " + line,
      "同充 " + line,
      line.replace("固定 PD", "PPS"),
    ])
      assert.throws(() => extractReadings(invalid, product));
    const candidate = recommend(getProducts(), [], need, id).checked!;
    assert.equal(candidate.status, "满足");
    assert(candidate.checks.some((c) => c.reason.includes(`15 V / ${amps} A`)));
  }
  assert.notEqual(recommend(getProducts(), [], need, "6-mini").checked?.status, "满足");
});

test("a draft cannot influence rankings, approval is versioned and rejecting permits resubmission", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "wp-review-"));
  await initialize(dir, randomUUID(), {});
  const store = openStore(dir);
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const draft = {
    action: "送审",
    revision: 0,
    productId: "charger-30-ac",
    model: "AC30S",
    port: "C1",
    volts: 5,
    amps: 2,
    source: getProduct("charger-30-ac")!.sourceUrl,
    note: "官网参数图，常规单口",
  };
  const before = store.library();
  assert.throws(() => store.review({ ...draft, model: "AC301" }));
  assert.throws(() => store.review({ ...draft, transcript: "不允许上传原文" }));
  store.review(draft);
  assert.throws(() => store.review(draft));
  assert.deepEqual(store.library(), before);
  const first = store.state().queue[0];
  store.review({ action: "驳回", id: first.id, revision: 0 });
  assert.deepEqual(store.library(), before);
  assert.throws(() => store.review({ ...draft, action: "通过", confirmed: true, id: first.id }), Conflict);
  store.review(draft);
  const approve = { ...draft, action: "通过", id: store.state().queue[0].id, amps: 3 };
  assert.throws(() => store.review(approve));
  store.review({ ...approve, confirmed: true });
  assert.equal(store.library().outputs[draft.productId].single[0].pd?.[5], 3);
  assert.throws(() => store.review({ ...approve, confirmed: true }), Conflict);
  assert.throws(() => store.review({ ...draft, revision: 1, amps: 3 }));
  assert.equal(store.state().queue.filter((r) => r.status === "通过").length, 1);
});

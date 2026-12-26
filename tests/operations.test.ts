import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, readFileSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { initialize, openStore, Conflict } from "../server/store";
import { snapshot, restore, monitor } from "../server/operations";
import { backend } from "../server/http";
import { simulatedAssistant } from "./mock-provider";
import { testProvider } from "../server/provider";
import { rulesFor, parseRequest } from "../src/lib/request";
import { recommend } from "../src/lib/recommend";
import { validateLibrary } from "../src/lib/library";

const site = "http://localhost:4321";
test("upgrade a legacy database, enforce evidence and revisions, measure real usage and restore in isolation", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "wattpick-test-")),
    dir = join(root, "live"),
    dest = join(root, "restored"),
    copies = join(root, "snapshots");
  const provider = await simulatedAssistant(site),
    password = randomUUID(),
    secret = randomUUID();
  t.after(() => {
    provider.close();
    rmSync(root, { recursive: true, force: true });
  });
  mkdirSync(copies, { mode: 0o700 });
  await initialize(dir, password, { MODEL_KEY: secret, MODEL_URL: provider.url, MODEL_NAME: "mock" });
  const legacy = new DatabaseSync(join(dir, "cukwise.sqlite"));
  legacy.exec("UPDATE prices SET record=NULL,revision=6 WHERE id='6-mini';UPDATE model SET revision=7");
  legacy.close();
  const store = openStore(dir);
  t.after(() => store.close());
  assert.equal(store.config().key, secret);
  assert.equal(store.config().revision, 7);
  assert.equal(store.state().products.find((p) => p.id === "6-mini")?.revision, 6);
  const data = store.library(),
    base = data.products.find((p) => p.id === "6-mini")!;
  const product = {
    ...base,
    id: "test-demo",
    model: "WP-TEST",
    name: "测试样品",
    brand: "演示",
    image: "",
    specImages: [],
  };
  const output = {
    single: [{ name: "C1", limit: 27, pd: { 9: 3 } }],
    source: "https://example.org/test",
    note: "模拟资料",
  };
  const edit = {
    revision: 0,
    existingId: null,
    confirmed: true,
    record: { kind: "product", product, output },
  };
  for (const bad of [
    { ...edit, confirmed: false },
    { ...edit, record: { ...edit.record, output: { ...output, source: "" } } },
    {
      ...edit,
      record: { ...edit.record, output: { ...output, simultaneous: [[output.single[0], output.single[0]]] } },
    },
  ])
    assert.throws(() => store.saveRecord(bad));
  store.saveRecord(edit);
  assert.throws(() => store.saveRecord(edit), Conflict);
  const device = { ...data.devices[0], id: "test-device", name: "模拟机 22", aliases: ["试验机22"] };
  const deviceEdit = { ...edit, revision: 1, record: { kind: "device", device } };
  assert.throws(() =>
    store.saveRecord({
      ...deviceEdit,
      record: { kind: "device", device: { ...device, aliases: ["iphone 16"] } },
    }),
  );
  store.saveRecord(deviceEdit);
  store.savePrice({
    id: product.id,
    revision: 0,
    price: {
      ...store.prices()[0],
      productId: product.id,
      sourceUrl: "https://example.org/quote",
      amountCents: 1250,
    },
  });
  const library = validateLibrary(JSON.parse(JSON.stringify(store.library())));
  const rules = rulesFor(
    library.devices,
    library.outputs,
    library.products.map((p) => p.brand),
  );
  const need = parseRequest("试验机22，演示充电器 预算13元", undefined, rules).need;
  assert.equal(
    recommend(library.products, store.prices(), need, undefined, rules).results[0].product.id,
    product.id,
  );
  const model = {
    revision: 7,
    enabled: true,
    action: "keep",
    url: provider.url,
    model: "mock",
    rates: { currency: "USD", input: 1, output: 2 },
  };
  store.saveModel(model);
  assert.equal(provider.calls.length, 0);
  await assert.rejects(testProvider(store, { revision: 8, confirmCharge: false }));
  await testProvider(store, { revision: 8, confirmCharge: true });
  const measured = store.stats.report().totals[0];
  assert.equal(measured.cost, 0.00002);
  assert.equal(measured.ok, 1);
  assert.equal(measured.prompt, 12);
  assert.equal(measured.completion, 4);
  assert(!JSON.stringify(store.state()).includes(secret));
  const assets = { icon: Buffer.alloc(0), css: Buffer.alloc(0), js: Buffer.alloc(0) };
  const admin = new URL("http://127.0.0.1");
  const server = backend(store, [site], admin, assets);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error();
  const port = String(addr.port),
    url = `http://127.0.0.1:${port}`;
  const post = (path: string, body: unknown, origin = site) =>
    fetch(url + path, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  admin.port = port;
  for (const path of ["library", "review", "test"]) {
    assert.equal((await post(`/admin/${path}`, {})).status, 403);
    assert.equal(
      (
        await fetch(`${url}/admin/${path}`, {
          method: "POST",
          headers: { origin: url, "Content-Type": "application/json", "X-CW-Admin": "1" },
          body: "{}",
        })
      ).status,
      401,
    );
  }
  const vote = { kind: "缺设备", detail: "Pixel 9", id: randomUUID() };
  assert.equal((await post("/feedback", vote, "http://localhost")).status, 403);
  assert.equal((await post("/feedback", { ...vote, turn: "隐私" })).status, 400);
  assert.equal((await post("/feedback", { ...vote, detail: "电话 12345678910" })).status, 400);
  for (let i = 0; i < 2; i++) assert.equal((await post("/feedback", vote)).status, 200);
  assert.equal(store.stats.report().votes[0].count, 1);
  provider.mode = "noUsage";
  assert.equal((await post("/explain", { need })).status, 200);
  assert.equal(store.stats.report().totals.find((r) => r.stage === "解读")?.unknown, 1);
  const shot = await snapshot(dir, copies);
  restore(shot, dest);
  assert.throws(() => restore(shot, dest));
  const restored = openStore(dest);
  try {
    assert.deepEqual(restored.state(), store.state());
    assert.equal(restored.config().key, secret);
    assert(await restored.verify(password));
    assert(!restored.prices().some((p) => p.productId === "6-mini"));
    assert.equal(statSync(join(dest, "model.key")).mode & 0o077, 0);
    assert(!readFileSync(join(dest, "cukwise.sqlite")).includes(secret));
  } finally {
    restored.close();
  }
  await assert.rejects(monitor(dir, copies, port), /失败率/);
  utimesSync(join(shot, "verified"), 1, 1);
  await assert.rejects(monitor(dir, copies, port), /36/);
});

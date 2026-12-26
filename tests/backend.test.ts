import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { backend } from "../server/http";
import { initialize, openStore } from "../server/store";
import { getPrices } from "../src/data/catalog";
import { simulatedAssistant, colloquial } from "./mock-provider";

const site = "https://example.github.io";
const password = randomUUID();
const assets = { icon: Buffer.alloc(0), js: Buffer.alloc(0), css: Buffer.alloc(0) };
const makeDir = () => mkdtempSync(join(tmpdir(), "cw-api-"));

test("persist, version and clear one quote per edition without reseeding or exposing model secrets", async (t) => {
  const dir = makeDir();
  const provider = await simulatedAssistant(site);
  t.after(() => {
    provider.close();
    rmSync(dir, { recursive: true });
  });
  const secret = randomUUID();
  await assert.rejects(initialize(dir, "weak", {}));
  await initialize(dir, password, { MODEL_KEY: secret, MODEL_NAME: "test", MODEL_URL: provider.url });
  let store = openStore(dir);
  assert.deepEqual(store.prices(), getPrices());
  assert.equal(store.config().key, secret);
  assert(!JSON.stringify(store.state()).includes(secret));
  const original = store.state().model;
  const model = { revision: 0, url: provider.url, enabled: true, model: "changed", action: "keep" };
  assert.throws(() => store.saveModel({ ...model, url: "https://example.com" }));
  assert.throws(() =>
    store.saveModel({ ...model, url: "https://example.com", action: "replace", key: secret }),
  );
  assert.throws(() =>
    store.saveModel({ ...model, url: "http://example.com", action: "replace", key: secret }),
  );
  assert.throws(() => store.saveModel({ ...model, url: "https://example.com/?key=test", action: "clear" }));
  assert.deepEqual(store.state().model, original);
  store.saveModel(model);
  assert.throws(() => store.saveModel(model));
  const id = "15-ultra",
    price = { ...getPrices()[0], productId: id, sourceUrl: "https://example.com/quote" };
  for (const change of [
    { amountCents: 1.1 },
    { recordedAt: "2025-02-29" },
    { sourceUrl: "images/prices/no.webp" },
    { productId: "6-mini" },
    { sourceLabel: "" },
  ])
    assert.throws(() => store.savePrice({ id, revision: 0, price: { ...price, ...change } }));
  store.savePrice({ id, revision: 0, price });
  assert.throws(() => store.savePrice({ id, revision: 0, price: null }));
  store.savePrice({ id: "6-mini", revision: 0, price: null });
  store.close();
  await assert.rejects(initialize(dir, randomUUID(), {}));
  const restored = makeDir();
  t.after(() => rmSync(restored, { recursive: true }));
  cpSync(dir, restored, { recursive: true });
  store = openStore(restored);
  assert(await store.verify(password));
  assert.equal(store.config().model, "changed");
  assert.equal(store.config().key, secret);
  assert.deepEqual(
    store.prices().find((p) => p.productId === id),
    price,
  );
  assert(!store.prices().some((p) => p.productId === "6-mini"));
  store.saveModel({ ...model, enabled: false, revision: 1, action: "clear" });
  store.close();
  const bytes = readFileSync(join(dir, "cukwise.sqlite"));
  assert(!bytes.includes(secret) && !bytes.includes(password));
  store = openStore(restored);
  assert(!store.state().model.hasKey);
  store.close();
});

test("session expiry, CSRF boundary, exact public origins, login and model throttles", async (t) => {
  const dir = makeDir();
  const provider = await simulatedAssistant(site);
  await initialize(dir, password, { MODEL_KEY: randomUUID(), MODEL_NAME: "test", MODEL_URL: provider.url });
  const store = openStore(dir);
  const admin = new URL("https://wattpick-api.example.test");
  const server = backend(store, [site], admin, assets, { ttl: 1 });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  admin.host = new URL(base).host;
  t.after(() => {
    server.closeAllConnections();
    server.close();
    store.close();
    provider.close();
    rmSync(dir, { recursive: true });
  });
  const post = (path: string, data: unknown, origin = admin.origin, cookie = "") =>
    fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CW-Admin": "1", origin, cookie },
      body: JSON.stringify(data),
    });
  const change = { id: "6-mini", price: null, revision: 0 };
  assert.equal((await post("/admin/price", change)).status, 401);
  assert.equal((await post("/admin/login", { password }, site)).status, 403);
  const login = await post("/admin/login", { password });
  const cookie = login.headers.get("set-cookie")!;
  assert.match(cookie, /^__Host-cw=.*HttpOnly; SameSite=Strict; Max-Age=1; Secure$/);
  assert.equal((await post("/admin/price", change, site, cookie)).status, 403);
  assert.equal((await post("/admin/price", change, admin.origin, cookie)).status, 200);
  assert.equal((await post("/admin/price", change, admin.origin, cookie)).status, 409);
  for (let i = 0; i < 5; i++) assert.equal((await post("/admin/login", { password: null })).status, 401);
  assert.equal((await post("/admin/login", { password })).status, 429);
  assert.equal((await fetch(base + "/prices", { headers: { origin: site + ".example.com" } })).status, 403);
  const response = await fetch(base + "/prices", { headers: { origin: site } });
  assert.equal(response.headers.get("access-control-allow-origin"), site);
  const tag = response.headers.get("etag")!;
  assert.equal((await fetch(base + "/prices", { headers: { "If-None-Match": tag } })).status, 304);
  const data = { turn: colloquial, context: {} };
  provider.mode = "error";
  for (let i = 0; i < 30; i++) {
    const r = await post("/explain", data, site);
    assert.deepEqual(await r.json(), { error: "understanding_failed" });
  }
  assert.equal((await post("/explain", data, site)).status, 429);
  await new Promise((resolve) => setTimeout(resolve, 1050));
  assert.equal((await post("/admin/price", change, admin.origin, cookie)).status, 401);
});

test("Proxy mode requires one client address and budgets login and AI separately", async (t) => {
  const dir = makeDir();
  const provider = await simulatedAssistant(site);
  provider.mode = "error";
  await initialize(dir, password, { MODEL_KEY: randomUUID(), MODEL_NAME: "test", MODEL_URL: provider.url });
  const store = openStore(dir);
  const admin = new URL("https://wattpick-api.example.test");
  const server = backend(store, [site], admin, assets, { trustProxy: true });
  t.after(() => {
    server.closeAllConnections();
    server.close();
    store.close();
    provider.close();
    rmSync(dir, { recursive: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  admin.host = new URL(base).host;
  assert.equal((await fetch(base + "/healthz")).status, 200);
  assert.equal((await fetch(base + "/prices", { headers: { "X-Forwarded-For": "192.0.2.1" } })).status, 403);
  const attempt = async (login: boolean, ip: string) => {
    const response = await fetch(base + (login ? "/admin/login" : "/explain"), {
      method: "POST",
      headers: {
        origin: login ? admin.origin : site,
        "Content-Type": "application/json",
        "X-CW-Admin": "1",
        "X-WattPick-Client-IP": ip,
      },
      body: JSON.stringify(login ? { password: null } : { turn: colloquial, context: {} }),
    });
    await response.text();
    return response.status;
  };
  assert.equal(await attempt(true, "192.0.2.1, 192.0.2.2"), 403);
  for (let i = 0; i < 4; i++) assert.equal(await attempt(true, "192.0.2.1"), 401);
  assert.equal(await attempt(true, "192.0.2.1"), 429);
  for (let i = 0; i < 2; i++) assert.equal(await attempt(true, "2001:db8::1"), 401);
  assert.equal(await attempt(true, "192.0.2.2"), 429);
  for (let i = 0; i < 10; i++) assert.equal(await attempt(false, "192.0.2.1"), 502);
  assert.equal(await attempt(false, "192.0.2.1"), 429);
  assert.equal(await attempt(false, "2001:db8::1"), 502);
});

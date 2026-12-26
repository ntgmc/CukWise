import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRequest } from "../src/lib/request";
import { context, interpret, turnRequest } from "../src/lib/turn";
import { simulatedAssistant, colloquial, unclear, question, answer, remove } from "./mock-provider";
const origin = "http://127.0.0.1:4321";
const input = { turn: colloquial, context: {} };
async function send(path: string, data: unknown, host = origin) {
  return fetch(path, {
    method: "POST",
    headers: { origin: host, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
test("understand only the current turn, search on server and bind original advice to catalog facts", async (t) => {
  const { calls, endpoint, close } = await simulatedAssistant(origin);
  t.after(close);
  assert(parseRequest(colloquial).question);
  const response = await send(endpoint, input);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].auth, "Bearer mock-secret");
  assert.deepEqual(JSON.parse(calls[0].content), input);
  assert.match(calls[0].system, /iphone16/);
  assert.doesNotMatch(calls[0].content, /source|products/);
  assert.doesNotMatch(calls[1].content, /果子|mock-secret/);
  assert.match(calls[1].content, /sourceUrl/);
  assert.match(calls[1].content, /充电头网/);
  assert.deepEqual(context(result.need), {
    devices: ["iphone16"],
    budget: 10000,
    preference: "轻便",
    scene: "通勤",
  });
  assert.match(result.explanation.points[0].reason, /通勤.*随身携带/);
  assert.match(result.citations[0][0], /重量 .*g/);
  assert.match(result.citations[0][1], /¥8/);
  const partial = await (await send(endpoint, { turn: unclear, context: context(result.need) })).json();
  assert.deepEqual(partial, { need: result.need, focus: "device", question });
  assert.equal(calls.length, 3);
  const two = await (
    await send(endpoint, { turn: answer, focus: partial.focus, context: context(partial.need) })
  ).json();
  assert.deepEqual(two.need.devices, ["iphone16", "pd65"]);
  assert.equal(two.need.budget, 10000);
  assert.match(two.explanation.question, /调整预算/);
  assert.match(two.citations[0][0], /设备需要.*20 W.*65 W/);
  assert.match(two.citations[0][1], /仍需确认.*协议与档位/);
  assert.match(calls[4].content, /固定 PD 档未核实/);
  assert.match(calls[4].content, /AD653U/);
  assert.doesNotMatch(calls[4].content, /AD652S/);
  assert.doesNotMatch(calls[3].content, /果子|地铁|还得带/);
  const one = await (await send(endpoint, { turn: remove, context: context(two.need) })).json();
  assert.deepEqual(one.need, result.need);
  const retry = await send(endpoint, { need: one.need });
  assert.equal(retry.status, 200);
  assert.equal(calls.length, 8);
  assert.doesNotMatch(JSON.stringify(one), /mock-secret/);
});
test("no candidates gives an actionable question without inventing a product or budget", async (t) => {
  const app = await simulatedAssistant(origin);
  t.after(app.close);
  const need = parseRequest("iQOO 充电宝 iPhone 16").need;
  const response = await send(app.endpoint, { need });
  const result = await response.json();
  assert.deepEqual(result.explanation.points, []);
  assert.equal(result.explanation.focus, "category");
  assert.match(result.explanation.question, /充电器或充电宝/);
  assert.deepEqual(result.citations, []);
});
test("reject contact details, unknown fields and invalid turns before provider calls", async (t) => {
  const { calls, endpoint, disabled, close } = await simulatedAssistant(origin);
  t.after(close);
  assert.equal((await send(disabled, input)).status, 503);
  assert.equal((await send(endpoint, input, "https://example.com")).status, 403);
  assert.equal((await send(endpoint, { ...input, extra: "x".repeat(5000) })).status, 413);
  for (const extra of [
    { turn: "iPhone 16 138 0000 0000" },
    { turn: "微信号 abc" },
    { turn: "张某 a@example.com" },
    { turn: "收件地址：某地" },
    { private: "do-not-forward" },
    { context: { devices: ["unknown"] } },
    { context: { history: "old" } },
    { focus: "secret" },
    { need: {} },
  ])
    assert.equal((await send(endpoint, { ...input, ...extra })).status, 400);
  assert.equal(calls.length, 0);
  const base = turnRequest({ turn: "换掉本子", context: { devices: ["pd65"] } });
  const delta = { changes: {}, add: ["iphone16"], remove: [], replace: true, focus: null, question: null };
  assert.deepEqual(interpret(delta, base).need.devices, ["iphone16"]);
  assert.throws(() => interpret({ ...delta, remove: ["iphone16"], replace: false }, base));
  assert.throws(() => interpret({ ...delta, changes: { brand: "未知" } }, base));
  for (const turn of ["iPhone 19", "Pixel 9", "iPhone 16 Pro Max", "iPhone 16，预算 50 元", "iPhone 16，只有3A线"])
    assert.throws(() => interpret(delta, turnRequest({ turn, context: {} })), turn);
});
test("invalid understanding falls back to local parsing, invalid advice keeps only the verified need", async (t) => {
  const app = await simulatedAssistant(origin, 400);
  t.after(app.close);
  for (app.mode of ["unknown", "budget", "reply", "error", "timeout"]) {
    const r = await send(app.endpoint, input);
    assert.equal(r.status, 502, app.mode);
    assert.deepEqual(await r.json(), { error: "understanding_failed" });
  }
  const need = parseRequest("iPhone16 65W笔记本 100元").need;
  for (app.mode of [
    "claim",
    "money",
    "mismatch",
    "power",
    "forged",
    "extra",
    "fact",
    "question",
    "pending",
    "error",
    "timeout",
  ]) {
    const r = await send(app.endpoint, { need });
    assert.deepEqual(await r.json(), { need, error: "generation_failed" }, app.mode);
  }
  app.mode = "ok";
  assert((await (await send(app.endpoint, input)).json()).explanation);
});

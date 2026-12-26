import { createServer, type Server } from "node:http";
import { once } from "node:events";
import type { Evidence } from "../src/lib/evidence";
import type { Turn } from "../src/lib/turn";
import { assistant } from "../server/assistant";

export const colloquial = "每天挤地铁，给果子十六标准版找个不压包的头，百元封顶";
export const unclear = "还得带个本子，一起补电";
export const answer = "本子走六十五瓦的标准快充";
export const remove = "本子算了，还是就给果子用";
export const question = "还需要一起充电的设备是什么型号？";
function understand(input: Turn) {
  const noChange = {
    changes: {},
    replace: false,
    add: [] as string[],
    remove: [] as string[],
    focus: null,
    question: null,
  };
  switch (input.turn) {
    case colloquial:
      return {
        ...noChange,
        add: ["iphone16"],
        changes: { scene: "通勤", preference: "轻便", budget: 10000 },
      };
    case unclear:
      return { ...noChange, focus: "device", question };
    case answer:
      return input.focus === "device" ? { ...noChange, add: ["pd65"] } : noChange;
    case remove:
      return { ...noChange, remove: ["pd65"] };
    case "那就两百吧":
      return { ...noChange, changes: { budget: 20000 } };
    default:
      return { ...noChange, add: ["iphone16"] };
  }
}
function compose(data: Evidence) {
  const points = data.candidates.map((c) => {
    const pending = c.role === "待核实";
    const [reason, fact] =
      data.need.devices.length > 1
        ? ["建议先核对同充时的接口分配", "wiring"]
        : c.facts.weight
          ? ["出门前建议先看看随身携带的负担", "weight"]
          : c.facts.price
            ? ["选购时可以先权衡入手前的花费", "price"]
            : ["建议对照手头设备的接法", "wiring"];
    const [caution, tradeoff] = pending
      ? ["入手前请先核实缺项", "missing"]
      : c.tradeoffs.priceGap
        ? ["再比较价格差异", "priceGap"]
        : c.tradeoffs.weight
          ? ["还要确认随身携带时的重量", "weight"]
          : ["再核对手头的充电线", "cable"];
    return { id: c.id, reason: data.need.scene + reason, fact, caution, tradeoff };
  });
  const ask = !data.candidates.some((c) => c.role !== "待核实");
  if (ask && !data.need.budget) return { points, question: "可以更换充电器或充电宝吗？", focus: "category" };
  return { points, question: ask ? "可以调整预算上限吗？" : null, focus: ask ? "budget" : null };
}
async function start(s: Server) {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const addr = s.address();
  if (!addr || typeof addr === "string") throw new Error();
  return `http://127.0.0.1:${addr.port}`;
}
export async function simulatedAssistant(origin: string, timeout = 1200) {
  const calls: { auth?: string; system: string; content: string; model: string }[] = [];
  const mock = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { messages, model } = JSON.parse(body);
    const content = messages[1].content;
    calls.push({ auth: req.headers.authorization, system: messages[0].content, content, model });
    const input = JSON.parse(content);
    if (state.mode === "timeout") return;
    if (state.mode === "error") return void res.writeHead(500).end("private upstream message");
    if (input.test === true)
      return void res.end(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: { prompt_tokens: 12, completion_tokens: 4 },
        }),
      );
    const value = "turn" in input ? understand(input) : compose(input);
    if ("points" in value) {
      const p = value.points[0];
      switch (state.mode) {
        case "claim":
          p.reason = "通勤建议选择，保证不发热";
          break;
        case "money":
          p.reason = "通勤先看价格仅需一元";
          break;
        case "forged":
          p.id = "outside";
          break;
        case "mismatch":
          p.reason = "通勤先比较价格";
          p.fact = "wiring";
          break;
        case "power":
          p.reason = "通勤建议使用额外的200W接口";
          break;
        case "fact":
          p.fact = "madeUp";
          break;
        case "pending":
          p.tradeoff = "cable";
          break;
        case "question":
          value.question = "请提供你的私人地址？";
          break;
        case "extra":
          Object.assign(p, { surprise: "虚构" });
          break;
      }
    } else {
      if (state.mode === "unknown") value.add = ["inexistent"];
      if (state.mode === "budget") value.changes = { budget: -20 };
      if (state.mode === "reply") value.question = "请提供你的私人地址？";
    }
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(value) } }],
        usage: state.mode === "noUsage" ? undefined : { prompt_tokens: 100, completion_tokens: 20 },
      }),
    );
  });
  const url = await start(mock),
    app = assistant({ origin, url, key: "mock-secret", model: "local-test", timeout }),
    off = assistant({ origin });
  const state = {
    url,
    calls,
    mode: "ok",
    endpoint: (await start(app)) + "/explain",
    disabled: (await start(off)) + "/explain",
    close() {
      for (const s of [mock, app, off]) {
        s.closeAllConnections();
        s.close();
      }
    },
  };
  return state;
}

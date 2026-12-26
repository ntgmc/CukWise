import type { Store } from "./store";
import { fields } from "../src/lib/turn";
import { InputError } from "../src/lib/validation";
import { Conflict } from "./library";

type Provider = { url: string; key: string; model: string; revision?: number };
export async function complete<T>(
  provider: Provider,
  store: Store | undefined,
  stage: "识别" | "解读" | "测试",
  instruction: string,
  data: unknown,
  signal: AbortSignal,
  validate: (value: unknown) => T,
): Promise<T> {
  const start = performance.now();
  let usage: unknown,
    ok = false;
  const price = store?.rates(provider.revision!);
  try {
    const response = await fetch(provider.url, {
      method: "POST",
      redirect: "error",
      signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0,
        max_tokens: stage === "测试" ? 32 : 1050,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: instruction },
          { role: "user", content: JSON.stringify(data) },
        ],
      }),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error();
    }
    let text = "";
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      if (text.length > 64000) throw new Error();
    }
    const body = JSON.parse(text);
    usage = body.usage;
    const result = validate(JSON.parse(body.choices[0].message.content));
    ok = true;
    return result;
  } finally {
    store?.stats.measure(stage, ok, start, usage, price);
  }
}
export async function testProvider(store: Store, input: unknown) {
  const body = fields(input, ["revision", "confirmCharge"]),
    config = store.config();
  if (body.revision !== config.revision) throw new Conflict();
  if (body.confirmCharge !== true || !config.key || !config.url || !config.model)
    throw new InputError("请保存完整配置，并确认本次测试可能计费。");
  try {
    await complete(
      config,
      store,
      "测试",
      '连接测试，只返回 JSON {"ok":true}',
      { test: true },
      AbortSignal.timeout(10000),
      (value) => {
        if (fields(value, ["ok"]).ok !== true) throw new Error();
      },
    );
  } catch {
    throw new InputError("连接测试失败或未返回约定的 JSON。请核对接口、密钥、权限和额度，重试可能再次计费。");
  }
}

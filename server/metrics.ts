import type { DatabaseSync } from "node:sqlite";
import { choice, InputError } from "../src/lib/validation";
import { fields } from "../src/lib/turn";

export type Rates = { currency: "CNY" | "USD"; input: number | null; output: number | null };
export function rates(value: unknown): Rates {
  const v = fields(value, ["currency", "input", "output"]);
  function rate(n: unknown) {
    if (n === null) return null;
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1e8)
      throw new InputError("请填写有效的每百万 token 单价，未知留空。");
    return n;
  }
  return {
    currency: choice(v.currency, ["CNY", "USD"] as const, "币种"),
    input: rate(v.input),
    output: rate(v.output),
  };
}
export function migrateMetrics(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS feedback (id TEXT PRIMARY KEY, day TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS feedback_day ON feedback(day);
    CREATE TABLE IF NOT EXISTS rates (revision INTEGER PRIMARY KEY, record TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS metrics (hour TEXT, stage TEXT, currency TEXT, calls INTEGER, ok INTEGER, elapsed INTEGER, prompt INTEGER, completion INTEGER, missingInput INTEGER, missingOutput INTEGER, cost REAL, unknown INTEGER, PRIMARY KEY(hour,stage,currency)) STRICT;
    DELETE FROM feedback WHERE day < date('now','-89 days');
    DELETE FROM metrics WHERE hour < date('now','-89 days');`);
}
export function getRates(db: DatabaseSync, revision: number): Rates {
  const row = db.prepare("SELECT record FROM rates WHERE revision=?").get(revision);
  return row ? rates(JSON.parse(String(row.record))) : { currency: "CNY", input: null, output: null };
}
export function metrics(db: DatabaseSync) {
  const save = db.prepare(`INSERT INTO metrics VALUES(strftime('%Y-%m-%dT%H','now'),?,?,1,?,?,?,?,?,?,?,?)
    ON CONFLICT(hour,stage,currency) DO UPDATE SET calls=calls+1,ok=ok+excluded.ok,elapsed=elapsed+excluded.elapsed,prompt=prompt+excluded.prompt,completion=completion+excluded.completion,missingInput=missingInput+excluded.missingInput,missingOutput=missingOutput+excluded.missingOutput,cost=cost+excluded.cost,unknown=unknown+excluded.unknown`);
  return {
    measure(stage: string, ok: boolean, start: number, usage?: unknown, price?: Rates) {
      const u = usage as Record<string, unknown> | undefined;
      function count(n: unknown) {
        return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n < 1e9 ? n : null;
      }
      const input = count(u?.prompt_tokens ?? u?.input_tokens),
        output = count(u?.completion_tokens ?? u?.output_tokens);
      const cost =
        price && price.input !== null && price.output !== null && input !== null && output !== null
          ? (input * price.input + output * price.output) / 1e6
          : null;
      save.run(
        stage,
        price?.currency ?? "",
        +ok,
        Math.round(performance.now() - start),
        input ?? 0,
        output ?? 0,
        +(input === null),
        +(output === null),
        cost ?? 0,
        +(cost === null),
      );
    },
    report() {
      const totals = db
        .prepare(
          `SELECT stage,currency,sum(calls) calls,sum(ok) ok,sum(elapsed) elapsed,sum(prompt) prompt,sum(completion) completion,sum(missingInput) missingInput,sum(missingOutput) missingOutput,sum(cost) cost,sum(unknown) unknown FROM metrics WHERE hour>=date('now','-6 days') GROUP BY stage,currency ORDER BY stage,currency`,
        )
        .all() as {
        stage: string;
        currency: string;
        calls: number;
        ok: number;
        elapsed: number;
        prompt: number;
        completion: number;
        missingInput: number;
        missingOutput: number;
        cost: number;
        unknown: number;
      }[];
      const votes = db
        .prepare(
          `SELECT kind,min(detail) detail,count(*) count FROM feedback WHERE day>=date('now','-6 days') GROUP BY kind,lower(replace(detail,' ','')) ORDER BY count DESC,kind LIMIT 100`,
        )
        .all() as { kind: string; detail: string; count: number }[];
      return { totals, votes };
    },
    prune() {
      db.exec(
        "DELETE FROM feedback WHERE day < date('now','-89 days'); DELETE FROM metrics WHERE hour < date('now','-89 days')",
      );
    },
  };
}

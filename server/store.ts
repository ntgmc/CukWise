import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getPrices, getProducts } from "../src/data/catalog";
import { choice, InputError, text, validatePrice } from "../src/lib/validation";
import { feedback } from "../src/lib/feedback";
import { fields } from "../src/lib/turn";

import { Conflict, readLibrary, revision, saveRecord } from "./library";
import { review, reviewQueue } from "./review";
import { getRates, metrics, migrateMetrics, rates } from "./metrics";
export { Conflict };
export function endpoint(raw: string) {
  try {
    const url = new URL(raw);
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    if (
      (url.protocol === "https:" || (local && url.protocol === "http:")) &&
      !url.username &&
      !url.password &&
      !raw.includes("?") &&
      !raw.includes("#")
    )
      return url.href;
  } catch {
    /* Never include the submitted URL in an error. */
  }
  throw new InputError("请使用 HTTPS 或本机 HTTP 地址，不要包含凭据、参数或片段。");
}
function passwordHash(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (error, value) =>
      error ? reject(error) : resolve(value),
    ),
  );
}
function modelSettings(input: unknown, current = { key: "", url: "" }) {
  const v = fields(input, ["revision", "enabled", "url", "model", "action", "key", "rates"]);
  const action = choice(v.action, ["keep", "replace", "clear"], "密钥操作");
  const url = v.url === "" ? "" : endpoint(text(v.url, "接口地址", 1000));
  const model = text(v.model, "模型名", 160, 0);
  if (action !== "replace" && v.key !== undefined) throw new InputError("请确认密钥操作。");
  const key = action === "replace" ? text(v.key, "新密钥", 2048) : action === "keep" ? current.key : "";
  if (key && key === current.key && current.url !== url)
    throw new InputError("更改接口地址时请更换或清除密钥。");
  if (key && (!url || !/^[!-~]+$/.test(key))) throw new InputError("请填写接口地址和有效密钥。");
  if (typeof v.enabled !== "boolean" || (v.enabled && !(url && model && key)))
    throw new InputError("启用前请填写接口地址、模型名和密钥。清除密钥需先取消启用。");
  return { enabled: v.enabled, model, url, key };
}
type Model = ReturnType<typeof modelSettings>;
// Authenticate the endpoint too. A copied ciphertext must never work at another URL.
function seal(config: Model, master: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  cipher.setAAD(Buffer.from(config.url));
  return Buffer.concat([iv, cipher.update(config.key), cipher.final(), cipher.getAuthTag()]);
}
export async function initialize(dir: string, password: string, env: NodeJS.ProcessEnv) {
  if (password.trim().length < 14 || password.length > 256 || new Set(password).size < 6)
    throw new InputError("请使用 14 至 256 位且至少有 6 种不同字符的独立随机口令。");
  const { MODEL_KEY: key, MODEL_NAME: model = "", MODEL_URL: url = "" } = env;
  const config = modelSettings({
    enabled: !!(key && model && url),
    model,
    url,
    ...(key ? { action: "replace", key } : { action: "clear" }),
  });
  const salt = randomBytes(16),
    hash = await passwordHash(password, salt);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, "cukwise.sqlite");
  if (existsSync(path)) throw new InputError("数据库已存在，初始化已取消。");
  const master = randomBytes(32);
  writeFileSync(join(dir, "model.key"), master, { flag: "wx", mode: 0o600 });
  const db = new DatabaseSync(path);
  try {
    db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE admin (salt BLOB NOT NULL, hash BLOB NOT NULL) STRICT;
      CREATE TABLE model (enabled INTEGER NOT NULL, url TEXT NOT NULL, model TEXT NOT NULL, secret BLOB NOT NULL, revision INTEGER NOT NULL DEFAULT 0) STRICT;
      CREATE TABLE prices (id TEXT PRIMARY KEY, record TEXT, revision INTEGER NOT NULL DEFAULT 0) STRICT;`);
    db.prepare("INSERT INTO admin VALUES (?,?)").run(salt, hash);
    db.prepare("INSERT INTO model (enabled,url,model,secret) VALUES (?,?,?,?)").run(
      +config.enabled,
      config.url,
      config.model,
      seal(config, master),
    );
    const insert = db.prepare("INSERT INTO prices (id,record) VALUES (?,?)");
    for (const p of getPrices()) insert.run(p.productId, JSON.stringify(p));
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}
export function openStore(dir: string) {
  const path = join(dir, "cukwise.sqlite");
  if (!existsSync(path)) throw new InputError("找不到数据库，请检查 DATA_DIR 或先初始化。");
  const master = readFileSync(join(dir, "model.key"));
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL");
  const admin = db.prepare("SELECT * FROM admin").get() as { hash: Uint8Array; salt: Uint8Array };
  function transaction(work: () => void) {
    db.exec("BEGIN IMMEDIATE");
    try {
      work();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function config() {
    const { enabled, url, model, revision, secret } = db.prepare("SELECT * FROM model").get() as {
      enabled: number;
      url: string;
      model: string;
      revision: number;
      secret: Uint8Array;
    };
    const decipher = createDecipheriv("aes-256-gcm", master, secret.slice(0, 12));
    decipher.setAAD(Buffer.from(url));
    decipher.setAuthTag(secret.slice(-16));
    const key = Buffer.concat([decipher.update(secret.slice(12, -16)), decipher.final()]).toString();
    return { enabled: !!enabled, url, model, key, revision };
  }
  try {
    config();
    transaction(() => {
      db.exec(
        `CREATE TABLE IF NOT EXISTS library (revision INTEGER PRIMARY KEY,kind TEXT NOT NULL,id TEXT NOT NULL,record TEXT NOT NULL) STRICT;`,
      );
      db.exec(
        `CREATE TABLE IF NOT EXISTS candidates(id INTEGER PRIMARY KEY,productId TEXT,model TEXT,port TEXT,volts REAL,amps REAL,source TEXT,note TEXT,status TEXT) STRICT;`,
      );
      migrateMetrics(db);
      const add = db.prepare("INSERT OR IGNORE INTO prices (id) VALUES (?)");
      for (const product of getProducts()) add.run(product.id);
      readLibrary(db);
    });
  } catch (error) {
    db.close();
    throw error;
  }
  const stats = metrics(db);
  function catalog(library = readLibrary(db)) {
    const products = new Map(library.products.map((p) => [p.id, p]));
    const rows = db.prepare("SELECT * FROM prices").all();
    return rows.flatMap(({ id, revision, record }) => {
      const p = products.get(String(id));
      if (!p) return [];
      const { name, brand, model, baseProductId } = p;
      return [
        {
          id: p.id,
          name,
          brand,
          model,
          edition: !!baseProductId,
          revision: Number(revision),
          price: record ? validatePrice(JSON.parse(String(record))) : null,
        },
      ];
    });
  }
  return {
    close: () => db.close(),
    stats,
    library: () => readLibrary(db),
    saveRecord: (input: unknown) => transaction(() => saveRecord(db, input)),
    review: (input: unknown) => transaction(() => review(db, input)),
    rates: (revision: number) => getRates(db, revision),
    healthy: () => db.prepare("SELECT 1 FROM admin").get(),
    async verify(password: string) {
      return timingSafeEqual(admin.hash, await passwordHash(password, admin.salt));
    },
    config,
    feedback(input: unknown) {
      const { id, kind, detail } = feedback(input);
      const result = db
        .prepare("INSERT OR IGNORE INTO feedback VALUES (?,date('now'),?,?)")
        .run(id, kind, detail);
      if (
        !result.changes &&
        !db.prepare("SELECT 1 FROM feedback WHERE id=? AND kind=? AND detail=?").get(id, kind, detail)
      )
        throw new Conflict();
    },
    prices: (library = readLibrary(db)) => catalog(library).flatMap((row) => row.price ?? []),
    state() {
      const { key, ...model } = config(),
        library = readLibrary(db);
      return {
        model: { ...model, hasKey: !!key, rates: getRates(db, model.revision) },
        products: catalog(library),
        library,
        revision: revision(db),
        report: stats.report(),
        queue: reviewQueue(db),
      };
    },
    saveModel(input: Record<string, unknown>) {
      const current = config();
      if (input.revision !== current.revision) throw new Conflict();
      const next = modelSettings(input, current);
      const price =
        input.rates === undefined
          ? next.url === current.url && next.model === current.model
            ? getRates(db, current.revision)
            : null
          : rates(input.rates);
      transaction(() => {
        if (
          !db
            .prepare("UPDATE model SET enabled=?,url=?,model=?,secret=?,revision=revision+1 WHERE revision=?")
            .run(+next.enabled, next.url, next.model, seal(next, master), current.revision).changes
        )
          throw new Conflict();
        if (price)
          db.prepare("INSERT INTO rates VALUES(?,?)").run(current.revision + 1, JSON.stringify(price));
      });
    },
    savePrice(input: Record<string, unknown>) {
      const { id, revision, price } = fields(input, ["id", "revision", "price"]);
      if (
        typeof id !== "string" ||
        !readLibrary(db).products.some((p) => p.id === id) ||
        typeof revision !== "number" ||
        !Number.isSafeInteger(revision)
      )
        throw new InputError("请核对产品版本。");
      const p = price === null ? null : validatePrice(price);
      if (
        p &&
        (p.productId !== id ||
          (p.sourceUrl.startsWith("images/") &&
            !getPrices().some((seed) => seed.sourceUrl === p.sourceUrl && seed.productId === id)))
      )
        throw new InputError("请核对产品版本和截图来源。");
      if (
        !db
          .prepare("UPDATE prices SET record=?,revision=revision+1 WHERE id=? AND revision=?")
          .run(p && JSON.stringify(p), id, revision).changes
      )
        throw new Conflict();
    },
  };
}
export type Store = ReturnType<typeof openStore>;
export type AdminState = ReturnType<Store["state"]>;

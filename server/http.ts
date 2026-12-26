import { createServer, type IncomingMessage } from "node:http";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { InputError, object } from "../src/lib/validation";
import { fields } from "../src/lib/turn";
import { testProvider } from "./provider";
import { Conflict, type Store } from "./store";
import { explainHandler, limiter, priceSnapshot } from "./assistant";

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>选购管理 · WattPick 瓦选</title><link rel="icon" href="/admin/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/admin/admin.css"><script defer src="/admin/admin.js"></script></head><body><div id="app">正在载入管理后台…</div></body></html>`;
async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    if ((length += chunk.length) > (req.url?.startsWith("/admin/") ? 65536 : 8192))
      throw new InputError("提交内容过长。");
    chunks.push(chunk);
  }
  try {
    return object(JSON.parse(Buffer.concat(chunks).toString()));
  } catch {
    throw new InputError("请检查提交内容。");
  }
}
export function backend(
  store: Store,
  origins: string[],
  admin: URL,
  assets: { icon: Buffer; js: Buffer; css: Buffer },
  { ttl = 8 * 3600, trustProxy = false }: { ttl?: number; trustProxy?: boolean } = {},
) {
  const explain = explainHandler({ origin: origins.join(","), store });
  const secure = admin.protocol === "https:";
  const name = secure ? "__Host-cw" : "cw-local";
  const cookie = (id: string) =>
    `${name}=${id}; Path=${secure ? "/" : "/admin"}; HttpOnly; SameSite=Strict; Max-Age=${id ? ttl : 0}${secure ? "; Secure" : ""}`;
  const sessions = new Map<string, number>();
  const loginAllowed = limiter(6, 4);
  const feedbackAllowed = limiter(60, 6);
  const testAllowed = limiter(3, 2);
  let verifying = false;
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    );
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex");
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    const fail = (status: number, error: string) => send(status, { error });
    const { url, method, headers } = req;
    if (["/prices", "/feedback", "/explain"].includes(url ?? "") && method !== "OPTIONS") {
      const started = performance.now();
      res.once("finish", () => {
        try {
          store.stats.measure(url!, res.statusCode < 400, started);
        } catch {
          console.error("统计写入失败，请检查存储。");
        }
      });
    }
    try {
      if (url === "/healthz" && method === "GET")
        return store.healthy() ? send(200, { ok: true }) : fail(503, "unavailable");
      let client: string | undefined;
      if (trustProxy) {
        // Our loopback proxy overwrites this header with its TCP peer, even on forwarded requests.
        const ip = headers["x-wattpick-client-ip"];
        if (req.socket.remoteAddress !== "127.0.0.1" || typeof ip !== "string" || !isIP(ip))
          return fail(403, "proxy_required");
        client = ip;
      }
      if (url === "/feedback") {
        if (!headers.origin || !origins.includes(headers.origin)) return fail(403, "origin");
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Origin", headers.origin);
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        res.setHeader("Access-Control-Allow-Methods", "POST");
        if (method === "OPTIONS") return send(204, null);
        if (method !== "POST" || headers["content-type"]?.split(";")[0] !== "application/json")
          return fail(400, "json_required");
        if (!feedbackAllowed(client)) return fail(429, "busy");
        store.feedback(await readJson(req));
        return send(200, { ok: true });
      }
      if (url === "/explain") return await explain(req, res, client);
      if (url === "/prices" && method === "GET") {
        res.setHeader("Vary", "Origin, Accept");
        if (headers.origin) {
          if (!origins.includes(headers.origin)) return fail(403, "origin");
          res.setHeader("Access-Control-Allow-Origin", headers.origin);
          res.setHeader("Access-Control-Expose-Headers", "ETag");
        }
        const { prices, tag, library } = priceSnapshot(store);
        res.setHeader("Cache-Control", "private, no-cache, must-revalidate");
        res.setHeader("ETag", tag);
        const full = headers.accept === "application/vnd.wattpick.catalog+json";
        return headers["if-none-match"] === tag
          ? send(304, null)
          : send(200, full ? { prices, library } : prices);
      }
      if (!url?.startsWith("/admin") || headers.host !== admin.host) return fail(404, "not_found");
      if (method === "GET") {
        if (url === "/admin" || url === "/admin/")
          return void res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
        if (url === "/admin/icon.svg")
          return void res.writeHead(200, { "Content-Type": "image/svg+xml" }).end(assets.icon);
        if (url === "/admin/admin.js")
          return void res.writeHead(200, { "Content-Type": "text/javascript" }).end(assets.js);
        if (url === "/admin/admin.css")
          return void res.writeHead(200, { "Content-Type": "text/css" }).end(assets.css);
      }
      // JSON + a custom header require preflight. Management never grants CORS.
      if (headers["x-cw-admin"] !== "1" || (headers.origin && headers.origin !== admin.origin))
        return fail(403, "请求来源无效。");
      const token =
        headers.cookie
          ?.split(/;\s*/)
          .find((item) => item.startsWith(name + "="))
          ?.slice(name.length + 1) ?? "";
      for (const [id, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(id);
      if (url === "/admin/session" && method === "GET")
        return send(200, sessions.has(token) ? store.state() : null);
      if (
        method !== "POST" ||
        headers.origin !== admin.origin ||
        headers["content-type"]?.split(";")[0] !== "application/json"
      )
        return fail(403, "请从后台页面提交。");
      const body = await readJson(req);
      if (url === "/admin/login") {
        const { password } = fields(body, ["password"]);
        if (verifying || !loginAllowed(client)) return fail(429, "登录尝试过多，请稍后再试。");
        verifying = true;
        try {
          if (typeof password !== "string" || password.length > 256 || !(await store.verify(password)))
            return fail(401, "管理员口令不正确。");
        } finally {
          verifying = false;
        }
        const id = randomBytes(32).toString("hex");
        sessions.delete(token);
        sessions.set(id, Date.now() + ttl * 1000);
        res.setHeader("Set-Cookie", cookie(id));
        return send(200, store.state());
      }
      if (!sessions.has(token) || sessions.get(token)! <= Date.now())
        return fail(401, "登录已失效，请重新登录。");
      if (url === "/admin/logout") {
        sessions.delete(token);
        res.setHeader("Set-Cookie", cookie(""));
        return send(200, null);
      }
      if (url === "/admin/model") store.saveModel(body);
      else if (url === "/admin/library") store.saveRecord(body);
      else if (url === "/admin/review") store.review(body);
      else if (url === "/admin/test") {
        if (!testAllowed(client)) return fail(429, "测试过于频繁，请稍后再试。");
        await testProvider(store, body);
      } else if (url === "/admin/price") store.savePrice(body);
      else return fail(404, "not_found");
      return send(200, store.state());
    } catch (error) {
      if (error instanceof InputError) return fail(400, error.message);
      if (error instanceof Conflict) return fail(409, "内容已被其他操作修改。请先保留草稿，再刷新核对。");
      return fail(500, "服务暂不可用，请刷新核对后再试。");
    }
  });
}

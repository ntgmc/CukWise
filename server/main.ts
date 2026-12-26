import { readFileSync } from "node:fs";
import { InputError } from "../src/lib/validation";
import { initialize, openStore, endpoint } from "./store";
import { backend } from "./http";
import { assistant } from "./assistant";
import { monitor, restore, snapshot } from "./operations";

process.umask(0o077);
const {
  DATA_DIR = "var",
  BACKUP_DIR = "/mnt/secure-backups/wattpick",
  SITE_ORIGIN = "http://127.0.0.1:4321",
  PORT = "8787",
  TRUST_PROXY = "0",
  ADMIN_ORIGIN = `http://127.0.0.1:${PORT}`,
  MODEL_URL,
  MODEL_KEY,
  MODEL_NAME,
} = process.env;
function origin(raw: string) {
  const url = new URL(endpoint(raw.trim()));
  if (url.pathname !== "/") throw new InputError("来源只填协议、域名和端口。");
  return url.origin;
}
try {
  if (process.argv[2] === "init") {
    if (process.stdin.isTTY) throw new InputError("请通过标准输入传入口令，操作步骤见 README。");
    await initialize(DATA_DIR, readFileSync(0, "utf8").replace(/\r?\n$/, ""), process.env);
    console.log("管理员和数据库已初始化。");
  } else if (process.argv[2] === "backup") {
    console.log("已验证备份", await snapshot(DATA_DIR, BACKUP_DIR));
  } else if (process.argv[2] === "restore") {
    restore(process.argv[3], process.argv[4]);
    console.log("已在独立目录恢复并验证数据库与主密钥。");
  } else if (process.argv[2] === "monitor") {
    await monitor(DATA_DIR, BACKUP_DIR, PORT);
    console.log("服务、磁盘、备份与近期指标正常。");
  } else {
    if (process.argv[2] && process.argv[2] !== "legacy") throw new InputError("未知操作。");
    const origins = SITE_ORIGIN.split(",").map(origin);
    const legacy = process.argv[2] === "legacy";
    const admin = new URL(origin(ADMIN_ORIGIN));
    const trustProxy = TRUST_PROXY === "1";
    if (TRUST_PROXY !== "0" && !trustProxy) throw new InputError("TRUST_PROXY 只接受 0 或 1。");
    if (
      trustProxy &&
      (legacy || admin.protocol !== "https:" || origins.some((s) => !s.startsWith("https://")))
    )
      throw new InputError("代理模式需使用独立后端和 HTTPS 来源。");
    const store = legacy ? undefined : openStore(DATA_DIR);
    const server = store
      ? backend(
          store,
          origins,
          admin,
          {
            icon: readFileSync(new URL("icon.svg", import.meta.url)),
            js: readFileSync(new URL("admin.js", import.meta.url)),
            css: readFileSync(new URL("admin.css", import.meta.url)),
          },
          { trustProxy },
        )
      : assistant({ origin: origins.join(","), url: MODEL_URL, key: MODEL_KEY, model: MODEL_NAME });
    server.on("error", () => {
      console.error("监听失败，请核对端口。");
      process.exitCode = 1;
    });
    server.listen(Number(PORT), "127.0.0.1", () =>
      console.log(`WattPick ${legacy ? "assistant" : "API"} · 127.0.0.1:${PORT}`),
    );
    if (store)
      setInterval(() => {
        try {
          store.stats.prune();
        } catch {
          console.error("过期统计清理失败。");
        }
      }, 3600000).unref();
    const stop = () => server.close(() => store?.close());
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  }
} catch (error) {
  console.error(
    error instanceof InputError ? error.message : "启动失败，请核对数据目录、密钥文件、权限和构建产物。",
  );
  process.exitCode = 1;
}

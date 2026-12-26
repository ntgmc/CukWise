import { backup, DatabaseSync } from "node:sqlite";
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  statfsSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { InputError } from "../src/lib/validation";
import { openStore } from "./store";

const file = "cukwise.sqlite",
  key = "model.key";
function verify(dir: string) {
  const db = new DatabaseSync(join(dir, file), { readOnly: true });
  try {
    if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok")
      throw new InputError("快照完整性检查失败。");
  } finally {
    db.close();
  }
  const store = openStore(dir);
  try {
    if (!store.healthy()) throw new InputError("未发现管理记录。");
    store.state();
  } finally {
    store.close();
  }
}
export async function snapshot(dir: string, root: string) {
  if (!root || !statSync(root).isDirectory() || statSync(root).mode & 0o077)
    throw new InputError("请指定已有的私有备份目录（0700）。");
  const target = mkdtempSync(join(root, "wattpick-"));
  const db = new DatabaseSync(join(dir, file), { readOnly: true });
  try {
    await backup(db, join(target, file));
  } finally {
    db.close();
  }
  copyFileSync(join(dir, key), join(target, key), constants.COPYFILE_EXCL);
  verify(target);
  writeFileSync(join(target, "verified"), new Date().toISOString(), { flag: "wx", mode: 0o600 });
  return target;
}
export function restore(source: string, target: string) {
  if (!existsSync(join(source, "verified")) || !target || existsSync(target))
    throw new InputError("请选择已验证的快照和不存在的恢复目录。");
  mkdirSync(target, { mode: 0o700 });
  for (const name of [file, key])
    copyFileSync(join(source, name), join(target, name), constants.COPYFILE_EXCL);
  verify(target);
}
export async function monitor(dir: string, root: string, port: string) {
  const response = await fetch(`http://127.0.0.1:${port}/healthz`, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok || (await response.json()).ok !== true) throw new InputError("健康检查失败。");
  for (const path of [dir, root]) {
    const disk = statfsSync(path);
    if (disk.bavail / disk.blocks < 0.1) throw new InputError("可用磁盘低于 10%。");
  }
  const fresh = readdirSync(root).some((name) => {
    const marker = join(root, name, "verified");
    return (
      name.startsWith("wattpick-") &&
      existsSync(marker) &&
      Date.now() - statSync(marker).mtimeMs < 36 * 3600000 &&
      [file, key].every((f) => statSync(join(root, name, f)).size > 0)
    );
  });
  if (!fresh) throw new InputError("超过 36 小时没有可用的已验证备份。");
  const db = new DatabaseSync(join(dir, file), { readOnly: true });
  try {
    if (db.prepare("PRAGMA quick_check").get()?.quick_check !== "ok")
      throw new InputError("数据库快速检查失败。");
    if (
      db
        .prepare(
          `SELECT stage FROM metrics WHERE hour>=strftime('%Y-%m-%dT%H','now','-1 hour') GROUP BY stage HAVING sum(calls)>=5 AND (sum(ok)*5<sum(calls)*4 OR sum(elapsed)>10000*sum(calls))`,
        )
        .get()
    )
      throw new InputError("请求失败率或平均耗时异常，请检查运营统计。");
  } finally {
    db.close();
  }
}

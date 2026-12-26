import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { findTarget, productionBranch } from "../scripts/publish-pages.mjs";

test("Pages discovery requires a unique account and exact domain match across all pages", async () => {
  const account = "a".repeat(32);
  const site = { name: "existing", domains: ["wattpick.aktools.cn"] };
  const get = async (path: string) => {
    if (path.startsWith("/accounts?")) return { result: [{ id: account }] };
    return {
      result: path.endsWith("page=1") ? [{ domains: ["preview.wattpick.aktools.cn"] }] : [site],
      result_info: { total_pages: 2 },
    };
  };
  const target = await findTarget(get, "", "");
  assert.equal(target.path, `/accounts/${account}/pages/projects/existing`);
  assert.deepEqual(await findTarget(assert.fail, account, site.name), target);
  await assert.rejects(findTarget(async () => ({ result: [{}, {}] }), "", ""), /CLOUDFLARE_ACCOUNT_ID/);
  for (const result of [[], [site, site]])
    await assert.rejects(findTarget(async () => ({ result }), account, ""), /CLOUDFLARE_PAGES_PROJECT_NAME/);
});

test("Pages uses the existing production branch only for the bound Direct Upload site", () => {
  const project = { name: "existing", domains: ["wattpick.aktools.cn"], production_branch: "release" };
  assert.equal(productionBranch(project, "existing"), "release");
  for (const change of [
    { name: "other" }, { domains: ["existing.pages.dev"] }, { production_branch: "" },
    { production_branch: "--preview" }, { source: { type: "github" } },
  ]) assert.throws(() => productionBranch({ ...project, ...change }, "existing"));
});

test("Pages preview strips production settings and production rejects non-HTTPS API origins", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "cw-pages-"));
  t.after(() => rmSync(cwd, { recursive: true }));
  const build = (branch: string, api: string) =>
    spawnSync(process.execPath, [resolve("scripts/build-pages.mjs")], {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        CF_PAGES_BRANCH: branch,
        GITHUB_SHA: "a".repeat(40),
        CF_PAGES_URL: "https://preview.example.test",
        SITE_URL: "https://wattpick.example.test",
        BASE_PATH: "/WattPick",
        PUBLIC_API_URL: api,
        PUBLIC_ASSISTANT_URL: "https://legacy.example.test/explain",
      },
    });
  // Capture the build inputs without bundling the whole site in each unit test.
  mkdirSync(join(cwd, "dist"));
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ scripts: { build: "node capture.cjs" } }));
  writeFileSync(
    join(cwd, "capture.cjs"),
    `
    const {SITE_URL, BASE_PATH, PUBLIC_API_URL, PUBLIC_ASSISTANT_URL} = process.env;
    require('node:fs').writeFileSync('inputs', JSON.stringify([SITE_URL, BASE_PATH, PUBLIC_API_URL, PUBLIC_ASSISTANT_URL]));
  `,
  );
  const inputs = () => JSON.parse(readFileSync(join(cwd, "inputs"), "utf8"));
  const headers = () => readFileSync(join(cwd, "dist/_headers"), "utf8");
  const api = "https://wattpick-api.example.test";
  assert.equal(build("main", api).status, 0);
  assert.deepEqual(inputs(), ["https://preview.example.test", "/", "", ""]);
  assert.match(headers(), /noindex/);
  assert.doesNotMatch(headers(), /X-WattPick-Commit/);
  assert.notEqual(build("pages-production", "http://127.0.0.1:8787").status, 0);
  assert.equal(build("pages-production", api).status, 0);
  assert.deepEqual(inputs(), ["https://wattpick.example.test", "/", api, ""]);
  assert.match(headers(), /^\/_astro\/\*\n.*immutable/);
  assert.match(headers(), /X-WattPick-Commit: a{40}\n$/);
});

test("both static hosts reject private runtime artifacts", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "cw-dist-"));
  t.after(() => rmSync(cwd, { recursive: true }));
  const check = () => spawnSync(process.execPath, [resolve("scripts/check-static.mjs")], { cwd }).status;
  mkdirSync(join(cwd, "dist"));
  writeFileSync(join(cwd, "dist/index.html"), "<main></main>");
  assert.equal(check(), 0);
  for (const name of ["admin.js", "model.key", "cukwise.sqlite-wal", ".env", "server.mjs"]) {
    const path = join(cwd, "dist", name);
    writeFileSync(path, "");
    assert.notEqual(check(), 0, name);
    rmSync(path);
  }
  writeFileSync(join(cwd, "dist/bundle.js"), 'fetch("/admin/session")');
  assert.notEqual(check(), 0);
});

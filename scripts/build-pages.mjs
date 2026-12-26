import { execSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";

const { CF_PAGES_BRANCH, CF_PAGES_URL, SITE_URL, PUBLIC_API_URL } = process.env;
const production = CF_PAGES_BRANCH === "pages-production";
function httpsOrigin(value, name) {
  const url = URL.parse(value);
  if (url?.protocol !== "https:" || url.origin !== value)
    throw new Error(`${name} 必须是 HTTPS 来源，不含路径、末尾斜线或凭据。`);
  return value;
}

// Preview deployments must stay static even if they inherit production variables.
const site = production ? httpsOrigin(SITE_URL, "SITE_URL") : httpsOrigin(CF_PAGES_URL, "CF_PAGES_URL");
const api = production ? httpsOrigin(PUBLIC_API_URL, "PUBLIC_API_URL") : "";
if (site === api) throw new Error("静态站和独立服务需使用不同域名。");
execSync("npm run build", {
  stdio: "inherit",
  env: { ...process.env, SITE_URL: site, BASE_PATH: "/", PUBLIC_API_URL: api, PUBLIC_ASSISTANT_URL: "" },
});
writeFileSync(
  "dist/_headers",
  production
    ? "/_astro/*\n  Cache-Control: public, max-age=31536000, immutable\n"
    : "/*\n  X-Robots-Tag: noindex\n  Cache-Control: no-store\n",
);
if (production && process.env.GITHUB_SHA) {
  if (!/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA)) throw new Error("Invalid GITHUB_SHA");
  appendFileSync("dist/_headers", `/*\n  X-WattPick-Commit: ${process.env.GITHUB_SHA}\n`);
}

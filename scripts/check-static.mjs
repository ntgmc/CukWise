import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const production = process.argv.includes("--production");
let files = 0;
let hasAPI = false;
// Both Pages targets upload the whole directory, including anything copied from public/.
for (const file of readdirSync("dist", { recursive: true, withFileTypes: true })) {
  const path = join(file.parentPath, file.name);
  const name = relative("dist", path).split(sep).join("/");
  if (file.isSymbolicLink() || /(^|\/)(\.|admin(?:\.|\/|$)|runtime\b|var\b|server\b|_worker\b)/i.test(name))
    throw new Error(`Unexpected private or executable path in dist: ${name}`);
  if (file.isDirectory()) continue;
  if (
    name !== "_headers" &&
    name !== "images/products/sources.json" &&
    !/\.(html|xml|js|css|woff2|svg|webp)$/.test(name)
  )
    throw new Error(`Unexpected public asset: ${name}`);
  if (production && (++files > 20000 || statSync(path).size > 25 * 1024 * 1024))
    throw new Error(`Cloudflare Pages upload limit exceeded at ${name}`);
  if (!/\.(js|html)$/.test(name)) continue;
  const text = readFileSync(path, "utf8");
  if (/\/admin\/session|MODEL_KEY|cukwise\.sqlite|model\.key/.test(text))
    throw new Error(`Unexpected server reference in ${name}`);
  if (production && /https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(text))
    throw new Error(`Local URL in production file ${name}`);
  if (name.endsWith(".js") && text.includes("https://wattpick-api.aktools.cn")) hasAPI = true;
}

if (production) {
  const sha = process.env.GITHUB_SHA;
  const headers = readFileSync("dist/_headers", "utf8");
  if (!/^[0-9a-f]{40}$/.test(sha ?? "") || !headers.includes(`X-WattPick-Commit: ${sha}\n`) ||
      /noindex/i.test(headers) || !hasAPI ||
      !readFileSync("dist/index.html", "utf8").includes('rel="canonical" href="https://wattpick.aktools.cn/"') ||
      !readFileSync("dist/about/index.html", "utf8").includes("https://github.com/ntgmc/CukWise/issues"))
    throw new Error("Expected a production build for wattpick.aktools.cn with the current commit, repository and API.");
  console.log(`Verified ${files} production files for ${sha}`);
}

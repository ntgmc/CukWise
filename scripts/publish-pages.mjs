import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const domain = "wattpick.aktools.cn";
const bound = (project) => Array.isArray(project?.domains) && project.domains.includes(domain);
const accountHelp = "请在仓库 Actions Secrets 设置 CLOUDFLARE_ACCOUNT_ID。";
const projectHelp = `请核对 ${domain} 绑定的项目并设置仓库 Actions 变量 CLOUDFLARE_PAGES_PROJECT_NAME。`;

export function productionBranch(project, name) {
  if (project?.name !== name || project.source || !bound(project))
    throw new Error(`请确认现有 Direct Upload 项目已绑定 ${domain}。`);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(project.production_branch ?? ""))
    throw new Error("无法确认 Pages 生产分支。");
  return project.production_branch;
}

export async function findTarget(get, account, name) {
  if (!account) {
    const { result, result_info: info } = await get("/accounts?per_page=2", accountHelp);
    if (!Array.isArray(result) || result.length !== 1 || info?.total_count > 1 || info?.total_pages > 1)
      throw new Error(accountHelp);
    account = result[0].id;
  }
  if (!/^[a-f0-9]{32}$/i.test(account ?? "")) throw new Error(accountHelp);
  const projects = `/accounts/${account}/pages/projects`;
  if (!name) {
    const matches = [];
    for (let page = 1; ; page++) {
      const { result, result_info: info } = await get(`${projects}?page=${page}`, projectHelp);
      if (!Array.isArray(result)) throw new Error(projectHelp);
      matches.push(...result.filter(bound));
      if (!info?.total_pages || page >= info.total_pages) break;
    }
    if (matches.length !== 1) throw new Error(projectHelp);
    name = matches[0].name;
  }
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(projectHelp);
  return { account, name, path: `${projects}/${name}` };
}

async function publish() {
  const { CLOUDFLARE_API_TOKEN: token, GITHUB_SHA: sha, GITHUB_REF, GITHUB_REPOSITORY } = process.env;
  if (GITHUB_REPOSITORY !== "ntgmc/CukWise" || GITHUB_REF !== "refs/heads/main" || !/^[a-f0-9]{40}$/.test(sha ?? ""))
    throw new Error("仅允许从 ntgmc/CukWise 的 main 发布。");
  if (!token?.trim()) throw new Error("请设置仓库 Actions Secret CLOUDFLARE_API_TOKEN。");

  async function get(path, help) {
    const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    const data = response?.ok && await response.json().catch(() => null);
    if (!data?.success || !data.result)
      throw new Error(`Cloudflare 查询失败（${response?.status ?? "网络错误"}）。${help}`);
    return data;
  }

  const { account, name, path } = await findTarget(get, process.env.CLOUDFLARE_ACCOUNT_ID, process.env.CLOUDFLARE_PAGES_PROJECT_NAME);
  const project = async () => (await get(path, "请检查账户、项目名和 Pages 权限。")).result;
  const branch = productionBranch(await project(), name);
  try {
    execFileSync("wrangler", ["pages", "deploy", "dist", "--project-name", name, "--branch", branch,
      "--commit-hash", sha, "--commit-message", `WattPick ${sha}`], {
      env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account }, stdio: "ignore", timeout: 300000,
    });
  } catch {
    throw new Error("Wrangler 上传未确认成功，请在原 Pages 项目核对部署状态和令牌权限后再重试。");
  }
  for (let i = 0; i < 18; i++) {
    const current = await project();
    const deployment = current.canonical_deployment;
    const metadata = deployment?.deployment_trigger?.metadata;
    if (productionBranch(current, name) === branch && deployment?.environment === "production" &&
        deployment.latest_stage?.status === "success" && metadata?.commit_hash === sha && metadata.branch === branch) {
      console.log(`https://${domain} · ${sha} · Pages deployment ${deployment.id}`);
      return;
    }
    await delay(5000);
  }
  throw new Error("未确认 Cloudflare 正式部署与当前提交一致，请检查生产分支和部署记录。");
}

if (import.meta.main) await publish();

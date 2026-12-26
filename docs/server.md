# WattPick 瓦选上线与维护

网站标题为「WattPick 瓦选 · AI 充电选购助手」。本文使用 `wattpick.example.com` 和 `wattpick-api.example.com` 作为示例，执行前换成实际域名。已有服务先看第 7 节升级，再从第 4 节接入前端，**不要重复初始化或覆盖已有配置**。资料核对步骤见[维护指南](maintenance.md)。

| 位置 | 职责 | 交付范围 |
| --- | --- | --- |
| `https://wattpick.example.com/` | Cloudflare Pages 根路径，公开页面、搜索、对比、收藏和本地选型 | 只发布 `dist/` 的内容，包含 `_headers` |
| `https://wattpick-api.example.com` | 单机 Nginx 或 Caddy 转发到 `127.0.0.1:8787` | `GET /prices`、`OPTIONS/POST /explain` 与 `/feedback`、受限的同源 `/admin` 与 `/admin/*`。Nginx 示例还公开只返回状态的 `GET /healthz`，Caddy 示例仅在本机检查健康 |
| `/srv/wattpick/runtime` | systemd 启动一个 Node 24 进程 | 只读 `server.mjs`、`admin.js`、`admin.css`、`icon.svg`，运行端无需 npm 依赖 |
| `/var/lib/wattpick` | 独立本地持久盘，写入仅限服务账户 | `cukwise.sqlite`、可能存在的 WAL 和 SHM、`model.key`，发布时保留 |

接入 API 后，动态目录和价格需要 JavaScript。服务故障时页面仍可在本地匹配设备，价格加载失败会提示，预算只能待核实。单机故障会影响好价、后台与 AI。SQLite 采用 WAL、完整同步和版本条件更新，勿放在临时容器层或网络盘上，多机前需迁移存储、会话和限流。

## 1. 确认资源与发布选择

- [ ] 确认域名、托管及 DNS 权限、SSH 管理来源、预算、隐私与当地备案要求。低流量可从 1–2 vCPU、2 GiB 内存、20 GiB SSD 起步，按监测调整。另备异机加密存储。先记录原站 DNS、部署 ID、配置和版本。
- [ ] 保留已绑定 `wattpick.aktools.cn` 的 Cloudflare Pages Direct Upload 项目，由仓库的 GitHub Actions 调用 Wrangler 发布。关闭重复的推送触发器和 Deploy Hook。
- [ ] **首次推送前**核对原 GitHub Pages 工作流和在途部署。若远端 `pages.yml` 仍监听 `main` 推送，先暂停该工作流，确认无在途任务。同一提交应包含仅保留手动入口的新版 `pages.yml`，生效后可恢复该入口。旧变量 `WATTPICK_GITHUB_PAGES_AUTO_DEPLOY` 已无效。

### 远程改名与旧链接

当前仓库为 [ntgmc/CukWise](https://github.com/ntgmc/CukWise)，[正式站](https://wattpick.aktools.cn/) 使用 Cloudflare Pages，[原 GitHub Pages](https://ntgmc.github.io/CukWise/) 保留。目标仓库名 `WattPick`，包名 `wattpick`。确认改名权限和迁移窗口后另行操作。改名前保留原地址，备份旧入口，检查集成、仓库权限、分支保护、远程地址和徽章。改名后确认 `ntgmc/WattPick` 的访问权限及 Pages 项目路径 `/WattPick/`，重新连接受影响的集成。不要假设 GitHub 会重定向旧 Pages 网址，提前准备旧入口提示或重定向，并核对书签、分享链接和站点地图。

GitHub Pages 回退流程通过 `configure-pages` 读取真实 `SITE_URL` 和 `BASE_PATH`。仓库改名时同步更新 Cloudflare 工作流及发布和验包脚本中的仓库限制。GitHub Actions 通过 `GITHUB_REPOSITORY` 识别纠错仓库。其他环境在构建进程中设置 `PUBLIC_REPOSITORY=ntgmc/WattPick` 后重建，未设置时纠错链接仍指向当前仓库。Cloudflare 始终从 `/` 提供页面。

同源只改项目路径，已有 `cukwise:compare`、`cukwise:favorites` 继续使用。跨域更换站点时浏览器不会迁移本地数据，用户可先保存产品链接或型号。同一来源的其他项目共享存储和来源权限。沿用 `cukwise.sqlite`、`model.key`、原管理请求头和会话名称。若旧主机已运行服务，先停旧进程并完整备份，用第 5 节方法恢复到新账户目录，或保留原目录并同步调整 unit 的 `StateDirectory`、权限和 `DATA_DIR`。不要改数据库文件名、单独复制主库或并行启动两份进程。

## 2. 构建与测试

在可信构建机使用 Node 24 和锁文件，先在无真实密钥和前端 `.env` 的目录执行。Chromium 准备方法见 [README](../README.md)。

```bash
npm ci
npm run check
npm run test:e2e
PUBLIC_API_URL=http://127.0.0.1:18787 npm run build
PUBLIC_API_URL=http://127.0.0.1:18787 npm run test:e2e -- backend.spec.ts
# 模拟预览，验证不连接生产 API
CF_PAGES_BRANCH=main CF_PAGES_URL=https://preview.example.test npm run build:pages
```

`npm run check` 包含服务端打包，可单独用 `npm run build:server` 重建。上面的联调和预览产物不可直接发布，生产构建见第 4 节。`npm run build` 会校验资料，并执行 [check-static.mjs](../scripts/check-static.mjs) 检查文件类型、私有路径和部分服务端标记。新增文件类型须先确认可公开。这些检查无法识别任意秘密。`public/`、前端源码和所有 `PUBLIC_*` 均视为公开。不要将运行文件、口令、备份或 `.env` 放入静态目录。截图是公开资料，删除好价不会删除对应图片。

## 3. 首次安装 Linux 后端

仅对新主机执行。准备支持的 Linux、systemd 和 `/usr/bin/node` 24.x，优先复用已有代理。对外开放 TCP 80、443，SSH 限管理网络，禁止公网访问 8787。只使用受信任的本机进程。将同一版本 `runtime/` 四个文件和 [deploy/](../deploy/) 安全传到暂存目录。先备份代理配置，确认账户、目录、单元和端口没有冲突。以下从暂存目录的 Bash 运行。

```bash
sudo useradd --system --user-group --home-dir /var/lib/wattpick --no-create-home --shell /usr/sbin/nologin wattpick
sudo install -d -m 0755 /srv/wattpick /srv/wattpick/runtime
sudo install -o root -g root -m 0644 runtime/{server.mjs,admin.js,admin.css,icon.svg} /srv/wattpick/runtime/
sudo install -d -o wattpick -g wattpick -m 0700 /var/lib/wattpick
sudo install -d -o root -g root -m 0750 /etc/wattpick
sudo install -o root -g root -m 0600 deploy/server.env.example /etc/wattpick/server.env
sudoedit /etc/wattpick/server.env
sudo install -o root -g root -m 0644 deploy/wattpick.service /etc/systemd/system/wattpick.service
sudo systemd-analyze verify /etc/systemd/system/wattpick.service
```

[server.env.example](../deploy/server.env.example) 由 [systemd](../deploy/wattpick.service) 读取，每行 `变量名=值`，无需 `export`。`SITE_ORIGIN=https://wattpick.example.com` 仅列可信页面来源，多个用逗号分隔，不含路径或通配符。`ADMIN_ORIGIN=https://wattpick-api.example.com` 必须匹配外部 API 协议、Host 和非默认端口。`PORT=8787` 与代理一致。`TRUST_PROXY=1` 要求 HTTPS 来源及本机代理提供单个地址，本地开发默认 `0`。`DATA_DIR=/var/lib/wattpick` 与 `StateDirectory=wattpick` 配套。服务账户不能写程序文件。

首次在空目录初始化一次。密码管理器生成独立随机口令，14–256 位，至少 6 种不同字符。无默认口令、注册或在线重置。管理员口令以随机盐和 scrypt 保存。以下子进程不保留口令变量，也不会继承模型设置。

```bash
(
  set -euo pipefail
  set +x
  sudo -v
  read -rsp '管理员口令: ' password
  printf '\n'
  printf '%s' "$password" | sudo -n -u wattpick env -i DATA_DIR=/var/lib/wattpick \
    /usr/bin/node /srv/wattpick/runtime/server.mjs init
)
```

初始化从 `src/data/prices.json` 导入价格。已有数据库或密钥时拒绝初始化，正常重启仅为新型号补空行。确认初始化成功后执行下列命令。

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now wattpick
sudo systemctl is-active wattpick
curl -fsS http://127.0.0.1:8787/healthz
sudo journalctl -u wattpick -n 30 --no-pager
```

健康检查正常返回 `{"ok":true}`，检查服务与管理员表可读性。失败检查 Node 路径、环境、密钥配对、权限和端口。监测服务、磁盘、备份、证书与公开价格。控制日志保留期，不记录请求正文、Cookie、认证头、密钥和完整表单。

### API 域名与代理二选一

将 API 域名 A 记录指向主机，确认 IPv6 可达才加 AAAA。使用 **DNS only**，模板假定公网直接连接代理。只给静态站接 Cloudflare Pages。两个代理模板都要替换 `wattpick-api.example.com`。保留 `Host`、`Origin`、条件请求、`ETag`、`Vary` 和服务的 CORS 头。不要统一附加跨域头或全站缓存。

- **已有 Nginx**。使用 [独立站点模板](../deploy/wattpick.nginx.conf)。先仅启用第一个 HTTP 块，准备 `/var/www/wattpick-acme` 目录，确认 `nginx -t` 后平滑加载。已配置 Certbot 的主机可执行下列命令。证书签发后才启用完整文件，复核证书路径和系统续期定时器。不要覆盖其他站点或默认虚拟主机。

```bash
sudo install -d -m 0755 /var/www/wattpick-acme
sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/wattpick-acme -d wattpick-api.example.com \
  --deploy-hook '/usr/sbin/nginx -t && /usr/bin/systemctl reload nginx'
# 安装完整的本站配置后
sudo nginx -t && sudo systemctl reload nginx
sudo systemctl is-active certbot.timer
```

- **新机使用 Caddy**。安装维护版 Caddy，保留证书数据目录。新机可用以下命令，已有 Caddy 时只合并 [本站配置](../deploy/Caddyfile)，自动签发与续期需要 DNS、80/443 和证书签发条件。

```bash
sudo install -o root -g root -m 0644 deploy/Caddyfile /etc/caddy/Caddyfile
sudoedit /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

模板以 TCP 客户端地址**覆盖写入** `X-WattPick-Client-IP`，后端只从回环读取。不要信任外部转发头。新增 CDN 或其他代理前重新设计可信来源、管理访问与限流。固定 60 秒窗口内，登录单地址 4 次、进程共 6 次，口令校验串行。模型单地址 10 次、进程共 30 次，并发最多 3。内存计数重启清零，共用出口的用户共用额度。

### 登录后台

默认只允许回环访问 `/admin`、`/admin/*`。管理电脑先开 SSH 隧道，保持终端运行。第二个终端用独立 Chromium 配置将 API 域名的 443 连接导向本机端口，仍访问原 HTTPS 域名。不要用 IP 地址或关闭证书校验。也可在授权后将固定管理地址加入代理的 `allow` 或 `remote_ip`。

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:18443:127.0.0.1:443 用户@服务器地址
# 在另一终端启动
chromium --user-data-dir="$HOME/.wattpick-admin" --host-resolver-rules="MAP wattpick-api.example.com:443 127.0.0.1:18443" https://wattpick-api.example.com/admin/
```

管理写入要求精确来源、JSON 和专用请求头，不开放跨域。会话 Cookie 使用 `__Host-`、Secure、HttpOnly、SameSite=Strict，8 小时到期，退出或服务重启失效。编辑冲突返回 409，先保留草稿再刷新。开放流量前按第 5 节备份与演练。

## 4. 发布 Cloudflare Pages

### 一次性配置

1. 在 Cloudflare 的 Workers & Pages 找到已绑定 `wattpick.aktools.cn` 的 Direct Upload 项目，确认域名有效，记下当前生产部署 ID、项目名和所属账户 ID。保留项目和 DNS。创建仅限该账户的 API Token，授予 Cloudflare Pages 编辑权限，按计划轮换。参考[官方 Direct Upload CI 指南](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)和[读取项目 API](https://developers.cloudflare.com/api/resources/pages/subresources/projects/methods/get/)。
2. 在 `ntgmc/CukWise` 的 **Settings → Secrets and variables → Actions**，将 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 分别存入 Repository secrets。将现有项目名存入 Repository variable `CLOUDFLARE_PAGES_PROJECT_NAME`，只填项目名。如果未配置账户 ID，发布步骤会尝试用现有权限查找唯一可见账户。项目名留空时，按正式域名精确匹配唯一项目。查询权限不足或结果不唯一时补齐相应配置后再运行，无需为此扩大令牌权限。不要把凭据写入代码、日志、聊天或 `PUBLIC_*`。生产 SSH、数据库、管理员和模型凭据全部留在服务器侧。
3. 完成第 1 节的旧工作流检查，限制 `main` 写入权限，审查工作流与发布脚本变更。先按第 7 节升级涉及变动的后端，再向 `main` 推送。仓库和分支必须匹配，PR 和其他分支不会发布。首次配置补齐后可从 **Actions → Publish WattPick to Cloudflare Pages → Run workflow → main** 重新运行。手动运行也会更新正式站。

### 每次发布

[工作流](../.github/workflows/cloudflare.yml) 串行运行，使用 Node 24、锁文件、单元测试、浏览器回归及回环模拟后端。测试通过后只传递 `dist/`。构建不接触 Cloudflare Secrets。`CF_PAGES_BRANCH=pages-production` 是[构建脚本](../scripts/build-pages.mjs)的正式模式开关，实际生产分支由 Cloudflare 项目决定。其他构建标识需设置 `CF_PAGES_URL`，预览使用本地规则、静态价格和 `noindex`，不要放行预览域名。

部署在独立运行器重新验包，使用 Chromium 以正式来源加载待发布页面，读取真实 `/prices` 目录和好价并预检 `/feedback`。不写入数据或调用模型。上传前再次检查 `main` 最新提交。仅[发布步骤](../scripts/publish-pages.mjs)读取 Cloudflare Secrets，核对项目名、域名和实际 `production_branch`，再调用固定版本 `wrangler pages deploy dist`。上传后核对 Cloudflare 的正式部署提交、域名响应头 `X-WattPick-Commit` 和好价页显示。若上传后验证失败，先在 Cloudflare 查看当前部署，失败状态可能发生在流量切换后。

本地在干净的待发布提交验包，以下命令读取公开价格，不上传文件。

```bash
export GITHUB_SHA=$(git rev-parse HEAD)
CF_PAGES_BRANCH=pages-production SITE_URL=https://wattpick.aktools.cn BASE_PATH=/ \
  PUBLIC_API_URL=https://wattpick-api.aktools.cn PUBLIC_REPOSITORY=ntgmc/CukWise npm run build:pages
node scripts/check-static.mjs --production
node scripts/check-pages.mjs dist
# 正式发布成功后，在同一提交检查线上结果
node scripts/check-pages.mjs live
```

### 绑定域名和验收

1. 在项目自定义域名中添加正式前台域名，按控制台提示配置 DNS，等待 HTTPS 生效。生产构建的 `pages.dev` 别名仍带正式 API 地址，未放行来源会被拒绝，请从正式域名验收并考虑将别名重定向。不要在 Cloudflare 放管理员口令或模型密钥。
2. 保持 HTML、站点地图和非哈希图片的默认重新验证，仅 `/_astro/*` 通过生成的 `_headers` 缓存一年。清理旧 HTML 缓存。`/prices` 返回 `private, no-cache, must-revalidate`，未变可返回 304，同页共用快照。模型请求遇资料或价格变化返回 412，提示刷新。管理和模型响应 `no-store`。
3. 核对桌面与手机首页、产品、对比、搜索、推荐、隐私、404、站点地图、规范和分享链接。检查允许来源、ETag、预览来源拒绝、好价、管理登录退出、未授权不发送需求。改价与故障测试优先在隔离环境做，生产只验证已确认内容。记录部署 ID 与匹配的前后端版本后再切换旧入口。

**回退**。暂停 Cloudflare 发布工作流，确认没有在途上传。在原 Cloudflare 项目 Deployments 选择上一次已验证的正式部署并执行 Rollback，复查正式域名和动态好价。旧版没有提交响应头时按部署 ID 和旧价格数组验收。修正或撤销导致问题的改动后再恢复工作流，重发当前 `main`。重跑旧提交会被最新提交检查拦截。

**GitHub Pages 备用入口**。确需启用时，先冻结 Cloudflare 发布，在 GitHub Pages 选择 GitHub Actions，从 `main` 手动运行 [pages.yml](../.github/workflows/pages.yml)。工作流先做静态和模拟服务回归，再按真实站点路径与仓库变量 `PUBLIC_API_URL`、`PUBLIC_ASSISTANT_URL` 重建并只上传 `dist/`。两变量留空则使用静态种子好价，后台修改不影响静态版。需接 API 时设置 `PUBLIC_API_URL`，在后端临时增加实际可信来源，例如 `https://ntgmc.github.io`，不要包含项目路径，重启后验收。切换完成移除不再需要的来源。该流程只更新原 GitHub Pages 地址。

## 5. 备份、恢复与升级

先确认可接受的数据损失和维护窗口。建议每日低峰及每次发布前备份，变化频繁时增加频次。以下从受控 root Bash 会话运行，`/mnt/secure-backups` 必须是已挂载、受限的加密存储。停机时动态服务暂不可用。

```bash
(
  set -eu
  umask 077
  mountpoint -q /mnt/secure-backups
  snapshot=$(mktemp -d /mnt/secure-backups/wattpick-XXXXXXXX)
  systemctl stop wattpick
  trap 'systemctl start wattpick' EXIT
  cp -a /var/lib/wattpick "$snapshot/data"
  test -s "$snapshot/data/cukwise.sqlite"
  test -s "$snapshot/data/model.key"
  printf 'Snapshot %s\n' "$snapshot"
)
curl -fsS http://127.0.0.1:8787/healthz
```

核对服务、快照及异机副本，记录时间、版本和保留期。完整复制目录，包括存在的 `-wal`、`-shm`。密钥另做独立受控保管，遗失或错配会导致启动失败。数据库与密钥同时泄露时立即轮换模型密钥和管理员凭据。仅有同机备份无法应对主机损失。

恢复时先隔离流量与模型出口，防止旧配置重新计费。在隔离主机使用同一版本验证，确认可接受快照之后的数据损失再恢复。以下替换为已核实的目录。

```bash
(
  set -eu
  snapshot=/mnt/secure-backups/wattpick-XXXXXXXX
  test -s "$snapshot/data/cukwise.sqlite"
  test -s "$snapshot/data/model.key"
  stage=$(mktemp -d /var/lib/wattpick-restore-XXXXXXXX)
  cp -a "$snapshot/data" "$stage/next"
  chown -R wattpick:wattpick "$stage/next"
  chmod 0700 "$stage/next"
  printf 'Rollback directory %s/previous\n' "$stage"
  systemctl stop wattpick
  mv /var/lib/wattpick "$stage/previous"
  mv "$stage/next" /var/lib/wattpick
  systemctl start wattpick
)
curl -fsS http://127.0.0.1:8787/healthz
```

重新登录，检查已修改和已清空的价格、模型与密钥状态，必要时禁用模型后再恢复流量。恢复失败时保持隔离，停机后将失败目录另存，把 `previous` 移回 `/var/lib/wattpick` 并启动。

升级前备份，准备新旧两套只读运行文件。维护窗口内停服务，整体换入 `runtime/`，保留 `DATA_DIR`，不要再 `init`。修改 unit 后执行 `systemctl daemon-reload`，修改服务环境后重启。先验证后端健康与登录，再发布同一版本前端。失败时冻结发布，恢复上一版 Pages 和匹配的运行文件，核对兼容性。仅在数据也需回滚且已确认时恢复快照。

## 6. AI 可后期开启

先确定供应商、处理区域、留存与删除条款、隐私披露、费用授权和责任人。配置独立低权限密钥、硬额度和告警。来源验证与 IP 限流不能代替预算控制。一次提交最多两段，每段超时 12 秒，取消等待不能撤回已发送的数据。服务不持久化需求、对话和模型响应。

后台填写支持 JSON 对象的 OpenAI 兼容完整 Chat Completions HTTPS 地址、模型名与新密钥，再启用。禁止 URL 账号、密码、查询、片段和重定向。更换地址必须更换或清除原密钥。密钥用 AES-256-GCM 加密并绑定地址。保存不发起付费测试，从下一次请求生效。异常先禁用，必要时清除并向供应商撤销密钥。

`npm run assistant` 和 `PUBLIC_ASSISTANT_URL` 只为静态价格模式保留。Node 不读取 Astro `.env`。仅迁移旧配置时才向 `init` 传入受保护的 `MODEL_URL`、`MODEL_NAME`、`MODEL_KEY`，三项齐全将直接启用。后续以后台保存值为准，重启不会从环境复原。

## 7. 已有后端升级顺序

正式来源为 `https://wattpick.aktools.cn` 和 `https://wattpick-api.aktools.cn`。升级前核对当前正式部署记录。已有模型由用户自行管理。升级时不要改其接口、模型、密钥、启用状态或环境文件。

1. 暂停后台编辑，记录原 Pages 部署、四个运行文件和代理版本。按第 5 节对原库停机备份并核对单独保管的 `model.key`，先在隔离目录验证。不要运行 `init`，不要覆盖 `DATA_DIR`。先在隔离环境演练新版，再安排维护窗口。
2. 合并代理差异。公开 `/feedback` 的 OPTIONS、POST 与已有 `/prices`、`/explain`，仅对受限 `/admin/` 放宽正文上限到 64 KiB。保留身份来源、客户端 IP 重写和管理白名单。透传 `Accept`、`Origin`、`Vary`、`ETag`、`If-Match`，不在 CDN 缓存动态接口。旧客户端的 `GET /prices` 仍返回数组。新版以 `Accept: application/vnd.wattpick.catalog+json` 一次获取 `{prices,library}`，同一 ETag 覆盖资料和价格。未更新的服务不支持新格式，新站会提示使用内置资料且无预算结论。
3. 停旧进程，以同版本 `runtime/{server.mjs,admin.js,admin.css,icon.svg}` 整体替换并启动。启动先验证密钥配对，再用事务幂等新增 `library`、`candidates`、`feedback`、`metrics` 和 `rates` 表及必要索引。保留 `admin`、`model`、`prices` 表、原版本号、已清空好价和现有密文。只给新增版本补空价格行。升级前有旧价格的版本不能用新 ID 覆盖。后台资料采用完整修订记录，全局资料版本冲突、旧审核和旧价或模型修订均拒绝覆盖。
4. 在本机确认健康、两种价格响应、ETag、会话和后台显示的配置状态，无须调用模型。公开资料接口只读，`/feedback` 每客户端每分钟 6 次、全局 60 次，仅内存计数。生产不要写测试反馈、价格、候选或调用模型。确认后再推送匹配版本到 `main`，通过第 4 节工作流发布。保留 `cukwise:compare`、`cukwise:favorites` 等旧键，常用设备新键为 `cukwise:devices`。跨域不会自动迁移。
5. 失败先回退前端，再换回旧后端和代理，保留原数据目录和新表。旧程序看不到后台新建的版本、资料和统计，也不会删除新增表。回退期间冻结编辑。仅经明确批准才按第 5 节恢复旧快照，恢复会舍弃之后的数据。

### 自动备份、监测和隔离恢复

`BACKUP_DIR` 默认 `/mnt/secure-backups/wattpick`。由运维事先挂载受控加密存储，建立只有服务账户能访问的 0700 子目录，另设异机受限副本及快照保留策略。模板强制检查挂载点，不要让数据写到未挂载时的普通目录。更换路径时需同步环境和 unit。以下从部署暂存目录执行，只适用于已核实路径和权限的主机。

```bash
sudo install -m 0644 deploy/wattpick-ops@.service deploy/wattpick-{backup,monitor}.timer /etc/systemd/system/
sudo systemd-analyze verify /etc/systemd/system/wattpick*.service /etc/systemd/system/wattpick*.timer
sudo systemctl daemon-reload
sudo systemctl start wattpick-ops@backup.service
sudo systemctl start wattpick-ops@monitor.service
sudo systemctl enable --now wattpick-backup.timer wattpick-monitor.timer
sudo systemctl list-timers 'wattpick*'
sudo journalctl -u wattpick-ops@backup -u wattpick-ops@monitor --since today
```

备份每日主机时间 03:15 运行，使用 SQLite 在线备份 API 包含已提交的 WAL 内容，复制主密钥，检查完整性、密钥配对、管理员表及资料可读性后才写 `verified`。无标记目录不能用于恢复。数据库与主密钥同处一份备份，须按凭据等级保护。无自动删除，需在存储侧安排过期轮换和只读异机副本，建议滚动保留 30 日并定期恢复演练，控制磁盘与隐私风险。手动恢复仅允许写入不存在的新目录，绝不覆盖在线库。

```bash
# 隔离机，禁止模型出口，快照按实际位置替换，恢复目录必须尚不存在
node runtime/server.mjs restore /mnt/secure-backups/wattpick/wattpick-XXXXXXXX /srv/restore-check/data
DATA_DIR=/srv/restore-check/data PORT=18880 node runtime/server.mjs
# 另开终端，只检查回环服务
curl -fsS http://127.0.0.1:18880/healthz
```

恢复后核对已清空及已修改的价格、设备、版本、待审队列、登录与密钥状态。不要执行连接测试。确需切换时先停机保存当前库并使用已验证的恢复目录。每 5 分钟的监测检查回环健康、数据和备份盘剩余空间（10%）、36 小时内已验证的快照、SQLite 快速检查，以及当前和上一 UTC 小时的各接口或阶段。累计至少 5 次且成功率低于 80% 或平均耗时超过 10 秒时返回非零。检查失败查看 unit 与日志，按原因处理。无外部消息、短信或远端值守服务，主机宕机、证书和异机副本需另行监测。

### 用量、费用与隐私

后台“运营统计”只读汇总最近 7 个 UTC 日期。接口成功指 HTTP 状态低于 400，模型成功指该阶段返回内容通过校验。第二段失败可能仍有 HTTP 200 的本地结果。管理员测试只在保存后另行点击、确认可能计费才发送一次固定 JSON，停用时也可执行，超时 10 秒、全局每分钟 3 次。成功不代表识别质量。后台不回显密钥，不返回提供方错误正文。

单价按每百万 token 配置，币种为 CNY 或 USD。按调用时的配置和真实 usage 计算 `(输入量 × 输入单价 + 输出量 × 输出单价) / 1000000`，币种分开统计。缺失 usage 的输入或输出量标明缺次，任一调用缺单价或用量则该组费用为未知。金额只作估算，缓存折扣、阶梯计价、税费等以供应商账单为准。模型或地址变动需重填单价。只按小时写入次数、耗时、用量和估算，不持久化提示、原文、响应正文或用户身份。反馈只留 UTC 日、随机重试编号、评价和原因或用户主动填写的型号。运行库启动和运行时每小时清理超过最近 90 个 UTC 日期的统计与反馈。备份按单独周期轮换。

# WattPick 瓦选 · AI 充电选购助手

告诉我你用什么设备，我来帮你选充电器。

瓦选也支持按场景和预算选择充电宝。首页可直接输入“出差，65 W 笔记本和 iPhone 16 同充，预算 100 元”，再补一句“换成充电宝，预算不限”。结果列出接口分配、线材、建议好价、核对依据和不确定项。

[正式站](https://wattpick.aktools.cn/) · [原 GitHub Pages](https://ntgmc.github.io/CukWise/) · [当前仓库](https://github.com/ntgmc/CukWise) · [上线清单与服务器运行指南](docs/server.md) · [维护与数据口径](docs/maintenance.md) · [历史改版记录](docs/redesign.md)

## 本地运行

需要 Node.js 24+。已有依赖时可跳过 `npm ci`。

```bash
npm ci
npm run dev -- --host 127.0.0.1
```

Astro、React 与 TypeScript 构建静态站。无需模型即可在浏览器完成中文需求解析、兼容性判断、搜索、收藏与对比。产品库筛选和对比型号会写入 URL。收藏和最多四个对比项保存在同源 localStorage。选购条件和最近 20 步撤回记录仅留在当前页面，重新开始或刷新即可清空。点击“常用设备”可显式保存当前一组设备，复用时替换设备、保留预算等条件。可逐个更换或移除。常用设备仅在本机 `cukwise:devices` 保存公开 ID，使用后勾选 AI 再发送时，已选 ID 会随本轮条件提交。

试试“iPhone 16 和 Pixel 9 同充”，再补“预算 100 元”。未识别型号会继续提示，可补充适配器要求或选择“仅核对已识别设备”。输入“撤回”或点“撤回上一步”本地恢复。没找到匹配时，页面只将重算后确有候选的调整列为操作，并列出实际型号和好价缺项。比较有价候选时用同版本好价差、接口、重量或容量说明取舍。

独立服务版允许主动提交“有用 / 无用”和固定原因，也可单独填公开型号。反馈带随机重试编号，不附输入原文、设备清单、身份或结果，不调用模型。失败可原样重试。纯静态版不提供提交入口。

## 推荐范围

- `src/lib/request.ts` 依据设备别名与中文表达更新结构化需求。一次核对 1 至 4 台有线设备，默认按 220 V 充电器处理。机型未收录时，若已知设备需要的固定档，可改用“65W PD 笔记本”等通用要求。解析器只覆盖已实现的词形和条件，需查看页面上的已识别设备与限制。
- `src/lib/recommend.ts` 遍历同一分配模式下的不同接口，校验固定 PD、电压电流、PPS、私有协议、线材、输入限制与预算。匹配指电源在指定接法下具备所需供电档位，实际功率还取决于设备握手、温度与电量。标准款最多推荐三款，详情页可单独核对限定版。
- 每个版本最多一个人工建议入手价，附日期和出处。预算筛选跳过缺价产品，推荐会单列待核实项。没有实时价格、券价计算或购买流程。
- `src/lib/turn.ts` 校验用户授权的本轮需求和模型识别的条件变更。`src/lib/evidence.ts` 检索候选的参数、接法、价格和评测，生成可引用的对比差异。AI 撰写场景建议、取舍和追问。价格、功率及型号来自服务端资料，浏览器重算并逐条复核候选、证据与出处。

## 独立后端与中文管理后台

公开站仍是 Astro 静态文件，可由 Cloudflare Pages 或 GitHub Pages 托管。Node 24 服务提供公开资料及好价、主动反馈、授权后的模型请求和同源后台。小型单机用内置 SQLite，无需另装数据库。浏览器和服务端共用同一份价格，管理员保存后刷新公开页面即可生效。部署、备份和升级见 [服务器运行指南](docs/server.md)。

首次在项目根目录运行以下 Bash 命令。选择独立随机口令，至少 14 位、含 6 种不同字符。服务没有默认口令，不要在命令行参数里写口令。

```bash
npm run build:server
read -rsp '管理员口令: ' cw_password && printf '\n'
printf '%s' "$cw_password" | npm run admin:init
unset cw_password
npm start
```

初始化只做一次。以后在相同目录直接 `npm start`。打开 [管理后台](http://127.0.0.1:8787/admin/)，用刚设置的口令登录。搜索品牌、型号或版本，点击对应行修改建议好价。进入“模型配置”填写完整 Chat Completions 地址、模型名，选择“设置或更换密钥”，按需勾选启用并保存。初始没有提供模型配置时默认停用。保存不会发起付费测试。管理员另点“测试连接”并确认才向已保存的接口发送一次可能计费的固定 JSON 请求。可设置币种及每百万输入、输出 token 的单价，运营统计仅按调用当时的单价与真实 usage 估算。费用未知时留空。

在“资料管理”维护版本、接口、设备和别名。“资料审核”从已授权文本在浏览器本地提取固定 PD 候选，核对后另行批准或驳回。具体格式、证据和示例见[维护指南](docs/maintenance.md)。[运行指南](docs/server.md)包含旧库原地升级、定时备份、隔离恢复及监测命令。

另开终端运行接入后端的公开站。

```bash
PUBLIC_API_URL=http://127.0.0.1:8787 npm run dev
```

访问 `http://127.0.0.1:4321/`。`PUBLIC_API_URL` 只填公开服务来源，不带路径。设置后覆盖旧的 `PUBLIC_ASSISTANT_URL`，接口不可用时会提示并回退内置资料，预算无法核对，仍可在本地匹配已有设备。新增版本使用 `/products/live/?id=…`，需要 JS 和可用的新版服务。留空则沿用纯静态价格。**仅上传 `dist/` 到静态托管。** `runtime/` 只供服务器使用，`var/` 包含数据库和密钥文件，必须单独保管。

## 仅使用原模型服务（兼容旧配置）

两个独立终端分别运行前端和服务。以下命令只启用界面和未配置时的回退，不调用模型。

```bash
PUBLIC_ASSISTANT_URL=http://127.0.0.1:8787/explain npm run dev -- --host 127.0.0.1
```

```bash
SITE_ORIGIN=http://127.0.0.1:4321 npm run assistant
```

此模式从静态资料读取价格。接入后台后改用 `npm start`，不要同时启动旧服务。以下配置来自进程环境，Node 不会自动读取 Astro 的 `.env`。新服务仅在 `admin:init` 时导入 `MODEL_*`，之后完全以后台保存值为准。

| 服务端变量 | 用途 |
| --- | --- |
| `SITE_ORIGIN` | 精确允许的页面来源，含协议和端口，不含项目路径。默认 `http://127.0.0.1:4321` |
| `PORT` | 仅监听回环地址，默认 `8787` |
| `MODEL_URL` | OpenAI 兼容的完整 Chat Completions 地址，须支持 JSON 对象响应。仅接受 HTTPS 或本机 HTTP |
| `MODEL_NAME` | 模型标识 |
| `MODEL_KEY` | 由服务端环境或密钥管理器注入。不可写入前端、仓库、公开变量或 Pages |

两项公开服务地址均未设置时仅用规则。配置后也默认本地运行。用户勾选并提交才发送本轮输入，按 Enter 等同于点击发送。请勿输入私人信息。前后端拦截部分常见联系方式和账号格式，无法保证识别所有敏感内容。实际调用可能产生费用，请确认提供方与数据条款。

1. `POST /explain` 接受 `{turn, context, focus?}`。第一段只向模型提供本轮文字、已有非默认条件、待补充的字段和允许的设备目录，不转发历史原文、收藏或对比。模型输出条件变更、设备增删及可选追问。未知 ID、无效预算、移除不存在的设备等会触发本地回退。需要澄清时保留已明确的条件，等待下一轮。
2. 条件齐全后服务端重算端口与预算，只把结构化条件、设备和有出处的候选交给第二段。模型用受限中文词汇写建议与取舍并引用事实字段。服务端绑定字段值和来源，拒绝额外声明、自写数值、越界型号、无关主题或重排。第二段失败仍返回校验后的条件，前端保留规则结果。仅解读或重试用 `{need}`，不再上传原文。每段默认超时 12 秒，服务同时最多处理 3 个请求。
3. 界面可移除已识别的设备和条件，或继续输入更正。无匹配时，先重新计算再提示可行的条件变更，点击后本地生效。取消勾选可中止等待，无法撤回已发送的内容。模型仍可能误解语义或不符合用词要求，实际能力需在所选提供方另行验证。

## 验证与发布

```bash
npm run data:audit
npm run check
# 首次运行且本机尚无 Chromium 时安装浏览器
npx playwright install --with-deps chromium
npm run test:e2e
npm run preview
```

`npm run check` 包括类型检查、单元测试、数据校验与静态构建。`tests/assistant.test.ts` 使用回环模拟服务。要覆盖模型勾选、失败和恢复，在构建和浏览器测试时均设置 `PUBLIC_ASSISTANT_URL=http://127.0.0.1:8787/explain`。浏览器测试把请求转到真实的回环 Node 服务，仅模型提供方使用 `tests/mock-provider.ts` 模拟，无需密钥。设置 `CW_REVIEW_SCREENSHOTS=1` 可保存授权、追问、建议、无确认项和失败回退截图。截图和测试输出保存在忽略的 `artifacts/` 与 `test-results/`。

独立后端联调使用临时目录、回环端口和两个模拟模型，结束后清理数据库。先完成 `npm run check`，再在同一终端执行以下命令。此构建指向本机，仅用于测试，发布前按真实公开来源重新构建。

```bash
PUBLIC_API_URL=http://127.0.0.1:18787 npm run build
PUBLIC_API_URL=http://127.0.0.1:18787 npm run test:e2e -- backend.spec.ts
```

[Cloudflare Pages 工作流](.github/workflows/cloudflare.yml) 配置完成后，每次推送 `main` 都会先测试，再用 Wrangler 将 `dist/` 自动发布到现有项目。也可从 GitHub Actions 选择 **Publish WattPick to Cloudflare Pages → Run workflow → main**。首次设置仓库变量 `CLOUDFLARE_PAGES_PROJECT_NAME` 和仓库 Secrets `CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN`，核对域名、生产分支和旧工作流，详见[发布与回退](docs/server.md#4-发布-cloudflare-pages)。原 GitHub Pages 仅保留手动回退入口。

工作流不部署服务器。修改了后端、资料基线或接口时，先备份并[升级独立服务和代理](docs/server.md#7-已有后端升级顺序)，确认新版 `/prices` 和 `/feedback` 就绪后再推送前端。服务器只接收对应版本的 `runtime/` 和适用的[部署模板](deploy/)。

目标仓库名为 `WattPick`，npm 包名为 `wattpick`。远程改名前保留现有仓库与 Pages 链接。GitHub Actions 从 Pages 读取实际路径，纠错链接优先使用 `GITHUB_REPOSITORY`。其他平台改名后在构建环境设置 `PUBLIC_REPOSITORY=ntgmc/WattPick`。以下用测试域名验证新旧子路径。

```bash
for path in /CukWise /WattPick; do
  SITE_URL=https://github.example.test BASE_PATH=$path npm run check &&
    SITE_URL=https://github.example.test BASE_PATH=$path npm run test:e2e || break
done
```

原始报价、购买链接和导入背景见 [历史档案](docs/archive/README.md)。每周来源检查只报告访问情况，资料和建议好价由人工确认。

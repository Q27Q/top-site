# TOP 物料站

浅紫色物料站，使用 Cloudflare Pages + Pages Functions + D1 + 独立 Cron Worker。公开页面无需登录；管理员通过 Cloudflare Access 管理真实物料。未使用 KV、R2 或付费服务。

## 本地运行

需要 Node.js 22+，依次运行 `npm ci`、`node scripts/local-setup.mjs`、`npm run db:local`、`npm run dev`。

公开页 http://127.0.0.1:4174/ ，后台 http://127.0.0.1:4174/admin/ 。本地后台使用 .dev.vars 中随机生成的 LOCAL_DEV_TOKEN；禁止上传此文件或将本地认证模式用于云端。若 Windows 配置目录不可写，可设置当前进程的 XDG_CONFIG_HOME 为仓库内 .wrangler/local-config，WRANGLER_LOG_PATH 为 .wrangler/logs。

## 数据与功能

- data/accounts.json 维护已确认账号；不生成缺失账号或认证标识。
- D1 是动态的唯一数据源。data/updates.json 仅为本地集成测试的两条已核实历史作品，不打包、不自动导入云端。
- GET /api/updates 支持平台、账号筛选和游标分页，默认20、最多50条；未知发布时间排后。
- GET /api/status 展示最近成功检查与失败信息，与作品发布时间分开。
- /api/admin/* 提供认证后的增删改和平台检查；写操作要求同源及专用请求头。
- 访客只查询数据库，无轮询或第三方抓取；API 返回 no-store。
- 规范化作品ID唯一去重；删除保留去重记录，防止同步重新收录；编辑使用版本检查。

短链需展开为永久作品链接；B站视频使用BV链接。格式校验不代替人工核对作者和真实性。未知发布时间可留空，不以收录时间冒充。不存储媒体。

## 同步与测试

北京时间02:00、14:00，UTC cron 为 `0 6,18 * * *`。定时和手动检查共用 server/sync.js，同平台互斥、手动冷却5分钟。失败保留已有数据和成功时间，检查记录保留90天。

目前四个平台均未通过完整自动发现验证，保持禁用；管理员仍可维护物料。未来启用需要代码验证和数据库标志同时通过。

本机可运行 `node scripts/check-bilibili.mjs`（需安装 bili-cli）。它按已配置的 B 站 UID 获取最多五条投稿，逐条核实作者和发布时间，然后输出 JSON 和作品直达链接。它只读取平台数据，无需启动站点或连接 D1。

运行 `npm test`、`node scripts/verify.mjs`、`npm run build`。保持本地 Pages 运行后执行 `npm run test:integration`；它会向本地D1添加两条真实历史作品。测试适配器不代表真实平台已可用。

Windows 受限环境中，如果 Miniflare 初始化 D1 时返回内部错误，可在当前 PowerShell 会话把临时目录设到仓库内后重试。

```powershell
New-Item -ItemType Directory -Force .wrangler/tmp | Out-Null
$env:TEMP = Join-Path $PWD '.wrangler/tmp'
$env:TMP = $env:TEMP
npm test
```

详见 [配置说明](docs/cloudflare-setup.md)、[测试报告](docs/backend-test-report.md)、[平台研究](docs/sync-feasibility.md)。当前数据库ID为占位符，不可直接部署。

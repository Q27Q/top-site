# 独立 Cloudflare 测试环境

## 2026-12-07 正式发布记录

正式域名为 `thewaytothetop.cc.cd`，Pages 项目为 `top-site`。生产发布 `336fb127-e88b-464c-9450-1d4fc5ca7a4b` 使用已验证的本地构建，通过 Wrangler 上传至 `main` 生产环境。此前的生产部署仍保留，可从 Pages 记录回滚。仓库的根配置仍供本地测试使用，正式配置位于本机忽略的 `.wrangler/release-cloud/production.toml`，本次没有合并或推送 Git 分支。

生产 D1 `top-site-prod` 已应用迁移 0001 至 0004，并录入五条已核实的组合官方物料。Cloudflare Access 已保护正式域名的后台与管理 API，用户已验证邮箱验证码登录。已检查匿名访问正式首页、带 D1 数据的动态 API 和后台登录跳转。

B 站由 Codex 在本机每周一 17:00、周三 18:00（北京时间）检查。`node scripts/publish-bilibili.mjs <带时区的最早发布时间>` 逐条核对固定账号 UID 和原帖时间，再通过本机已有的 Wrangler 授权写入生产 D1。重复和已软删除的作品保留原状。命令仅对 Git 忽略的本机正式配置生效，Cloudflare Cron Worker 和其他平台自动入库仍关闭。

以下为独立测试项目的原始配置说明。

当前仅完成本地验证；Wrangler未登录，未创建远程资源、未部署正式网站、未合并main。

## 需要的免费资源

1. 独立 Pages 项目 top-site-test。构建 npm run build，输出 dist，Functions 位于 functions/。不要复用正式 top-site 项目。
2. 独立D1库 top-site-test；将真实测试库ID替换根目录及worker目录的wrangler.toml占位符。两个DB绑定指向同一测试库。
3. 独立Worker top-site-sync-test；无公开触发入口。UTC `0 6,18 * * *` 对应北京时间14:00及次日02:00。
4. Cloudflare Access免费方案及管理员邮箱名单。如控制台要求付费，停止并询问所有者。

## 认证设置

用同一个Access应用保护测试站点 /admin、/admin/*、/api/admin/*；公开页保持匿名。核对pages.dev及分支别名的路径覆盖。

Pages变量：APP_ENV=test；ACCESS_ISSUER=https://团队名.cloudflareaccess.com；ACCESS_AUD=应用AUD；ADMIN_EMAILS=真实管理员邮箱（多个英文逗号分隔）。服务器独立验证JWT签名、issuer、audience、有效期和邮箱；缺失配置时关闭管理。不要在云端配置APP_ENV=local或LOCAL_DEV_TOKEN，不要上传.dev.vars。Worker不需要管理员变量。

## 云端测试步骤（尚未执行）

所有者先完成Wrangler登录和Access配置，确认免费套餐和独立资源后执行：

```powershell
npx wrangler d1 create top-site-test
# 将测试库ID写入两份配置后：
npx wrangler d1 migrations apply DB --remote --config wrangler.toml
npm run build
npx wrangler pages deploy dist --project-name top-site-test
npx wrangler deploy --config worker/wrangler.toml
```

首次需创建独立Pages项目，推荐直接上传测试项目，避免仓库推送触发现有项目构建。上述命令会写远程测试资源，不能使用占位ID执行。

验收匿名公开读取、匿名管理拒绝、正确邮箱登录、其他邮箱拒绝、新增编辑删除后刷新可见、重复/版本冲突/跨站写入拒绝；观察至少一次实际Cron记录。平台禁用时只能记录禁用，不能宣称同步成功。

## 免费额度和查询

[D1免费额度](https://developers.cloudflare.com/d1/platform/pricing/)：每天500万行读取、10万行写入、总存储5GB。[Workers免费额度](https://developers.cloudflare.com/workers/platform/pricing/)：每天10万请求、每次调用10ms CPU。额度与账户其他项目共享，以控制台当时方案为准。

假设每天3000次首页加载、每次动态与状态各一次，约6000次Functions请求；每页21条物料（含翻页探测）和4条状态，基础返回行约75000/日，实际读取含索引扫描，应观察D1指标。筛选使用匹配索引，游标分页不用OFFSET或全表COUNT。静态资源绕过Functions，无轮询；筛选、加载更多和管理另计。禁用平台抓取请求为零，每天两次Cron仅写少量日志。

不设置明显延迟缓存；动态API no-store，保存后刷新读取。小流量预计低于免费额度，但实际云端CPU、攻击流量和账户其他应用尚需观察，不能保证无限免费。超额不自动升级。同步记录保留90天；审计和软删除长期保留，定期查看容量。

## 正式上线前所有者事项

- 登录Cloudflare、确认管理员邮箱，完成独立测试资源的Access和Cron验收。
- 核实准备导入的真实物料；本地夹具不会自动导入正式库。
- 正式发布前准备独立生产D1、Access应用、绑定、构建输出目录及Cron，并备份原配置。
- 明确批准正式发布后，才推送或合并部署分支、更新正式站点。本轮不执行。
- 自动平台保持关闭，直至在云端完整验证作者、绝对发布时间、分页、去重、失败恢复及连续稳定性。

管理员链接解析新增迁移0003_resolve_limits.sql；本地运行 npm run db:local，独立云端测试前也需应用全部迁移。解析不需要额外服务或密钥。B站具体视频详情已在本地实际验证，云端可用性仍需验证。其他平台目前仅识别链接/ID，元数据缺失需人工填写。

# WLM Web（Express + Static）

这是一个单体 Express 服务：同时提供静态网页 + `/api/*` 接口，实现记录/统计/提醒/导出/隐私锁/可选 Supabase 云同步等能力。

## Run（本地模式）

1. Install dependencies:

   npm install

2. Start the server:

   npm start

Then open http://localhost:3000 in your browser.

## 可选：Supabase 云同步
- 需要先在 Supabase 依次执行：
  - `supabase/migrations/0001_init.sql`（记录表）
  - `supabase/migrations/0002_user_data.sql`（用户资料/提醒/收藏/标签）
  - `supabase/migrations/0003_record_tags.sql`（记录-标签）
  - `supabase/migrations/0004_permissions.sql`（权限补齐）
- 启动前设置环境变量：
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
- 进入「我的」->「数据云同步」可登录/注册：
  - 在线时：记录/个人资料/提醒/收藏/标签优先读写 Supabase。
- Supabase 不可用时：自动回落到本地 JSON（按用户+设备隔离），恢复后会在下次访问/同步时自动推送到云端。

## 可选：自建 MySQL（替代 Supabase）
如果你不想用 Supabase（费用/网络），但仍希望保留“邮箱+密码登录 + 多端同步”，可以改用 MySQL：
- 设置环境变量：`AUTH_PROVIDER=mysql`、MySQL 连接参数（`MYSQL_URL` 或 `MYSQL_HOST/USER/PASSWORD/DATABASE`）、`AUTH_JWT_SECRET`
- 初始化表结构：执行 `mysql/schema.sql`（或使用 `docker-compose.mysql.yml` 自动初始化）
- 仍使用同一套 API 路由：`/api/supabase/*`（仅为兼容旧命名）

## 上线（公网访问）
你需要两类资源：
- 一个 Supabase 项目（托管 Postgres + Auth），或自建 MySQL（本项目内置 Auth）
- 一个能跑 Node.js 的服务器/平台（VPS、Render、Railway、Fly.io 等），以及可选的域名/HTTPS

### 1) 初始化 Supabase
1. Supabase 控制台创建项目
2. 打开 SQL Editor，按顺序执行：
   - `supabase/migrations/0001_init.sql`
   - `supabase/migrations/0002_user_data.sql`
   - `supabase/migrations/0003_record_tags.sql`
   - `supabase/migrations/0004_permissions.sql`
3. 在 Project Settings -> API 拿到：
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`

### 2) 部署 Web/Server
本项目是一个 Express 服务（同时提供静态网页 + `/api/*`）。

最少配置：
- 在部署平台设置环境变量（参考 `.env.example`）：
  - `HOST=0.0.0.0`
  - `PORT=...`（平台通常会注入）
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
- 启动命令：`npm start`

### 3) 验收（前后端数据是否正确）
1. 用公网地址打开：`https://你的域名/`（或平台给的 URL）
2. 进入「我的」->「数据云同步」-> 注册/登录
3. 新建几条记录（含 tags），然后：
   - Web 端：在「历史」里能看到新记录与标签
   - Supabase 端：Database -> Table editor 查看 `public.bowel_entries` 是否新增行，且 `user_id` 为当前用户
4. 多设备验证：用同一账号在另一个浏览器/手机登录，应能看到相同记录（云端为准）
5. 离线验证：先在线打开一次页面并加载历史，然后断网刷新，应显示“离线只读”且能看到缓存的历史数据

## 可选：AI 周报润色（只上传统计摘要）
- 设置环境变量：
  - `AI_BASE_URL`（OpenAI-compatible，例如 `https://api.openai.com`）
  - `AI_API_KEY`
  - `AI_MODEL`（默认 `gpt-4o-mini`）
- AI 只接收 7 天统计摘要（频次/分布/红旗计数等），不会上传单条记录明细或备注原文。

## 相关文档
- `docs/ARCHITECTURE.md`
- `docs/SECURITY.md`
- `docs/SYNC.md`
- `docs/DEPLOYMENT.md`
- `docs/MYSQL.md`
# wlm_app

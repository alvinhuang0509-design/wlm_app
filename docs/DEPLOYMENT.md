# 部署与验收（窝了么 Web + Supabase）

目标：让你能用公网 URL 打开网页 -> 登录 -> 写入记录 -> 在 Supabase 里核对数据正确。

## 资源清单
- Supabase 项目（Auth + Postgres）
- 或：自建 MySQL（用本项目内置的 Auth + 数据表，替代 Supabase）
- 一个可部署 Node.js 的平台/服务器（Render / Railway / Fly.io / 自建 VPS）
- 可选：域名 + HTTPS（平台通常自带 HTTPS；自建 VPS 可用 Nginx + Let's Encrypt）

## 0) 原生壳（Capacitor/WebView）要点（如果你要上架）
如果你把 `public/` 打包进原生壳（离线也能打开 UI），但后端仍用本项目的 `/api/*`：
- App 侧：在打包前设置 `public/assets/config.js` 里的 `API_BASE_URL=https://你的域名`（例如 `https://app.example.com`）。
- Server 侧：设置 `CORS_ORIGINS` 允许原生壳的 Origin（逗号分隔），常见值：
  - iOS：`capacitor://localhost`（有时也会是 `ionic://localhost`）
  - Android：通常是 `http://localhost`

> 说明：如果你用“壳里直接加载线上 https 网页”的方式（不打包 `public/`），就不需要 `API_BASE_URL/CORS_ORIGINS`，但首次打开必须联网。

## 1) 初始化 Supabase
1. Supabase 控制台创建项目
2. Auth 设置（测试期推荐）：
   - Authentication -> Providers -> Email：启用
   - Authentication -> Settings：如不想收验证码，可关闭 “Confirm email”
3. SQL Editor 依次执行迁移：
   - `supabase/migrations/0001_init.sql`
   - `supabase/migrations/0002_user_data.sql`
   - `supabase/migrations/0003_record_tags.sql`
   - `supabase/migrations/0004_permissions.sql`
4. Project Settings -> API 拿到：
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`

## 2) 部署（推荐：Render）
1. 把仓库推到 GitHub（私有也可以）
2. Render -> New -> Web Service -> 选择仓库
3. 配置：
   - Build Command：`npm ci`
   - Start Command：`npm start`
   - Environment Variables：
     - `SUPABASE_URL`
     - `SUPABASE_ANON_KEY`
     - `HOST=0.0.0.0`
     - `PORT`（Render 会自动注入，无需手动填）
4. 部署完成后，Render 会给你一个公网 URL

## 3) 部署（自建 VPS 简版）
1. 服务器安装 Node.js（建议 20+）
2. 拉代码并安装依赖：
   - `npm ci`
3. 在项目根目录写 `.env`（参考 `.env.example`）
4. 启动：
   - `HOST=0.0.0.0 PORT=3000 npm start`
5. 用 Nginx 反代到 `127.0.0.1:3000`，并配置 HTTPS

## 3.1) 部署（自建 VPS：Docker/Compose）
适合你想要“打包即运行 + 可持久化 server/data” 的方式。

1. VPS 安装 Docker + Docker Compose
2. 在项目根目录准备 `.env`（参考 `.env.example`，至少填 `SUPABASE_URL/SUPABASE_ANON_KEY`）
3. 构建并启动：
   - `docker compose up -d --build`
4. 浏览器打开：
   - `http://<你的服务器IP>:3000/`

> 生产环境建议再用 Nginx/Traefik 反代并上 HTTPS，容器只监听内网端口。
>
> 健康检查：
> - `GET /healthz`：进程存活
> - `GET /readyz`：在 `AUTH_PROVIDER=mysql` 时会检查 MySQL 连通性（失败返回 503）

## 3.2) 部署（ECS：本地打包后拷贝）
适合你不想在 ECS 上 `git clone` 的方式：本地打一个压缩包上传到 ECS，再在 ECS 上解压并启动。

### 本地打包
- 建议不要把本机的 `.env` 和本地数据文件打进去（避免泄露/污染）：
  - `tar -czf wlm-web.tgz --exclude=node_modules --exclude=.env --exclude='server/data/*.json' .`

### ECS 解压与启动
1. 上传 `wlm-web.tgz` 到 ECS（例如 `/opt/wlm-web/`）
2. 解压：
   - `mkdir -p /opt/wlm-web && tar -xzf wlm-web.tgz -C /opt/wlm-web`
3. 安装依赖：
   - `cd /opt/wlm-web && npm ci --omit=dev`
4. 写入环境变量：
   - `cp .env.example .env` 然后补齐 `HOST/PORT/SUPABASE_*`（或用系统环境变量注入）
5. 启动：
   - `HOST=0.0.0.0 PORT=3000 npm start`

> 注意：如果你使用本地 JSON 存储（未启用 Supabase 或离线回落），`server/data/` 需要可写权限；建议把它放到持久化目录（例如挂载盘）并做好备份策略。

## 3.3) 部署（自建 MySQL 替代 Supabase）
适合你不想用 Supabase（费用/网络）但仍希望保留“邮箱+密码登录 + 多端同步”的方式。

要点：
- 仍然使用同一套前端与 API 路由：`/api/supabase/*`（仅为兼容旧命名），但后端改为 MySQL 存储与自建 JWT。
- 你需要设置 `AUTH_PROVIDER=mysql` + MySQL 连接参数 + `AUTH_JWT_SECRET`。
- 初始化表结构：执行 `mysql/schema.sql`（第一次建库时）。

推荐：用 Docker Compose 同机启动 MySQL（见 `docker-compose.mysql.yml`）：
- 根目录准备 `.env`（至少要有 `MYSQL_ROOT_PASSWORD` / `MYSQL_PASSWORD` / `AUTH_JWT_SECRET`）
- 启动：`docker compose -f docker-compose.yml -f docker-compose.mysql.yml up -d --build`

也可以使用你自己安装的 MySQL，只要把 `.env` 里的 `MYSQL_HOST/USER/PASSWORD/DATABASE` 配齐即可。

生产环境备份建议：
- `wlm_mysql`（MySQL 数据卷）
- `wlm_data`（本地回落 JSON 数据卷）

## 4) 验收清单（前后端数据一致）
### UI 流程
1. 打开 `https://你的公网域名/`
2. 「我的」->「数据云同步」-> 注册/登录
3. 去「记录」创建几条记录（含 tags）
4. 去「历史」确认列表与详情一致，且每条记录下方有 tags

### Supabase 核对
1. Database -> Table editor -> `public.bowel_entries`
2. 过滤当前用户：`user_id = <auth.users.id>`
3. 确认字段：
   - `occurred_at / bristol / color / note_text / flags_text`
   - `tags` 为 json 数组

### 多端一致性
- 在另一台设备/浏览器打开同一公网地址并登录同一账号，应看到相同历史记录（以云端为准）。

### 离线只读
1. 在线打开一次（确保加载过历史/趋势）
2. 断网 -> 刷新页面
3. 页面应显示“离线只读”，能看到缓存历史；所有写入操作会被阻止

> 说明：离线可打开依赖 Service Worker（PWA），需要 HTTPS（`localhost` 例外）。

## 5) API 快速自测（可选）
用浏览器打开公网 URL 登录后，打开 DevTools Console：
- `localStorage.getItem('wlm.supabase.access_token')` 应有值

也可以用 curl（把 `<TOKEN>` 换成 access_token）：
- 获取当前用户：`curl -H "Authorization: Bearer <TOKEN>" https://你的域名/api/supabase/user`
- 拉历史：`curl -H "Authorization: Bearer <TOKEN>" https://你的域名/api/history`

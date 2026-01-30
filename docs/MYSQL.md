# MySQL 替代 Supabase（自建登录 + 多端同步）

本项目默认把“云同步/登录”做成 Supabase 可选项；如果你不想用 Supabase，可以改为 `AUTH_PROVIDER=mysql`，由服务端自建 JWT + MySQL 存储。

## 你会得到什么
- 保留页面里的“登录/注册/云同步”流程（仍走 `/api/supabase/*`，仅为兼容旧命名）
- 记录/个人资料/提醒/收藏/标签 都存到 MySQL
- MySQL 不可用时：服务端仍会写入本地 JSON（`server/data/`），等 MySQL 恢复后可手动点“同步”推送

## 环境变量（`.env`）
最少需要：
- `AUTH_PROVIDER=mysql`
- `MYSQL_URL`（或 `MYSQL_HOST/PORT/USER/PASSWORD/DATABASE`）
- `AUTH_JWT_SECRET`（务必设置并长期不变）

## 表结构初始化
执行 `mysql/schema.sql`（第一次建库时）。

## 推荐：Docker Compose 同机启动 MySQL
1. 根目录准备 `.env`：
   - `MYSQL_ROOT_PASSWORD=...`
   - `MYSQL_PASSWORD=...`
   - `AUTH_JWT_SECRET=...`
2. 启动：
   - `docker compose -f docker-compose.yml -f docker-compose.mysql.yml up -d --build`

## 备份建议（生产环境）
至少备份两份数据：
- MySQL 数据卷：`wlm_mysql`
- 本地回落数据卷：`wlm_data`（对应容器内 `/app/server/data`）

在服务器上建议配合定时任务做离线备份，并定期做一次恢复演练。

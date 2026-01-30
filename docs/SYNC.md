# 同步设计（Web + Supabase）

## 同步流程
1) 登录后，在线优先读写 Supabase；本地作为缓存与离线队列（`dirty = true`）。
2) 发生离线写入/云端不可用时，记录先落本地，等待下次同步推送到 Supabase。
3) 同步时会拉取远端数据并与本地合并，冲突按 `updated_at` + `device_id` 解决，保证确定性。

## 冲突解决
- 以 `updated_at` 更大者为准。
- 若时间相同，`device_id` 字典序更大者胜出，保证确定性。

## 仅本地模式
- 用户可关闭同步；本地功能保持完整。

## 表结构
详见：
- `supabase/migrations/0001_init.sql`（记录表）
- `supabase/migrations/0002_user_data.sql`（用户资料/提醒/收藏/标签）

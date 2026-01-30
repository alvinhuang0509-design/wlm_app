# 架构说明

## 目标
- 离线优先、快速打卡、统计清晰、提醒有效、隐私安全。
- MVP 可上线，同时保留扩展空间（AI、设备互联、更多健康模块）。

## 模块划分
- UI 层：`features/*`（home/records/stats/reminders/settings）。
- 数据层：`data/db`（Drift 表与查询）、`data/repo`（领域仓库）、`data/sync`（同步编排）。
- 服务层：`services/*`（提醒、导出、AI、权限）。
- 组件层：`widgets/*`（通用 UI）。

## 数据流
1) 用户打卡 -> Repository 写入本地 DB。
2) UI 监听本地流 -> 立即刷新统计与列表。
3) 若开启同步 -> SyncService 增量推送到 Supabase，再拉取远端变更。
4) AI 报告 -> 只上传统计摘要，不上传原始明细。

## 关键设计
- 冲突解决：`updated_at` 最大者优先；相同时间用 `device_id` 作为稳定 tie-breaker。
- 加密：敏感字段（备注/红旗项等）使用 AES-GCM 应用层加密。
- 统计：在本地使用 Drift 查询 + Dart 汇总，确保离线可用。

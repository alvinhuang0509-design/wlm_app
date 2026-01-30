# 安全说明

## 本地加密
- 默认实现：应用层 AES-GCM，对敏感字段加密存储。
- 密钥保存在 `flutter_secure_storage`，首次启动生成。
- 如需 SQLCipher：可替换 `sqlite3_flutter_libs` 为 `sqlcipher_flutter_libs` 并在 DB 打开时传入密钥。

## 云端字段加密
- 备注/红旗项可选使用口令加密后上传。
- 口令仅本机保存，换机需重新输入才能解密。

## 传输安全
- 全部走 HTTPS/TLS（Supabase SDK 默认）。

## Supabase 端安全
- RLS 策略确保用户只能访问自己的数据。
- 通过 `auth.uid()` 绑定数据所有权。

## 数据删除
- App 内提供删除账号与云端数据说明。
- 具体 SQL 见 `supabase/migrations/0001_init.sql`。
- 可在 SQL Editor 执行：`select public.delete_user_data();`

# Assumptions

- Flutter 3.x (Material 3) with Riverpod for state management and Chinese UI copy.
- Local database uses SQLite via Drift; statistics are computed locally with SQL + Dart aggregations.
- Full-database SQLCipher is not enabled by default; instead, sensitive fields use app-layer AES-GCM encryption. Reason: SQLCipher Flutter integration adds native complexity; AES-GCM keeps a working MVP across iOS/Android. A swap to SQLCipher is documented in `docs/SECURITY.md`.
- Encryption key is generated on first run and stored in `flutter_secure_storage`.
- Supabase Auth uses email + password for the MVP.
- Sync conflict resolution: `updated_at` wins; if equal, `device_id` lexicographically wins to ensure deterministic merge.
- AI report uses an OpenAI-compatible HTTP endpoint; without a key, the app still runs and only shows local statistical summary.
- Notifications: Android uses WorkManager; iOS uses scheduled local notifications (background execution limits are noted in docs).
- Export supports CSV/JSON; user can exclude sensitive notes from export.
- Default locale is zh-CN; all UI strings are Chinese.

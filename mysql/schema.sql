-- MySQL schema for WLM (self-host auth + data)
-- Charset/collation: utf8mb4 recommended.

create table if not exists wlm_users (
  id char(36) not null primary key,
  email varchar(255) not null,
  password_hash varchar(255) not null,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  unique key wlm_users_email_uq (email)
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists wlm_refresh_tokens (
  id bigint not null auto_increment primary key,
  user_id char(36) not null,
  token_hash char(64) not null,
  created_at datetime(3) not null,
  expires_at datetime(3) not null,
  revoked_at datetime(3) null,
  unique key wlm_refresh_tokens_token_hash_uq (token_hash),
  key wlm_refresh_tokens_user_id_idx (user_id),
  key wlm_refresh_tokens_expires_at_idx (expires_at),
  constraint wlm_refresh_tokens_user_fk foreign key (user_id) references wlm_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists bowel_entries (
  id varchar(64) not null primary key,
  user_id char(36) not null,
  device_id varchar(64) not null,
  occurred_at datetime(3) not null,
  color varchar(32) not null,
  bristol int not null,
  pain_level int null,
  urgency_level int null,
  blood tinyint(1) not null default 0,
  note_text text null,
  flags_text text null,
  tags json not null,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  deleted_at datetime(3) null,
  key bowel_entries_user_id_idx (user_id),
  key bowel_entries_updated_at_idx (updated_at),
  constraint bowel_entries_user_fk foreign key (user_id) references wlm_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists user_profiles (
  user_id char(36) not null primary key,
  name varchar(255) not null,
  quote text not null,
  points int not null default 0,
  stats json not null,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  constraint user_profiles_user_fk foreign key (user_id) references wlm_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists user_reminders (
  user_id char(36) not null primary key,
  regular_enabled tinyint(1) not null default 1,
  times json not null,
  repeat_text varchar(32) not null,
  interval_enabled tinyint(1) not null default 0,
  interval_minutes int not null default 60,
  updated_at datetime(3) not null,
  constraint user_reminders_user_fk foreign key (user_id) references wlm_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists user_fiber_favorites (
  user_id char(36) not null primary key,
  favorites json not null,
  updated_at datetime(3) not null,
  constraint user_fiber_favorites_user_fk foreign key (user_id) references wlm_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists user_tags (
  id char(36) not null primary key,
  user_id char(36) not null,
  name varchar(255) not null,
  color varchar(64) null,
  created_at datetime(3) not null,
  updated_at datetime(3) not null,
  unique key user_tags_user_id_name_uq (user_id, name),
  key user_tags_user_id_idx (user_id),
  key user_tags_updated_at_idx (updated_at),
  constraint user_tags_user_fk foreign key (user_id) references wlm_users(id) on delete cascade
) engine=InnoDB default charset=utf8mb4 collate=utf8mb4_unicode_ci;

-- Cloudflare D1 SQL Schema for PostPulse
-- Note: PostPulse automatically executes CREATE TABLE IF NOT EXISTS on startup.
-- You can also apply this schema manually via:
--   npx wrangler d1 execute <YOUR_D1_DATABASE_NAME> --remote --file=./d1-schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'member',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  is_guest INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_credentials (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  account_label TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  encrypted_credentials_json TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_connections_user ON connections (user_id, platform, priority);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  niche TEXT NOT NULL,
  custom_instruction TEXT,
  status TEXT NOT NULL,
  source_mode TEXT NOT NULL,
  schedule_id TEXT,
  sources_json TEXT NOT NULL,
  content_json TEXT NOT NULL,
  publish_results_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_user_created ON posts (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS schedules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  niche TEXT NOT NULL,
  custom_keywords TEXT NOT NULL,
  rss_feed_url TEXT,
  custom_instruction TEXT,
  posts_per_day INTEGER NOT NULL,
  target_platforms_json TEXT NOT NULL,
  all_connected_platforms INTEGER NOT NULL DEFAULT 0,
  publish_blog_first INTEGER NOT NULL DEFAULT 1,
  append_utm_tracking INTEGER NOT NULL DEFAULT 0,
  auto_attach_free_image INTEGER NOT NULL DEFAULT 1,
  trusted_sources_only INTEGER NOT NULL DEFAULT 1,
  smart_link_url TEXT,
  smart_link_text TEXT,
  timezone TEXT,
  active_start_hour INTEGER,
  active_end_hour INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  next_run_at TEXT NOT NULL,
  recent_topics_json TEXT NOT NULL,
  total_runs INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_schedules_user ON schedules (user_id, active);

CREATE TABLE IF NOT EXISTS logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  platform TEXT NOT NULL,
  post_id TEXT,
  schedule_id TEXT,
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  http_status INTEGER,
  rate_limit_remaining INTEGER,
  rate_limit_reset_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_logs_user_created ON logs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS site_config (
  id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_gemini_keys (
  user_id TEXT PRIMARY KEY,
  encrypted_key_json TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets (email, created_at DESC);


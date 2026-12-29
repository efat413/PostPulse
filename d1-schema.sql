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

CREATE TABLE IF NOT EXISTS messaging_channels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  label TEXT NOT NULL,
  external_id TEXT NOT NULL,
  encrypted_credentials_json TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  verify_token_hash TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messaging_channels_user ON messaging_channels (user_id, platform);
CREATE INDEX IF NOT EXISTS idx_messaging_channels_ext ON messaging_channels (platform, external_id);

CREATE TABLE IF NOT EXISTS inbox_conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  external_user_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_handle TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  unread_count INTEGER NOT NULL DEFAULT 0,
  last_message_text TEXT NOT NULL,
  last_message_at TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inbox_conv_user_last ON inbox_conversations (user_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS inbox_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  direction TEXT NOT NULL,
  external_message_id TEXT,
  text TEXT NOT NULL,
  delivery_status TEXT NOT NULL,
  error_message TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inbox_msg_conv_created ON inbox_messages (conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS saved_replies (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  shortcut TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_replies_user ON saved_replies (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS custom_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT,
  caption TEXT NOT NULL,
  platform_captions_json TEXT,
  media_type TEXT NOT NULL DEFAULT 'none',
  media_url TEXT,
  link_url TEXT,
  target_connection_ids_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  scheduled_at TEXT,
  timezone TEXT,
  published_at TEXT,
  results_json TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_posts_user_sched ON custom_posts (user_id, status, scheduled_at);

CREATE TABLE IF NOT EXISTS smm_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  label TEXT NOT NULL,
  external_id TEXT NOT NULL,
  encrypted_credentials_json TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 0,
  health_status TEXT NOT NULL DEFAULT 'unverified',
  token_status TEXT NOT NULL DEFAULT 'unknown',
  token_expires_at TEXT,
  permission_status TEXT NOT NULL DEFAULT 'unknown',
  permissions_json TEXT NOT NULL,
  profile_json TEXT NOT NULL,
  metrics_json TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  last_synced_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_smm_accounts_user_plat ON smm_accounts (user_id, platform);

CREATE TABLE IF NOT EXISTS smm_comments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  post_external_id TEXT NOT NULL,
  post_title TEXT,
  external_comment_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  text TEXT NOT NULL,
  replied INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  meta_json TEXT,
  commented_at TEXT NOT NULL,
  synced_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_smm_comments_user_time ON smm_comments (user_id, commented_at DESC);

CREATE TABLE IF NOT EXISTS media_folders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_folders_user ON media_folders (user_id, name);

CREATE TABLE IF NOT EXISTS media_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  folder_id TEXT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  file_type TEXT NOT NULL DEFAULT 'image',
  mime_type TEXT,
  size_bytes INTEGER,
  width INTEGER,
  height INTEGER,
  duration_seconds REAL,
  fingerprint TEXT,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  is_product_image INTEGER NOT NULL DEFAULT 0,
  product_link_url TEXT,
  sku TEXT,
  url_status TEXT NOT NULL DEFAULT 'unchecked',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_items_user_time ON media_items (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS crm_customers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar_url TEXT,
  platform TEXT NOT NULL,
  external_user_id TEXT,
  handle TEXT,
  phone TEXT,
  email TEXT,
  category TEXT NOT NULL DEFAULT 'new',
  tags_json TEXT NOT NULL,
  notes_json TEXT NOT NULL,
  website_customer_id TEXT,
  website_customer_url TEXT,
  follow_up_at TEXT,
  follow_up_note TEXT,
  first_contact_at TEXT NOT NULL,
  last_contact_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_customers_user_cat ON crm_customers (user_id, category, last_contact_at DESC);

CREATE TABLE IF NOT EXISTS crm_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  conversation_id TEXT,
  order_code TEXT NOT NULL,
  items_summary TEXT NOT NULL,
  product_url TEXT,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BDT',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_crm_orders_user_cust ON crm_orders (user_id, customer_id, created_at DESC);


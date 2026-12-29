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

CREATE TABLE IF NOT EXISTS admin_integration_keys (
  key_name TEXT PRIMARY KEY,
  encrypted_value_json TEXT NOT NULL,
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
  category TEXT NOT NULL DEFAULT 'custom',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  variables_json TEXT NOT NULL DEFAULT '[]',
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

-- PART 09: Quick Reply Template extensions (safe metadata JSON column added via migration)
-- category, is_favorite, variables_json stored cleanly in saved_replies via ALTER TABLE migration.

-- PART 10: Team & Staff Management (reuses existing users table & auth — NO separate login system)
CREATE TABLE IF NOT EXISTS team_staff (
  id TEXT PRIMARY KEY,
  workspace_owner_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  staff_role TEXT NOT NULL DEFAULT 'agent',
  title TEXT,
  permissions_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  assigned_platforms_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_owner_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_team_staff_owner_user ON team_staff (workspace_owner_id, user_id);
CREATE INDEX IF NOT EXISTS idx_team_staff_owner ON team_staff (workspace_owner_id, active);

CREATE TABLE IF NOT EXISTS team_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  task_type TEXT NOT NULL DEFAULT 'general',
  target_type TEXT,
  target_id TEXT,
  assigned_to_user_id TEXT,
  assigned_to_name TEXT,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'open',
  due_at TEXT,
  approval_status TEXT,
  notes_json TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_team_tasks_user_status ON team_tasks (user_id, status, created_at DESC);

-- PART 13: Automation Workflows & Execution History
CREATE TABLE IF NOT EXISTS automation_workflows (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL,
  conditions_json TEXT NOT NULL,
  action_type TEXT NOT NULL,
  action_config_json TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  run_count INTEGER NOT NULL DEFAULT 0,
  last_triggered_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_automation_workflows_user ON automation_workflows (user_id, enabled);

CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  workflow_id TEXT NOT NULL,
  workflow_name TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  event_ref_id TEXT,
  status TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_user_time ON automation_runs (user_id, created_at DESC);

-- PART 14: Notification Center & Preferences
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  target_tab TEXT,
  target_id TEXT,
  dedupe_key TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications (user_id, is_read, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id TEXT PRIMARY KEY,
  prefs_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- PART 15: Campaigns & Marketing (UTM Builder & Organic Tracking)
CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  start_date TEXT,
  end_date TEXT,
  platforms_json TEXT NOT NULL,
  post_ids_json TEXT NOT NULL,
  hashtags_json TEXT NOT NULL,
  tracking_links_json TEXT NOT NULL,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  conversions_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_campaigns_user_status ON campaigns (user_id, status, created_at DESC);

-- PART 16: Workspace Settings & Security Audit Logs (append-only for staff)
CREATE TABLE IF NOT EXISTS workspace_settings (
  user_id TEXT PRIMARY KEY,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  language TEXT NOT NULL DEFAULT 'en',
  theme TEXT NOT NULL DEFAULT 'light',
  data_retention_days INTEGER NOT NULL DEFAULT 365,
  saved_filters_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_time ON audit_logs (user_id, created_at DESC);

-- PART 17: Webhook Duplicate Event Protection
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  event_key TEXT UNIQUE NOT NULL,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_time ON webhook_events (received_at DESC);

-- PART 18: Per-User Chat AI Sales Agent
CREATE TABLE IF NOT EXISTS chat_agent_configs (
  user_id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_agent_products (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  product_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_agent_products_user ON chat_agent_products (user_id, updated_at DESC);

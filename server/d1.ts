import { getEnv, syncRuntimeEnv } from './env.ts';

export interface D1StatusSnapshot {
  configured: boolean;
  connected: boolean;
  mode: 'cloudflare-d1' | 'unconfigured';
  transport: 'binding' | 'http-api' | 'none';
  databaseName: string | null;
  databaseIdHint: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface D1PreparedStatementBinding {
  bind(...values: Array<string | number | null>): {
    all<T = Record<string, unknown>>(): Promise<{
      results?: T[];
      success?: boolean;
      error?: string;
    }>;
    run?(): Promise<{ success?: boolean; error?: string }>;
  };
  all<T = Record<string, unknown>>(): Promise<{
    results?: T[];
    success?: boolean;
    error?: string;
  }>;
}

export interface D1DatabaseBinding {
  prepare(query: string): D1PreparedStatementBinding;
  batch?<T = Record<string, unknown>>(
    statements: unknown[]
  ): Promise<Array<{ results?: T[]; success?: boolean; error?: string }>>;
}

export interface D1Config {
  accountId: string;
  apiToken: string;
  databaseId: string | null;
  databaseName: string | null;
}

export interface D1QueryResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
}

let activeD1Binding: D1DatabaseBinding | null = null;
let activeBindingName = 'DB';
let resolvedDatabaseId: string | null = null;
let resolvedDatabaseKey: string | null = null;
let lastSyncedAt: string | null = null;
let lastError: string | null = null;
let schemaInitializedForDbId: string | null = null;

export function setD1Binding(db: D1DatabaseBinding | null, bindingName = 'DB'): void {
  activeD1Binding = db;
  activeBindingName = bindingName || 'DB';
}

export function syncWorkerEnv(env: Record<string, unknown>): void {
  syncRuntimeEnv(env);
}

function maskId(id: string | null): string | null {
  if (!id) return null;
  if (id.startsWith('binding:')) return id;
  if (id.length <= 8) return '••••';
  return `${id.slice(0, 6)}••••${id.slice(-4)}`;
}

export function getD1ConfigFromEnv(): D1Config {
  const accountId = getEnv('CLOUDFLARE_ACCOUNT_ID')?.trim() ?? '';
  const apiToken = getEnv('CLOUDFLARE_API_TOKEN')?.trim() ?? '';
  const databaseId = getEnv('CLOUDFLARE_D1_DATABASE_ID')?.trim() || null;
  const databaseName = getEnv('CLOUDFLARE_D1_DATABASE_NAME')?.trim() || null;

  return {
    accountId,
    apiToken,
    databaseId,
    databaseName,
  };
}

export function isD1Configured(): boolean {
  if (activeD1Binding) {
    return true;
  }
  const cfg = getD1ConfigFromEnv();
  return Boolean(cfg.accountId && cfg.apiToken && (cfg.databaseId || cfg.databaseName));
}

export function getD1StatusSnapshot(): D1StatusSnapshot {
  const cfg = getD1ConfigFromEnv();
  const hasBinding = Boolean(activeD1Binding);
  const configured = isD1Configured();
  const activeId = hasBinding
    ? `binding:${activeBindingName}`
    : cfg.databaseId || resolvedDatabaseId;

  return {
    configured,
    connected: configured && Boolean(activeId) && lastError === null,
    mode: configured ? 'cloudflare-d1' : 'unconfigured',
    transport: hasBinding ? 'binding' : configured ? 'http-api' : 'none',
    databaseName: cfg.databaseName || (hasBinding ? `D1 Binding (${activeBindingName})` : null),
    databaseIdHint: hasBinding ? `Worker Binding (${activeBindingName})` : maskId(activeId),
    lastSyncedAt,
    lastError,
  };
}

export function markD1SyncSuccess(): void {
  lastSyncedAt = new Date().toISOString();
  lastError = null;
}

export function markD1SyncError(err: unknown): void {
  lastError = err instanceof Error ? err.message : String(err);
}

async function cloudflareFetch<T>(
  path: string,
  apiToken: string,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
    signal: AbortSignal.timeout(15000),
  });

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    errors?: Array<{ code?: number; message?: string }>;
    result?: T;
  } | null;

  if (!response.ok || !payload?.success) {
    const firstMsg = payload?.errors?.[0]?.message;
    throw new Error(firstMsg || `Cloudflare D1 API returned HTTP ${response.status}`);
  }

  return payload.result as T;
}

export async function resolveD1DatabaseId(): Promise<string> {
  if (activeD1Binding) {
    return `binding:${activeBindingName}`;
  }

  const cfg = getD1ConfigFromEnv();
  if (!cfg.accountId || !cfg.apiToken) {
    throw new Error(
      'Cloudflare D1 is not configured. Attach D1 Binding "DB" in Cloudflare Settings or set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.'
    );
  }

  if (cfg.databaseId) {
    resolvedDatabaseId = cfg.databaseId;
    return cfg.databaseId;
  }

  if (!cfg.databaseName) {
    throw new Error(
      'Set CLOUDFLARE_D1_DATABASE_NAME (or CLOUDFLARE_D1_DATABASE_ID) in environment secrets.'
    );
  }

  const cacheKey = `${cfg.accountId}:${cfg.databaseName}`;
  if (resolvedDatabaseId && resolvedDatabaseKey === cacheKey) {
    return resolvedDatabaseId;
  }

  const matches = await cloudflareFetch<Array<{ uuid?: string; id?: string; name: string }>>(
    `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database?name=${encodeURIComponent(
      cfg.databaseName
    )}`,
    cfg.apiToken,
    { method: 'GET' }
  );

  const exact = Array.isArray(matches)
    ? matches.find((db) => db.name.toLowerCase() === cfg.databaseName!.toLowerCase())
    : undefined;
  const matchedUuid = exact?.uuid || exact?.id;

  if (matchedUuid) {
    resolvedDatabaseId = matchedUuid;
    resolvedDatabaseKey = cacheKey;
    return matchedUuid;
  }

  // Create the named D1 database automatically if it does not exist yet in the account
  const created = await cloudflareFetch<{ uuid?: string; id?: string; name: string }>(
    `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database`,
    cfg.apiToken,
    {
      method: 'POST',
      body: JSON.stringify({ name: cfg.databaseName }),
    }
  );

  const createdUuid = created?.uuid || created?.id;
  if (!createdUuid) {
    throw new Error(`Unable to find or create Cloudflare D1 database "${cfg.databaseName}".`);
  }

  resolvedDatabaseId = createdUuid;
  resolvedDatabaseKey = cacheKey;
  return createdUuid;
}

export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: Array<string | number | null> = []
): Promise<D1QueryResult<T>> {
  const safeParams = params.map((p) => (p === undefined ? null : p));

  if (activeD1Binding) {
    const prepared = activeD1Binding.prepare(sql);
    const statement = safeParams.length > 0 ? prepared.bind(...safeParams) : prepared;
    const outcome = await statement.all<T>();
    if (outcome?.success === false || outcome?.error) {
      throw new Error(outcome.error || 'Cloudflare D1 binding query failed.');
    }
    return {
      results: Array.isArray(outcome?.results) ? outcome.results : [],
      success: true,
    };
  }

  const cfg = getD1ConfigFromEnv();
  const databaseId = await resolveD1DatabaseId();

  const resultSets = await cloudflareFetch<
    Array<{
      results?: T[];
      success?: boolean;
    }>
  >(
    `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(
      databaseId
    )}/query`,
    cfg.apiToken,
    {
      method: 'POST',
      body: JSON.stringify({ sql, params: safeParams }),
    }
  );

  const first = Array.isArray(resultSets) ? resultSets[0] : undefined;
  return {
    results: Array.isArray(first?.results) ? first.results : [],
    success: first?.success !== false,
  };
}

export interface D1StatementInput {
  sql: string;
  params?: Array<string | number | null>;
}

export async function d1QueryMulti(
  statements: D1StatementInput[]
): Promise<Array<D1QueryResult<Record<string, unknown>>>> {
  if (statements.length === 0) return [];

  if (activeD1Binding && typeof activeD1Binding.batch === 'function') {
    const preparedStatements = statements.map((stmt) => {
      const prepared = activeD1Binding!.prepare(stmt.sql);
      const safeParams = (stmt.params ?? []).map((p) => (p === undefined ? null : p));
      return safeParams.length > 0 ? prepared.bind(...safeParams) : prepared;
    });
    const outcomes = await activeD1Binding.batch(preparedStatements);
    return outcomes.map((outcome) => {
      if (outcome?.success === false || outcome?.error) {
        throw new Error(outcome.error || 'Cloudflare D1 batch query failed.');
      }
      return {
        results: Array.isArray(outcome?.results) ? outcome.results : [],
        success: true,
      };
    });
  }

  const allParameterless = statements.every((stmt) => !stmt.params || stmt.params.length === 0);
  if (!activeD1Binding && allParameterless && statements.length > 1) {
    const cfg = getD1ConfigFromEnv();
    const databaseId = await resolveD1DatabaseId();
    const combinedSql = statements
      .map((s) => s.sql.trim().replace(/;+\s*$/, ''))
      .join('; ');
    try {
      const resultSets = await cloudflareFetch<
        Array<{
          results?: Record<string, unknown>[];
          success?: boolean;
        }>
      >(
        `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(
          databaseId
        )}/query`,
        cfg.apiToken,
        {
          method: 'POST',
          body: JSON.stringify({ sql: combinedSql, params: [] }),
        }
      );

      if (Array.isArray(resultSets) && resultSets.length === statements.length) {
        return resultSets.map((item) => ({
          results: Array.isArray(item?.results) ? item.results : [],
          success: item?.success !== false,
        }));
      }
    } catch {
      // Fall back to individual queries below if multi-statement /query is rejected
    }
  }

  return Promise.all(
    statements.map((stmt) => d1Query<Record<string, unknown>>(stmt.sql, stmt.params ?? []))
  );
}

export async function d1Batch(statements: D1StatementInput[]): Promise<void> {
  if (statements.length === 0) return;

  if (activeD1Binding && typeof activeD1Binding.batch === 'function') {
    const preparedStatements = statements.map((stmt) => {
      const prepared = activeD1Binding!.prepare(stmt.sql);
      const safeParams = (stmt.params ?? []).map((p) => (p === undefined ? null : p));
      return safeParams.length > 0 ? prepared.bind(...safeParams) : prepared;
    });
    const outcomes = await activeD1Binding.batch(preparedStatements);
    for (const outcome of outcomes) {
      if (outcome?.success === false || outcome?.error) {
        throw new Error(outcome.error || 'Cloudflare D1 batch execution failed.');
      }
    }
    return;
  }

  // Over D1 HTTP API, pack consecutive parameterless statements into single /query requests
  let idx = 0;
  while (idx < statements.length) {
    const cur = statements[idx];
    if (!cur.params || cur.params.length === 0) {
      const group: string[] = [];
      while (
        idx < statements.length &&
        (!statements[idx].params || statements[idx].params!.length === 0)
      ) {
        group.push(statements[idx].sql.trim().replace(/;+\s*$/, ''));
        idx += 1;
      }
      if (group.length > 1) {
        try {
          await d1Query(group.join('; '), []);
          continue;
        } catch {
          for (const singleSql of group) {
            await d1Query(singleSql, []);
          }
          continue;
        }
      }
      await d1Query(group[0], []);
      continue;
    }

    await d1Query(cur.sql, cur.params);
    idx += 1;
  }
}

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'member',
    approval_status TEXT NOT NULL DEFAULT 'pending',
    is_guest INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_credentials (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    claimed_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS connections (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_connections_user ON connections (user_id, platform, priority)`,
  `CREATE TABLE IF NOT EXISTS posts (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_posts_user_created ON posts (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS schedules (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_schedules_user ON schedules (user_id, active)`,
  `CREATE TABLE IF NOT EXISTS logs (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_logs_user_created ON logs (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS site_config (
    id TEXT PRIMARY KEY,
    config_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_gemini_keys (
    user_id TEXT PRIMARY KEY,
    encrypted_key_json TEXT NOT NULL,
    masked_hint TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_integration_keys (
    key_name TEXT PRIMARY KEY,
    encrypted_value_json TEXT NOT NULL,
    masked_hint TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets (email, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS messaging_channels (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messaging_channels_user ON messaging_channels (user_id, platform)`,
  `CREATE INDEX IF NOT EXISTS idx_messaging_channels_ext ON messaging_channels (platform, external_id)`,
  `CREATE TABLE IF NOT EXISTS inbox_conversations (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_inbox_conv_user_last ON inbox_conversations (user_id, last_message_at DESC)`,
  `CREATE TABLE IF NOT EXISTS inbox_messages (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_inbox_msg_conv_created ON inbox_messages (conversation_id, created_at ASC)`,
  `CREATE TABLE IF NOT EXISTS saved_replies (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_saved_replies_user ON saved_replies (user_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS custom_posts (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_custom_posts_user_sched ON custom_posts (user_id, status, scheduled_at)`,
  `CREATE TABLE IF NOT EXISTS smm_accounts (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_smm_accounts_user_plat ON smm_accounts (user_id, platform)`,
  `CREATE TABLE IF NOT EXISTS smm_comments (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_smm_comments_user_time ON smm_comments (user_id, commented_at DESC)`,
  `CREATE TABLE IF NOT EXISTS media_folders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_media_folders_user ON media_folders (user_id, name)`,
  `CREATE TABLE IF NOT EXISTS media_items (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_media_items_user_time ON media_items (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS crm_customers (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_crm_customers_user_cat ON crm_customers (user_id, category, last_contact_at DESC)`,
  `CREATE TABLE IF NOT EXISTS crm_orders (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_crm_orders_user_cust ON crm_orders (user_id, customer_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS team_staff (
    id TEXT PRIMARY KEY,
    workspace_owner_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    staff_role TEXT NOT NULL DEFAULT 'agent',
    title TEXT,
    permissions_json TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    assigned_platforms_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_team_staff_owner_user ON team_staff (workspace_owner_id, user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_team_staff_owner ON team_staff (workspace_owner_id, active)`,
  `CREATE TABLE IF NOT EXISTS team_tasks (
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
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_team_tasks_user_status ON team_tasks (user_id, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS automation_workflows (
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
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_automation_workflows_user ON automation_workflows (user_id, enabled)`,
  `CREATE TABLE IF NOT EXISTS automation_runs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    workflow_id TEXT NOT NULL,
    workflow_name TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    event_ref_id TEXT,
    status TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_automation_runs_user_time ON automation_runs (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS notifications (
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
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications (user_id, is_read, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY,
    prefs_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS campaigns (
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
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_campaigns_user_status ON campaigns (user_id, status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS workspace_settings (
    user_id TEXT PRIMARY KEY,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    language TEXT NOT NULL DEFAULT 'en',
    theme TEXT NOT NULL DEFAULT 'light',
    data_retention_days INTEGER NOT NULL DEFAULT 365,
    saved_filters_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_user_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    details TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_user_time ON audit_logs (user_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS webhook_events (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    event_key TEXT UNIQUE NOT NULL,
    received_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_webhook_events_time ON webhook_events (received_at DESC)`,
  `CREATE TABLE IF NOT EXISTS chat_agent_configs (
    user_id TEXT PRIMARY KEY,
    config_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chat_agent_products (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    product_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_agent_products_user ON chat_agent_products (user_id, updated_at DESC)`,
];

export async function ensureD1Schema(): Promise<void> {
  const databaseId = await resolveD1DatabaseId();
  if (schemaInitializedForDbId === databaseId) {
    return;
  }

  let tablesAlreadyExist = false;
  let colNames: Set<string> | null = null;
  try {
    const [existingTables, scheduleCols, convCols, msgCols, commentCols, customPostCols, savedReplyCols] = await d1QueryMulti([
      {
        sql: `SELECT name FROM sqlite_master
         WHERE type = 'table'
           AND name IN ('users', 'admin_credentials', 'connections', 'posts', 'schedules', 'logs', 'site_config', 'user_gemini_keys', 'admin_integration_keys', 'password_resets', 'messaging_channels', 'inbox_conversations', 'inbox_messages', 'saved_replies', 'custom_posts', 'smm_accounts', 'smm_comments', 'media_folders', 'media_items', 'crm_customers', 'crm_orders', 'team_staff', 'team_tasks', 'automation_workflows', 'automation_runs', 'notifications', 'notification_preferences', 'campaigns', 'workspace_settings', 'audit_logs', 'webhook_events', 'chat_agent_configs', 'chat_agent_products')`,
        params: [],
      },
      { sql: 'PRAGMA table_info(schedules)', params: [] },
      { sql: 'PRAGMA table_info(inbox_conversations)', params: [] },
      { sql: 'PRAGMA table_info(inbox_messages)', params: [] },
      { sql: 'PRAGMA table_info(smm_comments)', params: [] },
      { sql: 'PRAGMA table_info(custom_posts)', params: [] },
      { sql: 'PRAGMA table_info(saved_replies)', params: [] },
    ]);
    if (existingTables.results.length >= 33) {
      tablesAlreadyExist = true;
    }
    const readCols = (res: { results: Record<string, unknown>[] }) =>
      new Set(
        res.results
          .map((col) => (typeof col.name === 'string' ? col.name : ''))
          .filter(Boolean)
      );
    if (scheduleCols.results.length > 0) {
      colNames = readCols(scheduleCols);
    }
    const extraAlters: D1StatementInput[] = [];
    if (convCols.results.length > 0 && !readCols(convCols).has('meta_json')) {
      extraAlters.push({ sql: 'ALTER TABLE inbox_conversations ADD COLUMN meta_json TEXT', params: [] });
    }
    if (msgCols.results.length > 0 && !readCols(msgCols).has('meta_json')) {
      extraAlters.push({ sql: 'ALTER TABLE inbox_messages ADD COLUMN meta_json TEXT', params: [] });
    }
    if (commentCols.results.length > 0 && !readCols(commentCols).has('meta_json')) {
      extraAlters.push({ sql: 'ALTER TABLE smm_comments ADD COLUMN meta_json TEXT', params: [] });
    }
    if (customPostCols.results.length > 0 && !readCols(customPostCols).has('meta_json')) {
      extraAlters.push({ sql: 'ALTER TABLE custom_posts ADD COLUMN meta_json TEXT', params: [] });
    }
    if (savedReplyCols.results.length > 0) {
      const srCols = readCols(savedReplyCols);
      if (!srCols.has('category')) {
        extraAlters.push({ sql: "ALTER TABLE saved_replies ADD COLUMN category TEXT NOT NULL DEFAULT 'custom'", params: [] });
      }
      if (!srCols.has('is_favorite')) {
        extraAlters.push({ sql: 'ALTER TABLE saved_replies ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0', params: [] });
      }
      if (!srCols.has('variables_json')) {
        extraAlters.push({ sql: "ALTER TABLE saved_replies ADD COLUMN variables_json TEXT NOT NULL DEFAULT '[]'", params: [] });
      }
    }
    if (extraAlters.length > 0) {
      try {
        await d1Batch(extraAlters);
      } catch (err) {
        console.warn('D1 extra column batch migration failed, retrying individually:', err);
        for (const alter of extraAlters) {
          try {
            await d1Query(alter.sql, alter.params ?? []);
          } catch (singleErr) {
            const msg = singleErr instanceof Error ? singleErr.message : String(singleErr);
            if (!/duplicate column/i.test(msg)) {
              console.error(`D1 migration failed for "${alter.sql}":`, singleErr);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('D1 table inspection failed, proceeding with full schema init:', err);
  }

  if (!tablesAlreadyExist) {
    await d1Batch(SCHEMA_STATEMENTS.map((sql) => ({ sql, params: [] })));
    schemaInitializedForDbId = databaseId;
    return;
  }

  try {
    if (!colNames) {
      const scheduleCols = await d1Query<{ name: string }>('PRAGMA table_info(schedules)', []);
      colNames = new Set(scheduleCols.results.map((col) => col.name));
    }

    const alterColumns: Array<[string, string]> = [
      [
        'all_connected_platforms',
        'ALTER TABLE schedules ADD COLUMN all_connected_platforms INTEGER NOT NULL DEFAULT 0',
      ],
      ['smart_link_url', 'ALTER TABLE schedules ADD COLUMN smart_link_url TEXT'],
      ['smart_link_text', 'ALTER TABLE schedules ADD COLUMN smart_link_text TEXT'],
      ['timezone', 'ALTER TABLE schedules ADD COLUMN timezone TEXT'],
      ['active_start_hour', 'ALTER TABLE schedules ADD COLUMN active_start_hour INTEGER'],
      ['active_end_hour', 'ALTER TABLE schedules ADD COLUMN active_end_hour INTEGER'],
      ['rss_feed_url', 'ALTER TABLE schedules ADD COLUMN rss_feed_url TEXT'],
      [
        'append_utm_tracking',
        'ALTER TABLE schedules ADD COLUMN append_utm_tracking INTEGER NOT NULL DEFAULT 0',
      ],
      [
        'trusted_sources_only',
        'ALTER TABLE schedules ADD COLUMN trusted_sources_only INTEGER NOT NULL DEFAULT 1',
      ],
    ];

    const missingAlters = alterColumns
      .filter(([colName]) => !colNames!.has(colName))
      .map(([, sql]) => ({ sql, params: [] as Array<string | number | null> }));

    if (missingAlters.length > 0) {
      await d1Batch(missingAlters);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/duplicate column/i.test(msg)) {
      throw err;
    }
  }

  schemaInitializedForDbId = databaseId;
}

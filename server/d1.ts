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
  batch?(statements: unknown[]): Promise<Array<{ success?: boolean; error?: string }>>;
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

  for (const stmt of statements) {
    await d1Query(stmt.sql, stmt.params ?? []);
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
];

export async function ensureD1Schema(): Promise<void> {
  const databaseId = await resolveD1DatabaseId();
  if (schemaInitializedForDbId === databaseId) {
    return;
  }

  let tablesAlreadyExist = false;
  try {
    const existingTables = await d1Query<{ name: string }>(
      `SELECT name FROM sqlite_master
       WHERE type = 'table'
         AND name IN ('users', 'admin_credentials', 'connections', 'posts', 'schedules', 'logs', 'site_config', 'user_gemini_keys', 'password_resets')`,
      []
    );
    if (existingTables.results.length >= 9) {
      tablesAlreadyExist = true;
    }
  } catch {
    // Fall back to full schema initialization if sqlite_master check is unavailable
  }

  if (!tablesAlreadyExist) {
    await d1Batch(SCHEMA_STATEMENTS.map((sql) => ({ sql, params: [] })));
  }

  try {
    const scheduleCols = await d1Query<{ name: string }>('PRAGMA table_info(schedules)', []);
    const colNames = new Set(scheduleCols.results.map((col) => col.name));
    if (!colNames.has('all_connected_platforms')) {
      await d1Query(
        'ALTER TABLE schedules ADD COLUMN all_connected_platforms INTEGER NOT NULL DEFAULT 0',
        []
      );
    }
    if (!colNames.has('smart_link_url')) {
      await d1Query('ALTER TABLE schedules ADD COLUMN smart_link_url TEXT', []);
    }
    if (!colNames.has('smart_link_text')) {
      await d1Query('ALTER TABLE schedules ADD COLUMN smart_link_text TEXT', []);
    }
    if (!colNames.has('timezone')) {
      await d1Query('ALTER TABLE schedules ADD COLUMN timezone TEXT', []);
    }
    if (!colNames.has('active_start_hour')) {
      await d1Query('ALTER TABLE schedules ADD COLUMN active_start_hour INTEGER', []);
    }
    if (!colNames.has('active_end_hour')) {
      await d1Query('ALTER TABLE schedules ADD COLUMN active_end_hour INTEGER', []);
    }
    if (!colNames.has('rss_feed_url')) {
      await d1Query('ALTER TABLE schedules ADD COLUMN rss_feed_url TEXT', []);
    }
    if (!colNames.has('append_utm_tracking')) {
      await d1Query(
        'ALTER TABLE schedules ADD COLUMN append_utm_tracking INTEGER NOT NULL DEFAULT 0',
        []
      );
    }
    if (!colNames.has('trusted_sources_only')) {
      await d1Query(
        'ALTER TABLE schedules ADD COLUMN trusted_sources_only INTEGER NOT NULL DEFAULT 1',
        []
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/duplicate column/i.test(msg)) {
      throw err;
    }
  }

  schemaInitializedForDbId = databaseId;
}

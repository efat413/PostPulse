import type { IntegrationKeyMeta, IntegrationKeyName } from '../src/types.ts';
import {
  decryptCredentials,
  encryptCredentials,
  maskSecret,
  type EncryptedPayload,
} from './crypto.ts';
import { d1Query, ensureD1Schema, isD1Configured } from './d1.ts';
import { getEnv } from './env.ts';

export interface IntegrationKeySpec {
  keyName: IntegrationKeyName;
  label: string;
  description: string;
  placeholder: string;
  isEmail?: boolean;
}

export const INTEGRATION_KEY_SPECS: IntegrationKeySpec[] = [
  {
    keyName: 'META_APP_SECRET',
    label: 'Meta App Secret',
    description: 'Verifies incoming X-Hub-Signature-256 HMAC signatures from Meta webhooks (Facebook & Instagram).',
    placeholder: 'Paste Meta App Secret...',
  },
  {
    keyName: 'META_WEBHOOK_VERIFY_TOKEN',
    label: 'Meta Webhook Verify Token',
    description: 'Shared verification token matched during Meta webhook subscription challenges (GET /api/webhooks/meta).',
    placeholder: 'Paste or create a random verify token...',
  },
  {
    keyName: 'PIXABAY_API_KEY',
    label: 'Pixabay API Key',
    description: 'Optional stock photo API key used for automatic article featured images.',
    placeholder: 'Paste Pixabay API key...',
  },
  {
    keyName: 'PEXELS_API_KEY',
    label: 'Pexels API Key',
    description: 'Optional stock photo API key used for automatic article featured images.',
    placeholder: 'Paste Pexels API key...',
  },
  {
    keyName: 'RESEND_API_KEY',
    label: 'Resend API Key',
    description: 'Optional email API key for sending member password reset codes.',
    placeholder: 're_...',
  },
  {
    keyName: 'RESEND_FROM_EMAIL',
    label: 'Resend From Email',
    description: 'Sender email address for password reset emails (must be verified in Resend).',
    placeholder: 'noreply@yourdomain.com',
    isEmail: true,
  },
];

const ALLOWED_KEY_NAMES = new Set<IntegrationKeyName>(
  INTEGRATION_KEY_SPECS.map((s) => s.keyName)
);

interface StoredIntegrationKeyRow {
  encryptedValue: EncryptedPayload;
  maskedHint: string;
  updatedAt: string;
}

const CACHE_TTL_MS = 15_000;
let memoryCache = new Map<IntegrationKeyName, StoredIntegrationKeyRow>();
let lastLoadedAt = 0;

function safeParseEncryptedPayload(raw: string): EncryptedPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<EncryptedPayload>;
    if (
      parsed &&
      typeof parsed.iv === 'string' &&
      typeof parsed.tag === 'string' &&
      typeof parsed.ciphertext === 'string'
    ) {
      return {
        iv: parsed.iv,
        tag: parsed.tag,
        ciphertext: parsed.ciphertext,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidIntegrationKeyName(name: string): name is IntegrationKeyName {
  return ALLOWED_KEY_NAMES.has(name as IntegrationKeyName);
}

export function sanitizeIntegrationKeyValue(
  keyName: IntegrationKeyName,
  rawValue: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof rawValue !== 'string') {
    return { ok: false, error: 'Key value must be a non-empty string.' };
  }
  const cleaned = rawValue.replace(/[\r\n]/g, '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Key value cannot be empty.' };
  }
  if (cleaned.length > 512) {
    return { ok: false, error: 'Key value is too long (max 512 characters).' };
  }
  if (keyName === 'RESEND_FROM_EMAIL') {
    const emailPart = cleaned.includes('<') && cleaned.includes('>')
      ? cleaned.slice(cleaned.indexOf('<') + 1, cleaned.indexOf('>')).trim()
      : cleaned;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailPart)) {
      return { ok: false, error: 'Enter a valid sender email address (e.g. noreply@yourdomain.com).' };
    }
  }
  return { ok: true, value: cleaned };
}

export async function ensureIntegrationKeysLoaded(force = false): Promise<void> {
  if (!isD1Configured()) {
    lastLoadedAt = Date.now();
    return;
  }
  if (!force && lastLoadedAt > 0 && Date.now() - lastLoadedAt < CACHE_TTL_MS) {
    return;
  }
  try {
    await ensureD1Schema();
    const res = (await d1Query(
      'SELECT key_name, encrypted_value_json, masked_hint, updated_at FROM admin_integration_keys',
      []
    )) as {
      results?: Array<{
        key_name: string;
        encrypted_value_json: string;
        masked_hint: string;
        updated_at: string;
      }>;
    };
    const nextMap = new Map<IntegrationKeyName, StoredIntegrationKeyRow>();
    for (const row of res.results ?? []) {
      if (!isValidIntegrationKeyName(row.key_name)) continue;
      const payload = safeParseEncryptedPayload(row.encrypted_value_json);
      if (!payload) continue;
      nextMap.set(row.key_name, {
        encryptedValue: payload,
        maskedHint: row.masked_hint || '••••',
        updatedAt: row.updated_at || new Date().toISOString(),
      });
    }
    memoryCache = nextMap;
    lastLoadedAt = Date.now();
  } catch (err) {
    console.warn(
      '[integration-keys] Failed to hydrate keys from D1:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

export function resolveIntegrationKey(keyName: IntegrationKeyName): string {
  const cached = memoryCache.get(keyName);
  if (cached) {
    const decrypted = decryptCredentials(cached.encryptedValue);
    const val = decrypted?.value?.trim();
    if (val) return val;
  }
  return getEnv(keyName)?.trim() || '';
}

export async function resolveIntegrationKeyAsync(keyName: IntegrationKeyName): Promise<string> {
  await ensureIntegrationKeysLoaded();
  return resolveIntegrationKey(keyName);
}

function buildMetaList(): IntegrationKeyMeta[] {
  return INTEGRATION_KEY_SPECS.map((spec) => {
    const stored = memoryCache.get(spec.keyName);
    if (stored) {
      const decryptionAvailable = decryptCredentials(stored.encryptedValue) !== null;
      return {
        keyName: spec.keyName,
        label: spec.label,
        description: spec.description,
        placeholder: spec.placeholder,
        isEmail: Boolean(spec.isEmail),
        configured: true,
        source: 'database',
        maskedHint: stored.maskedHint,
        decryptionAvailable,
        updatedAt: stored.updatedAt,
      };
    }
    const envValue = getEnv(spec.keyName)?.trim() || '';
    if (envValue) {
      return {
        keyName: spec.keyName,
        label: spec.label,
        description: spec.description,
        placeholder: spec.placeholder,
        isEmail: Boolean(spec.isEmail),
        configured: true,
        source: 'env',
        maskedHint: spec.isEmail ? envValue : maskSecret(envValue),
        decryptionAvailable: true,
        updatedAt: null,
      };
    }
    return {
      keyName: spec.keyName,
      label: spec.label,
      description: spec.description,
      placeholder: spec.placeholder,
      isEmail: Boolean(spec.isEmail),
      configured: false,
      source: 'unset',
      maskedHint: null,
      decryptionAvailable: true,
      updatedAt: null,
    };
  });
}

export async function listIntegrationKeysMetaAsync(): Promise<{
  keys: IntegrationKeyMeta[];
  d1Backed: boolean;
}> {
  await ensureIntegrationKeysLoaded(true);
  return {
    keys: buildMetaList(),
    d1Backed: isD1Configured(),
  };
}

export async function saveIntegrationKey(
  keyName: IntegrationKeyName,
  cleanValue: string
): Promise<{ keys: IntegrationKeyMeta[]; d1Backed: boolean }> {
  const encryptedValue = encryptCredentials({ value: cleanValue });
  const isEmail = keyName === 'RESEND_FROM_EMAIL';
  const maskedHint = isEmail ? cleanValue : maskSecret(cleanValue);
  const updatedAt = new Date().toISOString();

  if (isD1Configured()) {
    await ensureD1Schema();
    await d1Query(
      `INSERT OR REPLACE INTO admin_integration_keys (key_name, encrypted_value_json, masked_hint, updated_at)
       VALUES (?, ?, ?, ?)`,
      [keyName, JSON.stringify(encryptedValue), maskedHint, updatedAt]
    );
  }

  memoryCache.set(keyName, {
    encryptedValue,
    maskedHint,
    updatedAt,
  });
  lastLoadedAt = Date.now();

  return {
    keys: buildMetaList(),
    d1Backed: isD1Configured(),
  };
}

export async function deleteIntegrationKey(
  keyName: IntegrationKeyName
): Promise<{ keys: IntegrationKeyMeta[]; d1Backed: boolean }> {
  if (isD1Configured()) {
    await ensureD1Schema();
    await d1Query('DELETE FROM admin_integration_keys WHERE key_name = ?', [keyName]);
  }

  memoryCache.delete(keyName);
  lastLoadedAt = Date.now();

  return {
    keys: buildMetaList(),
    d1Backed: isD1Configured(),
  };
}

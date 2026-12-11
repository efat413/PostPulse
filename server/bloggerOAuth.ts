import crypto from 'node:crypto';
import { getSessionSigningKey } from './auth.ts';
import { getEnv } from './env.ts';

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const START_TOKEN_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_REPLAY_ENTRIES = 1000;
const BLOGGER_OAUTH_SCOPE =
  'https://www.googleapis.com/auth/blogger https://www.googleapis.com/auth/userinfo.email';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

const globalOAuthCache = globalThis as typeof globalThis & {
  __postpulseUsedBloggerOAuthJtis?: Map<string, number>;
  __postpulseUsedBloggerStartJtis?: Map<string, number>;
};

const usedStateJtis = (globalOAuthCache.__postpulseUsedBloggerOAuthJtis ??= new Map());
const usedStartJtis = (globalOAuthCache.__postpulseUsedBloggerStartJtis ??= new Map());

export interface BloggerOAuthStartPayload {
  v: 1;
  uid: string;
  jti: string;
  redirectUri: string;
  openerOrigin?: string;
  accountLabel?: string;
  customBlogId?: string;
  reconnectId?: string;
  exp: number;
}

export interface BloggerOAuthStatePayload {
  v: 1;
  uid: string;
  jti: string;
  nonceHash: string;
  redirectUri: string;
  openerOrigin?: string;
  accountLabel?: string;
  customBlogId?: string;
  reconnectId?: string;
  exp: number;
}

export interface DiscoveredBloggerBlog {
  id: string;
  name: string;
  url: string;
  status?: string;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getBloggerOAuthConfig(): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
} {
  const clientId = getEnv('GOOGLE_CLIENT_ID')?.trim() || '';
  const clientSecret = getEnv('GOOGLE_CLIENT_SECRET')?.trim() || '';
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

function normalizeOrigin(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveBloggerOAuthRedirectUri(request: Request): string {
  const appUrlOrigin = normalizeOrigin(getEnv('APP_URL'));
  if (appUrlOrigin) {
    return `${appUrlOrigin}/auth/callback`;
  }

  const reqUrl = new URL(request.url);
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : reqUrl.protocol.replace(':', '') || 'https';
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host') ||
    reqUrl.host;

  const derivedOrigin = normalizeOrigin(`${proto}://${host}`) ?? reqUrl.origin;
  return `${derivedOrigin}/auth/callback`;
}

export function isSecureCookieRequest(request: Request): boolean {
  const appUrl = getEnv('APP_URL')?.trim();
  if (appUrl?.startsWith('https://')) return true;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwardedProto === 'https') return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildOAuthStateCookieHeader(
  nonce: string,
  maxAgeSeconds: number,
  request: Request
): string {
  const secure = isSecureCookieRequest(request);
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(nonce)}`,
    'Path=/auth/callback',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    secure ? 'Secure' : '',
    'SameSite=Lax',
  ].filter(Boolean);
  return parts.join('; ');
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const segments = cookieHeader.split(';');
  for (const segment of segments) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = segment.slice(0, eqIndex).trim();
    if (key !== name) continue;
    const rawVal = segment.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return undefined;
}

export function createSignedBloggerOAuthStartToken(params: {
  userId: string;
  redirectUri: string;
  openerOrigin?: string;
  accountLabel?: string;
  customBlogId?: string;
  reconnectId?: string;
}): string {
  const jti = crypto.randomBytes(16).toString('hex');
  const safeOpenerOrigin = normalizeOrigin(params.openerOrigin) ?? undefined;
  const payload: BloggerOAuthStartPayload = {
    v: 1,
    uid: params.userId,
    jti,
    redirectUri: params.redirectUri,
    openerOrigin: safeOpenerOrigin,
    accountLabel: params.accountLabel?.trim() ? params.accountLabel.trim().slice(0, 80) : undefined,
    customBlogId: params.customBlogId?.trim() ? params.customBlogId.trim().slice(0, 128) : undefined,
    reconnectId: params.reconnectId?.trim() ? params.reconnectId.trim().slice(0, 128) : undefined,
    exp: Date.now() + START_TOKEN_TTL_MS,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(`blogger_oauth_start:${encoded}`)
    .digest('base64url');

  return `${encoded}.${sig}`;
}

export function verifySignedBloggerOAuthStartToken(
  token: string | undefined
): BloggerOAuthStartPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(`blogger_oauth_start:${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedSigBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedSigBuf)
  ) {
    return null;
  }

  let payload: BloggerOAuthStartPayload;
  try {
    payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as BloggerOAuthStartPayload;
  } catch {
    return null;
  }

  if (
    payload.v !== 1 ||
    !payload.uid ||
    !payload.jti ||
    !payload.redirectUri ||
    !payload.exp ||
    payload.exp <= Date.now()
  ) {
    return null;
  }

  const now = Date.now();
  for (const [k, exp] of usedStartJtis.entries()) {
    if (exp <= now) usedStartJtis.delete(k);
  }
  if (usedStartJtis.has(payload.jti)) {
    return null;
  }
  while (usedStartJtis.size >= MAX_REPLAY_ENTRIES) {
    const oldest = usedStartJtis.keys().next().value;
    if (!oldest) break;
    usedStartJtis.delete(oldest);
  }
  usedStartJtis.set(payload.jti, payload.exp);

  return payload;
}

export function createSignedBloggerOAuthState(params: {
  userId: string;
  redirectUri: string;
  openerOrigin?: string;
  accountLabel?: string;
  customBlogId?: string;
  reconnectId?: string;
}): { state: string; nonce: string } {
  const nonce = crypto.randomBytes(32).toString('hex');
  const jti = crypto.randomBytes(16).toString('hex');
  const safeOpenerOrigin = normalizeOrigin(params.openerOrigin) ?? undefined;
  const payload: BloggerOAuthStatePayload = {
    v: 1,
    uid: params.userId,
    jti,
    nonceHash: sha256Hex(nonce),
    redirectUri: params.redirectUri,
    openerOrigin: safeOpenerOrigin,
    accountLabel: params.accountLabel?.trim() ? params.accountLabel.trim().slice(0, 80) : undefined,
    customBlogId: params.customBlogId?.trim() ? params.customBlogId.trim().slice(0, 128) : undefined,
    reconnectId: params.reconnectId?.trim() ? params.reconnectId.trim().slice(0, 128) : undefined,
    exp: Date.now() + STATE_TTL_MS,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(`blogger_oauth:${encoded}`)
    .digest('base64url');

  return {
    state: `${encoded}.${sig}`,
    nonce,
  };
}

export function verifySignedBloggerOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): BloggerOAuthStatePayload | null {
  if (!incomingState || !cookieNonce) return null;
  const parts = incomingState.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(`blogger_oauth:${encoded}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedSigBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedSigBuf)
  ) {
    return null;
  }

  let payload: BloggerOAuthStatePayload;
  try {
    payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as BloggerOAuthStatePayload;
  } catch {
    return null;
  }

  if (
    payload.v !== 1 ||
    !payload.uid ||
    !payload.jti ||
    !payload.nonceHash ||
    !payload.redirectUri ||
    !payload.exp ||
    payload.exp <= Date.now()
  ) {
    return null;
  }

  const expectedNonceHashBuf = Buffer.from(payload.nonceHash, 'utf8');
  const actualNonceHashBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedNonceHashBuf.length !== actualNonceHashBuf.length ||
    !crypto.timingSafeEqual(expectedNonceHashBuf, actualNonceHashBuf)
  ) {
    return null;
  }

  // Single-isolate replay protection (also remains stateless across edge isolates via HMAC + cookie binding)
  const now = Date.now();
  for (const [k, exp] of usedStateJtis.entries()) {
    if (exp <= now) usedStateJtis.delete(k);
  }
  if (usedStateJtis.has(payload.jti)) {
    return null;
  }
  while (usedStateJtis.size >= MAX_REPLAY_ENTRIES) {
    const oldest = usedStateJtis.keys().next().value;
    if (!oldest) break;
    usedStateJtis.delete(oldest);
  }
  usedStateJtis.set(payload.jti, payload.exp);

  return payload;
}

export function buildBloggerGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const qs = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: BLOGGER_OAUTH_SCOPE,
    access_type: 'offline',
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
    state: params.state,
  });
  return `${GOOGLE_AUTH_URL}?${qs.toString()}`;
}

export async function exchangeBloggerOAuthCode(params: {
  code: string;
  redirectUri: string;
}): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}> {
  const { clientId, clientSecret, configured } = getBloggerOAuthConfig();
  if (!configured) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured.');
  }

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || `Google OAuth token exchange failed (HTTP ${resp.status}).`
    );
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 3600,
  };
}

export async function refreshBloggerAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresIn: number;
}> {
  const { clientId, clientSecret, configured } = getBloggerOAuthConfig();
  if (!configured) {
    throw new Error(
      'Cannot auto-refresh Blogger token: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing in environment secrets.'
    );
  }

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(
      data.error_description ||
        data.error ||
        `Google OAuth token refresh failed (HTTP ${resp.status}). Reconnect Blogger with Google.`
    );
  }

  return {
    accessToken: data.access_token,
    expiresIn: typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 3600,
  };
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const resp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return undefined;
    const data = (await resp.json().catch(() => ({}))) as { email?: string };
    return typeof data.email === 'string' && data.email.trim() ? data.email.trim() : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchUserBloggerBlogs(params: {
  accessToken: string;
  customBlogId?: string;
}): Promise<DiscoveredBloggerBlog[]> {
  const listRes = await fetch('https://www.googleapis.com/blogger/v3/users/self/blogs', {
    headers: { Authorization: `Bearer ${params.accessToken}` },
    signal: AbortSignal.timeout(15000),
  });

  const listData = (await listRes.json().catch(() => ({}))) as {
    items?: Array<{ id?: string; name?: string; url?: string; status?: string }>;
    error?: { message?: string };
  };

  if (!listRes.ok) {
    throw new Error(
      listData.error?.message || `Failed to load Blogger blogs from Google (HTTP ${listRes.status}).`
    );
  }

  const discovered: DiscoveredBloggerBlog[] = (listData.items ?? [])
    .filter((b) => typeof b.id === 'string' && b.id.trim().length > 0)
    .map((b) => ({
      id: String(b.id).trim(),
      name: (b.name || `Blogger ${b.id}`).trim(),
      url: (b.url || '').trim(),
      status: b.status,
    }));

  const targetBlogId = params.customBlogId?.trim();
  if (targetBlogId) {
    const matched = discovered.find((b) => b.id === targetBlogId);
    if (matched) return [matched];

    const singleRes = await fetch(
      `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(targetBlogId)}`,
      {
        headers: { Authorization: `Bearer ${params.accessToken}` },
        signal: AbortSignal.timeout(12000),
      }
    );
    const singleData = (await singleRes.json().catch(() => ({}))) as {
      id?: string;
      name?: string;
      url?: string;
      status?: string;
      error?: { message?: string };
    };
    if (!singleRes.ok || !singleData.id) {
      throw new Error(
        singleData.error?.message ||
          `Blog ID "${targetBlogId}" is not accessible by this Google account.`
      );
    }
    return [
      {
        id: String(singleData.id).trim(),
        name: (singleData.name || `Blogger ${singleData.id}`).trim(),
        url: (singleData.url || '').trim(),
        status: singleData.status,
      },
    ];
  }

  const liveBlogs = discovered.filter((b) => !b.status || b.status === 'LIVE');
  return liveBlogs.length > 0 ? liveBlogs : discovered;
}

export function renderBloggerOAuthCallbackHtml(params: {
  ok: boolean;
  error?: string;
  connectedCount?: number;
  blogNames?: string[];
  openerOrigin?: string;
}): string {
  const payload = params.ok
    ? {
        type: 'BLOGGER_OAUTH_SUCCESS',
        connectedCount: params.connectedCount ?? 1,
        blogNames: params.blogNames ?? [],
      }
    : {
        type: 'BLOGGER_OAUTH_ERROR',
        error: params.error || 'Google Blogger authorization failed.',
      };

  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeOpenerOrigin = normalizeOrigin(params.openerOrigin) ?? '';
  const safeOpenerOriginJson = JSON.stringify(safeOpenerOrigin).replace(/</g, '\\u003c');
  const titleText = params.ok ? 'Google Blogger Connected' : 'Blogger Connection Failed';
  const bodyText = params.ok
    ? `Connected ${params.connectedCount ?? 1} Blogger blog(s). This window will close automatically.`
    : params.error || 'Authorization was not completed. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(titleText)}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
      .card { max-width: 420px; width: 100%; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06); }
      h1 { font-size: 16px; margin: 0 0 8px 0; }
      p { font-size: 13px; color: #475569; margin: 0 0 16px 0; line-height: 1.5; }
      button { font-family: inherit; font-size: 13px; font-weight: 500; padding: 8px 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #0f172a; color: #fff; cursor: pointer; }
      button:hover { background: #1e293b; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${escapeHtml(titleText)}</h1>
      <p>${escapeHtml(bodyText)}</p>
      <button type="button" id="close-btn">Close Window</button>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var explicitOrigin = ${safeOpenerOriginJson};
        var closeBtn = document.getElementById('close-btn');
        if (closeBtn) {
          closeBtn.addEventListener('click', function () {
            window.close();
          });
        }
        try {
          if (window.opener && !window.opener.closed) {
            var targetOrigin = explicitOrigin || window.location.origin;
            window.opener.postMessage(msg, targetOrigin);
            window.close();
            return;
          }
        } catch (e) {}
        if (!window.opener) {
          setTimeout(function () {
            window.location.href = '/';
          }, 1500);
        }
      })();
    </script>
  </body>
</html>`;
}

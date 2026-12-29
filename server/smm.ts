import {
  SMM_PLATFORMS,
  type CustomPostRecord,
  type PlatformId,
  type SmmAccountHealthStatus,
  type SmmAccountMetrics,
  type SmmAccountProfile,
  type SmmAccountSettings,
  type SmmDashboardOverview,
  type SmmDashboardRange,
  type SmmPermissionStatus,
  type SmmPlatformId,
  type SmmPlatformStat,
  type SmmSocialAccountSummary,
  type SmmTokenStatus,
} from '../src/types.ts';
import { decryptCredentials, encryptCredentials } from './crypto.ts';
import { validatePublicHttpsUrl } from './publishers.ts';
import {
  appendLog,
  type DatabaseSchema,
  type StoredSmmAccount,
  type StoredSmmComment,
} from './store.ts';
import { analyzeCommentRisk } from './smmComments.ts';

const EXPIRING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_KEY_REGEX = /password|passwd|passcode/i;

const DEFAULT_SETTINGS: SmmAccountSettings = {
  defaultTimezone: 'UTC',
  autoSyncEnabled: true,
  notifyOnTokenExpiry: true,
  defaultVisibility: 'public',
  notes: '',
};

const EMPTY_METRICS: SmmAccountMetrics = {
  followers: null,
  reach: null,
  impressions: null,
  engagement: null,
  mediaCount: null,
  commentsSynced: false,
  insightsAvailable: false,
  metricsNote: null,
};

function sanitizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = validatePublicHttpsUrl(raw.trim());
  return parsed ? parsed.toString() : null;
}

function maskTokenHint(creds: Record<string, string>): string {
  const token =
    creds.pageAccessToken?.trim() ||
    creds.accessToken?.trim() ||
    '';
  if (!token) return 'No token stored';
  if (token.length <= 10) return '••••';
  return `${token.slice(0, 4)}••••${token.slice(-4)}`;
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeSmmSettings(raw: unknown, fallback: SmmAccountSettings = DEFAULT_SETTINGS): SmmAccountSettings {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const input = raw as Record<string, unknown>;
  const tzRaw = typeof input.defaultTimezone === 'string' ? input.defaultTimezone.trim().slice(0, 64) : '';
  const defaultTimezone = tzRaw && isValidTimeZone(tzRaw) ? tzRaw : fallback.defaultTimezone;
  const defaultVisibility =
    input.defaultVisibility === 'public' ||
    input.defaultVisibility === 'unlisted' ||
    input.defaultVisibility === 'private'
      ? input.defaultVisibility
      : fallback.defaultVisibility;
  return {
    defaultTimezone,
    autoSyncEnabled:
      typeof input.autoSyncEnabled === 'boolean' ? input.autoSyncEnabled : fallback.autoSyncEnabled,
    notifyOnTokenExpiry:
      typeof input.notifyOnTokenExpiry === 'boolean'
        ? input.notifyOnTokenExpiry
        : fallback.notifyOnTokenExpiry,
    defaultVisibility,
    notes: typeof input.notes === 'string' ? input.notes.trim().slice(0, 400) : fallback.notes,
  };
}

export function computeTokenStatusFromExpiry(
  currentStatus: SmmTokenStatus,
  tokenExpiresAt: string | null
): SmmTokenStatus {
  if (currentStatus === 'invalid') return 'invalid';
  if (!tokenExpiresAt) return currentStatus;
  const ts = new Date(tokenExpiresAt).getTime();
  if (!Number.isFinite(ts)) return currentStatus;
  const now = Date.now();
  if (ts <= now) return 'expired';
  if (ts - now <= EXPIRING_WINDOW_MS) return 'expiring_soon';
  return 'valid';
}

export function computeHealthStatus(
  enabled: boolean,
  tokenStatus: SmmTokenStatus,
  lastSyncedAt: string | null,
  lastError: string | null
): SmmAccountHealthStatus {
  if (!enabled) return 'disconnected';
  if (tokenStatus === 'expired' || tokenStatus === 'invalid') return 'error';
  if (lastError) return 'error';
  if (tokenStatus === 'expiring_soon') return 'expiring';
  if (lastSyncedAt) return 'healthy';
  return 'unverified';
}

export function toSmmAccountSummary(account: StoredSmmAccount): SmmSocialAccountSummary {
  const tokenStatus = computeTokenStatusFromExpiry(account.tokenStatus, account.tokenExpiresAt);
  const healthStatus = computeHealthStatus(
    account.enabled,
    tokenStatus,
    account.lastSyncedAt,
    account.lastError
  );
  return {
    id: account.id,
    platform: account.platform,
    label: account.label,
    externalId: account.externalId,
    maskedHint: account.maskedHint,
    hasCredentials: Boolean(account.encryptedCredentials?.ciphertext),
    decryptionAvailable: Boolean(
      account.encryptedCredentials?.ciphertext &&
        decryptCredentials(account.encryptedCredentials)
    ),
    enabled: account.enabled,
    isActive: account.isActive,
    healthStatus,
    tokenStatus,
    tokenExpiresAt: account.tokenExpiresAt,
    permissionStatus: account.permissionStatus,
    permissions: Array.isArray(account.permissions) ? account.permissions : [],
    profile: account.profile,
    metrics: account.metrics,
    settings: account.settings,
    lastSyncedAt: account.lastSyncedAt,
    lastError: account.lastError,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

export function validateSmmAccountInput(
  body: Record<string, unknown>,
  options: { requireCredentials?: boolean } = { requireCredentials: true }
):
  | {
      ok: true;
      platform: SmmPlatformId;
      label: string;
      externalId: string;
      credentials: Record<string, string>;
      maskedHint: string;
      tokenExpiresAt: string | null;
      settings: SmmAccountSettings;
    }
  | { ok: false; error: string } {
  const platform = typeof body.platform === 'string' ? (body.platform.trim() as SmmPlatformId) : null;
  if (!platform || !SMM_PLATFORMS.includes(platform)) {
    return { ok: false, error: 'Unsupported social media platform.' };
  }

  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 80) : '';
  const rawCreds =
    body.credentials && typeof body.credentials === 'object'
      ? (body.credentials as Record<string, unknown>)
      : {};

  // Strictly forbid collecting social account passwords
  for (const key of Object.keys(rawCreds)) {
    if (PASSWORD_KEY_REGEX.test(key)) {
      return {
        ok: false,
        error: 'Social account passwords are never accepted. Use Official OAuth API access tokens only.',
      };
    }
  }

  const credentials: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawCreds)) {
    if (typeof val === 'string' && val.trim()) {
      credentials[key] = val.trim().slice(0, 4096);
    }
  }

  const req = options.requireCredentials !== false;
  if (req) {
    if (platform === 'facebook') {
      if (!credentials.pageId || !credentials.pageAccessToken) {
        return {
          ok: false,
          error: 'Facebook Page ID and official Page Access Token are required.',
        };
      }
    } else if (platform === 'instagram') {
      if (!credentials.igUserId || !credentials.accessToken) {
        return {
          ok: false,
          error: 'Instagram Business Account ID and Meta Graph Access Token are required.',
        };
      }
    } else if (platform === 'whatsapp') {
      if (!credentials.phoneNumberId || !credentials.accessToken) {
        return {
          ok: false,
          error: 'WhatsApp Business Phone Number ID and System User Access Token are required.',
        };
      }
    } else {
      if (!credentials.accessToken) {
        return {
          ok: false,
          error: `Official OAuth 2.0 Access Token is required for ${platform}.`,
        };
      }
    }
  }

  let tokenExpiresAt: string | null = null;
  if (typeof body.tokenExpiresAt === 'string' && body.tokenExpiresAt.trim()) {
    const parsed = new Date(body.tokenExpiresAt.trim());
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, error: 'Token expiry date is invalid.' };
    }
    tokenExpiresAt = parsed.toISOString();
  }

  const externalId =
    credentials.pageId ||
    credentials.igUserId ||
    credentials.phoneNumberId ||
    credentials.channelId ||
    credentials.openId ||
    credentials.authorUrn ||
    credentials.username ||
    credentials.handle ||
    '';

  const settings = normalizeSmmSettings(body.settings, DEFAULT_SETTINGS);

  return {
    ok: true,
    platform,
    label: label || `${platform.charAt(0).toUpperCase() + platform.slice(1)} Account`,
    externalId,
    credentials,
    maskedHint: maskTokenHint(credentials),
    tokenExpiresAt,
    settings,
  };
}

interface SyncOutcome {
  ok: boolean;
  profile: SmmAccountProfile;
  externalId: string;
  metrics: SmmAccountMetrics;
  tokenStatus: SmmTokenStatus;
  tokenExpiresAt: string | null;
  permissionStatus: SmmPermissionStatus;
  permissions: string[];
  comments: Array<Omit<StoredSmmComment, 'id' | 'userId' | 'accountId' | 'platform' | 'syncedAt'>>;
  commentsSynced: boolean;
  error: string | null;
}

function asNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

async function fetchJsonSafe(
  url: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { ok: res.ok, status: res.status, data };
}

function extractMetaErrorMessage(data: Record<string, unknown> | null, status: number): string {
  const errObj = data?.error as { message?: string } | undefined;
  return errObj?.message || `Official API returned HTTP ${status}.`;
}

export async function syncSmmAccountWithOfficialApi(
  account: StoredSmmAccount
): Promise<SyncOutcome> {
  const fallbackProfile: SmmAccountProfile = {
    ...account.profile,
    externalId: account.externalId,
  };
  const baseFail = (
    message: string,
    tokenStatus: SmmTokenStatus = account.tokenStatus,
    permissionStatus: SmmPermissionStatus = account.permissionStatus
  ): SyncOutcome => ({
    ok: false,
    profile: fallbackProfile,
    externalId: account.externalId,
    metrics: { ...EMPTY_METRICS, metricsNote: message },
    tokenStatus,
    tokenExpiresAt: account.tokenExpiresAt,
    permissionStatus,
    permissions: account.permissions ?? [],
    comments: [],
    commentsSynced: false,
    error: message,
  });

  const creds = decryptCredentials(account.encryptedCredentials);
  if (!creds) {
    return baseFail(
      'Unable to decrypt stored token. Please reconnect this account.',
      'invalid',
      'unknown'
    );
  }

  try {
    // 1. Facebook Page (Graph API v21)
    if (account.platform === 'facebook') {
      const pageId = creds.pageId?.trim() || account.externalId;
      const token = creds.pageAccessToken?.trim() || creds.accessToken?.trim() || '';
      if (!pageId || !token) {
        return baseFail('Missing Facebook Page ID or Page Access Token.', 'invalid', 'missing');
      }

      const infoUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(
        pageId
      )}?fields=id,name,username,followers_count,fan_count,link,category,picture{url}&access_token=${encodeURIComponent(
        token
      )}`;
      const info = await fetchJsonSafe(infoUrl);
      if (!info.ok || !info.data?.id) {
        const tokenErr = info.status === 401 || info.status === 400;
        return baseFail(
          extractMetaErrorMessage(info.data, info.status),
          tokenErr ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const picture = info.data.picture as { data?: { url?: string } } | undefined;
      const followers =
        asNumberOrNull(info.data.followers_count) ?? asNumberOrNull(info.data.fan_count);

      const profile: SmmAccountProfile = {
        displayName: typeof info.data.name === 'string' ? info.data.name : account.label,
        username: typeof info.data.username === 'string' ? `@${info.data.username}` : null,
        externalId: String(info.data.id),
        avatarUrl: sanitizeHttpsUrl(picture?.data?.url),
        profileUrl: sanitizeHttpsUrl(info.data.link),
        category: typeof info.data.category === 'string' ? info.data.category : null,
      };

      // Permissions check (optional)
      let permissions: string[] = [];
      let permissionStatus: SmmPermissionStatus = 'unknown';
      const permRes = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(token)}`
      );
      if (permRes.ok && Array.isArray(permRes.data?.data)) {
        permissions = (permRes.data.data as Array<{ permission?: string; status?: string }>)
          .filter((p) => p.status === 'granted' && typeof p.permission === 'string')
          .map((p) => p.permission!);
        const hasRead =
          permissions.includes('pages_read_engagement') ||
          permissions.includes('pages_show_list');
        permissionStatus = hasRead ? 'granted' : permissions.length > 0 ? 'partial' : 'missing';
      } else {
        permissionStatus = 'granted';
      }

      // Insights (strictly null if unavailable)
      let reach: number | null = null;
      let impressions: number | null = null;
      let engagement: number | null = null;
      let insightsAvailable = false;
      const insRes = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          pageId
        )}/insights?metric=page_impressions_unique,page_impressions,page_post_engagements&period=day&access_token=${encodeURIComponent(
          token
        )}`
      );
      if (insRes.ok && Array.isArray(insRes.data?.data)) {
        for (const item of insRes.data.data as Array<{
          name?: string;
          values?: Array<{ value?: unknown }>;
        }>) {
          const latest = item.values?.[item.values.length - 1]?.value;
          const num = asNumberOrNull(latest);
          if (item.name === 'page_impressions_unique' && num !== null) {
            reach = num;
            insightsAvailable = true;
          } else if (item.name === 'page_impressions' && num !== null) {
            impressions = num;
            insightsAvailable = true;
          } else if (item.name === 'page_post_engagements' && num !== null) {
            engagement = num;
            insightsAvailable = true;
          }
        }
      }

      // Comments sync (real feed comments when permission is granted)
      const comments: SyncOutcome['comments'] = [];
      let commentsSynced = false;
      const feedRes = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          pageId
        )}/feed?fields=id,message,comments.limit(15){id,from,message,created_time,comment_count,comments{id}}&limit=8&access_token=${encodeURIComponent(
          token
        )}`
      );
      if (feedRes.ok && Array.isArray(feedRes.data?.data)) {
        commentsSynced = true;
        for (const post of feedRes.data.data as Array<{
          id?: string;
          message?: string;
          comments?: {
            data?: Array<{
              id?: string;
              from?: { name?: string };
              message?: string;
              created_time?: string;
              comment_count?: number;
              comments?: { data?: Array<{ id?: string }> };
            }>;
          };
        }>) {
          const postId = typeof post.id === 'string' ? post.id : '';
          const postTitle = typeof post.message === 'string' ? post.message.slice(0, 80) : null;
          for (const c of post.comments?.data ?? []) {
            if (!c.id || !c.message) continue;
            const replyCount =
              asNumberOrNull(c.comment_count) ?? (c.comments?.data?.length ?? 0);
            comments.push({
              postExternalId: postId,
              postTitle,
              externalCommentId: c.id,
              authorName: c.from?.name || 'Facebook User',
              text: c.message.slice(0, 1000),
              replied: replyCount > 0,
              replyCount,
              commentedAt: c.created_time || new Date().toISOString(),
            });
          }
        }
      }

      return {
        ok: true,
        profile,
        externalId: profile.externalId,
        metrics: {
          followers,
          reach,
          impressions,
          engagement,
          mediaCount: null,
          commentsSynced,
          insightsAvailable,
          metricsNote: insightsAvailable
            ? 'Synced via Meta Graph API v21.'
            : 'Profile synced. Insights require read_insights / pages_read_engagement permission.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus,
        permissions,
        comments,
        commentsSynced,
        error: null,
      };
    }

    // 2. Instagram Business / Creator (Graph API v21)
    if (account.platform === 'instagram') {
      const igUserId = creds.igUserId?.trim() || account.externalId;
      const token = creds.accessToken?.trim() || '';
      if (!igUserId || !token) {
        return baseFail('Missing Instagram Account ID or Meta Graph Token.', 'invalid', 'missing');
      }

      const info = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          igUserId
        )}?fields=id,username,name,followers_count,media_count,profile_picture_url&access_token=${encodeURIComponent(
          token
        )}`
      );
      if (!info.ok || !info.data?.id) {
        return baseFail(
          extractMetaErrorMessage(info.data, info.status),
          info.status === 401 || info.status === 400 ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const username = typeof info.data.username === 'string' ? info.data.username : null;
      const profile: SmmAccountProfile = {
        displayName: typeof info.data.name === 'string' ? info.data.name : username || account.label,
        username: username ? `@${username}` : null,
        externalId: String(info.data.id),
        avatarUrl: sanitizeHttpsUrl(info.data.profile_picture_url),
        profileUrl: username ? `https://www.instagram.com/${encodeURIComponent(username)}/` : null,
      };

      const followers = asNumberOrNull(info.data.followers_count);
      const mediaCount = asNumberOrNull(info.data.media_count);

      let reach: number | null = null;
      let impressions: number | null = null;
      let insightsAvailable = false;
      const insRes = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          igUserId
        )}/insights?metric=reach,impressions&period=day&access_token=${encodeURIComponent(token)}`
      );
      if (insRes.ok && Array.isArray(insRes.data?.data)) {
        for (const item of insRes.data.data as Array<{
          name?: string;
          values?: Array<{ value?: unknown }>;
        }>) {
          const val = asNumberOrNull(item.values?.[item.values.length - 1]?.value);
          if (item.name === 'reach' && val !== null) {
            reach = val;
            insightsAvailable = true;
          } else if (item.name === 'impressions' && val !== null) {
            impressions = val;
            insightsAvailable = true;
          }
        }
      }

      let engagement: number | null = null;
      let commentsSynced = false;
      const comments: SyncOutcome['comments'] = [];
      const mediaRes = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          igUserId
        )}/media?fields=id,caption,like_count,comments_count,comments.limit(12){id,username,text,timestamp,replies{id}}&limit=8&access_token=${encodeURIComponent(
          token
        )}`
      );
      if (mediaRes.ok && Array.isArray(mediaRes.data?.data)) {
        let engSum = 0;
        let sawEng = false;
        for (const media of mediaRes.data.data as Array<{
          id?: string;
          caption?: string;
          like_count?: number;
          comments_count?: number;
          comments?: {
            data?: Array<{
              id?: string;
              username?: string;
              text?: string;
              timestamp?: string;
              replies?: { data?: Array<{ id?: string }> };
            }>;
          };
        }>) {
          const likes = asNumberOrNull(media.like_count);
          const cc = asNumberOrNull(media.comments_count);
          if (likes !== null || cc !== null) {
            engSum += (likes ?? 0) + (cc ?? 0);
            sawEng = true;
          }
          if (Array.isArray(media.comments?.data)) {
            commentsSynced = true;
            for (const c of media.comments.data) {
              if (!c.id || !c.text) continue;
              const rc = c.replies?.data?.length ?? 0;
              comments.push({
                postExternalId: typeof media.id === 'string' ? media.id : '',
                postTitle: typeof media.caption === 'string' ? media.caption.slice(0, 80) : null,
                externalCommentId: c.id,
                authorName: c.username ? `@${c.username}` : 'Instagram User',
                text: c.text.slice(0, 1000),
                replied: rc > 0,
                replyCount: rc,
                commentedAt: c.timestamp || new Date().toISOString(),
              });
            }
          }
        }
        if (sawEng) engagement = engSum;
      }

      return {
        ok: true,
        profile,
        externalId: profile.externalId,
        metrics: {
          followers,
          reach,
          impressions,
          engagement,
          mediaCount,
          commentsSynced,
          insightsAvailable,
          metricsNote: insightsAvailable
            ? 'Synced via Instagram Graph API v21.'
            : 'Profile synced. Insights require instagram_manage_insights scope.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus: insightsAvailable ? 'granted' : 'partial',
        permissions: insightsAvailable
          ? ['instagram_basic', 'instagram_manage_insights']
          : ['instagram_basic'],
        comments,
        commentsSynced,
        error: null,
      };
    }

    // 3. TikTok Open API v2
    if (account.platform === 'tiktok') {
      const token = creds.accessToken?.trim() || '';
      if (!token) return baseFail('Missing TikTok OAuth 2.0 Access Token.', 'invalid', 'missing');

      const info = await fetchJsonSafe(
        'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url,follower_count,likes_count,video_count',
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const userObj = (info.data?.data as { user?: Record<string, unknown> } | undefined)?.user;
      if (!info.ok || !userObj) {
        const errObj = info.data?.error as { message?: string } | undefined;
        return baseFail(
          errObj?.message || `TikTok API returned HTTP ${info.status}.`,
          info.status === 401 ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const openId = typeof userObj.open_id === 'string' ? userObj.open_id : account.externalId;
      return {
        ok: true,
        profile: {
          displayName:
            typeof userObj.display_name === 'string' ? userObj.display_name : account.label,
          username: null,
          externalId: openId || 'tiktok',
          avatarUrl: sanitizeHttpsUrl(userObj.avatar_url),
          profileUrl: null,
        },
        externalId: openId || account.externalId,
        metrics: {
          followers: asNumberOrNull(userObj.follower_count),
          reach: null,
          impressions: null,
          engagement: asNumberOrNull(userObj.likes_count),
          mediaCount: asNumberOrNull(userObj.video_count),
          commentsSynced: false,
          insightsAvailable: false,
          metricsNote: 'Reach, impressions & comments are Not Available via standard TikTok user.info scope.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus: 'granted',
        permissions: ['user.info.basic', 'user.info.stats'],
        comments: [],
        commentsSynced: false,
        error: null,
      };
    }

    // 4. YouTube Data API v3
    if (account.platform === 'youtube') {
      const token = creds.accessToken?.trim() || '';
      const channelId = creds.channelId?.trim() || '';
      if (!token) return baseFail('Missing Google OAuth 2.0 Access Token.', 'invalid', 'missing');

      const query = channelId
        ? `id=${encodeURIComponent(channelId)}`
        : 'mine=true';
      const info = await fetchJsonSafe(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&${query}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const items = Array.isArray(info.data?.items)
        ? (info.data.items as Array<Record<string, unknown>>)
        : [];
      const first = items[0];
      if (!info.ok || !first?.id) {
        return baseFail(
          extractMetaErrorMessage(info.data, info.status),
          info.status === 401 ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const snippet = (first.snippet ?? {}) as Record<string, unknown>;
      const stats = (first.statistics ?? {}) as Record<string, unknown>;
      const thumbs = (snippet.thumbnails ?? {}) as Record<string, { url?: string }>;
      const resolvedId = String(first.id);
      const customUrl = typeof snippet.customUrl === 'string' ? snippet.customUrl : null;

      const comments: SyncOutcome['comments'] = [];
      let commentsSynced = false;
      const cRes = await fetchJsonSafe(
        `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${encodeURIComponent(
          resolvedId
        )}&maxResults=20`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (cRes.ok && Array.isArray(cRes.data?.items)) {
        commentsSynced = true;
        for (const item of cRes.data.items as Array<{
          id?: string;
          snippet?: {
            videoId?: string;
            totalReplyCount?: number;
            topLevelComment?: {
              id?: string;
              snippet?: {
                authorDisplayName?: string;
                textOriginal?: string;
                publishedAt?: string;
              };
            };
          };
        }>) {
          const top = item.snippet?.topLevelComment;
          if (!top?.id || !top.snippet?.textOriginal) continue;
          const replyCount = asNumberOrNull(item.snippet?.totalReplyCount) ?? 0;
          comments.push({
            postExternalId: item.snippet?.videoId || '',
            postTitle: item.snippet?.videoId ? `Video ${item.snippet.videoId}` : null,
            externalCommentId: top.id,
            authorName: top.snippet.authorDisplayName || 'YouTube Viewer',
            text: top.snippet.textOriginal.slice(0, 1000),
            replied: replyCount > 0,
            replyCount,
            commentedAt: top.snippet.publishedAt || new Date().toISOString(),
          });
        }
      }

      return {
        ok: true,
        profile: {
          displayName: typeof snippet.title === 'string' ? snippet.title : account.label,
          username: customUrl,
          externalId: resolvedId,
          avatarUrl: sanitizeHttpsUrl(thumbs.medium?.url || thumbs.default?.url),
          profileUrl: `https://www.youtube.com/channel/${encodeURIComponent(resolvedId)}`,
        },
        externalId: resolvedId,
        metrics: {
          followers:
            stats.hiddenSubscriberCount === true
              ? null
              : asNumberOrNull(stats.subscriberCount),
          reach: null,
          impressions: asNumberOrNull(stats.viewCount),
          engagement: null,
          mediaCount: asNumberOrNull(stats.videoCount),
          commentsSynced,
          insightsAvailable: false,
          metricsNote: 'Subscribers, lifetime channel views & comments synced via YouTube Data API v3.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus: commentsSynced ? 'granted' : 'partial',
        permissions: commentsSynced ? ['youtube.readonly', 'comments.read'] : ['youtube.readonly'],
        comments,
        commentsSynced,
        error: null,
      };
    }

    // 5. WhatsApp Business Cloud API v21
    if (account.platform === 'whatsapp') {
      const phoneId = creds.phoneNumberId?.trim() || account.externalId;
      const token = creds.accessToken?.trim() || '';
      if (!phoneId || !token) {
        return baseFail('Missing WhatsApp Phone Number ID or System User Token.', 'invalid', 'missing');
      }

      const info = await fetchJsonSafe(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(
          phoneId
        )}?fields=id,verified_name,display_phone_number,quality_rating,status&access_token=${encodeURIComponent(
          token
        )}`
      );
      if (!info.ok || !info.data?.id) {
        return baseFail(
          extractMetaErrorMessage(info.data, info.status),
          info.status === 401 || info.status === 400 ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const quality =
        typeof info.data.quality_rating === 'string' ? info.data.quality_rating : null;
      return {
        ok: true,
        profile: {
          displayName:
            typeof info.data.verified_name === 'string' ? info.data.verified_name : account.label,
          username:
            typeof info.data.display_phone_number === 'string'
              ? info.data.display_phone_number
              : null,
          externalId: String(info.data.id),
          avatarUrl: null,
          profileUrl: null,
          category: quality ? `Quality: ${quality}` : null,
        },
        externalId: String(info.data.id),
        metrics: {
          followers: null,
          reach: null,
          impressions: null,
          engagement: null,
          mediaCount: null,
          commentsSynced: false,
          insightsAvailable: false,
          metricsNote: 'WhatsApp Business does not provide follower, reach, or comment metrics via Cloud API.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus: 'granted',
        permissions: ['whatsapp_business_management'],
        comments: [],
        commentsSynced: false,
        error: null,
      };
    }

    // 6. LinkedIn REST API
    if (account.platform === 'linkedin') {
      const token = creds.accessToken?.trim() || '';
      if (!token) return baseFail('Missing LinkedIn OAuth 2.0 Access Token.', 'invalid', 'missing');

      const info = await fetchJsonSafe('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!info.ok || !info.data?.sub) {
        return baseFail(
          typeof info.data?.message === 'string'
            ? info.data.message
            : `LinkedIn API returned HTTP ${info.status}.`,
          info.status === 401 ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const sub = String(info.data.sub);
      const displayName =
        typeof info.data.name === 'string'
          ? info.data.name
          : account.label;
      return {
        ok: true,
        profile: {
          displayName,
          username: typeof info.data.email === 'string' ? info.data.email : null,
          externalId: creds.authorUrn?.trim() || `urn:li:person:${sub}`,
          avatarUrl: sanitizeHttpsUrl(info.data.picture),
          profileUrl: null,
        },
        externalId: creds.authorUrn?.trim() || `urn:li:person:${sub}`,
        metrics: {
          followers: null,
          reach: null,
          impressions: null,
          engagement: null,
          mediaCount: null,
          commentsSynced: false,
          insightsAvailable: false,
          metricsNote: 'LinkedIn personal profiles do not expose follower/reach metrics via basic OAuth.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus: 'granted',
        permissions: ['openid', 'profile'],
        comments: [],
        commentsSynced: false,
        error: null,
      };
    }

    // 7. Pinterest API v5
    if (account.platform === 'pinterest') {
      const token = creds.accessToken?.trim() || '';
      if (!token) return baseFail('Missing Pinterest OAuth 2.0 Access Token.', 'invalid', 'missing');

      const info = await fetchJsonSafe('https://api.pinterest.com/v5/user_account', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!info.ok || !info.data?.username) {
        return baseFail(
          typeof info.data?.message === 'string'
            ? info.data.message
            : `Pinterest API returned HTTP ${info.status}.`,
          info.status === 401 ? 'invalid' : account.tokenStatus,
          info.status === 403 ? 'missing' : account.permissionStatus
        );
      }

      const username = String(info.data.username);
      return {
        ok: true,
        profile: {
          displayName:
            typeof info.data.business_name === 'string' && info.data.business_name
              ? info.data.business_name
              : username,
          username: `@${username}`,
          externalId: username,
          avatarUrl: sanitizeHttpsUrl(info.data.profile_image),
          profileUrl: `https://www.pinterest.com/${encodeURIComponent(username)}/`,
        },
        externalId: username,
        metrics: {
          followers: asNumberOrNull(info.data.follower_count),
          reach: null,
          impressions: asNumberOrNull(info.data.monthly_views),
          engagement: null,
          mediaCount: asNumberOrNull(info.data.pin_count),
          commentsSynced: false,
          insightsAvailable: asNumberOrNull(info.data.monthly_views) !== null,
          metricsNote: 'Followers, pins & monthly views synced via Pinterest API v5.',
        },
        tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
        tokenExpiresAt: account.tokenExpiresAt,
        permissionStatus: 'granted',
        permissions: ['user_accounts:read'],
        comments: [],
        commentsSynced: false,
        error: null,
      };
    }

    // 8. X (Twitter) API v2
    const token = creds.accessToken?.trim() || '';
    if (!token) return baseFail('Missing X OAuth 2.0 User Access Token.', 'invalid', 'missing');

    const info = await fetchJsonSafe(
      'https://api.twitter.com/2/users/me?user.fields=profile_image_url,public_metrics,name,username',
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const xData = info.data?.data as Record<string, unknown> | undefined;
    if (!info.ok || !xData?.id) {
      return baseFail(
        typeof info.data?.detail === 'string'
          ? info.data.detail
          : typeof info.data?.title === 'string'
            ? info.data.title
            : `X API returned HTTP ${info.status}.`,
        info.status === 401 ? 'invalid' : account.tokenStatus,
        info.status === 403 ? 'missing' : account.permissionStatus
      );
    }

    const username = typeof xData.username === 'string' ? xData.username : null;
    const pm = (xData.public_metrics ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      profile: {
        displayName: typeof xData.name === 'string' ? xData.name : account.label,
        username: username ? `@${username}` : null,
        externalId: String(xData.id),
        avatarUrl: sanitizeHttpsUrl(xData.profile_image_url),
        profileUrl: username ? `https://x.com/${encodeURIComponent(username)}` : null,
      },
      externalId: String(xData.id),
      metrics: {
        followers: asNumberOrNull(pm.followers_count),
        reach: null,
        impressions: null,
        engagement: null,
        mediaCount: asNumberOrNull(pm.tweet_count),
        commentsSynced: false,
        insightsAvailable: false,
        metricsNote: 'Followers & post count synced via X API v2. Impressions require paid tier metrics.',
      },
      tokenStatus: computeTokenStatusFromExpiry('valid', account.tokenExpiresAt),
      tokenExpiresAt: account.tokenExpiresAt,
      permissionStatus: 'granted',
      permissions: ['users.read', 'tweet.read'],
      comments: [],
      commentsSynced: false,
      error: null,
    };
  } catch (err) {
    return baseFail(
      err instanceof Error ? err.message : 'Network error contacting official platform API.',
      account.tokenStatus,
      account.permissionStatus
    );
  }
}

export function applySyncOutcomeToDb(
  draft: DatabaseSchema,
  accountId: string,
  outcome: SyncOutcome
): StoredSmmAccount | null {
  draft.smmAccounts ??= [];
  draft.smmComments ??= [];
  const target = draft.smmAccounts.find((a) => a.id === accountId);
  if (!target) return null;

  const nowIso = new Date().toISOString();
  target.profile = outcome.profile;
  target.externalId = outcome.externalId || target.externalId;
  target.metrics = outcome.metrics;
  target.tokenStatus = outcome.tokenStatus;
  target.tokenExpiresAt = outcome.tokenExpiresAt;
  target.permissionStatus = outcome.permissionStatus;
  target.permissions = outcome.permissions;
  target.lastError = outcome.error;
  if (outcome.ok) {
    target.lastSyncedAt = nowIso;
  }
  target.healthStatus = computeHealthStatus(
    target.enabled,
    target.tokenStatus,
    target.lastSyncedAt,
    target.lastError
  );
  target.updatedAt = nowIso;

  // Persist real synced comments (preserving local moderation notes/assignments across re-syncs)
  if (outcome.commentsSynced) {
    const prevByExtId = new Map(
      draft.smmComments
        .filter((c) => c.accountId === target.id)
        .map((c) => [c.externalCommentId, c])
    );
    draft.smmComments = draft.smmComments.filter((c) => c.accountId !== target.id);
    for (const c of outcome.comments) {
      const prev = prevByExtId.get(c.externalCommentId);
      const risk = analyzeCommentRisk(c.text);
      draft.smmComments.unshift({
        id: `smmc_${target.platform}_${c.externalCommentId}`.slice(0, 120),
        userId: target.userId,
        accountId: target.id,
        platform: target.platform,
        postExternalId: c.postExternalId,
        postTitle: c.postTitle,
        externalCommentId: c.externalCommentId,
        authorName: c.authorName,
        text: c.text,
        replied: c.replied || Boolean(prev?.replied && c.replyCount === 0),
        replyCount: Math.max(c.replyCount, prev?.replyCount ?? 0),
        isHidden: prev?.isHidden ?? false,
        isLiked: prev?.isLiked ?? false,
        isPinned: prev?.isPinned ?? false,
        assignedTo: prev?.assignedTo ?? null,
        internalNotes: prev?.internalNotes ?? [],
        sentiment: risk.sentiment,
        isSpam: risk.isSpam,
        spamReason: risk.spamReason,
        commentedAt: c.commentedAt,
        syncedAt: nowIso,
      });
    }
    if (draft.smmComments.length > 500) {
      draft.smmComments = draft.smmComments.slice(0, 500);
    }
  }

  appendLog(draft, {
    userId: target.userId,
    type: 'connection',
    platform: (['facebook', 'instagram', 'linkedin', 'x'].includes(target.platform)
      ? target.platform
      : 'system') as PlatformId | 'system',
    status: outcome.ok ? 'success' : 'error',
    message: outcome.ok
      ? `Synced SMM account "${target.label}" (${target.platform}) via official API.`
      : `SMM sync failed for "${target.label}" (${target.platform}): ${outcome.error}`,
  });

  return structuredClone(target);
}

export function importExistingConnectionsIntoSmm(
  draft: DatabaseSchema,
  userId: string
): { imported: number; skipped: number } {
  draft.smmAccounts ??= [];
  const existingKeys = new Set(
    draft.smmAccounts
      .filter((a) => a.userId === userId)
      .map((a) => `${a.platform}:${a.externalId || a.label.toLowerCase()}`)
  );

  let imported = 0;
  let skipped = 0;
  const nowIso = new Date().toISOString();

  const pushAccount = (
    platform: SmmPlatformId,
    label: string,
    externalId: string,
    encryptedCredentials: StoredSmmAccount['encryptedCredentials'],
    maskedHint: string,
    enabled: boolean
  ) => {
    const key = `${platform}:${externalId || label.toLowerCase()}`;
    if (existingKeys.has(key) || !encryptedCredentials?.ciphertext) {
      skipped += 1;
      return;
    }
    existingKeys.add(key);
    const hasActiveForUser = draft.smmAccounts.some((a) => a.userId === userId && a.isActive);
    draft.smmAccounts.unshift({
      id: `smma_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      userId,
      platform,
      label,
      externalId,
      encryptedCredentials: structuredClone(encryptedCredentials),
      maskedHint,
      enabled,
      isActive: !hasActiveForUser,
      healthStatus: enabled ? 'unverified' : 'disconnected',
      tokenStatus: 'unknown',
      tokenExpiresAt: null,
      permissionStatus: 'unknown',
      permissions: [],
      profile: {
        displayName: label,
        username: null,
        externalId,
        avatarUrl: null,
        profileUrl: null,
      },
      metrics: { ...EMPTY_METRICS },
      settings: { ...DEFAULT_SETTINGS },
      lastSyncedAt: null,
      lastError: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    imported += 1;
  };

  for (const conn of draft.connections.filter((c) => c.userId === userId)) {
    if (
      conn.platform === 'facebook' ||
      conn.platform === 'instagram' ||
      conn.platform === 'linkedin' ||
      conn.platform === 'x'
    ) {
      const extId =
        conn.metadata?.pageId ||
        conn.metadata?.igUserId ||
        conn.metadata?.authorUrn ||
        conn.metadata?.handle ||
        conn.id;
      pushAccount(
        conn.platform,
        conn.accountLabel,
        extId,
        conn.encryptedCredentials,
        conn.maskedHint,
        conn.enabled
      );
    }
  }

  for (const ch of (draft.messagingChannels ?? []).filter((c) => c.userId === userId)) {
    if (ch.platform === 'whatsapp' || ch.platform === 'facebook' || ch.platform === 'instagram') {
      pushAccount(
        ch.platform,
        ch.label,
        ch.externalId || ch.id,
        ch.encryptedCredentials,
        ch.maskedHint,
        ch.enabled
      );
    }
  }

  return { imported, skipped };
}

function getRangeCutoffMs(range: SmmDashboardRange): number {
  const now = Date.now();
  if (range === 'daily') return now - 24 * 60 * 60 * 1000;
  if (range === 'weekly') return now - 7 * 24 * 60 * 60 * 1000;
  return now - 30 * 24 * 60 * 60 * 1000;
}

function sumNullable(values: Array<number | null>): number | null {
  let sawNumber = false;
  let total = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      total += v;
      sawNumber = true;
    }
  }
  return sawNumber ? total : null;
}

function buildNewCredentialsPayload(credentials: Record<string, string>) {
  return encryptCredentials(credentials);
}

export { buildNewCredentialsPayload };

export function buildSmmDashboardOverview(
  db: DatabaseSchema,
  userId: string,
  range: SmmDashboardRange,
  selectedAccountId: string | null = null
): SmmDashboardOverview {
  const cutoffMs = getRangeCutoffMs(range);
  const allUserAccounts = (db.smmAccounts ?? [])
    .filter((a) => a.userId === userId)
    .map(toSmmAccountSummary);

  const selectedAccount =
    selectedAccountId && allUserAccounts.some((a) => a.id === selectedAccountId)
      ? allUserAccounts.find((a) => a.id === selectedAccountId) ?? null
      : null;

  const scopedAccounts = selectedAccount ? [selectedAccount] : allUserAccounts;
  const scopedPlatformFilter = selectedAccount ? selectedAccount.platform : null;
  const scopedAccountIds = new Set(scopedAccounts.map((a) => a.id));

  // Real messaging stats (from Unified Inbox DB)
  const userConvs = (db.inboxConversations ?? []).filter(
    (c) =>
      c.userId === userId &&
      (!scopedPlatformFilter || c.platform === scopedPlatformFilter)
  );
  const userMsgs = (db.inboxMessages ?? []).filter(
    (m) =>
      m.userId === userId &&
      (!scopedPlatformFilter || m.platform === scopedPlatformFilter) &&
      new Date(m.createdAt).getTime() >= cutoffMs
  );

  const latestDirectionByConv = new Map<string, 'inbound' | 'outbound'>();
  for (const m of db.inboxMessages ?? []) {
    if (m.userId !== userId) continue;
    if (scopedPlatformFilter && m.platform !== scopedPlatformFilter) continue;
    latestDirectionByConv.set(m.conversationId, m.direction);
  }
  const unrepliedMessages = userConvs.filter(
    (c) => c.status === 'open' && latestDirectionByConv.get(c.id) === 'inbound'
  ).length;
  const unreadMessages = userConvs.reduce((acc, c) => acc + (c.unreadCount || 0), 0);

  // Real comments stats (only when at least one scoped account actually synced comments from official API)
  const commentsAvailable = scopedAccounts.some((a) => a.metrics.commentsSynced);
  const scopedComments = (db.smmComments ?? []).filter(
    (c) => c.userId === userId && scopedAccountIds.has(c.accountId)
  );
  const rangeComments = scopedComments.filter(
    (c) => new Date(c.commentedAt).getTime() >= cutoffMs
  );

  // Real custom post stats
  const userCustomPosts: CustomPostRecord[] = (db.customPosts ?? []).filter(
    (p) => p.userId === userId
  );
  const upcomingScheduledPosts = userCustomPosts
    .filter((p) => (p.status === 'scheduled' || p.status === 'queued') && p.scheduledAt)
    .sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || ''))
    .slice(0, 6);

  const scheduledPosts = userCustomPosts.filter(
    (p) => p.status === 'scheduled' || p.status === 'queued'
  ).length;
  const publishedPosts = userCustomPosts.filter(
    (p) =>
      (p.status === 'published' || p.status === 'partial') &&
      new Date(p.publishedAt || p.updatedAt).getTime() >= cutoffMs
  ).length;
  const failedPosts = userCustomPosts.filter(
    (p) => p.status === 'failed' && new Date(p.updatedAt).getTime() >= cutoffMs
  ).length;

  // Map connectionId -> platform for per-platform custom post counts
  const connPlatformMap = new Map<string, PlatformId>();
  for (const conn of db.connections.filter((c) => c.userId === userId)) {
    connPlatformMap.set(conn.id, conn.platform);
  }

  const platformStats: SmmPlatformStat[] = SMM_PLATFORMS.map((platform) => {
    const platAccounts = allUserAccounts.filter((a) => a.platform === platform);
    const platConvs = (db.inboxConversations ?? []).filter(
      (c) => c.userId === userId && c.platform === platform
    );
    const platMsgs = (db.inboxMessages ?? []).filter(
      (m) =>
        m.userId === userId &&
        m.platform === platform &&
        new Date(m.createdAt).getTime() >= cutoffMs
    );
    const platCommentsAvailable = platAccounts.some((a) => a.metrics.commentsSynced);
    const platComments = (db.smmComments ?? []).filter(
      (c) =>
        c.userId === userId &&
        c.platform === platform &&
        new Date(c.commentedAt).getTime() >= cutoffMs
    );

    const targetsPlatform = (post: CustomPostRecord) =>
      post.targetConnectionIds.some((cid) => connPlatformMap.get(cid) === platform);

    return {
      platform,
      connectedAccounts: platAccounts.length,
      healthyAccounts: platAccounts.filter((a) => a.healthStatus === 'healthy').length,
      followers: sumNullable(platAccounts.map((a) => a.metrics.followers)),
      messages: platMsgs.length,
      unreadMessages: platConvs.reduce((acc, c) => acc + (c.unreadCount || 0), 0),
      comments: platCommentsAvailable ? platComments.length : null,
      unrepliedComments: platCommentsAvailable
        ? platComments.filter((c) => !c.replied).length
        : null,
      scheduledPosts: userCustomPosts.filter(
        (p) => p.status === 'scheduled' && targetsPlatform(p)
      ).length,
      publishedPosts: userCustomPosts.filter(
        (p) =>
          (p.status === 'published' || p.status === 'partial') &&
          new Date(p.publishedAt || p.updatedAt).getTime() >= cutoffMs &&
          targetsPlatform(p)
      ).length,
      failedPosts: userCustomPosts.filter(
        (p) =>
          p.status === 'failed' &&
          new Date(p.updatedAt).getTime() >= cutoffMs &&
          targetsPlatform(p)
      ).length,
      reach: sumNullable(platAccounts.map((a) => a.metrics.reach)),
      impressions: sumNullable(platAccounts.map((a) => a.metrics.impressions)),
      engagement: sumNullable(platAccounts.map((a) => a.metrics.engagement)),
    };
  });

  // Token alerts (real expiry / invalid token alerts only)
  const tokenAlerts: SmmDashboardOverview['tokenAlerts'] = allUserAccounts
    .filter(
      (a) =>
        a.enabled &&
        a.settings.notifyOnTokenExpiry &&
        (a.tokenStatus === 'expired' ||
          a.tokenStatus === 'expiring_soon' ||
          a.tokenStatus === 'invalid')
    )
    .map((a) => ({
      accountId: a.id,
      platform: a.platform,
      label: a.label,
      tokenStatus: a.tokenStatus,
      tokenExpiresAt: a.tokenExpiresAt,
      message:
        a.tokenStatus === 'expired'
          ? 'Access token has expired. Reconnect this account via Official API.'
          : a.tokenStatus === 'invalid'
            ? a.lastError || 'Access token was rejected by the official API. Reconnect required.'
            : 'Access token is expiring within 7 days. Reconnect soon to avoid disruption.',
    }));

  const recentActivities = db.logs
    .filter(
      (l) =>
        l.userId === userId && new Date(l.createdAt).getTime() >= cutoffMs
    )
    .slice(0, 10);

  return {
    range,
    selectedAccountId: selectedAccount?.id ?? null,
    generatedAt: new Date().toISOString(),
    summary: {
      totalConnectedAccounts: scopedAccounts.filter((a) => a.enabled).length,
      totalFollowers: sumNullable(scopedAccounts.map((a) => a.metrics.followers)),
      totalMessages: userMsgs.length,
      unreadMessages,
      unrepliedMessages,
      totalComments: commentsAvailable ? rangeComments.length : null,
      unrepliedComments: commentsAvailable
        ? rangeComments.filter((c) => !c.replied).length
        : null,
      scheduledPosts,
      publishedPosts,
      failedPosts,
      totalReach: sumNullable(scopedAccounts.map((a) => a.metrics.reach)),
      totalImpressions: sumNullable(scopedAccounts.map((a) => a.metrics.impressions)),
      totalEngagement: sumNullable(scopedAccounts.map((a) => a.metrics.engagement)),
    },
    platformStats,
    accounts: allUserAccounts,
    tokenAlerts,
    recentActivities,
    recentMessages: [...userConvs]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .slice(0, 6),
    recentComments: scopedComments.slice(0, 6),
    upcomingScheduledPosts,
    commentsAvailable,
  };
}

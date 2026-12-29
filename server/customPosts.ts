import type {
  CalendarQueueSettings,
  CustomPostFirstCommentResult,
  CustomPostMediaType,
  CustomPostRecord,
  CustomPostRecurrence,
  CustomPostStatus,
  CustomPostTargetResult,
  GeneratedContentBundle,
  PlatformId,
  ScheduleConflict,
} from '../src/types.ts';
import { decryptCredentials } from './crypto.ts';
import { d1Query, isD1Configured } from './d1.ts';
import {
  publishWithFailover,
  validatePublicHttpsUrl,
  validatePublicWebUrl,
  type ImageByteCache,
} from './publishers.ts';
import { appendLog, refreshDbFromD1, saveDb, type StoredConnection } from './store.ts';

const QUEUE_CONFIG_ID = 'smm_queue_settings';
const globalQueueCache = globalThis as typeof globalThis & {
  __postpulseQueueSettings?: Map<string, CalendarQueueSettings>;
};
const memQueueSettings: Map<string, CalendarQueueSettings> =
  (globalQueueCache.__postpulseQueueSettings ??= new Map());

async function loadAllQueueSettings(): Promise<Record<string, CalendarQueueSettings>> {
  if (isD1Configured()) {
    try {
      const res = await d1Query<{ config_json: string }>(
        'SELECT config_json FROM site_config WHERE id = ? LIMIT 1',
        [QUEUE_CONFIG_ID]
      );
      const raw = res.results[0]?.config_json;
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, CalendarQueueSettings>;
        if (parsed && typeof parsed === 'object') {
          for (const [uid, cfg] of Object.entries(parsed)) {
            memQueueSettings.set(uid, cfg);
          }
          return parsed;
        }
      }
      return {};
    } catch {
      // Fallback to in-memory cache if D1 lookup fails temporarily
    }
  }
  return Object.fromEntries(memQueueSettings.entries());
}

export async function getUserQueueSettings(userId: string): Promise<CalendarQueueSettings> {
  const all = await loadAllQueueSettings();
  return (
    all[userId] ?? {
      paused: false,
      defaultTimezone: 'UTC',
      updatedAt: new Date().toISOString(),
    }
  );
}

export async function setUserQueueSettings(
  userId: string,
  patch: Partial<Pick<CalendarQueueSettings, 'paused' | 'defaultTimezone'>>
): Promise<CalendarQueueSettings> {
  const all = await loadAllQueueSettings();
  const prev = all[userId] ?? {
    paused: false,
    defaultTimezone: 'UTC',
    updatedAt: new Date().toISOString(),
  };
  const next: CalendarQueueSettings = {
    paused: typeof patch.paused === 'boolean' ? patch.paused : prev.paused,
    defaultTimezone:
      typeof patch.defaultTimezone === 'string' && patch.defaultTimezone.trim()
        ? patch.defaultTimezone.trim().slice(0, 64)
        : prev.defaultTimezone,
    updatedAt: new Date().toISOString(),
  };
  all[userId] = next;
  memQueueSettings.set(userId, next);
  if (isD1Configured()) {
    await d1Query(
      `INSERT OR REPLACE INTO site_config (id, config_json, updated_at) VALUES (?, ?, ?)`,
      [QUEUE_CONFIG_ID, JSON.stringify(all), next.updatedAt]
    ).catch(() => {});
  }
  return next;
}

export function isScheduledTimeInPast(iso: string, graceMs = 30_000): boolean {
  const ts = new Date(iso).getTime();
  return !Number.isFinite(ts) || ts < Date.now() - graceMs;
}

export function computeNextRecurrenceIso(
  baseIso: string,
  recurrence: CustomPostRecurrence
): string | null {
  if (recurrence === 'none') return null;
  const base = new Date(baseIso);
  if (Number.isNaN(base.getTime())) return null;
  const next = new Date(base.getTime());
  if (recurrence === 'daily') {
    next.setUTCDate(next.getUTCDate() + 1);
  } else if (recurrence === 'weekly') {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (recurrence === 'monthly') {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  while (next.getTime() <= Date.now() + 60_000) {
    if (recurrence === 'daily') next.setUTCDate(next.getUTCDate() + 1);
    else if (recurrence === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
    else next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next.toISOString();
}

export function detectScheduleConflicts(
  posts: CustomPostRecord[],
  windowMinutes = 15
): ScheduleConflict[] {
  const active = posts
    .filter((p) => (p.status === 'scheduled' || p.status === 'queued') && p.scheduledAt)
    .map((p) => ({
      post: p,
      ts: new Date(p.scheduledAt as string).getTime(),
    }))
    .filter((item) => Number.isFinite(item.ts))
    .sort((a, b) => a.ts - b.ts);

  const conflicts: ScheduleConflict[] = [];
  const windowMs = windowMinutes * 60 * 1000;

  for (let i = 0; i < active.length; i += 1) {
    const a = active[i];
    const setA = new Set(a.post.targetConnectionIds);
    for (let j = i + 1; j < active.length; j += 1) {
      const b = active[j];
      const diffMs = Math.abs(b.ts - a.ts);
      if (diffMs > windowMs) break;
      const shared = b.post.targetConnectionIds.filter((id) => setA.has(id));
      if (shared.length > 0) {
        conflicts.push({
          postIdA: a.post.id,
          postIdB: b.post.id,
          sharedConnectionIds: shared,
          minutesApart: Math.round(diffMs / 60_000),
        });
      }
    }
  }
  return conflicts;
}

const runningCustomPostIds = new Set<string>();
const MAX_CAROUSEL_IMAGES = 10;

export const FIRST_COMMENT_SUPPORTED_PLATFORMS: ReadonlySet<PlatformId> = new Set([
  'facebook',
  'instagram',
]);

export function composePostTextForPlatform(
  post: Pick<
    CustomPostRecord,
    | 'caption'
    | 'platformCaptions'
    | 'hashtags'
    | 'platformHashtags'
    | 'mentions'
    | 'ctaText'
    | 'linkUrl'
    | 'productLinkUrl'
  >,
  platform: PlatformId
): string {
  const override = post.platformCaptions?.[platform]?.trim();
  const baseCaption = override || post.caption.trim();
  const parts: string[] = [baseCaption];

  const mentions = post.mentions?.trim();
  if (mentions && !baseCaption.includes(mentions)) {
    parts.push(mentions);
  }

  const cta = post.ctaText?.trim();
  if (cta && !baseCaption.toLowerCase().includes(cta.toLowerCase())) {
    parts.push(cta);
  }

  const linkUrl = post.linkUrl?.trim();
  if (linkUrl && !parts.join('\n').includes(linkUrl)) {
    parts.push(linkUrl);
  }

  const productLinkUrl = post.productLinkUrl?.trim();
  if (productLinkUrl && !parts.join('\n').includes(productLinkUrl)) {
    parts.push(`Product: ${productLinkUrl}`);
  }

  const platformHash = post.platformHashtags?.[platform]?.trim();
  const hashtags = platformHash || post.hashtags?.trim();
  if (hashtags) {
    const joined = parts.join('\n');
    const missingTags = hashtags
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .filter((t) => !joined.toLowerCase().includes(t.toLowerCase()));
    if (missingTags.length > 0) {
      parts.push(missingTags.join(' '));
    }
  }

  return parts.join('\n\n').trim();
}

function resolveMediaUrlsForPlatform(
  post: CustomPostRecord,
  platform: PlatformId
): string[] {
  const overrideList = post.platformMediaUrls?.[platform];
  if (Array.isArray(overrideList) && overrideList.length > 0) {
    return overrideList.filter(Boolean).slice(0, MAX_CAROUSEL_IMAGES);
  }
  if (Array.isArray(post.mediaUrls) && post.mediaUrls.length > 0) {
    return post.mediaUrls.filter(Boolean).slice(0, MAX_CAROUSEL_IMAGES);
  }
  if (post.mediaUrl?.trim()) {
    return [post.mediaUrl.trim()];
  }
  return [];
}

function buildBundleForCustomPost(
  post: CustomPostRecord,
  platform: PlatformId,
  firstImageUrl?: string,
  videoLinkFallbackUrl?: string
): GeneratedContentBundle {
  const composed = composePostTextForPlatform(post, platform);
  const videoFallback =
    videoLinkFallbackUrl && !composed.includes(videoLinkFallbackUrl)
      ? `\n\n${videoLinkFallbackUrl}`
      : '';
  const fullText = `${composed}${videoFallback}`.trim();

  const title = post.title?.trim() || composed.split('\n')[0]?.slice(0, 90) || 'Custom Post';

  return {
    seoTitle: title,
    seoSlug:
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'custom-post',
    metaDescription: composed.slice(0, 155),
    bloggerArticleText: fullText,
    bloggerTags: [],
    blueskyPost: fullText.slice(0, 300),
    facebookPost: fullText,
    instagramCaption: fullText.slice(0, 2200),
    xPost: fullText.slice(0, 280),
    xThread: [fullText.slice(0, 280)],
    linkedinPost: fullText.slice(0, 3000),
    threadsPost: fullText.slice(0, 500),
    mastodonPost: fullText.slice(0, 500),
    telegramPost: fullText.slice(0, 4096),
    socialTeaser: fullText.slice(0, 280),
    researchSummary: '',
    imageUrl: firstImageUrl,
    smartLinkUrl: post.linkUrl?.trim() || post.productLinkUrl?.trim() || undefined,
  };
}

async function publishCarouselToFacebookPage(
  connection: StoredConnection,
  caption: string,
  imageUrls: string[]
): Promise<CustomPostTargetResult> {
  const nowIso = new Date().toISOString();
  const creds = decryptCredentials(connection.encryptedCredentials);
  const pageId = creds?.pageId?.trim() || '';
  const token = creds?.pageAccessToken?.trim() || '';
  if (!pageId || !token) {
    return {
      connectionId: connection.id,
      platform: 'facebook',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: 'Facebook Page ID or Page Access Token missing. Reconnect in Connections.',
      publishedAt: nowIso,
    };
  }

  try {
    const mediaFbids: string[] = [];
    for (const imgUrl of imageUrls.slice(0, MAX_CAROUSEL_IMAGES)) {
      const uploadRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: imgUrl,
            published: false,
            access_token: token,
          }),
          signal: AbortSignal.timeout(20_000),
        }
      );
      const uploadData = (await uploadRes.json().catch(() => null)) as {
        id?: string;
        error?: { message?: string };
      } | null;
      if (!uploadRes.ok || !uploadData?.id) {
        return {
          connectionId: connection.id,
          platform: 'facebook',
          accountLabel: connection.accountLabel,
          status: uploadRes.status === 429 ? 'rate_limited' : 'failed',
          message:
            uploadData?.error?.message ||
            `Facebook carousel photo upload failed (HTTP ${uploadRes.status}).`,
          publishedAt: nowIso,
        };
      }
      mediaFbids.push(uploadData.id);
    }

    const feedRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: caption,
          attached_media: mediaFbids.map((id) => ({ media_fbid: id })),
          access_token: token,
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const feedData = (await feedRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!feedRes.ok || !feedData?.id) {
      return {
        connectionId: connection.id,
        platform: 'facebook',
        accountLabel: connection.accountLabel,
        status: feedRes.status === 429 ? 'rate_limited' : 'failed',
        message:
          feedData?.error?.message ||
          `Facebook multi-image post failed (HTTP ${feedRes.status}).`,
        publishedAt: nowIso,
      };
    }
    return {
      connectionId: connection.id,
      platform: 'facebook',
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId: feedData.id,
      remoteUrl: `https://www.facebook.com/${encodeURIComponent(feedData.id)}`,
      message: `Published ${mediaFbids.length}-image post to Facebook Page "${connection.accountLabel}".`,
      publishedAt: nowIso,
    };
  } catch (err) {
    return {
      connectionId: connection.id,
      platform: 'facebook',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error publishing FB multi-image post.',
      publishedAt: nowIso,
    };
  }
}

async function publishCarouselToInstagram(
  connection: StoredConnection,
  caption: string,
  imageUrls: string[]
): Promise<CustomPostTargetResult> {
  const nowIso = new Date().toISOString();
  const creds = decryptCredentials(connection.encryptedCredentials);
  const igUserId = creds?.igUserId?.trim() || '';
  const token = creds?.accessToken?.trim() || '';
  if (!igUserId || !token) {
    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: 'Instagram Account ID or access token missing. Reconnect in Connections.',
      publishedAt: nowIso,
    };
  }

  try {
    const childIds: string[] = [];
    for (const imgUrl of imageUrls.slice(0, MAX_CAROUSEL_IMAGES)) {
      const childRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_url: imgUrl,
            is_carousel_item: true,
            access_token: token,
          }),
          signal: AbortSignal.timeout(20_000),
        }
      );
      const childData = (await childRes.json().catch(() => null)) as {
        id?: string;
        error?: { message?: string };
      } | null;
      if (!childRes.ok || !childData?.id) {
        return {
          connectionId: connection.id,
          platform: 'instagram',
          accountLabel: connection.accountLabel,
          status: childRes.status === 429 ? 'rate_limited' : 'failed',
          message:
            childData?.error?.message ||
            `Instagram carousel item upload failed (HTTP ${childRes.status}).`,
          publishedAt: nowIso,
        };
      }
      childIds.push(childData.id);
    }

    const parentRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_type: 'CAROUSEL',
          children: childIds.join(','),
          caption: caption.slice(0, 2200),
          access_token: token,
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const parentData = (await parentRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!parentRes.ok || !parentData?.id) {
      return {
        connectionId: connection.id,
        platform: 'instagram',
        accountLabel: connection.accountLabel,
        status: parentRes.status === 429 ? 'rate_limited' : 'failed',
        message:
          parentData?.error?.message ||
          `Instagram carousel container creation failed (HTTP ${parentRes.status}).`,
        publishedAt: nowIso,
      };
    }

    const pubRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: parentData.id,
          access_token: token,
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const pubData = (await pubRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!pubRes.ok || !pubData?.id) {
      return {
        connectionId: connection.id,
        platform: 'instagram',
        accountLabel: connection.accountLabel,
        status: 'failed',
        message:
          pubData?.error?.message ||
          `Instagram carousel publish failed (HTTP ${pubRes.status}).`,
        publishedAt: nowIso,
      };
    }

    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId: pubData.id,
      message: `Published ${childIds.length}-image carousel to Instagram "${connection.accountLabel}".`,
      publishedAt: nowIso,
    };
  } catch (err) {
    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error publishing Instagram carousel.',
      publishedAt: nowIso,
    };
  }
}

async function publishVideoToFacebookPage(
  connection: StoredConnection,
  caption: string,
  videoUrl: string
): Promise<CustomPostTargetResult> {
  const nowIso = new Date().toISOString();
  const creds = decryptCredentials(connection.encryptedCredentials);
  const pageId = creds?.pageId?.trim() || '';
  const token = creds?.pageAccessToken?.trim() || '';
  if (!pageId || !token) {
    return {
      connectionId: connection.id,
      platform: 'facebook',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: 'Facebook Page ID or Page Access Token could not be read. Reconnect in Connections.',
      publishedAt: nowIso,
    };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_url: videoUrl,
          description: caption,
          access_token: token,
        }),
        signal: AbortSignal.timeout(30_000),
      }
    );
    const data = (await res.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!res.ok || !data?.id) {
      return {
        connectionId: connection.id,
        platform: 'facebook',
        accountLabel: connection.accountLabel,
        status: res.status === 429 ? 'rate_limited' : 'failed',
        message: data?.error?.message || `Facebook Page video upload failed (HTTP ${res.status}).`,
        publishedAt: nowIso,
      };
    }
    return {
      connectionId: connection.id,
      platform: 'facebook',
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId: data.id,
      remoteUrl: `https://www.facebook.com/${encodeURIComponent(pageId)}/videos/${encodeURIComponent(data.id)}`,
      message: `Published video to Facebook Page "${connection.accountLabel}".`,
      publishedAt: nowIso,
    };
  } catch (err) {
    return {
      connectionId: connection.id,
      platform: 'facebook',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error uploading video to Facebook Page.',
      publishedAt: nowIso,
    };
  }
}

async function publishVideoToInstagram(
  connection: StoredConnection,
  caption: string,
  videoUrl: string,
  thumbnailUrl?: string
): Promise<CustomPostTargetResult> {
  const nowIso = new Date().toISOString();
  const creds = decryptCredentials(connection.encryptedCredentials);
  const igUserId = creds?.igUserId?.trim() || '';
  const token = creds?.accessToken?.trim() || '';
  if (!igUserId || !token) {
    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: 'Instagram Account ID or access token missing. Reconnect in Connections.',
      publishedAt: nowIso,
    };
  }

  try {
    const payload: Record<string, unknown> = {
      media_type: 'REELS',
      video_url: videoUrl,
      caption: caption.slice(0, 2200),
      access_token: token,
    };
    if (thumbnailUrl) {
      payload.cover_url = thumbnailUrl;
    }

    const createRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const createData = (await createRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!createRes.ok || !createData?.id) {
      return {
        connectionId: connection.id,
        platform: 'instagram',
        accountLabel: connection.accountLabel,
        status: createRes.status === 429 ? 'rate_limited' : 'failed',
        message:
          createData?.error?.message ||
          `Instagram Reel container failed (HTTP ${createRes.status}).`,
        publishedAt: nowIso,
      };
    }

    const creationId = createData.id;
    let ready = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await new Promise((r) => setTimeout(r, 3000));
      const statusRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(creationId)}?fields=status_code&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      const statusData = (await statusRes.json().catch(() => null)) as {
        status_code?: string;
      } | null;
      if (statusData?.status_code === 'FINISHED') {
        ready = true;
        break;
      }
      if (statusData?.status_code === 'ERROR') {
        return {
          connectionId: connection.id,
          platform: 'instagram',
          accountLabel: connection.accountLabel,
          status: 'failed',
          message: 'Instagram rejected the video URL (ensure direct public MP4/MOV HTTPS link).',
          publishedAt: nowIso,
        };
      }
    }

    if (!ready) {
      return {
        connectionId: connection.id,
        platform: 'instagram',
        accountLabel: connection.accountLabel,
        status: 'failed',
        message: 'Instagram is still processing the video. Try a smaller MP4 or wait a moment.',
        publishedAt: nowIso,
      };
    }

    const pubRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: creationId,
          access_token: token,
        }),
        signal: AbortSignal.timeout(20_000),
      }
    );
    const pubData = (await pubRes.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!pubRes.ok || !pubData?.id) {
      return {
        connectionId: connection.id,
        platform: 'instagram',
        accountLabel: connection.accountLabel,
        status: 'failed',
        message:
          pubData?.error?.message || `Instagram Reel publish failed (HTTP ${pubRes.status}).`,
        publishedAt: nowIso,
      };
    }

    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId: pubData.id,
      message: `Published Reel video to Instagram "${connection.accountLabel}".${thumbnailUrl ? ' Cover thumbnail attached.' : ''}`,
      publishedAt: nowIso,
    };
  } catch (err) {
    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error publishing Instagram video.',
      publishedAt: nowIso,
    };
  }
}

async function publishVideoToTelegram(
  connection: StoredConnection,
  caption: string,
  videoUrl: string,
  thumbnailUrl?: string
): Promise<CustomPostTargetResult> {
  const nowIso = new Date().toISOString();
  const creds = decryptCredentials(connection.encryptedCredentials);
  const botToken = creds?.botToken?.trim() || '';
  const chatId = creds?.chatId?.trim() || '';
  if (!botToken || !chatId) {
    return {
      connectionId: connection.id,
      platform: 'telegram',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: 'Telegram Bot Token or Chat ID missing. Reconnect in Connections.',
      publishedAt: nowIso,
    };
  }

  try {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      video: videoUrl,
      caption: caption.slice(0, 1024),
    };
    if (thumbnailUrl) {
      payload.thumbnail = thumbnailUrl;
    }

    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendVideo`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25_000),
      }
    );
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    } | null;
    if (!res.ok || !data?.ok) {
      return {
        connectionId: connection.id,
        platform: 'telegram',
        accountLabel: connection.accountLabel,
        status: 'failed',
        message: data?.description || `Telegram sendVideo failed (HTTP ${res.status}).`,
        publishedAt: nowIso,
      };
    }
    return {
      connectionId: connection.id,
      platform: 'telegram',
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId:
        data.result?.message_id !== undefined ? String(data.result.message_id) : undefined,
      message: `Published video to Telegram "${connection.accountLabel}".`,
      publishedAt: nowIso,
    };
  } catch (err) {
    return {
      connectionId: connection.id,
      platform: 'telegram',
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error sending Telegram video.',
      publishedAt: nowIso,
    };
  }
}

async function postFirstComment(
  connection: StoredConnection,
  remotePostId: string,
  commentText: string
): Promise<CustomPostFirstCommentResult> {
  const nowIso = new Date().toISOString();
  if (!FIRST_COMMENT_SUPPORTED_PLATFORMS.has(connection.platform)) {
    return {
      connectionId: connection.id,
      platform: connection.platform,
      accountLabel: connection.accountLabel,
      status: 'unsupported',
      message: 'Official connector does not support automatic first comment.',
      createdAt: nowIso,
    };
  }

  const creds = decryptCredentials(connection.encryptedCredentials);
  const token =
    connection.platform === 'facebook'
      ? creds?.pageAccessToken?.trim() || ''
      : creds?.accessToken?.trim() || '';
  if (!token) {
    return {
      connectionId: connection.id,
      platform: connection.platform,
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: 'Missing access token for first comment.',
      createdAt: nowIso,
    };
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(remotePostId)}/comments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commentText.slice(0, 2200),
          access_token: token,
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );
    const data = (await res.json().catch(() => null)) as {
      id?: string;
      error?: { message?: string };
    } | null;
    if (!res.ok || !data?.id) {
      return {
        connectionId: connection.id,
        platform: connection.platform,
        accountLabel: connection.accountLabel,
        status: 'failed',
        message: data?.error?.message || `First comment failed (HTTP ${res.status}).`,
        createdAt: nowIso,
      };
    }
    return {
      connectionId: connection.id,
      platform: connection.platform,
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId: data.id,
      message: 'First comment posted via Official API.',
      createdAt: nowIso,
    };
  } catch (err) {
    return {
      connectionId: connection.id,
      platform: connection.platform,
      accountLabel: connection.accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error posting first comment.',
      createdAt: nowIso,
    };
  }
}

export function computeNextQueueSlotIso(posts: CustomPostRecord[], userId: string): string {
  const twoHoursMs = 2 * 60 * 60 * 1000;
  let latestMs = Date.now();
  for (const p of posts) {
    if (p.userId !== userId) continue;
    if (p.status !== 'scheduled' && p.status !== 'queued') continue;
    if (!p.scheduledAt) continue;
    const ts = new Date(p.scheduledAt).getTime();
    if (Number.isFinite(ts) && ts > latestMs) {
      latestMs = ts;
    }
  }
  const rawNext = latestMs + twoHoursMs;
  const rounded = new Date(rawNext);
  rounded.setMinutes(0, 0, 0);
  if (rounded.getTime() <= Date.now() + 5 * 60 * 1000) {
    rounded.setTime(rounded.getTime() + 60 * 60 * 1000);
  }
  return rounded.toISOString();
}

export function validateCustomPostInput(input: Record<string, unknown>):
  | {
      ok: true;
      title?: string;
      caption: string;
      platformCaptions: Partial<Record<PlatformId, string>>;
      hashtags?: string;
      mentions?: string;
      platformHashtags: Partial<Record<PlatformId, string>>;
      mediaType: CustomPostMediaType;
      mediaUrl?: string;
      mediaUrls: string[];
      platformMediaUrls: Partial<Record<PlatformId, string[]>>;
      thumbnailUrl?: string;
      linkUrl?: string;
      productLinkUrl?: string;
      ctaText?: string;
      firstComment?: string;
      targetConnectionIds: string[];
      scheduledAt: string | null;
      timezone?: string;
      recurrence: CustomPostRecurrence;
      recurrenceEndAt: string | null;
    }
  | { ok: false; error: string } {
  const caption = typeof input.caption === 'string' ? input.caption.trim() : '';
  if (!caption || caption.length > 5000) {
    return { ok: false, error: 'Caption is required and must be under 5000 characters.' };
  }

  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 120)
      : undefined;

  const hashtags =
    typeof input.hashtags === 'string' && input.hashtags.trim()
      ? input.hashtags.trim().slice(0, 500)
      : undefined;

  const mentions =
    typeof input.mentions === 'string' && input.mentions.trim()
      ? input.mentions.trim().slice(0, 400)
      : undefined;

  const ctaText =
    typeof input.ctaText === 'string' && input.ctaText.trim()
      ? input.ctaText.trim().slice(0, 180)
      : undefined;

  const firstComment =
    typeof input.firstComment === 'string' && input.firstComment.trim()
      ? input.firstComment.trim().slice(0, 2200)
      : undefined;

  const mediaType: CustomPostMediaType =
    input.mediaType === 'image' ||
    input.mediaType === 'carousel' ||
    input.mediaType === 'video'
      ? input.mediaType
      : 'none';

  let mediaUrl: string | undefined;
  let mediaUrls: string[] = [];

  if (mediaType === 'carousel') {
    const rawList = Array.isArray(input.mediaUrls) ? input.mediaUrls : [];
    const cleaned: string[] = [];
    for (const item of rawList) {
      if (typeof item !== 'string' || !item.trim()) continue;
      const parsed = validatePublicHttpsUrl(item.trim());
      if (!parsed) {
        return {
          ok: false,
          error: 'Every carousel image URL must be a valid public HTTPS link.',
        };
      }
      cleaned.push(parsed.toString());
    }
    if (cleaned.length < 2) {
      return {
        ok: false,
        error: 'Carousel posts require at least 2 public HTTPS image URLs.',
      };
    }
    if (cleaned.length > MAX_CAROUSEL_IMAGES) {
      return {
        ok: false,
        error: `Carousel supports up to ${MAX_CAROUSEL_IMAGES} images.`,
      };
    }
    mediaUrls = cleaned;
    mediaUrl = cleaned[0];
  } else if (mediaType === 'image' || mediaType === 'video') {
    const rawMedia =
      typeof input.mediaUrl === 'string' && input.mediaUrl.trim()
        ? input.mediaUrl.trim()
        : Array.isArray(input.mediaUrls) && typeof input.mediaUrls[0] === 'string'
          ? input.mediaUrls[0].trim()
          : '';
    const parsed = validatePublicHttpsUrl(rawMedia);
    if (!parsed) {
      return {
        ok: false,
        error: `Provide a valid public HTTPS ${mediaType} URL (private or localhost links are blocked).`,
      };
    }
    mediaUrl = parsed.toString();
    mediaUrls = [mediaUrl];
  }

  let thumbnailUrl: string | undefined;
  if (typeof input.thumbnailUrl === 'string' && input.thumbnailUrl.trim()) {
    const parsedThumb = validatePublicHttpsUrl(input.thumbnailUrl.trim());
    if (!parsedThumb) {
      return {
        ok: false,
        error: 'Thumbnail URL must be a valid public HTTPS image URL.',
      };
    }
    thumbnailUrl = parsedThumb.toString();
  }

  let linkUrl: string | undefined;
  if (typeof input.linkUrl === 'string' && input.linkUrl.trim()) {
    const parsedLink = validatePublicWebUrl(input.linkUrl.trim());
    if (!parsedLink) {
      return { ok: false, error: 'Website link URL must be a valid public HTTP/HTTPS address.' };
    }
    linkUrl = parsedLink.toString();
  }

  let productLinkUrl: string | undefined;
  if (typeof input.productLinkUrl === 'string' && input.productLinkUrl.trim()) {
    const parsedProduct = validatePublicWebUrl(input.productLinkUrl.trim());
    if (!parsedProduct) {
      return { ok: false, error: 'Product link URL must be a valid public HTTP/HTTPS address.' };
    }
    productLinkUrl = parsedProduct.toString();
  }

  const targetIdsRaw = Array.isArray(input.targetConnectionIds)
    ? input.targetConnectionIds
    : [];
  const targetConnectionIds = Array.from(
    new Set(
      targetIdsRaw
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => id.length >= 3 && id.length <= 100)
    )
  );
  if (targetConnectionIds.length === 0) {
    return {
      ok: false,
      error: 'Select at least one connected Page or account to publish to.',
    };
  }

  let scheduledAt: string | null = null;
  if (typeof input.scheduledAt === 'string' && input.scheduledAt.trim()) {
    const parsedDate = new Date(input.scheduledAt.trim());
    if (Number.isNaN(parsedDate.getTime())) {
      return { ok: false, error: 'Scheduled date/time is invalid.' };
    }
    scheduledAt = parsedDate.toISOString();
  }

  const timezone =
    typeof input.timezone === 'string' && input.timezone.trim()
      ? input.timezone.trim().slice(0, 64)
      : undefined;

  const recurrence: CustomPostRecurrence =
    input.recurrence === 'daily' ||
    input.recurrence === 'weekly' ||
    input.recurrence === 'monthly'
      ? input.recurrence
      : 'none';

  let recurrenceEndAt: string | null = null;
  if (typeof input.recurrenceEndAt === 'string' && input.recurrenceEndAt.trim()) {
    const parsedEnd = new Date(input.recurrenceEndAt.trim());
    if (Number.isNaN(parsedEnd.getTime())) {
      return { ok: false, error: 'Recurring end date is invalid.' };
    }
    recurrenceEndAt = parsedEnd.toISOString();
  }

  const platformCaptions: Partial<Record<PlatformId, string>> = {};
  if (input.platformCaptions && typeof input.platformCaptions === 'object') {
    for (const [k, v] of Object.entries(input.platformCaptions as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        platformCaptions[k as PlatformId] = v.trim().slice(0, 5000);
      }
    }
  }

  const platformHashtags: Partial<Record<PlatformId, string>> = {};
  if (input.platformHashtags && typeof input.platformHashtags === 'object') {
    for (const [k, v] of Object.entries(input.platformHashtags as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        platformHashtags[k as PlatformId] = v.trim().slice(0, 500);
      }
    }
  }

  const platformMediaUrls: Partial<Record<PlatformId, string[]>> = {};
  if (input.platformMediaUrls && typeof input.platformMediaUrls === 'object') {
    for (const [k, v] of Object.entries(input.platformMediaUrls as Record<string, unknown>)) {
      if (!Array.isArray(v)) continue;
      const validList: string[] = [];
      for (const rawUrl of v) {
        if (typeof rawUrl !== 'string' || !rawUrl.trim()) continue;
        const parsed = validatePublicHttpsUrl(rawUrl.trim());
        if (!parsed) {
          return {
            ok: false,
            error: `Platform media URL for "${k}" must be a valid public HTTPS link.`,
          };
        }
        validList.push(parsed.toString());
      }
      if (validList.length > 0) {
        platformMediaUrls[k as PlatformId] = validList.slice(0, MAX_CAROUSEL_IMAGES);
      }
    }
  }

  return {
    ok: true,
    title,
    caption,
    platformCaptions,
    hashtags,
    mentions,
    platformHashtags,
    mediaType,
    mediaUrl,
    mediaUrls,
    platformMediaUrls,
    thumbnailUrl,
    linkUrl,
    productLinkUrl,
    ctaText,
    firstComment,
    targetConnectionIds,
    scheduledAt,
    timezone,
    recurrence,
    recurrenceEndAt,
  };
}

export async function dispatchCustomPost(postId: string): Promise<CustomPostRecord | null> {
  if (runningCustomPostIds.has(postId)) {
    return null;
  }
  runningCustomPostIds.add(postId);

  try {
    const db = await refreshDbFromD1();
    const post = (db.customPosts ?? []).find((p) => p.id === postId);
    if (!post) return null;

    const userConnections = db.connections.filter((c) => c.userId === post.userId);
    const sharedImageCache: ImageByteCache = new Map();

    // Preserve already-succeeded target results to prevent duplicate publishing on retry.
    const existingSuccessByConn = new Map<string, CustomPostTargetResult>();
    for (const prev of post.results ?? []) {
      if (prev.status === 'success') {
        existingSuccessByConn.set(prev.connectionId, prev);
      }
    }
    const existingCommentByConn = new Map<string, CustomPostFirstCommentResult>();
    for (const prev of post.firstCommentResults ?? []) {
      if (prev.status === 'success') {
        existingCommentByConn.set(prev.connectionId, prev);
      }
    }

    const results: CustomPostTargetResult[] = [];
    const firstCommentResults: CustomPostFirstCommentResult[] = [];
    let skippedAlreadyPublished = 0;

    for (const connId of post.targetConnectionIds) {
      const alreadyOk = existingSuccessByConn.get(connId);
      if (alreadyOk) {
        results.push(alreadyOk);
        const existingCmt = existingCommentByConn.get(connId);
        if (existingCmt) firstCommentResults.push(existingCmt);
        skippedAlreadyPublished += 1;
        continue;
      }

      const conn = userConnections.find((c) => c.id === connId);
      const nowIso = new Date().toISOString();

      if (!conn) {
        results.push({
          connectionId: connId,
          platform: 'facebook',
          accountLabel: 'Removed Account',
          status: 'skipped',
          message: 'Selected Page/account was removed from Connections.',
          publishedAt: nowIso,
        });
        continue;
      }

      if (!conn.enabled) {
        results.push({
          connectionId: conn.id,
          platform: conn.platform,
          accountLabel: conn.accountLabel,
          status: 'skipped',
          message: `"${conn.accountLabel}" is paused in Connections.`,
          publishedAt: nowIso,
        });
        continue;
      }

      const composedText = composePostTextForPlatform(post, conn.platform);
      const mediaUrls = resolveMediaUrlsForPlatform(post, conn.platform);
      let targetResult: CustomPostTargetResult;

      if (post.mediaType === 'video' && mediaUrls[0]) {
        if (conn.platform === 'facebook') {
          targetResult = await publishVideoToFacebookPage(conn, composedText, mediaUrls[0]);
        } else if (conn.platform === 'instagram') {
          targetResult = await publishVideoToInstagram(
            conn,
            composedText,
            mediaUrls[0],
            post.thumbnailUrl
          );
        } else if (conn.platform === 'telegram') {
          targetResult = await publishVideoToTelegram(
            conn,
            composedText,
            mediaUrls[0],
            post.thumbnailUrl
          );
        } else {
          const content = buildBundleForCustomPost(post, conn.platform, undefined, mediaUrls[0]);
          const outcome = await publishWithFailover({
            platform: conn.platform,
            connections: [conn],
            content,
            sources: [],
            imageCache: sharedImageCache,
          });
          targetResult = {
            connectionId: conn.id,
            platform: conn.platform,
            accountLabel: conn.accountLabel,
            status: outcome.result.status,
            remoteId: outcome.result.remoteId,
            remoteUrl: outcome.result.remoteUrl,
            message:
              outcome.result.status === 'success'
                ? `${outcome.result.message} (video link included)`
                : outcome.result.message,
            publishedAt: outcome.result.publishedAt,
          };
        }
      } else if (mediaUrls.length >= 2 && (post.mediaType === 'carousel' || post.mediaType === 'image')) {
        if (conn.platform === 'facebook') {
          targetResult = await publishCarouselToFacebookPage(conn, composedText, mediaUrls);
        } else if (conn.platform === 'instagram') {
          targetResult = await publishCarouselToInstagram(conn, composedText, mediaUrls);
        } else {
          const content = buildBundleForCustomPost(post, conn.platform, mediaUrls[0]);
          const outcome = await publishWithFailover({
            platform: conn.platform,
            connections: [conn],
            content,
            sources: [],
            imageCache: sharedImageCache,
          });
          targetResult = {
            connectionId: conn.id,
            platform: conn.platform,
            accountLabel: conn.accountLabel,
            status: outcome.result.status,
            remoteId: outcome.result.remoteId,
            remoteUrl: outcome.result.remoteUrl,
            message:
              outcome.result.status === 'success'
                ? `${outcome.result.message} (first image sent; multi-image carousel not supported on this connector)`
                : outcome.result.message,
            publishedAt: outcome.result.publishedAt,
          };
        }
      } else {
        const firstImage = post.mediaType === 'image' || post.mediaType === 'carousel' ? mediaUrls[0] : undefined;
        const content = buildBundleForCustomPost(post, conn.platform, firstImage);
        const outcome = await publishWithFailover({
          platform: conn.platform,
          connections: [conn],
          content,
          sources: [],
          imageCache: sharedImageCache,
        });
        targetResult = {
          connectionId: conn.id,
          platform: conn.platform,
          accountLabel: conn.accountLabel,
          status: outcome.result.status,
          remoteId: outcome.result.remoteId,
          remoteUrl: outcome.result.remoteUrl,
          message: outcome.result.message,
          publishedAt: outcome.result.publishedAt,
        };
      }

      results.push(targetResult);

      if (targetResult.status === 'success' && post.firstComment?.trim() && targetResult.remoteId) {
        const commentRes = await postFirstComment(
          conn,
          targetResult.remoteId,
          post.firstComment.trim()
        );
        firstCommentResults.push(commentRes);
      }
    }

    const successes = results.filter((r) => r.status === 'success').length;
    const failures = results.filter(
      (r) => r.status === 'failed' || r.status === 'rate_limited'
    ).length;

    let nextStatus: CustomPostStatus = 'draft';
    if (successes > 0 && failures === 0) nextStatus = 'published';
    else if (successes > 0 && failures > 0) nextStatus = 'partial';
    else if (failures > 0 || results.length > 0) nextStatus = 'failed';

    const finishedIso = new Date().toISOString();
    let updatedPost: CustomPostRecord | null = null;

    await saveDb((draft) => {
      draft.customPosts ??= [];
      const target = draft.customPosts.find((p) => p.id === postId);
      if (!target) return;
      target.status = nextStatus;
      target.results = results;
      target.firstCommentResults = firstCommentResults;
      target.publishedAt = successes > 0 ? target.publishedAt || finishedIso : target.publishedAt;
      target.updatedAt = finishedIso;

      // Spawn the next recurring occurrence as a fresh draft-clean scheduled post (never re-publish same ID).
      if (
        successes > 0 &&
        target.recurrence &&
        target.recurrence !== 'none' &&
        target.scheduledAt
      ) {
        const nextOccIso = computeNextRecurrenceIso(target.scheduledAt, target.recurrence);
        const endMs = target.recurrenceEndAt ? new Date(target.recurrenceEndAt).getTime() : null;
        const alreadySpawned = draft.customPosts.some(
          (p) => p.parentRecurringId === target.id
        );
        if (
          nextOccIso &&
          !alreadySpawned &&
          (endMs === null || !Number.isFinite(endMs) || new Date(nextOccIso).getTime() <= endMs)
        ) {
          const nextId = `cpost_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          draft.customPosts.unshift({
            ...structuredClone(target),
            id: nextId,
            status: 'scheduled',
            scheduledAt: nextOccIso,
            publishedAt: null,
            results: [],
            firstCommentResults: [],
            parentRecurringId: target.id,
            createdAt: finishedIso,
            updatedAt: finishedIso,
          });
        }
      }

      updatedPost = structuredClone(target);

      appendLog(draft, {
        userId: target.userId,
        type: 'publish',
        platform: 'system',
        status: successes > 0 && failures === 0 ? 'success' : successes > 0 ? 'warning' : 'error',
        message: `Custom post "${target.title || target.caption.slice(0, 48)}" dispatched (${successes} succeeded, ${failures} failed${skippedAlreadyPublished > 0 ? `, ${skippedAlreadyPublished} kept without re-posting` : ''}).`,
      });
    });

    return updatedPost;
  } finally {
    runningCustomPostIds.delete(postId);
  }
}

export async function runDueCustomPosts(): Promise<number> {
  const db = await refreshDbFromD1();
  const queueSettings = await loadAllQueueSettings();
  const nowMs = Date.now();
  const due = (db.customPosts ?? []).filter((p) => {
    if ((p.status !== 'scheduled' && p.status !== 'queued') || !p.scheduledAt) return false;
    if (p.status === 'queued' && queueSettings[p.userId]?.paused) {
      return false;
    }
    const ts = new Date(p.scheduledAt).getTime();
    return Number.isFinite(ts) && ts <= nowMs;
  });

  let processed = 0;
  for (const post of due) {
    await dispatchCustomPost(post.id);
    processed += 1;
  }
  return processed;
}

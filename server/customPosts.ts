import type {
  CustomPostRecord,
  CustomPostStatus,
  CustomPostTargetResult,
  GeneratedContentBundle,
  PlatformId,
} from '../src/types.ts';
import { decryptCredentials } from './crypto.ts';
import {
  publishWithFailover,
  validatePublicHttpsUrl,
  validatePublicWebUrl,
  type ImageByteCache,
} from './publishers.ts';
import { appendLog, refreshDbFromD1, saveDb, type StoredConnection } from './store.ts';

const runningCustomPostIds = new Set<string>();

function buildBundleForCustomPost(
  post: CustomPostRecord,
  platform: PlatformId,
  includeVideoLinkFallback = false
): GeneratedContentBundle {
  const override = post.platformCaptions?.[platform]?.trim();
  const baseCaption = override || post.caption.trim();
  const linkUrl = post.linkUrl?.trim() || '';
  const videoFallback =
    includeVideoLinkFallback && post.mediaType === 'video' && post.mediaUrl?.trim()
      ? `\n\n${post.mediaUrl.trim()}`
      : '';
  const linkSuffix =
    linkUrl && !baseCaption.includes(linkUrl) ? `\n\n${linkUrl}` : '';
  const fullText = `${baseCaption}${linkSuffix}${videoFallback}`.trim();

  const title = post.title?.trim() || baseCaption.split('\n')[0]?.slice(0, 90) || 'Custom Post';

  return {
    seoTitle: title,
    seoSlug: title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'custom-post',
    metaDescription: baseCaption.slice(0, 155),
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
    imageUrl: post.mediaType === 'image' ? post.mediaUrl?.trim() || undefined : undefined,
    smartLinkUrl: linkUrl || undefined,
  };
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
  videoUrl: string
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
    const createRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_type: 'REELS',
          video_url: videoUrl,
          caption: caption.slice(0, 2200),
          access_token: token,
        }),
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
        message: createData?.error?.message || `Instagram Reel container failed (HTTP ${createRes.status}).`,
        publishedAt: nowIso,
      };
    }

    const creationId = createData.id;
    // Brief status polling so Meta finishes ingesting smaller video URLs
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
        message: pubData?.error?.message || `Instagram Reel publish failed (HTTP ${pubRes.status}).`,
        publishedAt: nowIso,
      };
    }

    return {
      connectionId: connection.id,
      platform: 'instagram',
      accountLabel: connection.accountLabel,
      status: 'success',
      remoteId: pubData.id,
      message: `Published Reel video to Instagram "${connection.accountLabel}".`,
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
  videoUrl: string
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
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendVideo`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          video: videoUrl,
          caption: caption.slice(0, 1024),
        }),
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

export function validateCustomPostInput(input: Record<string, unknown>):
  | {
      ok: true;
      title?: string;
      caption: string;
      platformCaptions: Partial<Record<PlatformId, string>>;
      mediaType: 'none' | 'image' | 'video';
      mediaUrl?: string;
      linkUrl?: string;
      targetConnectionIds: string[];
      scheduledAt: string | null;
      timezone?: string;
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

  const mediaType =
    input.mediaType === 'image' || input.mediaType === 'video' ? input.mediaType : 'none';

  let mediaUrl: string | undefined;
  if (mediaType !== 'none') {
    const rawMedia = typeof input.mediaUrl === 'string' ? input.mediaUrl.trim() : '';
    const parsed = validatePublicHttpsUrl(rawMedia);
    if (!parsed) {
      return {
        ok: false,
        error: `Provide a valid public HTTPS ${mediaType} URL (private or localhost links are blocked).`,
      };
    }
    mediaUrl = parsed.toString();
  }

  let linkUrl: string | undefined;
  if (typeof input.linkUrl === 'string' && input.linkUrl.trim()) {
    const parsedLink = validatePublicWebUrl(input.linkUrl.trim());
    if (!parsedLink) {
      return { ok: false, error: 'Optional link URL must be a valid public HTTP/HTTPS address.' };
    }
    linkUrl = parsedLink.toString();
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

  const platformCaptions: Partial<Record<PlatformId, string>> = {};
  if (input.platformCaptions && typeof input.platformCaptions === 'object') {
    for (const [k, v] of Object.entries(input.platformCaptions as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        platformCaptions[k as PlatformId] = v.trim().slice(0, 5000);
      }
    }
  }

  return {
    ok: true,
    title,
    caption,
    platformCaptions,
    mediaType,
    mediaUrl,
    linkUrl,
    targetConnectionIds,
    scheduledAt,
    timezone,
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
    const results: CustomPostTargetResult[] = [];

    for (const connId of post.targetConnectionIds) {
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

      const captionForPlatform = post.platformCaptions?.[conn.platform]?.trim() || post.caption.trim();
      const captionWithLink =
        post.linkUrl && !captionForPlatform.includes(post.linkUrl)
          ? `${captionForPlatform}\n\n${post.linkUrl}`
          : captionForPlatform;

      if (post.mediaType === 'video' && post.mediaUrl) {
        if (conn.platform === 'facebook') {
          results.push(await publishVideoToFacebookPage(conn, captionWithLink, post.mediaUrl));
          continue;
        }
        if (conn.platform === 'instagram') {
          results.push(await publishVideoToInstagram(conn, captionWithLink, post.mediaUrl));
          continue;
        }
        if (conn.platform === 'telegram') {
          results.push(await publishVideoToTelegram(conn, captionWithLink, post.mediaUrl));
          continue;
        }
      }

      const content = buildBundleForCustomPost(
        post,
        conn.platform,
        post.mediaType === 'video' && Boolean(post.mediaUrl)
      );
      const outcome = await publishWithFailover({
        platform: conn.platform,
        connections: [conn],
        content,
        sources: [],
        imageCache: sharedImageCache,
      });

      results.push({
        connectionId: conn.id,
        platform: conn.platform,
        accountLabel: conn.accountLabel,
        status: outcome.result.status,
        remoteId: outcome.result.remoteId,
        remoteUrl: outcome.result.remoteUrl,
        message:
          post.mediaType === 'video' &&
          outcome.result.status === 'success' &&
          conn.platform !== 'facebook' &&
          conn.platform !== 'instagram' &&
          conn.platform !== 'telegram'
            ? `${outcome.result.message} (video link included)`
            : outcome.result.message,
        publishedAt: outcome.result.publishedAt,
      });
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
      target.publishedAt = successes > 0 ? finishedIso : target.publishedAt;
      target.updatedAt = finishedIso;
      updatedPost = structuredClone(target);

      appendLog(draft, {
        userId: target.userId,
        type: 'publish',
        platform: 'system',
        status: successes > 0 && failures === 0 ? 'success' : successes > 0 ? 'warning' : 'error',
        message: `Custom post "${target.title || target.caption.slice(0, 48)}" dispatched (${successes} succeeded, ${failures} failed).`,
      });
    });

    return updatedPost;
  } finally {
    runningCustomPostIds.delete(postId);
  }
}

export async function runDueCustomPosts(): Promise<number> {
  const db = await refreshDbFromD1();
  const nowMs = Date.now();
  const due = (db.customPosts ?? []).filter((p) => {
    if (p.status !== 'scheduled' || !p.scheduledAt) return false;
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

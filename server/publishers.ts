import type {
  GeneratedContentBundle,
  PlatformId,
  PlatformPublishResult,
  PostRecord,
  RemoteDeletePlatformResult,
} from '../src/types.ts';
import { refreshBloggerAccessToken } from './bloggerOAuth.ts';
import { decryptCredentials, encryptCredentials } from './crypto.ts';
import { isCloudflareWorkerRuntime } from './env.ts';
import { updateConnectionCredentialsFast, type StoredConnection } from './store.ts';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_.-]{1,128}$/;

export function validatePublicWebUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return null;

    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.arpa') ||
      host === '0.0.0.0' ||
      host.includes(':') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host)
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function validatePublicHttpsUrl(rawUrl: string): URL | null {
  const parsed = validatePublicWebUrl(rawUrl);
  if (!parsed || parsed.protocol !== 'https:') return null;
  return parsed;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function articleTextToSafeHtml(
  articleText: string,
  metaDescription: string,
  sources: { title: string; uri: string }[],
  imageUrl?: string,
  imageAlt?: string,
  imageAttribution?: string,
  options?: {
    smartLinkUrl?: string;
    smartLinkText?: string;
  }
): string {
  const lines = articleText.split(/\r?\n/);
  const htmlBlocks: string[] = [];

  const validSmartLink = options?.smartLinkUrl ? validatePublicWebUrl(options.smartLinkUrl) : null;
  const safeSmartHref = validSmartLink ? escapeHtml(validSmartLink.toString()) : null;
  const safeSmartLabel = escapeHtml(
    options?.smartLinkText?.trim() || '👉 Read Full Story & Exclusive Update →'
  );

  const validHeroImage = imageUrl ? validatePublicHttpsUrl(imageUrl) : null;
  if (validHeroImage) {
    const imgTag = `<img src="${escapeHtml(
      validHeroImage.toString()
    )}" alt="${escapeHtml(
      imageAlt || 'Article cover image'
    )}" style="max-width:100%;height:auto;border-radius:8px;display:block;" />`;
    const wrappedImg = safeSmartHref
      ? `<a href="${safeSmartHref}" target="_blank" rel="noopener noreferrer nofollow sponsored" style="display:block;text-decoration:none;">${imgTag}</a>`
      : imgTag;
    const captionHtml = imageAttribution?.trim()
      ? `<figcaption style="font-size:12px;color:#64748b;margin-top:6px;">${escapeHtml(
          imageAttribution.trim()
        )}</figcaption>`
      : '';
    htmlBlocks.push(`<figure style="margin:0 0 18px 0;">${wrappedImg}${captionHtml}</figure>`);
  }

  if (metaDescription.trim()) {
    const safeMeta = escapeHtml(metaDescription.trim());
    if (safeSmartHref) {
      htmlBlocks.push(
        `<p><em><a href="${safeSmartHref}" target="_blank" rel="noopener noreferrer nofollow sponsored" style="color:#1d4ed8;text-decoration:underline;">${safeMeta}</a></em></p>`
      );
    } else {
      htmlBlocks.push(`<p><em>${safeMeta}</em></p>`);
    }
  }

  const bodyBlocks: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('### ')) {
      bodyBlocks.push(`<h3>${escapeHtml(line.slice(4).trim())}</h3>`);
    } else if (line.startsWith('## ')) {
      bodyBlocks.push(`<h2>${escapeHtml(line.slice(3).trim())}</h2>`);
    } else if (line.startsWith('# ')) {
      bodyBlocks.push(`<h2>${escapeHtml(line.slice(2).trim())}</h2>`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      bodyBlocks.push(`<p>&bull; ${escapeHtml(line.slice(2).trim())}</p>`);
    } else {
      bodyBlocks.push(`<p>${escapeHtml(line)}</p>`);
    }
  }

  if (safeSmartHref && bodyBlocks.length > 0) {
    const midIndex = Math.max(1, Math.floor(bodyBlocks.length / 2));
    const midCta = `<p style="margin:16px 0;"><a href="${safeSmartHref}" target="_blank" rel="noopener noreferrer nofollow sponsored" style="color:#1d4ed8;font-weight:700;text-decoration:underline;">${safeSmartLabel}</a></p>`;
    bodyBlocks.splice(midIndex, 0, midCta);
  }

  htmlBlocks.push(...bodyBlocks);

  if (safeSmartHref) {
    htmlBlocks.push(
      `<p style="margin:18px 0;"><a href="${safeSmartHref}" target="_blank" rel="noopener noreferrer nofollow sponsored" style="display:inline-block;padding:10px 16px;background:#1d4ed8;color:#ffffff;font-weight:700;border-radius:8px;text-decoration:none;">${safeSmartLabel}</a></p>`
    );
  }

  if (sources.length > 0) {
    const validLinks = sources
      .filter((s) => {
        try {
          const u = new URL(s.uri);
          return u.protocol === 'http:' || u.protocol === 'https:';
        } catch {
          return false;
        }
      })
      .map(
        (s) =>
          `<li><a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title)}</a></li>`
      );
    if (validLinks.length > 0) {
      htmlBlocks.push(`<h3>Sources &amp; References</h3><ul>${validLinks.join('')}</ul>`);
    }
  }

  return htmlBlocks.join('\n');
}

export function sortPlatformsBlogFirst(platforms: PlatformId[]): PlatformId[] {
  const blogOrder: PlatformId[] = [];
  const socialOrder: PlatformId[] = [];
  for (const p of platforms) {
    if (p === 'blogger' || p === 'wordpress') {
      blogOrder.push(p);
    } else {
      socialOrder.push(p);
    }
  }
  return [...blogOrder, ...socialOrder];
}

function fitTextWithTrailingLink(
  headline: string,
  teaser: string,
  ctaPrefix: string,
  url: string,
  maxChars: number
): string {
  const suffix = `\n\n${ctaPrefix} ${url}`;
  const available = maxChars - suffix.length;
  if (available <= 20) {
    return `${headline.slice(0, Math.max(10, maxChars - url.length - 1))} ${url}`.slice(0, maxChars);
  }

  const cleanHeadline = headline.trim();
  const cleanTeaser = teaser.trim();
  const combined = cleanTeaser && cleanTeaser !== cleanHeadline
    ? `${cleanHeadline}\n\n${cleanTeaser}`
    : cleanHeadline;

  if (combined.length <= available) {
    return `${combined}${suffix}`;
  }

  if (cleanHeadline.length + 12 <= available && cleanTeaser) {
    const remainingForTeaser = available - cleanHeadline.length - 3;
    const clippedTeaser = cleanTeaser.slice(0, Math.max(0, remainingForTeaser - 1)).trim();
    return `${cleanHeadline}\n\n${clippedTeaser}…${suffix}`;
  }

  return `${cleanHeadline.slice(0, Math.max(1, available - 1)).trim()}…${suffix}`;
}

function appendUtmParamsToUrl(
  rawUrl: string,
  platform: PlatformId,
  campaignHint?: string
): string {
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has('utm_source')) {
      u.searchParams.set('utm_source', platform);
    }
    if (!u.searchParams.has('utm_medium')) {
      u.searchParams.set('utm_medium', 'social');
    }
    if (!u.searchParams.has('utm_campaign')) {
      const cleanCampaign = (campaignHint || 'postpulse')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);
      u.searchParams.set('utm_campaign', cleanCampaign || 'postpulse');
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function buildBlogLinkedSocialContent(
  content: GeneratedContentBundle,
  rawBlogUrl: string,
  options?: {
    appendUtm?: boolean;
    targetPlatform?: PlatformId;
    campaignHint?: string;
  }
): GeneratedContentBundle {
  const validBlogUrl = validatePublicHttpsUrl(rawBlogUrl);
  if (!validBlogUrl) return content;

  const baseBlogUrl = validBlogUrl.toString();
  const campaignHint = options?.campaignHint || content.seoSlug || 'postpulse';
  const urlFor = (platform: PlatformId): string =>
    options?.appendUtm ? appendUtmParamsToUrl(baseBlogUrl, platform, campaignHint) : baseBlogUrl;
  const activeBlogUrl = options?.targetPlatform ? urlFor(options.targetPlatform) : baseBlogUrl;

  const headline = (content.seoTitle || '').trim();
  const teaser = (content.socialTeaser || content.metaDescription || content.researchSummary || '').trim();
  const tagsLine =
    content.bloggerTags.length > 0
      ? content.bloggerTags
          .slice(0, 5)
          .map((t) => `#${t.replace(/[^a-zA-Z0-9\p{L}]/gu, '')}`)
          .filter((t) => t.length > 1)
          .join(' ')
      : '';

  const fbUrl = urlFor('facebook');
  const liUrl = urlFor('linkedin');
  const igUrl = urlFor('instagram');
  const bskyUrl = urlFor('bluesky');
  const xUrl = urlFor('x');
  const thUrl = urlFor('threads');
  const mastUrl = urlFor('mastodon');
  const tgUrl = urlFor('telegram');

  const facebookBase = `${headline}\n\n${teaser}\n\nRead the full article: ${fbUrl}`;
  const linkedinBase = `${headline}\n\n${teaser}\n\nRead the full article: ${liUrl}`;
  const telegramBase = `${headline}\n\n${teaser}\n\nRead the full article: ${tgUrl}`;
  const instagramBase = `${headline}\n\n${teaser}\n\nRead full article: ${igUrl}${
    tagsLine ? `\n\n${tagsLine}` : ''
  }`;

  const xThreadBase =
    Array.isArray(content.xThread) && content.xThread.length > 0
      ? content.xThread.map((part, idx, arr) => {
          if (idx === arr.length - 1) {
            return fitTextWithTrailingLink(
              String(part ?? '').replace(/\s*https?:\/\/\S+/g, '').trim(),
              '',
              'Full story:',
              xUrl,
              280
            );
          }
          return String(part ?? '').slice(0, 280);
        })
      : [];

  return {
    ...content,
    blogPostUrl: activeBlogUrl,
    facebookPost: facebookBase.slice(0, 4800),
    linkedinPost: `${linkedinBase}${tagsLine ? `\n\n${tagsLine}` : ''}`.slice(0, 3000),
    instagramCaption: instagramBase.slice(0, 2200),
    blueskyPost: fitTextWithTrailingLink(headline, teaser, 'Read more:', bskyUrl, 300),
    xPost: fitTextWithTrailingLink(headline, teaser, 'Read:', xUrl, 280),
    xThread: xThreadBase,
    threadsPost: fitTextWithTrailingLink(headline, teaser, 'Read full story:', thUrl, 500),
    mastodonPost: fitTextWithTrailingLink(headline, teaser, 'Read full story:', mastUrl, 500),
    telegramPost: `${telegramBase}${tagsLine ? `\n\n${tagsLine}` : ''}`.slice(0, 4000),
  };
}

function buildBlueskyUrlFacets(text: string): Array<{
  index: { byteStart: number; byteEnd: number };
  features: Array<{ $type: string; uri: string }>;
}> {
  const facets: Array<{
    index: { byteStart: number; byteEnd: number };
    features: Array<{ $type: string; uri: string }>;
  }> = [];
  const urlRegex = /https:\/\/[^\s]+/g;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(text)) !== null) {
    const uri = match[0].replace(/[.,!?;:)]+$/, '');
    const startChar = match.index;
    const byteStart = Buffer.byteLength(text.slice(0, startChar), 'utf8');
    const byteEnd = byteStart + Buffer.byteLength(uri, 'utf8');
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
    });
  }
  return facets;
}

interface FetchRetryOutcome {
  response: Response;
  rateLimitRemaining?: number;
  rateLimitResetAt?: string;
}

async function fetchWithRateLimitRetry(
  url: string,
  init: RequestInit,
  maxRetries = isCloudflareWorkerRuntime() ? 0 : 1
): Promise<FetchRetryOutcome> {
  let attempt = 0;
  let lastResponse: Response | null = null;

  while (attempt <= maxRetries) {
    const response = await fetch(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(20000),
    });
    lastResponse = response;

    const remHeader = response.headers.get('x-rate-limit-remaining');
    const resetHeader = response.headers.get('x-rate-limit-reset');
    const retryAfterHeader = response.headers.get('retry-after');

    const rateLimitRemaining = remHeader ? Number.parseInt(remHeader, 10) : undefined;
    let rateLimitResetAt: string | undefined;
    if (resetHeader) {
      const epochSec = Number.parseInt(resetHeader, 10);
      if (Number.isFinite(epochSec)) {
        rateLimitResetAt = new Date(epochSec * 1000).toISOString();
      }
    } else if (retryAfterHeader) {
      const waitSec = Number.parseInt(retryAfterHeader, 10);
      if (Number.isFinite(waitSec)) {
        rateLimitResetAt = new Date(Date.now() + waitSec * 1000).toISOString();
      }
    }

    if (response.status === 429 || response.status === 503) {
      if (attempt < maxRetries) {
        const retrySec = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : 2;
        const waitMs = Math.max(200, Math.min(Number.isFinite(retrySec) ? retrySec * 1000 : 1500, 2500));
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        attempt += 1;
        continue;
      }
      return { response, rateLimitRemaining, rateLimitResetAt };
    }

    return { response, rateLimitRemaining, rateLimitResetAt };
  }

  return { response: lastResponse! };
}

export interface FetchedImagePayload {
  bytes: Uint8Array;
  contentType: string;
  ext: string;
}

export type ImageByteCache = Map<string, Promise<FetchedImagePayload | null>>;

const IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_SHARED_IMAGE_BYTES = 4_500_000;

async function downloadPublicHttpsImage(rawUrl: string): Promise<FetchedImagePayload | null> {
  let currentUrl = validatePublicHttpsUrl(rawUrl);
  if (!currentUrl) return null;

  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= 2; hop += 1) {
      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'image/jpeg,image/png,image/webp,image/gif,image/*',
          'User-Agent': 'PostPulse/1.0',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!location || hop === 2) return null;
        const redirected = validatePublicHttpsUrl(new URL(location, currentUrl).toString());
        if (!redirected) return null;
        currentUrl = redirected;
        continue;
      }

      response = res;
      break;
    }

    if (!response || !response.ok) {
      await response?.body?.cancel().catch(() => {});
      return null;
    }

    const rawMime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const ext = IMAGE_MIME_TO_EXT[rawMime];
    if (!ext) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    const declaredLength = Number.parseInt(response.headers.get('content-length') || '', 10);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_SHARED_IMAGE_BYTES) {
      await response.body?.cancel().catch(() => {});
      return null;
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_SHARED_IMAGE_BYTES) {
      return null;
    }

    return {
      bytes,
      contentType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
      ext,
    };
  } catch {
    return null;
  }
}

async function fetchValidatedImageBytes(
  rawUrl: string,
  maxBytes = MAX_SHARED_IMAGE_BYTES,
  imageCache?: ImageByteCache
): Promise<FetchedImagePayload | null> {
  const validUrl = validatePublicHttpsUrl(rawUrl);
  if (!validUrl) return null;

  const cacheKey = validUrl.toString();
  let pending = imageCache?.get(cacheKey);
  if (!pending) {
    pending = downloadPublicHttpsImage(cacheKey);
    imageCache?.set(cacheKey, pending);
  }

  const payload = await pending;
  if (!payload || payload.bytes.byteLength > maxBytes) {
    return null;
  }
  return payload;
}

export interface PublishInvocationOutput {
  result: PlatformPublishResult;
  rateLimitRemaining?: number;
  rateLimitResetAt?: string;
  failoverNotes?: string[];
}

async function publishSingleAccount(params: {
  platform: PlatformId;
  connection: StoredConnection;
  content: GeneratedContentBundle;
  sources: { title: string; uri: string }[];
  useXThread?: boolean;
  imageCache?: ImageByteCache;
}): Promise<PublishInvocationOutput> {
  const { platform, connection, content, sources, useXThread, imageCache } = params;
  const nowIso = new Date().toISOString();

  const creds = decryptCredentials(connection.encryptedCredentials);
  if (!creds) {
    return {
      result: {
        platform,
        accountId: connection.id,
        accountLabel: connection.accountLabel,
        status: 'failed',
        message: 'Stored credentials could not be decrypted. Please update this account in Connections.',
        publishedAt: nowIso,
      },
    };
  }

  try {
    if (platform === 'blogger') {
      const blogId = (creds.blogId ?? '').trim();
      if (!SAFE_ID_REGEX.test(blogId)) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Blogger Blog ID.',
            publishedAt: nowIso,
          },
        };
      }

      let accessToken = await resolveBloggerAccessToken({
        connectionId: connection.id,
        creds,
      });
      if (!accessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Missing Blogger OAuth Access Token. Connect with Google or enter a valid token.',
            publishedAt: nowIso,
          },
        };
      }

      const htmlBody = articleTextToSafeHtml(
        content.bloggerArticleText,
        content.metaDescription,
        sources,
        content.imageUrl,
        content.seoTitle,
        content.imageAttribution,
        {
          smartLinkUrl: content.smartLinkUrl,
          smartLinkText: content.smartLinkText,
        }
      );

      const safeTitle = (content.seoTitle ?? '').trim() || 'Untitled Post';
      const safeLabels = Array.isArray(content.bloggerTags)
        ? content.bloggerTags
            .map((t) => (typeof t === 'string' ? t.replace(/,/g, '').trim() : ''))
            .filter(Boolean)
            .slice(0, 20)
        : [];

      const postPayload = JSON.stringify({
        kind: 'blogger#post',
        blog: { id: blogId },
        title: safeTitle,
        content: htmlBody,
        ...(safeLabels.length > 0 ? { labels: safeLabels } : {}),
      });

      const endpoint = `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/`;
      let outcome = await fetchWithRateLimitRetry(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: postPayload,
      });

      if (outcome.response.status === 401 && creds.refreshToken) {
        accessToken = await resolveBloggerAccessToken({
          connectionId: connection.id,
          creds,
          forceRefresh: true,
        });
        if (accessToken) {
          outcome = await fetchWithRateLimitRetry(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: postPayload,
          });
        }
      }

      const { response, rateLimitRemaining, rateLimitResetAt } = outcome;

      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };

      if (response.status === 429) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'rate_limited',
            httpStatus: 429,
            message: data.error?.message || 'Blogger API rate limit reached.',
            publishedAt: nowIso,
          },
        };
      }

      if (!response.ok) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            httpStatus: response.status,
            message: data.error?.message || `Blogger API returned HTTP ${response.status}.`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining,
        rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: response.status,
          remoteId: data.id,
          remoteUrl: data.url,
          message: `Published article to Blogger via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'instagram') {
      const igUserId = (creds.igUserId ?? '').trim();
      const postImageRaw = (content.imageUrl ?? '').trim();
      const fallbackImageRaw = (creds.defaultImageUrl ?? '').trim();
      const accessToken = (creds.accessToken ?? '').trim();
      const validImageUrl =
        validatePublicHttpsUrl(postImageRaw) ?? validatePublicHttpsUrl(fallbackImageRaw);

      if (!SAFE_ID_REGEX.test(igUserId) || !accessToken || !validImageUrl) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Instagram Account ID, Access Token, or non-HTTPS cover image URL.',
            publishedAt: nowIso,
          },
        };
      }

      // Step 1: Create media container
      const containerParams = new URLSearchParams({
        image_url: validImageUrl.toString(),
        caption: content.instagramCaption.slice(0, 2200),
        access_token: accessToken,
      });

      const containerRes = await fetchWithRateLimitRetry(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: containerParams.toString(),
        }
      );

      const containerData = (await containerRes.response.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string; code?: number };
      };

      if (!containerRes.response.ok || !containerData.id) {
        return {
          rateLimitRemaining: containerRes.rateLimitRemaining,
          rateLimitResetAt: containerRes.rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: containerRes.response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: containerRes.response.status,
            message:
              containerData.error?.message ||
              `Instagram container creation failed (HTTP ${containerRes.response.status}).`,
            publishedAt: nowIso,
          },
        };
      }

      // Step 2: Publish container
      const publishParams = new URLSearchParams({
        creation_id: containerData.id,
        access_token: accessToken,
      });

      const pubRes = await fetchWithRateLimitRetry(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: publishParams.toString(),
        }
      );

      const pubData = (await pubRes.response.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

      if (!pubRes.response.ok) {
        return {
          rateLimitRemaining: pubRes.rateLimitRemaining,
          rateLimitResetAt: pubRes.rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: pubRes.response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: pubRes.response.status,
            message: pubData.error?.message || `Instagram publish failed (HTTP ${pubRes.response.status}).`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining: pubRes.rateLimitRemaining,
        rateLimitResetAt: pubRes.rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: pubRes.response.status,
          remoteId: pubData.id,
          message: `Published post to Instagram via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'bluesky') {
      const handle = (creds.handle ?? '').trim().replace(/^@/, '');
      const appPassword = (creds.appPassword ?? '').trim();
      if (!handle || !appPassword) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Missing Bluesky handle or App Password.',
            publishedAt: nowIso,
          },
        };
      }

      const sessionRes = await fetchWithRateLimitRetry(
        'https://bsky.social/xrpc/com.atproto.server.createSession',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: handle, password: appPassword }),
        }
      );

      const sessionData = (await sessionRes.response.json().catch(() => ({}))) as {
        accessJwt?: string;
        did?: string;
        message?: string;
      };

      if (!sessionRes.response.ok || !sessionData.accessJwt || !sessionData.did) {
        return {
          rateLimitRemaining: sessionRes.rateLimitRemaining,
          rateLimitResetAt: sessionRes.rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: sessionRes.response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: sessionRes.response.status,
            message:
              sessionData.message ||
              `Bluesky authentication failed (HTTP ${sessionRes.response.status}).`,
            publishedAt: nowIso,
          },
        };
      }

      const blueskyText = content.blueskyPost.slice(0, 300);
      const facets = buildBlueskyUrlFacets(blueskyText);
      const postRecord: Record<string, unknown> = {
        $type: 'app.bsky.feed.post',
        text: blueskyText,
        createdAt: nowIso,
      };
      if (facets.length > 0) {
        postRecord.facets = facets;
      }

      if (content.imageUrl) {
        const img = await fetchValidatedImageBytes(content.imageUrl, 950_000, imageCache);
        if (img) {
          try {
            const uploadRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.uploadBlob', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${sessionData.accessJwt}`,
                'Content-Type': img.contentType,
              },
              body: Buffer.from(img.bytes),
              signal: AbortSignal.timeout(15000),
            });
            if (uploadRes.ok) {
              const uploadData = (await uploadRes.json().catch(() => ({}))) as {
                blob?: Record<string, unknown>;
              };
              if (uploadData.blob) {
                postRecord.embed = {
                  $type: 'app.bsky.embed.images',
                  images: [
                    {
                      alt: (content.seoTitle || 'Post cover image').slice(0, 300),
                      image: uploadData.blob,
                    },
                  ],
                };
              }
            }
          } catch {
            // Fall back to text + link post if image upload fails
          }
        }
      }

      const postRes = await fetchWithRateLimitRetry(
        'https://bsky.social/xrpc/com.atproto.repo.createRecord',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${sessionData.accessJwt}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            repo: sessionData.did,
            collection: 'app.bsky.feed.post',
            record: postRecord,
          }),
        }
      );

      const postData = (await postRes.response.json().catch(() => ({}))) as {
        uri?: string;
        message?: string;
      };

      if (!postRes.response.ok) {
        return {
          rateLimitRemaining: postRes.rateLimitRemaining,
          rateLimitResetAt: postRes.rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: postRes.response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: postRes.response.status,
            message: postData.message || `Bluesky post failed (HTTP ${postRes.response.status}).`,
            publishedAt: nowIso,
          },
        };
      }

      const rkey = postData.uri?.split('/').pop();
      const remoteUrl = rkey
        ? `https://bsky.app/profile/${encodeURIComponent(handle)}/post/${encodeURIComponent(rkey)}`
        : undefined;

      return {
        rateLimitRemaining: postRes.rateLimitRemaining,
        rateLimitResetAt: postRes.rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: postRes.response.status,
          remoteId: postData.uri,
          remoteUrl,
          message: `Published post to Bluesky via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'facebook') {
      const pageId = (creds.pageId ?? '').trim();
      const pageAccessToken = (creds.pageAccessToken ?? '').trim();
      if (!SAFE_ID_REGEX.test(pageId) || !pageAccessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Facebook Page ID or missing Page Access Token.',
            publishedAt: nowIso,
          },
        };
      }

      const validPostImage = content.imageUrl ? validatePublicHttpsUrl(content.imageUrl) : null;
      const endpoint = validPostImage
        ? `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`
        : `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`;
      const bodyParams = validPostImage
        ? new URLSearchParams({
            url: validPostImage.toString(),
            caption: content.facebookPost,
            access_token: pageAccessToken,
          })
        : new URLSearchParams({
            message: content.facebookPost,
            access_token: pageAccessToken,
          });

      const { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: bodyParams.toString(),
        }
      );

      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string; code?: number };
      };

      if (response.status === 429 || data.error?.code === 4 || data.error?.code === 17) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'rate_limited',
            httpStatus: response.status,
            message: data.error?.message || 'Facebook Graph API rate limit exceeded.',
            publishedAt: nowIso,
          },
        };
      }

      if (!response.ok) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            httpStatus: response.status,
            message: data.error?.message || `Facebook Graph API returned HTTP ${response.status}.`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining,
        rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: response.status,
          remoteId: data.id,
          remoteUrl: data.id ? `https://www.facebook.com/${encodeURIComponent(data.id)}` : undefined,
          message: `Published post to Facebook Page via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'x') {
      const accessToken = (creds.accessToken ?? '').trim();
      if (!accessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Missing X OAuth 2.0 User Access Token.',
            publishedAt: nowIso,
          },
        };
      }

      let uploadedMediaId: string | undefined;
      if (content.imageUrl) {
        const img = await fetchValidatedImageBytes(content.imageUrl, 4_500_000, imageCache);
        if (img) {
          try {
            const form = new FormData();
            form.append('media', new Blob([Buffer.from(img.bytes)], { type: img.contentType }), `cover.${img.ext}`);
            form.append('media_category', 'tweet_image');
            const mediaRes = await fetch('https://api.x.com/2/media/upload', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
              },
              body: form,
              signal: AbortSignal.timeout(20000),
            });
            if (mediaRes.ok) {
              const mediaData = (await mediaRes.json().catch(() => ({}))) as {
                data?: { id?: string };
              };
              if (mediaData.data?.id) {
                uploadedMediaId = mediaData.data.id;
              }
            }
          } catch {
            // Fall back cleanly to text + link post if X media upload is unsupported/unavailable
          }
        }
      }

      const tweetsToSend =
        useXThread && content.xThread.length > 0
          ? content.xThread.map((t) => t.slice(0, 280))
          : [content.xPost.slice(0, 280)];

      let previousTweetId: string | undefined;
      let firstTweetId: string | undefined;
      let lastOutcome: FetchRetryOutcome | null = null;

      for (const tweetText of tweetsToSend) {
        const payload: Record<string, unknown> = { text: tweetText };
        if (previousTweetId) {
          payload.reply = { in_reply_to_tweet_id: previousTweetId };
        }
        if (!firstTweetId && uploadedMediaId) {
          payload.media = { media_ids: [uploadedMediaId] };
        }

        let outcome = await fetchWithRateLimitRetry('https://api.twitter.com/2/tweets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        let data = (await outcome.response.json().catch(() => ({}))) as {
          data?: { id?: string };
          detail?: string;
          title?: string;
        };

        if (
          payload.media &&
          !outcome.response.ok &&
          outcome.response.status !== 429 &&
          outcome.response.status !== 401
        ) {
          delete payload.media;
          outcome = await fetchWithRateLimitRetry('https://api.twitter.com/2/tweets', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });
          data = (await outcome.response.json().catch(() => ({}))) as {
            data?: { id?: string };
            detail?: string;
            title?: string;
          };
        }

        lastOutcome = outcome;

        if (outcome.response.status === 429) {
          return {
            rateLimitRemaining: outcome.rateLimitRemaining,
            rateLimitResetAt: outcome.rateLimitResetAt,
            result: {
              platform,
              accountId: connection.id,
              accountLabel: connection.accountLabel,
              status: 'rate_limited',
              httpStatus: 429,
              message: data.detail || 'X API rate limit exceeded.',
              publishedAt: nowIso,
            },
          };
        }

        if (!outcome.response.ok || !data.data?.id) {
          return {
            rateLimitRemaining: outcome.rateLimitRemaining,
            rateLimitResetAt: outcome.rateLimitResetAt,
            result: {
              platform,
              accountId: connection.id,
              accountLabel: connection.accountLabel,
              status: 'failed',
              httpStatus: outcome.response.status,
              message: data.detail || data.title || `X API returned HTTP ${outcome.response.status}.`,
              publishedAt: nowIso,
            },
          };
        }

        if (!firstTweetId) firstTweetId = data.data.id;
        previousTweetId = data.data.id;
      }

      return {
        rateLimitRemaining: lastOutcome?.rateLimitRemaining,
        rateLimitResetAt: lastOutcome?.rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: lastOutcome?.response.status ?? 201,
          remoteId: firstTweetId,
          remoteUrl: firstTweetId
            ? `https://x.com/i/web/status/${encodeURIComponent(firstTweetId)}`
            : undefined,
          message:
            tweetsToSend.length > 1
              ? `Published ${tweetsToSend.length}-part thread to X via ${connection.accountLabel}.`
              : `Published post to X via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'linkedin') {
      const authorUrn = (creds.authorUrn ?? '').trim();
      const accessToken = (creds.accessToken ?? '').trim();
      if (!authorUrn.startsWith('urn:li:') || !accessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid LinkedIn Author URN or missing Access Token.',
            publishedAt: nowIso,
          },
        };
      }

      let linkedInAssetUrn: string | undefined;
      if (content.imageUrl) {
        const img = await fetchValidatedImageBytes(content.imageUrl, 4_500_000, imageCache);
        if (img) {
          try {
            const regRes = await fetch('https://api.linkedin.com/v2/assets?action=registerUpload', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
                'X-Restli-Protocol-Version': '2.0.0',
              },
              body: JSON.stringify({
                registerUploadRequest: {
                  recipes: ['urn:li:digitalmediaRecipe:feedshare-image'],
                  owner: authorUrn,
                  serviceRelationships: [
                    {
                      relationshipType: 'OWNER',
                      identifier: 'urn:li:usergeneratedcontent',
                    },
                  ],
                },
              }),
              signal: AbortSignal.timeout(15000),
            });
            if (regRes.ok) {
              const regData = (await regRes.json().catch(() => ({}))) as {
                value?: {
                  asset?: string;
                  uploadMechanism?: {
                    'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'?: {
                      uploadUrl?: string;
                    };
                  };
                };
              };
              const uploadUrl =
                regData.value?.uploadMechanism?.[
                  'com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'
                ]?.uploadUrl;
              const assetUrn = regData.value?.asset;
              if (uploadUrl && assetUrn && validatePublicHttpsUrl(uploadUrl)) {
                const putRes = await fetch(uploadUrl, {
                  method: 'PUT',
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': img.contentType,
                  },
                  body: Buffer.from(img.bytes),
                  signal: AbortSignal.timeout(20000),
                });
                if (putRes.ok) {
                  linkedInAssetUrn = assetUrn;
                }
              }
            }
          } catch {
            // Fall back cleanly to text-only LinkedIn post
          }
        }
      }

      const buildLinkedInPayload = (assetUrn?: string) => ({
        author: authorUrn,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': assetUrn
            ? {
                shareCommentary: { text: content.linkedinPost.slice(0, 3000) },
                shareMediaCategory: 'IMAGE',
                media: [
                  {
                    status: 'READY',
                    media: assetUrn,
                    title: { text: (content.seoTitle || 'Article cover').slice(0, 200) },
                  },
                ],
              }
            : {
                shareCommentary: { text: content.linkedinPost.slice(0, 3000) },
                shareMediaCategory: 'NONE',
              },
        },
        visibility: {
          'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC',
        },
      });

      let { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        'https://api.linkedin.com/v2/ugcPosts',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'X-Restli-Protocol-Version': '2.0.0',
          },
          body: JSON.stringify(buildLinkedInPayload(linkedInAssetUrn)),
        }
      );

      if (linkedInAssetUrn && !response.ok && response.status !== 429 && response.status !== 401) {
        const fallbackRes = await fetchWithRateLimitRetry('https://api.linkedin.com/v2/ugcPosts', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'X-Restli-Protocol-Version': '2.0.0',
          },
          body: JSON.stringify(buildLinkedInPayload(undefined)),
        });
        response = fallbackRes.response;
        rateLimitRemaining = fallbackRes.rateLimitRemaining;
        rateLimitResetAt = fallbackRes.rateLimitResetAt;
      }

      const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!response.ok) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: response.status,
            message: data.message || `LinkedIn API returned HTTP ${response.status}.`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining,
        rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: response.status,
          remoteId: data.id,
          message: `Published post to LinkedIn via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'threads') {
      const threadsUserId = (creds.threadsUserId ?? '').trim();
      const accessToken = (creds.accessToken ?? '').trim();
      if (!SAFE_ID_REGEX.test(threadsUserId) || !accessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Threads User ID or missing Access Token.',
            publishedAt: nowIso,
          },
        };
      }

      const validThreadsImage = content.imageUrl ? validatePublicHttpsUrl(content.imageUrl) : null;
      const threadsText = content.threadsPost.slice(0, 500);
      const createContainer = async (withImageUrl: string | null) => {
        const params = new URLSearchParams(
          withImageUrl
            ? {
                media_type: 'IMAGE',
                image_url: withImageUrl,
                text: threadsText,
                access_token: accessToken,
              }
            : {
                media_type: 'TEXT',
                text: threadsText,
                access_token: accessToken,
              }
        );
        return fetchWithRateLimitRetry(
          `https://graph.threads.net/v1.0/${encodeURIComponent(threadsUserId)}/threads`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: params.toString(),
          }
        );
      };

      let createRes = await createContainer(validThreadsImage ? validThreadsImage.toString() : null);
      let createData = (await createRes.response.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

      if (
        validThreadsImage &&
        (!createRes.response.ok || !createData.id) &&
        createRes.response.status !== 429 &&
        createRes.response.status !== 401
      ) {
        createRes = await createContainer(null);
        createData = (await createRes.response.json().catch(() => ({}))) as {
          id?: string;
          error?: { message?: string };
        };
      }

      if (!createRes.response.ok || !createData.id) {
        return {
          rateLimitRemaining: createRes.rateLimitRemaining,
          rateLimitResetAt: createRes.rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: createRes.response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: createRes.response.status,
            message:
              createData.error?.message ||
              `Threads container creation failed (HTTP ${createRes.response.status}).`,
            publishedAt: nowIso,
          },
        };
      }

      const pubParams = new URLSearchParams({
        creation_id: createData.id,
        access_token: accessToken,
      });

      const pubRes = await fetchWithRateLimitRetry(
        `https://graph.threads.net/v1.0/${encodeURIComponent(threadsUserId)}/threads_publish`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: pubParams.toString(),
        }
      );

      const pubData = (await pubRes.response.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

      if (!pubRes.response.ok) {
        return {
          rateLimitRemaining: pubRes.rateLimitRemaining,
          rateLimitResetAt: pubRes.rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: pubRes.response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: pubRes.response.status,
            message: pubData.error?.message || `Threads publish failed (HTTP ${pubRes.response.status}).`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining: pubRes.rateLimitRemaining,
        rateLimitResetAt: pubRes.rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: pubRes.response.status,
          remoteId: pubData.id,
          message: `Published post to Threads via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'mastodon') {
      const instance = validatePublicHttpsUrl(creds.instanceUrl ?? '');
      const accessToken = (creds.accessToken ?? '').trim();
      if (!instance || !accessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Mastodon HTTPS instance URL or missing Access Token.',
            publishedAt: nowIso,
          },
        };
      }

      let mastodonMediaId: string | undefined;
      if (content.imageUrl) {
        const img = await fetchValidatedImageBytes(content.imageUrl, 4_500_000, imageCache);
        if (img) {
          try {
            const buildMediaForm = () => {
              const form = new FormData();
              form.append(
                'file',
                new Blob([Buffer.from(img.bytes)], { type: img.contentType }),
                `cover.${img.ext}`
              );
              form.append('description', (content.seoTitle || 'Post cover image').slice(0, 400));
              return form;
            };
            let mediaRes = await fetch(`${instance.origin}/api/v2/media`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${accessToken}` },
              body: buildMediaForm(),
              signal: AbortSignal.timeout(20000),
            });
            if (mediaRes.status === 404) {
              mediaRes = await fetch(`${instance.origin}/api/v1/media`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${accessToken}` },
                body: buildMediaForm(),
                signal: AbortSignal.timeout(20000),
              });
            }
            if (mediaRes.ok) {
              const mediaData = (await mediaRes.json().catch(() => ({}))) as { id?: string };
              if (mediaData.id) {
                mastodonMediaId = String(mediaData.id);
                if (mediaRes.status === 202) {
                  await new Promise((resolve) => setTimeout(resolve, 1200));
                }
              }
            }
          } catch {
            // Fall back cleanly to text-only Mastodon status
          }
        }
      }

      const mastodonBody = (mediaId?: string) =>
        JSON.stringify({
          status: (content.mastodonPost || content.threadsPost).slice(0, 500),
          visibility: 'public',
          ...(mediaId ? { media_ids: [mediaId] } : {}),
        });

      let { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        `${instance.origin}/api/v1/statuses`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: mastodonBody(mastodonMediaId),
        }
      );

      if (mastodonMediaId && !response.ok && response.status !== 429 && response.status !== 401) {
        const fallbackRes = await fetchWithRateLimitRetry(`${instance.origin}/api/v1/statuses`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: mastodonBody(undefined),
        });
        response = fallbackRes.response;
        rateLimitRemaining = fallbackRes.rateLimitRemaining;
        rateLimitResetAt = fallbackRes.rateLimitResetAt;
      }

      const data = (await response.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: string;
      };

      if (!response.ok) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: response.status,
            message: data.error || `Mastodon API returned HTTP ${response.status}.`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining,
        rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: response.status,
          remoteId: data.id,
          remoteUrl: data.url,
          message: `Published status to Mastodon via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'telegram') {
      const chatId = (creds.chatId ?? '').trim();
      const botToken = (creds.botToken ?? '').trim();
      if (!chatId || !/^[0-9]+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Telegram Chat ID or Bot Token format.',
            publishedAt: nowIso,
          },
        };
      }

      const telegramParts = [content.seoTitle];
      const hasSocialTeaserFlow = Boolean(content.blogPostUrl && content.socialTeaser);
      if (hasSocialTeaserFlow) {
        telegramParts.push(content.socialTeaser!);
        telegramParts.push(`Read full article: ${content.blogPostUrl}`);
      } else {
        telegramParts.push(content.researchSummary);
        telegramParts.push(content.xPost);
      }
      const telegramText =
        !hasSocialTeaserFlow && content.telegramPost?.trim()
          ? content.telegramPost.trim().slice(0, 4000)
          : telegramParts.filter(Boolean).join('\n\n');
      const validPostImage = content.imageUrl ? validatePublicHttpsUrl(content.imageUrl) : null;
      const sendAsPhoto = Boolean(validPostImage && telegramText.length <= 1024);
      const { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        sendAsPhoto
          ? `https://api.telegram.org/bot${botToken}/sendPhoto`
          : `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            sendAsPhoto
              ? {
                  chat_id: chatId,
                  photo: validPostImage!.toString(),
                  caption: telegramText.slice(0, 1024),
                }
              : {
                  chat_id: chatId,
                  text: telegramText.slice(0, 4000),
                  disable_web_page_preview: false,
                }
          ),
        }
      );

      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      };

      if (!response.ok || !data.ok) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: response.status,
            message: data.description || `Telegram Bot API returned HTTP ${response.status}.`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining,
        rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: response.status,
          remoteId: data.result?.message_id ? String(data.result.message_id) : undefined,
          message: `Published broadcast to Telegram via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    if (platform === 'wordpress') {
      const site = validatePublicHttpsUrl(creds.siteUrl ?? '');
      const username = (creds.username ?? '').trim();
      const appPassword = (creds.appPassword ?? '').trim();
      if (!site || !username || !appPassword) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid WordPress HTTPS URL, username, or Application Password.',
            publishedAt: nowIso,
          },
        };
      }

      const authToken = Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64');
      const htmlBody = articleTextToSafeHtml(
        content.bloggerArticleText,
        content.metaDescription,
        sources,
        content.imageUrl,
        content.seoTitle,
        content.imageAttribution
      );

      const { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        `${site.origin}/wp-json/wp/v2/posts`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: content.seoTitle,
            content: htmlBody,
            status: 'publish',
            excerpt: content.metaDescription,
          }),
        }
      );

      const data = (await response.json().catch(() => ({}))) as {
        id?: number;
        link?: string;
        message?: string;
      };

      if (!response.ok) {
        return {
          rateLimitRemaining,
          rateLimitResetAt,
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: response.status === 429 ? 'rate_limited' : 'failed',
            httpStatus: response.status,
            message: data.message || `WordPress REST API returned HTTP ${response.status}.`,
            publishedAt: nowIso,
          },
        };
      }

      return {
        rateLimitRemaining,
        rateLimitResetAt,
        result: {
          platform,
          accountId: connection.id,
          accountLabel: connection.accountLabel,
          status: 'success',
          httpStatus: response.status,
          remoteId: data.id ? String(data.id) : undefined,
          remoteUrl: data.link,
          message: `Published article to WordPress via ${connection.accountLabel}.`,
          publishedAt: nowIso,
        },
      };
    }

    return {
      result: {
        platform,
        status: 'failed',
        message: 'Unsupported platform.',
        publishedAt: nowIso,
      },
    };
  } catch (err) {
    return {
      result: {
        platform,
        accountId: connection.id,
        accountLabel: connection.accountLabel,
        status: 'failed',
        message: err instanceof Error ? err.message : 'Network error during publishing.',
        publishedAt: nowIso,
      },
    };
  }
}

export async function publishWithFailover(params: {
  platform: PlatformId;
  connections: StoredConnection[];
  content: GeneratedContentBundle;
  sources: { title: string; uri: string }[];
  useXThread?: boolean;
  imageCache?: ImageByteCache;
}): Promise<PublishInvocationOutput> {
  const { platform, connections, content, sources, useXThread, imageCache } = params;
  const nowIso = new Date().toISOString();

  const platformAccounts = connections
    .filter((c) => c.platform === platform)
    .sort((a, b) => (a.priority ?? 1) - (b.priority ?? 1));

  if (platformAccounts.length === 0) {
    return {
      result: {
        platform,
        status: 'skipped',
        message: 'No account connected. Add primary or backup accounts in Connections.',
        publishedAt: nowIso,
      },
    };
  }

  const enabledAccounts = platformAccounts.filter((c) => c.enabled);
  if (enabledAccounts.length === 0) {
    return {
      result: {
        platform,
        status: 'skipped',
        message: 'All connected accounts for this platform are currently toggled off.',
        publishedAt: nowIso,
      },
    };
  }

  const failoverNotes: string[] = [];
  let lastOutcome: PublishInvocationOutput | null = null;

  for (let i = 0; i < enabledAccounts.length; i += 1) {
    const account = enabledAccounts[i];
    const outcome = await publishSingleAccount({
      platform,
      connection: account,
      content,
      sources,
      useXThread,
      imageCache,
    });
    lastOutcome = outcome;

    if (outcome.result.status === 'success') {
      return {
        ...outcome,
        failoverNotes,
        result: {
          ...outcome.result,
          failoverAttempts: i + 1,
        },
      };
    }

    if (i < enabledAccounts.length - 1) {
      const nextAccount = enabledAccounts[i + 1];
      failoverNotes.push(
        `${account.accountLabel} failed (${outcome.result.message}); failing over to ${nextAccount.accountLabel}.`
      );
    }
  }

  return {
    ...(lastOutcome ?? {
      result: {
        platform,
        status: 'failed',
        message: 'All connected accounts failed.',
        publishedAt: nowIso,
      },
    }),
    failoverNotes,
    result: {
      ...(lastOutcome?.result ?? {
        platform,
        status: 'failed',
        message: 'All connected accounts failed.',
        publishedAt: nowIso,
      }),
      failoverAttempts: enabledAccounts.length,
    },
  };
}

async function resolveBloggerAccessToken(params: {
  connectionId?: string;
  creds: Record<string, string>;
  forceRefresh?: boolean;
}): Promise<string> {
  const { connectionId, creds, forceRefresh = false } = params;
  const currentAccessToken = (creds.accessToken ?? '').trim();
  const refreshToken = (creds.refreshToken ?? '').trim();
  const expiresAt = Number(creds.tokenExpiresAt || '0');
  const isNearExpiry =
    expiresAt > 0 && Date.now() + 60_000 >= expiresAt;

  if (!forceRefresh && currentAccessToken && !isNearExpiry) {
    return currentAccessToken;
  }

  if (!refreshToken) {
    if (creds.authType === 'google_oauth' && expiresAt > 0 && Date.now() >= expiresAt) {
      throw new Error(
        'Google OAuth access token expired and no refresh token was saved. Please click Reconnect Google.'
      );
    }
    return currentAccessToken;
  }

  const refreshed = await refreshBloggerAccessToken(refreshToken);
  const nextExpiresAt = String(Date.now() + refreshed.expiresIn * 1000);
  creds.accessToken = refreshed.accessToken;
  creds.tokenExpiresAt = nextExpiresAt;

  if (connectionId) {
    const updatedCreds = {
      ...creds,
      accessToken: refreshed.accessToken,
      tokenExpiresAt: nextExpiresAt,
    };
    await updateConnectionCredentialsFast(
      connectionId,
      encryptCredentials(updatedCreds),
      new Date().toISOString()
    ).catch((err) => {
      console.error('Failed to persist refreshed Blogger token in D1:', err);
    });
  }

  return refreshed.accessToken;
}

export async function pingConnectionAccount(params: {
  platform: PlatformId;
  credentials: Record<string, string>;
  accountId?: string;
  accountLabel?: string;
}): Promise<import('../src/types.ts').ConnectionPingResult> {
  const { platform, credentials: creds, accountId, accountLabel } = params;
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  const timeoutSignal = () => AbortSignal.timeout(12000);
  const latency = () => Math.max(1, Date.now() - startedAt);

  try {
    if (platform === 'blogger') {
      const blogId = (creds.blogId ?? '').trim();
      if (!SAFE_ID_REGEX.test(blogId)) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid Blogger Blog ID.',
          checkedAt,
        };
      }
      let accessToken = await resolveBloggerAccessToken({
        connectionId: accountId,
        creds,
      });
      if (!accessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Missing Blogger OAuth Access Token.',
          checkedAt,
        };
      }
      const blogEndpoint = `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}`;
      let res = await fetch(blogEndpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: timeoutSignal(),
      });
      if (res.status === 401 && creds.refreshToken) {
        accessToken = await resolveBloggerAccessToken({
          connectionId: accountId,
          creds,
          forceRefresh: true,
        });
        if (accessToken) {
          res = await fetch(blogEndpoint, {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: timeoutSignal(),
          });
        }
      }
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        url?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.error?.message || `Blogger API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: data.name || data.url || data.id,
        message: `Ping OK — connected to Blogger "${data.name || blogId}"${creds.authType === 'google_oauth' ? ' (Google OAuth auto-refresh active)' : ''}.`,
        checkedAt,
      };
    }

    if (platform === 'instagram') {
      const igUserId = (creds.igUserId ?? '').trim();
      const accessToken = (creds.accessToken ?? '').trim();
      if (!SAFE_ID_REGEX.test(igUserId) || !accessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid Instagram Account ID or missing Meta Graph Access Token.',
          checkedAt,
        };
      }
      const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}`);
      url.searchParams.set('fields', 'id,username');
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url.toString(), { method: 'GET', signal: timeoutSignal() });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        username?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.id) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.error?.message || `Instagram Graph API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      const identity = data.username ? `@${data.username}` : data.id;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: identity,
        message: `Ping OK — Instagram account ${identity} reachable.`,
        checkedAt,
      };
    }

    if (platform === 'bluesky') {
      const handle = (creds.handle ?? '').trim().replace(/^@/, '');
      const appPassword = (creds.appPassword ?? '').trim();
      if (!handle || !appPassword) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Missing Bluesky handle or App Password.',
          checkedAt,
        };
      }
      const res = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: handle, password: appPassword }),
        signal: timeoutSignal(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        did?: string;
        handle?: string;
        message?: string;
      };
      if (!res.ok || !data.did) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.message || `Bluesky authentication failed (HTTP ${res.status}).`,
          checkedAt,
        };
      }
      const identity = `@${data.handle || handle}`;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: identity,
        message: `Ping OK — Bluesky session verified for ${identity}.`,
        checkedAt,
      };
    }

    if (platform === 'facebook') {
      const pageId = (creds.pageId ?? '').trim();
      const pageAccessToken = (creds.pageAccessToken ?? '').trim();
      if (!SAFE_ID_REGEX.test(pageId) || !pageAccessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid Facebook Page ID or missing Page Access Token.',
          checkedAt,
        };
      }
      const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}`);
      url.searchParams.set('fields', 'id,name');
      url.searchParams.set('access_token', pageAccessToken);
      const res = await fetch(url.toString(), { method: 'GET', signal: timeoutSignal() });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        name?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.id) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.error?.message || `Facebook Graph API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: data.name || data.id,
        message: `Ping OK — Facebook Page "${data.name || data.id}" reachable.`,
        checkedAt,
      };
    }

    if (platform === 'x') {
      const accessToken = (creds.accessToken ?? '').trim();
      if (!accessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Missing X OAuth 2.0 User Access Token.',
          checkedAt,
        };
      }
      const res = await fetch('https://api.twitter.com/2/users/me', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: timeoutSignal(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        data?: { id?: string; username?: string };
        detail?: string;
        title?: string;
      };
      if (!res.ok || !data.data?.id) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.detail || data.title || `X API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      const identity = data.data.username ? `@${data.data.username}` : data.data.id;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: identity,
        message: `Ping OK — X user ${identity} authenticated.`,
        checkedAt,
      };
    }

    if (platform === 'linkedin') {
      const authorUrn = (creds.authorUrn ?? '').trim();
      const accessToken = (creds.accessToken ?? '').trim();
      if (!authorUrn.startsWith('urn:li:') || !accessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid LinkedIn Author URN or missing Access Token.',
          checkedAt,
        };
      }
      let res = await fetch('https://api.linkedin.com/v2/userinfo', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: timeoutSignal(),
      });
      let data = (await res.json().catch(() => ({}))) as {
        sub?: string;
        name?: string;
        id?: string;
        localizedFirstName?: string;
        message?: string;
      };
      if (res.status === 401 || res.status === 403) {
        res = await fetch('https://api.linkedin.com/v2/me', {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: timeoutSignal(),
        });
        data = (await res.json().catch(() => ({}))) as typeof data;
      }
      if (!res.ok) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.message || `LinkedIn API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      const identity = data.name || data.localizedFirstName || data.sub || data.id || authorUrn;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: identity,
        message: `Ping OK — LinkedIn token valid (${identity}).`,
        checkedAt,
      };
    }

    if (platform === 'threads') {
      const threadsUserId = (creds.threadsUserId ?? '').trim();
      const accessToken = (creds.accessToken ?? '').trim();
      if (!SAFE_ID_REGEX.test(threadsUserId) || !accessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid Threads User ID or missing Access Token.',
          checkedAt,
        };
      }
      const url = new URL(`https://graph.threads.net/v1.0/${encodeURIComponent(threadsUserId)}`);
      url.searchParams.set('fields', 'id,username');
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url.toString(), { method: 'GET', signal: timeoutSignal() });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        username?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.id) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.error?.message || `Threads API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      const identity = data.username ? `@${data.username}` : data.id;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: identity,
        message: `Ping OK — Threads profile ${identity} reachable.`,
        checkedAt,
      };
    }

    if (platform === 'mastodon') {
      const instance = validatePublicHttpsUrl(creds.instanceUrl ?? '');
      const accessToken = (creds.accessToken ?? '').trim();
      if (!instance || !accessToken) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid Mastodon HTTPS instance URL or missing Access Token.',
          checkedAt,
        };
      }
      const res = await fetch(`${instance.origin}/api/v1/accounts/verify_credentials`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: timeoutSignal(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        acct?: string;
        error?: string;
      };
      if (!res.ok || !data.id) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.error || `Mastodon API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      const identity = data.acct ? `@${data.acct}` : instance.hostname;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: identity,
        message: `Ping OK — Mastodon account ${identity} verified.`,
        checkedAt,
      };
    }

    if (platform === 'telegram') {
      const chatId = (creds.chatId ?? '').trim();
      const botToken = (creds.botToken ?? '').trim();
      if (!chatId || !/^[0-9]+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid Telegram Chat ID or Bot Token format.',
          checkedAt,
        };
      }
      const meRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
        method: 'GET',
        signal: timeoutSignal(),
      });
      const meData = (await meRes.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
        result?: { username?: string };
      };
      if (!meRes.ok || !meData.ok) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: meRes.status,
          latencyMs: latency(),
          message: meData.description || `Telegram Bot getMe failed (HTTP ${meRes.status}).`,
          checkedAt,
        };
      }
      const chatRes = await fetch(
        `https://api.telegram.org/bot${botToken}/getChat?chat_id=${encodeURIComponent(chatId)}`,
        { method: 'GET', signal: timeoutSignal() }
      );
      const chatData = (await chatRes.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
        result?: { title?: string; username?: string };
      };
      if (!chatRes.ok || !chatData.ok) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: chatRes.status,
          latencyMs: latency(),
          message:
            chatData.description ||
            `Bot token valid (@${meData.result?.username ?? 'bot'}), but target chat "${chatId}" returned HTTP ${chatRes.status}.`,
          checkedAt,
        };
      }
      const botLabel = meData.result?.username ? `@${meData.result.username}` : 'Bot';
      const chatLabel = chatData.result?.title || chatData.result?.username || chatId;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: chatRes.status,
        latencyMs: latency(),
        remoteIdentity: `${botLabel} → ${chatLabel}`,
        message: `Ping OK — ${botLabel} connected to "${chatLabel}".`,
        checkedAt,
      };
    }

    if (platform === 'wordpress') {
      const site = validatePublicHttpsUrl(creds.siteUrl ?? '');
      const username = (creds.username ?? '').trim();
      const appPassword = (creds.appPassword ?? '').trim();
      if (!site || !username || !appPassword) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          latencyMs: latency(),
          message: 'Invalid WordPress HTTPS URL, username, or Application Password.',
          checkedAt,
        };
      }
      const authToken = Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64');
      const res = await fetch(`${site.origin}/wp-json/wp/v2/users/me`, {
        method: 'GET',
        headers: { Authorization: `Basic ${authToken}` },
        signal: timeoutSignal(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: number;
        name?: string;
        slug?: string;
        message?: string;
      };
      if (!res.ok || !data.id) {
        return {
          ok: false,
          platform,
          accountId,
          accountLabel,
          httpStatus: res.status,
          latencyMs: latency(),
          message: data.message || `WordPress REST API returned HTTP ${res.status}.`,
          checkedAt,
        };
      }
      const identity = data.name || data.slug || username;
      return {
        ok: true,
        platform,
        accountId,
        accountLabel,
        httpStatus: res.status,
        latencyMs: latency(),
        remoteIdentity: `${identity} (${site.hostname})`,
        message: `Ping OK — WordPress user "${identity}" verified at ${site.hostname}.`,
        checkedAt,
      };
    }

    return {
      ok: false,
      platform,
      accountId,
      accountLabel,
      latencyMs: latency(),
      message: 'Unsupported platform.',
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      platform,
      accountId,
      accountLabel,
      latencyMs: latency(),
      message: err instanceof Error ? err.message : 'Network timeout or unreachable API host.',
      checkedAt,
    };
  }
}

const SAFE_REMOTE_ID_REGEX = /^[a-zA-Z0-9_.:/-]{1,256}$/;

async function deleteSinglePublishedTarget(params: {
  publishResult: PlatformPublishResult;
  connection: StoredConnection | undefined;
}): Promise<RemoteDeletePlatformResult> {
  const { publishResult, connection } = params;
  const platform = publishResult.platform;
  const remoteId = (publishResult.remoteId ?? '').trim();
  const accountId = publishResult.accountId ?? connection?.id;
  const accountLabel = publishResult.accountLabel ?? connection?.accountLabel;

  if (platform === 'instagram') {
    return {
      platform,
      accountId,
      accountLabel,
      status: 'unsupported',
      message:
        'Instagram Graph API does not permit third-party apps to delete published posts; delete it directly in the Instagram app.',
    };
  }

  if (!remoteId || !SAFE_REMOTE_ID_REGEX.test(remoteId)) {
    return {
      platform,
      accountId,
      accountLabel,
      status: 'skipped',
      message: 'No valid remote post ID was recorded for this platform.',
    };
  }

  if (!connection) {
    return {
      platform,
      accountId,
      accountLabel,
      status: 'failed',
      message: 'Connected account no longer exists in Connections.',
    };
  }

  const creds = decryptCredentials(connection.encryptedCredentials);
  if (!creds) {
    return {
      platform,
      accountId,
      accountLabel,
      status: 'failed',
      message: 'Stored credentials could not be decrypted. Update this account in Connections.',
    };
  }

  const timeoutSignal = () => AbortSignal.timeout(15000);

  try {
    if (platform === 'blogger') {
      const blogId = (creds.blogId ?? '').trim();
      if (!SAFE_ID_REGEX.test(blogId)) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Invalid Blogger Blog ID.',
        };
      }
      let accessToken = await resolveBloggerAccessToken({
        connectionId: connection.id,
        creds,
      });
      if (!accessToken) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Missing Blogger OAuth Access Token.',
        };
      }
      const endpoint = `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/${encodeURIComponent(remoteId)}`;
      let res = await fetch(endpoint, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: timeoutSignal(),
      });
      if (res.status === 401 && creds.refreshToken) {
        accessToken = await resolveBloggerAccessToken({
          connectionId: connection.id,
          creds,
          forceRefresh: true,
        });
        if (accessToken) {
          res = await fetch(endpoint, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: timeoutSignal(),
          });
        }
      }
      if (res.status === 404 || res.status === 410) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: res.status,
          message: 'Blogger post was already deleted.',
        };
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: data.error?.message || `Blogger delete failed (HTTP ${res.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted Blogger article via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'wordpress') {
      const site = validatePublicHttpsUrl(creds.siteUrl ?? '');
      const username = (creds.username ?? '').trim();
      const appPassword = (creds.appPassword ?? '').trim();
      if (!site || !username || !appPassword) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Invalid WordPress site URL, username, or Application Password.',
        };
      }
      const authToken = Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64');
      const res = await fetch(
        `${site.origin}/wp-json/wp/v2/posts/${encodeURIComponent(remoteId)}?force=true`,
        {
          method: 'DELETE',
          headers: { Authorization: `Basic ${authToken}` },
          signal: timeoutSignal(),
        }
      );
      if (res.status === 404 || res.status === 410) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: res.status,
          message: 'WordPress post was already deleted.',
        };
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: data.message || `WordPress delete failed (HTTP ${res.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted WordPress post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'facebook') {
      const pageAccessToken = (creds.pageAccessToken ?? '').trim();
      if (!pageAccessToken) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Missing Facebook Page Access Token.',
        };
      }
      const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(remoteId)}`);
      url.searchParams.set('access_token', pageAccessToken);
      const res = await fetch(url.toString(), { method: 'DELETE', signal: timeoutSignal() });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: { message?: string; code?: number };
      };
      if (res.status === 404 || data.error?.code === 100) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: res.status,
          message: 'Facebook post was already removed.',
        };
      }
      if (!res.ok) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: data.error?.message || `Facebook delete failed (HTTP ${res.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted Facebook Page post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'x') {
      const accessToken = (creds.accessToken ?? '').trim();
      if (!accessToken) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Missing X OAuth 2.0 User Access Token.',
        };
      }
      const res = await fetch(
        `https://api.twitter.com/2/tweets/${encodeURIComponent(remoteId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: timeoutSignal(),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        data?: { deleted?: boolean };
        detail?: string;
        title?: string;
      };
      if (res.status === 404) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: 404,
          message: 'X post was already deleted.',
        };
      }
      if (!res.ok) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: data.detail || data.title || `X delete failed (HTTP ${res.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted X post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'linkedin') {
      const accessToken = (creds.accessToken ?? '').trim();
      if (!accessToken) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Missing LinkedIn OAuth Access Token.',
        };
      }
      const res = await fetch(
        `https://api.linkedin.com/v2/ugcPosts/${encodeURIComponent(remoteId)}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'X-Restli-Protocol-Version': '2.0.0',
          },
          signal: timeoutSignal(),
        }
      );
      if (res.status === 404) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: 404,
          message: 'LinkedIn post was already deleted.',
        };
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: data.message || `LinkedIn delete failed (HTTP ${res.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted LinkedIn post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'bluesky') {
      const handle = (creds.handle ?? '').trim().replace(/^@/, '');
      const appPassword = (creds.appPassword ?? '').trim();
      if (!handle || !appPassword) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Missing Bluesky handle or App Password.',
        };
      }
      const rkey = remoteId.split('/').pop()?.trim() || '';
      if (!SAFE_ID_REGEX.test(rkey)) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Invalid Bluesky post URI/rkey.',
        };
      }
      const sessionRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: handle, password: appPassword }),
        signal: timeoutSignal(),
      });
      const sessionData = (await sessionRes.json().catch(() => ({}))) as {
        accessJwt?: string;
        did?: string;
        message?: string;
      };
      if (!sessionRes.ok || !sessionData.accessJwt || !sessionData.did) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: sessionRes.status,
          message: sessionData.message || `Bluesky login failed (HTTP ${sessionRes.status}).`,
        };
      }
      const delRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.deleteRecord', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sessionData.accessJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          repo: sessionData.did,
          collection: 'app.bsky.feed.post',
          rkey,
        }),
        signal: timeoutSignal(),
      });
      if (!delRes.ok) {
        const delData = (await delRes.json().catch(() => ({}))) as { message?: string };
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: delRes.status,
          message: delData.message || `Bluesky delete failed (HTTP ${delRes.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: delRes.status,
        message: `Deleted Bluesky post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'threads') {
      const accessToken = (creds.accessToken ?? '').trim();
      if (!accessToken) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Missing Threads Access Token.',
        };
      }
      const url = new URL(`https://graph.threads.net/v1.0/${encodeURIComponent(remoteId)}`);
      url.searchParams.set('access_token', accessToken);
      const res = await fetch(url.toString(), { method: 'DELETE', signal: timeoutSignal() });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: { message?: string; code?: number };
      };
      if (res.status === 404) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: 404,
          message: 'Threads post was already deleted.',
        };
      }
      if (!res.ok) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message:
            data.error?.message ||
            `Threads delete failed (HTTP ${res.status}; ensure threads_delete permission is granted).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted Threads post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'mastodon') {
      const instance = validatePublicHttpsUrl(creds.instanceUrl ?? '');
      const accessToken = (creds.accessToken ?? '').trim();
      if (!instance || !accessToken) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Invalid Mastodon instance URL or missing Access Token.',
        };
      }
      const res = await fetch(
        `${instance.origin}/api/v1/statuses/${encodeURIComponent(remoteId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: timeoutSignal(),
        }
      );
      if (res.status === 404) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'already_deleted',
          httpStatus: 404,
          message: 'Mastodon status was already deleted.',
        };
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: data.error || `Mastodon delete failed (HTTP ${res.status}).`,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted Mastodon post via ${connection.accountLabel}.`,
      };
    }

    if (platform === 'telegram') {
      const chatId = (creds.chatId ?? '').trim();
      const botToken = (creds.botToken ?? '').trim();
      const messageId = Number.parseInt(remoteId, 10);
      if (!chatId || !/^[0-9]+:[A-Za-z0-9_-]{20,}$/.test(botToken) || !Number.isFinite(messageId)) {
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          message: 'Invalid Telegram Chat ID, Bot Token, or message ID.',
        };
      }
      const res = await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
        signal: timeoutSignal(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        description?: string;
      };
      if (!res.ok || !data.ok) {
        const desc = data.description || `Telegram delete failed (HTTP ${res.status}).`;
        if (/message to delete not found/i.test(desc)) {
          return {
            platform,
            accountId,
            accountLabel,
            status: 'already_deleted',
            httpStatus: res.status,
            message: 'Telegram message was already deleted.',
          };
        }
        return {
          platform,
          accountId,
          accountLabel,
          status: 'failed',
          httpStatus: res.status,
          message: desc,
        };
      }
      return {
        platform,
        accountId,
        accountLabel,
        status: 'deleted',
        httpStatus: res.status,
        message: `Deleted Telegram message via ${connection.accountLabel}.`,
      };
    }

    return {
      platform,
      accountId,
      accountLabel,
      status: 'unsupported',
      message: 'Remote delete is not supported for this platform.',
    };
  } catch (err) {
    return {
      platform,
      accountId,
      accountLabel,
      status: 'failed',
      message: err instanceof Error ? err.message : 'Network error during remote post deletion.',
    };
  }
}

export async function deletePublishedPostFromPlatforms(params: {
  post: PostRecord;
  connections: StoredConnection[];
}): Promise<RemoteDeletePlatformResult[]> {
  const { post, connections } = params;
  const targets = (post.publishResults ?? []).filter((r) => r.status === 'success');
  if (targets.length === 0) {
    return [];
  }

  const results: RemoteDeletePlatformResult[] = [];
  for (const publishResult of targets) {
    const matchedConnection =
      (publishResult.accountId
        ? connections.find((c) => c.id === publishResult.accountId)
        : undefined) ??
      connections
        .filter((c) => c.platform === publishResult.platform)
        .sort((a, b) => (a.priority ?? 1) - (b.priority ?? 1))[0];

    const outcome = await deleteSinglePublishedTarget({
      publishResult,
      connection: matchedConnection,
    });
    results.push(outcome);
  }
  return results;
}


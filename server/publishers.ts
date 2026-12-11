import type {
  GeneratedContentBundle,
  PlatformId,
  PlatformPublishResult,
} from '../src/types.ts';
import { decryptCredentials } from './crypto.ts';
import type { StoredConnection } from './store.ts';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_.-]{1,128}$/;

export function validatePublicHttpsUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;

    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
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
  imageAttribution?: string
): string {
  const lines = articleText.split(/\r?\n/);
  const htmlBlocks: string[] = [];

  const validHeroImage = imageUrl ? validatePublicHttpsUrl(imageUrl) : null;
  if (validHeroImage) {
    const captionHtml = imageAttribution?.trim()
      ? `<figcaption style="font-size:12px;color:#64748b;margin-top:6px;">${escapeHtml(
          imageAttribution.trim()
        )}</figcaption>`
      : '';
    htmlBlocks.push(
      `<figure style="margin:0 0 18px 0;"><img src="${escapeHtml(
        validHeroImage.toString()
      )}" alt="${escapeHtml(
        imageAlt || 'Article cover image'
      )}" style="max-width:100%;height:auto;border-radius:8px;display:block;" />${captionHtml}</figure>`
    );
  }

  if (metaDescription.trim()) {
    htmlBlocks.push(`<p><em>${escapeHtml(metaDescription.trim())}</em></p>`);
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('### ')) {
      htmlBlocks.push(`<h3>${escapeHtml(line.slice(4).trim())}</h3>`);
    } else if (line.startsWith('## ')) {
      htmlBlocks.push(`<h2>${escapeHtml(line.slice(3).trim())}</h2>`);
    } else if (line.startsWith('# ')) {
      htmlBlocks.push(`<h2>${escapeHtml(line.slice(2).trim())}</h2>`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      htmlBlocks.push(`<p>&bull; ${escapeHtml(line.slice(2).trim())}</p>`);
    } else {
      htmlBlocks.push(`<p>${escapeHtml(line)}</p>`);
    }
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

export function buildBlogLinkedSocialContent(
  content: GeneratedContentBundle,
  rawBlogUrl: string
): GeneratedContentBundle {
  const validBlogUrl = validatePublicHttpsUrl(rawBlogUrl);
  if (!validBlogUrl) return content;

  const blogUrl = validBlogUrl.toString();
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

  const longFormBase = `${headline}\n\n${teaser}\n\nRead the full article: ${blogUrl}`;
  const instagramBase = `${headline}\n\n${teaser}\n\nRead full article: ${blogUrl}${
    tagsLine ? `\n\n${tagsLine}` : ''
  }`;

  const xThreadBase =
    content.xThread.length > 0
      ? content.xThread.map((part, idx, arr) => {
          if (idx === arr.length - 1) {
            return fitTextWithTrailingLink(
              part.replace(/\s*https?:\/\/\S+/g, '').trim(),
              '',
              'Full story:',
              blogUrl,
              280
            );
          }
          return part.slice(0, 280);
        })
      : [];

  return {
    ...content,
    blogPostUrl: blogUrl,
    facebookPost: longFormBase.slice(0, 4800),
    linkedinPost: `${longFormBase}${tagsLine ? `\n\n${tagsLine}` : ''}`.slice(0, 3000),
    instagramCaption: instagramBase.slice(0, 2200),
    blueskyPost: fitTextWithTrailingLink(headline, teaser, 'Read more:', blogUrl, 300),
    xPost: fitTextWithTrailingLink(headline, teaser, 'Read:', blogUrl, 280),
    xThread: xThreadBase,
    threadsPost: fitTextWithTrailingLink(headline, teaser, 'Read full story:', blogUrl, 500),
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
  maxRetries = 1
): Promise<FetchRetryOutcome> {
  let attempt = 0;
  let lastResponse: Response | null = null;

  while (attempt <= maxRetries) {
    const response = await fetch(url, init);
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
        const waitMs = Math.min(Number.isFinite(retrySec) ? retrySec * 1000 : 1500, 2500);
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
}): Promise<PublishInvocationOutput> {
  const { platform, connection, content, sources, useXThread } = params;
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
      const accessToken = (creds.accessToken ?? '').trim();
      if (!SAFE_ID_REGEX.test(blogId) || !accessToken) {
        return {
          result: {
            platform,
            accountId: connection.id,
            accountLabel: connection.accountLabel,
            status: 'failed',
            message: 'Invalid Blogger Blog ID or missing OAuth Access Token.',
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
        content.imageAttribution
      );

      const { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        `https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts/`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            kind: 'blogger#post',
            blog: { id: blogId },
            title: content.seoTitle,
            content: htmlBody,
            labels: content.bloggerTags,
          }),
        }
      );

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

        const outcome = await fetchWithRateLimitRetry('https://api.twitter.com/2/tweets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        lastOutcome = outcome;

        const data = (await outcome.response.json().catch(() => ({}))) as {
          data?: { id?: string };
          detail?: string;
          title?: string;
        };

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

      const { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        'https://api.linkedin.com/v2/ugcPosts',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'X-Restli-Protocol-Version': '2.0.0',
          },
          body: JSON.stringify({
            author: authorUrn,
            lifecycleState: 'PUBLISHED',
            specificContent: {
              'com.linkedin.ugc.ShareContent': {
                shareCommentary: { text: content.linkedinPost.slice(0, 3000) },
                shareMediaCategory: 'NONE',
              },
            },
            visibility: {
              'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC',
            },
          }),
        }
      );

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

      const createParams = new URLSearchParams({
        media_type: 'TEXT',
        text: content.threadsPost.slice(0, 500),
        access_token: accessToken,
      });

      const createRes = await fetchWithRateLimitRetry(
        `https://graph.threads.net/v1.0/${encodeURIComponent(threadsUserId)}/threads`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: createParams.toString(),
        }
      );

      const createData = (await createRes.response.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };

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

      const { response, rateLimitRemaining, rateLimitResetAt } = await fetchWithRateLimitRetry(
        `${instance.origin}/api/v1/statuses`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: content.threadsPost.slice(0, 500),
            visibility: 'public',
          }),
        }
      );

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
      const telegramText = telegramParts.filter(Boolean).join('\n\n');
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
}): Promise<PublishInvocationOutput> {
  const { platform, connections, content, sources, useXThread } = params;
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

import {
  SMM_COMMENT_CAPABILITIES,
  type SmmCommentSentiment,
} from '../src/types.ts';
import { decryptCredentials } from './crypto.ts';
import type { StoredSmmAccount, StoredSmmComment } from './store.ts';

const SPAM_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /(whatsapp|telegram|t\.me|wa\.me)\s*[:/]?\s*\+?\d{6,}/i, reason: 'External phone/chat promo' },
  { re: /(earn|make)\s+\$?\d+\s*(daily|per day|fast|guaranteed)/i, reason: 'Income spam phrase' },
  { re: /\b(crypto\s+giveaway|free\s+followers|dm\s+for\s+promo|inbox\s+me\s+for\s+profit|bitcoin\s+doubler|casino|betting\s+link)\b/i, reason: 'Suspicious promo keyword' },
  { re: /(click\s+here|claim\s+prize|winner\s+selected)/i, reason: 'Phishing / clickbait phrase' },
];

const NEGATIVE_WORDS = [
  'scam', 'fraud', 'fake', 'worst', 'terrible', 'bad', 'awful', 'horrible', 'cheat',
  'refund', 'angry', 'disappointed', 'broken', 'delay', 'late', 'never', 'waste',
  'poor', 'problem', 'issue', 'complaint', 'slow', 'rude', 'lie', 'liar',
  'বাজে', 'খারাপ', 'প্রতারণা', 'ফালতু', 'সমস্যা', 'দেরি', 'ভুয়া', 'রিফান্ড', 'ঠকিয়েছে',
];

const POSITIVE_WORDS = [
  'great', 'awesome', 'good', 'love', 'amazing', 'nice', 'excellent', 'best',
  'helpful', 'thank', 'thanks', 'perfect', 'wonderful', 'super', 'fast', 'happy',
  'ভালো', 'দারুণ', 'সুন্দর', 'ধন্যবাদ', 'অসাধারণ', 'খুশি', 'বেস্ট',
];

export function analyzeCommentRisk(text: string): {
  isSpam: boolean;
  spamReason: string | null;
  sentiment: SmmCommentSentiment;
} {
  const clean = (text || '').trim();
  if (!clean) {
    return { isSpam: false, spamReason: null, sentiment: 'neutral' };
  }

  // 1. Check spam heuristics (deterministic, transparent rule-based detection)
  let isSpam = false;
  let spamReason: string | null = null;
  for (const rule of SPAM_PATTERNS) {
    if (rule.re.test(clean)) {
      isSpam = true;
      spamReason = rule.reason;
      break;
    }
  }
  if (!isSpam) {
    const urlMatches = clean.match(/https?:\/\/\S+/gi) ?? [];
    if (urlMatches.length >= 2) {
      isSpam = true;
      spamReason = 'Multiple external links';
    } else if (/(.)\1{8,}/.test(clean)) {
      isSpam = true;
      spamReason = 'Repeated character spam';
    }
  }

  // 2. Keyword-based sentiment flag
  const lower = clean.toLowerCase();
  let negHits = 0;
  let posHits = 0;
  for (const w of NEGATIVE_WORDS) {
    if (lower.includes(w)) negHits += 1;
  }
  for (const w of POSITIVE_WORDS) {
    if (lower.includes(w)) posHits += 1;
  }

  let sentiment: SmmCommentSentiment = 'neutral';
  if (negHits > posHits && negHits > 0) {
    sentiment = 'negative';
  } else if (posHits > negHits && posHits > 0) {
    sentiment = 'positive';
  }

  return { isSpam, spamReason, sentiment };
}

function getAccountAccessToken(account: StoredSmmAccount): string | null {
  const creds = decryptCredentials(account.encryptedCredentials);
  if (!creds) return null;
  return creds.pageAccessToken?.trim() || creds.accessToken?.trim() || null;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => null)) as {
    error?: { message?: string };
    message?: string;
  } | null;
  return data?.error?.message || data?.message || `${fallback} (HTTP ${res.status}).`;
}

export async function replyToOfficialComment(params: {
  account: StoredSmmAccount;
  comment: StoredSmmComment;
  text: string;
}): Promise<{ ok: boolean; externalReplyId?: string; error?: string }> {
  const { account, comment, text } = params;
  const caps = SMM_COMMENT_CAPABILITIES[account.platform];
  if (!caps?.reply) {
    return {
      ok: false,
      error: caps?.reason || `Replying to comments is not supported on ${account.platform} official API.`,
    };
  }
  const token = getAccountAccessToken(account);
  if (!token) {
    return { ok: false, error: 'Stored API token could not be decrypted. Please reconnect this account.' };
  }

  try {
    if (account.platform === 'facebook') {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(comment.externalCommentId)}/comments`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message: text.slice(0, 2000) }),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'Facebook reply failed') };
      }
      const data = (await res.json().catch(() => null)) as { id?: string } | null;
      return { ok: true, externalReplyId: data?.id };
    }

    if (account.platform === 'instagram') {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(comment.externalCommentId)}/replies`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message: text.slice(0, 2200) }),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'Instagram reply failed') };
      }
      const data = (await res.json().catch(() => null)) as { id?: string } | null;
      return { ok: true, externalReplyId: data?.id };
    }

    if (account.platform === 'youtube') {
      const res = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            parentId: comment.externalCommentId,
            textOriginal: text.slice(0, 10000),
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'YouTube reply failed') };
      }
      const data = (await res.json().catch(() => null)) as { id?: string } | null;
      return { ok: true, externalReplyId: data?.id };
    }

    return { ok: false, error: `Unsupported platform for comment reply: ${account.platform}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error sending comment reply.',
    };
  }
}

export async function likeOfficialComment(params: {
  account: StoredSmmAccount;
  comment: StoredSmmComment;
}): Promise<{ ok: boolean; error?: string }> {
  const { account, comment } = params;
  const caps = SMM_COMMENT_CAPABILITIES[account.platform];
  if (!caps?.like) {
    return {
      ok: false,
      error: caps?.reason || `Liking comments is not supported by ${account.platform} official API.`,
    };
  }
  const token = getAccountAccessToken(account);
  if (!token) {
    return { ok: false, error: 'Stored API token could not be decrypted. Please reconnect this account.' };
  }

  try {
    if (account.platform === 'facebook') {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(comment.externalCommentId)}/likes`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'Facebook like comment failed') };
      }
      return { ok: true };
    }
    return { ok: false, error: `Liking comments is unsupported on ${account.platform}.` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error liking comment.',
    };
  }
}

export async function setOfficialCommentHidden(params: {
  account: StoredSmmAccount;
  comment: StoredSmmComment;
  hidden: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const { account, comment, hidden } = params;
  const caps = SMM_COMMENT_CAPABILITIES[account.platform];
  if (!caps?.hide) {
    return {
      ok: false,
      error: caps?.reason || `Hiding comments is not supported by ${account.platform} official API.`,
    };
  }
  const token = getAccountAccessToken(account);
  if (!token) {
    return { ok: false, error: 'Stored API token could not be decrypted. Please reconnect this account.' };
  }

  try {
    if (account.platform === 'facebook') {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(comment.externalCommentId)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ is_hidden: hidden }),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'Facebook hide/unhide failed') };
      }
      return { ok: true };
    }

    if (account.platform === 'instagram') {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(comment.externalCommentId)}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ hide: hidden }),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'Instagram hide/unhide failed') };
      }
      return { ok: true };
    }

    if (account.platform === 'youtube') {
      const status = hidden ? 'heldForReview' : 'published';
      const url = `https://www.googleapis.com/youtube/v3/comments/setModerationStatus?id=${encodeURIComponent(
        comment.externalCommentId
      )}&moderationStatus=${encodeURIComponent(status)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'YouTube moderation update failed') };
      }
      return { ok: true };
    }

    return { ok: false, error: `Hiding comments is unsupported on ${account.platform}.` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error updating comment visibility.',
    };
  }
}

export async function deleteOfficialComment(params: {
  account: StoredSmmAccount;
  comment: StoredSmmComment;
}): Promise<{ ok: boolean; error?: string }> {
  const { account, comment } = params;
  const caps = SMM_COMMENT_CAPABILITIES[account.platform];
  if (!caps?.delete) {
    return {
      ok: false,
      error: caps?.reason || `Deleting comments is not supported by ${account.platform} official API.`,
    };
  }
  const token = getAccountAccessToken(account);
  if (!token) {
    return { ok: false, error: 'Stored API token could not be decrypted. Please reconnect this account.' };
  }

  try {
    if (account.platform === 'facebook' || account.platform === 'instagram') {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(comment.externalCommentId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, `${account.platform} delete failed`) };
      }
      return { ok: true };
    }

    if (account.platform === 'youtube') {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/comments?id=${encodeURIComponent(
          comment.externalCommentId
        )}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) {
        return { ok: false, error: await parseErrorMessage(res, 'YouTube delete failed') };
      }
      return { ok: true };
    }

    return { ok: false, error: `Deleting comments is unsupported on ${account.platform}.` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error deleting comment.',
    };
  }
}

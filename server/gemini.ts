import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { GeneratedContentBundle, GroundingSource } from '../src/types.ts';
import { getEnv, getEnvEntries, isCloudflareWorkerRuntime } from './env.ts';
import { findBestFreeImageForTopic } from './images.ts';
import {
  fetchLiveNewsFallbackContext,
  type ExtractedSourceContext,
} from './sourceFetch.ts';

const GEMINI_STEP_TIMEOUT_MS = 60_000;
const GEMINI_INTER_STEP_GAP_MS = 3_000;
const GEMINI_GLOBAL_GAP_MS = 1_000;
const SAME_KEY_RETRY_GAP_MS = 2_500;
const CROSS_KEY_FAILOVER_GAP_MS = 800;
const SINGLE_KEY_TRANSIENT_RETRY_GAP_MS = 5_000;
const RATE_LIMIT_COOLDOWN_MS = 45_000;
const MODEL_RATE_LIMIT_COOLDOWN_MS = 60_000;
const SEARCH_GROUNDING_COOLDOWN_MS = 15 * 60_000;
const AUTH_ERROR_COOLDOWN_MS = 5 * 60_000;
const MAX_WAIT_ALL_COOLDOWN_MS = 12_000;

interface GeminiSchedulerState {
  workflowTail: Promise<void>;
  pendingWorkflowCount: number;
  lastCallFinishedAt: number;
  lastCallPerKeyAt: Map<string, number>;
  keyCooldownUntil: Map<string, number>;
  modelCooldownUntil: Map<string, number>;
  searchGroundingCooldownByKey: Map<string, number>;
  nextSlotCursor: number;
}

const globalGeminiCache = globalThis as typeof globalThis & {
  __postpulseGeminiScheduler?: GeminiSchedulerState;
};

const geminiState: GeminiSchedulerState = (globalGeminiCache.__postpulseGeminiScheduler ??= {
  workflowTail: Promise.resolve(),
  pendingWorkflowCount: 0,
  lastCallFinishedAt: 0,
  lastCallPerKeyAt: new Map(),
  keyCooldownUntil: new Map(),
  modelCooldownUntil: new Map(),
  searchGroundingCooldownByKey: new Map(),
  nextSlotCursor: 0,
});

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueGeminiWorkflow<T>(job: () => Promise<T>): Promise<T> {
  geminiState.pendingWorkflowCount += 1;
  const run = geminiState.workflowTail.then(
    async () => {
      try {
        return await job();
      } finally {
        geminiState.pendingWorkflowCount = Math.max(0, geminiState.pendingWorkflowCount - 1);
      }
    },
    async () => {
      try {
        return await job();
      } finally {
        geminiState.pendingWorkflowCount = Math.max(0, geminiState.pendingWorkflowCount - 1);
      }
    }
  );
  geminiState.workflowTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function withStepTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${GEMINI_STEP_TIMEOUT_MS / 1000}s.`)),
          GEMINI_STEP_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getConfiguredGeminiKeys(): string[] {
  const candidates: string[] = [];

  const primary = getEnv('GEMINI_API_KEY')?.trim();
  if (primary && primary !== 'MY_GEMINI_API_KEY') {
    candidates.push(primary);
  }

  const numberedEntries = getEnvEntries()
    .map(([key, val]) => {
      const match = /^GEMINI_API_KEY_(\d+)$/.exec(key);
      if (!match || !val) return null;
      return { slot: Number(match[1]), val: val.trim() };
    })
    .filter((item): item is { slot: number; val: string } => item !== null && item.val.length > 0)
    .sort((a, b) => a.slot - b.slot);

  for (const entry of numberedEntries) {
    if (entry.val !== 'MY_GEMINI_API_KEY') {
      candidates.push(entry.val);
    }
  }

  const poolEnv = getEnv('GEMINI_API_KEYS')?.trim();
  if (poolEnv) {
    for (const part of poolEnv.split(/[\s,]+/)) {
      const trimmed = part.trim();
      if (trimmed && trimmed !== 'MY_GEMINI_API_KEY') {
        candidates.push(trimmed);
      }
    }
  }

  return Array.from(new Set(candidates));
}

const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;

class GeminiStepError extends Error {
  readonly failover: boolean;
  readonly cooldownMs: number;
  readonly rawMessage: string;
  readonly userKeyError: string | null;

  constructor(
    message: string,
    options: {
      failover: boolean;
      cooldownMs: number;
      rawMessage: string;
      userKeyError?: string | null;
    }
  ) {
    super(message);
    this.name = 'GeminiStepError';
    this.failover = options.failover;
    this.cooldownMs = options.cooldownMs;
    this.rawMessage = options.rawMessage;
    this.userKeyError = options.userKeyError ?? null;
  }
}

function formatFriendlyGeminiError(
  err: unknown,
  slot: number,
  isUserKey = false,
  includeInternalSlot = false
): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (!isUserKey && !includeInternalSlot) {
    if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
      return 'AI service is temporarily busy. Please add your own Gemini API key or try again in a moment.';
    }
    if (
      lower.includes('api_key_invalid') ||
      lower.includes('api key not valid') ||
      lower.includes('401') ||
      lower.includes('403') ||
      lower.includes('permission_denied')
    ) {
      return 'AI service is temporarily unavailable. Please add your own Gemini API key or try again later.';
    }
    if (lower.includes('timed out')) {
      return 'AI research took too long to respond. Please try again.';
    }
    return 'AI content generation failed. Please try again shortly.';
  }

  const keyLabel = isUserKey ? 'Your Gemini API key' : `Gemini API key slot #${slot}`;
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return `${keyLabel} quota or rate limit was reached (HTTP 429). Please wait a moment, check your Google AI Studio billing/quota, or try another key.`;
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('permission_denied')
  ) {
    return `${keyLabel} was rejected by Google. Please check that your key is valid in Google AI Studio.`;
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return `${keyLabel} could not access the requested Gemini model. Please verify your API key permissions.`;
  }
  if (lower.includes('timed out')) {
    return `AI research timed out while using ${isUserKey ? 'your Gemini API key' : keyLabel}. Please try again.`;
  }
  return includeInternalSlot ? raw : 'AI request could not be completed with your Gemini API key.';
}

export function clearGeminiKeyCooldown(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) return;
  geminiState.keyCooldownUntil.delete(trimmed);
  geminiState.searchGroundingCooldownByKey?.delete(trimmed);
  for (const modelName of FALLBACK_GEMINI_MODELS) {
    geminiState.modelCooldownUntil?.delete(`${trimmed}:${modelName}`);
  }
}

export async function pingSingleGeminiKey(
  apiKey: string,
  options?: { slot?: number; isUserKey?: boolean; includeInternalSlot?: boolean }
): Promise<{
  slot: number;
  ok: boolean;
  latencyMs: number;
  message: string;
  checkedAt: string;
}> {
  const slot = options?.slot ?? 1;
  const isUserKey = Boolean(options?.isUserKey);
  const includeInternalSlot = Boolean(options?.includeInternalSlot);
  const label = isUserKey ? 'Your Gemini API key' : `Gemini API key slot #${slot}`;
  const checkedAt = new Date().toISOString();
  const trimmedKey = apiKey.trim();
  const startedAt = Date.now();

  if (!trimmedKey) {
    return {
      slot,
      ok: false,
      latencyMs: 0,
      message: `${label} is empty.`,
      checkedAt,
    };
  }

  try {
    const ai = createGeminiClient(trimmedKey);
    let activeModel = PRIMARY_GEMINI_MODEL;
    let lastModelErr: unknown = null;

    for (const candidateModel of FALLBACK_GEMINI_MODELS) {
      try {
        await Promise.race([
          ai.models.generateContent({
            model: candidateModel,
            contents: 'Reply with OK.',
            config: {
              systemInstruction: 'Reply only with OK.',
              ...(candidateModel === PRIMARY_GEMINI_MODEL
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Gemini API ping timed out after 12s.')), 12000)
          ),
        ]);
        activeModel = candidateModel;
        lastModelErr = null;
        break;
      } catch (err) {
        lastModelErr = err;
        const { failover } = classifyKeyError(err);
        if (!failover) throw err;
      }
    }

    if (lastModelErr) {
      throw lastModelErr;
    }

    clearGeminiKeyCooldown(trimmedKey);
    const finishedAt = Date.now();
    geminiState.lastCallFinishedAt = finishedAt;
    geminiState.lastCallPerKeyAt.set(trimmedKey, finishedAt);
    return {
      slot,
      ok: true,
      latencyMs: Math.max(1, finishedAt - startedAt),
      message: `Ping OK — ${label} verified (${activeModel}).`,
      checkedAt,
    };
  } catch (err) {
    const finishedAt = Date.now();
    geminiState.lastCallFinishedAt = finishedAt;
    geminiState.lastCallPerKeyAt.set(trimmedKey, finishedAt);
    return {
      slot,
      ok: false,
      latencyMs: Math.max(1, finishedAt - startedAt),
      message: formatFriendlyGeminiError(err, slot, isUserKey, includeInternalSlot),
      checkedAt,
    };
  }
}

export async function pingConfiguredGeminiKeys(): Promise<
  Array<{
    slot: number;
    ok: boolean;
    latencyMs: number;
    message: string;
    checkedAt: string;
  }>
> {
  const keys = getConfiguredGeminiKeys();
  const results: Array<{
    slot: number;
    ok: boolean;
    latencyMs: number;
    message: string;
    checkedAt: string;
  }> = [];

  for (let idx = 0; idx < keys.length; idx += 1) {
    const result = await pingSingleGeminiKey(keys[idx], {
      slot: idx + 1,
      isUserKey: false,
      includeInternalSlot: true,
    });
    results.push(result);
    if (idx < keys.length - 1) {
      await sleep(300);
    }
  }

  return results;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      retryOptions: {
        attempts: 1,
      },
    },
  });
}

function classifyKeyError(err: unknown): {
  failover: boolean;
  cooldownMs: number;
} {
  if (err instanceof GeminiStepError) {
    return { failover: err.failover, cooldownMs: err.cooldownMs };
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('permission_denied') ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid')
  ) {
    return { failover: true, cooldownMs: AUTH_ERROR_COOLDOWN_MS };
  }
  if (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate') ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('internal') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('timed out')
  ) {
    return { failover: true, cooldownMs: RATE_LIMIT_COOLDOWN_MS };
  }
  if (msg.includes('404') || msg.includes('not_found')) {
    return { failover: true, cooldownMs: 0 };
  }
  return { failover: false, cooldownMs: 0 };
}

interface GeminiKeyCandidate {
  slot: number;
  isUserKey: boolean;
  label: string;
  key: string;
}

function buildOrderedCandidateQueue(
  serverKeys: string[],
  userGeminiKey?: string | null,
  preferredKey?: string | null
): GeminiKeyCandidate[] {
  const now = Date.now();
  const candidates: GeminiKeyCandidate[] = [];
  const trimmedUserKey = userGeminiKey?.trim() || '';
  const trimmedPreferredKey = preferredKey?.trim() || '';

  if (trimmedUserKey) {
    candidates.push({
      slot: 0,
      isUserKey: true,
      label: 'your Gemini API key',
      key: trimmedUserKey,
    });
  }

  if (serverKeys.length > 0) {
    const count = serverKeys.length;
    const start = geminiState.nextSlotCursor % count;
    for (let offset = 0; offset < count; offset += 1) {
      const idx = (start + offset) % count;
      const key = serverKeys[idx];
      if (trimmedUserKey && key === trimmedUserKey) continue;
      candidates.push({
        slot: idx + 1,
        isUserKey: false,
        label: 'workspace AI service',
        key,
      });
    }
  }

  // Keep healthy (non-cooled-down) keys first, preserving Personal Key -> Active Step Key -> Server Keys priority
  const ready = candidates.filter((item) => (geminiState.keyCooldownUntil.get(item.key) ?? 0) <= now);
  if (trimmedPreferredKey) {
    const preferredIdx = ready.findIndex((item) => item.key === trimmedPreferredKey);
    if (preferredIdx > 0 && !ready[0]?.isUserKey) {
      const [preferredItem] = ready.splice(preferredIdx, 1);
      ready.unshift(preferredItem);
    }
  }

  const cooling = candidates
    .filter((item) => (geminiState.keyCooldownUntil.get(item.key) ?? 0) > now)
    .sort(
      (a, b) =>
        (geminiState.keyCooldownUntil.get(a.key) ?? 0) -
        (geminiState.keyCooldownUntil.get(b.key) ?? 0)
    );

  return [...ready, ...cooling];
}

async function runPacedGeminiStep<T>(
  stepLabel: string,
  task: (ai: GoogleGenAI, slotNumber: number, modelName: string) => Promise<T>,
  options?: {
    models?: readonly string[];
    preferredModel?: string;
    preferredKey?: string | null;
    advanceCursorOnSuccess?: boolean;
    skipCooldownOnFail?: boolean;
    skipSingleKeyRetry?: boolean;
    userGeminiKey?: string | null;
  }
): Promise<{
  result: T;
  activeSlot: number;
  usedUserKey: boolean;
  keySourceLabel: string;
  activeKey: string;
  modelUsed: string;
  failoverNotes: string[];
}> {
  const serverKeys = getConfiguredGeminiKeys();
  const ordered = buildOrderedCandidateQueue(
    serverKeys,
    options?.userGeminiKey,
    options?.preferredKey
  );
  if (ordered.length === 0) {
    throw new Error(
      'No Gemini API key is configured. Please paste and save your Gemini API key in the Add Gemini API Key box.'
    );
  }

  const baseModels =
    options?.models && options.models.length > 0 ? [...options.models] : [...FALLBACK_GEMINI_MODELS];
  const candidateModels =
    options?.preferredModel && baseModels.includes(options.preferredModel)
      ? [options.preferredModel, ...baseModels.filter((m) => m !== options.preferredModel)]
      : baseModels;

  // Enforce global inter-step breathing room so requests never burst into Gemini
  const sinceGlobalLast = Date.now() - geminiState.lastCallFinishedAt;
  if (geminiState.lastCallFinishedAt > 0 && sinceGlobalLast < GEMINI_GLOBAL_GAP_MS) {
    await sleep(GEMINI_GLOBAL_GAP_MS - sinceGlobalLast);
  }

  const now = Date.now();
  const earliestCooldown = geminiState.keyCooldownUntil.get(ordered[0].key) ?? 0;
  if (earliestCooldown > now) {
    const waitMs = earliestCooldown - now;
    if (waitMs <= MAX_WAIT_ALL_COOLDOWN_MS) {
      await sleep(waitMs);
    }
  }

  // Try each healthy key across its candidate models sequentially so an active key finishes its work cleanly before switching
  const pairs: Array<{
    slot: number;
    isUserKey: boolean;
    label: string;
    key: string;
    modelName: string;
  }> = [];
  for (const entry of ordered) {
    for (const modelName of candidateModels) {
      pairs.push({ ...entry, modelName });
    }
  }

  const nowCheck = Date.now();
  const healthyPairs = pairs.filter(
    (p) => (geminiState.modelCooldownUntil?.get(`${p.key}:${p.modelName}`) ?? 0) <= nowCheck
  );
  const rawAttemptPairs = healthyPairs.length > 0 ? healthyPairs : pairs;
  const attemptPairs = isCloudflareWorkerRuntime()
    ? rawAttemptPairs.slice(0, 4)
    : rawAttemptPairs;

  const failoverNotes: string[] = [];
  let lastError: unknown = null;
  let lastCandidate = attemptPairs[0];
  let userKeyFailureMessage: string | null = null;
  let singleKeyRetried = false;

  for (let idx = 0; idx < attemptPairs.length; idx += 1) {
    const candidate = attemptPairs[idx];
    const { slot, isUserKey, label, key, modelName } = candidate;
    lastCandidate = candidate;

    const lastKeyCall = geminiState.lastCallPerKeyAt.get(key) ?? 0;
    const sinceKeyLast = Date.now() - lastKeyCall;
    if (lastKeyCall > 0 && sinceKeyLast < GEMINI_INTER_STEP_GAP_MS) {
      await sleep(GEMINI_INTER_STEP_GAP_MS - sinceKeyLast);
    }

    const ai = createGeminiClient(key);
    try {
      const result = await withStepTimeout(task(ai, slot, modelName), stepLabel);
      const finishedAt = Date.now();
      geminiState.lastCallFinishedAt = finishedAt;
      geminiState.lastCallPerKeyAt.set(key, finishedAt);
      geminiState.keyCooldownUntil.delete(key);
      geminiState.modelCooldownUntil?.delete(`${key}:${modelName}`);
      if (options?.advanceCursorOnSuccess !== false && !isUserKey && serverKeys.length > 1) {
        geminiState.nextSlotCursor = slot % serverKeys.length;
      }
      return {
        result,
        activeSlot: slot,
        usedUserKey: isUserKey,
        keySourceLabel: label,
        activeKey: key,
        modelUsed: modelName,
        failoverNotes,
      };
    } catch (err) {
      lastError = err;
      const finishedAt = Date.now();
      geminiState.lastCallFinishedAt = finishedAt;
      geminiState.lastCallPerKeyAt.set(key, finishedAt);

      const errMsg = err instanceof Error ? err.message : String(err);
      const { failover, cooldownMs } = classifyKeyError(err);

      if (isUserKey && !userKeyFailureMessage) {
        userKeyFailureMessage = formatFriendlyGeminiError(err, slot, true, false);
      }

      if (cooldownMs > 0 && !options?.skipCooldownOnFail) {
        geminiState.modelCooldownUntil?.set(
          `${key}:${modelName}`,
          finishedAt + MODEL_RATE_LIMIT_COOLDOWN_MS
        );
        if (idx === attemptPairs.length - 1 || attemptPairs[idx + 1]?.key !== key) {
          geminiState.keyCooldownUntil.set(key, finishedAt + cooldownMs);
        }
      }

      if (failover && idx < attemptPairs.length - 1) {
        const nextPair = attemptPairs[idx + 1];
        if (isUserKey && nextPair.key !== key) {
          failoverNotes.push(
            `${stepLabel}: Your Gemini API key hit a limit; switched to backup AI service.`
          );
        } else if (isUserKey) {
          failoverNotes.push(
            `${stepLabel}: Switched to a backup AI model due to rate limits.`
          );
        }
        await sleep(nextPair.key === key ? SAME_KEY_RETRY_GAP_MS : CROSS_KEY_FAILOVER_GAP_MS);
        continue;
      }

      // If only 1 key is available and it hit a transient rate-limit/503 error, do one calm paced retry
      if (
        !options?.skipSingleKeyRetry &&
        failover &&
        cooldownMs > 0 &&
        cooldownMs !== AUTH_ERROR_COOLDOWN_MS &&
        ordered.length === 1 &&
        !singleKeyRetried
      ) {
        singleKeyRetried = true;
        await sleep(SINGLE_KEY_TRANSIENT_RETRY_GAP_MS);
        idx = -1;
        continue;
      }

      const friendly = userKeyFailureMessage
        ? isUserKey
          ? userKeyFailureMessage
          : `${userKeyFailureMessage} Backup workspace AI service is also temporarily busy.`
        : formatFriendlyGeminiError(err, slot, isUserKey, false);

      throw new GeminiStepError(friendly, {
        failover,
        cooldownMs,
        rawMessage: errMsg,
        userKeyError: userKeyFailureMessage,
      });
    }
  }

  const finalClass = classifyKeyError(lastError);
  const rawFinal = lastError instanceof Error ? lastError.message : String(lastError);
  const finalFriendly = userKeyFailureMessage
    ? lastCandidate.isUserKey
      ? userKeyFailureMessage
      : `${userKeyFailureMessage} Backup workspace AI service is also temporarily busy.`
    : formatFriendlyGeminiError(lastError, lastCandidate.slot, lastCandidate.isUserKey, false);

  throw new GeminiStepError(finalFriendly, {
    failover: finalClass.failover,
    cooldownMs: finalClass.cooldownMs,
    rawMessage: rawFinal,
    userKeyError: userKeyFailureMessage,
  });
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const candidate = (
    response as {
      candidates?: Array<{
        groundingMetadata?: {
          groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
        };
      }>;
    }
  )?.candidates?.[0];
  const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk.web?.uri?.trim();
    const title = chunk.web?.title?.trim() || 'Web Source';
    if (!uri) continue;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    } catch {
      continue;
    }
    if (!seen.has(uri)) {
      seen.add(uri);
      sources.push({ title, uri });
    }
  }
  return sources.slice(0, 8);
}

function cleanJsonResponseText(raw: string | undefined): string {
  return (raw ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function extractDomainTokensFromText(input: string): string[] {
  const matches = input.toLowerCase().match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/g) ?? [];
  return matches.map((d) => d.replace(/^www\./, ''));
}

function matchesDomainOrSubdomain(host: string, domain: string): boolean {
  const cleanHost = host.replace(/^www\./, '').toLowerCase();
  const cleanDomain = domain.replace(/^www\./, '').toLowerCase();
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

function isSearchRedirectHost(host: string): boolean {
  const clean = host.replace(/^www\./, '').toLowerCase();
  return (
    clean === 'vertexaisearch.cloud.google.com' ||
    clean === 'google.com' ||
    clean === 'news.google.com' ||
    clean.endsWith('.googleusercontent.com')
  );
}

function isOfficialAuthorityHost(host: string): boolean {
  const clean = host.replace(/^www\./, '').toLowerCase();
  return (
    /\.(gov|edu|mil|int)$/i.test(clean) ||
    /\.(gov|edu|ac|gob|gouv)\.[a-z]{2,3}$/i.test(clean)
  );
}

const UNTRUSTED_DOMAINS = [
  'reddit.com',
  'redd.it',
  'quora.com',
  'medium.com',
  'substack.com',
  'wordpress.com',
  'wixsite.com',
  'weebly.com',
  'tumblr.com',
  'livejournal.com',
  'hubpages.com',
  'wattpad.com',
  'pinterest.com',
  'tiktok.com',
  'facebook.com',
  'fb.com',
  'instagram.com',
  'x.com',
  'twitter.com',
  't.co',
  'youtube.com',
  'youtu.be',
  'threads.net',
  'bsky.app',
  'mastodon.social',
  'vk.com',
  't.me',
  'telegram.me',
  'discord.com',
  'pastebin.com',
  '4chan.org',
  '8kun.top',
  'theonion.com',
  'babylonbee.com',
  'clickhole.com',
  'waterfordwhispersnews.com',
  'duffelblog.com',
  'worldnewsdailyreport.com',
  'empirenews.net',
  'huzlers.com',
  'infowars.com',
  'naturalnews.com',
  'beforeitsnews.com',
  'yournewswire.com',
  'newspunch.com',
  'thepeoplesvoice.tv',
];

const UNTRUSTED_PUBLISHER_NAMES = [
  'reddit',
  'quora',
  'medium',
  'substack',
  'blogspot',
  'wordpress.com',
  'wixsite',
  'tumblr',
  'tiktok',
  'facebook',
  'instagram',
  'youtube',
  'the onion',
  'babylon bee',
  'clickhole',
  'infowars',
  'natural news',
  'before it is news',
  'newspunch',
];

const TRUSTED_AUTHORITY_DOMAINS = [
  // International institutions & official standards bodies
  'europa.eu',
  'un.org',
  'who.int',
  'wto.org',
  'imf.org',
  'worldbank.org',
  'oecd.org',
  'unesco.org',
  'unicef.org',
  'nasa.gov',
  'esa.int',
  'noaa.gov',
  'nih.gov',
  'cdc.gov',
  'fda.gov',
  'cern.ch',
  // Global wire agencies & broadcasters
  'reuters.com',
  'apnews.com',
  'afp.com',
  'bbc.com',
  'bbc.co.uk',
  'aljazeera.com',
  'dw.com',
  'france24.com',
  'euronews.com',
  'npr.org',
  'pbs.org',
  'cbc.ca',
  'abc.net.au',
  'nhk.or.jp',
  'japantimes.co.jp',
  'straitstimes.com',
  'channelnewsasia.com',
  'scmp.com',
  'koreaherald.com',
  'arabnews.com',
  'gulfnews.com',
  'thenationalnews.com',
  // Major newspapers, business & finance
  'nytimes.com',
  'washingtonpost.com',
  'wsj.com',
  'ft.com',
  'economist.com',
  'bloomberg.com',
  'cnbc.com',
  'cnn.com',
  'theguardian.com',
  'independent.co.uk',
  'telegraph.co.uk',
  'thetimes.co.uk',
  'news.sky.com',
  'sky.com',
  'forbes.com',
  'fortune.com',
  'businessinsider.com',
  'axios.com',
  'politico.com',
  'thehill.com',
  'usatoday.com',
  'latimes.com',
  'time.com',
  'theatlantic.com',
  'newyorker.com',
  'marketwatch.com',
  'barrons.com',
  'finance.yahoo.com',
  'news.yahoo.com',
  'nbcnews.com',
  'cbsnews.com',
  'abcnews.go.com',
  'foxbusiness.com',
  // Technology, AI, cybersecurity & official tech blogs
  'techcrunch.com',
  'theverge.com',
  'wired.com',
  'arstechnica.com',
  'engadget.com',
  'zdnet.com',
  'cnet.com',
  'venturebeat.com',
  'technologyreview.com',
  'ieee.org',
  'acm.org',
  '9to5mac.com',
  '9to5google.com',
  'macrumors.com',
  'androidauthority.com',
  'bleepingcomputer.com',
  'krebsonsecurity.com',
  'thehackernews.com',
  'darkreading.com',
  'tomshardware.com',
  'gsmarena.com',
  'coindesk.com',
  'cointelegraph.com',
  'decrypt.co',
  'electrek.co',
  'insideevs.com',
  'searchengineland.com',
  'searchenginejournal.com',
  'github.blog',
  'blog.google',
  'deepmind.google',
  'ai.google',
  'openai.com',
  'anthropic.com',
  'microsoft.com',
  'apple.com',
  'nvidia.com',
  'aws.amazon.com',
  'cloudflare.com',
  'mozilla.org',
  // Science, peer-reviewed journals & health
  'nature.com',
  'science.org',
  'sciencemag.org',
  'cell.com',
  'thelancet.com',
  'nejm.org',
  'bmj.com',
  'jamanetwork.com',
  'sciencedaily.com',
  'scientificamerican.com',
  'newscientist.com',
  'phys.org',
  'livescience.com',
  'space.com',
  'mayoclinic.org',
  'clevelandclinic.org',
  'webmd.com',
  'healthline.com',
  'medicalnewstoday.com',
  // Sports, culture & reference
  'espn.com',
  'espncricinfo.com',
  'skysports.com',
  'theathletic.com',
  'fifa.com',
  'uefa.com',
  'olympics.com',
  'icc-cricket.com',
  'nba.com',
  'nfl.com',
  'formula1.com',
  'variety.com',
  'hollywoodreporter.com',
  'deadline.com',
  'billboard.com',
  'rollingstone.com',
  'ign.com',
  'polygon.com',
  'eurogamer.net',
  'gamespot.com',
  'retaildive.com',
  'prnewswire.com',
  'businesswire.com',
  'globenewswire.com',
  'britannica.com',
  // US & international trusted outlets
  'cbssports.com',
  'thehill.com',
  'npr.org',
  'nytimes.com',
  'dawn.com',
  'geo.tv',
  'thehindu.com',
  'indianexpress.com',
  'ndtv.com',
  'hindustantimes.com',
  'timesofindia.indiatimes.com',
  'livemint.com',
  'moneycontrol.com',
  'asia.nikkei.com',
  'nikkei.com',
  'techradar.com',
  'tomsguide.com',
  'pcgamer.com',
  'semafor.com',
  'statnews.com',
  'medscape.com',
  'wikipedia.org',
  'globalnews.ca',
  'ctvnews.ca',
  'smh.com.au',
  'irishtimes.com',
  'rte.ie',
  'aa.com.tr',
  'msn.com',
  'yahoo.com',
];

const TRUSTED_PUBLISHER_NAMES = [
  'reuters',
  'associated press',
  'ap news',
  'afp',
  'bbc',
  'bbc news',
  'al jazeera',
  'deutsche welle',
  'dw',
  'france 24',
  'euronews',
  'bloomberg',
  'financial times',
  'wall street journal',
  'wsj',
  'new york times',
  'washington post',
  'the guardian',
  'the economist',
  'cnbc',
  'cnn',
  'npr',
  'pbs',
  'cbc',
  'forbes',
  'fortune',
  'business insider',
  'marketwatch',
  'barrons',
  'yahoo',
  'msn',
  'axios',
  'politico',
  'the hill',
  'usa today',
  'abc news',
  'cbs news',
  'nbc news',
  'sky news',
  'independent',
  'telegraph',
  'the times',
  'techcrunch',
  'the verge',
  'wired',
  'ars technica',
  'engadget',
  'zdnet',
  'cnet',
  'techradar',
  'macrumors',
  '9to5mac',
  '9to5google',
  'android authority',
  'gsmarena',
  'mit technology review',
  'venturebeat',
  'ieee spectrum',
  'bleepingcomputer',
  'the hacker news',
  'krebs on security',
  'coindesk',
  'cointelegraph',
  'decrypt',
  'electrek',
  'insideevs',
  'scientific american',
  'nature',
  'science daily',
  'phys.org',
  'live science',
  'space.com',
  'new scientist',
  'nasa',
  'world health organization',
  'european union',
  'united nations',
  'mayo clinic',
  'cleveland clinic',
  'webmd',
  'healthline',
  'medical news today',
  'espn',
  'espncricinfo',
  'sky sports',
  'the athletic',
  'variety',
  'hollywood reporter',
  'deadline',
  'billboard',
  'rolling stone',
  'ign',
  'polygon',
  'eurogamer',
  'gamespot',
  'retail dive',
  'search engine journal',
  'search engine land',
  'cbs sports',
  'the hindu',
  'indian express',
  'hindustan times',
  'times of india',
  'ndtv',
  'nikkei asia',
  'straits times',
  'channel newsasia',
  'south china morning post',
  'japan times',
  'dawn',
  'geo news',
  'google blog',
  'openai',
  'anthropic',
  'microsoft',
  'nvidia',
  'cloudflare',
  'britannica',
  'wikipedia',
];

function titleContainsBrand(normalizedTitle: string, brand: string): boolean {
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(normalizedTitle);
}

function isBlockedHost(host: string): boolean {
  const clean = host.replace(/^www\./, '').toLowerCase();
  if (!clean) return false;
  if (clean.includes('.blogspot.') || clean.startsWith('blogspot.')) return true;
  return UNTRUSTED_DOMAINS.some((blocked) => matchesDomainOrSubdomain(clean, blocked));
}

function isTrustedHost(host: string, allowedHosts: string[]): boolean {
  const clean = host.replace(/^www\./, '').toLowerCase();
  if (!clean || isBlockedHost(clean)) return false;
  if (isOfficialAuthorityHost(clean)) return true;
  if (TRUSTED_AUTHORITY_DOMAINS.some((trusted) => matchesDomainOrSubdomain(clean, trusted))) {
    return true;
  }
  return allowedHosts.some((allowed) => matchesDomainOrSubdomain(clean, allowed));
}

export function isSourceBlocked(source: GroundingSource): boolean {
  let uriHost = '';
  try {
    uriHost = new URL(source.uri).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return true;
  }

  if (uriHost && !isSearchRedirectHost(uriHost) && isBlockedHost(uriHost)) {
    return true;
  }

  const title = (source.title || '').trim();
  if (!title) return false;
  const titleDomains = extractDomainTokensFromText(title);
  if (titleDomains.some((dom) => isBlockedHost(dom))) {
    return true;
  }

  const lowerTitle = title.toLowerCase();
  return UNTRUSTED_PUBLISHER_NAMES.some((brand) => titleContainsBrand(lowerTitle, brand));
}

export function isSourceTrusted(
  source: GroundingSource,
  allowedHosts: string[] = []
): boolean {
  if (isSourceBlocked(source)) return false;

  let uriHost = '';
  try {
    uriHost = new URL(source.uri).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return false;
  }

  if (uriHost && !isSearchRedirectHost(uriHost)) {
    return isTrustedHost(uriHost, allowedHosts);
  }

  // For Google Search Grounding redirect URIs, verify publisher domain/brand from chunk title
  const title = (source.title || '').trim();
  if (!title) return false;

  const titleDomains = extractDomainTokensFromText(title);
  if (titleDomains.some((dom) => isTrustedHost(dom, allowedHosts))) {
    return true;
  }

  const lowerTitle = title.toLowerCase();
  return TRUSTED_PUBLISHER_NAMES.some((brand) => titleContainsBrand(lowerTitle, brand));
}

export function filterAndAssessSources(
  sources: GroundingSource[],
  options?: { trustedOnly?: boolean; allowedHosts?: string[] }
): {
  filteredSources: GroundingSource[];
  trustedSources: GroundingSource[];
  rejectedCount: number;
  trustedCount: number;
} {
  const allowedHosts = (options?.allowedHosts ?? [])
    .map((h) => h.replace(/^www\./, '').toLowerCase().trim())
    .filter(Boolean);

  const nonBlocked: GroundingSource[] = [];
  const trustedSources: GroundingSource[] = [];
  let rejectedCount = 0;

  for (const source of sources) {
    if (!source?.uri || isSourceBlocked(source)) {
      rejectedCount += 1;
      continue;
    }
    nonBlocked.push(source);
    if (isSourceTrusted(source, allowedHosts)) {
      trustedSources.push(source);
    } else if (options?.trustedOnly) {
      rejectedCount += 1;
    }
  }

  return {
    filteredSources: options?.trustedOnly ? trustedSources : nonBlocked,
    trustedSources,
    rejectedCount,
    trustedCount: trustedSources.length,
  };
}

export interface ResearchAndGenerateResult {
  chosenTopic: string;
  sources: GroundingSource[];
  content: GeneratedContentBundle;
  keySlotUsed: number;
  usedUserKey: boolean;
  keySourceLabel: string;
  failoverNotes: string[];
}

interface CombinedContentDraft {
  factCheckPassed: boolean;
  factCheckNote: string;
  chosenTopic: string;
  seoTitle: string;
  seoSlug: string;
  metaDescription: string;
  bloggerArticleText: string;
  bloggerTags: string[];
  researchSummary: string;
  imagePrompt: string;
  imageSearchQuery: string;
  blueskyPost: string;
  facebookPost: string;
  instagramCaption: string;
  xPost: string;
  xThread: string[];
  linkedinPost: string;
  threadsPost: string;
  mastodonPost: string;
  telegramPost: string;
  socialTeaser: string;
}

export interface GeminiWorkflowProgressEvent {
  stage: 'queued' | 'research' | 'article' | 'social' | 'image';
  stepIndex: number;
  percent: number;
  label: string;
  detail?: string;
  topic?: string;
}

export async function researchAndGenerateBundle(params: {
  niche: string;
  topic?: string;
  customInstruction?: string;
  imageUrl?: string;
  autoAttachFreeImage?: boolean;
  avoidTopics?: string[];
  userGeminiKey?: string | null;
  sourceContext?: ExtractedSourceContext | null;
  requireTrustedVerification?: boolean;
  allowedSourceHost?: string | null;
  onProgress?: (event: GeminiWorkflowProgressEvent) => void;
}): Promise<ResearchAndGenerateResult> {
  if ((geminiState.pendingWorkflowCount ?? 0) > 0) {
    params.onProgress?.({
      stage: 'queued',
      stepIndex: 1,
      percent: 10,
      label: 'Queued behind active AI workflow...',
      detail: `${geminiState.pendingWorkflowCount} workflow(s) currently ahead in sequential Gemini queue.`,
    });
  }

  // Run each generation workflow strictly one after another so Gemini never receives parallel bursts
  return enqueueGeminiWorkflow(async () => {
    const niche = params.niche.trim();
    const customTopic = params.topic?.trim() || '';
    const customInstruction = params.customInstruction?.trim() || '';
    const avoidList = (params.avoidTopics ?? []).slice(0, 20);
    const userGeminiKey = params.userGeminiKey?.trim() || null;
    let activeSourceContext: ExtractedSourceContext | null = params.sourceContext ?? null;
    const requireTrustedVerification = Boolean(params.requireTrustedVerification);
    const allowedHosts = params.allowedSourceHost?.trim() ? [params.allowedSourceHost.trim()] : [];

    if (requireTrustedVerification && activeSourceContext) {
      const feedAudit = filterAndAssessSources(activeSourceContext.relatedSources ?? [], {
        trustedOnly: true,
        allowedHosts,
      });
      if (feedAudit.trustedSources.length === 0) {
        throw new Error(
          'Configured source/RSS feed belongs to a blocked or unverified third-party domain; skipped auto-publish to prevent unverified content.'
        );
      }
    }

    const avoidPrompt =
      avoidList.length > 0
        ? `\nIMPORTANT: Do NOT repeat or cover these previously published topics:\n- ${avoidList.join('\n- ')}\nSelect a genuinely fresh, distinct breaking development.`
        : '';

    const instructionFocus = customInstruction
      ? `\nEditorial & Tone Directive from User:\n${customInstruction}`
      : '';

    const trustedDirective = requireTrustedVerification
      ? `\nSTRICT SOURCE & VERIFICATION MANDATE:\n- Collect facts ONLY from reputable, established news agencies (Reuters, AP, NPR, NYT, Bloomberg, FT, WSJ, CNBC, BBC, Al Jazeera, TechCrunch, Nature, CBS Sports, official newsrooms), government/institutional portals (.gov, .edu, WHO, UN, NASA), or peer-reviewed publications.\n- NEVER rely on Reddit, Quora, unverified personal blogs, Medium/Substack rumors, social media gossip, clickbait tabloids, or satire sites.\n- Cross-verify dates, names, and numbers; omit any unconfirmed claim rather than guessing.`
      : '';

    const userRequestedSpecificRegion = /\b(bangladesh|dhaka|south asia|local)\b/i.test(
      `${customTopic} ${customInstruction}`
    );
    const geoScopeDirective = userRequestedSpecificRegion
      ? ''
      : `\nEDITORIAL GEOGRAPHIC FOCUS (US & GLOBAL NEWS):\n- Prioritize major United States and global international news developments with broad worldwide significance (reported by premier US and international outlets such as AP, Reuters, NPR, NYT, WSJ, Bloomberg, CNBC, BBC, TechCrunch, CBS Sports).\n- Do NOT pick minor local Bangladesh or regional South Asian domestic stories unless explicitly requested in the topic or custom instructions.`;

    const currentDateUtc = new Date().toISOString().slice(0, 10);
    const recencyDirective = `\nRECENCY & LATEST UPLOAD MANDATE (Today: ${currentDateUtc}):\n- Select ONLY from the most recently published/uploaded news sources (preferring articles uploaded today or within the last 24–48 hours).\n- When RSS feed entries are listed, #1 is sorted newest-first—prioritize the newest uncovered breaking story rather than older archive pieces.`;

    const buildResearchPrompt = (ctx: ExtractedSourceContext | null): string => {
      const sourceBlock = ctx
        ? `\nPrimary Source ${ctx.feedType === 'rss' ? 'RSS/Atom Feed' : 'Web Article'} (${ctx.url}):\n${ctx.summary}\n\nExtract verified facts primarily from this source material${customTopic ? ` with special focus on "${customTopic}"` : ''}.`
        : '';
      if (ctx) {
        return `Select the single newest, strongest fresh US or global story from the provided ${ctx.feedType === 'rss' ? 'RSS feed stories (sorted most recent first)' : 'source article'} within the "${niche}" category and produce an original, professional editorial research brief (280-420 words).${customTopic ? ` Focus Angle: "${customTopic}".` : ''}${avoidPrompt}${instructionFocus}${geoScopeDirective}${recencyDirective}${trustedDirective}${sourceBlock}\n\nEDITORIAL REWRITE RULE:\n- Do NOT copy the source headline or source sentences verbatim.\n- Reframe the topic with a fresh, clear, professional editorial angle while keeping every fact, date, figure, entity, and source attribution 100% accurate.\n- Organize the brief clearly: Reframed Topic Angle, Verified Key Facts & Figures, Broader Industry/Public Context, and Attributed Sources.`;
      }
      if (customTopic) {
        return `Research the most recently published/uploaded real-time US and global news, verified facts, key developments, dates, and public context about: "${customTopic}" within the "${niche}" category.${avoidPrompt}${instructionFocus}${geoScopeDirective}${recencyDirective}${trustedDirective}\n\nProvide a concise, well-organized, originally written factual briefing (280-420 words) with key statistics, attributed reputable sources, and why this matters right now.`;
      }
      return `Discover the single most important, most recently published breaking story or trending development happening today (${currentDateUtc}) in the "${niche}" niche.${avoidPrompt}${instructionFocus}${geoScopeDirective}${recencyDirective}${trustedDirective}\n\nFirst state a clear, freshly framed editorial topic headline (without copying any source headline verbatim), then provide a concise originally written factual briefing (280-420 words) with verified facts, timelines, attributed reputable media/official sources, and broader context.`;
    };

    const allFailoverNotes: string[] = [];

    params.onProgress?.({
      stage: 'research',
      stepIndex: 1,
      percent: 20,
      label: requireTrustedVerification
        ? 'Step 1/5 · Verifying story from trusted news & official sources...'
        : 'Step 1/5 · Researching topic & live news...',
    });

    type Step1Output = {
      result: { text: string; sources: GroundingSource[] };
      activeSlot: number;
      usedUserKey: boolean;
      keySourceLabel: string;
      activeKey: string;
      modelUsed: string;
      failoverNotes: string[];
    };

    let step1: Step1Output | null = null;
    let usingNonBlockedSearchFallback = false;
    const serverKeys = getConfiguredGeminiKeys();
    const initialQueue = buildOrderedCandidateQueue(serverKeys, userGeminiKey);
    const hasSearchReadyKey = initialQueue.some(
      (candidate) =>
        Date.now() >= (geminiState.searchGroundingCooldownByKey?.get(candidate.key) ?? 0)
    );
    const searchOnCooldown = initialQueue.length > 0 && !hasSearchReadyKey;

    if (activeSourceContext) {
      // Source URL or RSS feed already provided — skip Google Search Grounding to preserve Free-Tier quota
      params.onProgress?.({
        stage: 'research',
        stepIndex: 1,
        percent: 28,
        label: 'Step 1/5 · Synthesizing verified source feed...',
        detail: `Using ${activeSourceContext.feedType === 'rss' ? 'RSS/Atom feed' : 'source article'} directly.`,
      });
      step1 = await runPacedGeminiStep(
        'Step 1/2 (Source-Grounded Briefing)',
        async (ai, _slot, modelName) => {
          const res = await ai.models.generateContent({
            model: modelName,
            contents: buildResearchPrompt(activeSourceContext),
            config: {
              systemInstruction:
                'You are a senior newsroom fact-checking editor. Synthesize verified facts ONLY from the provided source feed/article—never invent statistics, quotes, or claims—and ALWAYS paraphrase and reframe them in fresh, polished, original editorial prose rather than copying source headlines or sentences verbatim.',
              ...(modelName === PRIMARY_GEMINI_MODEL
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          });
          const text = (res.text ?? '').trim();
          if (!text) {
            throw new Error('AI returned an empty research briefing.');
          }
          return { text, sources: [] };
        },
        { advanceCursorOnSuccess: false, userGeminiKey }
      );
    } else {
      let needsLiveRssFallback = searchOnCooldown;
      let justProbedSearch = false;
      let groundingErr: unknown = null;
      let nonBlockedSearchFallback: Step1Output | null = null;

      if (!searchOnCooldown) {
        try {
          const searchAttempt = await runPacedGeminiStep(
            'Step 1/2 (News Research + Search Grounding)',
            async (ai, _slot, modelName) => {
              const res = await ai.models.generateContent({
                model: modelName,
                contents: buildResearchPrompt(null),
                config: {
                  systemInstruction: requireTrustedVerification
                    ? 'You are a senior US & global fact-checking investigative journalist. Ground every claim strictly in premier US and international news agencies (AP, Reuters, NPR, NYT, WSJ, Bloomberg, CNBC, BBC, TechCrunch), official government/institutional websites (.gov/.edu/.org), or primary company announcements returned by Google Search. Prioritize US & global developments rather than minor regional stories. Reject blogs, forums, rumors, and satire.'
                    : 'You are a US & global investigative news researcher. Ground your briefing in current, verifiable US and international web search findings. Keep the briefing focused, accurate, and concise.',
                  ...(modelName === PRIMARY_GEMINI_MODEL
                    ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                    : {}),
                  tools: [{ googleSearch: {} }],
                },
              });
              const text = (res.text ?? '').trim();
              if (!text) {
                throw new Error('AI Search Grounding returned an empty research briefing.');
              }
              return { text, sources: extractGroundingSources(res) };
            },
            {
              models: [PRIMARY_GEMINI_MODEL],
              advanceCursorOnSuccess: false,
              skipCooldownOnFail: true,
              skipSingleKeyRetry: true,
              userGeminiKey,
            }
          );

          const searchAudit = filterAndAssessSources(searchAttempt.result.sources, {
            trustedOnly: requireTrustedVerification,
            allowedHosts,
          });
          if (requireTrustedVerification && searchAudit.trustedSources.length === 0) {
            const nonBlockedCheck = filterAndAssessSources(searchAttempt.result.sources, {
              trustedOnly: false,
              allowedHosts,
            });
            if (nonBlockedCheck.filteredSources.length > 0) {
              nonBlockedSearchFallback = searchAttempt;
            }
            justProbedSearch = true;
            needsLiveRssFallback = true;
          } else {
            step1 = searchAttempt;
          }
        } catch (err) {
          groundingErr = err;
          const { failover, cooldownMs } = classifyKeyError(err);
          if (!failover || cooldownMs === AUTH_ERROR_COOLDOWN_MS) {
            throw err;
          }

          justProbedSearch = true;
          needsLiveRssFallback = true;
          if (cooldownMs > 0) {
            const until = Date.now() + SEARCH_GROUNDING_COOLDOWN_MS;
            for (const candidate of initialQueue) {
              geminiState.searchGroundingCooldownByKey?.set(candidate.key, until);
            }
          }
        }
      }

      if (!step1 && needsLiveRssFallback) {
        params.onProgress?.({
          stage: 'research',
          stepIndex: 1,
          percent: 25,
          label: 'Step 1/5 · Fetching live trusted news feeds...',
          detail: searchOnCooldown
            ? 'Using Free-Tier friendly live news RSS discovery.'
            : 'Google Search Grounding rate-limited; switching to live trusted news feeds.',
        });

        const liveNewsContext = await fetchLiveNewsFallbackContext({
          niche,
          topic: customTopic || undefined,
          avoidTopics: avoidList,
          trustedOnly: requireTrustedVerification,
          isBlockedSource: isSourceBlocked,
          isTrustedSource: (s) => isSourceTrusted(s, allowedHosts),
        });

        if (justProbedSearch) {
          await sleep(GEMINI_INTER_STEP_GAP_MS);
        }

        if (liveNewsContext && liveNewsContext.relatedSources.length > 0) {
          activeSourceContext = liveNewsContext;
          allFailoverNotes.push(
            'Step 1/2: Switched to live trusted news RSS feeds automatically (Google Search Grounding quota/limit bypassed for Free-Tier compatibility).'
          );
          params.onProgress?.({
            stage: 'research',
            stepIndex: 1,
            percent: 32,
            label: 'Step 1/5 · Analyzing live trusted news stories...',
            detail: `Loaded ${liveNewsContext.relatedSources.length} verified news source(s).`,
          });

          step1 = await runPacedGeminiStep(
            'Step 1/2 (Live Trusted News Briefing)',
            async (ai, _slot, modelName) => {
              const res = await ai.models.generateContent({
                model: modelName,
                contents: buildResearchPrompt(activeSourceContext),
                config: {
                  systemInstruction:
                    'You are a senior newsroom fact-checking editor. Extract ONLY verified facts, names, dates, and developments from the provided live trusted news stories—never invent unsupported statistics or external claims—and ALWAYS rewrite and reframe the story in crisp, original editorial prose instead of copying source headlines or sentences verbatim.',
                  ...(modelName === PRIMARY_GEMINI_MODEL
                    ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                    : {}),
                },
              });
              const text = (res.text ?? '').trim();
              if (!text) {
                throw new Error('Gemini returned an empty research briefing.');
              }
              return { text, sources: [] };
            },
            { advanceCursorOnSuccess: false, userGeminiKey }
          );
        } else if (nonBlockedSearchFallback) {
          step1 = nonBlockedSearchFallback;
          usingNonBlockedSearchFallback = true;
        } else {
          if (requireTrustedVerification) {
            if (groundingErr instanceof GeminiStepError && groundingErr.userKeyError) {
              throw new Error(
                `${groundingErr.userKeyError} Live trusted news fallback feeds also returned no matching trusted sources for this topic.`
              );
            }
            throw new Error(
              'Live trusted news feeds and Google Search Grounding did not return verifiable trusted sources right now; skipped auto-publish to prevent unverified content.'
            );
          }

          allFailoverNotes.push(
            'Step 1/2: Live web search is temporarily unavailable; continuing with standard AI research briefing.'
          );
          params.onProgress?.({
            stage: 'research',
            stepIndex: 1,
            percent: 28,
            label: 'Step 1/5 · Running standard AI briefing...',
            detail: 'Switched to standard research briefing.',
          });

          step1 = await runPacedGeminiStep(
            'Step 1/2 (Standard Research Briefing)',
            async (ai, _slot, modelName) => {
              const res = await ai.models.generateContent({
                model: modelName,
                contents: buildResearchPrompt(null),
                config: {
                  systemInstruction:
                    'You are a knowledgeable editorial researcher. Write a well-structured, accurate, concrete briefing on the topic.',
                  ...(modelName === PRIMARY_GEMINI_MODEL
                    ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                    : {}),
                },
              });
              const text = (res.text ?? '').trim();
              if (!text) {
                throw new Error('Gemini returned an empty research briefing.');
              }
              return { text, sources: [] };
            },
            { advanceCursorOnSuccess: false, userGeminiKey }
          );
        }
      }
    }

    if (!step1) {
      throw new Error('Unable to complete Step 1 research briefing.');
    }

    allFailoverNotes.push(...step1.failoverNotes);
    const { text: researchText, sources: groundedSources } = step1.result;
    const rawCombinedSources: GroundingSource[] = [];
    const seenSourceUris = new Set<string>();
    for (const s of [...(activeSourceContext?.relatedSources ?? []), ...groundedSources]) {
      if (s?.uri && !seenSourceUris.has(s.uri)) {
        seenSourceUris.add(s.uri);
        rawCombinedSources.push(s);
      }
    }

    const sourceAudit = filterAndAssessSources(rawCombinedSources, {
      trustedOnly: requireTrustedVerification && !usingNonBlockedSearchFallback,
      allowedHosts,
    });
    const sources = sourceAudit.filteredSources;

    if (requireTrustedVerification) {
      if (sources.length === 0) {
        throw new Error(
          'No trusted news organization, official (.gov/.edu), or verified media source corroborated this story; skipped auto-publish to prevent unverified or fake posts.'
        );
      }
      if (sourceAudit.rejectedCount > 0) {
        allFailoverNotes.push(
          `Trusted-source filter removed ${sourceAudit.rejectedCount} unverified/third-party link(s); verified with ${sources.length} trusted source(s).`
        );
      }
    }

    // Workflow Step 2: Unified Long-Form Blog Article, SEO Metadata, Fact Verification & Social Adaptations (1 API call saves Free-Tier quota & Worker subrequests)
    params.onProgress?.({
      stage: 'article',
      stepIndex: 2,
      percent: 52,
      label: requireTrustedVerification
        ? 'Step 2/5 · Fact-checking briefing & writing SEO pack...'
        : 'Step 2/5 · Writing SEO article, metadata & social pack...',
    });

    const verifiedSourcesSummary =
      sources.length > 0
        ? sources.map((s, i) => `${i + 1}. ${s.title} (${s.uri})`).join('\n')
        : 'No external web source URLs returned';

    const factVerificationDirectives = requireTrustedVerification
      ? `\nStrict Fact-Checking & Anti-Misinformation Mandate:
- Rely ONLY on verifiable facts, dates, entities, quotes, and statistics present in the Verified Research Briefing and Verified Trusted Sources below.
- NEVER fabricate numbers, fake quotes, unconfirmed social-media rumors, clickbait exaggerations, or unsupported claims.
- Set "factCheckPassed": true ONLY if the story is genuinely grounded in reputable factual reporting (not satire, parody, hoax, rumor, or AI guesswork). If the story appears dubious, unverified, contradictory, or lacks factual basis, set "factCheckPassed": false and briefly explain why in "factCheckNote".`
      : `\nFact-Check Note:
- Stay faithful to the research briefing and do not invent statistics or quotes. Set "factCheckPassed": true if grounded in factual context, or false if the briefing describes satire/hoax/unverified rumor, and note it in "factCheckNote".`;

    const hookEditorialMandate = `
ORIGINAL EDITORIAL REWRITE & PROFESSIONAL PRESENTATION MANDATE (Critical):
- NEVER republish or copy-paste any source headline, lead paragraph, or sentence wording verbatim. Completely rewrite and transform the story into fresh, authoritative, publication-grade journalism while preserving 100% factual accuracy.
- Craft an original, engaging, professional headline ("seoTitle" and "chosenTopic") that highlights what changed and why it matters—do NOT mirror the original source title word-for-word.
- Open every article and social post with a compelling, clear, reader-friendly hook rooted strictly in verified facts—avoid generic filler openings ("In recent news...", "Today we look at...") AND avoid cheap/spammy clickbait.
- Write "bloggerArticleText" like a polished editorial feature: smooth transitions, crisp analytical subheadings ("## What Changed", "## Key Context & Impact", "## Looking Ahead" tailored to the story), clear takeaways, and natural attribution to reputable sources.
- Tailor each social channel uniquely (executive insight for LinkedIn, sharp takeaway for X, discussion-driven framing for Facebook, clean structured news brief for Telegram, storytelling for Instagram) so the posts feel thoughtfully curated rather than copy-pasted.`;

    const combinedPrompt = `Based strictly on the verified facts in the research briefing below, verify factual integrity and produce a freshly rewritten, professional SEO blog article/metadata AND uniquely tailored social media posts for every channel in one JSON payload.

Niche: ${niche}
Requested Topic: ${customTopic || 'Trending story discovered in briefing'}
${customInstruction ? `\nCustom User AI Instructions (Follow carefully for tone, language, style, or CTA):\n${customInstruction}\n` : ''}${factVerificationDirectives}${hookEditorialMandate}

Verified Sources:
${verifiedSourcesSummary}

Research Briefing:
${researchText}

Output requirements:
1. factCheckPassed: Boolean indicating whether every claim is factually grounded in reputable sources (false if rumor, satire, hoax, or unsupported).
2. factCheckNote: Short 1-sentence verification note summarizing source backing or why verification failed.
3. chosenTopic: A freshly worded, crisp, professional 5-12 word editorial topic headline (never copied verbatim from source titles).
4. seoTitle: Polished, engaging, freshly rewritten SEO headline (50-65 characters) with clear stakes and authority.
5. seoSlug: URL-safe lowercase hyphenated slug matching your new seoTitle.
6. metaDescription: Original, compelling SEO meta description (135-158 characters) summarizing the core impact for readers.
7. bloggerArticleText: Polished, originally written, well-structured, SEO-friendly long-form article (500-750 words) in clean paragraphs with descriptive editorial section headings prefixed by "## ". Open with an engaging 1-2 sentence hook highlighting why this development matters, explain the verified facts clearly in your own authoritative voice, add useful context/implications, and end with a thoughtful conclusion. Do NOT copy source sentences verbatim and do NOT include raw HTML tags.
8. bloggerTags: 4-6 concise topical tags without commas.
9. researchSummary: 2-3 sentence original executive brief highlighting the core shift and real-world significance.
10. imagePrompt: Detailed visual description (20-35 words) for an editorial cover image without overlaid text.
11. imageSearchQuery: 2-4 concise English photography keywords (no punctuation or quotes, e.g. "solar panel farm sunset") for finding a real copyright-free photo.
12. blueskyPost: Freshly written, starts on line 1 with an original punchy headline, followed by a sharp takeaway strictly <= 290 characters including 2 relevant hashtags.
13. facebookPost: Freshly written, starts on line 1 with an engaging editorial headline, then a line break and a polished, conversational Facebook Page post (110-200 words) with key insights and a thoughtful question.
14. instagramCaption: Freshly written, starts on line 1 with an engaging hook line, then a line break and clean visual storytelling (85-160 words) with 5-8 relevant hashtags at the bottom.
15. xPost: Freshly worded breaking insight strictly <= 270 characters with 1-2 hashtags (never copy the original source headline verbatim).
16. xThread: Array of 3 connected, originally written thread posts, each strictly <= 270 characters, numbered 1/3, 2/3, 3/3 — tweet 1/3 opens with a strong analytical hook.
17. linkedinPost: Freshly written, starts on line 1 with a sharp industry-focused headline, then a line break and thoughtful executive commentary (110-180 words) highlighting strategic takeaways.
18. threadsPost: Freshly written, starts with an instant conversation-sparking hook line strictly <= 460 characters.
19. mastodonPost: Freshly written, starts with a crisp, informative headline/hook line strictly <= 460 characters with 2-3 relevant hashtags.
20. telegramPost: Formatted Telegram channel news brief starting with an originally rewritten headline on line 1 + 2-3 concise bullet/takeaway lines + key context (250-700 characters).
21. socialTeaser: 1-2 original, polished hook sentences (110-180 characters) summarizing the key angle to invite readers to read the full blog article.`;

    const step2 = await runPacedGeminiStep(
      'Step 2/2 (Article, SEO & Social Pack)',
      async (ai, _slot, modelName) => {
        return ai.models.generateContent({
          model: modelName,
          contents: combinedPrompt,
          config: {
            systemInstruction:
              'You are a senior managing editor, fact-checker, SEO strategist, and social media editor. Transform source briefings into 100% original, polished, professional journalism—NEVER copy-paste source headlines or source phrasing verbatim. Keep every headline engaging and publication-worthy, stay 100% faithful to verified facts, follow character limits strictly, obey any custom user instructions for tone/language, and set factCheckPassed=false if claims are unverified or dubious.',
            ...(modelName === PRIMARY_GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                factCheckPassed: { type: Type.BOOLEAN },
                factCheckNote: { type: Type.STRING },
                chosenTopic: { type: Type.STRING },
                seoTitle: { type: Type.STRING },
                seoSlug: { type: Type.STRING },
                metaDescription: { type: Type.STRING },
                bloggerArticleText: { type: Type.STRING },
                bloggerTags: { type: Type.ARRAY, items: { type: Type.STRING } },
                researchSummary: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
                imageSearchQuery: { type: Type.STRING },
                blueskyPost: { type: Type.STRING },
                facebookPost: { type: Type.STRING },
                instagramCaption: { type: Type.STRING },
                xPost: { type: Type.STRING },
                xThread: { type: Type.ARRAY, items: { type: Type.STRING } },
                linkedinPost: { type: Type.STRING },
                threadsPost: { type: Type.STRING },
                mastodonPost: { type: Type.STRING },
                telegramPost: { type: Type.STRING },
                socialTeaser: { type: Type.STRING },
              },
              required: [
                'factCheckPassed',
                'factCheckNote',
                'chosenTopic',
                'seoTitle',
                'seoSlug',
                'metaDescription',
                'bloggerArticleText',
                'bloggerTags',
                'researchSummary',
                'imagePrompt',
                'imageSearchQuery',
                'blueskyPost',
                'facebookPost',
                'instagramCaption',
                'xPost',
                'xThread',
                'linkedinPost',
                'threadsPost',
                'mastodonPost',
                'telegramPost',
                'socialTeaser',
              ],
            },
          },
        });
      },
      {
        preferredKey: step1.activeKey,
        preferredModel: step1.modelUsed,
        advanceCursorOnSuccess: true,
        userGeminiKey,
      }
    );

    allFailoverNotes.push(...step2.failoverNotes);

    const rawCombinedJson = cleanJsonResponseText(step2.result.text);
    if (!rawCombinedJson) {
      throw new Error('Gemini returned an empty article & social payload.');
    }
    let draft: CombinedContentDraft;
    try {
      draft = JSON.parse(rawCombinedJson) as CombinedContentDraft;
    } catch {
      throw new Error('Gemini returned malformed JSON during content synthesis. Please try again.');
    }

    if (requireTrustedVerification && draft.factCheckPassed === false) {
      const reason = (draft.factCheckNote || '').trim();
      throw new Error(
        reason
          ? `Fact-check blocked auto-publish: ${reason}`
          : 'Fact-check verification failed; skipped auto-publish to prevent unverified or inaccurate content.'
      );
    }

    const chosenTopic = (
      draft.chosenTopic ||
      draft.seoTitle ||
      customTopic ||
      niche
    ).slice(0, 140);

    // Workflow Step 3: Lightweight Non-Gemini Free Stock Photo Lookup
    const cleanSearchQuery = (draft.imageSearchQuery || chosenTopic).trim().slice(0, 100);

    let resolvedImageUrl = params.imageUrl?.trim() || undefined;
    let imageSource: string | undefined;
    let imageLicense: string | undefined;
    let imageAttribution: string | undefined;

    if (!resolvedImageUrl && params.autoAttachFreeImage !== false) {
      params.onProgress?.({
        stage: 'image',
        stepIndex: 4,
        percent: 78,
        label: 'Step 4/5 · Attaching copyright-free cover image...',
        topic: chosenTopic,
      });
      const matchedImage = await findBestFreeImageForTopic({
        imageSearchQuery: cleanSearchQuery,
        topic: chosenTopic,
        niche,
      });
      if (matchedImage) {
        resolvedImageUrl = matchedImage.url;
        imageSource = matchedImage.source;
        imageLicense = matchedImage.license;
        imageAttribution = matchedImage.attribution;
      }
    } else {
      params.onProgress?.({
        stage: 'image',
        stepIndex: 4,
        percent: 82,
        label: 'Step 4/5 · Finalizing publishing bundle...',
        topic: chosenTopic,
      });
    }

    return {
      chosenTopic,
      sources,
      keySlotUsed: step2.activeSlot,
      usedUserKey: step2.usedUserKey,
      keySourceLabel: step2.keySourceLabel,
      failoverNotes: allFailoverNotes,
      content: {
        seoTitle: (draft.seoTitle || chosenTopic).slice(0, 140),
        seoSlug: (draft.seoSlug || 'trending-update')
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 90),
        metaDescription: (draft.metaDescription || '').slice(0, 200),
        bloggerArticleText: draft.bloggerArticleText || researchText,
        bloggerTags: Array.isArray(draft.bloggerTags)
          ? draft.bloggerTags.slice(0, 8)
          : [niche],
        blueskyPost: (draft.blueskyPost || chosenTopic).slice(0, 300),
        facebookPost: draft.facebookPost || chosenTopic,
        instagramCaption: (
          draft.instagramCaption ||
          draft.facebookPost ||
          chosenTopic
        ).slice(0, 2200),
        xPost: (draft.xPost || chosenTopic).slice(0, 280),
        xThread: Array.isArray(draft.xThread)
          ? draft.xThread.slice(0, 5).map((t) => String(t).slice(0, 280))
          : [],
        linkedinPost: (draft.linkedinPost || draft.facebookPost || chosenTopic).slice(0, 3000),
        threadsPost: (draft.threadsPost || draft.blueskyPost || chosenTopic).slice(0, 500),
        mastodonPost: (draft.mastodonPost || draft.threadsPost || draft.blueskyPost || chosenTopic).slice(0, 500),
        telegramPost: (
          draft.telegramPost ||
          [draft.seoTitle || chosenTopic, draft.researchSummary, draft.xPost].filter(Boolean).join('\n\n')
        ).slice(0, 4000),
        socialTeaser: (
          draft.socialTeaser ||
          draft.researchSummary ||
          chosenTopic
        ).slice(0, 320),
        researchSummary: draft.researchSummary || '',
        imagePrompt: (
          draft.imagePrompt || `Editorial photograph illustrating ${chosenTopic}`
        ).slice(0, 500),
        imageSearchQuery: cleanSearchQuery,
        imageUrl: resolvedImageUrl,
        imageSource,
        imageLicense,
        imageAttribution,
      },
    };
  });
}

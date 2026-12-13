import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { GeneratedContentBundle, GroundingSource } from '../src/types.ts';
import { getEnv, getEnvEntries } from './env.ts';
import { findBestFreeImageForTopic } from './images.ts';
import type { ExtractedSourceContext } from './sourceFetch.ts';

const GEMINI_STEP_TIMEOUT_MS = 60_000;
const GEMINI_INTER_STEP_GAP_MS = 2_500;
const GEMINI_GLOBAL_GAP_MS = 1_000;
const SAME_KEY_RETRY_GAP_MS = 2_500;
const CROSS_KEY_FAILOVER_GAP_MS = 800;
const SINGLE_KEY_TRANSIENT_RETRY_GAP_MS = 3_500;
const RATE_LIMIT_COOLDOWN_MS = 45_000;
const MODEL_RATE_LIMIT_COOLDOWN_MS = 60_000;
const SEARCH_GROUNDING_COOLDOWN_MS = 2 * 60_000;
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
    return {
      slot,
      ok: true,
      latencyMs: Math.max(1, Date.now() - startedAt),
      message: `Ping OK — ${label} verified (${activeModel}).`,
      checkedAt,
    };
  } catch (err) {
    return {
      slot,
      ok: false,
      latencyMs: Math.max(1, Date.now() - startedAt),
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
  const attemptPairs = healthyPairs.length > 0 ? healthyPairs : pairs;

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
  'prnewswire.com',
  'businesswire.com',
  'globenewswire.com',
  'britannica.com',
  // Regional & Bangladesh trusted outlets
  'prothomalo.com',
  'thedailystar.net',
  'dhakatribune.com',
  'bdnews24.com',
  'tbsnews.net',
  'bssnews.net',
  'ittefaq.com.bd',
  'jugantor.com',
  'samakal.com',
  'kalerkantho.com',
  'bonikbarta.net',
  'daily-sun.com',
  'newagebd.net',
  'thefinancialexpress.com.bd',
  'dawn.com',
  'geo.tv',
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
  'forbes',
  'fortune',
  'axios',
  'politico',
  'techcrunch',
  'the verge',
  'wired',
  'ars technica',
  'mit technology review',
  'venturebeat',
  'ieee spectrum',
  'bleepingcomputer',
  'the hacker news',
  'scientific american',
  'nature',
  'science daily',
  'nasa',
  'world health organization',
  'european union',
  'united nations',
  'mayo clinic',
  'cleveland clinic',
  'espn',
  'espncricinfo',
  'sky sports',
  'prothom alo',
  'the daily star',
  'dhaka tribune',
  'bdnews24',
  'the business standard',
  'bss news',
  'google blog',
  'openai',
  'anthropic',
  'microsoft',
  'nvidia',
  'cloudflare',
  'britannica',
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
    const sourceContext = params.sourceContext ?? null;
    const requireTrustedVerification = Boolean(params.requireTrustedVerification);
    const allowedHosts = params.allowedSourceHost?.trim() ? [params.allowedSourceHost.trim()] : [];

    if (requireTrustedVerification && sourceContext) {
      const feedAudit = filterAndAssessSources(sourceContext.relatedSources ?? [], {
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
      ? `\nSTRICT SOURCE & VERIFICATION MANDATE:\n- Collect facts ONLY from reputable, established news agencies (Reuters, AP, BBC, Bloomberg, FT, WSJ, NYT, Al Jazeera, TechCrunch, Nature, official newsrooms), government/institutional portals (.gov, .edu, WHO, UN, NASA), or peer-reviewed publications.\n- NEVER rely on Reddit, Quora, unverified personal blogs, Medium/Substack rumors, social media gossip, clickbait tabloids, or satire sites.\n- Cross-verify dates, names, and numbers; omit any unconfirmed claim rather than guessing.`
      : '';

    const sourceBlock = sourceContext
      ? `\nPrimary Source ${sourceContext.feedType === 'rss' ? 'RSS/Atom Feed' : 'Web Article'} (${sourceContext.url}):\n${sourceContext.summary}\n\nBase the factual briefing primarily on this source material${customTopic ? ` with special focus on "${customTopic}"` : ''}.`
      : '';

    const researchPrompt = sourceContext
      ? `Synthesize a concise, accurate editorial briefing (250-400 words) from the provided ${sourceContext.feedType === 'rss' ? 'RSS feed stories' : 'source article'} within the "${niche}" category.${customTopic ? ` Focus Angle: "${customTopic}".` : ''}${avoidPrompt}${instructionFocus}${trustedDirective}${sourceBlock}\n\nState the exact headline/topic first, followed by verified facts, dates, key figures, attributed sources, and why it matters.`
      : customTopic
        ? `Research the latest real-time news, verified facts, key developments, dates, and public context about: "${customTopic}" within the "${niche}" category.${avoidPrompt}${instructionFocus}${trustedDirective}\n\nProvide a concise, well-organized factual briefing (250-400 words) with key statistics, attributed reputable sources, and why this matters right now.`
        : `Discover the single most important, fresh breaking story or trending development happening right now in the "${niche}" niche.${avoidPrompt}${instructionFocus}${trustedDirective}\n\nFirst state the exact specific headline/topic you selected, then provide a concise factual briefing (250-400 words) with verified facts, timelines, attributed reputable media/official sources, and context.`;

    const allFailoverNotes: string[] = [];

    params.onProgress?.({
      stage: 'research',
      stepIndex: 1,
      percent: 20,
      label: requireTrustedVerification
        ? 'Step 1/5 · Verifying story from trusted news & official sources...'
        : 'Step 1/5 · Researching topic & live news...',
    });

    // Workflow Step 1: Real-Time Google Search Grounding (skips directly to standard briefing ONLY when trusted verification isn't required or a verified RSS feed is supplied)
    let step1: {
      result: { text: string; sources: GroundingSource[] };
      activeSlot: number;
      usedUserKey: boolean;
      keySourceLabel: string;
      activeKey: string;
      modelUsed: string;
      failoverNotes: string[];
    };

    const serverKeys = getConfiguredGeminiKeys();
    const initialQueue = buildOrderedCandidateQueue(serverKeys, userGeminiKey);
    const hasSearchReadyKey = initialQueue.some(
      (candidate) =>
        Date.now() >= (geminiState.searchGroundingCooldownByKey?.get(candidate.key) ?? 0)
    );
    const searchOnCooldown = initialQueue.length > 0 && !hasSearchReadyKey;

    if (searchOnCooldown) {
      if (requireTrustedVerification && !sourceContext) {
        throw new Error(
          'Live trusted-source web search is temporarily cooling down; skipped auto-publish to prevent unverified or fake content.'
        );
      }

      allFailoverNotes.push(
        sourceContext
          ? 'Step 1/2: Summarizing verified feed content while live web search cools down.'
          : 'Step 1/2: Using standard AI research briefing while live web search cools down.'
      );
      params.onProgress?.({
        stage: 'research',
        stepIndex: 1,
        percent: 28,
        label: sourceContext
          ? 'Step 1/5 · Synthesizing verified source feed...'
          : 'Step 1/5 · Running standard AI briefing...',
        detail: sourceContext
          ? 'Using verified RSS/article content.'
          : 'Using standard research briefing while web search cools down.',
      });
      step1 = await runPacedGeminiStep(
        'Step 1/2 (Standard Research Briefing)',
        async (ai, _slot, modelName) => {
          const res = await ai.models.generateContent({
            model: modelName,
            contents: researchPrompt,
            config: {
              systemInstruction: sourceContext
                ? 'You are a strict fact-checking editor. Summarize ONLY facts explicitly present in the provided source feed/article. Never invent external statistics, quotes, or claims.'
                : 'You are a knowledgeable editorial researcher. Write a well-structured, accurate, concrete briefing on the topic.',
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
      try {
        step1 = await runPacedGeminiStep(
          'Step 1/2 (News Research + Search Grounding)',
          async (ai, _slot, modelName) => {
            const res = await ai.models.generateContent({
              model: modelName,
              contents: researchPrompt,
              config: {
                systemInstruction: requireTrustedVerification
                  ? 'You are a senior fact-checking investigative journalist. Ground every claim strictly in reputable mainstream news agencies, official government/institutional websites (.gov/.edu/.org), or primary company announcements returned by Google Search. Reject blogs, forums, rumors, and satire.'
                  : 'You are an investigative news researcher. Ground your briefing in current, verifiable web search findings. Keep the briefing focused, accurate, and concise.',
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
            models: [...FALLBACK_GEMINI_MODELS],
            advanceCursorOnSuccess: false,
            skipCooldownOnFail: true,
            userGeminiKey,
          }
        );
      } catch (groundingErr) {
        const { failover, cooldownMs } = classifyKeyError(groundingErr);
        if (!failover) throw groundingErr;

        if (cooldownMs > 0) {
          const until = Date.now() + SEARCH_GROUNDING_COOLDOWN_MS;
          for (const candidate of initialQueue) {
            geminiState.searchGroundingCooldownByKey?.set(candidate.key, until);
          }
        }

        if (requireTrustedVerification && !sourceContext) {
          if (groundingErr instanceof GeminiStepError && groundingErr.userKeyError) {
            throw new Error(
              `${groundingErr.userKeyError} Trusted sources & fact-check mode requires live Google Search Grounding.`
            );
          }
          throw new Error(
            'Live trusted-source web verification is temporarily unavailable; skipped auto-publish to avoid unverified or fake content.'
          );
        }

        allFailoverNotes.push(
          sourceContext
            ? 'Step 1/2: Live web search is temporarily unavailable; grounding strictly on verified source feed.'
            : 'Step 1/2: Live web search is temporarily unavailable; continuing with standard AI research briefing.'
        );
        params.onProgress?.({
          stage: 'research',
          stepIndex: 1,
          percent: 28,
          label: sourceContext
            ? 'Step 1/5 · Grounding strictly on verified source feed...'
            : 'Step 1/5 · Running standard AI briefing...',
          detail: sourceContext
            ? 'Using provided source feed only.'
            : 'Switched to standard research briefing.',
        });
        await sleep(GEMINI_GLOBAL_GAP_MS);

        step1 = await runPacedGeminiStep(
          'Step 1/2 (Standard Research Briefing)',
          async (ai, _slot, modelName) => {
            const res = await ai.models.generateContent({
              model: modelName,
              contents: researchPrompt,
              config: {
                systemInstruction: sourceContext
                  ? 'You are a strict fact-checking editor. Summarize ONLY facts explicitly present in the provided source feed/article. Never invent external statistics, quotes, or claims.'
                  : 'You are a knowledgeable editorial researcher. Write a well-structured, accurate, concrete briefing on the topic.',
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

    allFailoverNotes.push(...step1.failoverNotes);
    const { text: researchText, sources: groundedSources } = step1.result;
    const rawCombinedSources: GroundingSource[] = [];
    const seenSourceUris = new Set<string>();
    for (const s of [...(sourceContext?.relatedSources ?? []), ...groundedSources]) {
      if (s?.uri && !seenSourceUris.has(s.uri)) {
        seenSourceUris.add(s.uri);
        rawCombinedSources.push(s);
      }
    }

    const sourceAudit = filterAndAssessSources(rawCombinedSources, {
      trustedOnly: requireTrustedVerification,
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
SCROLL-STOPPING HOOK & HEADLINE MANDATE (Critical for Audience Retention):
- Treat the headline and the very first 1-2 lines of every post like the opening 3 seconds of a viral hook video: immediately capture attention so readers cannot scroll past.
- Use high-impact, curiosity-driven, breaking-news, or striking-contrast framing rooted strictly in verified facts (e.g., surprising scale, urgent shift, unexpected consequence, or "what just changed and why it matters now").
- NEVER start any headline, article opening, or social post with dull, generic filler (avoid bland openings like "In recent news...", "Today we look at...", or flat encyclopedic summaries).
- Keep every hook 100% truthful to the verified research briefing — compelling and dramatic, never fabricated clickbait.`;

    const combinedPrompt = `Based strictly on the verified research briefing below, verify factual integrity and write BOTH the core SEO blog article/metadata AND tailored social media posts for every channel in one JSON payload.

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
3. chosenTopic: A crisp, punchy 5-12 word attention-grabbing headline summarizing the story.
4. seoTitle: Irresistible, scroll-stopping SEO headline (50-65 characters) with breaking-news urgency, clear stakes, or sharp curiosity hook.
5. seoSlug: URL-safe lowercase hyphenated slug.
6. metaDescription: Curiosity-sparking SEO meta description (135-158 characters) that makes readers want to click immediately.
7. bloggerArticleText: Detailed, well-structured, SEO-friendly long-form article (480-720 words) written in clean paragraphs with engaging, curiosity-driven section headings prefixed by "## ". The VERY FIRST paragraph must open with a magnetic 1-2 sentence hook (striking verified fact, urgent shift, or compelling tension) that locks the reader in before unpacking the full story. Do NOT include raw HTML tags.
8. bloggerTags: 4-6 concise topical tags without commas.
9. researchSummary: 2-3 sentence high-impact executive summary highlighting the biggest shift and why it matters right now.
10. imagePrompt: Detailed visual description (20-35 words) for an editorial cover image without overlaid text.
11. imageSearchQuery: 2-4 concise English photography keywords (no punctuation or quotes, e.g. "solar panel farm sunset") for finding a real copyright-free photo.
12. blueskyPost: Starts on line 1 with a short, punchy hook headline, followed by a sharp takeaway strictly <= 290 characters including 2 relevant hashtags.
13. facebookPost: Starts on line 1 with a bold, thumb-stopping hook headline, then a line break and a conversational, high-engagement Facebook Page post (110-200 words) with key insights and a discussion question.
14. instagramCaption: Starts on line 1 with an immediate scroll-stopping hook line, then a line break and engaging storytelling (85-160 words) with 5-8 relevant hashtags at the bottom.
15. xPost: Opens with a punchy breaking/hook headline strictly <= 270 characters with 1-2 hashtags.
16. xThread: Array of 3 connected thread posts, each strictly <= 270 characters, numbered 1/3, 2/3, 3/3 — tweet 1/3 MUST be a magnetic hook that compels readers to open the thread.
17. linkedinPost: Starts on line 1 with a bold, attention-grabbing industry hook headline, then a line break and thoughtful professional analysis (110-180 words) highlighting key takeaways.
18. threadsPost: Starts with an instant conversation-sparking hook line strictly <= 460 characters.
19. mastodonPost: Starts with a sharp, attention-grabbing headline/hook line strictly <= 460 characters with 2-3 relevant hashtags.
20. telegramPost: Formatted Telegram channel news broadcast starting with a bold breaking-style headline on line 1 + 2-3 concise takeaway lines + key context (250-700 characters).
21. socialTeaser: 1-2 high-retention hook sentences (110-180 characters) packed with curiosity and stakes to pull readers straight into the full blog article.`;

    const step2 = await runPacedGeminiStep(
      'Step 2/2 (Article, SEO & Social Pack)',
      async (ai, _slot, modelName) => {
        return ai.models.generateContent({
          model: modelName,
          contents: combinedPrompt,
          config: {
            systemInstruction:
              'You are a senior viral digital editor, fact-checker, SEO writer, and social media strategist. Every headline and opening line must immediately hook the audience like the first 3 seconds of an engaging video—vivid, urgent, and scroll-stopping—while remaining 100% grounded in verified facts. Follow character limits strictly, obey any custom user instructions for tone/language, never fabricate facts, and set factCheckPassed=false if claims are unverified or dubious.',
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
      customTopic ||
      draft.chosenTopic ||
      draft.seoTitle ||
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

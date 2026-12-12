import { GoogleGenAI, Type } from '@google/genai';
import type { GeneratedContentBundle, GroundingSource } from '../src/types.ts';
import { getEnv, getEnvEntries } from './env.ts';
import { findBestFreeImageForTopic } from './images.ts';
import type { ExtractedSourceContext } from './sourceFetch.ts';

const GEMINI_STEP_TIMEOUT_MS = 60_000;
const GEMINI_INTER_STEP_GAP_MS = 1_500;
const RATE_LIMIT_COOLDOWN_MS = 65_000;
const MODEL_RATE_LIMIT_COOLDOWN_MS = 5 * 60_000;
const SEARCH_GROUNDING_COOLDOWN_MS = 10 * 60_000;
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
    return `${keyLabel} quota is exhausted (HTTP 429). Please wait a moment, check your Google AI Studio billing/quota, or try another key.`;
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
            config: { maxOutputTokens: 4 },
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
    msg.includes('503') ||
    msg.includes('overloaded') ||
    msg.includes('timed out')
  ) {
    return { failover: true, cooldownMs: RATE_LIMIT_COOLDOWN_MS };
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
  userGeminiKey?: string | null
): GeminiKeyCandidate[] {
  const now = Date.now();
  const candidates: GeminiKeyCandidate[] = [];
  const trimmedUserKey = userGeminiKey?.trim() || '';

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

  // Keep healthy (non-cooled-down) keys first, preserving Personal Key -> Server Keys priority
  const ready = candidates.filter((item) => (geminiState.keyCooldownUntil.get(item.key) ?? 0) <= now);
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
  const ordered = buildOrderedCandidateQueue(serverKeys, options?.userGeminiKey);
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
  if (geminiState.lastCallFinishedAt > 0 && sinceGlobalLast < GEMINI_INTER_STEP_GAP_MS) {
    await sleep(GEMINI_INTER_STEP_GAP_MS - sinceGlobalLast);
  }

  const now = Date.now();
  const earliestCooldown = geminiState.keyCooldownUntil.get(ordered[0].key) ?? 0;
  if (earliestCooldown > now) {
    const waitMs = earliestCooldown - now;
    if (waitMs <= MAX_WAIT_ALL_COOLDOWN_MS) {
      await sleep(waitMs);
    }
  }

  // Try Personal Key across candidate models first before falling over to Server Keys
  const pairs: Array<{
    slot: number;
    isUserKey: boolean;
    label: string;
    key: string;
    modelName: string;
  }> = [];
  if (options?.userGeminiKey?.trim()) {
    for (const entry of ordered) {
      for (const modelName of candidateModels) {
        pairs.push({ ...entry, modelName });
      }
    }
  } else {
    for (const modelName of candidateModels) {
      for (const entry of ordered) {
        pairs.push({ ...entry, modelName });
      }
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
      if (!isUserKey && serverKeys.length > 1) {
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
            `${stepLabel}: Your Gemini API key hit a quota limit; switched to backup AI service.`
          );
        } else if (isUserKey) {
          failoverNotes.push(
            `${stepLabel}: Switched to a backup AI model due to rate limits.`
          );
        }
        await sleep(600);
        continue;
      }

      throw new Error(formatFriendlyGeminiError(err, slot, isUserKey, false));
    }
  }

  throw new Error(
    formatFriendlyGeminiError(lastError, lastCandidate.slot, lastCandidate.isUserKey, false)
  );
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

    const avoidPrompt =
      avoidList.length > 0
        ? `\nIMPORTANT: Do NOT repeat or cover these previously published topics:\n- ${avoidList.join('\n- ')}\nSelect a genuinely fresh, distinct breaking development.`
        : '';

    const instructionFocus = customInstruction
      ? `\nEditorial & Tone Directive from User:\n${customInstruction}`
      : '';

    const sourceBlock = sourceContext
      ? `\nPrimary Source ${sourceContext.feedType === 'rss' ? 'RSS/Atom Feed' : 'Web Article'} (${sourceContext.url}):\n${sourceContext.summary}\n\nBase the factual briefing primarily on this source material${customTopic ? ` with special focus on "${customTopic}"` : ''}.`
      : '';

    const researchPrompt = sourceContext
      ? `Synthesize a concise, accurate editorial briefing (250-400 words) from the provided ${sourceContext.feedType === 'rss' ? 'RSS feed stories' : 'source article'} within the "${niche}" category.${customTopic ? ` Focus Angle: "${customTopic}".` : ''}${avoidPrompt}${instructionFocus}${sourceBlock}\n\nState the exact headline/topic first, followed by verified facts, dates, key figures, and why it matters.`
      : customTopic
        ? `Research the latest real-time news, verified facts, key developments, dates, and public context about: "${customTopic}" within the "${niche}" category.${avoidPrompt}${instructionFocus}\n\nProvide a concise, well-organized factual briefing (250-400 words) with key statistics, attributed claims, and why this matters right now.`
        : `Discover the single most important, fresh breaking story or trending development happening right now in the "${niche}" niche.${avoidPrompt}${instructionFocus}\n\nFirst state the exact specific headline/topic you selected, then provide a concise factual briefing (250-400 words) with verified facts, timelines, key stakeholders, and context.`;

    const allFailoverNotes: string[] = [];

    params.onProgress?.({
      stage: 'research',
      stepIndex: 1,
      percent: 20,
      label: 'Step 1/5 · Researching topic & live news...',
    });

    // Workflow Step 1: Real-Time Google Search Grounding (skips directly to standard briefing if Search Grounding recently hit Free-Tier limits for the primary key)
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
    const primaryCandidateKey = initialQueue[0]?.key;
    const searchOnCooldown =
      Boolean(primaryCandidateKey) &&
      Date.now() < (geminiState.searchGroundingCooldownByKey?.get(primaryCandidateKey!) ?? 0);

    if (searchOnCooldown) {
      allFailoverNotes.push(
        'Step 1/2: Using standard AI research briefing while live web search cools down.'
      );
      params.onProgress?.({
        stage: 'research',
        stepIndex: 1,
        percent: 28,
        label: 'Step 1/5 · Running standard AI briefing...',
        detail: 'Using standard research briefing while web search cools down.',
      });
      step1 = await runPacedGeminiStep(
        'Step 1/2 (Standard Research Briefing)',
        async (ai, _slot, modelName) => {
          const res = await ai.models.generateContent({
            model: modelName,
            contents: researchPrompt,
            config: {
              systemInstruction:
                'You are a knowledgeable editorial researcher. Write a well-structured, accurate, concrete briefing on the topic.',
            },
          });
          const text = (res.text ?? '').trim();
          if (!text) {
            throw new Error('AI returned an empty research briefing.');
          }
          return { text, sources: [] };
        },
        { userGeminiKey }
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
                systemInstruction:
                  'You are an investigative news researcher. Ground your briefing in current, verifiable web search findings. Keep the briefing focused, accurate, and concise.',
                tools: [{ googleSearch: {} }],
              },
            });
            const text = (res.text ?? '').trim();
            if (!text) {
              throw new Error('AI Search Grounding returned an empty research briefing.');
            }
            return { text, sources: extractGroundingSources(res) };
          },
          { models: [PRIMARY_GEMINI_MODEL], skipCooldownOnFail: true, userGeminiKey }
        );
      } catch (groundingErr) {
        const { failover } = classifyKeyError(groundingErr);
        if (!failover) throw groundingErr;

        if (primaryCandidateKey) {
          geminiState.searchGroundingCooldownByKey?.set(
            primaryCandidateKey,
            Date.now() + SEARCH_GROUNDING_COOLDOWN_MS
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
        await sleep(600);

        step1 = await runPacedGeminiStep(
          'Step 1/2 (Standard Research Briefing)',
          async (ai, _slot, modelName) => {
            const res = await ai.models.generateContent({
              model: modelName,
              contents: researchPrompt,
              config: {
                systemInstruction:
                  'You are a knowledgeable editorial researcher. Write a well-structured, accurate, concrete briefing on the topic.',
              },
            });
            const text = (res.text ?? '').trim();
            if (!text) {
              throw new Error('Gemini returned an empty research briefing.');
            }
            return { text, sources: [] };
          },
          { userGeminiKey }
        );
      }
    }

    allFailoverNotes.push(...step1.failoverNotes);
    const { text: researchText, sources: groundedSources } = step1.result;
    const sources: GroundingSource[] = [];
    const seenSourceUris = new Set<string>();
    for (const s of [...(sourceContext?.relatedSources ?? []), ...groundedSources]) {
      if (s?.uri && !seenSourceUris.has(s.uri)) {
        seenSourceUris.add(s.uri);
        sources.push(s);
      }
    }

    // Workflow Step 2: Unified Long-Form Blog Article, SEO Metadata & Social Adaptations (1 API call saves Free-Tier quota & Worker subrequests)
    params.onProgress?.({
      stage: 'article',
      stepIndex: 2,
      percent: 52,
      label: 'Step 2/5 · Writing SEO article, metadata & social pack...',
    });

    const combinedPrompt = `Based strictly on the verified research briefing below, write BOTH the core SEO blog article/metadata AND tailored social media posts for every channel in one JSON payload.

Niche: ${niche}
Requested Topic: ${customTopic || 'Trending story discovered in briefing'}
${customInstruction ? `\nCustom User AI Instructions (Follow carefully for tone, language, style, or CTA):\n${customInstruction}\n` : ''}
Research Briefing:
${researchText}

Output requirements:
1. chosenTopic: A crisp 5-12 word topic headline summarizing the story.
2. seoTitle: Compelling SEO blog title (50-65 characters).
3. seoSlug: URL-safe lowercase hyphenated slug.
4. metaDescription: SEO meta description (135-158 characters).
5. bloggerArticleText: Detailed, well-structured, SEO-friendly long-form article (480-720 words) written in clean paragraphs with clear section headings prefixed by "## ". Do NOT include raw HTML tags.
6. bloggerTags: 4-6 concise topical tags without commas.
7. researchSummary: 2-3 sentence executive summary of what changed and why it matters.
8. imagePrompt: Detailed visual description (20-35 words) for an editorial cover image without overlaid text.
9. imageSearchQuery: 2-4 concise English photography keywords (no punctuation or quotes, e.g. "solar panel farm sunset") for finding a real copyright-free photo.
10. blueskyPost: Engaging post strictly <= 290 characters including 2 relevant hashtags.
11. facebookPost: Conversational, high-engagement Facebook Page post (110-200 words) with a clear takeaway and discussion question.
12. instagramCaption: Engaging visual-storytelling Instagram caption (85-160 words) with a strong hook and 5-8 relevant hashtags at the bottom.
13. xPost: Punchy single X (Twitter) post strictly <= 270 characters with 1-2 hashtags.
14. xThread: Array of 3 connected thread posts, each strictly <= 270 characters, numbered 1/3, 2/3, 3/3.
15. linkedinPost: Thoughtful professional LinkedIn post (110-180 words) highlighting key industry takeaways.
16. threadsPost: Conversational Meta Threads update strictly <= 460 characters.
17. mastodonPost: Engaging Mastodon status update strictly <= 460 characters with 2-3 relevant hashtags.
18. telegramPost: Formatted Telegram channel news broadcast (headline + 2-3 concise takeaway lines + key context, 250-700 characters).
19. socialTeaser: 1-2 engaging sentences (110-180 characters) highlighting the main hook to drive clicks to the full blog article.`;

    const step2 = await runPacedGeminiStep(
      'Step 2/2 (Article, SEO & Social Pack)',
      async (ai, _slot, modelName) => {
        return ai.models.generateContent({
          model: modelName,
          contents: combinedPrompt,
          config: {
            systemInstruction:
              'You are a senior digital editor, SEO writer, and social media strategist. Follow character limits strictly, obey any custom user instructions for tone/language, and stay faithful to the research briefing.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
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
      { preferredModel: step1.modelUsed, userGeminiKey }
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

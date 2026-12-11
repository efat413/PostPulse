import { GoogleGenAI, Type } from '@google/genai';
import type { GeneratedContentBundle, GroundingSource } from '../src/types.ts';
import { getEnv, getEnvEntries } from './env.ts';
import { findBestFreeImageForTopic } from './images.ts';

const GEMINI_STEP_TIMEOUT_MS = 60_000;
const GEMINI_INTER_STEP_GAP_MS = 1_500;
const RATE_LIMIT_COOLDOWN_MS = 65_000;
const AUTH_ERROR_COOLDOWN_MS = 5 * 60_000;
const MAX_WAIT_ALL_COOLDOWN_MS = 12_000;

interface GeminiSchedulerState {
  workflowTail: Promise<void>;
  pendingWorkflowCount: number;
  lastCallFinishedAt: number;
  lastCallPerKeyAt: Map<string, number>;
  keyCooldownUntil: Map<string, number>;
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

function formatFriendlyGeminiError(err: unknown, slot: number): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return `Gemini API key slot #${slot} quota exhausted (HTTP 429 RESOURCE_EXHAUSTED). If you created a new key in the same Google Cloud project, all keys in that project share the same quota—create the key in a separate project or enable billing.`;
  }
  return raw;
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
  const checkedAt = new Date().toISOString();

  const results: Array<{
    slot: number;
    ok: boolean;
    latencyMs: number;
    message: string;
    checkedAt: string;
  }> = [];

  for (let idx = 0; idx < keys.length; idx += 1) {
    const key = keys[idx];
    const slot = idx + 1;
    const startedAt = Date.now();
    try {
      const ai = createGeminiClient(key);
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

      geminiState.keyCooldownUntil.delete(key);
      results.push({
        slot,
        ok: true,
        latencyMs: Math.max(1, Date.now() - startedAt),
        message: `Ping OK — Gemini API key slot #${slot} generation verified (${activeModel}).`,
        checkedAt,
      });
    } catch (err) {
      results.push({
        slot,
        ok: false,
        latencyMs: Math.max(1, Date.now() - startedAt),
        message: formatFriendlyGeminiError(err, slot),
        checkedAt,
      });
    }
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

function buildOrderedSlotQueue(keys: string[]): Array<{ slot: number; key: string }> {
  const now = Date.now();
  const count = keys.length;
  const start = geminiState.nextSlotCursor % count;
  const rotated = Array.from({ length: count }, (_, offset) => {
    const idx = (start + offset) % count;
    return { slot: idx + 1, key: keys[idx] };
  });

  // Put healthy (non-cooled-down) keys first, keeping round-robin order among them
  const ready = rotated.filter((item) => (geminiState.keyCooldownUntil.get(item.key) ?? 0) <= now);
  const cooling = rotated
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
  options?: { models?: readonly string[]; skipCooldownOnFail?: boolean }
): Promise<{ result: T; activeSlot: number; modelUsed: string; failoverNotes: string[] }> {
  const keys = getConfiguredGeminiKeys();
  if (keys.length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets.'
    );
  }

  const candidateModels =
    options?.models && options.models.length > 0 ? options.models : FALLBACK_GEMINI_MODELS;

  // Enforce global inter-step breathing room so requests never burst into Gemini
  const sinceGlobalLast = Date.now() - geminiState.lastCallFinishedAt;
  if (geminiState.lastCallFinishedAt > 0 && sinceGlobalLast < GEMINI_INTER_STEP_GAP_MS) {
    await sleep(GEMINI_INTER_STEP_GAP_MS - sinceGlobalLast);
  }

  const ordered = buildOrderedSlotQueue(keys);
  const now = Date.now();
  const earliestCooldown = geminiState.keyCooldownUntil.get(ordered[0].key) ?? 0;
  if (earliestCooldown > now) {
    const waitMs = earliestCooldown - now;
    if (waitMs <= MAX_WAIT_ALL_COOLDOWN_MS) {
      await sleep(waitMs);
    }
  }

  const failoverNotes: string[] = [];
  let lastError: unknown = null;
  let lastSlotUsed = ordered[0].slot;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx += 1) {
    const modelName = candidateModels[mIdx];

    for (let i = 0; i < ordered.length; i += 1) {
      const { slot, key } = ordered[i];
      lastSlotUsed = slot;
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
        if (keys.length > 1) {
          geminiState.nextSlotCursor = slot % keys.length;
        }
        return { result, activeSlot: slot, modelUsed: modelName, failoverNotes };
      } catch (err) {
        lastError = err;
        const finishedAt = Date.now();
        geminiState.lastCallFinishedAt = finishedAt;
        geminiState.lastCallPerKeyAt.set(key, finishedAt);

        const errMsg = err instanceof Error ? err.message : String(err);
        const { failover, cooldownMs } = classifyKeyError(err);

        if (cooldownMs > 0 && !options?.skipCooldownOnFail) {
          geminiState.keyCooldownUntil.set(key, finishedAt + cooldownMs);
        }

        const hasMoreKeys = i < ordered.length - 1;
        const hasMoreModels = mIdx < candidateModels.length - 1;

        if (failover && hasMoreKeys) {
          const nextSlot = ordered[i + 1].slot;
          failoverNotes.push(
            `${stepLabel}: Gemini API slot #${slot} (${modelName}) hit quota/error (${errMsg.slice(0, 100)}); switching to slot #${nextSlot}.`
          );
          await sleep(800);
          continue;
        }

        if (failover && hasMoreModels) {
          failoverNotes.push(
            `${stepLabel}: ${modelName} hit quota limit; falling back to ${candidateModels[mIdx + 1]}.`
          );
          await sleep(800);
          break;
        }

        throw new Error(formatFriendlyGeminiError(err, slot));
      }
    }
  }

  throw new Error(formatFriendlyGeminiError(lastError, lastSlotUsed));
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
  failoverNotes: string[];
}

interface ArticleSeoDraft {
  chosenTopic: string;
  seoTitle: string;
  seoSlug: string;
  metaDescription: string;
  bloggerArticleText: string;
  bloggerTags: string[];
  researchSummary: string;
  imagePrompt: string;
  imageSearchQuery: string;
}

interface SocialPackDraft {
  blueskyPost: string;
  facebookPost: string;
  instagramCaption: string;
  xPost: string;
  xThread: string[];
  linkedinPost: string;
  threadsPost: string;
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

    const avoidPrompt =
      avoidList.length > 0
        ? `\nIMPORTANT: Do NOT repeat or cover these previously published topics:\n- ${avoidList.join('\n- ')}\nSelect a genuinely fresh, distinct breaking development.`
        : '';

    const instructionFocus = customInstruction
      ? `\nEditorial & Tone Directive from User:\n${customInstruction}`
      : '';

    const researchPrompt = customTopic
      ? `Research the latest real-time news, verified facts, key developments, dates, and public context about: "${customTopic}" within the "${niche}" category.${avoidPrompt}${instructionFocus}\n\nProvide a concise, well-organized factual briefing (250-400 words) with key statistics, attributed claims, and why this matters right now.`
      : `Discover the single most important, fresh breaking story or trending development happening right now in the "${niche}" niche.${avoidPrompt}${instructionFocus}\n\nFirst state the exact specific headline/topic you selected, then provide a concise factual briefing (250-400 words) with verified facts, timelines, key stakeholders, and context.`;

    const allFailoverNotes: string[] = [];

    params.onProgress?.({
      stage: 'research',
      stepIndex: 1,
      percent: 20,
      label: 'Step 1/5 · Researching topic & live news...',
    });

    // Workflow Step 1: Real-Time Google Search Grounding (auto-falls back without search tool on Free Tier if blocked)
    let step1: {
      result: { text: string; sources: GroundingSource[] };
      activeSlot: number;
      modelUsed: string;
      failoverNotes: string[];
    };

    try {
      step1 = await runPacedGeminiStep(
        'Step 1/3 (News Research + Search Grounding)',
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
            throw new Error('Gemini Search Grounding returned an empty research briefing.');
          }
          return { text, sources: extractGroundingSources(res) };
        },
        { models: [PRIMARY_GEMINI_MODEL], skipCooldownOnFail: true }
      );
    } catch (groundingErr) {
      const { failover } = classifyKeyError(groundingErr);
      if (!failover) throw groundingErr;

      allFailoverNotes.push(
        'Step 1/3: Google Search Grounding is restricted or out of free-tier quota on this API key; continuing with standard AI briefing without live web search.'
      );
      params.onProgress?.({
        stage: 'research',
        stepIndex: 1,
        percent: 28,
        label: 'Step 1/5 · Running standard AI briefing...',
        detail: 'Google Search Grounding rate-limited; using Free-Tier standard briefing.',
      });
      await sleep(900);

      step1 = await runPacedGeminiStep(
        'Step 1/3 (Standard Research Briefing)',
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
        }
      );
    }

    allFailoverNotes.push(...step1.failoverNotes);
    const { text: researchText, sources } = step1.result;

    // Workflow Step 2: Core Long-Form Blog Article, SEO Metadata & Image Keywords
    params.onProgress?.({
      stage: 'article',
      stepIndex: 2,
      percent: 45,
      label: 'Step 2/5 · Writing SEO article & metadata...',
    });

    const articlePrompt = `Based strictly on the verified live research briefing below, write the core SEO blog article and metadata.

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
9. imageSearchQuery: 2-4 concise English photography keywords (no punctuation or quotes, e.g. "solar panel farm sunset") for finding a real copyright-free photo.`;

    const step2 = await runPacedGeminiStep('Step 2/3 (Article & SEO)', async (ai, _slot, modelName) => {
      return ai.models.generateContent({
        model: modelName,
        contents: articlePrompt,
        config: {
          systemInstruction:
            'You are a senior digital editor and SEO writer. Follow character limits strictly, obey any custom user instructions for tone/language, and stay faithful to the research briefing.',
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
            ],
          },
        },
      });
    });

    allFailoverNotes.push(...step2.failoverNotes);

    const rawArticleJson = cleanJsonResponseText(step2.result.text);
    if (!rawArticleJson) {
      throw new Error('Gemini returned an empty article & SEO payload.');
    }
    let articleDraft: ArticleSeoDraft;
    try {
      articleDraft = JSON.parse(rawArticleJson) as ArticleSeoDraft;
    } catch {
      throw new Error('Gemini returned malformed JSON during article synthesis. Please try again.');
    }

    const chosenTopic = (
      customTopic ||
      articleDraft.chosenTopic ||
      articleDraft.seoTitle ||
      niche
    ).slice(0, 140);

    // Workflow Step 3: Lightweight Social Media Adaptations (builds cleanly from Step 2 summary)
    params.onProgress?.({
      stage: 'social',
      stepIndex: 3,
      percent: 68,
      label: 'Step 3/5 · Preparing social channel posts...',
      topic: chosenTopic,
    });

    const socialPrompt = `Convert the finalized article summary below into tailored social media posts for each platform.

Topic: ${chosenTopic}
Niche: ${niche}
SEO Title: ${articleDraft.seoTitle || chosenTopic}
Executive Summary: ${articleDraft.researchSummary || researchText.slice(0, 600)}
${customInstruction ? `\nCustom User AI Instructions (Follow carefully for tone, language, style, or CTA):\n${customInstruction}\n` : ''}

Output requirements:
1. blueskyPost: Engaging post strictly <= 290 characters including 2 relevant hashtags.
2. facebookPost: Conversational, high-engagement Facebook Page post (110-200 words) with a clear takeaway and discussion question.
3. instagramCaption: Engaging visual-storytelling Instagram caption (85-160 words) with a strong hook and 5-8 relevant hashtags at the bottom.
4. xPost: Punchy single X (Twitter) post strictly <= 270 characters with 1-2 hashtags.
5. xThread: Array of 3 connected thread posts, each strictly <= 270 characters, numbered 1/3, 2/3, 3/3.
6. linkedinPost: Thoughtful professional LinkedIn post (110-180 words) highlighting key industry takeaways.
7. threadsPost: Conversational Meta Threads update strictly <= 460 characters.
8. socialTeaser: 1-2 engaging sentences (110-180 characters) highlighting the main hook to drive clicks to the full blog article.`;

    const step3 = await runPacedGeminiStep('Step 3/3 (Social Pack)', async (ai, _slot, modelName) => {
      return ai.models.generateContent({
        model: modelName,
        contents: socialPrompt,
        config: {
          systemInstruction:
            'You are a social media strategist. Follow every platform character limit strictly and match any custom user language or tone directive.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              blueskyPost: { type: Type.STRING },
              facebookPost: { type: Type.STRING },
              instagramCaption: { type: Type.STRING },
              xPost: { type: Type.STRING },
              xThread: { type: Type.ARRAY, items: { type: Type.STRING } },
              linkedinPost: { type: Type.STRING },
              threadsPost: { type: Type.STRING },
              socialTeaser: { type: Type.STRING },
            },
            required: [
              'blueskyPost',
              'facebookPost',
              'instagramCaption',
              'xPost',
              'xThread',
              'linkedinPost',
              'threadsPost',
              'socialTeaser',
            ],
          },
        },
      });
    });

    allFailoverNotes.push(...step3.failoverNotes);

    const rawSocialJson = cleanJsonResponseText(step3.result.text);
    if (!rawSocialJson) {
      throw new Error('Gemini returned an empty social adaptations payload.');
    }
    let socialDraft: SocialPackDraft;
    try {
      socialDraft = JSON.parse(rawSocialJson) as SocialPackDraft;
    } catch {
      throw new Error('Gemini returned malformed JSON during social synthesis. Please try again.');
    }

    // Workflow Step 4: Non-Gemini Free Stock Photo Lookup
    const cleanSearchQuery = (articleDraft.imageSearchQuery || chosenTopic).trim().slice(0, 100);

    let resolvedImageUrl = params.imageUrl?.trim() || undefined;
    let imageSource: string | undefined;
    let imageLicense: string | undefined;
    let imageAttribution: string | undefined;

    if (!resolvedImageUrl && params.autoAttachFreeImage !== false) {
      params.onProgress?.({
        stage: 'image',
        stepIndex: 4,
        percent: 80,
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
      keySlotUsed: step3.activeSlot,
      failoverNotes: allFailoverNotes,
      content: {
        seoTitle: (articleDraft.seoTitle || chosenTopic).slice(0, 140),
        seoSlug: (articleDraft.seoSlug || 'trending-update')
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 90),
        metaDescription: (articleDraft.metaDescription || '').slice(0, 200),
        bloggerArticleText: articleDraft.bloggerArticleText || researchText,
        bloggerTags: Array.isArray(articleDraft.bloggerTags)
          ? articleDraft.bloggerTags.slice(0, 8)
          : [niche],
        blueskyPost: (socialDraft.blueskyPost || chosenTopic).slice(0, 300),
        facebookPost: socialDraft.facebookPost || chosenTopic,
        instagramCaption: (
          socialDraft.instagramCaption ||
          socialDraft.facebookPost ||
          chosenTopic
        ).slice(0, 2200),
        xPost: (socialDraft.xPost || chosenTopic).slice(0, 280),
        xThread: Array.isArray(socialDraft.xThread)
          ? socialDraft.xThread.slice(0, 5).map((t) => String(t).slice(0, 280))
          : [],
        linkedinPost: (socialDraft.linkedinPost || socialDraft.facebookPost || chosenTopic).slice(
          0,
          3000
        ),
        threadsPost: (socialDraft.threadsPost || socialDraft.blueskyPost || chosenTopic).slice(
          0,
          500
        ),
        socialTeaser: (
          socialDraft.socialTeaser ||
          articleDraft.researchSummary ||
          chosenTopic
        ).slice(0, 320),
        researchSummary: articleDraft.researchSummary || '',
        imagePrompt: (
          articleDraft.imagePrompt || `Editorial photograph illustrating ${chosenTopic}`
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

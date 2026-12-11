import { GoogleGenAI, Type } from '@google/genai';
import type { GeneratedContentBundle, GroundingSource } from '../src/types.ts';
import { getEnv, getEnvEntries } from './env.ts';
import { findBestFreeImageForTopic } from './images.ts';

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

  return Promise.all(
    keys.map(async (key, idx) => {
      const slot = idx + 1;
      const startedAt = Date.now();
      try {
        const ai = createGeminiClient(key);
        const pager = await Promise.race([
          ai.models.list({ config: { pageSize: 1 } }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Gemini API ping timed out after 12s.')), 12000)
          ),
        ]);
        const firstModel = pager.page?.[0]?.name || 'gemini';
        return {
          slot,
          ok: true,
          latencyMs: Math.max(1, Date.now() - startedAt),
          message: `Ping OK — Gemini API key slot #${slot} responded (${firstModel}).`,
          checkedAt,
        };
      } catch (err) {
        return {
          slot,
          ok: false,
          latencyMs: Math.max(1, Date.now() - startedAt),
          message: err instanceof Error ? err.message : `Gemini API key slot #${slot} failed.`,
          checkedAt,
        };
      }
    })
  );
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

function shouldFailoverError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('403') ||
    msg.includes('permission_denied') ||
    msg.includes('401') ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('503')
  );
}

async function runWithKeyFailover<T>(
  task: (ai: GoogleGenAI, slotIndex: number) => Promise<T>
): Promise<{ result: T; activeSlot: number; failoverNotes: string[] }> {
  const keys = getConfiguredGeminiKeys();
  if (keys.length === 0) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets.'
    );
  }

  const failoverNotes: string[] = [];
  let lastError: unknown = null;

  for (let i = 0; i < keys.length; i += 1) {
    const slotNumber = i + 1;
    const ai = createGeminiClient(keys[i]);
    try {
      const result = await task(ai, slotNumber);
      return { result, activeSlot: slotNumber, failoverNotes };
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (shouldFailoverError(err) && i < keys.length - 1) {
        failoverNotes.push(
          `Gemini API slot #${slotNumber} failed (${errMsg.slice(0, 120)}); failing over to slot #${slotNumber + 1}.`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('All configured Gemini API keys failed.');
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

export interface ResearchAndGenerateResult {
  chosenTopic: string;
  sources: GroundingSource[];
  content: GeneratedContentBundle;
  keySlotUsed: number;
  failoverNotes: string[];
}

export async function researchAndGenerateBundle(params: {
  niche: string;
  topic?: string;
  customInstruction?: string;
  imageUrl?: string;
  autoAttachFreeImage?: boolean;
  avoidTopics?: string[];
}): Promise<ResearchAndGenerateResult> {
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
    ? `Research the latest real-time news, verified facts, key developments, dates, and public context about: "${customTopic}" within the "${niche}" category.${avoidPrompt}${instructionFocus}\n\nProvide a comprehensive factual briefing with key statistics, quotes/claims attributed to sources, and why this matters right now.`
    : `Discover the single most important, fresh breaking story or trending development happening right now in the "${niche}" niche.${avoidPrompt}${instructionFocus}\n\nFirst state the exact specific headline/topic you selected, then provide a comprehensive factual briefing with verified facts, timelines, key stakeholders, and context.`;

  const allFailoverNotes: string[] = [];

  // Stage 1: Real-Time Google Search Grounding (with automatic multi-key failover)
  const stage1 = await runWithKeyFailover(async (ai) => {
    const res = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: researchPrompt,
      config: {
        systemInstruction:
          'You are an investigative news researcher. Always ground your briefing in current, verifiable web search findings. Be accurate, concrete, and concise.',
        tools: [{ googleSearch: {} }],
      },
    });
    const text = (res.text ?? '').trim();
    if (!text) {
      throw new Error('Gemini Search Grounding returned an empty research briefing.');
    }
    return { text, sources: extractGroundingSources(res) };
  });

  allFailoverNotes.push(...stage1.failoverNotes);
  const { text: researchText, sources } = stage1.result;

  // Stage 2: Structured Multi-Platform Content Synthesis
  const synthesisPrompt = `Based strictly on the verified live research briefing below, create a complete multi-platform publishing package.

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
5. bloggerArticleText: Detailed, well-structured, SEO-friendly long-form article (500-750 words) written in clean paragraphs with clear section headings prefixed by "## ". Do NOT include raw HTML tags.
6. bloggerTags: 4-6 concise topical tags.
7. blueskyPost: Engaging post strictly <= 290 characters including 2 relevant hashtags.
8. facebookPost: Conversational, high-engagement Facebook Page post (120-220 words) with a clear takeaway and discussion question.
9. instagramCaption: Engaging visual-storytelling Instagram caption (90-170 words) with a strong hook and 5-8 relevant hashtags at the bottom.
10. xPost: Punchy single X (Twitter) post strictly <= 270 characters with 1-2 hashtags.
11. xThread: Array of 3 connected thread posts, each strictly <= 270 characters, numbered 1/3, 2/3, 3/3.
12. linkedinPost: Thoughtful professional LinkedIn post (120-200 words) highlighting key industry takeaways.
13. threadsPost: Conversational Meta Threads update strictly <= 460 characters.
14. socialTeaser: 1-2 engaging sentences (110-180 characters) highlighting the main news hook so readers want to click through to read the full blog article (match the custom instruction language if provided).
15. researchSummary: 2-3 sentence executive summary of what changed and why it matters.
16. imagePrompt: Detailed visual description (20-40 words) for an editorial cover image matching this story subject, style, composition, and lighting without overlaid text.
17. imageSearchQuery: 2-4 concise English photography keywords (no punctuation or quotes, e.g. "solar panel farm sunset" or "electric vehicle charging") for finding a real copyright-free photo matching this topic.`;

  const stage2 = await runWithKeyFailover(async (ai) => {
    return ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: synthesisPrompt,
      config: {
        systemInstruction:
          'You are a senior digital editor and social media strategist. Follow character limits strictly, obey any custom user instructions for tone/language, and preserve factual accuracy from the research briefing.',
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
            blueskyPost: { type: Type.STRING },
            facebookPost: { type: Type.STRING },
            instagramCaption: { type: Type.STRING },
            xPost: { type: Type.STRING },
            xThread: { type: Type.ARRAY, items: { type: Type.STRING } },
            linkedinPost: { type: Type.STRING },
            threadsPost: { type: Type.STRING },
            socialTeaser: { type: Type.STRING },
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
            'blueskyPost',
            'facebookPost',
            'instagramCaption',
            'xPost',
            'xThread',
            'linkedinPost',
            'threadsPost',
            'socialTeaser',
            'researchSummary',
            'imagePrompt',
            'imageSearchQuery',
          ],
        },
      },
    });
  });

  allFailoverNotes.push(...stage2.failoverNotes);

  const rawJson = (stage2.result.text ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!rawJson) {
    throw new Error('Gemini returned an empty synthesis payload.');
  }
  let parsed: GeneratedContentBundle & { chosenTopic?: string };
  try {
    parsed = JSON.parse(rawJson) as GeneratedContentBundle & { chosenTopic?: string };
  } catch {
    throw new Error('Gemini returned malformed JSON during content synthesis. Please try again.');
  }

  const chosenTopic = (customTopic || parsed.chosenTopic || parsed.seoTitle || niche).slice(0, 140);
  const cleanSearchQuery = (parsed.imageSearchQuery || chosenTopic).trim().slice(0, 100);

  let resolvedImageUrl = params.imageUrl?.trim() || undefined;
  let imageSource: string | undefined;
  let imageLicense: string | undefined;
  let imageAttribution: string | undefined;

  if (!resolvedImageUrl && params.autoAttachFreeImage !== false) {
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
  }

  return {
    chosenTopic,
    sources,
    keySlotUsed: stage2.activeSlot,
    failoverNotes: allFailoverNotes,
    content: {
      seoTitle: (parsed.seoTitle || chosenTopic).slice(0, 140),
      seoSlug: (parsed.seoSlug || 'trending-update')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 90),
      metaDescription: (parsed.metaDescription || '').slice(0, 200),
      bloggerArticleText: parsed.bloggerArticleText || researchText,
      bloggerTags: Array.isArray(parsed.bloggerTags) ? parsed.bloggerTags.slice(0, 8) : [niche],
      blueskyPost: (parsed.blueskyPost || chosenTopic).slice(0, 300),
      facebookPost: parsed.facebookPost || chosenTopic,
      instagramCaption: (parsed.instagramCaption || parsed.facebookPost || chosenTopic).slice(0, 2200),
      xPost: (parsed.xPost || chosenTopic).slice(0, 280),
      xThread: Array.isArray(parsed.xThread)
        ? parsed.xThread.slice(0, 5).map((t) => String(t).slice(0, 280))
        : [],
      linkedinPost: (parsed.linkedinPost || parsed.facebookPost || chosenTopic).slice(0, 3000),
      threadsPost: (parsed.threadsPost || parsed.blueskyPost || chosenTopic).slice(0, 500),
      socialTeaser: (parsed.socialTeaser || parsed.researchSummary || chosenTopic).slice(0, 320),
      researchSummary: parsed.researchSummary || '',
      imagePrompt: (parsed.imagePrompt || `Editorial photograph illustrating ${chosenTopic}`).slice(0, 500),
      imageSearchQuery: cleanSearchQuery,
      imageUrl: resolvedImageUrl,
      imageSource,
      imageLicense,
      imageAttribution,
    },
  };
}

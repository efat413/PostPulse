import { GoogleGenAI } from '@google/genai';
import type {
  SeoCaptionMode,
  SeoCaptionResponse,
  SeoCaptionSource,
  SmmAiResponse,
  SmmAiTaskType,
} from '../src/types.ts';
import { decryptCredentials } from './crypto.ts';
import { getConfiguredGeminiKeys } from './gemini.ts';
import type { DatabaseSchema } from './store.ts';

export const SMM_AI_TASKS: SmmAiTaskType[] = [
  'caption',
  'hashtags',
  'post_ideas',
  'reply_suggestions',
  'comment_analysis',
  'sentiment',
  'translate',
  'intent',
  'calendar_suggestions',
  'product_info',
  'spam_detection',
  'performance_insights',
];

const TASK_INSTRUCTIONS: Record<SmmAiTaskType, string> = {
  caption:
    'Generate 3 engaging, platform-appropriate social media caption drafts. Do not invent prices, discounts, stock numbers, or delivery promises unless provided in the input.',
  hashtags:
    'Generate 12 to 20 relevant, policy-safe hashtags grouped cleanly without spammy repetition.',
  post_ideas:
    'Generate 5 practical social media post ideas tailored to the brand, audience, and platform described.',
  reply_suggestions:
    'Generate 3 polite, concise draft replies for a human agent to review before sending. Never promise refunds, prices, delivery charges, or order confirmation unless explicitly stated in the context.',
  comment_analysis:
    'Analyze the provided customer comment(s): summarize main concerns, buying signals, urgency, and suggested next human action.',
  sentiment:
    'Classify the sentiment (positive, neutral, negative, or mixed) with a concise explanation and urgency level in metadata.',
  translate:
    'Translate the provided text accurately into the requested target language while keeping tone natural and preserving placeholders like {{customer_name}} or {{order_id}}.',
  intent:
    'Detect the customer intent (e.g., price_inquiry, order_intent, delivery_question, complaint, return_request, product_question, spam, general) and explain what the human team should verify.',
  calendar_suggestions:
    'Suggest a balanced 7-day social content calendar outline (one item per day) with topic, format, and goal. Draft suggestions only.',
  product_info:
    'Structure the provided product details into clean, draft-only customer-facing copy bullets. Never invent missing specifications, prices, warranty, or stock quantities — clearly mark missing details as "[verify]".',
  spam_detection:
    'Evaluate whether the text looks like spam, scam, abusive content, or genuine customer engagement. Set metadata.isSpam (boolean) and metadata.riskLevel (low/medium/high) with concise reasons.',
  performance_insights:
    'Provide factual, concise performance insights strictly from the real metrics JSON provided. Do NOT fabricate numbers, do NOT extrapolate unavailable API metrics, and highlight actionable observations grounded in the provided data.',
};

export interface SmmAiRequestInput {
  task: SmmAiTaskType;
  prompt: string;
  platform?: string;
  tone?: string;
  targetLanguage?: string;
  context?: string;
  realMetricsJson?: string;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    items: {
      type: 'array',
      items: { type: 'string' },
    },
    sentiment: { type: 'string' },
    intent: { type: 'string' },
    urgency: { type: 'string' },
    isSpam: { type: 'boolean' },
    riskLevel: { type: 'string' },
    targetLanguage: { type: 'string' },
  },
  required: ['summary', 'items'],
} as const;

export function resolveAiKeysForUser(db: DatabaseSchema, userId: string): string[] {
  const keys: string[] = [];
  const userKeyRow = (db.userGeminiKeys ?? []).find((k) => k.userId === userId);
  if (userKeyRow) {
    try {
      const decrypted = decryptCredentials(userKeyRow.encryptedKey);
      if (typeof decrypted?.apiKey === 'string' && decrypted.apiKey.trim()) {
        keys.push(decrypted.apiKey.trim());
      }
    } catch {
      // Ignore unreadable user key and fall back to server pool
    }
  }
  for (const serverKey of getConfiguredGeminiKeys()) {
    if (serverKey && !keys.includes(serverKey)) {
      keys.push(serverKey);
    }
  }
  return keys;
}

export async function runSmmAiAssist(
  db: DatabaseSchema,
  userId: string,
  input: SmmAiRequestInput
): Promise<SmmAiResponse> {
  if (!SMM_AI_TASKS.includes(input.task)) {
    throw new Error(`Unsupported AI assistant task: ${input.task}`);
  }

  const keys = resolveAiKeysForUser(db, userId);
  if (keys.length === 0) {
    const err = new Error(
      'AI Assistant requires a configured GEMINI_API_KEY on the server or a personal Gemini key saved in your account settings.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const systemInstruction = [
    'You are a careful social media operations assistant inside a business workspace.',
    'Strict safety rules:',
    '1. All outputs are DRAFTS ONLY for human review. Never imply automatic publishing, automatic replies, or bulk messaging.',
    '2. NEVER invent product prices, delivery charges, order IDs, tracking numbers, stock availability, or customer details.',
    '3. If required information is missing from the prompt/context, write "[verify]" instead of guessing.',
    '4. For analytics insights, rely strictly on the real metrics JSON provided and state when API metrics are unavailable.',
    `Task instruction: ${TASK_INSTRUCTIONS[input.task]}`,
  ].join('\n');

  const userParts = [
    `Task: ${input.task}`,
    input.platform ? `Platform: ${input.platform}` : null,
    input.tone ? `Tone: ${input.tone}` : null,
    input.targetLanguage ? `Target Language: ${input.targetLanguage}` : null,
    input.context ? `Context:\n${input.context.slice(0, 3000)}` : null,
    input.realMetricsJson ? `Real Workspace Metrics JSON:\n${input.realMetricsJson.slice(0, 4000)}` : null,
    `User Request:\n${input.prompt.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  let lastError: unknown = null;
  for (const apiKey of keys) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: userParts,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      });

      const rawText = (interaction as { output_text?: string }).output_text?.trim() ?? '';
      if (!rawText) {
        throw new Error('Empty response returned from Gemini.');
      }

      const parsed = JSON.parse(rawText) as {
        summary?: string;
        items?: string[];
        sentiment?: string;
        intent?: string;
        urgency?: string;
        isSpam?: boolean;
        riskLevel?: string;
        targetLanguage?: string;
      };

      const metadata: Record<string, string | number | boolean | null> = {
        platform: input.platform || null,
        sentiment: parsed.sentiment ?? null,
        intent: parsed.intent ?? null,
        urgency: parsed.urgency ?? null,
        isSpam: typeof parsed.isSpam === 'boolean' ? parsed.isSpam : null,
        riskLevel: parsed.riskLevel ?? null,
        targetLanguage: parsed.targetLanguage ?? (input.targetLanguage || null),
      };

      return {
        task: input.task,
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : 'Draft generated.',
        items: Array.isArray(parsed.items)
          ? parsed.items.map((item) => String(item ?? '').trim()).filter(Boolean)
          : [],
        metadata,
        disclaimer:
          'Draft only — verify facts, prices, and delivery terms before human-approved sending or publishing.',
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      lastError = err;
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : 'Failed to generate AI draft.';
  const outErr = new Error(`AI Assistant request failed: ${message}`) as Error & {
    statusCode?: number;
  };
  outErr.statusCode = 502;
  throw outErr;
}

export interface SeoCaptionInput {
  mode: SeoCaptionMode;
  instruction?: string;
  headline?: string;
  productDetails?: string;
  existingCaption?: string;
  platforms?: string[];
  language?: 'auto' | 'bn' | 'en' | 'banglish';
  tone?: string;
  ctaText?: string;
  linkUrl?: string;
  useWebSearch?: boolean;
}

const SEO_CAPTION_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    keywords: {
      type: 'array',
      items: { type: 'string' },
    },
    hashtags: {
      type: 'array',
      items: { type: 'string' },
    },
    caption: { type: 'string' },
  },
  required: ['summary', 'keywords', 'hashtags', 'caption'],
} as const;

function normalizeHashtagList(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    for (const token of raw.split(/[\s,;]+/)) {
      const cleaned = token
        .trim()
        .replace(/^[•\-*]+/, '')
        .replace(/[.,;:!?()[\]{}]+$/g, '');
      if (!cleaned) continue;
      const tag = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
      if (tag.length < 2 || tag.length > 48) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= 18) return out;
    }
  }
  return out;
}

function normalizeKeywordList(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = raw
      .trim()
      .replace(/^[•\-*\d.)]+\s*/, '')
      .replace(/^["'`]+|["'`]+$/g, '');
    if (!cleaned || cleaned.length > 60) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 14) return out;
  }
  return out;
}

function extractLabeledSections(rawText: string): {
  summary: string;
  keywords: string[];
  hashtags: string[];
  caption: string;
} {
  const labelPattern = /^\s*(?:#{1,4}\s*)?(?:\*{1,2})?(SUMMARY|KEYWORDS|HASHTAGS|CAPTION)(?:\*{1,2})?\s*:\s*(.*)$/i;
  const buckets: Record<'SUMMARY' | 'KEYWORDS' | 'HASHTAGS' | 'CAPTION', string[]> = {
    SUMMARY: [],
    KEYWORDS: [],
    HASHTAGS: [],
    CAPTION: [],
  };
  let current: 'SUMMARY' | 'KEYWORDS' | 'HASHTAGS' | 'CAPTION' | null = null;

  for (const line of rawText.replace(/\r\n/g, '\n').split('\n')) {
    const match = line.match(labelPattern);
    if (match) {
      current = match[1].toUpperCase() as 'SUMMARY' | 'KEYWORDS' | 'HASHTAGS' | 'CAPTION';
      const rest = (match[2] ?? '').trim();
      if (rest) buckets[current].push(rest);
      continue;
    }
    if (current) {
      buckets[current].push(line);
    }
  }

  const summary = buckets.SUMMARY.join(' ').trim();
  const rawKeywords = buckets.KEYWORDS.join('\n')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const rawHashtags = buckets.HASHTAGS.join(' ');
  const caption = buckets.CAPTION.join('\n').trim() || rawText.trim();

  const hashtags = normalizeHashtagList(
    rawHashtags ? [rawHashtags] : caption.match(/#[\p{L}\p{N}_]+/gu) ?? []
  );

  return {
    summary: summary || 'SEO-friendly draft caption generated for human review.',
    keywords: normalizeKeywordList(rawKeywords),
    hashtags,
    caption,
  };
}

function extractInteractionTextAndSources(interaction: unknown): {
  text: string;
  sources: SeoCaptionSource[];
} {
  const raw = interaction as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{
        type?: string;
        text?: string;
        annotations?: Array<{
          type?: string;
          url?: string;
          title?: string;
        }>;
      }>;
    }>;
  };

  const textParts: string[] = [];
  const sourceMap = new Map<string, SeoCaptionSource>();

  for (const step of raw.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const block of step.content ?? []) {
      if (block.type === 'text' && typeof block.text === 'string') {
        textParts.push(block.text);
      }
      for (const ann of block.annotations ?? []) {
        if (ann.type === 'url_citation' && typeof ann.url === 'string') {
          try {
            const parsed = new URL(ann.url);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
              if (!sourceMap.has(ann.url)) {
                sourceMap.set(ann.url, {
                  url: ann.url,
                  title:
                    typeof ann.title === 'string' && ann.title.trim()
                      ? ann.title.trim()
                      : parsed.hostname,
                });
              }
            }
          } catch {
            // Skip malformed URLs
          }
        }
      }
    }
  }

  const outputText =
    typeof raw.output_text === 'string' && raw.output_text.trim()
      ? raw.output_text.trim()
      : textParts.join('\n').trim();

  return {
    text: outputText,
    sources: Array.from(sourceMap.values()).slice(0, 8),
  };
}

export async function generateSeoCaptionWithGrounding(
  db: DatabaseSchema,
  userId: string,
  input: SeoCaptionInput
): Promise<SeoCaptionResponse> {
  const keys = resolveAiKeysForUser(db, userId);
  if (keys.length === 0) {
    const err = new Error(
      'AI Caption Generator requires a configured GEMINI_API_KEY on the server or a personal Gemini key saved in your account settings.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const useWebSearch = Boolean(input.useWebSearch);
  const mode: SeoCaptionMode = input.mode === 'modify' ? 'modify' : 'generate';

  const languageRule =
    input.language === 'bn'
      ? 'Write the caption primarily in natural, clear Bengali (Bangla).'
      : input.language === 'en'
        ? 'Write the caption in natural, clear English.'
        : input.language === 'banglish'
          ? 'Write the caption in natural, friendly Banglish (Bengali written in Latin letters) suitable for Bangladesh social media.'
          : 'Match the language of the user instruction or existing caption (if Bengali, respond in Bengali; if mixed/Banglish, keep it natural).';

  const systemInstruction = [
    'You are an experienced e-commerce & social media SEO copywriter.',
    'Strict safety & accuracy rules:',
    '1. Drafts ONLY for human review. Never imply automatic posting or guaranteed reach/sales.',
    '2. NEVER invent product prices, discounts, stock quantities, warranty periods, delivery charges, phone numbers, or courier times.',
    '3. If a detail is missing from the user input, either omit it gracefully or mark it as "[verify]".',
    '4. Integrate relevant, high-intent product/topic keywords naturally into the first two lines (hook) and body — avoid robotic keyword stuffing.',
    `5. ${languageRule}`,
    useWebSearch
      ? [
          '6. Use Google Search to research real, currently relevant product terms, buyer search keywords, and common phrasing for the exact product/topic described.',
          '7. Output MUST use these exact labeled sections in order (no extra markdown wrapper):',
          'SUMMARY: <1 short sentence summarizing the SEO angle and researched keywords>',
          'KEYWORDS: <comma-separated list of 6 to 12 natural SEO keywords>',
          'HASHTAGS: <space-separated list of 8 to 14 relevant hashtags starting with #>',
          'CAPTION:',
          '<ready-to-review social media caption with a crisp hook, scannable value bullets/lines, and polite CTA — do not paste hashtags repeatedly inside the body>',
        ].join('\n')
      : '6. Return clean JSON matching the schema with summary, keywords (6-12), hashtags (8-14 starting with #), and caption.',
  ].join('\n');

  const userParts = [
    `Mode: ${mode === 'modify' ? 'Modify and SEO-optimize the existing caption while preserving factual details' : 'Generate a brand new SEO-friendly social media caption'}`,
    input.platforms && input.platforms.length > 0
      ? `Target Platforms: ${input.platforms.join(', ')}`
      : null,
    input.tone ? `Tone: ${input.tone}` : null,
    input.headline ? `Headline / Post Title: ${input.headline.slice(0, 300)}` : null,
    input.productDetails
      ? `Product Details / Context:\n${input.productDetails.slice(0, 2000)}`
      : null,
    input.existingCaption
      ? `Existing Caption:\n${input.existingCaption.slice(0, 3500)}`
      : null,
    input.instruction
      ? `Product Type / Special Instructions:\n${input.instruction.slice(0, 2000)}`
      : null,
    input.ctaText ? `Preferred CTA: ${input.ctaText.slice(0, 120)}` : null,
    input.linkUrl ? `Reference Link (do not alter URL): ${input.linkUrl.slice(0, 300)}` : null,
  ]
    .filter(Boolean)
    .join('\n\n');

  let lastError: unknown = null;
  for (const apiKey of keys) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: userParts,
        system_instruction: systemInstruction,
        store: false,
        ...(useWebSearch
          ? { tools: [{ type: 'google_search' as const }] }
          : {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json',
                schema: SEO_CAPTION_SCHEMA,
              },
            }),
      });

      const { text: rawText, sources } = extractInteractionTextAndSources(interaction);
      if (!rawText) {
        throw new Error('Empty response returned from Gemini.');
      }

      let summary = '';
      let keywords: string[] = [];
      let hashtags: string[] = [];
      let caption = '';

      if (useWebSearch) {
        const parsed = extractLabeledSections(rawText);
        summary = parsed.summary;
        keywords = parsed.keywords;
        hashtags = parsed.hashtags;
        caption = parsed.caption;
      } else {
        const parsed = JSON.parse(rawText) as {
          summary?: string;
          keywords?: string[];
          hashtags?: string[];
          caption?: string;
        };
        summary =
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : 'SEO-friendly draft caption generated.';
        keywords = normalizeKeywordList(Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : []);
        hashtags = normalizeHashtagList(Array.isArray(parsed.hashtags) ? parsed.hashtags.map(String) : []);
        caption = typeof parsed.caption === 'string' ? parsed.caption.trim() : '';
      }

      if (!caption) {
        throw new Error('AI returned an empty caption draft.');
      }

      return {
        mode,
        summary,
        caption,
        hashtags,
        keywords,
        sources,
        groundedWithSearch: useWebSearch,
        disclaimer:
          'Draft only — verify product details, prices, stock, and delivery terms before publishing.',
        generatedAt: new Date().toISOString(),
      };
    } catch (err) {
      lastError = err;
    }
  }

  const message =
    lastError instanceof Error ? lastError.message : 'Failed to generate SEO caption.';
  const outErr = new Error(`SEO Caption request failed: ${message}`) as Error & {
    statusCode?: number;
  };
  outErr.statusCode = 502;
  throw outErr;
}


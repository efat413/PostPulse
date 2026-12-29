import { GoogleGenAI } from '@google/genai';
import type { SmmAiResponse, SmmAiTaskType } from '../src/types.ts';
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

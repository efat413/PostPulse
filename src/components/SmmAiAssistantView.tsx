import React, { useState } from 'react';
import {
  Copy,
  Image as ImageIcon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api } from '../lib/api';
import type { SmmAiResponse, SmmAiTaskType } from '../types';
import { useToast } from './UiFeedback';

const AI_TASKS: Array<{ id: SmmAiTaskType; label: string; placeholder: string }> = [
  { id: 'caption', label: 'Caption Generator', placeholder: 'Describe your post topic and offer (leave exact prices as verified inputs)...' },
  { id: 'hashtags', label: 'Hashtag Generator', placeholder: 'Describe product, niche, and target audience...' },
  { id: 'post_ideas', label: 'Post Ideas', placeholder: 'Share your brand niche and upcoming goal...' },
  { id: 'reply_suggestions', label: 'Reply Suggestions', placeholder: 'Paste the customer message or question...' },
  { id: 'comment_analysis', label: 'Comment Analysis', placeholder: 'Paste one or multiple customer comments...' },
  { id: 'sentiment', label: 'Sentiment Detection', placeholder: 'Paste text to classify positive / neutral / negative...' },
  { id: 'translate', label: 'Translation', placeholder: 'Paste text to translate (preserves {{variables}})...' },
  { id: 'intent', label: 'Customer Intent Detection', placeholder: 'Paste customer message to detect buying/support intent...' },
  { id: 'calendar_suggestions', label: 'Content Calendar Ideas', placeholder: 'Share business focus and preferred platforms...' },
  { id: 'product_info', label: 'Product Copy Drafts', placeholder: 'Paste verified product specs (missing details stay [verify])...' },
  { id: 'spam_detection', label: 'Spam Detection', placeholder: 'Paste suspicious comment or DM to check...' },
  { id: 'performance_insights', label: 'Performance Insights (Real Data)', placeholder: 'Optional focus question (uses real workspace metrics automatically)...' },
];

export function SmmAiAssistantView({
  token,
  onNavigateTab,
}: {
  token: string;
  onNavigateTab?: (tab: string) => void;
}) {
  const { notify } = useToast();
  const [task, setTask] = useState<SmmAiTaskType>('caption');
  const [platform, setPlatform] = useState('facebook');
  const [tone, setTone] = useState('friendly');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [prompt, setPrompt] = useState('');
  const [context, setContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SmmAiResponse | null>(null);

  const selectedMeta = AI_TASKS.find((t) => t.id === task) ?? AI_TASKS[0];

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() && task !== 'performance_insights') return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.runSmmAiAssist(token, {
        task,
        prompt: prompt.trim(),
        platform,
        tone,
        targetLanguage: task === 'translate' ? targetLanguage : undefined,
        context: context.trim() || undefined,
      });
      setResult(res.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI draft.');
    } finally {
      setLoading(false);
    }
  };

  const copyLine = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      notify('Draft copied to clipboard.', 'success');
    } catch {
      notify('Clipboard copy unavailable.', 'warning');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">AI Assistant (Drafts Only)</h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Generate captions, hashtags, reply drafts, comment analysis, sentiment, translations, and
          real-metric insights with human review required before publishing or sending.
        </p>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Strict guardrails: AI never auto-publishes, never auto-replies, never runs bulk
          messaging, has no admin permissions, and never invents product prices or customer info.
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {AI_TASKS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTask(t.id)}
            className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
              task === t.id
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleRun} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="facebook">Facebook</option>
            <option value="instagram">Instagram</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="youtube">YouTube</option>
            <option value="tiktok">TikTok</option>
            <option value="linkedin">LinkedIn</option>
            <option value="pinterest">Pinterest</option>
            <option value="x">X (Twitter)</option>
          </select>
          <select
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="friendly">Friendly & Helpful</option>
            <option value="professional">Professional</option>
            <option value="concise">Short & Direct</option>
            <option value="banglish">Banglish / Natural Local</option>
          </select>
          {task === 'translate' ? (
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="English">Translate to English</option>
              <option value="Bengali">Translate to Bengali (বাংলা)</option>
              <option value="Hindi">Translate to Hindi</option>
              <option value="Arabic">Translate to Arabic</option>
            </select>
          ) : (
            <input
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Verified context (optional)"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          )}
        </div>
        <textarea
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={selectedMeta.placeholder}
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab?.('media')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Stock Images (Media Library)
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {loading ? 'Generating Draft...' : 'Generate Draft'}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Summary</h3>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {Object.entries(result.metadata)
                .filter(([, v]) => v !== null && v !== '')
                .map(([k, v]) => (
                  <span
                    key={k}
                    className="rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700"
                  >
                    {k}: {String(v)}
                  </span>
                ))}
            </div>
          </div>
          <p className="text-sm text-slate-700">{result.summary}</p>
          {result.items.length > 0 && (
            <div className="space-y-2">
              {result.items.map((item, idx) => (
                <div
                  key={`${idx}-${item.slice(0, 16)}`}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800"
                >
                  <p className="whitespace-pre-wrap flex-1 leading-relaxed">{item}</p>
                  <button
                    type="button"
                    onClick={() => void copyLine(item)}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-slate-500">{result.disclaimer}</p>
        </div>
      )}
    </div>
  );
}

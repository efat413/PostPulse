import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CalendarClock, Globe, Sparkles } from 'lucide-react';
import type { PlatformId } from '../types';
import { PlatformIcon } from './PlatformIcon';

const STAGES = [
  {
    id: 'grounding',
    step: '01. Grounding',
    title: 'Google Search Grounding',
    shortDesc: 'Live web facts & verified source citations',
    detail:
      'Queries real-time Google Search results with automatic Gemini API key failover so every post starts from verified dates, facts, and source URLs.',
    icon: Globe,
  },
  {
    id: 'synthesis',
    step: '02. Synthesis',
    title: 'Multi-Format AI Content Synthesis',
    shortDesc: 'SEO long-form & channel-native drafts',
    detail:
      'Transforms grounded research into an SEO Blogger/WordPress article alongside tailored captions, threads, and optional image prompts for 10 platforms.',
    icon: Sparkles,
  },
  {
    id: 'scheduler',
    step: '03. Auto-Queue',
    title: '24-Hour Smart Daily Scheduler',
    shortDesc: 'Even daily spacing & duplicate prevention',
    detail:
      'Spaces automated dispatches evenly across 24 hours, tracks recent topics to avoid repeats, and fails over automatically across backup social accounts.',
    icon: CalendarClock,
  },
] as const;

const DISPATCH_TARGETS: { id: PlatformId; name: string; format: string }[] = [
  { id: 'blogger', name: 'Blogger & WordPress', format: 'SEO Long-Form Article' },
  { id: 'instagram', name: 'Instagram & Facebook', format: 'Visual & Page Updates' },
  { id: 'x', name: 'X & Bluesky', format: 'Threads & Short Posts' },
  { id: 'linkedin', name: 'LinkedIn, Threads & Telegram', format: 'Multi-Channel Dispatch' },
];

export function AutomationPipelineBox() {
  const [activeStage, setActiveStage] = useState<(typeof STAGES)[number]['id']>('synthesis');
  const prefersReducedMotion = useReducedMotion();
  const current = STAGES.find((s) => s.id === activeStage) ?? STAGES[1];

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden min-w-0">
      {/* Header Bar */}
      <div className="px-4 sm:px-6 py-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-blue-600">Automated Pipeline Architecture</div>
          <div className="text-sm font-semibold text-slate-900 mt-0.5 break-words">
            Live Research to Multi-Channel Dispatch
          </div>
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
          <span>24h Cadence</span>
        </div>
      </div>

      {/* Clean Hairline-Divided 3-Stage Track */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-slate-200 border-b border-slate-200">
        {STAGES.map((stage) => {
          const Icon = stage.icon;
          const isActive = activeStage === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => setActiveStage(stage.id)}
              className={`text-left p-4 sm:p-6 transition-colors relative min-w-0 ${
                isActive ? 'bg-blue-50/60' : 'bg-white hover:bg-slate-50/70'
              }`}
            >
              {isActive && (
                <div className="absolute inset-x-0 top-0 h-0.5 bg-blue-600" aria-hidden="true" />
              )}
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-mono font-semibold ${
                    isActive ? 'text-blue-600' : 'text-slate-500'
                  }`}
                >
                  {stage.step}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
              </div>
              <div className="mt-2.5 text-sm font-semibold text-slate-900 break-words">
                {stage.title}
              </div>
              <p className="mt-1 text-xs text-slate-600 break-words">{stage.shortDesc}</p>
            </button>
          );
        })}
      </div>

      {/* Smooth Flow Connector SVG */}
      <div className="px-6 pt-3 pb-1 hidden md:block" aria-hidden="true">
        <svg viewBox="0 0 800 56" className="w-full h-14 overflow-visible">
          {[100, 300, 500, 700].map((targetX, idx) => {
            const d = `M 400 0 C 400 28, ${targetX} 24, ${targetX} 56`;
            return (
              <React.Fragment key={targetX}>
                <path d={d} fill="none" stroke="#E2E8F0" strokeWidth="1.5" />
                {!prefersReducedMotion && (
                  <motion.path
                    d={d}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="2"
                    strokeDasharray="10 22"
                    initial={{ strokeDashoffset: 0, opacity: 0.75 }}
                    animate={{ strokeDashoffset: -64, opacity: 1 }}
                    transition={{
                      repeat: Infinity,
                      duration: 2.4,
                      ease: 'linear',
                      delay: idx * 0.2,
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}
        </svg>
      </div>

      {/* Hairline-Divided Channel Output Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-px bg-slate-200 border-t border-slate-200">
        {DISPATCH_TARGETS.map((target) => (
          <div key={target.id} className="bg-slate-50/60 p-4 sm:px-5 flex items-center gap-3 min-w-0">
            <PlatformIcon platform={target.id} className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 break-words">{target.name}</div>
              <div className="text-[11px] text-slate-500 break-words">{target.format}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Active Stage Detail Bar */}
      <div className="px-4 sm:px-6 py-4 bg-white border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-900 shrink-0">{current.title}</div>
        <p className="text-xs text-slate-600 leading-relaxed lg:text-right max-w-2xl break-words">
          {current.detail}
        </p>
      </div>
    </div>
  );
}

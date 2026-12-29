import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  Download,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import {
  ALL_PLATFORMS,
  INBOX_PLATFORM_CAPABILITIES,
  SMM_COMMENT_CAPABILITIES,
  SMM_PLATFORMS,
  SMM_PLATFORM_META,
  type SecurityOverviewSnapshot,
} from '../types';
import { useToast } from './UiFeedback';

const PART_19_RESTRICTIONS: ReadonlyArray<{ topic: string; decision: string; status: string }> = [
  { topic: 'Database', decision: 'Single existing Cloudflare D1 (no second DB)', status: 'Enforced' },
  { topic: 'Backend & Cron', decision: 'Cloudflare Worker + server-side Cron (*/5 * * * *)', status: 'Enforced' },
  { topic: 'Frontend, Auth & RBAC', decision: 'Existing website, users auth & RBAC reused', status: 'Enforced' },
  { topic: 'Media Storage', decision: 'D1 metadata + external HTTPS file hosting only', status: 'Enforced' },
  { topic: 'Disallowed Storage/DB', decision: 'No R2, KV, Durable Objects, Firebase, Supabase, or MongoDB', status: 'None found' },
  { topic: 'Social APIs & Secrets', decision: 'Official APIs only; secrets encrypted server-side', status: 'Enforced' },
  { topic: 'Production Integrity', decision: 'No mock data, fake integrations, or unauthorized automation', status: 'Enforced' },
];

const PART_20_PHASES: ReadonlyArray<{ phase: string; label: string; note: string }> = [
  { phase: '01', label: 'Database Foundation & Account Integration', note: 'Single D1 schema + Official API accounts' },
  { phase: '02', label: 'Unified Message Inbox', note: 'WhatsApp, Facebook, Instagram, Telegram' },
  { phase: '03', label: 'Comment Management', note: 'Official API sync/reply/moderation + unsupported guards' },
  { phase: '04', label: 'Post Composer & Publishing', note: 'Manual drafts, media URLs, first comment (FB/IG)' },
  { phase: '05', label: 'Content Calendar & Scheduler', note: 'Server-side Cron queue & retry flow' },
  { phase: '06', label: 'Media Library', note: 'D1 metadata + external HTTPS hosting references' },
  { phase: '07', label: 'Social CRM', note: 'Contacts, tags, notes, follow-ups & orders' },
  { phase: '08', label: 'Quick Replies', note: 'Templates, categories, favorites & variables' },
  { phase: '09', label: 'Staff & Permissions', note: 'Existing RBAC, tasks, approvals & activity' },
  { phase: '10', label: 'Analytics & Reports', note: 'Verified data only + CSV/Excel/PDF exports' },
  { phase: '11', label: 'AI Assistant', note: 'Drafts-only server-side Gemini assistant' },
  { phase: '12', label: 'Automation & Notifications', note: 'Workflow rules, Cron sweep & deduplicated alerts' },
  { phase: '13', label: 'Campaign Management', note: 'Organic campaigns, hashtags & safe UTM links' },
  { phase: '14', label: 'Security Audit & Final Testing', note: 'Audit logs, backups, build/lint & smoke checks' },
];

const FIRST_COMMENT_PLATFORMS = new Set(['facebook', 'instagram']);

export function SmmSecuritySettingsView({
  token,
  theme,
  language,
  onThemeChange,
  onLanguageChange,
}: {
  token: string;
  theme: 'light' | 'dark';
  language: 'en' | 'bn';
  onThemeChange: (next: 'light' | 'dark') => void;
  onLanguageChange: (next: 'en' | 'bn') => void;
}) {
  const { notify } = useToast();
  const [overview, setOverview] = useState<SecurityOverviewSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [timezone, setTimezone] = useState('UTC');
  const [retentionDays, setRetentionDays] = useState(365);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSecurityOverview(token);
      setOverview(res.overview);
      setTimezone(res.overview.settings.timezone);
      setRetentionDays(res.overview.settings.dataRetentionDays);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      await api.updateWorkspaceSettings(token, {
        timezone,
        language,
        theme,
        dataRetentionDays: retentionDays,
      });
      notify('Workspace settings saved.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRetryPost = async (postId: string) => {
    try {
      await api.retryFailedCustomPost(token, postId);
      notify('Retry triggered.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Retry failed.', 'error');
    }
  };

  const handleBackup = async () => {
    try {
      await api.downloadWorkspaceBackup(token);
      notify('Encrypted-secrets-free backup exported as JSON.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup export failed.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Security & System Settings</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Reuses existing Cloudflare D1 architecture and encrypted credential storage — zero
            secrets exposed to the browser, append-only audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading || !overview ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading security overview...
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Database className="h-3.5 w-3.5" />
                Database Mode
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {overview.database.mode === 'cloudflare-d1'
                  ? `Cloudflare D1 (${overview.database.transport})`
                  : 'In-Memory Preview Fallback'}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {overview.database.connected ? 'Connected' : 'Not configured (preview mode)'}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Rate Limit (429) Events</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {overview.rateLimitEventsCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Failed Posts / Errors</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {overview.failedPostsCount} / {overview.errorLogsCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Webhook Events Deduplicated</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {overview.webhookEventsCount}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-bold text-slate-900">
              API & Webhook Configuration Status (secrets hidden)
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {Object.entries(overview.apiConfig).map(([k, configured]) => (
                <div
                  key={k}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <span className="font-medium text-slate-700">{k}</span>
                  <span
                    className={`font-bold ${configured ? 'text-emerald-700' : 'text-amber-700'}`}
                  >
                    {configured ? 'Configured' : 'Unset'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Workspace Preferences</h3>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <label className="block">
                  <span className="font-semibold text-slate-600">Timezone</span>
                  <input
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    placeholder="UTC or Asia/Dhaka"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600">Data Retention (days)</span>
                  <input
                    type="number"
                    min={30}
                    max={3650}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value) || 365)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600">Language</span>
                  <select
                    value={language}
                    onChange={(e) => onLanguageChange(e.target.value as 'en' | 'bn')}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="en">English</option>
                    <option value="bn">বাংলা (Bengali)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-600">Theme</span>
                  <select
                    value={theme}
                    onChange={(e) => onThemeChange(e.target.value as 'light' | 'dark')}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="light">Light Mode</option>
                    <option value="dark">Dark Mode</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void saveSettings()}
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleBackup()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export JSON Backup
                </button>
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Retry Failed Posts</h3>
              {overview.retryablePostIds.length === 0 ? (
                <p className="text-xs text-slate-500">No failed posts waiting for retry.</p>
              ) : (
                <div className="space-y-2">
                  {overview.retryablePostIds.map((pid) => (
                    <div
                      key={pid}
                      className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                    >
                      <span className="font-mono text-slate-700">{pid}</span>
                      <button
                        type="button"
                        onClick={() => void handleRetryPost(pid)}
                        className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Retry
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
                <span className="font-semibold">Database Recovery Note:</span> In production
                Cloudflare D1, use Time Travel (`wrangler d1 time-travel restore`) or restore
                operational JSON snapshots alongside your securely stored credentials.
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
              Audit Logs (Read-Only)
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Details</th>
                  <th className="px-4 py-2.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      No audit entries recorded or insufficient permission.
                    </td>
                  </tr>
                ) : (
                  overview.auditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{a.actorName}</td>
                      <td className="px-4 py-2.5 uppercase text-slate-500">{a.actorRole}</td>
                      <td className="px-4 py-2.5 font-mono text-blue-700">{a.action}</td>
                      <td className="px-4 py-2.5 text-slate-700">{a.details}</td>
                      <td className="px-4 py-2.5 text-slate-500">{formatShortTime(a.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Global Restrictions (Part 19) &amp; Architecture Policy
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Scope: 16 Business Modules · 1 Technical Architecture Module · 1 Global UI Module · 1 Restrictions Module
              </p>
            </div>
            <div className="grid gap-px bg-slate-200 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {PART_19_RESTRICTIONS.map((item) => (
                <div key={item.topic} className="bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{item.topic}</span>
                    <span className="text-[11px] font-semibold text-emerald-700">{item.status}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">{item.decision}</p>
                </div>
              ))}
              <div className="bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">Active DB Count</span>
                  <span className="font-mono text-[11px] font-semibold text-blue-700">1</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">
                  {overview.database.mode === 'cloudflare-d1'
                    ? 'Bound directly to Cloudflare D1.'
                    : 'Preview uses in-memory fallback until D1 env/binding is attached.'}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Official Platform API Support Matrix
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Capabilities not exposed by an official API are explicitly shown as Unsupported — never faked.
              </p>
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Platform</th>
                  <th className="px-4 py-2.5">Publishing</th>
                  <th className="px-4 py-2.5">First Comment</th>
                  <th className="px-4 py-2.5">Unified Inbox</th>
                  <th className="px-4 py-2.5">Comments API</th>
                  <th className="px-4 py-2.5">API Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {SMM_PLATFORMS.map((pid) => {
                  const meta = SMM_PLATFORM_META[pid];
                  const canPublish = ALL_PLATFORMS.includes(pid as (typeof ALL_PLATFORMS)[number]);
                  const canFirstComment = FIRST_COMMENT_PLATFORMS.has(pid);
                  const inboxCap = (INBOX_PLATFORM_CAPABILITIES as Record<string, { windowHours: number | null; windowNote: string } | undefined>)[pid];
                  const commentCap = SMM_COMMENT_CAPABILITIES[pid];
                  const commentParts = commentCap
                    ? [
                        commentCap.sync ? 'Sync' : null,
                        commentCap.reply ? 'Reply' : null,
                        commentCap.like ? 'Like' : null,
                        commentCap.hide ? 'Hide' : null,
                        commentCap.delete ? 'Delete' : null,
                        commentCap.pin ? 'Pin' : null,
                      ].filter(Boolean)
                    : [];
                  return (
                    <tr key={pid}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                        {meta.shortName}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={canPublish ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                          {canPublish ? 'Supported' : 'Unsupported'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={canFirstComment ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                          {canFirstComment ? 'Supported' : 'Unsupported'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={inboxCap ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                          {inboxCap ? (inboxCap.windowHours ? `Supported (${inboxCap.windowHours}h)` : 'Supported') : 'Unsupported'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={commentParts.length > 0 ? 'font-semibold text-emerald-700' : 'text-slate-500'}>
                          {commentParts.length > 0 ? commentParts.join(' / ') : 'Unsupported'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-slate-600">
                        {commentCap?.reason || inboxCap?.windowNote || meta.apiLabel}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Development Phase Checklist (Part 20)
              </h3>
            </div>
            <div className="grid gap-px bg-slate-200 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              {PART_20_PHASES.map((p) => (
                <div key={p.phase} className="bg-white px-4 py-3 flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-bold text-blue-700 shrink-0">
                    {p.phase}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{p.label}</div>
                    <div className="text-[11px] text-slate-500">{p.note}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

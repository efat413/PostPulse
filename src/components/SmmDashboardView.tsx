import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Eye,
  Heart,
  Info,
  MessageSquare,
  MessageSquareText,
  RefreshCw,
  Send,
  TrendingUp,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import {
  SMM_PLATFORM_META,
  type SmmAccountHealthStatus,
  type SmmDashboardOverview,
  type SmmDashboardRange,
} from '../types';
import { SMM_PLATFORM_BADGE_STYLE, SmmPlatformGlyph } from './SmmPlatformBadge';

interface SmmDashboardViewProps {
  token: string;
  onGoToAccounts: () => void;
  onGoToCustomPosts: () => void;
  onGoToInbox: () => void;
  onNavigateTab?: (tab: string) => void;
}

const RANGE_OPTIONS: { id: SmmDashboardRange; label: string; hint: string }[] = [
  { id: 'daily', label: 'Daily', hint: 'Last 24 hours' },
  { id: 'weekly', label: 'Weekly', hint: 'Last 7 days' },
  { id: 'monthly', label: 'Monthly', hint: 'Last 30 days' },
];

const HEALTH_BADGE: Record<SmmAccountHealthStatus, { label: string; cls: string }> = {
  healthy: { label: 'Healthy', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  expiring: { label: 'Token Expiring', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  error: { label: 'Action Needed', cls: 'bg-red-50 text-red-700 border-red-200' },
  disconnected: { label: 'Paused', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  unverified: { label: 'Not Synced', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
};

function formatRealNumber(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Not Available';
  return value.toLocaleString();
}

export function SmmDashboardView({
  token,
  onGoToAccounts,
  onGoToCustomPosts,
  onGoToInbox,
  onNavigateTab,
}: SmmDashboardViewProps) {
  const [range, setRange] = useState<SmmDashboardRange>('weekly');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [overview, setOverview] = useState<SmmDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const data = await api.getSmmDashboard(token, range, selectedAccountId || null);
        setOverview(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load SMM Dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [token, range, selectedAccountId]
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  async function handleSyncAll() {
    setSyncingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.syncAllSmmAccounts(token);
      setNotice(
        res.total === 0
          ? 'No active accounts connected yet. Connect an official API account in the Accounts tab.'
          : `Synced ${res.succeeded} of ${res.total} active accounts${res.failed > 0 ? ` (${res.failed} failed)` : ''}.`
      );
      await loadDashboard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync connected accounts.');
    } finally {
      setSyncingAll(false);
    }
  }

  const s = overview?.summary;
  const activeRangeMeta = RANGE_OPTIONS.find((r) => r.id === range) ?? RANGE_OPTIONS[1];

  const primaryKpis: Array<{
    label: string;
    value: number | null | undefined;
    note?: string;
    icon: React.ComponentType<{ className?: string }>;
    tone?: 'default' | 'warning' | 'danger' | 'success';
  }> = [
    {
      label: 'Total Connected Accounts',
      value: s?.totalConnectedAccounts,
      note: 'Active official API accounts',
      icon: Users,
      tone: 'default',
    },
    {
      label: 'Total Followers',
      value: s?.totalFollowers,
      note: s?.totalFollowers === null ? 'Sync an official API account' : 'From synced APIs',
      icon: UserPlus,
    },
    {
      label: 'Total Messages',
      value: s?.totalMessages,
      note: activeRangeMeta.hint,
      icon: MessageSquare,
    },
    {
      label: 'Unread Messages',
      value: s?.unreadMessages,
      note: 'Across open inbox threads',
      icon: MessageSquare,
      tone: (s?.unreadMessages ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      label: 'Unreplied Messages',
      value: s?.unrepliedMessages,
      note: 'Latest message is inbound',
      icon: MessageSquareText,
      tone: (s?.unrepliedMessages ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      label: 'Total Comments',
      value: s?.totalComments,
      note:
        s?.totalComments === null
          ? 'Not synced from API yet'
          : activeRangeMeta.hint,
      icon: MessageSquareText,
    },
    {
      label: 'Unreplied Comments',
      value: s?.unrepliedComments,
      note:
        s?.unrepliedComments === null
          ? 'Requires comment-read API scope'
          : 'Awaiting response',
      icon: MessageSquareText,
      tone: (s?.unrepliedComments ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      label: 'Scheduled Posts',
      value: s?.scheduledPosts,
      note: 'Queued in Custom Posts',
      icon: CalendarClock,
    },
    {
      label: 'Published Posts',
      value: s?.publishedPosts,
      note: activeRangeMeta.hint,
      icon: Send,
      tone: 'success',
    },
    {
      label: 'Failed Posts',
      value: s?.failedPosts,
      note: activeRangeMeta.hint,
      icon: XCircle,
      tone: (s?.failedPosts ?? 0) > 0 ? 'danger' : 'default',
    },
    {
      label: 'Total Reach',
      value: s?.totalReach,
      note: s?.totalReach === null ? 'Requires API insights scope' : 'From synced APIs',
      icon: TrendingUp,
    },
    {
      label: 'Total Impressions',
      value: s?.totalImpressions,
      note: s?.totalImpressions === null ? 'Requires API insights scope' : 'From synced APIs',
      icon: Eye,
    },
    {
      label: 'Total Engagement',
      value: s?.totalEngagement,
      note: s?.totalEngagement === null ? 'Requires API insights scope' : 'From synced APIs',
      icon: Heart,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  range === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            aria-label="Filter dashboard by social account"
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 max-w-full sm:max-w-[260px]"
          >
            <option value="">All Connected Accounts</option>
            {(overview?.accounts ?? []).map((acc) => (
              <option key={acc.id} value={acc.id}>
                {SMM_PLATFORM_META[acc.platform].shortName} — {acc.profile.displayName || acc.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingAll}
            onClick={handleSyncAll}
            className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>{syncingAll ? 'Syncing APIs...' : 'Sync All Accounts'}</span>
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard(false)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors whitespace-nowrap"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Strict Official API Data Notice */}
      <div className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          All figures below come strictly from your database and verified official platform APIs. No sample, estimated, or simulated metrics are shown — any metric not provided by an official API displays{' '}
          <span className="font-semibold text-slate-800">Not Available</span>.
        </p>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
          {notice}
        </div>
      )}

      {/* Token Expiry / Error Alerts */}
      {overview && overview.tokenAlerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Token &amp; Connection Alerts ({overview.tokenAlerts.length})</span>
            </div>
            <button
              type="button"
              onClick={onGoToAccounts}
              className="text-xs font-medium text-amber-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Manage Tokens</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            {overview.tokenAlerts.map((alert) => (
              <div
                key={alert.accountId}
                className="text-xs text-amber-900/90 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 bg-white/70 border border-amber-200/70 rounded-lg px-3 py-2"
              >
                <span className="font-medium">
                  {SMM_PLATFORM_META[alert.platform].name} — {alert.label}:{' '}
                  <span className="font-normal">{alert.message}</span>
                </span>
                {alert.tokenExpiresAt && (
                  <span className="font-mono tabular-nums text-[11px] shrink-0">
                    Expires: {formatShortTime(alert.tokenExpiresAt)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {loading && !overview ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Loading real dashboard metrics...
        </div>
      ) : (
        <>
          {/* Full Real KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {primaryKpis.map((item) => {
              const Icon = item.icon;
              const isMissing = item.value === null || item.value === undefined;
              const valueClass = isMissing
                ? 'text-sm font-medium text-slate-400'
                : item.tone === 'danger'
                  ? 'text-2xl font-semibold text-red-600 font-mono tabular-nums'
                  : item.tone === 'warning'
                    ? 'text-2xl font-semibold text-amber-600 font-mono tabular-nums'
                    : item.tone === 'success'
                      ? 'text-2xl font-semibold text-emerald-600 font-mono tabular-nums'
                      : 'text-2xl font-semibold text-slate-900 font-mono tabular-nums';

              return (
                <div
                  key={item.label}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between min-w-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 leading-snug">
                      {item.label}
                    </span>
                    <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                  <div className={`mt-2 ${valueClass}`}>
                    {formatRealNumber(item.value)}
                  </div>
                  {item.note && (
                    <div className="mt-1 text-[11px] text-slate-400 truncate">
                      {item.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {onNavigateTab && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                Quick Jump
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'calendar', label: 'Calendar' },
                  { id: 'comments', label: 'Comments' },
                  { id: 'crm', label: 'CRM' },
                  { id: 'quick-replies', label: 'Quick Replies' },
                  { id: 'analytics', label: 'Analytics' },
                  { id: 'ai-assistant', label: 'AI Assistant' },
                  { id: 'workflows', label: 'Workflows' },
                  { id: 'campaigns', label: 'Campaigns' },
                  { id: 'notifications', label: 'Notifications' },
                  { id: 'settings', label: 'Settings' },
                ].map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => onNavigateTab(link.id)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Platform-wise Statistics Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Platform-wise Statistics ({activeRangeMeta.label})
                </h2>
                <p className="text-xs text-slate-500">
                  Real counts across all 8 supported official platforms. Unavailable API metrics are marked Not Available.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToAccounts}
                className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Connect Accounts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs whitespace-nowrap">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wide text-[10px]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Platform</th>
                    <th className="px-4 py-3 font-semibold text-right">Accounts</th>
                    <th className="px-4 py-3 font-semibold text-right">Followers</th>
                    <th className="px-4 py-3 font-semibold text-right">Messages</th>
                    <th className="px-4 py-3 font-semibold text-right">Comments</th>
                    <th className="px-4 py-3 font-semibold text-right">Scheduled</th>
                    <th className="px-4 py-3 font-semibold text-right">Published</th>
                    <th className="px-4 py-3 font-semibold text-right">Failed</th>
                    <th className="px-4 py-3 font-semibold text-right">Reach</th>
                    <th className="px-4 py-3 font-semibold text-right">Impressions</th>
                    <th className="px-4 py-3 font-semibold text-right">Engagement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(overview?.platformStats ?? []).map((row) => {
                    const meta = SMM_PLATFORM_META[row.platform];
                    const cell = (v: number | null) =>
                      v === null ? (
                        <span className="text-slate-400">Not Available</span>
                      ) : (
                        <span className="font-mono tabular-nums text-slate-900">
                          {v.toLocaleString()}
                        </span>
                      );
                    return (
                      <tr key={row.platform} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${SMM_PLATFORM_BADGE_STYLE[row.platform]}`}
                            >
                              <SmmPlatformGlyph platform={row.platform} className="w-3.5 h-3.5" />
                            </span>
                            <span className="font-medium text-slate-900">{meta.name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {row.connectedAccounts}
                        </td>
                        <td className="px-4 py-3 text-right">{cell(row.followers)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {row.messages.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right">{cell(row.comments)}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {row.scheduledPosts}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {row.publishedPosts}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-red-600">
                          {row.failedPosts}
                        </td>
                        <td className="px-4 py-3 text-right">{cell(row.reach)}</td>
                        <td className="px-4 py-3 text-right">{cell(row.impressions)}</td>
                        <td className="px-4 py-3 text-right">{cell(row.engagement)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Account Connection Status */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Account Connection Status</h2>
                <p className="text-xs text-slate-500">
                  Live health, token status, and last official API sync across your accounts.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToAccounts}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                Open Accounts
              </button>
            </div>
            {(overview?.accounts ?? []).length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">No social accounts connected yet</p>
                <p className="text-xs text-slate-500">
                  Connect your authorized Facebook Page, Instagram Business, TikTok, YouTube, WhatsApp Business, LinkedIn, Pinterest, or X accounts using Official API tokens.
                </p>
                <button
                  type="button"
                  onClick={onGoToAccounts}
                  className="mt-2 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
                >
                  Connect First Account
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(overview?.accounts ?? []).map((acc) => {
                  const hb = HEALTH_BADGE[acc.healthStatus];
                  return (
                    <div
                      key={acc.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${SMM_PLATFORM_BADGE_STYLE[acc.platform]}`}
                        >
                          <SmmPlatformGlyph platform={acc.platform} className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {acc.profile.displayName || acc.label}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {SMM_PLATFORM_META[acc.platform].name}
                            {acc.profile.username ? ` · ${acc.profile.username}` : ''}
                            {' · '}Last sync: {acc.lastSyncedAt ? formatShortTime(acc.lastSyncedAt) : 'Not Available'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 text-[11px] font-medium border rounded ${hb.cls}`}>
                          {hb.label}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          Followers: {formatRealNumber(acc.metrics.followers)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4 Activity Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recent Messages */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <MessageSquare className="w-4 h-4 text-blue-600" />
                  <span>Recent Messages</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToInbox}
                  className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
                >
                  Open Inbox
                </button>
              </div>
              {(overview?.recentMessages ?? []).length === 0 ? (
                <div className="p-6 text-xs text-slate-500 text-center">
                  No incoming messages yet. Connect a channel in Unified Inbox to receive real messages.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview!.recentMessages.map((conv) => (
                    <div key={conv.id} className="px-5 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {conv.senderName}
                          <span className="ml-1.5 font-normal text-slate-400 capitalize">
                            ({conv.platform})
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono shrink-0">
                          {formatShortTime(conv.lastMessageAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate">{conv.lastMessageText}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Comments */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <MessageSquareText className="w-4 h-4 text-blue-600" />
                  <span>Recent Comments</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-500">
                    {overview?.commentsAvailable ? 'Official API Synced' : 'Not Available'}
                  </span>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('comments')}
                      className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
                    >
                      Open Comments
                    </button>
                  )}
                </div>
              </div>
              {(overview?.recentComments ?? []).length === 0 ? (
                <div className="p-6 text-xs text-slate-500 text-center">
                  {overview?.commentsAvailable
                    ? 'No comments returned by official API for synced accounts.'
                    : 'Not Available — sync an authorized Facebook Page, Instagram Business, or YouTube channel with comment-read permissions.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview!.recentComments.map((c) => (
                    <div key={c.id} className="px-5 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {c.authorName}
                          <span className="ml-1.5 font-normal text-slate-400">
                            ({SMM_PLATFORM_META[c.platform].shortName})
                          </span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 text-[10px] rounded border shrink-0 ${
                            c.replied
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {c.replied ? 'Replied' : 'Unreplied'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{c.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Upcoming Scheduled Posts */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <CalendarClock className="w-4 h-4 text-blue-600" />
                  <span>Upcoming Scheduled Posts</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToCustomPosts}
                  className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
                >
                  Open Custom Posts
                </button>
              </div>
              {(overview?.upcomingScheduledPosts ?? []).length === 0 ? (
                <div className="p-6 text-xs text-slate-500 text-center">
                  No upcoming scheduled posts in your queue.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview!.upcomingScheduledPosts.map((post) => (
                    <div key={post.id} className="px-5 py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {post.title || post.caption.slice(0, 60)}
                        </span>
                        <span className="text-[11px] font-mono text-blue-700 shrink-0">
                          {formatShortTime(post.scheduledAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {post.targetConnectionIds.length} target account(s)
                        {post.mediaType !== 'none' ? ` · ${post.mediaType}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Activities */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Activity className="w-4 h-4 text-blue-600" />
                  <span>Recent Activities ({activeRangeMeta.label})</span>
                </div>
              </div>
              {(overview?.recentActivities ?? []).length === 0 ? (
                <div className="p-6 text-xs text-slate-500 text-center">
                  No recorded activity in the selected timeframe.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {overview!.recentActivities.map((log) => (
                    <div key={log.id} className="px-5 py-3 flex items-start gap-2.5">
                      {log.status === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : log.status === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-slate-700 break-words">{log.message}</p>
                        <span className="text-[11px] text-slate-400 font-mono">
                          {formatShortTime(log.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

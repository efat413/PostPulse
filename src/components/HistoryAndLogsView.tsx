import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import { api, ApiError, formatShortTime } from '../lib/api';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ActivityLog,
  type PlatformId,
  type PostRecord,
  type PostStatus,
  type RemoteDeletePlatformResult,
} from '../types';

function escapeCsvCell(rawValue: unknown): string {
  const str = String(rawValue ?? '');
  const trimmedLeading = str.replace(/^[\s\uFEFF\xA0]+/, '');
  const formulaSafe =
    /^[=+\-@\t\r]/.test(str) || /^[=+\-@\t\r]/.test(trimmedLeading) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function StatusLabel({ status }: { status: PostStatus }) {
  if (status === 'published') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Published</span>
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>Partial</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Failed</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
      <Clock className="w-3.5 h-3.5" />
      <span>Draft</span>
    </span>
  );
}

export function PostHistoryView({
  token,
  posts,
  onSelectPost,
  onRefresh,
}: {
  token: string;
  posts: PostRecord[];
  onSelectPost: (post: PostRecord) => void;
  onRefresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | PostStatus>('all');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<{
    ok: boolean;
    summary: string;
    results: RemoteDeletePlatformResult[];
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return posts.filter((p) => {
      if (filter !== 'all' && p.status !== filter) return false;
      if (q && !p.topic.toLowerCase().includes(q) && !p.niche.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [posts, filter, query]);

  const analytics = useMemo(() => {
    let published = 0;
    let partial = 0;
    let draft = 0;
    let failed = 0;
    let manualCount = 0;
    let scheduledCount = 0;
    let totalSuccess = 0;
    let totalAttempts = 0;
    const perPlatform = new Map<PlatformId, { success: number; failed: number }>();

    for (const post of posts) {
      if (post.status === 'published') published += 1;
      else if (post.status === 'partial') partial += 1;
      else if (post.status === 'failed') failed += 1;
      else draft += 1;

      if (post.sourceMode === 'scheduled') scheduledCount += 1;
      else manualCount += 1;

      for (const res of post.publishResults ?? []) {
        if (res.status === 'skipped') continue;
        totalAttempts += 1;
        const entry = perPlatform.get(res.platform) ?? { success: 0, failed: 0 };
        if (res.status === 'success') {
          totalSuccess += 1;
          entry.success += 1;
        } else {
          entry.failed += 1;
        }
        perPlatform.set(res.platform, entry);
      }
    }

    const platformStats = ALL_PLATFORMS.filter((p) => perPlatform.has(p)).map((p) => ({
      platform: p,
      ...perPlatform.get(p)!,
    }));

    const successRate =
      totalAttempts > 0 ? Math.round((totalSuccess / totalAttempts) * 100) : null;

    return {
      total: posts.length,
      published,
      partial,
      draft,
      failed,
      manualCount,
      scheduledCount,
      totalSuccess,
      totalAttempts,
      successRate,
      platformStats,
    };
  }, [posts]);

  function handleExportCsv() {
    if (filtered.length === 0) return;
    const headers = [
      'Date',
      'Topic',
      'Niche',
      'Mode',
      'Status',
      'Sources Count',
      'Blog URL',
      'Published Links',
    ];
    const rows = filtered.map((post) => {
      const linksSummary = (post.publishResults ?? [])
        .map(
          (r) =>
            `${PLATFORM_META[r.platform]?.shortName ?? r.platform}: ${r.status}${
              r.remoteUrl ? ` (${r.remoteUrl})` : ''
            }`
        )
        .join(' | ');
      return [
        post.createdAt,
        post.topic,
        post.niche,
        post.sourceMode,
        post.status,
        post.sources?.length ?? 0,
        post.content?.blogPostUrl ?? '',
        linksSummary,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `postpulse-history-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleDelete(post: PostRecord, deleteRemote: boolean) {
    setDeleteError(null);
    setDeleteNotice(null);
    setDeletingId(post.id);
    try {
      const res = await api.deletePost(token, post.id, { deleteRemote });
      setConfirmDeleteId(null);
      await onRefresh();
      if (deleteRemote) {
        const remoteResults = res.remoteResults ?? [];
        const deletedCount = remoteResults.filter(
          (r) => r.status === 'deleted' || r.status === 'already_deleted'
        ).length;
        const unresolvedCount = remoteResults.filter(
          (r) => r.status === 'failed' || r.status === 'unsupported'
        ).length;
        setDeleteNotice({
          ok: unresolvedCount === 0,
          summary: res.deletedFromDb
            ? `Deleted "${post.topic}" from ${deletedCount} live platform(s) and PostPulse history.`
            : `Deleted ${deletedCount} live platform post(s) for "${post.topic}". Kept history record because ${unresolvedCount} platform(s) could not be deleted automatically (see details below or click History Only).`,
          results: remoteResults,
        });
      }
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Unable to delete post.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6 min-w-0">
      {posts.length > 0 && (
        <div className="space-y-4">
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px">
            <div className="bg-white p-4 min-w-0">
              <div className="text-xs font-medium text-slate-500">Total Stories</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {analytics.total}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {analytics.manualCount} manual · {analytics.scheduledCount} scheduled
              </div>
            </div>
            <div className="bg-white p-4 min-w-0">
              <div className="text-xs font-medium text-slate-500">Published / Partial</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
                {analytics.published + analytics.partial}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {analytics.draft} draft · {analytics.failed} failed
              </div>
            </div>
            <div className="bg-white p-4 min-w-0">
              <div className="text-xs font-medium text-slate-500">Live Channel Dispatches</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {analytics.totalSuccess}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                across {analytics.totalAttempts} total attempts
              </div>
            </div>
            <div className="bg-white p-4 min-w-0">
              <div className="text-xs font-medium text-slate-500">Channel Success Rate</div>
              <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {analytics.successRate !== null ? `${analytics.successRate}%` : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {analytics.platformStats.length} active channels tracked
              </div>
            </div>
          </div>

          {analytics.platformStats.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
                <span>Per-Platform Dispatch Breakdown</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {analytics.platformStats.map((item) => (
                  <div
                    key={item.platform}
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">
                      {PLATFORM_META[item.platform]?.shortName ?? item.platform}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      <span className="text-emerald-700 font-semibold">{item.success}</span>
                      {item.failed > 0 && (
                        <span className="text-red-600 ml-1">/ {item.failed} err</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
          {(['all', 'published', 'draft', 'partial', 'failed'] as const).map((statusKey) => (
            <button
              key={statusKey}
              type="button"
              onClick={() => setFilter(statusKey)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                filter === statusKey
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {statusKey}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by topic or niche..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>
      </div>

      {deleteError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
          <span className="break-words">{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="text-xs font-medium text-red-700 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {deleteNotice && (
        <div
          className={`p-3.5 border rounded-lg text-xs space-y-2 ${
            deleteNotice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <span className="font-medium break-words">{deleteNotice.summary}</span>
            <button
              type="button"
              onClick={() => setDeleteNotice(null)}
              className="text-[11px] font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
          {deleteNotice.results.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {deleteNotice.results.map((r, i) => (
                <span
                  key={`${r.platform}-${i}`}
                  title={r.message}
                  className={`px-2 py-0.5 rounded border text-[11px] ${
                    r.status === 'deleted' || r.status === 'already_deleted'
                      ? 'bg-white border-emerald-300 text-emerald-800'
                      : r.status === 'unsupported' || r.status === 'skipped'
                        ? 'bg-white border-amber-300 text-amber-800'
                        : 'bg-white border-red-300 text-red-700'
                  }`}
                >
                  {PLATFORM_META[r.platform]?.shortName ?? r.platform}: {r.message}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <FileText className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2.5 text-sm font-medium text-slate-900">No matching posts</p>
            <p className="mt-1 text-xs text-slate-500">
              Generate a story in Research &amp; Studio or trigger an automation rule.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((post) => {
                const publishedCount = (post.publishResults ?? []).filter(
                  (r) => r.status === 'success'
                ).length;
                const isConfirming = confirmDeleteId === post.id;
                const isBusy = deletingId === post.id;
                return (
                  <div key={post.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-sm text-slate-900 break-words min-w-0">
                        {post.topic}
                      </div>
                      <div className="shrink-0">
                        <StatusLabel status={post.status} />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span>{post.niche}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.sources?.length ?? 0} sources</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{post.sourceMode}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatShortTime(post.createdAt)}</span>
                    </div>
                    <div className="text-xs text-slate-600 break-words">
                      {(post.publishResults?.length ?? 0) === 0
                        ? 'Not dispatched'
                        : post.publishResults
                            .map(
                              (r) =>
                                `${PLATFORM_META[r.platform]?.shortName ?? r.platform} (${r.status})`
                            )
                            .join(' · ')}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectPost(post)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors"
                      >
                        Open
                      </button>
                      {isConfirming ? (
                        <>
                          {publishedCount > 0 ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(post, true)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1"
                              >
                                {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>Live Social + History</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(post, false)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg"
                              >
                                History Only
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(post, false)}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1"
                            >
                              {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>Confirm</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(post.id)}
                          aria-label={`Delete ${post.topic}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-40 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Topic &amp; Niche</th>
                    <th className="py-3 px-4">Mode</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Channels</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filtered.map((post) => {
                    const publishedCount = (post.publishResults ?? []).filter(
                      (r) => r.status === 'success'
                    ).length;
                    const isConfirming = confirmDeleteId === post.id;
                    const isBusy = deletingId === post.id;
                    return (
                      <tr key={post.id} className="hover:bg-slate-50">
                        <td className="py-3.5 px-4 max-w-md">
                          <div className="font-medium text-slate-900 break-words">{post.topic}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {post.niche} · {post.sources?.length ?? 0} sources
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 capitalize whitespace-nowrap">
                          {post.sourceMode}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusLabel status={post.status} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs break-words">
                          {(post.publishResults?.length ?? 0) === 0
                            ? 'Not dispatched'
                            : post.publishResults
                                .map(
                                  (r) =>
                                    `${PLATFORM_META[r.platform]?.shortName ?? r.platform} (${r.status})`
                                )
                                .join(' · ')}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                          {formatShortTime(post.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectPost(post)}
                              className="px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors"
                            >
                              Open
                            </button>
                            {isConfirming ? (
                              <>
                                {publishedCount > 0 ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleDelete(post, true)}
                                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1"
                                    >
                                      {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                      <span>Live Social + History</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleDelete(post, false)}
                                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 rounded-lg"
                                    >
                                      History Only
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDelete(post, false)}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1"
                                  >
                                    {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                    <span>Confirm</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(post.id)}
                                aria-label={`Delete ${post.topic}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-40 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function ActivityLogsView({ logs }: { logs: ActivityLog[] }) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'warning' | 'error'>('all');

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return logs;
    return logs.filter((l) => l.status === statusFilter);
  }, [logs, statusFilter]);

  return (
    <div className="space-y-6 min-w-0">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
          {(['all', 'success', 'warning', 'error'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {key}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          {filtered.length} recorded events
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 sm:p-12 text-center">
            <Clock className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2.5 text-sm font-medium text-slate-900">No logs recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Research calls, publishing attempts, scheduler runs, and API rate limits appear here.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-200 text-xs">
              {filtered.map((log) => (
                <div key={log.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {log.status === 'success' ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Success</span>
                      </span>
                    ) : log.status === 'warning' ? (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Warning</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-medium text-red-700">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Error</span>
                      </span>
                    )}
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatShortTime(log.createdAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                    <span className="capitalize text-slate-800 font-medium">
                      {log.type.replace('_', ' ')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{log.platform}</span>
                    {log.httpStatus && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          HTTP {log.httpStatus}
                          {typeof log.rateLimitRemaining === 'number'
                            ? ` · rem ${log.rateLimitRemaining}`
                            : ''}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-slate-700 break-words leading-relaxed">{log.message}</div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Target</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-4 text-right">HTTP / Quota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatShortTime(log.createdAt)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {log.status === 'success' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Success</span>
                          </span>
                        ) : log.status === 'warning' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Warning</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>Error</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 capitalize whitespace-nowrap">
                        {log.type.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 capitalize whitespace-nowrap">
                        {log.platform}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 max-w-lg break-words">
                        {log.message}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-500 whitespace-nowrap">
                        {log.httpStatus ? `HTTP ${log.httpStatus}` : '—'}
                        {typeof log.rateLimitRemaining === 'number'
                          ? ` · rem ${log.rateLimitRemaining}`
                          : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

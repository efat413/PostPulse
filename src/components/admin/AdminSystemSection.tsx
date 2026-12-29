import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import { api, ApiError, formatShortTime, safeExternalHref } from '../../lib/api';
import {
  PLATFORM_META,
  type AdminBackendOverview,
  type RemoteDeletePlatformResult,
  type SystemKeyPingItem,
} from '../../types';
import { PingLatencyChart } from './AdminCharts';
import { AdminIntegrationKeysCard } from './AdminIntegrationKeysCard';

export type SystemSubView = 'database' | 'runtime' | 'routes';
type TableName = 'posts' | 'users' | 'connections' | 'schedules' | 'logs';

interface AdminSystemSectionProps {
  overview: AdminBackendOverview;
  adminToken: string | null;
  subView?: SystemSubView;
  onSubViewChange?: (subView: SystemSubView) => void;
  pingScope: 'all' | 'gemini' | null;
  pingItems: SystemKeyPingItem[] | null;
  pingCheckedAt: string | null;
  pingError: string | null;
  onPingKeys: (scope: 'all' | 'gemini') => void;
  onRefreshOverview?: () => Promise<void>;
}

export function AdminSystemSection({
  overview,
  adminToken,
  subView: controlledSubView,
  onSubViewChange,
  pingScope,
  pingItems,
  pingCheckedAt,
  pingError,
  onPingKeys,
  onRefreshOverview,
}: AdminSystemSectionProps) {
  const [internalSubView, setInternalSubView] = useState<SystemSubView>('database');
  const subView = controlledSubView ?? internalSubView;
  const setSubView = onSubViewChange ?? setInternalSubView;
  const [selectedTable, setSelectedTable] = useState<TableName>('posts');
  const [tableSearch, setTableSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [postDeleteNotice, setPostDeleteNotice] = useState<{
    ok: boolean;
    summary: string;
    results: RemoteDeletePlatformResult[];
  } | null>(null);

  async function handleAdminDeletePost(postId: string, topic: string, deleteRemote: boolean) {
    if (!adminToken) return;
    setDeletingPostId(postId);
    setPostDeleteNotice(null);
    try {
      const res = await api.deleteAdminPost(adminToken, postId, { deleteRemote });
      setConfirmDeleteId(null);
      if (onRefreshOverview) {
        await onRefreshOverview();
      }
      const deletedCount = res.remoteResults.filter(
        (r) => r.status === 'deleted' || r.status === 'already_deleted'
      ).length;
      const unresolvedCount = res.remoteResults.filter(
        (r) => r.status === 'failed' || r.status === 'unsupported'
      ).length;
      const summary = deleteRemote
        ? res.deletedFromDb
          ? `Deleted "${topic}" from ${deletedCount} live platform(s) and PostPulse database.`
          : `Removed ${deletedCount} live platform post(s) for "${topic}". Kept database record because ${unresolvedCount} platform(s) could not be deleted automatically (see details below or click DB Only to remove record).`
        : `Deleted "${topic}" from PostPulse database.`;
      setPostDeleteNotice({
        ok: unresolvedCount === 0,
        summary,
        results: res.remoteResults,
      });
    } catch (err) {
      setPostDeleteNotice({
        ok: false,
        summary: err instanceof ApiError ? err.message : 'Unable to delete post.',
        results: [],
      });
    } finally {
      setDeletingPostId(null);
    }
  }

  const q = tableSearch.trim().toLowerCase();
  const db = overview.runtime.database;

  const filteredPosts = useMemo(
    () =>
      overview.tables.posts.filter(
        (p) =>
          !q ||
          p.topic.toLowerCase().includes(q) ||
          p.niche.toLowerCase().includes(q) ||
          p.status.toLowerCase().includes(q)
      ),
    [overview.tables.posts, q]
  );

  const filteredUsers = useMemo(
    () =>
      overview.tables.users.filter(
        (u) =>
          !q ||
          u.email.toLowerCase().includes(q) ||
          u.displayName.toLowerCase().includes(q) ||
          u.approvalStatus.toLowerCase().includes(q)
      ),
    [overview.tables.users, q]
  );

  const filteredConnections = useMemo(
    () =>
      overview.tables.connections.filter(
        (c) =>
          !q ||
          c.platform.toLowerCase().includes(q) ||
          c.accountLabel.toLowerCase().includes(q) ||
          c.userId.toLowerCase().includes(q)
      ),
    [overview.tables.connections, q]
  );

  const filteredSchedules = useMemo(
    () =>
      overview.tables.schedules.filter(
        (s) => !q || s.name.toLowerCase().includes(q) || s.niche.toLowerCase().includes(q)
      ),
    [overview.tables.schedules, q]
  );

  const filteredLogs = useMemo(
    () =>
      overview.tables.logs.filter(
        (l) =>
          !q ||
          l.message.toLowerCase().includes(q) ||
          l.platform.toLowerCase().includes(q) ||
          l.type.toLowerCase().includes(q)
      ),
    [overview.tables.logs, q]
  );

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-full sm:w-fit max-w-full">
          {(
            [
              { id: 'database', label: 'Data Explorer' },
              { id: 'runtime', label: 'Environment & Secrets' },
              { id: 'routes', label: 'API Endpoints' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubView(item.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subView === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-slate-500 break-words">
          Sanitized view · user passwords and sensitive tokens hidden
        </span>
      </div>

      {subView === 'database' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit max-w-full">
              {(['posts', 'users', 'connections', 'schedules', 'logs'] as const).map((tbl) => (
                <button
                  key={tbl}
                  type="button"
                  onClick={() => setSelectedTable(tbl)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap font-mono tabular-nums ${
                    selectedTable === tbl
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tbl} ({overview.counts[tbl]})
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder={`Filter ${selectedTable}...`}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {selectedTable === 'posts' && postDeleteNotice && (
            <div
              className={`mx-4 sm:mx-6 mt-4 p-3.5 rounded-lg border text-xs space-y-2 ${
                postDeleteNotice.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="font-medium break-words">{postDeleteNotice.summary}</span>
                <button
                  type="button"
                  onClick={() => setPostDeleteNotice(null)}
                  className="text-[11px] font-semibold underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
              {postDeleteNotice.results.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {postDeleteNotice.results.map((r, i) => (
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

          {/* Mobile Card Layouts */}
          <div className="md:hidden divide-y divide-slate-200 text-xs">
            {selectedTable === 'users' &&
              (filteredUsers.length === 0 ? (
                <div className="py-8 px-4 text-center text-slate-500">No matching user records.</div>
              ) : (
                filteredUsers.map((u) => (
                  <div key={u.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 break-words">{u.displayName}</span>
                      <span className="capitalize font-medium text-slate-700 shrink-0">
                        {u.approvalStatus}
                      </span>
                    </div>
                    <div className="font-mono text-slate-600 break-all">{u.email}</div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 font-mono">
                      <span>{u.role ?? 'member'}</span>
                      <span>·</span>
                      <span className="break-all">{u.id}</span>
                      <span>·</span>
                      <span>{formatShortTime(u.createdAt)}</span>
                    </div>
                  </div>
                ))
              ))}

            {selectedTable === 'connections' &&
              (filteredConnections.length === 0 ? (
                <div className="py-8 px-4 text-center text-slate-500">
                  No matching connections found.
                </div>
              ) : (
                filteredConnections.map((c) => (
                  <div key={c.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold capitalize text-slate-900">
                        {c.platform} (#{c.priority})
                      </span>
                      <span className="text-slate-700 shrink-0">
                        {c.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                    <div className="text-slate-800 break-words">{c.accountLabel}</div>
                    <div className="font-mono text-slate-500 break-all">
                      {c.maskedHint} · User: {c.userId}
                    </div>
                  </div>
                ))
              ))}

            {selectedTable === 'posts' &&
              (filteredPosts.length === 0 ? (
                <div className="py-8 px-4 text-center text-slate-500">No matching posts found.</div>
              ) : (
                filteredPosts.map((p) => {
                  const liveChannels = p.publishedChannels ?? [];
                  const isConfirming = confirmDeleteId === p.id;
                  const isBusy = deletingPostId === p.id;
                  return (
                    <div key={p.id} className="p-4 space-y-2">
                      <div className="font-medium text-slate-900 break-words">{p.topic}</div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                        <span>{p.niche}</span>
                        <span>·</span>
                        <span className="capitalize text-slate-700">{p.status}</span>
                        <span>·</span>
                        <span className="font-mono">{p.sourcesCount} sources</span>
                        <span>·</span>
                        <span className="font-mono">{formatShortTime(p.createdAt)}</span>
                      </div>
                      {liveChannels.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {liveChannels.map((ch, idx) => {
                            const href = ch.remoteUrl ? safeExternalHref(ch.remoteUrl) : null;
                            const label = PLATFORM_META[ch.platform]?.shortName ?? ch.platform;
                            return href ? (
                              <a
                                key={`${ch.platform}-${idx}`}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-[11px]"
                              >
                                <span>{label}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            ) : (
                              <span
                                key={`${ch.platform}-${idx}`}
                                className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]"
                              >
                                {label}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                        {isConfirming ? (
                          <>
                            {liveChannels.length > 0 && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAdminDeletePost(p.id, p.topic, true)}
                                className="px-2.5 py-1 text-[11px] font-medium bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-md inline-flex items-center gap-1"
                              >
                                {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>Live Social + DB</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAdminDeletePost(p.id, p.topic, false)}
                              className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-md"
                            >
                              {liveChannels.length > 0 ? 'DB Only' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(deletingPostId)}
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 border border-red-200 rounded-md inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ))}

            {selectedTable === 'schedules' &&
              (filteredSchedules.length === 0 ? (
                <div className="py-8 px-4 text-center text-slate-500">
                  No matching schedules found.
                </div>
              ) : (
                filteredSchedules.map((s) => (
                  <div key={s.id} className="p-4 space-y-1.5">
                    <div className="font-medium text-slate-900 break-words">{s.name}</div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
                      <span>{s.niche}</span>
                      <span>·</span>
                      <span className="font-mono">{s.postsPerDay}/day</span>
                      <span>·</span>
                      <span className="font-mono">{s.totalRuns} runs</span>
                      <span>·</span>
                      <span className="font-mono">Next {formatShortTime(s.nextRunAt)}</span>
                    </div>
                  </div>
                ))
              ))}

            {selectedTable === 'logs' &&
              (filteredLogs.length === 0 ? (
                <div className="py-8 px-4 text-center text-slate-500">
                  No matching activity logs found.
                </div>
              ) : (
                filteredLogs.map((l) => (
                  <div key={l.id} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                      <span className="capitalize font-medium text-slate-800">
                        {l.type} · {l.platform}
                      </span>
                      <span className="font-mono">{formatShortTime(l.createdAt)}</span>
                    </div>
                    <div className="text-slate-700 break-words">{l.message}</div>
                  </div>
                ))
              ))}
          </div>

          {/* Desktop Tables */}
          <div className="hidden md:block overflow-x-auto">
            {selectedTable === 'users' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">User ID</th>
                    <th className="py-2.5 px-4 font-medium">Email</th>
                    <th className="py-2.5 px-4 font-medium">Display Name</th>
                    <th className="py-2.5 px-4 font-medium">Role</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No matching user records.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-slate-700">{u.id}</td>
                        <td className="py-2.5 px-4 text-slate-900">{u.email}</td>
                        <td className="py-2.5 px-4 text-slate-700">{u.displayName}</td>
                        <td className="py-2.5 px-4 capitalize text-slate-600">
                          {u.role ?? 'member'}
                        </td>
                        <td className="py-2.5 px-4 capitalize font-medium text-slate-700">
                          {u.approvalStatus}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                          {formatShortTime(u.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {selectedTable === 'connections' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Platform</th>
                    <th className="py-2.5 px-4 font-medium">Priority</th>
                    <th className="py-2.5 px-4 font-medium">Account Label</th>
                    <th className="py-2.5 px-4 font-medium">User ID</th>
                    <th className="py-2.5 px-4 font-medium">Masked Secret</th>
                    <th className="py-2.5 px-4 font-medium">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredConnections.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No matching connections found.
                      </td>
                    </tr>
                  ) : (
                    filteredConnections.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium capitalize text-slate-900">
                          {c.platform}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-700">#{c.priority}</td>
                        <td className="py-2.5 px-4 text-slate-700">{c.accountLabel}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-500">{c.userId}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-700">{c.maskedHint}</td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {c.enabled ? 'Enabled' : 'Disabled'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {selectedTable === 'posts' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Topic</th>
                    <th className="py-2.5 px-4 font-medium">Niche</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Live Channels</th>
                    <th className="py-2.5 px-4 font-medium">Created</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredPosts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No matching posts found.
                      </td>
                    </tr>
                  ) : (
                    filteredPosts.map((p) => {
                      const liveChannels = p.publishedChannels ?? [];
                      const isConfirming = confirmDeleteId === p.id;
                      const isBusy = deletingPostId === p.id;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-medium text-slate-900 max-w-xs truncate">
                            {p.topic}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{p.niche}</td>
                          <td className="py-2.5 px-4 capitalize text-slate-700">{p.status}</td>
                          <td className="py-2.5 px-4">
                            {liveChannels.length === 0 ? (
                              <span className="text-slate-400">Draft / None</span>
                            ) : (
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {liveChannels.map((ch, idx) => {
                                  const href = ch.remoteUrl ? safeExternalHref(ch.remoteUrl) : null;
                                  const label = PLATFORM_META[ch.platform]?.shortName ?? ch.platform;
                                  return href ? (
                                    <a
                                      key={`${ch.platform}-${idx}`}
                                      href={href}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-[11px]"
                                    >
                                      <span>{label}</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  ) : (
                                    <span
                                      key={`${ch.platform}-${idx}`}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px]"
                                    >
                                      {label}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {formatShortTime(p.createdAt)}
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            {isConfirming ? (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {liveChannels.length > 0 && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleAdminDeletePost(p.id, p.topic, true)}
                                    className="px-2.5 py-1 text-[11px] font-medium bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-md inline-flex items-center gap-1"
                                  >
                                    {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                                    <span>Live Social + DB</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleAdminDeletePost(p.id, p.topic, false)}
                                  className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-md"
                                >
                                  {liveChannels.length > 0 ? 'DB Only' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(deletingPostId)}
                                onClick={() => setConfirmDeleteId(p.id)}
                                aria-label={`Delete ${p.topic}`}
                                className="px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 border border-red-200 rounded-md inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}

            {selectedTable === 'schedules' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Rule Name</th>
                    <th className="py-2.5 px-4 font-medium">Niche</th>
                    <th className="py-2.5 px-4 font-medium">Cadence</th>
                    <th className="py-2.5 px-4 font-medium">Runs</th>
                    <th className="py-2.5 px-4 font-medium">Next Run</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredSchedules.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No matching schedules found.
                      </td>
                    </tr>
                  ) : (
                    filteredSchedules.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{s.niche}</td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                          {s.postsPerDay}/day
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                          {s.totalRuns}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                          {formatShortTime(s.nextRunAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {selectedTable === 'logs' && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-medium">Time</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Target</th>
                    <th className="py-2.5 px-4 font-medium">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        No matching activity logs found.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatShortTime(l.createdAt)}
                        </td>
                        <td className="py-2.5 px-4 capitalize text-slate-700">{l.type}</td>
                        <td className="py-2.5 px-4 capitalize text-slate-700">{l.platform}</td>
                        <td className="py-2.5 px-4 text-slate-700">{l.message}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {subView === 'runtime' && (
        <div className="grid md:grid-cols-2 gap-6">
          {/* Live API Key & D1 Ping Diagnostics Card */}
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Live API Key &amp; Cloudflare D1 Ping Test</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  Verify live connectivity and response latency for Cloudflare D1, Gemini API keys,
                  and stock photo APIs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={pingScope !== null || !adminToken}
                  onClick={() => onPingKeys('gemini')}
                  className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <KeyRound className={`w-3.5 h-3.5 ${pingScope === 'gemini' ? 'animate-pulse' : ''}`} />
                  <span>{pingScope === 'gemini' ? 'Testing Gemini...' : 'Ping Gemini API'}</span>
                </button>
                <button
                  type="button"
                  disabled={pingScope !== null || !adminToken}
                  onClick={() => onPingKeys('all')}
                  className="px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Activity className={`w-3.5 h-3.5 ${pingScope === 'all' ? 'animate-pulse' : ''}`} />
                  <span>{pingScope === 'all' ? 'Pinging Keys...' : 'Run Full Ping Test'}</span>
                </button>
              </div>
            </div>

            {pingError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                {pingError}
              </div>
            )}

            {pingItems && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                {pingCheckedAt && (
                  <div className="text-[11px] font-mono text-slate-500">
                    Last checked: {formatShortTime(pingCheckedAt)}
                  </div>
                )}
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {pingItems.map((item) => (
                    <div
                      key={item.id}
                      className={`p-3 rounded-lg border text-xs space-y-1 min-w-0 ${
                        item.ok
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : item.configured
                            ? 'bg-red-50/70 border-red-200 text-red-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold break-words">{item.label}</span>
                        <span className="font-mono text-[11px] shrink-0 tabular-nums">
                          {item.ok
                            ? `OK · ${item.latencyMs}ms`
                            : item.configured
                              ? `FAIL${item.httpStatus ? ` · HTTP ${item.httpStatus}` : ''}`
                              : 'Unset'}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed break-words opacity-90">
                        {item.message}
                      </p>
                    </div>
                  ))}
                </div>
                <PingLatencyChart items={pingItems} />
              </div>
            )}
          </div>

          <AdminIntegrationKeysCard adminToken={adminToken} onUpdated={onRefreshOverview} />

          {/* Cloudflare D1 Database Status Card */}
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-blue-600 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Cloudflare D1 Database (Exclusive Persistence)
                </h3>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-medium ${
                  db?.connected
                    ? 'text-emerald-700'
                    : db?.configured
                      ? 'text-red-700'
                      : 'text-amber-700'
                }`}
              >
                {db?.connected ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Connected to Cloudflare D1</span>
                  </>
                ) : db?.configured ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>D1 Connection Error</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>D1 Not Configured (Set D1 Secrets)</span>
                  </>
                )}
              </span>
            </div>

            <dl className="divide-y divide-slate-200 text-xs border-t border-slate-200">
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">CLOUDFLARE_D1_DATABASE_NAME</dt>
                <dd className="font-mono text-slate-900 break-all">
                  {db?.databaseName || 'Not set'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Resolved D1 Database ID</dt>
                <dd className="font-mono text-slate-900 break-all">
                  {db?.databaseIdHint || 'Pending D1 configuration'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Storage Mode</dt>
                <dd className="font-mono text-slate-900">
                  {db?.mode === 'cloudflare-d1'
                    ? db?.transport === 'binding'
                      ? 'cloudflare-d1 (Native Worker D1 Binding)'
                      : 'cloudflare-d1 (HTTP SQL API)'
                    : 'unconfigured (D1 binding or secrets required)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Last D1 Sync</dt>
                <dd className="font-mono text-slate-900">
                  {db?.lastSyncedAt ? formatShortTime(db.lastSyncedAt) : 'Not yet synced'}
                </dd>
              </div>
              {db?.lastError && (
                <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                  <dt className="text-red-600 font-medium">Last D1 Error</dt>
                  <dd className="font-mono text-red-700 break-words">{db.lastError}</dd>
                </div>
              )}
            </dl>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3 min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">Server &amp; Security Spec</h3>
            <dl className="divide-y divide-slate-200 text-xs">
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Node.js Runtime</dt>
                <dd className="font-mono text-slate-900">{overview.runtime.nodeVersion}</dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Server Uptime</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {(() => {
                    const total = Math.max(0, overview.runtime.uptimeSeconds || 0);
                    const hrs = Math.floor(total / 3600);
                    const mins = Math.floor((total % 3600) / 60);
                    const secs = total % 60;
                    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
                    if (mins > 0) return `${mins}m ${secs}s`;
                    return `${secs}s`;
                  })()}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Password Hashing</dt>
                <dd className="font-mono text-slate-900 break-words">
                  {overview.runtime.passwordHashing}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Session Tokens</dt>
                <dd className="font-mono text-slate-900 break-words">
                  {overview.runtime.sessionSigning}
                </dd>
              </div>
            </dl>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3 min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">Environment Secret Readiness</h3>
            <dl className="divide-y divide-slate-200 text-xs">
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">Gemini Failover Key Pool</dt>
                <dd
                  className={`font-mono font-medium ${
                    overview.runtime.envStatus.geminiApiKey ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {overview.runtime.geminiKeySlotsConfigured > 0
                    ? `${overview.runtime.geminiKeySlotsConfigured} key slot(s) active`
                    : 'Missing (configure in Secrets)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">ENCRYPTION_KEY</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.encryptionKeyMode}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">SESSION_SECRET</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.sessionSecretMode}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">CRON_SECRET</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.cronSecretConfigured
                    ? 'configured'
                    : 'unset (optional)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">PIXABAY_API_KEY</dt>
                <dd
                  className={`font-mono ${
                    overview.runtime.envStatus.pixabayApiKeyConfigured
                      ? 'text-emerald-700 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {overview.runtime.envStatus.pixabayApiKeyConfigured
                    ? 'configured'
                    : 'unset (optional)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">PEXELS_API_KEY</dt>
                <dd
                  className={`font-mono ${
                    overview.runtime.envStatus.pexelsApiKeyConfigured
                      ? 'text-emerald-700 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {overview.runtime.envStatus.pexelsApiKeyConfigured
                    ? 'configured'
                    : 'unset (optional)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">GOOGLE_CLIENT_ID &amp; SECRET (Blogger OAuth)</dt>
                <dd
                  className={`font-mono ${
                    overview.runtime.envStatus.googleOAuthConfigured
                      ? 'text-emerald-700 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {overview.runtime.envStatus.googleOAuthConfigured
                    ? 'configured (Continue with Google active)'
                    : 'unset (Manual Blog ID + Token still active)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">RESEND_API_KEY &amp; RESEND_FROM_EMAIL (Member Reset)</dt>
                <dd
                  className={`font-mono ${
                    overview.runtime.envStatus.emailResetConfigured
                      ? 'text-emerald-700 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {overview.runtime.envStatus.emailResetConfigured
                    ? 'configured (Member password reset emails active)'
                    : 'unset (Member email reset inactive)'}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                <dt className="text-slate-500">ADMIN_EMAIL &amp; ADMIN_PASSCODE</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.adminPasscodeMode}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {subView === 'routes' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Registered Backend API Endpoints ({overview.routes.length})
            </h3>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-200 text-xs">
            {overview.routes.map((r) => (
              <div key={`${r.method}-${r.path}`} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-blue-700">{r.method}</span>
                  <span className="font-mono text-slate-900 break-all">{r.path}</span>
                </div>
                <div className="text-slate-700 font-medium">{r.auth}</div>
                <div className="text-slate-600 break-words">{r.purpose}</div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Method</th>
                  <th className="py-2.5 px-4 font-medium">Route</th>
                  <th className="py-2.5 px-4 font-medium">Authorization</th>
                  <th className="py-2.5 px-4 font-medium">Responsibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {overview.routes.map((r) => (
                  <tr key={`${r.method}-${r.path}`} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-blue-700">{r.method}</td>
                    <td className="py-3 px-4 font-mono text-slate-900">{r.path}</td>
                    <td className="py-3 px-4 text-slate-700">{r.auth}</td>
                    <td className="py-3 px-4 text-slate-600">{r.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Search,
  Trash2,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import {
  PLATFORM_META,
  type ActivityLog,
  type PostRecord,
  type PostStatus,
} from '../types';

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

  async function handleDelete(postId: string) {
    await api.deletePost(token, postId);
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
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

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by topic or niche..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2.5 text-sm font-medium text-slate-900">No matching posts</p>
            <p className="mt-1 text-xs text-slate-500">
              Generate a story in Research &amp; Studio or trigger an automation rule.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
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
                {filtered.map((post) => (
                  <tr key={post.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 max-w-md">
                      <div className="font-medium text-slate-900 truncate">{post.topic}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {post.niche} · {post.sources.length} sources
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 capitalize whitespace-nowrap">
                      {post.sourceMode}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusLabel status={post.status} />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {post.publishResults.length === 0
                        ? 'Not dispatched'
                        : post.publishResults
                            .map(
                              (r) =>
                                `${PLATFORM_META[r.platform].shortName} (${r.status})`
                            )
                            .join(' · ')}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {formatShortTime(post.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectPost(post)}
                          className="px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(post.id)}
                          aria-label={`Delete ${post.topic}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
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
          <div className="p-12 text-center">
            <Clock className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2.5 text-sm font-medium text-slate-900">No logs recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Research calls, publishing attempts, scheduler runs, and API rate limits appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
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
                    <td className="py-3 px-4 text-xs text-slate-700 max-w-lg">{log.message}</td>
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
        )}
      </div>
    </div>
  );
}

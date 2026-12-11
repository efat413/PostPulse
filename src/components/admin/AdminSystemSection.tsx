import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatShortTime } from '../../lib/api';
import type { AdminBackendOverview } from '../../types';

type SystemSubView = 'database' | 'runtime' | 'routes';
type TableName = 'posts' | 'users' | 'connections' | 'schedules' | 'logs';

interface AdminSystemSectionProps {
  overview: AdminBackendOverview;
}

export function AdminSystemSection({ overview }: AdminSystemSectionProps) {
  const [subView, setSubView] = useState<SystemSubView>('database');
  const [selectedTable, setSelectedTable] = useState<TableName>('posts');
  const [tableSearch, setTableSearch] = useState('');

  const q = tableSearch.trim().toLowerCase();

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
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

        <span className="text-xs text-slate-500">
          Sanitized view · user passwords and sensitive tokens hidden
        </span>
      </div>

      {subView === 'database' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto w-fit max-w-full">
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

          <div className="overflow-x-auto">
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
                    <th className="py-2.5 px-4 font-medium">Sources</th>
                    <th className="py-2.5 px-4 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredPosts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No matching posts found.
                      </td>
                    </tr>
                  ) : (
                    filteredPosts.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900 max-w-sm truncate">
                          {p.topic}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{p.niche}</td>
                        <td className="py-2.5 px-4 capitalize text-slate-700">{p.status}</td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                          {p.sourcesCount}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                          {formatShortTime(p.createdAt)}
                        </td>
                      </tr>
                    ))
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
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Server &amp; Security Spec</h3>
            <dl className="divide-y divide-slate-200 text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Node.js Runtime</dt>
                <dd className="font-mono text-slate-900">{overview.runtime.nodeVersion}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Server Uptime</dt>
                <dd className="font-mono tabular-nums text-slate-900">
                  {overview.runtime.uptimeSeconds}s
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Password Hashing</dt>
                <dd className="font-mono text-slate-900">{overview.runtime.passwordHashing}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Session Tokens</dt>
                <dd className="font-mono text-slate-900">{overview.runtime.sessionSigning}</dd>
              </div>
            </dl>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Environment Secret Readiness</h3>
            <dl className="divide-y divide-slate-200 text-xs">
              <div className="py-2.5 flex justify-between gap-4">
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
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">ENCRYPTION_KEY</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.encryptionKeyMode}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">SESSION_SECRET</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.sessionSecretMode}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">CRON_SECRET</dt>
                <dd className="font-mono text-slate-900">
                  {overview.runtime.envStatus.cronSecretConfigured
                    ? 'configured'
                    : 'unset (optional)'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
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
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Registered Express Backend Endpoints ({overview.routes.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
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

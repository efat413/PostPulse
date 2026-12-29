import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  KeyRound,
  LayoutDashboard,
  Link2,
  Server,
  SlidersHorizontal,
  Users,
  XCircle,
} from 'lucide-react';
import { formatShortTime } from '../../lib/api';
import type { AdminBackendOverview, SystemKeyPingItem, UserApprovalStatus } from '../../types';
import { AdminCharts, PingLatencyChart } from './AdminCharts';
import type { SystemSubView } from './AdminSystemSection';

export type AdminSectionTab = 'overview' | 'members' | 'cms' | 'system' | 'deploy';

interface AdminOverviewSectionProps {
  overview: AdminBackendOverview;
  approvalBusyId: string | null;
  launchingWorkspace: boolean;
  hasWorkspaceLauncher: boolean;
  pingScope: 'all' | 'gemini' | null;
  pingItems: SystemKeyPingItem[] | null;
  pingCheckedAt: string | null;
  pingError: string | null;
  onPingKeys: (scope: 'all' | 'gemini') => void;
  onApprovalChange: (userId: string, nextStatus: UserApprovalStatus) => void;
  onNavigateTab: (tab: AdminSectionTab, systemSubView?: SystemSubView) => void;
  onOpenWorkspace: () => void;
}

export function AdminOverviewSection({
  overview,
  approvalBusyId,
  launchingWorkspace,
  hasWorkspaceLauncher,
  pingScope,
  pingItems,
  pingCheckedAt,
  pingError,
  onPingKeys,
  onApprovalChange,
  onNavigateTab,
  onOpenWorkspace,
}: AdminOverviewSectionProps) {
  const pendingUsersList = overview.tables.users.filter(
    (u) => u.role !== 'admin' && u.approvalStatus === 'pending'
  );
  const approvedMembersCount = overview.tables.users.filter(
    (u) => u.role !== 'admin' && u.approvalStatus === 'approved'
  ).length;
  const activeSchedulesCount = overview.tables.schedules.filter((s) => s.active).length;

  const db = overview.runtime.database;

  return (
    <div className="space-y-6 min-w-0">
      {/* 4-Column Hairline KPI Summary Strip */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigateTab('members')}
          className="bg-white dark:bg-slate-900 p-4 sm:p-5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors min-w-0"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Approvals
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-semibold font-mono tabular-nums ${
                overview.counts.pendingUsers > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {overview.counts.pendingUsers}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {overview.counts.pendingUsers > 0 ? 'Needs review' : `${overview.counts.users} total`}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('members')}
          className="bg-white dark:bg-slate-900 p-4 sm:p-5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors min-w-0"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Approved Members
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {approvedMembersCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Active access</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('system')}
          className="bg-white dark:bg-slate-900 p-4 sm:p-5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors min-w-0"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Posts &amp; Rules
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
              {overview.counts.posts}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {activeSchedulesCount} active rules
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('system', 'runtime')}
          className="bg-white dark:bg-slate-900 p-4 sm:p-5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors min-w-0"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            AI Failover Keys
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-semibold font-mono tabular-nums ${
                overview.runtime.geminiKeySlotsConfigured > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {overview.runtime.geminiKeySlotsConfigured}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {overview.runtime.geminiKeySlotsConfigured > 0
                ? `${overview.siteConfig.niches.length} niches live`
                : 'Unconfigured'}
            </span>
          </div>
        </button>
      </div>

      {/* Real-Data Operational Charts */}
      <AdminCharts
        overview={overview}
        onNavigateTab={(nextTab) => onNavigateTab(nextTab)}
      />

      {/* Priority Member Approval Queue */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              Pending Registration Queue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Approve or decline new member accounts directly from here without switching tabs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('members')}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span>Manage All Members</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {pendingUsersList.length === 0 ? (
          <div className="px-4 sm:px-6 py-6 sm:py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
              <span className="break-words">
                All registered accounts have been reviewed. No pending approvals right now.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('members')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              View Directory &amp; Reset Passwords
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingUsersList.slice(0, 6).map((u) => {
              const isRowBusy = approvalBusyId === u.id;
              return (
                <div
                  key={u.id}
                  className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 break-words">
                      {u.displayName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono break-all">
                      {u.email} · Requested {formatShortTime(u.createdAt)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => onApprovalChange(u.id, 'approved')}
                      className="px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => onApprovalChange(u.id, 'rejected')}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 text-red-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Maintenance Shortcuts + System Status */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5 min-w-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Quick Maintenance Actions</h3>
            <p className="text-xs text-slate-500 mt-1">
              Jump directly to common daily admin and publishing controls.
            </p>

            <div className="mt-4 divide-y divide-slate-200 border-t border-b border-slate-200">
              {hasWorkspaceLauncher && (
                <button
                  type="button"
                  disabled={launchingWorkspace}
                  onClick={onOpenWorkspace}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <LayoutDashboard className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 sm:mt-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 break-words">
                        {launchingWorkspace ? 'Opening Publishing Studio...' : 'Open Publishing Studio'}
                      </div>
                      <div className="text-xs text-slate-500 break-words">
                        Connect your own social accounts, generate posts, and schedule cron rules
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigateTab('cms')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-slate-700 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 break-words">
                      Edit Website Copy &amp; Topic Niches
                    </div>
                    <div className="text-xs text-slate-500 break-words">
                      {overview.siteConfig.niches.length} active niches · Brand, Hero, Features &amp; Navigation
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('system', 'runtime')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <Activity className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 break-words">
                      Ping Test API Keys (Gemini, Pixabay &amp; D1)
                    </div>
                    <div className="text-xs text-slate-500 break-words">
                      Verify live connectivity for Google Gemini, Pixabay stock images, and Cloudflare D1
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('members')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <Users className="w-4 h-4 text-slate-700 shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 break-words">
                      Member Access &amp; Password Resets
                    </div>
                    <div className="text-xs text-slate-500 break-words">
                      Approve, suspend, or set new temporary passwords for members
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900">Runtime &amp; Platform Summary</h3>
              <p className="text-xs text-slate-500 mt-0.5 break-words">
                Live operational health across Cloudflare D1, environment keys, and connected accounts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('system')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Inspect All
            </button>
          </div>

          <dl className="divide-y divide-slate-200 text-xs border-t border-slate-200">
            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-600 flex items-center gap-2 shrink-0">
                <Database className="w-3.5 h-3.5 text-slate-400" />
                <span>Cloudflare D1 Database</span>
              </dt>
              <dd
                className={`font-mono font-medium flex items-center gap-1.5 break-words sm:text-right ${
                  db?.connected
                    ? 'text-emerald-700'
                    : db?.configured
                      ? 'text-red-700'
                      : 'text-amber-700'
                }`}
              >
                {db?.connected ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{db.databaseName || 'Connected'} (Cloudflare D1)</span>
                  </>
                ) : db?.configured ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>D1 Error ({db.databaseName || 'Check Secrets'})</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>D1 Not Configured (Set D1 Secrets)</span>
                  </>
                )}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
              <dt className="text-slate-600 flex items-center gap-2 shrink-0">
                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                <span>Gemini Failover Key Pool</span>
              </dt>
              <dd className="flex flex-wrap items-center gap-2 sm:justify-end">
                <span
                  className={`font-medium font-mono tabular-nums ${
                    overview.runtime.envStatus.geminiApiKey ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {overview.runtime.geminiKeySlotsConfigured > 0
                    ? `${overview.runtime.geminiKeySlotsConfigured} key slot(s) active`
                    : 'Missing API Key'}
                </span>
                <button
                  type="button"
                  disabled={pingScope !== null}
                  onClick={() => onPingKeys('gemini')}
                  className="px-2.5 py-1 text-[11px] font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-md transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Activity className={`w-3 h-3 ${pingScope === 'gemini' ? 'animate-pulse' : ''}`} />
                  <span>{pingScope === 'gemini' ? 'Pinging...' : 'Ping Gemini'}</span>
                </button>
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-600 flex items-center gap-2 shrink-0">
                <Activity className="w-3.5 h-3.5 text-slate-400" />
                <span>Pixabay Stock Photo Key</span>
              </dt>
              <dd
                className={`font-medium font-mono ${
                  overview.runtime.envStatus.pixabayApiKeyConfigured
                    ? 'text-emerald-700'
                    : 'text-slate-600'
                }`}
              >
                {overview.runtime.envStatus.pixabayApiKeyConfigured
                  ? 'Configured (Run Ping Test in System)'
                  : 'Unset (Wikimedia & Openverse active)'}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-600 flex items-center gap-2 shrink-0">
                <Link2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Connected Social Accounts</span>
              </dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {overview.counts.connections} across workspace
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-600 flex items-center gap-2 shrink-0">
                <Server className="w-3.5 h-3.5 text-slate-400" />
                <span>Persistent Credential Key</span>
              </dt>
              <dd className="font-mono text-slate-900 flex items-center gap-1.5">
                {overview.runtime.envStatus.encryptionKeyMode === 'env' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Configured (Env)</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>Ephemeral Memory</span>
                  </>
                )}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-600 flex items-center gap-2 shrink-0">
                <Server className="w-3.5 h-3.5 text-slate-400" />
                <span>Admin Secret Source</span>
              </dt>
              <dd className="font-mono text-slate-900">
                {overview.runtime.envStatus.adminPasscodeMode === 'env'
                  ? 'Environment Secret'
                  : 'Cloudflare D1'}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Live Gemini & System Key Ping Test Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Gemini API &amp; System Key Ping Test</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 break-words">
              Test live connectivity and response latency for your backend Gemini API keys,
              Cloudflare D1, and stock photo APIs directly from here.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={pingScope !== null}
              onClick={() => onPingKeys('gemini')}
              className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <KeyRound className={`w-3.5 h-3.5 ${pingScope === 'gemini' ? 'animate-pulse' : ''}`} />
              <span>{pingScope === 'gemini' ? 'Testing Gemini...' : 'Ping Gemini API'}</span>
            </button>
            <button
              type="button"
              disabled={pingScope !== null}
              onClick={() => onPingKeys('all')}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Activity className={`w-3.5 h-3.5 ${pingScope === 'all' ? 'animate-pulse' : ''}`} />
              <span>{pingScope === 'all' ? 'Pinging All...' : 'Run Full Ping Test'}</span>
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
    </div>
  );
}

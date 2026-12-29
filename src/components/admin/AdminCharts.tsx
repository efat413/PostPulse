import { useMemo } from 'react';
import { PLATFORM_META, type AdminBackendOverview } from '../../types';

interface AdminChartsProps {
  overview: AdminBackendOverview;
  onNavigateTab: (tab: 'members' | 'system') => void;
}

function buildLast14Days(): string[] {
  const days: string[] = [];
  const today = new Date();
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

export function AdminCharts({ overview, onNavigateTab }: AdminChartsProps) {
  const posts = overview.tables.posts;
  const users = overview.tables.users;
  const connections = overview.tables.connections;
  const logs = overview.tables.logs;

  const dailySeries = useMemo(() => {
    const days = buildLast14Days();
    const map = new Map<string, { date: string; published: number; other: number }>();
    for (const date of days) {
      map.set(date, { date, published: 0, other: 0 });
    }
    for (const post of posts) {
      const key = post.createdAt.slice(0, 10);
      const bucket = map.get(key);
      if (!bucket) continue;
      if (post.status === 'published' || post.status === 'partial') {
        bucket.published += 1;
      } else {
        bucket.other += 1;
      }
    }
    return Array.from(map.values());
  }, [posts]);

  const maxDaily = Math.max(1, ...dailySeries.map((d) => d.published + d.other));
  const totalIn14Days = dailySeries.reduce((sum, d) => sum + d.published + d.other, 0);

  const postStatusCounts = useMemo(() => {
    let published = 0;
    let partial = 0;
    let draft = 0;
    let failed = 0;
    for (const p of posts) {
      if (p.status === 'published') published += 1;
      else if (p.status === 'partial') partial += 1;
      else if (p.status === 'failed') failed += 1;
      else draft += 1;
    }
    return [
      { key: 'published', label: 'Published', value: published, color: '#16a34a' },
      { key: 'partial', label: 'Partial', value: partial, color: '#2563eb' },
      { key: 'draft', label: 'Draft', value: draft, color: '#64748b' },
      { key: 'failed', label: 'Failed', value: failed, color: '#dc2626' },
    ];
  }, [posts]);

  const totalPosts = posts.length;
  const donutSegments = useMemo(() => {
    if (totalPosts === 0) return [];
    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return postStatusCounts
      .filter((s) => s.value > 0)
      .map((s) => {
        const length = (s.value / totalPosts) * circumference;
        const segment = {
          ...s,
          dasharray: `${length} ${circumference - length}`,
          dashoffset: -offset,
          pct: Math.round((s.value / totalPosts) * 100),
        };
        offset += length;
        return segment;
      });
  }, [postStatusCounts, totalPosts]);

  const platformBreakdown = useMemo(() => {
    const map = new Map<string, { platform: string; label: string; enabled: number; disabled: number }>();
    for (const conn of connections) {
      const existing = map.get(conn.platform) ?? {
        platform: conn.platform,
        label: PLATFORM_META[conn.platform]?.shortName ?? conn.platform,
        enabled: 0,
        disabled: 0,
      };
      if (conn.enabled) existing.enabled += 1;
      else existing.disabled += 1;
      map.set(conn.platform, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.enabled + b.disabled - (a.enabled + a.disabled)
    );
  }, [connections]);

  const maxPlatformConns = Math.max(1, ...platformBreakdown.map((p) => p.enabled + p.disabled));

  const memberBreakdown = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let rejected = 0;
    for (const u of users) {
      if (u.approvalStatus === 'approved') approved += 1;
      else if (u.approvalStatus === 'rejected') rejected += 1;
      else pending += 1;
    }
    return { approved, pending, rejected, total: users.length };
  }, [users]);

  const logBreakdown = useMemo(() => {
    let success = 0;
    let warning = 0;
    let error = 0;
    for (const l of logs) {
      if (l.status === 'success') success += 1;
      else if (l.status === 'warning') warning += 1;
      else error += 1;
    }
    return { success, warning, error, total: logs.length };
  }, [logs]);

  return (
    <div className="space-y-6 min-w-0">
      {/* Row 1: 14-Day Activity Chart + Post Status Ring Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Publishing Activity (Last 14 Days)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {totalIn14Days} recorded post(s) from database history
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Published
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 inline-block" />
                Draft / Failed
              </span>
            </div>
          </div>

          {totalIn14Days === 0 ? (
            <div className="flex-1 min-h-[188px] flex flex-col items-center justify-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg px-4 text-center">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                No posts created in the past 14 days
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Real daily volume appears here once studio or scheduled posts are recorded.
              </p>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 560 180"
                className="w-full min-w-[440px] h-[188px]"
                role="img"
                aria-label="14-day publishing activity bar chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                  const y = 148 - step * 124;
                  const tickVal = Math.round(step * maxDaily);
                  return (
                    <g key={step}>
                      <line
                        x1="30"
                        x2="552"
                        y1={y}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray={step === 0 ? undefined : '3 3'}
                        strokeWidth="1"
                      />
                      {(step === 0 || step === 0.5 || step === 1) && (
                        <text
                          x="24"
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                        >
                          {tickVal}
                        </text>
                      )}
                    </g>
                  );
                })}
                {dailySeries.map((day, index) => {
                  const slotW = 516 / 14;
                  const barW = Math.min(22, slotW - 10);
                  const x = 36 + index * slotW + (slotW - barW) / 2;
                  const pubH = (day.published / maxDaily) * 124;
                  const otherH = (day.other / maxDaily) * 124;
                  const pubY = 148 - pubH;
                  const otherY = pubY - otherH;
                  return (
                    <g key={day.date}>
                      <title>{`${day.date}: ${day.published} published/partial, ${day.other} draft/failed`}</title>
                      {day.published > 0 && (
                        <rect
                          x={x}
                          y={pubY}
                          width={barW}
                          height={Math.max(2, pubH)}
                          rx="2"
                          fill="#2563eb"
                        />
                      )}
                      {day.other > 0 && (
                        <rect
                          x={x}
                          y={otherY}
                          width={barW}
                          height={Math.max(2, otherH)}
                          rx="2"
                          className="fill-slate-300 dark:fill-slate-600"
                        />
                      )}
                      {index % 2 === 0 && (
                        <text
                          x={x + barW / 2}
                          y="166"
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[9px] font-mono"
                        >
                          {day.date.slice(5)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 min-w-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Post Status Distribution
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              All stored dispatches by outcome
            </p>
          </div>

          <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-5 my-auto">
            <div className="relative w-32 h-32 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" role="img" aria-label="Post status breakdown ring chart">
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  strokeWidth="12"
                  className="stroke-slate-100 dark:stroke-slate-800"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.key}
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={seg.dasharray}
                    strokeDashoffset={seg.dashoffset}
                  >
                    <title>{`${seg.label}: ${seg.value} (${seg.pct}%)`}</title>
                  </circle>
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {totalPosts}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">total</span>
              </div>
            </div>

            <div className="w-full grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              {postStatusCounts.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 truncate">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 shrink-0">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Connected Platforms + Member & Log Ratios */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connected Platforms Breakdown
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {connections.length} total connection(s) across workspace
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('system')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Inspect Data
            </button>
          </div>

          {platformBreakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              No social accounts connected yet.
            </div>
          ) : (
            <div className="space-y-3">
              {platformBreakdown.map((item) => {
                const enabledPct = (item.enabled / maxPlatformConns) * 100;
                const disabledPct = (item.disabled / maxPlatformConns) * 100;
                return (
                  <div
                    key={item.platform}
                    className="grid grid-cols-[90px_1fr_56px] items-center gap-3 text-xs"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                      {item.label}
                    </span>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
                      {enabledPct > 0 && (
                        <div
                          className="h-full bg-emerald-600"
                          style={{ width: `${enabledPct}%` }}
                          title={`${item.label}: ${item.enabled} enabled`}
                        />
                      )}
                      {disabledPct > 0 && (
                        <div
                          className="h-full bg-slate-300 dark:bg-slate-600"
                          style={{ width: `${disabledPct}%` }}
                          title={`${item.label}: ${item.disabled} disabled`}
                        />
                      )}
                    </div>
                    <span className="text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {item.enabled}/{item.enabled + item.disabled}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-5 min-w-0">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Member Access Distribution
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {memberBreakdown.total} registered account(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('members')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Manage
              </button>
            </div>
            <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
              {memberBreakdown.total > 0 && (
                <>
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${(memberBreakdown.approved / memberBreakdown.total) * 100}%` }}
                    title={`Approved: ${memberBreakdown.approved}`}
                  />
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${(memberBreakdown.pending / memberBreakdown.total) * 100}%` }}
                    title={`Pending: ${memberBreakdown.pending}`}
                  />
                  <div
                    className="h-full bg-red-600"
                    style={{ width: `${(memberBreakdown.rejected / memberBreakdown.total) * 100}%` }}
                    title={`Rejected: ${memberBreakdown.rejected}`}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span>Approved: <strong className="font-mono text-slate-900 dark:text-slate-100">{memberBreakdown.approved}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Pending: <strong className="font-mono text-slate-900 dark:text-slate-100">{memberBreakdown.pending}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Rejected: <strong className="font-mono text-slate-900 dark:text-slate-100">{memberBreakdown.rejected}</strong></span>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Activity Log Health Ratio
              </h4>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {logBreakdown.total} events
              </span>
            </div>
            <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
              {logBreakdown.total > 0 && (
                <>
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${(logBreakdown.success / logBreakdown.total) * 100}%` }}
                    title={`Success: ${logBreakdown.success}`}
                  />
                  <div
                    className="h-full bg-amber-500"
                    style={{ width: `${(logBreakdown.warning / logBreakdown.total) * 100}%` }}
                    title={`Warning: ${logBreakdown.warning}`}
                  />
                  <div
                    className="h-full bg-red-600"
                    style={{ width: `${(logBreakdown.error / logBreakdown.total) * 100}%` }}
                    title={`Error: ${logBreakdown.error}`}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span>Success: <strong className="font-mono text-slate-900 dark:text-slate-100">{logBreakdown.success}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Warning: <strong className="font-mono text-slate-900 dark:text-slate-100">{logBreakdown.warning}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Error: <strong className="font-mono text-slate-900 dark:text-slate-100">{logBreakdown.error}</strong></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

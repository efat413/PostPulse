import { useMemo, useState } from 'react';
import {
  PLATFORM_META,
  type AdminBackendOverview,
  type SystemKeyPingItem,
} from '../../types';

type ChartWindowDays = 7 | 14 | 30;

interface AdminChartsProps {
  overview: AdminBackendOverview;
  onNavigateTab: (tab: 'members' | 'system') => void;
}

function buildDateWindow(daysCount: ChartWindowDays): string[] {
  const days: string[] = [];
  const today = new Date();
  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const d = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i)
    );
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const month = monthNames[Number(parts[1]) - 1] ?? parts[1];
  return `${month} ${Number(parts[2])}`;
}

export function PingLatencyChart({ items }: { items: SystemKeyPingItem[] }) {
  const measured = items.filter((item) => typeof item.latencyMs === 'number' && item.latencyMs >= 0);
  if (measured.length === 0) return null;
  const maxMs = Math.max(100, ...measured.map((item) => item.latencyMs ?? 0));

  return (
    <div className="space-y-2.5 pt-2">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="font-medium text-slate-700 dark:text-slate-300">
          Response Latency Comparison
        </span>
        <span className="font-mono tabular-nums">Max {maxMs} ms</span>
      </div>
      <div className="space-y-2">
        {measured.map((item) => {
          const ms = item.latencyMs ?? 0;
          const pct = Math.max(4, Math.min(100, (ms / maxMs) * 100));
          const barColor = item.ok
            ? ms < 600
              ? 'bg-emerald-600'
              : ms < 1500
                ? 'bg-blue-600'
                : 'bg-amber-500'
            : 'bg-red-600';
          return (
            <div
              key={`lat-${item.id}`}
              className="grid grid-cols-[120px_1fr_68px] sm:grid-cols-[160px_1fr_76px] items-center gap-3 text-xs"
            >
              <span className="text-slate-700 dark:text-slate-300 truncate font-medium">
                {item.label}
              </span>
              <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                <div
                  className={`h-full rounded-sm transition-all duration-200 ${barColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span
                className={`text-right font-mono tabular-nums text-[11px] ${
                  item.ok
                    ? 'text-slate-700 dark:text-slate-300'
                    : 'text-red-700 dark:text-red-400 font-semibold'
                }`}
              >
                {item.ok ? `${ms} ms` : 'ERR'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const LOG_TYPE_LABEL: Record<string, string> = {
  publish: 'Publishing',
  research: 'AI Research',
  scheduler: 'Scheduler',
  connection: 'Connections',
  rate_limit: 'Rate Limits',
  failover: 'Failover',
};

export function AdminCharts({ overview, onNavigateTab }: AdminChartsProps) {
  const [windowDays, setWindowDays] = useState<ChartWindowDays>(14);
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);
  const [hoveredStatusKey, setHoveredStatusKey] = useState<string | null>(null);

  const posts = overview.tables.posts;
  const users = overview.tables.users;
  const connections = overview.tables.connections;
  const schedules = overview.tables.schedules;
  const logs = overview.tables.logs;

  const dailySeries = useMemo(() => {
    const days = buildDateWindow(windowDays);
    const map = new Map<
      string,
      { date: string; published: number; other: number; total: number }
    >();
    for (const date of days) {
      map.set(date, { date, published: 0, other: 0, total: 0 });
    }
    for (const post of posts) {
      const key = (post.createdAt ?? '').slice(0, 10);
      const bucket = map.get(key);
      if (!bucket) continue;
      if (post.status === 'published' || post.status === 'partial') {
        bucket.published += 1;
      } else {
        bucket.other += 1;
      }
      bucket.total += 1;
    }
    return Array.from(map.values());
  }, [posts, windowDays]);

  const maxDaily = Math.max(1, ...dailySeries.map((d) => d.total));
  const totalInWindow = dailySeries.reduce((sum, d) => sum + d.total, 0);
  const publishedInWindow = dailySeries.reduce((sum, d) => sum + d.published, 0);
  const windowSuccessRate =
    totalInWindow > 0 ? Math.round((publishedInWindow / totalInWindow) * 100) : null;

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
    const map = new Map<
      string,
      { platform: string; label: string; enabled: number; disabled: number }
    >();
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

  const maxPlatformConns = Math.max(
    1,
    ...platformBreakdown.map((p) => p.enabled + p.disabled)
  );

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
    const byType = new Map<
      string,
      { type: string; label: string; success: number; warning: number; error: number; total: number }
    >();
    for (const l of logs) {
      if (l.status === 'success') success += 1;
      else if (l.status === 'warning') warning += 1;
      else if (l.status === 'error') error += 1;

      const key = l.type || 'other';
      const entry = byType.get(key) ?? {
        type: key,
        label: LOG_TYPE_LABEL[key] ?? key,
        success: 0,
        warning: 0,
        error: 0,
        total: 0,
      };
      if (l.status === 'success') entry.success += 1;
      else if (l.status === 'warning') entry.warning += 1;
      else if (l.status === 'error') entry.error += 1;
      entry.total += 1;
      byType.set(key, entry);
    }
    const categories = Array.from(byType.values()).sort((a, b) => b.total - a.total);
    return {
      success,
      warning,
      error,
      total: success + warning + error,
      categories,
      maxCategory: Math.max(1, ...categories.map((c) => c.total)),
    };
  }, [logs]);

  const scheduleSummary = useMemo(() => {
    const active = schedules.filter((s) => s.active).length;
    const paused = schedules.length - active;
    const totalRuns = schedules.reduce((sum, s) => sum + (s.totalRuns || 0), 0);
    return { active, paused, total: schedules.length, totalRuns };
  }, [schedules]);

  // SVG chart coordinate math for Publishing Activity hybrid stacked-bar + trend line
  const chartW = 600;
  const chartH = 200;
  const padLeft = 34;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 30;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const baselineY = padTop + plotH;
  const slotW = plotW / windowDays;

  const linePoints = dailySeries.map((day, index) => {
    const cx = padLeft + index * slotW + slotW / 2;
    const cy = baselineY - (day.total / maxDaily) * plotH;
    return { cx, cy, day };
  });

  const polylinePath = linePoints
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.cx.toFixed(1)} ${pt.cy.toFixed(1)}`)
    .join(' ');
  const areaPath =
    linePoints.length > 0
      ? `${polylinePath} L ${linePoints[linePoints.length - 1].cx.toFixed(1)} ${baselineY} L ${linePoints[0].cx.toFixed(1)} ${baselineY} Z`
      : '';

  const labelStep = windowDays === 7 ? 1 : windowDays === 14 ? 2 : 5;
  const hoveredDay = hoveredDayIndex !== null ? dailySeries[hoveredDayIndex] ?? null : null;
  const activeStatusDetail = hoveredStatusKey
    ? postStatusCounts.find((s) => s.key === hoveredStatusKey) ?? null
    : null;

  return (
    <div className="space-y-6 min-w-0">
      {/* Row 1: Publishing Trend (Hybrid Bar + Area Line) & Outcome Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Publishing Volume &amp; Trend
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {totalInWindow} post(s) recorded
                {windowSuccessRate !== null ? ` · ${windowSuccessRate}% published/partial` : ''}
                {hoveredDay
                  ? ` · ${formatShortDate(hoveredDay.date)}: ${hoveredDay.published} published, ${hoveredDay.other} draft/failed`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => {
                      setWindowDays(days);
                      setHoveredDayIndex(null);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium font-mono rounded-md transition-colors whitespace-nowrap ${
                      windowDays === days
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {days}d
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Published / Partial
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600 inline-block" />
                Draft / Failed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-900 dark:bg-blue-400 inline-block" />
                Total Trend
              </span>
            </div>
            <span className="text-[11px] text-slate-400">Hover bars for daily breakdown</span>
          </div>

          {totalInWindow === 0 ? (
            <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg px-4 text-center">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                No posts recorded in the last {windowDays} days
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Once studio dispatches or scheduled automation rules create posts, daily bars and the trend line appear here automatically.
              </p>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[460px] h-[206px]"
                role="img"
                aria-label={`${windowDays}-day publishing activity chart`}
                onMouseLeave={() => setHoveredDayIndex(null)}
              >
                <defs>
                  <linearGradient id="adminActivityAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                  const y = baselineY - step * plotH;
                  const tickVal = Math.round(step * maxDaily);
                  return (
                    <g key={step}>
                      <line
                        x1={padLeft}
                        x2={chartW - padRight}
                        y1={y}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray={step === 0 ? undefined : '3 3'}
                        strokeWidth="1"
                      />
                      {(step === 0 || step === 0.5 || step === 1) && (
                        <text
                          x={padLeft - 6}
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

                <path d={areaPath} fill="url(#adminActivityAreaGrad)" />

                {dailySeries.map((day, index) => {
                  const barW = Math.min(windowDays === 7 ? 32 : windowDays === 14 ? 22 : 11, slotW * 0.62);
                  const slotX = padLeft + index * slotW;
                  const x = slotX + (slotW - barW) / 2;
                  const pubH = (day.published / maxDaily) * plotH;
                  const otherH = (day.other / maxDaily) * plotH;
                  const pubY = baselineY - pubH;
                  const otherY = pubY - otherH;
                  const isHovered = hoveredDayIndex === index;
                  return (
                    <g
                      key={day.date}
                      onMouseEnter={() => setHoveredDayIndex(index)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={slotX}
                        y={padTop}
                        width={slotW}
                        height={plotH}
                        fill={isHovered ? 'currentColor' : 'transparent'}
                        className={isHovered ? 'text-slate-100 dark:text-slate-800/70' : ''}
                      />
                      <title>{`${day.date}: ${day.published} published/partial, ${day.other} draft/failed`}</title>
                      {day.published > 0 && (
                        <rect
                          x={x}
                          y={pubY}
                          width={barW}
                          height={Math.max(2, pubH)}
                          rx="2"
                          fill="#2563eb"
                          opacity={hoveredDayIndex === null || isHovered ? 0.95 : 0.45}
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
                          opacity={hoveredDayIndex === null || isHovered ? 1 : 0.45}
                        />
                      )}
                      {(index % labelStep === 0 || index === dailySeries.length - 1) && (
                        <text
                          x={slotX + slotW / 2}
                          y={chartH - 10}
                          textAnchor="middle"
                          className={`text-[9px] font-mono ${
                            isHovered
                              ? 'fill-slate-900 dark:fill-slate-100 font-semibold'
                              : 'fill-slate-500 dark:fill-slate-400'
                          }`}
                        >
                          {day.date.slice(5)}
                        </text>
                      )}
                    </g>
                  );
                })}

                <path
                  d={polylinePath}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-900 dark:text-blue-400"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  pointerEvents="none"
                />
                {linePoints.map((pt, index) => {
                  const isHovered = hoveredDayIndex === index;
                  if (!isHovered && pt.day.total === 0) return null;
                  return (
                    <circle
                      key={`pt-${pt.day.date}`}
                      cx={pt.cx}
                      cy={pt.cy}
                      r={isHovered ? 4 : 2.25}
                      fill={isHovered ? '#2563eb' : 'currentColor'}
                      className={isHovered ? '' : 'text-slate-900 dark:text-blue-400'}
                      stroke="#ffffff"
                      strokeWidth="1.25"
                      pointerEvents="none"
                    />
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Post Status Donut */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 min-w-0">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Dispatch Outcome Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recent {totalPosts} stored post(s) by status
            </p>
          </div>

          <div className="flex flex-col sm:flex-row xl:flex-col items-center gap-5 my-auto">
            <div className="relative w-36 h-36 shrink-0">
              <svg
                viewBox="0 0 100 100"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label="Post status breakdown donut chart"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  strokeWidth="12"
                  className="stroke-slate-100 dark:stroke-slate-800"
                />
                {donutSegments.map((seg) => {
                  const dimmed = hoveredStatusKey !== null && hoveredStatusKey !== seg.key;
                  return (
                    <circle
                      key={seg.key}
                      cx="50"
                      cy="50"
                      r="38"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredStatusKey === seg.key ? 14 : 12}
                      strokeDasharray={seg.dasharray}
                      strokeDashoffset={seg.dashoffset}
                      opacity={dimmed ? 0.35 : 1}
                      className="transition-opacity duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredStatusKey(seg.key)}
                      onMouseLeave={() => setHoveredStatusKey(null)}
                    >
                      <title>{`${seg.label}: ${seg.value} (${seg.pct}%)`}</title>
                    </circle>
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {activeStatusDetail ? activeStatusDetail.value : totalPosts}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  {activeStatusDetail ? activeStatusDetail.label : 'total posts'}
                </span>
              </div>
            </div>

            <div className="w-full divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {postStatusCounts.map((item) => {
                const pct = totalPosts > 0 ? Math.round((item.value / totalPosts) * 100) : 0;
                const isActive = hoveredStatusKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setHoveredStatusKey(item.key)}
                    onMouseLeave={() => setHoveredStatusKey(null)}
                    className={`w-full py-1.5 px-1.5 flex items-center justify-between gap-2 rounded transition-colors ${
                      isActive ? 'bg-slate-50 dark:bg-slate-800/70' : ''
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {item.value}{' '}
                      <span className="text-slate-400 dark:text-slate-500">({pct}%)</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Subsystem Log Health + Connected Platforms + Access & Schedules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col gap-4 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Subsystem Activity Health
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {logBreakdown.total} logged event(s) grouped by module
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" />
                OK
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-amber-500 inline-block" />
                Warn
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-red-600 inline-block" />
                Err
              </span>
            </div>
          </div>

          {logBreakdown.categories.length === 0 ? (
            <div className="flex-1 min-h-[140px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              No activity log events recorded yet.
            </div>
          ) : (
            <div className="space-y-3 my-auto">
              {logBreakdown.categories.map((cat) => {
                const okW = (cat.success / logBreakdown.maxCategory) * 100;
                const warnW = (cat.warning / logBreakdown.maxCategory) * 100;
                const errW = (cat.error / logBreakdown.maxCategory) * 100;
                return (
                  <div
                    key={cat.type}
                    className="grid grid-cols-[92px_1fr_68px] items-center gap-3 text-xs"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                      {cat.label}
                    </span>
                    <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden flex">
                      {okW > 0 && (
                        <div
                          className="h-full bg-emerald-600"
                          style={{ width: `${okW}%` }}
                          title={`${cat.label}: ${cat.success} success`}
                        />
                      )}
                      {warnW > 0 && (
                        <div
                          className="h-full bg-amber-500"
                          style={{ width: `${warnW}%` }}
                          title={`${cat.label}: ${cat.warning} warning`}
                        />
                      )}
                      {errW > 0 && (
                        <div
                          className="h-full bg-red-600"
                          style={{ width: `${errW}%` }}
                          title={`${cat.label}: ${cat.error} error`}
                        />
                      )}
                    </div>
                    <span className="text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {cat.success}/{cat.total}
                    </span>
                  </div>
                );
              })}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  Success: <strong className="font-mono text-slate-900 dark:text-slate-100">{logBreakdown.success}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Warning: <strong className="font-mono text-slate-900 dark:text-slate-100">{logBreakdown.warning}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Error: <strong className="font-mono text-slate-900 dark:text-slate-100">{logBreakdown.error}</strong>
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-5 min-w-0">
          {/* Connected Platforms */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connected Platforms Capacity
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {connections.length} social account(s) linked across workspace
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('system')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Inspect
              </button>
            </div>

            {platformBreakdown.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                No social accounts connected yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {platformBreakdown.map((item) => {
                  const enabledPct = (item.enabled / maxPlatformConns) * 100;
                  const disabledPct = (item.disabled / maxPlatformConns) * 100;
                  return (
                    <div
                      key={item.platform}
                      className="grid grid-cols-[88px_1fr_54px] items-center gap-3 text-xs"
                    >
                      <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                        {item.label}
                      </span>
                      <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden flex">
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

          {/* Member Access & Automation Ratios */}
          <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Member Access
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('members')}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Manage
                </button>
              </div>
              <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden flex">
                {memberBreakdown.total > 0 && (
                  <>
                    <div
                      className="h-full bg-emerald-600"
                      style={{
                        width: `${(memberBreakdown.approved / memberBreakdown.total) * 100}%`,
                      }}
                    />
                    <div
                      className="h-full bg-amber-500"
                      style={{
                        width: `${(memberBreakdown.pending / memberBreakdown.total) * 100}%`,
                      }}
                    />
                    <div
                      className="h-full bg-red-600"
                      style={{
                        width: `${(memberBreakdown.rejected / memberBreakdown.total) * 100}%`,
                      }}
                    />
                  </>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {memberBreakdown.approved} approved · {memberBreakdown.pending} pending ·{' '}
                {memberBreakdown.rejected} rejected
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Schedule Rules
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {scheduleSummary.totalRuns} runs
                </span>
              </div>
              <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden flex">
                {scheduleSummary.total > 0 && (
                  <>
                    <div
                      className="h-full bg-blue-600"
                      style={{
                        width: `${(scheduleSummary.active / scheduleSummary.total) * 100}%`,
                      }}
                    />
                    <div
                      className="h-full bg-slate-300 dark:bg-slate-600"
                      style={{
                        width: `${(scheduleSummary.paused / scheduleSummary.total) * 100}%`,
                      }}
                    />
                  </>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {scheduleSummary.active} active · {scheduleSummary.paused} paused
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AnalyticsRange, AnalyticsReport } from '../types';
import { useToast } from './UiFeedback';

const fmt = (val: number | null | undefined, suffix = '') =>
  typeof val === 'number' && Number.isFinite(val) ? `${val.toLocaleString()}${suffix}` : 'Not Available';

export function SmmAnalyticsView({ token }: { token: string }) {
  const { notify } = useToast();
  const [range, setRange] = useState<AnalyticsRange>('weekly');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSmmAnalytics(
        token,
        range,
        range === 'custom' && fromDate ? `${fromDate}T00:00:00.000Z` : undefined,
        range === 'custom' && toDate ? `${toDate}T23:59:59.999Z` : undefined
      );
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics report.');
    } finally {
      setLoading(false);
    }
  }, [token, range, fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = () => {
    if (!report) return;
    const rows: string[][] = [
      ['Platform', 'Connected Accounts', 'Followers', 'Reach', 'Impressions', 'Engagement', 'Messages', 'Unreplied', 'Comments', 'Published Posts', 'Failed Posts'],
      ...report.platformComparison.map((p) => [
        p.platform,
        String(p.connectedAccounts),
        fmt(p.followers),
        fmt(p.reach),
        fmt(p.impressions),
        fmt(p.engagement),
        String(p.messages),
        String(p.unrepliedMessages),
        fmt(p.comments),
        String(p.publishedPosts),
        String(p.failedPosts),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postpulse-analytics-${report.range}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('CSV report exported.', 'success');
  };

  const exportExcelXml = () => {
    if (!report) return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const header = ['Platform', 'Accounts', 'Followers', 'Reach', 'Impressions', 'Engagement', 'Messages', 'Unreplied', 'Published', 'Failed'];
    const xmlRows = [
      `<Row>${header.map((h) => `<Cell><Data ss:Type="String">${esc(h)}</Data></Cell>`).join('')}</Row>`,
      ...report.platformComparison.map(
        (p) =>
          `<Row>${[
            p.platform,
            String(p.connectedAccounts),
            fmt(p.followers),
            fmt(p.reach),
            fmt(p.impressions),
            fmt(p.engagement),
            String(p.messages),
            String(p.unrepliedMessages),
            String(p.publishedPosts),
            String(p.failedPosts),
          ]
            .map((v) => `<Cell><Data ss:Type="String">${esc(v)}</Data></Cell>`)
            .join('')}</Row>`
      ),
    ].join('');
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Analytics"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
    const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postpulse-analytics-${report.range}-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Excel (.xls) report exported.', 'success');
  };

  const maxDaily = report
    ? Math.max(
        1,
        ...report.dailySeries.map(
          (d) => d.messages + d.comments + d.postsPublished + d.orders
        )
      )
    : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Analytics & Verified Reports</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Strictly real workspace records and official API metrics. Unavailable metrics explicitly
            display <span className="font-semibold">Not Available</span>.
          </p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-1.5">
          {(['daily', 'weekly', 'monthly', 'custom'] as AnalyticsRange[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize ${
                range === r
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {r}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!report}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={exportExcelXml}
            disabled={!report}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!report}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" />
            PDF / Print
          </button>
        </div>
      </div>

      {range === 'custom' && (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
          <label className="flex items-center gap-1.5">
            From:
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded border border-slate-200 px-2 py-1"
            />
          </label>
          <label className="flex items-center gap-1.5">
            To:
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded border border-slate-200 px-2 py-1"
            />
          </label>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Calculating verified metrics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { label: 'Followers (Synced)', value: fmt(report.socialMetrics.followers) },
              { label: 'Total Reach', value: fmt(report.socialMetrics.reach) },
              { label: 'Impressions', value: fmt(report.socialMetrics.impressions) },
              { label: 'Engagement Rate', value: fmt(report.socialMetrics.engagementRate, '%') },
              { label: 'Likes / Shares / Views', value: 'Not Available' },
              { label: 'Total Messages', value: String(report.messagingMetrics.totalMessages) },
              { label: 'Unreplied Convs', value: String(report.messagingMetrics.unrepliedConversations) },
              { label: 'Avg Response Time', value: fmt(report.messagingMetrics.avgResponseMinutes, ' min') },
              { label: 'Avg Resolution Time', value: fmt(report.messagingMetrics.avgResolutionMinutes, ' min') },
              { label: 'Post Success Rate', value: fmt(report.publishingMetrics.successRatePercent, '%') },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-200 bg-white p-3.5"
              >
                <div className="text-[11px] font-medium text-slate-500">{card.label}</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                  {card.value}
                </div>
              </div>
            ))}
          </div>

          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
            {report.socialMetrics.note}
          </p>

          {report.dailySeries.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Daily Activity Trend (Real Events)</h3>
              <div className="mt-3 flex h-36 items-end gap-2 overflow-x-auto pb-2">
                {report.dailySeries.map((day) => {
                  const total = day.messages + day.comments + day.postsPublished + day.orders;
                  const pct = total === 0 ? 0 : Math.max(8, Math.round((total / maxDaily) * 100));
                  return (
                    <div key={day.date} className="flex min-w-[44px] flex-col items-center gap-1">
                      <span className="text-[10px] font-semibold tabular-nums text-slate-600">
                        {total}
                      </span>
                      <div className="flex h-24 w-7 items-end rounded-t-md bg-slate-100 overflow-hidden">
                        {pct > 0 && (
                          <div
                            className="w-full rounded-t-md bg-blue-600 transition-all"
                            style={{ height: `${pct}%` }}
                            title={`${day.date}: ${day.messages} msgs, ${day.comments} comments, ${day.postsPublished} posts, ${day.orders} orders`}
                          />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400">{day.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {report.platformComparison.length > 0 && (() => {
            const maxCompare = Math.max(
              1,
              ...report.platformComparison.map((p) => p.messages + p.publishedPosts + p.failedPosts)
            );
            return (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Platform Activity Comparison (Real Records)
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" />
                      Messages
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                      Published
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                      Failed
                    </span>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {report.platformComparison.map((p) => {
                    const total = p.messages + p.publishedPosts + p.failedPosts;
                    const msgPct = Math.round((p.messages / maxCompare) * 100);
                    const pubPct = Math.round((p.publishedPosts / maxCompare) * 100);
                    const failPct = Math.round((p.failedPosts / maxCompare) * 100);
                    return (
                      <div key={p.platform} className="grid grid-cols-[88px_1fr_56px] items-center gap-3 text-xs">
                        <span className="font-semibold uppercase text-slate-700 truncate">
                          {p.platform}
                        </span>
                        <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden flex">
                          {msgPct > 0 && (
                            <div
                              className="h-full bg-blue-600"
                              style={{ width: `${msgPct}%` }}
                              title={`${p.platform}: ${p.messages} messages`}
                            />
                          )}
                          {pubPct > 0 && (
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${pubPct}%` }}
                              title={`${p.platform}: ${p.publishedPosts} published`}
                            />
                          )}
                          {failPct > 0 && (
                            <div
                              className="h-full bg-rose-500"
                              style={{ width: `${failPct}%` }}
                              title={`${p.platform}: ${p.failedPosts} failed`}
                            />
                          )}
                        </div>
                        <span className="text-right font-mono tabular-nums text-slate-600">
                          {total}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
              Platform Comparison
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Platform</th>
                  <th className="px-4 py-2.5">Accounts</th>
                  <th className="px-4 py-2.5">Followers</th>
                  <th className="px-4 py-2.5">Reach</th>
                  <th className="px-4 py-2.5">Messages</th>
                  <th className="px-4 py-2.5">Unreplied</th>
                  <th className="px-4 py-2.5">Comments</th>
                  <th className="px-4 py-2.5">Published</th>
                  <th className="px-4 py-2.5">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.platformComparison.map((p) => (
                  <tr key={p.platform}>
                    <td className="px-4 py-2.5 font-semibold uppercase text-slate-900">{p.platform}</td>
                    <td className="px-4 py-2.5 tabular-nums">{p.connectedAccounts}</td>
                    <td className="px-4 py-2.5 tabular-nums">{fmt(p.followers)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{fmt(p.reach)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{p.messages}</td>
                    <td className="px-4 py-2.5 tabular-nums">{p.unrepliedMessages}</td>
                    <td className="px-4 py-2.5 tabular-nums">{fmt(p.comments)}</td>
                    <td className="px-4 py-2.5 tabular-nums text-emerald-700">{p.publishedPosts}</td>
                    <td className="px-4 py-2.5 tabular-nums text-rose-700">{p.failedPosts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Top Delivering Posts</h3>
              {report.topPosts.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No published posts in this range.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs">
                  {report.topPosts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                      <span className="truncate font-medium text-slate-800">{p.title}</span>
                      <span className="shrink-0 font-semibold text-emerald-700">
                        {p.successCount}/{p.targetCount} ok
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">Posts Needing Attention</h3>
              {report.lowPosts.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No failed or low-delivery posts in this range.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs">
                  {report.lowPosts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                      <span className="truncate font-medium text-slate-800">{p.title}</span>
                      <span className="shrink-0 font-semibold text-rose-700">
                        {p.failedCount} failed
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

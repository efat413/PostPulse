import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Link2, Megaphone, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import {
  SMM_PLATFORMS,
  type CampaignPerformanceSummary,
  type CampaignRecord,
  type CampaignStatus,
  type CustomPostRecord,
  type SmmPlatformId,
} from '../types';
import { ConfirmDialog, useToast } from './UiFeedback';

export function SmmCampaignsView({ token }: { token: string }) {
  const { notify } = useToast();
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [perfMap, setPerfMap] = useState<Record<string, CampaignPerformanceSummary>>({});
  const [posts, setPosts] = useState<CustomPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CampaignRecord | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [platforms, setPlatforms] = useState<SmmPlatformId[]>(['facebook', 'instagram']);
  const [hashtags, setHashtags] = useState('');
  const [selectedPostIds, setSelectedPostIds] = useState<string[]>([]);

  const [linkLabel, setLinkLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [utmSource, setUtmSource] = useState('facebook');
  const [utmMedium, setUtmMedium] = useState('social');
  const [utmCampaign, setUtmCampaign] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cmpRes, postRes] = await Promise.all([
        api.getSmmCampaigns(token),
        api.getCustomPosts(token).catch(() => ({ customPosts: [] })),
      ]);
      setCampaigns(cmpRes.campaigns);
      const map: Record<string, CampaignPerformanceSummary> = {};
      for (const p of cmpRes.performance) map[p.campaignId] = p;
      setPerfMap(map);
      setPosts(postRes.customPosts);
      setSelectedId((prev) => prev ?? cmpRes.campaigns[0]?.id ?? null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load campaigns.', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const res = await api.createSmmCampaign(token, {
        name: name.trim(),
        description: description.trim() || undefined,
        status: 'active',
        startDate: startDate || null,
        endDate: endDate || null,
        platforms,
        postIds: selectedPostIds,
        hashtags: hashtags
          .split(/[\s,]+/)
          .map((h) => h.trim())
          .filter(Boolean),
      });
      setName('');
      setDescription('');
      setHashtags('');
      setSelectedPostIds([]);
      setSelectedId(res.campaign.id);
      notify('Campaign created.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create campaign.', 'error');
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !baseUrl.trim()) return;
    try {
      await api.addCampaignTrackingLink(token, selectedId, {
        label: linkLabel.trim() || utmSource,
        baseUrl: baseUrl.trim(),
        utmSource,
        utmMedium,
        utmCampaign: utmCampaign.trim() || 'campaign',
      });
      setLinkLabel('');
      setBaseUrl('');
      notify('UTM tracking link created.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid tracking URL.', 'error');
    }
  };

  const updateStatus = async (id: string, status: CampaignStatus) => {
    try {
      await api.updateSmmCampaign(token, id, { status });
      notify(`Campaign marked ${status}.`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update campaign status.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSmmCampaign(token, deleteTarget.id);
      if (selectedId === deleteTarget.id) setSelectedId(null);
      notify('Campaign deleted.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete campaign.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const activeCampaign = campaigns.find((c) => c.id === selectedId) ?? null;
  const activePerf = activeCampaign ? perfMap[activeCampaign.id] : null;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">Campaigns & UTM Tracking</h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Plan organic campaigns, assign posts, organize hashtags, and build verified UTM tracking
          links. Paid ad creation is intentionally excluded.
        </p>
      </div>

      <form onSubmit={handleCreate} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-bold text-slate-900">Create Campaign</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Campaign name (e.g. Winter Sale 2026)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Campaign description"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            value={hashtags}
            onChange={(e) => setHashtags(e.target.value)}
            placeholder="Hashtags (e.g. #sale #rongdhonu)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SMM_PLATFORMS.map((p) => {
            const on = platforms.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() =>
                  setPlatforms((prev) =>
                    prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
                  )
                }
                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold uppercase ${
                  on
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-500'
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
        {posts.length > 0 && (
          <div className="text-xs">
            <span className="font-semibold text-slate-600">Assign existing posts:</span>
            <div className="mt-1.5 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
              {posts.slice(0, 15).map((p) => (
                <label
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]"
                >
                  <input
                    type="checkbox"
                    checked={selectedPostIds.includes(p.id)}
                    onChange={() =>
                      setSelectedPostIds((prev) =>
                        prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                      )
                    }
                  />
                  {(p.title || p.caption).slice(0, 28)}
                </label>
              ))}
            </div>
          </div>
        )}
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Create Campaign
        </button>
      </form>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading campaigns...
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <div className="space-y-2">
            {campaigns.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                No campaigns created yet.
              </div>
            ) : (
              campaigns.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selectedId === c.id
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-slate-900">{c.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                      {c.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {c.platforms.join(', ') || 'All'} · {c.trackingLinks.length} links
                  </div>
                </button>
              ))
            )}
          </div>

          {activeCampaign && activePerf && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">{activeCampaign.name}</h3>
                  <p className="text-xs text-slate-600">
                    {activeCampaign.description || 'No description'}
                  </p>
                  {activeCampaign.hashtags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {activeCampaign.hashtags.map((h) => (
                        <span
                          key={h}
                          className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={activeCampaign.status}
                    onChange={(e) =>
                      void updateStatus(activeCampaign.id, e.target.value as CampaignStatus)
                    }
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                    <option value="archived">Archived</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeCampaign)}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: 'Assigned Posts', value: activePerf.assignedPosts },
                  { label: 'Published', value: activePerf.publishedPosts },
                  { label: 'Clicks Recorded', value: activePerf.clicks },
                  { label: 'Conversions', value: activePerf.conversions },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl bg-slate-50 p-3">
                    <div className="text-[11px] text-slate-500">{stat.label}</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">{activePerf.metricsNote}</p>

              <form onSubmit={handleAddLink} className="space-y-2.5 border-t border-slate-200 pt-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Link2 className="h-3.5 w-3.5 text-blue-600" />
                  UTM Tracking Link Builder
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <input
                    required
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://yoursite.com/product"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs lg:col-span-2"
                  />
                  <input
                    value={utmSource}
                    onChange={(e) => setUtmSource(e.target.value)}
                    placeholder="utm_source"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={utmMedium}
                    onChange={(e) => setUtmMedium(e.target.value)}
                    placeholder="utm_medium"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={utmCampaign}
                    onChange={(e) => setUtmCampaign(e.target.value)}
                    placeholder="utm_campaign"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder="Label (e.g. FB Reel)"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Build UTM Link
                  </button>
                </div>
              </form>

              {activeCampaign.trackingLinks.length > 0 && (
                <div className="space-y-2">
                  {activeCampaign.trackingLinks.map((lnk) => (
                    <div
                      key={lnk.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900">{lnk.label}</div>
                        <div className="truncate font-mono text-[11px] text-slate-500">
                          {lnk.fullUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(lnk.fullUrl);
                          notify('UTM link copied.', 'success');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Campaign"
        message={`Delete campaign "${deleteTarget?.name ?? ''}"? Assigned posts will not be deleted.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

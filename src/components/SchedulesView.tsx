import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { api, ApiError, formatShortTime, safeExternalHref } from '../lib/api';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  PREDEFINED_NICHES,
  type AutomationSchedule,
  type ConnectionSummary,
  type PlatformId,
  type ScheduleRunProgress,
} from '../types';
import { PlatformIcon } from './PlatformIcon';

interface SchedulesViewProps {
  token: string;
  niches: string[];
  connections: ConnectionSummary[];
  schedules: AutomationSchedule[];
  onRefresh: () => Promise<void>;
}

export function SchedulesView({
  token,
  niches,
  connections,
  schedules,
  onRefresh,
}: SchedulesViewProps) {
  const availableNiches = niches.length > 0 ? niches : [...PREDEFINED_NICHES];
  const connectedPlatforms = useMemo(
    () =>
      ALL_PLATFORMS.filter((p) =>
        connections.some((c) => c.platform === p && c.hasCredentials && c.enabled)
      ),
    [connections]
  );

  const [name, setName] = useState('');
  const [niche, setNiche] = useState<string>(availableNiches[0]);
  const [customKeywords, setCustomKeywords] = useState('');
  const [customInstruction, setCustomInstruction] = useState('');
  const [postsPerDay, setPostsPerDay] = useState(3);
  const [allConnectedPlatforms, setAllConnectedPlatforms] = useState(true);
  const [targetPlatforms, setTargetPlatforms] = useState<PlatformId[]>(connectedPlatforms);
  const prevConnectedRef = useRef<PlatformId[]>(connectedPlatforms);
  const [publishBlogFirst, setPublishBlogFirst] = useState(true);
  const [autoAttachFreeImage, setAutoAttachFreeImage] = useState(true);
  const [smartLinkUrl, setSmartLinkUrl] = useState('');
  const [smartLinkText, setSmartLinkText] = useState('');
  const [editingSmartLinkId, setEditingSmartLinkId] = useState<string | null>(null);
  const [editSmartLinkUrl, setEditSmartLinkUrl] = useState('');
  const [editSmartLinkText, setEditSmartLinkText] = useState('');
  const [savingSmartLinkId, setSavingSmartLinkId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [progressByScheduleId, setProgressByScheduleId] = useState<
    Record<string, ScheduleRunProgress>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const prevStatusRef = useRef<Record<string, ScheduleRunProgress['status']>>({});

  useEffect(() => {
    const prev = prevConnectedRef.current;
    const newlyConnected = connectedPlatforms.filter((p) => !prev.includes(p));
    setTargetPlatforms((current) => {
      const stillConnected = current.filter((p) => connectedPlatforms.includes(p));
      return Array.from(new Set([...stillConnected, ...newlyConnected]));
    });
    prevConnectedRef.current = connectedPlatforms;
  }, [connectedPlatforms]);

  useEffect(() => {
    if (!availableNiches.includes(niche)) {
      setNiche(availableNiches[0]);
    }
  }, [availableNiches, niche]);

  const hasActiveProgress = useMemo(
    () =>
      Object.values(progressByScheduleId).some(
        (item) => item.status === 'running' || item.status === 'queued'
      ),
    [progressByScheduleId]
  );

  // Sync any active or recently finished progress on mount
  useEffect(() => {
    let cancelled = false;
    async function loadInitialProgress() {
      try {
        const res = await api.getSchedulesProgress(token);
        if (cancelled) return;
        const map: Record<string, ScheduleRunProgress> = {};
        for (const item of res.progress) {
          map[item.scheduleId] = item;
          prevStatusRef.current[item.scheduleId] = item.status;
        }
        setProgressByScheduleId(map);
      } catch {
        // Silent best-effort sync
      }
    }
    void loadInitialProgress();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Poll every 1s while any schedule run is active (manual or background cron)
  useEffect(() => {
    if (!runningId && !hasActiveProgress) return;
    let cancelled = false;

    async function pollOnce() {
      try {
        const res = await api.getSchedulesProgress(token);
        if (cancelled) return;
        const nextMap: Record<string, ScheduleRunProgress> = {};
        let backgroundFinished = false;

        for (const item of res.progress) {
          nextMap[item.scheduleId] = item;
          const prevStatus = prevStatusRef.current[item.scheduleId];
          if (
            (prevStatus === 'running' || prevStatus === 'queued') &&
            (item.status === 'completed' || item.status === 'failed') &&
            runningId !== item.scheduleId
          ) {
            backgroundFinished = true;
          }
          prevStatusRef.current[item.scheduleId] = item.status;
        }

        setProgressByScheduleId((prev) => {
          // Keep freshly triggered optimistic state until server returns an entry for it
          if (runningId && !nextMap[runningId] && prev[runningId]) {
            nextMap[runningId] = prev[runningId];
          }
          return nextMap;
        });

        if (backgroundFinished) {
          void onRefreshRef.current();
        }
      } catch {
        // Ignore transient poll errors
      }
    }

    void pollOnce();
    const timer = setInterval(() => {
      void pollOnce();
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [token, runningId, hasActiveProgress]);

  function togglePlatform(p: PlatformId) {
    if (!connectedPlatforms.includes(p)) return;
    setTargetPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const chosenConnected = targetPlatforms.filter((p) => connectedPlatforms.includes(p));
    if (!allConnectedPlatforms && chosenConnected.length === 0) {
      setError('Select at least one connected app or enable "All connected apps".');
      return;
    }
    setCreating(true);
    try {
      await api.createSchedule(token, {
        name: name.trim() || `${niche} Daily Dispatch`,
        niche,
        customKeywords,
        customInstruction: customInstruction.trim() || undefined,
        postsPerDay,
        targetPlatforms: allConnectedPlatforms ? connectedPlatforms : chosenConnected,
        allConnectedPlatforms,
        publishBlogFirst,
        autoAttachFreeImage,
        smartLinkUrl: smartLinkUrl.trim() || undefined,
        smartLinkText: smartLinkUrl.trim() && smartLinkText.trim() ? smartLinkText.trim() : undefined,
      });
      setName('');
      setCustomKeywords('');
      setCustomInstruction('');
      setSmartLinkUrl('');
      setSmartLinkText('');
      await onRefresh();
      setNotice('24-hour automated schedule created.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create schedule.');
    } finally {
      setCreating(false);
    }
  }

  function startEditSmartLink(sched: AutomationSchedule) {
    setError(null);
    setNotice(null);
    setEditingSmartLinkId(sched.id);
    setEditSmartLinkUrl(sched.smartLinkUrl ?? '');
    setEditSmartLinkText(sched.smartLinkText ?? '');
  }

  async function handleSaveRuleSmartLink(schedId: string) {
    setError(null);
    setNotice(null);
    setSavingSmartLinkId(schedId);
    try {
      await api.updateSchedule(token, schedId, {
        smartLinkUrl: editSmartLinkUrl.trim() || null,
        smartLinkText: editSmartLinkUrl.trim() && editSmartLinkText.trim() ? editSmartLinkText.trim() : null,
      });
      setEditingSmartLinkId(null);
      await onRefresh();
      setNotice(
        editSmartLinkUrl.trim()
          ? 'Blogger Smartlink updated for this automation rule.'
          : 'Blogger Smartlink removed from this automation rule.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update Smartlink.');
    } finally {
      setSavingSmartLinkId(null);
    }
  }

  async function handleToggle(sched: AutomationSchedule) {
    setError(null);
    try {
      await api.toggleSchedule(token, sched.id, !sched.active);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to toggle schedule.');
    }
  }

  async function handleRunNow(sched: AutomationSchedule) {
    setError(null);
    setNotice(null);
    setRunningId(sched.id);
    const nowIso = new Date().toISOString();
    prevStatusRef.current[sched.id] = 'running';
    setProgressByScheduleId((prev) => ({
      ...prev,
      [sched.id]: {
        scheduleId: sched.id,
        userId: sched.userId,
        status: 'running',
        percent: 5,
        stepIndex: 1,
        totalSteps: 5,
        stageLabel: 'Step 1/5 · Starting daily automation rule...',
        startedAt: nowIso,
        updatedAt: nowIso,
      },
    }));

    try {
      const res = await api.runScheduleNow(token, sched.id);
      const finishedProgress = await api.getSchedulesProgress(token).catch(() => null);
      if (finishedProgress) {
        const nextMap: Record<string, ScheduleRunProgress> = {};
        for (const item of finishedProgress.progress) {
          nextMap[item.scheduleId] = item;
          prevStatusRef.current[item.scheduleId] = item.status;
        }
        setProgressByScheduleId(nextMap);
      }
      await onRefresh();
      setNotice(`Schedule "${sched.name}" ran and generated "${res.post.topic}".`);
    } catch (err) {
      const finishedProgress = await api.getSchedulesProgress(token).catch(() => null);
      if (finishedProgress) {
        const nextMap: Record<string, ScheduleRunProgress> = {};
        for (const item of finishedProgress.progress) {
          nextMap[item.scheduleId] = item;
          prevStatusRef.current[item.scheduleId] = item.status;
        }
        setProgressByScheduleId(nextMap);
      }
      setError(err instanceof ApiError ? err.message : 'Schedule run failed.');
    } finally {
      setRunningId(null);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api.deleteSchedule(token, id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete schedule.');
    }
  }

  const intervalHours = (24 / Math.max(1, postsPerDay)).toFixed(1).replace(/\.0$/, '');

  return (
    <div className="space-y-6 min-w-0">
      {/* Create Schedule Rule */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5"
      >
        <div className="border-b border-slate-200 pb-4">
          <h2 className="text-base font-semibold text-slate-900">
            New 24-Hour Automated Daily Rule
          </h2>
          <p className="text-sm text-slate-500 mt-0.5 break-words">
            Automatically discovers fresh non-duplicate trending sub-topics via Google Search Grounding and dispatches with account failover on an even 24-hour cadence.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Rule Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Morning Tech Wire"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Niche</label>
            <select
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {availableNiches.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Focus Keywords (Optional)
            </label>
            <input
              type="text"
              value={customKeywords}
              onChange={(e) => setCustomKeywords(e.target.value)}
              placeholder="e.g. AI chips, robotics"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Cadence ({postsPerDay}/day · every {intervalHours}h)
            </label>
            <input
              type="range"
              min={1}
              max={12}
              value={postsPerDay}
              onChange={(e) => setPostsPerDay(Number(e.target.value))}
              className="w-full mt-2 accent-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Custom AI Instructions for This Automation Rule (Optional)
          </label>
          <input
            type="text"
            maxLength={1000}
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="e.g. Write in Bengali or English, highlight practical business impact, keep CTA concise..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
          <div className="flex items-start gap-2">
            <Link2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">
                Blogger Smartlink — Adsterra / Monetag (Optional)
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                When this rule posts to Blogger, your Smartlink is automatically wrapped behind the post cover image, lead summary text, and mid/end article text links.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Smartlink URL (http:// or https://)
              </label>
              <input
                type="url"
                value={smartLinkUrl}
                onChange={(e) => setSmartLinkUrl(e.target.value)}
                placeholder="https://... (paste your Adsterra / Monetag Smartlink)"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Linked Text / CTA Label (Optional)
              </label>
              <input
                type="text"
                maxLength={180}
                value={smartLinkText}
                onChange={(e) => setSmartLinkText(e.target.value)}
                placeholder="e.g. 👉 Read Full Story & Exclusive Update →"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 pt-1">
          <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={allConnectedPlatforms}
              onChange={(e) => setAllConnectedPlatforms(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900 block">
                Post to all connected apps (Auto-sync)
              </strong>
              Automatically publishes to every blog &amp; social app you connect now or later, and
              skips unconnected apps.
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={publishBlogFirst}
              onChange={(e) => setPublishBlogFirst(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900 block">Blog-first link sharing</strong>
              Publish full article to Blogger/WordPress first, then post Headline + 2-line teaser +
              live Blog link on connected social channels.
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={autoAttachFreeImage}
              onChange={(e) => setAutoAttachFreeImage(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900 block">
                Auto-attach copyright-free photo (Optional)
              </strong>
              Automatically attaches a public-domain / Creative Commons image across connected blogs
              and social channels (uncheck for text + link only).
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 mr-1">
              {allConnectedPlatforms ? 'Active Connected Apps:' : 'Target Connected Channels:'}
            </span>
            {ALL_PLATFORMS.map((p) => {
              const isConnected = connectedPlatforms.includes(p);
              const active = allConnectedPlatforms
                ? isConnected
                : isConnected && targetPlatforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  disabled={!isConnected || allConnectedPlatforms}
                  onClick={() => togglePlatform(p)}
                  title={
                    isConnected
                      ? allConnectedPlatforms
                        ? 'Included automatically because this app is connected'
                        : 'Click to toggle this connected channel'
                      : 'Not connected in Connections'
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : isConnected
                        ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                  }`}
                >
                  <PlatformIcon platform={p} className="w-3.5 h-3.5" />
                  <span>{PLATFORM_META[p].shortName}</span>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={
              creating ||
              (!allConnectedPlatforms &&
                targetPlatforms.filter((p) => connectedPlatforms.includes(p)).length === 0)
            }
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Creating...' : 'Create Automation Rule'}</span>
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
            {notice}
          </div>
        )}
      </form>

      {/* Active Rules Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Configured Daily Rules ({schedules.length})
          </h3>
          <span className="text-xs text-slate-500">
            Background cron evaluates due rules every 60 seconds
          </span>
        </div>

        {schedules.length === 0 ? (
          <div className="p-8 sm:p-10 text-center">
            <CalendarClock className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2.5 text-sm font-medium text-slate-900">No automation rules yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Add a 24-hour rule above to continuously research and publish fresh stories.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {schedules.map((sched) => {
              const liveProgress = progressByScheduleId[sched.id];
              const isActivelyRunning =
                runningId === sched.id ||
                liveProgress?.status === 'running' ||
                liveProgress?.status === 'queued';
              const pct = liveProgress ? Math.max(0, Math.min(100, liveProgress.percent)) : 0;
              const spacingHrs = (24 / Math.max(1, sched.postsPerDay))
                .toFixed(1)
                .replace(/\.0$/, '');

              const progressToneClasses =
                liveProgress?.status === 'failed'
                  ? 'border-red-200 bg-red-50/70'
                  : liveProgress?.status === 'completed'
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : liveProgress?.status === 'queued'
                      ? 'border-amber-200 bg-amber-50/70'
                      : 'border-blue-200 bg-blue-50/70';

              const progressBarValueClasses =
                liveProgress?.status === 'failed'
                  ? '[&::-webkit-progress-value]:bg-red-600 [&::-moz-progress-bar]:bg-red-600'
                  : liveProgress?.status === 'completed'
                    ? '[&::-webkit-progress-value]:bg-emerald-600 [&::-moz-progress-bar]:bg-emerald-600'
                    : liveProgress?.status === 'queued'
                      ? '[&::-webkit-progress-value]:bg-amber-500 [&::-moz-progress-bar]:bg-amber-500'
                      : '[&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600';

              return (
                <div
                  key={sched.id}
                  className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="text-sm font-semibold text-slate-900 break-words">
                        {sched.name}
                      </h4>
                      <span
                        className={`text-xs font-medium ${
                          sched.active ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {sched.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span>{sched.niche}</span>
                      {sched.customKeywords && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Keywords: {sched.customKeywords}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>
                        {sched.postsPerDay} posts / 24h (every {spacingHrs}h)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {sched.publishBlogFirst !== false ? 'Blog-first link sharing' : 'Independent captions'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {sched.autoAttachFreeImage !== false ? 'Auto free photo' : 'Manual photo only'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{sched.totalRuns} total runs</span>
                    </div>
                    {sched.customInstruction && (
                      <div className="text-xs text-slate-600 break-words">
                        AI Instruction: {sched.customInstruction}
                      </div>
                    )}
                    {(() => {
                      const validRuleSmartLink = sched.smartLinkUrl
                        ? safeExternalHref(sched.smartLinkUrl)
                        : null;
                      if (!validRuleSmartLink) return null;
                      return (
                        <div className="text-xs text-blue-700 flex flex-wrap items-center gap-1.5 break-all">
                          <Link2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-medium text-slate-700">Blogger Smartlink:</span>
                          <a
                            href={validRuleSmartLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono hover:underline"
                          >
                            {validRuleSmartLink}
                          </a>
                          {sched.smartLinkText && (
                            <span className="text-slate-500">· Text: “{sched.smartLinkText}”</span>
                          )}
                        </div>
                      );
                    })()}
                    {editingSmartLinkId === sched.id && (
                      <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                        <div className="text-xs font-semibold text-slate-800">
                          Edit Blogger Smartlink (Image &amp; Text Link)
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <input
                            type="url"
                            value={editSmartLinkUrl}
                            onChange={(e) => setEditSmartLinkUrl(e.target.value)}
                            placeholder="https://... (leave empty to remove)"
                            className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <input
                            type="text"
                            maxLength={180}
                            value={editSmartLinkText}
                            onChange={(e) => setEditSmartLinkText(e.target.value)}
                            placeholder="Linked CTA text (optional)"
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={savingSmartLinkId === sched.id}
                            onClick={() => handleSaveRuleSmartLink(sched.id)}
                            className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                          >
                            {savingSmartLinkId === sched.id ? 'Saving...' : 'Save Smartlink'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSmartLinkId(null)}
                            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                      <span className="break-words">
                        Channels:{' '}
                        {sched.allConnectedPlatforms
                          ? `All connected apps (${
                              connectedPlatforms.length > 0
                                ? connectedPlatforms
                                    .map((p) => PLATFORM_META[p]?.shortName ?? p)
                                    .join(', ')
                                : 'none connected yet'
                            })`
                          : sched.targetPlatforms
                              .map((p) => PLATFORM_META[p]?.shortName ?? p)
                              .join(', ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Next run: {formatShortTime(sched.nextRunAt)}</span>
                      {sched.lastRunAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Last run: {formatShortTime(sched.lastRunAt)}</span>
                        </>
                      )}
                    </div>
                    {sched.recentTopics.length > 0 && (
                      <div className="text-xs text-slate-500 break-words">
                        Recent topics avoided for uniqueness: {sched.recentTopics.slice(0, 3).join(' · ')}
                      </div>
                    )}

                    {liveProgress && (
                      <div
                        className={`mt-2.5 p-3 rounded-lg border space-y-2 ${progressToneClasses}`}
                      >
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2 min-w-0 font-medium text-slate-900">
                            {liveProgress.status === 'completed' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : liveProgress.status === 'failed' ? (
                              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            ) : (
                              <Loader2
                                className={`w-3.5 h-3.5 animate-spin shrink-0 ${
                                  liveProgress.status === 'queued'
                                    ? 'text-amber-600'
                                    : 'text-blue-600'
                                }`}
                              />
                            )}
                            <span className="truncate">{liveProgress.stageLabel}</span>
                          </div>
                          <span className="font-mono font-semibold tabular-nums text-slate-800 shrink-0">
                            {pct}%
                          </span>
                        </div>

                        <progress
                          value={pct}
                          max={100}
                          aria-label={`Progress for ${sched.name}: ${pct}%`}
                          className={`block w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-white/90 [&::-webkit-progress-value]:transition-all [&::-webkit-progress-value]:duration-300 ${progressBarValueClasses}`}
                        />

                        {(liveProgress.topic || liveProgress.detail || liveProgress.error) && (
                          <div className="text-[11px] leading-snug text-slate-600 space-y-0.5 break-words">
                            {liveProgress.topic && (
                              <div>
                                <span className="font-medium text-slate-700">Topic:</span>{' '}
                                {liveProgress.topic}
                              </div>
                            )}
                            {liveProgress.detail && <div>{liveProgress.detail}</div>}
                            {liveProgress.error && (
                              <div className="text-red-700 font-medium">{liveProgress.error}</div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isActivelyRunning}
                      onClick={() => handleRunNow(sched)}
                      className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums"
                    >
                      {isActivelyRunning ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {liveProgress?.status === 'queued'
                              ? `Queued (${pct}%)`
                              : `Running (${pct || 5}%)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Trigger Now</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        editingSmartLinkId === sched.id
                          ? setEditingSmartLinkId(null)
                          : startEditSmartLink(sched)
                      }
                      className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{sched.smartLinkUrl ? 'Edit Smartlink' : 'Add Smartlink'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggle(sched)}
                      className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {sched.active ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(sched.id)}
                      aria-label={`Delete ${sched.name}`}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg border border-transparent hover:border-red-200 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ActivityLog,
  type AutomationSchedule,
  type PlatformId,
  type PlatformPublishResult,
  type PostRecord,
  type PostStatus,
  type ScheduleRunProgress,
} from '../src/types.ts';
import { runDueCustomPosts } from './customPosts.ts';
import { decryptCredentials } from './crypto.ts';
import { isCloudflareWorkerRuntime } from './env.ts';
import { researchAndGenerateBundle } from './gemini.ts';
import {
  buildBlogLinkedSocialContent,
  publishWithFailover,
  sortPlatformsBlogFirst,
  type ImageByteCache,
} from './publishers.ts';
import {
  fetchSourceFromUrl,
  normalizeTopicForDedupe,
  type ExtractedSourceContext,
} from './sourceFetch.ts';
import { runWorkflowReminderSweep } from './smmExtended.ts';
import { appendLog, refreshDbFromD1, saveDb } from './store.ts';

const FINISHED_PROGRESS_TTL_MS = 90_000;

const globalProgressCache = globalThis as typeof globalThis & {
  __postpulseScheduleProgress?: Map<string, ScheduleRunProgress>;
};

const scheduleProgressMap: Map<string, ScheduleRunProgress> =
  (globalProgressCache.__postpulseScheduleProgress ??= new Map());

function pruneExpiredScheduleProgress(): void {
  const now = Date.now();
  for (const [id, entry] of scheduleProgressMap.entries()) {
    if (entry.status === 'completed' || entry.status === 'failed') {
      const updatedMs = new Date(entry.updatedAt).getTime();
      if (Number.isFinite(updatedMs) && now - updatedMs > FINISHED_PROGRESS_TTL_MS) {
        scheduleProgressMap.delete(id);
      }
    }
  }
}

function updateScheduleProgress(
  schedule: Pick<AutomationSchedule, 'id' | 'userId'>,
  patch: Partial<ScheduleRunProgress>
): void {
  pruneExpiredScheduleProgress();
  const prev = scheduleProgressMap.get(schedule.id);
  const nowIso = new Date().toISOString();
  scheduleProgressMap.set(schedule.id, {
    scheduleId: schedule.id,
    userId: schedule.userId,
    status: patch.status ?? prev?.status ?? 'running',
    percent: Math.max(0, Math.min(100, Math.round(patch.percent ?? prev?.percent ?? 0))),
    stepIndex: patch.stepIndex ?? prev?.stepIndex ?? 1,
    totalSteps: patch.totalSteps ?? prev?.totalSteps ?? 5,
    stageLabel: patch.stageLabel ?? prev?.stageLabel ?? 'Running...',
    detail: 'detail' in patch ? patch.detail : prev?.detail,
    topic: 'topic' in patch ? patch.topic : prev?.topic,
    startedAt: patch.startedAt ?? prev?.startedAt ?? nowIso,
    updatedAt: nowIso,
    error: 'error' in patch ? patch.error : prev?.error,
  });
}

export function getUserScheduleProgress(userId: string): ScheduleRunProgress[] {
  pruneExpiredScheduleProgress();
  const items: ScheduleRunProgress[] = [];
  for (const entry of scheduleProgressMap.values()) {
    if (entry.userId === userId) {
      items.push(entry);
    }
  }
  return items;
}

const runningScheduleIds = new Set<string>();

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function getHourInTimeZone(date: Date, timeZone?: string): number {
  const safeTz = timeZone && isValidTimeZone(timeZone) ? timeZone : 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      hour12: false,
      hour: '2-digit',
    }).formatToParts(date);
    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    return rawHour === 24 ? 0 : rawHour;
  } catch {
    return date.getUTCHours();
  }
}

export function isWithinPostingWindow(
  date: Date,
  schedule: Pick<AutomationSchedule, 'timezone' | 'activeStartHour' | 'activeEndHour'>
): boolean {
  const start = schedule.activeStartHour;
  const end = schedule.activeEndHour;
  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start === end
  ) {
    return true;
  }
  const hour = getHourInTimeZone(date, schedule.timezone);
  if (start < end) {
    return hour >= start && hour < end;
  }
  // Overnight window (e.g. 22 -> 06)
  return hour >= start || hour < end;
}

export function findNextWindowOpeningIso(
  schedule: Pick<AutomationSchedule, 'timezone' | 'activeStartHour' | 'activeEndHour'>,
  fromMs = Date.now()
): string {
  if (isWithinPostingWindow(new Date(fromMs), schedule)) {
    return new Date(fromMs).toISOString();
  }
  // Step forward in 15-minute increments (handles half-hour/45-min timezone offsets cleanly)
  const stepMs = 15 * 60 * 1000;
  for (let i = 1; i <= 104; i += 1) {
    const candidateMs = fromMs + i * stepMs;
    if (isWithinPostingWindow(new Date(candidateMs), schedule)) {
      return new Date(candidateMs).toISOString();
    }
  }
  return new Date(fromMs + 3600 * 1000).toISOString();
}

export function computeNextRunAt(
  schedule: Pick<AutomationSchedule, 'postsPerDay' | 'timezone' | 'activeStartHour' | 'activeEndHour'>,
  fromMs = Date.now()
): string {
  const intervalMs = Math.round((24 / Math.max(1, schedule.postsPerDay)) * 3600 * 1000);
  const candidateMs = fromMs + intervalMs;
  return findNextWindowOpeningIso(schedule, candidateMs);
}

function filterFreshRssSourceContext(
  extracted: ExtractedSourceContext,
  recentTopics: string[]
): ExtractedSourceContext {
  const items = extracted.rssItems ?? [];
  if (items.length === 0) return extracted;

  const normalizedRecent = recentTopics
    .map(normalizeTopicForDedupe)
    .filter((t) => t.length >= 6);

  const uncovered = items.filter((item) => {
    const normTitle = normalizeTopicForDedupe(item.title);
    if (!normTitle) return false;
    return !normalizedRecent.some(
      (prev) =>
        prev === normTitle ||
        (normTitle.length >= 12 && prev.includes(normTitle)) ||
        (prev.length >= 12 && normTitle.includes(prev))
    );
  });

  const selected = (uncovered.length > 0 ? uncovered : items).slice(0, 5);
  const lines = selected.map((item, idx) => {
    const metaParts = [item.date, item.link].filter(Boolean).join(' · ');
    return `${idx + 1}. ${item.title}${metaParts ? ` (${metaParts})` : ''}\n${item.summary}`;
  });

  const relatedSources = [{ title: extracted.title, uri: extracted.url }];
  for (const item of selected) {
    if (item.link && relatedSources.length < 6) {
      relatedSources.push({ title: item.title.slice(0, 120), uri: item.link });
    }
  }

  return {
    ...extracted,
    summary: `RSS/Atom Feed: ${extracted.title}\n\n${
      uncovered.length > 0 ? 'Fresh Uncovered Feed Stories' : 'Latest Feed Stories'
    } (Pick the single best story not covered before):\n${lines.join('\n\n')}`.slice(0, 4800),
    relatedSources,
    rssItems: selected,
  };
}

export async function runScheduleNow(schedule: AutomationSchedule): Promise<{
  post: PostRecord | null;
  error?: string;
}> {
  if (runningScheduleIds.has(schedule.id)) {
    return { post: null, error: 'Schedule is already executing.' };
  }

  runningScheduleIds.add(schedule.id);
  updateScheduleProgress(schedule, {
    status: 'running',
    percent: 8,
    stepIndex: 1,
    totalSteps: 5,
    stageLabel: 'Step 1/5 · Starting daily automation rule...',
    detail: undefined,
    topic: undefined,
    error: undefined,
    startedAt: new Date().toISOString(),
  });

  try {
    const db = await refreshDbFromD1();
    const freshSchedule = db.schedules.find((s) => s.id === schedule.id) ?? schedule;
    const storedUserKey = db.userGeminiKeys.find((k) => k.userId === freshSchedule.userId);
    const decryptedUserKey = storedUserKey
      ? decryptCredentials(storedUserKey.encryptedKey)?.apiKey?.trim() || null
      : null;
    if (storedUserKey && !decryptedUserKey) {
      throw new Error(
        'Your saved Gemini API key could not be decrypted after a server restart because ENCRYPTION_KEY is not set or changed. Please re-save your Gemini API key in Research Studio or Connections.'
      );
    }

    let sourceContext: ExtractedSourceContext | null = null;
    let allowedSourceHost: string | null = null;
    if (freshSchedule.rssFeedUrl) {
      try {
        allowedSourceHost = new URL(freshSchedule.rssFeedUrl).hostname;
      } catch {
        allowedSourceHost = null;
      }
      updateScheduleProgress(freshSchedule, {
        status: 'running',
        percent: 12,
        stepIndex: 1,
        totalSteps: 5,
        stageLabel: 'Step 1/5 · Reading configured RSS/Atom feed...',
        detail: freshSchedule.rssFeedUrl,
      });
      const extracted = await fetchSourceFromUrl(freshSchedule.rssFeedUrl);
      sourceContext = filterFreshRssSourceContext(extracted, freshSchedule.recentTopics);
    }

    const result = await researchAndGenerateBundle({
      niche: freshSchedule.niche,
      topic: freshSchedule.customKeywords || undefined,
      customInstruction: freshSchedule.customInstruction || undefined,
      autoAttachFreeImage: freshSchedule.autoAttachFreeImage !== false,
      avoidTopics: freshSchedule.recentTopics,
      userGeminiKey: decryptedUserKey,
      sourceContext,
      requireTrustedVerification: freshSchedule.trustedSourcesOnly !== false,
      allowedSourceHost,
      onProgress: (evt) => {
        updateScheduleProgress(freshSchedule, {
          status: evt.stage === 'queued' ? 'queued' : 'running',
          percent: evt.percent,
          stepIndex: evt.stepIndex,
          totalSteps: 5,
          stageLabel: evt.label,
          detail: evt.detail,
          topic: evt.topic,
        });
      },
    });

    const pendingLogs: Array<Omit<ActivityLog, 'id' | 'createdAt'>> = [];

    if (result.failoverNotes.length > 0) {
      for (const note of result.failoverNotes) {
        pendingLogs.push({
          userId: schedule.userId,
          type: 'failover',
          platform: 'gemini',
          scheduleId: schedule.id,
          status: 'warning',
          message: note,
        });
      }
    }

    const userConnections = db.connections.filter((c) => c.userId === freshSchedule.userId);
    const connectedEnabledPlatforms = Array.from(
      new Set(userConnections.filter((c) => c.enabled).map((c) => c.platform))
    );
    const selectedTargets = freshSchedule.allConnectedPlatforms
      ? connectedEnabledPlatforms
      : freshSchedule.targetPlatforms.filter((p) => connectedEnabledPlatforms.includes(p));

    const publishResults: PlatformPublishResult[] = [];
    const useBlogFirst = freshSchedule.publishBlogFirst !== false;
    const orderedPlatforms = useBlogFirst
      ? sortPlatformsBlogFirst(selectedTargets)
      : selectedTargets;

    if (freshSchedule.smartLinkUrl) {
      result.content.smartLinkUrl = freshSchedule.smartLinkUrl;
    }
    if (freshSchedule.smartLinkText) {
      result.content.smartLinkText = freshSchedule.smartLinkText;
    }

    let liveBlogUrl = result.content.blogPostUrl || '';

    if (orderedPlatforms.length === 0) {
      updateScheduleProgress(freshSchedule, {
        status: 'running',
        percent: 92,
        stepIndex: 5,
        totalSteps: 5,
        stageLabel: 'Step 5/5 · Saving generated draft (no enabled channels)...',
        detail: undefined,
        topic: result.chosenTopic,
      });
      pendingLogs.push({
        userId: schedule.userId,
        type: 'scheduler',
        platform: 'system',
        scheduleId: schedule.id,
        status: 'warning',
        message:
          'Draft generated, but no connected & enabled apps matched this rule. Add or enable accounts in Connections.',
      });
    }

    const sharedImageCache: ImageByteCache = new Map();

    for (let pIdx = 0; pIdx < orderedPlatforms.length; pIdx += 1) {
      const platform = orderedPlatforms[pIdx];
      const platformName = PLATFORM_META[platform]?.shortName ?? platform;
      const pct = Math.round(84 + ((pIdx + 0.5) / orderedPlatforms.length) * 12);
      updateScheduleProgress(freshSchedule, {
        status: 'running',
        percent: pct,
        stepIndex: 5,
        totalSteps: 5,
        stageLabel: `Step 5/5 · Publishing to ${platformName} (${pIdx + 1}/${orderedPlatforms.length})...`,
        detail: undefined,
        topic: result.chosenTopic,
      });

      const isBlogPlatform = platform === 'blogger' || platform === 'wordpress';
      const contentForPlatform =
        useBlogFirst && !isBlogPlatform && liveBlogUrl
          ? buildBlogLinkedSocialContent(result.content, liveBlogUrl, {
              appendUtm: Boolean(freshSchedule.appendUtmTracking),
              targetPlatform: platform,
              campaignHint: result.content.seoSlug,
            })
          : result.content;

      const outcome = await publishWithFailover({
        platform,
        connections: userConnections,
        content: contentForPlatform,
        sources: result.sources,
        imageCache: sharedImageCache,
      });
      publishResults.push(outcome.result);

      if (isBlogPlatform && outcome.result.status === 'success' && outcome.result.remoteUrl) {
        liveBlogUrl = outcome.result.remoteUrl;
        result.content.blogPostUrl = liveBlogUrl;
      }

      if (outcome.failoverNotes && outcome.failoverNotes.length > 0) {
        for (const note of outcome.failoverNotes) {
          pendingLogs.push({
            userId: schedule.userId,
            type: 'failover',
            platform,
            scheduleId: schedule.id,
            status: 'warning',
            message: note,
          });
        }
      }
      pendingLogs.push({
        userId: schedule.userId,
        type: outcome.result.status === 'rate_limited' ? 'rate_limit' : 'publish',
        platform,
        scheduleId: schedule.id,
        status:
          outcome.result.status === 'success'
            ? 'success'
            : outcome.result.status === 'skipped' || outcome.result.status === 'rate_limited'
              ? 'warning'
              : 'error',
        message: outcome.result.message,
        httpStatus: outcome.result.httpStatus,
        rateLimitRemaining: outcome.rateLimitRemaining,
        rateLimitResetAt: outcome.rateLimitResetAt,
      });
    }

    const successes = publishResults.filter((r) => r.status === 'success').length;
    const failures = publishResults.filter(
      (r) => r.status === 'failed' || r.status === 'rate_limited'
    ).length;

    let status: PostStatus = 'draft';
    if (successes > 0 && failures === 0) status = 'published';
    else if (successes > 0 && failures > 0) status = 'partial';
    else if (failures > 0) status = 'failed';

    const nowIso = new Date().toISOString();
    const nextRunIso = computeNextRunAt(freshSchedule, Date.now());

    const post: PostRecord = {
      id: `post_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      userId: schedule.userId,
      topic: result.chosenTopic,
      niche: schedule.niche,
      customInstruction: schedule.customInstruction,
      status,
      sourceMode: 'scheduled',
      scheduleId: schedule.id,
      sources: result.sources,
      content: result.content,
      publishResults,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    updateScheduleProgress(freshSchedule, {
      status: 'running',
      percent: 98,
      stepIndex: 5,
      totalSteps: 5,
      stageLabel: 'Step 5/5 · Saving post & activity logs...',
      detail: undefined,
      topic: result.chosenTopic,
    });

    await saveDb((draft) => {
      draft.posts.unshift(post);
      const target = draft.schedules.find((s) => s.id === schedule.id);
      if (target) {
        target.lastRunAt = nowIso;
        target.nextRunAt = nextRunIso;
        target.totalRuns += 1;
        target.recentTopics = [result.chosenTopic, ...target.recentTopics].slice(0, 30);
      }
      for (const entry of pendingLogs) {
        appendLog(draft, entry);
      }
      appendLog(draft, {
        userId: schedule.userId,
        type: 'scheduler',
        platform: 'gemini',
        postId: post.id,
        scheduleId: schedule.id,
        status: failures > 0 && successes === 0 ? 'warning' : 'success',
        message: `Automated schedule "${schedule.name}" generated "${result.chosenTopic}" (${successes} published, ${failures} failed).`,
      });
    });

    updateScheduleProgress(freshSchedule, {
      status: 'completed',
      percent: 100,
      stepIndex: 5,
      totalSteps: 5,
      stageLabel:
        orderedPlatforms.length === 0
          ? 'Completed · Draft saved'
          : `Completed · ${successes} published${failures > 0 ? `, ${failures} failed` : ''}`,
      detail: undefined,
      topic: result.chosenTopic,
    });

    return { post };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Automated schedule run failed.';
    const isVerificationSkip = /fact-check|trusted|skipped auto-publish|unverified/i.test(message);
    updateScheduleProgress(schedule, {
      status: 'failed',
      percent: 100,
      stepIndex: 5,
      totalSteps: 5,
      stageLabel: isVerificationSkip ? 'Skipped · Verification guard' : 'Run failed',
      error: message,
    });
    await saveDb((draft) => {
      const target = draft.schedules.find((s) => s.id === schedule.id);
      if (target) {
        target.lastRunAt = new Date().toISOString();
        target.nextRunAt = computeNextRunAt(target, Date.now());
      }
      appendLog(draft, {
        userId: schedule.userId,
        type: 'scheduler',
        platform: 'gemini',
        scheduleId: schedule.id,
        status: 'error',
        message: `Schedule "${schedule.name}" error: ${message}`,
      });
    }).catch(() => {});
    return { post: null, error: message };
  } finally {
    runningScheduleIds.delete(schedule.id);
  }
}

const INTER_SCHEDULE_GAP_MS = 2_500;
let activeDueSweep: Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> | null = null;

export async function runDueSchedules(userIdFilter?: string): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  if (activeDueSweep) {
    return activeDueSweep;
  }

  activeDueSweep = (async () => {
    const db = await refreshDbFromD1();
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const rawDue = db.schedules
      .filter((s) => {
        if (!s.active) return false;
        if (userIdFilter && s.userId !== userIdFilter) return false;
        const dueMs = new Date(s.nextRunAt).getTime();
        return Number.isFinite(dueMs) && dueMs <= nowMs;
      })
      .sort((a, b) => new Date(a.nextRunAt).getTime() - new Date(b.nextRunAt).getTime());

    const quietHoursDeferred = rawDue.filter((s) => !isWithinPostingWindow(nowDate, s));
    if (quietHoursDeferred.length > 0) {
      await saveDb((draft) => {
        for (const deferred of quietHoursDeferred) {
          const target = draft.schedules.find((item) => item.id === deferred.id);
          if (target) {
            target.nextRunAt = findNextWindowOpeningIso(target, nowMs);
          }
        }
      }).catch(() => {});
    }

    const due = rawDue.filter((s) => isWithinPostingWindow(nowDate, s));

    // On Cloudflare Workers Free Plan, always process at most 1 due rule per invocation
    // so external subrequests remain safely below the 50-subrequest per-invocation cap.
    const batch = isCloudflareWorkerRuntime() ? due.slice(0, 1) : due;

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < batch.length; i += 1) {
      const outcome = await runScheduleNow(batch[i]);
      if (outcome.post) succeeded += 1;
      else failed += 1;

      if (i < batch.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, INTER_SCHEDULE_GAP_MS));
      }
    }

    return { processed: batch.length, succeeded, failed };
  })().finally(() => {
    activeDueSweep = null;
  });

  return activeDueSweep;
}

let cronStarted = false;

export function startSchedulerCron(): void {
  if (cronStarted) return;
  cronStarted = true;
  const timer = setInterval(() => {
    void runDueSchedules().catch((err) => {
      console.error('Scheduler cron tick failed:', err);
    });
    void runDueCustomPosts().catch((err) => {
      console.error('Custom posts cron tick failed:', err);
    });
    void runWorkflowReminderSweep().catch((err) => {
      console.error('Workflow reminder cron tick failed:', err);
    });
  }, 60_000);
  timer.unref();
}

export function validatePlatformsArray(input: unknown): PlatformId[] {
  if (!Array.isArray(input)) return [];
  const filtered = input.filter(
    (item): item is PlatformId =>
      typeof item === 'string' && ALL_PLATFORMS.includes(item as PlatformId)
  );
  return Array.from(new Set(filtered));
}

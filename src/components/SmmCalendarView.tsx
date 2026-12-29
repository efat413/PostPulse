import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  Calendar as CalendarIcon,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Globe,
  Layers,
  List,
  Pause,
  PenSquare,
  Play,
  RefreshCw,
  Repeat,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  PLATFORM_META,
  type CalendarQueueSettings,
  type ConnectionSummary,
  type CustomPostRecord,
  type CustomPostRecurrence,
  type CustomPostStatus,
  type PlatformId,
  type ScheduleConflict,
} from '../types';
import { PlatformIcon } from './PlatformIcon';

type CalendarViewMode = 'month' | 'week' | 'day' | 'list';

const TIMEZONE_OPTIONS = [
  'UTC',
  'Asia/Dhaka',
  'Asia/Kolkata',
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
];

const STATUS_BADGE: Record<CustomPostStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  queued: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  partial: 'bg-amber-50 text-amber-700 border-amber-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-300',
};

const STATUS_DOT: Record<CustomPostStatus, string> = {
  draft: 'bg-slate-400',
  queued: 'bg-indigo-500',
  scheduled: 'bg-blue-500',
  published: 'bg-emerald-500',
  partial: 'bg-amber-500',
  failed: 'bg-red-500',
  cancelled: 'bg-slate-400',
};

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function getTzParts(iso: string, timeZone: string) {
  try {
    const d = new Date(iso);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const rawHour = get('hour') === '24' ? '00' : get('hour');
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      time: `${rawHour}:${get('minute')}`,
      hour: Number(rawHour),
      minute: Number(get('minute')),
    };
  } catch {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      dateKey: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
    };
  }
}

/** Converts a local wall-clock dateKey (YYYY-MM-DD) + time (HH:mm) in a given IANA timezone to a UTC ISO string. */
function wallTimeToUtcIso(dateKey: string, timeHHMM: string, timeZone: string): string | null {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = timeHHMM.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  const guessUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  try {
    const tzCheck = getTzParts(new Date(guessUtcMs).toISOString(), timeZone);
    const [cy, cm, cd] = tzCheck.dateKey.split('-').map(Number);
    const shownAsUtc = Date.UTC(cy, cm - 1, cd, tzCheck.hour, tzCheck.minute, 0);
    const offsetMs = shownAsUtc - guessUtcMs;
    return new Date(guessUtcMs - offsetMs).toISOString();
  } catch {
    return new Date(guessUtcMs).toISOString();
  }
}

function formatDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getEffectiveIso(post: CustomPostRecord): string {
  return post.scheduledAt || post.publishedAt || post.createdAt;
}

function formatDisplayTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

interface SmmCalendarViewProps {
  token: string;
  connections: ConnectionSummary[];
  onGoToComposer: () => void;
}

export function SmmCalendarView({
  token,
  connections,
  onGoToComposer,
}: SmmCalendarViewProps) {
  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const [posts, setPosts] = useState<CustomPostRecord[]>([]);
  const [conflicts, setConflicts] = useState<ScheduleConflict[]>([]);
  const [queueSettings, setQueueSettings] = useState<CalendarQueueSettings>({
    paused: false,
    defaultTimezone: browserTz,
    updatedAt: '',
  });
  const [cronSchedule, setCronSchedule] = useState('*/5 * * * *');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [togglingQueue, setTogglingQueue] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // View & filters
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [activeTz, setActiveTz] = useState<string>(browserTz);
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformId>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CustomPostStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Drag & Drop state
  const [draggingPostId, setDraggingPostId] = useState<string | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);

  // Reschedule / Details Modal
  const [modalPost, setModalPost] = useState<CustomPostRecord | null>(null);
  const [modalDate, setModalDate] = useState('');
  const [modalTime, setModalTime] = useState('12:00');
  const [modalTz, setModalTz] = useState(browserTz);
  const [modalRecurrence, setModalRecurrence] = useState<CustomPostRecurrence>('none');
  const [modalRecurrenceEnd, setModalRecurrenceEnd] = useState('');
  const [modalSaving, setModalSaving] = useState(false);

  // Bulk Schedule Modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  const [bulkStartDate, setBulkStartDate] = useState(() => {
    const t = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return formatDateKey(t);
  });
  const [bulkStartTime, setBulkStartTime] = useState('10:00');
  const [bulkIntervalHours, setBulkIntervalHours] = useState(24);
  const [bulkSaving, setBulkSaving] = useState(false);

  const timezoneChoices = useMemo(() => {
    const set = new Set([browserTz, activeTz, ...TIMEZONE_OPTIONS]);
    return Array.from(set);
  }, [browserTz, activeTz]);

  const connById = useMemo(() => {
    const m = new Map<string, ConnectionSummary>();
    for (const c of connections) m.set(c.id, c);
    return m;
  }, [connections]);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCalendarOverview(token);
      setPosts(res.posts);
      setConflicts(res.conflicts);
      setQueueSettings(res.queueSettings);
      if (res.queueSettings.defaultTimezone && res.queueSettings.updatedAt) {
        setActiveTz(res.queueSettings.defaultTimezone);
      }
      setCronSchedule(res.cronSchedule);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load content calendar.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  const conflictPostIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of conflicts) {
      set.add(c.postIdA);
      set.add(c.postIdB);
    }
    return set;
  }, [conflicts]);

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (platformFilter !== 'all') {
        const hasPlatform = p.targetConnectionIds.some(
          (cid) => connById.get(cid)?.platform === platformFilter
        );
        if (!hasPlatform) return false;
      }
      const dateKey = getTzParts(getEffectiveIso(p), activeTz).dateKey;
      if (dateFrom && dateKey < dateFrom) return false;
      if (dateTo && dateKey > dateTo) return false;
      return true;
    });
  }, [posts, statusFilter, platformFilter, dateFrom, dateTo, connById, activeTz]);

  const postsByDateKey = useMemo(() => {
    const map = new Map<string, CustomPostRecord[]>();
    for (const p of filteredPosts) {
      const dk = getTzParts(getEffectiveIso(p), activeTz).dateKey;
      const list = map.get(dk) ?? [];
      list.push(p);
      map.set(dk, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => getEffectiveIso(a).localeCompare(getEffectiveIso(b)));
    }
    return map;
  }, [filteredPosts, activeTz]);

  const queuedPosts = useMemo(
    () =>
      posts
        .filter((p) => p.status === 'queued')
        .sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || '')),
    [posts]
  );

  const scheduledCount = posts.filter((p) => p.status === 'scheduled').length;
  const draftCount = posts.filter((p) => p.status === 'draft').length;
  const publishedCount = posts.filter((p) => p.status === 'published').length;
  const failedCount = posts.filter((p) => p.status === 'failed' || p.status === 'partial').length;

  const todayKey = getTzParts(new Date().toISOString(), activeTz).dateKey;

  const monthCells = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const start = getMondayOfWeek(first);
    const cells: Array<{ date: Date; key: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      cells.push({
        date: d,
        key: formatDateKey(d),
        inMonth: d.getMonth() === cursorDate.getMonth(),
      });
    }
    return cells;
  }, [cursorDate]);

  const weekCells = useMemo(() => {
    const start = getMondayOfWeek(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { date: d, key: formatDateKey(d) };
    });
  }, [cursorDate]);

  const activeDayKey = formatDateKey(cursorDate);
  const activeDayPosts = useMemo(
    () => postsByDateKey.get(activeDayKey) ?? [],
    [postsByDateKey, activeDayKey]
  );

  function shiftCursor(dir: -1 | 1) {
    setCursorDate((prev) => {
      const d = new Date(prev);
      if (viewMode === 'month') d.setMonth(d.getMonth() + dir);
      else if (viewMode === 'week') d.setDate(d.getDate() + dir * 7);
      else d.setDate(d.getDate() + dir);
      return d;
    });
  }

  function openPostModal(post: CustomPostRecord) {
    const baseIso = post.scheduledAt || new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const tz = post.timezone || activeTz;
    const parts = getTzParts(baseIso, tz);
    setModalPost(post);
    setModalDate(parts.dateKey);
    setModalTime(parts.time);
    setModalTz(tz);
    setModalRecurrence(post.recurrence || 'none');
    setModalRecurrenceEnd(post.recurrenceEndAt ? post.recurrenceEndAt.slice(0, 10) : '');
  }

  async function handleSaveReschedule() {
    if (!modalPost) return;
    setError(null);
    setNotice(null);
    const utcIso = wallTimeToUtcIso(modalDate, modalTime, modalTz);
    if (!utcIso) {
      setError('Choose a valid date and time.');
      return;
    }
    if (new Date(utcIso).getTime() < Date.now() - 30_000) {
      setError('Cannot schedule or reschedule a post in the past.');
      return;
    }
    setModalSaving(true);
    try {
      const res = await api.rescheduleCustomPost(token, modalPost.id, {
        scheduledAt: utcIso,
        timezone: modalTz,
        recurrence: modalRecurrence,
        recurrenceEndAt: modalRecurrence !== 'none' && modalRecurrenceEnd ? `${modalRecurrenceEnd}T23:59:59Z` : null,
        status: modalPost.status === 'queued' ? 'queued' : 'scheduled',
      });
      setModalPost(null);
      setConflicts(res.conflicts);
      setNotice(`Scheduled for ${formatDisplayTime(utcIso, modalTz)} (${modalTz}).`);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reschedule post.');
    } finally {
      setModalSaving(false);
    }
  }

  async function handleDropOnDate(targetDateKey: string) {
    setDragOverDateKey(null);
    if (!draggingPostId) return;
    const post = posts.find((p) => p.id === draggingPostId);
    setDraggingPostId(null);
    if (!post || post.status === 'published') return;

    const existingParts = getTzParts(
      post.scheduledAt || new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      activeTz
    );
    const utcIso = wallTimeToUtcIso(targetDateKey, existingParts.time, activeTz);
    if (!utcIso) return;
    if (new Date(utcIso).getTime() < Date.now() - 30_000) {
      setError('Cannot drag a post onto a past date/time.');
      return;
    }

    setBusyId(post.id);
    setError(null);
    try {
      const res = await api.rescheduleCustomPost(token, post.id, {
        scheduledAt: utcIso,
        timezone: activeTz,
        status: post.status === 'queued' ? 'queued' : 'scheduled',
      });
      setConflicts(res.conflicts);
      setNotice(
        `Moved "${post.title || 'Post'}" to ${formatDisplayTime(utcIso, activeTz)} (${activeTz}).`
      );
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to move post.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleQueuePause() {
    setTogglingQueue(true);
    setError(null);
    try {
      const nextPaused = !queueSettings.paused;
      const res = await api.updateQueueSettings(token, { paused: nextPaused });
      setQueueSettings(res.queueSettings);
      setNotice(
        nextPaused
          ? 'Post queue paused on server. Queued posts will be held until you resume.'
          : 'Post queue resumed on server. Queued posts will run on schedule.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update queue state.');
    } finally {
      setTogglingQueue(false);
    }
  }

  async function handleTimezoneChange(nextTz: string) {
    setActiveTz(nextTz);
    try {
      const res = await api.updateQueueSettings(token, { defaultTimezone: nextTz });
      setQueueSettings(res.queueSettings);
    } catch {
      // Keep local selection even if preference save fails temporarily
    }
  }

  async function handleQueueSwap(index: number, dir: -1 | 1) {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= queuedPosts.length) return;
    const a = queuedPosts[index];
    const b = queuedPosts[targetIdx];
    setBusyId(a.id);
    setError(null);
    try {
      await api.swapQueuedPosts(token, a.id, b.id);
      setNotice('Queue order updated.');
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reorder queue.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulkScheduleSubmit() {
    setError(null);
    if (bulkSelectedIds.length === 0) {
      setError('Select at least one post for bulk scheduling.');
      return;
    }
    const utcIso = wallTimeToUtcIso(bulkStartDate, bulkStartTime, activeTz);
    if (!utcIso || new Date(utcIso).getTime() < Date.now() - 30_000) {
      setError('Bulk schedule start time must be in the future.');
      return;
    }
    setBulkSaving(true);
    try {
      const res = await api.bulkSchedulePosts(token, {
        postIds: bulkSelectedIds,
        startAt: utcIso,
        intervalHours: bulkIntervalHours,
        timezone: activeTz,
      });
      setShowBulkModal(false);
      setBulkSelectedIds([]);
      setConflicts(res.conflicts);
      setNotice(
        `Bulk scheduled ${res.updated.length} post(s) starting ${formatDisplayTime(utcIso, activeTz)}.`
      );
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk schedule failed.');
    } finally {
      setBulkSaving(false);
    }
  }

  async function handleRetryOrPublish(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    try {
      await api.publishCustomPostNow(token, post.id);
      setNotice(`Dispatched "${post.title || 'Post'}". Already-published accounts were preserved.`);
      setModalPost(null);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    try {
      await api.cancelCustomPost(token, post.id);
      setNotice(`Cancelled "${post.title || 'Post'}".`);
      setModalPost(null);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    try {
      await api.duplicateCustomPost(token, post.id);
      setNotice(`Duplicated "${post.title || 'Post'}" as a new draft.`);
      setModalPost(null);
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duplicate failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    try {
      await api.deleteCustomPost(token, post.id);
      setConfirmDeleteId(null);
      setModalPost(null);
      setNotice('Post deleted.');
      await loadCalendar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  }

  const bulkEligiblePosts = useMemo(
    () => posts.filter((p) => p.status !== 'published'),
    [posts]
  );

  const periodTitle = useMemo(() => {
    if (viewMode === 'month') {
      return cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    if (viewMode === 'week') {
      const start = weekCells[0].date;
      const end = weekCells[6].date;
      return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    if (viewMode === 'day') {
      return cursorDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    }
    return 'All Scheduled & Published Posts';
  }, [viewMode, cursorDate, weekCells]);

  return (
    <div className="space-y-5">
      {/* Top Action & Server Cron Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-slate-900">Server-side Content Scheduler</span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                queueSettings.paused
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {queueSettings.paused ? 'Queue Paused' : 'Queue Active'}
            </span>
          </div>
          <p className="text-xs text-slate-500 font-mono">
            Cloudflare Cron: {cronSchedule} · Persisted in D1 · Runs even when browser is closed
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={togglingQueue}
            onClick={() => void handleToggleQueuePause()}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 ${
              queueSettings.paused
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
            }`}
          >
            {queueSettings.paused ? (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Resume Queue</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause Queue</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg inline-flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Bulk Schedule</span>
          </button>
          <button
            type="button"
            onClick={onGoToComposer}
            className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5"
          >
            <PenSquare className="w-3.5 h-3.5" />
            <span>New Post</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-5 gap-px">
        {[
          { label: 'Scheduled', value: scheduledCount, tone: 'text-blue-600' },
          { label: 'In Queue', value: queuedPosts.length, tone: 'text-indigo-600' },
          { label: 'Drafts', value: draftCount, tone: 'text-slate-700' },
          { label: 'Published', value: publishedCount, tone: 'text-emerald-600' },
          { label: 'Failed / Partial', value: failedCount, tone: 'text-red-600' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white p-4 min-w-0">
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className={`mt-1 text-2xl font-semibold font-mono tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Conflict Warning Banner */}
      {conflicts.length > 0 && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="space-y-1">
            <div className="font-semibold">
              {conflicts.length} schedule conflict{conflicts.length === 1 ? '' : 's'} detected (within 15 min on same account)
            </div>
            <p className="text-amber-800">
              Drag posts to another day or adjust their schedule time to avoid overlapping posts on the same Page or account.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-xs font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Toolbar: View Switch + Date Nav + Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'month', label: 'Monthly', icon: CalendarIcon },
                { id: 'week', label: 'Weekly', icon: CalendarClock },
                { id: 'day', label: 'Daily', icon: CalendarIcon },
                { id: 'list', label: 'List', icon: List },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 ${
                  viewMode === id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {viewMode !== 'list' && (
              <>
                <button
                  type="button"
                  onClick={() => shiftCursor(-1)}
                  className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCursorDate(new Date())}
                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shiftCursor(1)}
                  className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <span className="text-sm font-semibold text-slate-900 ml-1">{periodTitle}</span>
            <button
              type="button"
              onClick={() => void loadCalendar()}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              title="Refresh calendar"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2.5 border-t border-slate-100">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as 'all' | PlatformId)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Platforms</option>
            {Object.entries(PLATFORM_META).map(([id, m]) => (
              <option key={id} value={id}>
                {m.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CustomPostStatus)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="queued">Queued</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="partial">Partial</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            title="From date"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            title="To date"
          />

          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={activeTz}
              onChange={(e) => void handleTimezoneChange(e.target.value)}
              className="flex-1 min-w-0 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {timezoneChoices.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Calendar Canvas */}
      {viewMode === 'month' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className="px-2 py-2 text-[11px] font-semibold text-slate-500 text-center"
              >
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-slate-200">
            {monthCells.map((cell) => {
              const items = postsByDateKey.get(cell.key) ?? [];
              const isToday = cell.key === todayKey;
              const isDragOver = dragOverDateKey === cell.key;
              return (
                <div
                  key={cell.key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverDateKey !== cell.key) setDragOverDateKey(cell.key);
                  }}
                  onDragLeave={() => {
                    if (dragOverDateKey === cell.key) setDragOverDateKey(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleDropOnDate(cell.key);
                  }}
                  className={`min-h-[108px] p-1.5 transition-colors ${
                    isDragOver
                      ? 'bg-blue-50 ring-2 ring-inset ring-blue-500'
                      : cell.inMonth
                        ? 'bg-white'
                        : 'bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                        isToday
                          ? 'bg-blue-600 text-white font-semibold'
                          : cell.inMonth
                            ? 'text-slate-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                    {items.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-400">{items.length}</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map((post) => {
                      const t = getTzParts(getEffectiveIso(post), activeTz).time;
                      const isConflict = conflictPostIds.has(post.id);
                      const draggable = post.status !== 'published';
                      return (
                        <button
                          key={post.id}
                          type="button"
                          draggable={draggable}
                          onDragStart={() => draggable && setDraggingPostId(post.id)}
                          onDragEnd={() => {
                            setDraggingPostId(null);
                            setDragOverDateKey(null);
                          }}
                          onClick={() => openPostModal(post)}
                          className={`w-full text-left px-1.5 py-1 rounded border text-[10px] leading-tight truncate flex items-center gap-1 transition-colors ${
                            isConflict
                              ? 'bg-amber-50 border-amber-300 text-amber-900'
                              : 'bg-slate-50 hover:bg-blue-50 border-slate-200 text-slate-800'
                          } ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[post.status]}`} />
                          <span className="font-mono text-slate-500 shrink-0">{t}</span>
                          <span className="truncate font-medium">
                            {post.title || post.caption}
                          </span>
                          {post.recurrence && post.recurrence !== 'none' && (
                            <Repeat className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                    {items.length > 3 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(cell.date);
                          setViewMode('day');
                        }}
                        className="text-[10px] font-medium text-blue-600 hover:underline px-1"
                      >
                        +{items.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500">
            Tip: Drag &amp; drop any scheduled, queued, or draft post onto a future date cell to reschedule it cleanly.
          </div>
        </div>
      )}

      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekCells.map((cell) => {
            const items = postsByDateKey.get(cell.key) ?? [];
            const isToday = cell.key === todayKey;
            const isDragOver = dragOverDateKey === cell.key;
            return (
              <div
                key={cell.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverDateKey !== cell.key) setDragOverDateKey(cell.key);
                }}
                onDragLeave={() => {
                  if (dragOverDateKey === cell.key) setDragOverDateKey(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropOnDate(cell.key);
                }}
                className={`bg-white border rounded-xl p-2.5 min-h-[260px] space-y-2 ${
                  isDragOver
                    ? 'border-blue-500 ring-2 ring-blue-200'
                    : isToday
                      ? 'border-blue-400'
                      : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {cell.date.toLocaleDateString('en-US', { weekday: 'short' })}
                  </span>
                  <span
                    className={`text-xs font-mono px-1.5 py-0.5 rounded ${
                      isToday ? 'bg-blue-600 text-white font-semibold' : 'text-slate-800'
                    }`}
                  >
                    {cell.date.getDate()}
                  </span>
                </div>
                {items.length === 0 ? (
                  <div className="text-[11px] text-slate-400 text-center py-6">No posts</div>
                ) : (
                  <div className="space-y-2">
                    {items.map((post) => {
                      const t = getTzParts(getEffectiveIso(post), activeTz).time;
                      const isConflict = conflictPostIds.has(post.id);
                      const draggable = post.status !== 'published';
                      return (
                        <button
                          key={post.id}
                          type="button"
                          draggable={draggable}
                          onDragStart={() => draggable && setDraggingPostId(post.id)}
                          onDragEnd={() => {
                            setDraggingPostId(null);
                            setDragOverDateKey(null);
                          }}
                          onClick={() => openPostModal(post)}
                          className={`w-full text-left p-2 rounded-lg border space-y-1 ${
                            isConflict
                              ? 'bg-amber-50 border-amber-300'
                              : 'bg-slate-50 hover:bg-blue-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="font-mono text-slate-600">{t}</span>
                            <span className={`w-2 h-2 rounded-full ${STATUS_DOT[post.status]}`} />
                          </div>
                          <div className="text-[11px] font-semibold text-slate-900 line-clamp-2">
                            {post.title || post.caption}
                          </div>
                          <div className="flex items-center gap-1 flex-wrap">
                            {post.targetConnectionIds.slice(0, 3).map((cid) => {
                              const c = connById.get(cid);
                              return c ? <PlatformIcon key={cid} platform={c.platform} className="w-3 h-3" /> : null;
                            })}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'day' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          {activeDayPosts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
              No posts scheduled or published on {activeDayKey} ({activeTz}).
            </div>
          ) : (
            activeDayPosts.map((post) => {
              const t = getTzParts(getEffectiveIso(post), activeTz).time;
              const isConflict = conflictPostIds.has(post.id);
              return (
                <div
                  key={post.id}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                    isConflict ? 'bg-amber-50/50 border-amber-300' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-lg shrink-0">
                      {t}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border capitalize ${STATUS_BADGE[post.status]}`}>
                          {post.status}
                        </span>
                        {isConflict && (
                          <span className="text-[10px] font-semibold text-amber-800 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Conflict
                          </span>
                        )}
                        {post.recurrence && post.recurrence !== 'none' && (
                          <span className="text-[10px] text-indigo-700 inline-flex items-center gap-1 capitalize">
                            <Repeat className="w-3 h-3" /> {post.recurrence}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {post.title || post.caption.slice(0, 60)}
                      </div>
                      <div className="text-xs text-slate-500 line-clamp-1">{post.caption}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPostModal(post)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0"
                  >
                    Manage
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {viewMode === 'list' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredPosts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No posts match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Post</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Targets</th>
                    <th className="px-4 py-2.5">Time ({activeTz})</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredPosts.map((post) => {
                    const isConflict = conflictPostIds.has(post.id);
                    const busy = busyId === post.id;
                    return (
                      <tr key={post.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 max-w-[260px]">
                          <div className="font-semibold text-slate-900 truncate">
                            {post.title || post.caption.slice(0, 48)}
                          </div>
                          {post.recurrence && post.recurrence !== 'none' && (
                            <div className="text-[10px] text-indigo-600 inline-flex items-center gap-1 capitalize mt-0.5">
                              <Repeat className="w-2.5 h-2.5" /> {post.recurrence}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border capitalize ${STATUS_BADGE[post.status]}`}>
                            {post.status}
                          </span>
                          {isConflict && (
                            <AlertTriangle className="inline w-3.5 h-3.5 text-amber-600 ml-1.5" />
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            {post.targetConnectionIds.slice(0, 4).map((cid) => {
                              const c = connById.get(cid);
                              return c ? <PlatformIcon key={cid} platform={c.platform} className="w-3.5 h-3.5" /> : null;
                            })}
                            {post.targetConnectionIds.length > 4 && (
                              <span className="text-[10px] text-slate-500">
                                +{post.targetConnectionIds.length - 4}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {formatDisplayTime(getEffectiveIso(post), activeTz)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {(post.status === 'failed' || post.status === 'partial') && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRetryOrPublish(post)}
                                className="px-2 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded"
                              >
                                Retry
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openPostModal(post)}
                              className="px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100"
                            >
                              Reschedule
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Post Queue Management Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Post Queue ({queuedPosts.length})
            </h2>
            <p className="text-xs text-slate-500">
              Reorder queued posts using the arrows to swap their scheduled server-side slots.
            </p>
          </div>
          {queueSettings.paused && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
              Paused
            </span>
          )}
        </div>

        {queuedPosts.length === 0 ? (
          <div className="p-5 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
            No posts currently in the queue. Add posts via &ldquo;Add to Queue&rdquo; in Custom Posts.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {queuedPosts.map((post, idx) => (
              <div key={post.id} className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0 flex items-center gap-3">
                  <span className="text-xs font-mono font-semibold text-slate-400 w-5 text-center">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {post.title || post.caption.slice(0, 56)}
                    </div>
                    <div className="text-[11px] font-mono text-indigo-700">
                      {post.scheduledAt ? formatDisplayTime(post.scheduledAt, activeTz) : 'Unassigned'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0 || busyId === post.id}
                    onClick={() => void handleQueueSwap(idx, -1)}
                    className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-30"
                    title="Move earlier"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === queuedPosts.length - 1 || busyId === post.id}
                    onClick={() => void handleQueueSwap(idx, 1)}
                    className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-30"
                    title="Move later"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openPostModal(post)}
                    className="px-2 py-1 text-[11px] border border-slate-200 rounded hover:bg-slate-50"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reschedule & Recurrence Modal */}
      {modalPost && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border capitalize ${STATUS_BADGE[modalPost.status]}`}>
                    {modalPost.status}
                  </span>
                  {conflictPostIds.has(modalPost.id) && (
                    <span className="text-[10px] font-semibold text-amber-700 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Conflict warning
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1 truncate">
                  {modalPost.title || 'Post Details'}
                </h3>
                <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{modalPost.caption}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalPost(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalPost.status !== 'published' && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Schedule Date
                    </label>
                    <input
                      type="date"
                      value={modalDate}
                      onChange={(e) => setModalDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Schedule Time
                    </label>
                    <input
                      type="time"
                      value={modalTime}
                      onChange={(e) => setModalTime(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Time Zone
                    </label>
                    <select
                      value={modalTz}
                      onChange={(e) => setModalTz(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    >
                      {timezoneChoices.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Recurring Schedule
                    </label>
                    <select
                      value={modalRecurrence}
                      onChange={(e) => setModalRecurrence(e.target.value as CustomPostRecurrence)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                    >
                      <option value="none">One-time post</option>
                      <option value="daily">Repeat Daily</option>
                      <option value="weekly">Repeat Weekly</option>
                      <option value="monthly">Repeat Monthly</option>
                    </select>
                  </div>
                </div>

                {modalRecurrence !== 'none' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Repeat Until (Optional)
                    </label>
                    <input
                      type="date"
                      value={modalRecurrenceEnd}
                      onChange={(e) => setModalRecurrenceEnd(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={modalSaving}
                  onClick={() => void handleSaveReschedule()}
                  className="w-full py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg"
                >
                  {modalSaving ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {modalPost.status !== 'published' && (
                  <button
                    type="button"
                    disabled={busyId === modalPost.id}
                    onClick={() => void handleRetryOrPublish(modalPost)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg inline-flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" />
                    {modalPost.status === 'failed' || modalPost.status === 'partial'
                      ? 'Retry Failed'
                      : 'Publish Now'}
                  </button>
                )}
                {(modalPost.status === 'scheduled' || modalPost.status === 'queued') && (
                  <button
                    type="button"
                    disabled={busyId === modalPost.id}
                    onClick={() => void handleCancel(modalPost)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-lg inline-flex items-center gap-1"
                  >
                    <Ban className="w-3 h-3" />
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === modalPost.id}
                  onClick={() => void handleDuplicate(modalPost)}
                  className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  Duplicate
                </button>
              </div>

              {confirmDeleteId === modalPost.id ? (
                <button
                  type="button"
                  disabled={busyId === modalPost.id}
                  onClick={() => void handleDelete(modalPost)}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg"
                >
                  Confirm Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(modalPost.id)}
                  className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg border border-slate-200"
                  title="Delete post"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Schedule Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Bulk Schedule Posts</h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Start Date ({activeTz})
                </label>
                <input
                  type="date"
                  value={bulkStartDate}
                  onChange={(e) => setBulkStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Start Time
                </label>
                <input
                  type="time"
                  value={bulkStartTime}
                  onChange={(e) => setBulkStartTime(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Gap Between Posts
                </label>
                <select
                  value={bulkIntervalHours}
                  onChange={(e) => setBulkIntervalHours(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                >
                  <option value={2}>Every 2 hours</option>
                  <option value={4}>Every 4 hours</option>
                  <option value={6}>Every 6 hours</option>
                  <option value={12}>Every 12 hours</option>
                  <option value={24}>Every 1 day</option>
                  <option value={48}>Every 2 days</option>
                  <option value={168}>Every 1 week</option>
                </select>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {bulkEligiblePosts.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  No drafts or unscheduled posts available.
                </div>
              ) : (
                bulkEligiblePosts.map((p) => {
                  const checked = bulkSelectedIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex items-center gap-2.5 p-2.5 hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setBulkSelectedIds((prev) =>
                            prev.includes(p.id)
                              ? prev.filter((id) => id !== p.id)
                              : [...prev, p.id]
                          )
                        }
                        className="accent-blue-600"
                      />
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[p.status]}`} />
                      <span className="font-medium text-slate-900 truncate flex-1">
                        {p.title || p.caption.slice(0, 48)}
                      </span>
                      <span className="text-[10px] text-slate-500 capitalize">{p.status}</span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500">
                {bulkSelectedIds.length} selected
              </span>
              <button
                type="button"
                disabled={bulkSaving || bulkSelectedIds.length === 0}
                onClick={() => void handleBulkScheduleSubmit()}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg"
              >
                {bulkSaving ? 'Scheduling...' : 'Schedule Selected Posts'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

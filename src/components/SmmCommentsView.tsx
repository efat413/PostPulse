import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Eye,
  EyeOff,
  Frown,
  MessageSquareText,
  Pin,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  ShoppingBag,
  StickyNote,
  ThumbsUp,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import {
  SMM_COMMENT_CAPABILITIES,
  SMM_PLATFORM_META,
  type CrmPlatform,
  type SmmCommentRecord,
  type SmmPlatformId,
} from '../types';
import { SMM_PLATFORM_BADGE_STYLE, SmmPlatformGlyph } from './SmmPlatformBadge';
import { QuickOrderModal, type QuickOrderTarget } from './QuickOrderModal';

const CRM_PLATFORMS = new Set<CrmPlatform>([
  'facebook',
  'instagram',
  'whatsapp',
  'telegram',
  'youtube',
  'tiktok',
  'linkedin',
  'x',
  'website',
]);

function toCrmPlatform(platform: SmmPlatformId): CrmPlatform {
  return CRM_PLATFORMS.has(platform as CrmPlatform) ? (platform as CrmPlatform) : 'website';
}

const COMMENT_PLATFORMS: SmmPlatformId[] = ['facebook', 'instagram', 'youtube', 'tiktok'];
const COMMENT_BOOKMARK_MARKER = '[bookmarked]';

function getCommentBookmarkNoteId(comment: SmmCommentRecord): string | null {
  const note = (comment.internalNotes ?? []).find(
    (n) => n.text.trim().toLowerCase() === COMMENT_BOOKMARK_MARKER
  );
  return note ? note.id : null;
}

type CommentStatusFilter =
  | 'all'
  | 'bookmarked'
  | 'unreplied'
  | 'replied'
  | 'hidden'
  | 'spam'
  | 'negative';
type CommentDateFilter = 'all' | '12h' | '24h' | '7d' | 'custom';

interface SmmCommentsViewProps {
  token: string;
}

export function SmmCommentsView({ token }: SmmCommentsViewProps) {
  const [comments, setComments] = useState<SmmCommentRecord[]>([]);
  const [accounts, setAccounts] = useState<
    Array<{
      id: string;
      platform: SmmPlatformId;
      label: string;
      commentsSynced: boolean;
      enabled: boolean;
    }>
  >([]);
  const [staffOptions, setStaffOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickOrderTarget, setQuickOrderTarget] = useState<QuickOrderTarget | null>(null);

  // Filters
  const [platformFilter, setPlatformFilter] = useState<'all' | SmmPlatformId>('all');
  const [statusFilter, setStatusFilter] = useState<CommentStatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [dateFilter, setDateFilter] = useState<CommentDateFilter>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [postFilter, setPostFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline action states
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [notesOpenId, setNotesOpenId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSmmComments(token);
      setComments(res.comments);
      setAccounts(res.accounts);
      setStaffOptions(res.staffOptions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load comments.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  async function handleSyncComments() {
    if (syncing) return;
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.syncAllSmmAccounts(token);
      await loadComments();
      setNotice(
        `Synced ${res.succeeded} of ${res.total} connected account(s).${
          res.failed > 0 ? ` ${res.failed} failed — check Social Accounts.` : ''
        }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comment sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  const accountLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of accounts) map.set(a.id, a.label);
    return map;
  }, [accounts]);

  const postOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of comments) {
      if (platformFilter !== 'all' && c.platform !== platformFilter) continue;
      if (c.postExternalId && !seen.has(c.postExternalId)) {
        seen.set(
          c.postExternalId,
          c.postTitle?.trim() || `Post ${c.postExternalId.slice(-10)}`
        );
      }
    }
    return Array.from(seen.entries());
  }, [comments, platformFilter]);

  const filteredComments = useMemo(() => {
    const now = Date.now();
    const q = searchQuery.trim().toLowerCase();
    const filtered = comments.filter((c) => {
      if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
      if (postFilter !== 'all' && c.postExternalId !== postFilter) return false;
      if (statusFilter === 'bookmarked' && !getCommentBookmarkNoteId(c)) return false;
      if (statusFilter === 'unreplied' && c.replied) return false;
      if (statusFilter === 'replied' && !c.replied) return false;
      if (statusFilter === 'hidden' && !c.isHidden) return false;
      if (statusFilter === 'spam' && !c.isSpam) return false;
      if (statusFilter === 'negative' && c.sentiment !== 'negative') return false;

      const ts = new Date(c.commentedAt).getTime();
      if (dateFilter === '12h' && now - ts > 12 * 60 * 60 * 1000) return false;
      if (dateFilter === '24h' && now - ts > 24 * 60 * 60 * 1000) return false;
      if (dateFilter === '7d' && now - ts > 7 * 24 * 60 * 60 * 1000) return false;
      if (dateFilter === 'custom') {
        if (customStart) {
          const s = new Date(`${customStart}T00:00:00`).getTime();
          if (Number.isFinite(s) && ts < s) return false;
        }
        if (customEnd) {
          const e = new Date(`${customEnd}T23:59:59`).getTime();
          if (Number.isFinite(e) && ts > e) return false;
        }
      }

      if (q) {
        const hay = `${c.authorName} ${c.text} ${c.postTitle ?? ''} ${c.postExternalId} ${c.assignedTo ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) =>
      sortOrder === 'newest'
        ? b.commentedAt.localeCompare(a.commentedAt)
        : a.commentedAt.localeCompare(b.commentedAt)
    );
  }, [
    comments,
    platformFilter,
    postFilter,
    statusFilter,
    dateFilter,
    customStart,
    customEnd,
    searchQuery,
    sortOrder,
  ]);

  function replaceComment(updated: SmmCommentRecord) {
    setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  async function handleSendReply(comment: SmmCommentRecord) {
    const clean = replyDraft.trim();
    if (!clean || busyId) return;
    setBusyId(comment.id);
    setError(null);
    setNotice(null);
    try {
      const res = await api.replySmmComment(token, comment.id, clean);
      replaceComment(res.comment);
      setReplyOpenId(null);
      setReplyDraft('');
      setNotice(`Reply posted via ${SMM_PLATFORM_META[comment.platform].shortName} official API.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reply to comment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleLike(comment: SmmCommentRecord) {
    if (busyId) return;
    setBusyId(comment.id);
    setError(null);
    try {
      const res = await api.likeSmmComment(token, comment.id);
      replaceComment(res.comment);
      setNotice(`Comment liked via ${SMM_PLATFORM_META[comment.platform].shortName} API.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to like comment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleHide(comment: SmmCommentRecord) {
    if (busyId) return;
    setBusyId(comment.id);
    setError(null);
    try {
      const nextHidden = !comment.isHidden;
      const res = await api.hideSmmComment(token, comment.id, nextHidden);
      replaceComment(res.comment);
      setNotice(
        nextHidden
          ? 'Comment hidden via official platform API.'
          : 'Comment unhidden / published via official platform API.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update comment visibility.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(comment: SmmCommentRecord) {
    if (busyId) return;
    setBusyId(comment.id);
    setError(null);
    try {
      await api.deleteSmmComment(token, comment.id);
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
      setConfirmDeleteId(null);
      setNotice('Comment deleted via official platform API.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete comment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAssign(comment: SmmCommentRecord, assignedTo: string | null) {
    setBusyId(comment.id);
    setError(null);
    try {
      const res = await api.updateSmmComment(token, comment.id, { assignedTo });
      replaceComment(res.comment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign comment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddNote(comment: SmmCommentRecord) {
    const clean = noteDraft.trim();
    if (!clean || busyId) return;
    setBusyId(comment.id);
    setError(null);
    try {
      const res = await api.updateSmmComment(token, comment.id, { addNote: clean });
      replaceComment(res.comment);
      setNoteDraft('');
      setNotice('Internal note saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add note.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveNote(comment: SmmCommentRecord, noteId: string) {
    setBusyId(comment.id);
    try {
      const res = await api.updateSmmComment(token, comment.id, { removeNoteId: noteId });
      replaceComment(res.comment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete note.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleBookmark(comment: SmmCommentRecord) {
    if (busyId) return;
    const existingBookmarkId = getCommentBookmarkNoteId(comment);
    setBusyId(comment.id);
    setError(null);
    try {
      const res = await api.updateSmmComment(
        token,
        comment.id,
        existingBookmarkId
          ? { removeNoteId: existingBookmarkId }
          : { addNote: COMMENT_BOOKMARK_MARKER }
      );
      replaceComment(res.comment);
      setNotice(
        existingBookmarkId
          ? 'Bookmark removed from comment.'
          : 'Comment bookmarked for quick follow-up.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bookmark.');
    } finally {
      setBusyId(null);
    }
  }

  const totalCount = comments.length;
  const unrepliedCount = comments.filter((c) => !c.replied).length;
  const spamCount = comments.filter((c) => c.isSpam).length;
  const negativeCount = comments.filter((c) => c.sentiment === 'negative').length;
  const anyCommentsSynced = accounts.some((a) => a.commentsSynced);

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Synced Comments</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {anyCommentsSynced || totalCount > 0 ? totalCount : 'Not Available'}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Unreplied</div>
          <div className="mt-1 text-xl font-semibold text-amber-600 font-mono tabular-nums">
            {anyCommentsSynced || totalCount > 0 ? unrepliedCount : 'Not Available'}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Flagged Spam (Rule-based)</div>
          <div className="mt-1 text-xl font-semibold text-red-600 font-mono tabular-nums">
            {spamCount}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Negative Tone (Keyword)</div>
          <div className="mt-1 text-xl font-semibold text-orange-600 font-mono tabular-nums">
            {negativeCount}
          </div>
        </div>
      </div>

      {/* Controls & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setPlatformFilter('all');
                setPostFilter('all');
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg border ${
                platformFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              All Platforms
            </button>
            {COMMENT_PLATFORMS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPlatformFilter(p);
                  setPostFilter('all');
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 ${
                  platformFilter === p
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <SmmPlatformGlyph platform={p} className="w-3.5 h-3.5" />
                <span>{SMM_PLATFORM_META[p].shortName}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncComments()}
            className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing...' : 'Sync Comments'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CommentStatusFilter)}
            className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            aria-label="Filter comments by status"
          >
            <option value="all">All Status</option>
            <option value="bookmarked">Bookmarked</option>
            <option value="unreplied">Unreplied</option>
            <option value="replied">Replied</option>
            <option value="hidden">Hidden / Held</option>
            <option value="spam">Flagged Spam</option>
            <option value="negative">Negative Comments</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'bookmarked' ? 'all' : 'bookmarked'))
            }
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center gap-1 whitespace-nowrap ${
              statusFilter === 'bookmarked'
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
            }`}
          >
            <Bookmark
              className={`w-3.5 h-3.5 ${statusFilter === 'bookmarked' ? 'fill-current' : ''}`}
            />
            <span>
              Bookmarked{' '}
              <span className="font-mono tabular-nums">
                ({comments.filter((c) => Boolean(getCommentBookmarkNoteId(c))).length})
              </span>
            </span>
          </button>

          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            aria-label="Sort comments"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as CommentDateFilter)}
            className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            aria-label="Filter comments by date"
          >
            <option value="all">All Time</option>
            <option value="12h">Last 12 Hours</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="custom">Custom Date</option>
          </select>

          <select
            value={postFilter}
            onChange={(e) => setPostFilter(e.target.value)}
            className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 max-w-[220px]"
            aria-label="Filter comments by post"
          >
            <option value="all">All Posts</option>
            {postOptions.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[160px] sm:max-w-[240px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search author or comment..."
              className="w-full pl-8 pr-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>

          {dateFilter === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          )}
        </div>
      </div>

      {/* TikTok Official API Limitation Notice */}
      {platformFilter === 'tiktok' && (
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-600">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-slate-800">TikTok Comments API Limitation: </span>
            {SMM_COMMENT_CAPABILITIES.tiktok?.reason} All remote comment actions remain disabled for TikTok until official partner access is granted.
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="break-words">{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Comments List */}
      <div className="space-y-3">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            Loading synced comments...
          </div>
        ) : filteredComments.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2.5">
            <MessageSquareText className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">
              {totalCount === 0 ? 'No comments synced yet' : 'No comments match your filters'}
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Only real comments returned by official Facebook Page, Instagram Business, and YouTube Data APIs are shown here. Connect an authorized account under Social Accounts and click Sync Comments.
            </p>
          </div>
        ) : (
          filteredComments.map((c) => {
            const caps = SMM_COMMENT_CAPABILITIES[c.platform] ?? {
              sync: false,
              reply: false,
              like: false,
              hide: false,
              delete: false,
              pin: false,
              reason: 'Official API does not support remote comment actions for this platform.',
            };
            const isBusy = busyId === c.id;
            const accountLabel = accountLabelMap.get(c.accountId);

            return (
              <div
                key={c.id}
                className={`bg-white border rounded-xl p-4 space-y-3 ${
                  c.isHidden
                    ? 'border-slate-300 bg-slate-50/70'
                    : c.isSpam
                      ? 'border-red-200'
                      : 'border-slate-200'
                }`}
              >
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${SMM_PLATFORM_BADGE_STYLE[c.platform]}`}
                    >
                      <SmmPlatformGlyph platform={c.platform} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900">{c.authorName}</span>
                        <span className="text-[11px] text-slate-400">
                          · {SMM_PLATFORM_META[c.platform].shortName}
                          {accountLabel ? ` (${accountLabel})` : ''}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                          · {formatShortTime(c.commentedAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        Post:{' '}
                        <span className="font-medium text-slate-700">
                          {c.postTitle || (c.postExternalId ? `ID ${c.postExternalId}` : 'Not Available')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Status Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                        c.replied
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      {c.replied ? `Replied (${c.replyCount})` : 'Unreplied'}
                    </span>
                    {c.isHidden && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-200 text-slate-700">
                        Hidden
                      </span>
                    )}
                    {c.isLiked && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-blue-50 text-blue-700 border border-blue-200">
                        Liked
                      </span>
                    )}
                    {c.isSpam && (
                      <span
                        className="px-2 py-0.5 text-[10px] font-semibold rounded bg-red-50 text-red-700 border border-red-200 inline-flex items-center gap-1"
                        title={c.spamReason || 'Matched spam keyword/link rule'}
                      >
                        <ShieldAlert className="w-3 h-3" />
                        Spam{c.spamReason ? `: ${c.spamReason}` : ''}
                      </span>
                    )}
                    {c.sentiment === 'negative' && (
                      <span
                        className="px-2 py-0.5 text-[10px] font-semibold rounded bg-orange-50 text-orange-700 border border-orange-200 inline-flex items-center gap-1"
                        title="Flagged by keyword sentiment check"
                      >
                        <Frown className="w-3 h-3" />
                        Negative
                      </span>
                    )}
                  </div>
                </div>

                {/* Comment Body */}
                <div className="text-sm text-slate-800 whitespace-pre-wrap break-words pl-0 sm:pl-10">
                  {c.text}
                </div>

                {/* Action Bar — strictly respects Official API capability matrix */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={!caps.reply || isBusy}
                      onClick={() => {
                        setReplyOpenId((prev) => (prev === c.id ? null : c.id));
                        setReplyDraft('');
                      }}
                      title={caps.reply ? 'Reply via official API' : caps.reason}
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>Reply</span>
                    </button>

                    <button
                      type="button"
                      disabled={!caps.like || c.isLiked || isBusy}
                      onClick={() => void handleLike(c)}
                      title={
                        !caps.like
                          ? `${SMM_PLATFORM_META[c.platform].shortName} API does not support liking comments`
                          : c.isLiked
                            ? 'Already liked'
                            : 'Like comment via official API'
                      }
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{c.isLiked ? 'Liked' : 'Like'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!caps.hide || isBusy}
                      onClick={() => void handleToggleHide(c)}
                      title={
                        !caps.hide
                          ? caps.reason
                          : c.isHidden
                            ? 'Unhide / publish comment'
                            : 'Hide / hold comment'
                      }
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {c.isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      <span>{c.isHidden ? 'Unhide' : 'Hide'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!caps.pin}
                      title={
                        caps.pin
                          ? 'Pin comment'
                          : `Pin is unsupported by ${SMM_PLATFORM_META[c.platform].shortName} official API`
                      }
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-400 inline-flex items-center gap-1 opacity-50 cursor-not-allowed"
                    >
                      <Pin className="w-3.5 h-3.5" />
                      <span>Pin (API N/A)</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleBookmark(c)}
                      title={
                        getCommentBookmarkNoteId(c)
                          ? 'Remove bookmark'
                          : 'Bookmark comment for follow-up'
                      }
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center gap-1 disabled:opacity-40 ${
                        getCommentBookmarkNoteId(c)
                          ? 'bg-amber-50 border-amber-300 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${getCommentBookmarkNoteId(c) ? 'fill-current' : ''}`}
                      />
                      <span>{getCommentBookmarkNoteId(c) ? 'Bookmarked' : 'Bookmark'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setQuickOrderTarget({
                          name: c.authorName,
                          platform: toCrmPlatform(c.platform),
                          sourceText: c.text,
                          sourceLabel: 'Comments',
                        })
                      }
                      title="Save this comment as an order in Social CRM"
                      className="px-2.5 py-1 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 inline-flex items-center gap-1"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Save as Order</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNotesOpenId((prev) => (prev === c.id ? null : c.id));
                        setNoteDraft('');
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center gap-1 ${
                        (c.internalNotes?.length ?? 0) > 0
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>Notes ({c.internalNotes?.length ?? 0})</span>
                    </button>

                    {confirmDeleteId === c.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(c)}
                          className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded-md"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded-md"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!caps.delete || isBusy}
                        onClick={() => setConfirmDeleteId(c.id)}
                        title={caps.delete ? 'Delete comment via official API' : caps.reason}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>

                  {/* Assign Staff */}
                  <div className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                    <select
                      value={c.assignedTo ?? ''}
                      disabled={isBusy}
                      onChange={(e) => void handleAssign(c, e.target.value || null)}
                      className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                      aria-label="Assign comment to staff"
                    >
                      <option value="">Unassigned</option>
                      {staffOptions.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Inline Reply Composer */}
                {replyOpenId === c.id && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <input
                      type="text"
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={`Write official reply to ${c.authorName}...`}
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!replyDraft.trim() || isBusy}
                        onClick={() => void handleSendReply(c)}
                        className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Reply</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyOpenId(null)}
                        className="px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Internal Notes */}
                {notesOpenId === c.id && (
                  <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-lg space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Add private team note..."
                        className="flex-1 px-2.5 py-1 text-xs bg-white border border-amber-200 rounded-md"
                      />
                      <button
                        type="button"
                        disabled={!noteDraft.trim() || isBusy}
                        onClick={() => void handleAddNote(c)}
                        className="px-3 py-1 text-xs font-medium bg-slate-900 text-white rounded-md disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                    {(c.internalNotes ?? []).length === 0 ? (
                      <div className="text-[11px] text-amber-800/80">No internal notes yet.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {(c.internalNotes ?? []).map((n) => (
                          <div
                            key={n.id}
                            className="bg-white border border-amber-200 rounded-md p-2 text-xs flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-slate-800 break-words">{n.text}</div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {n.author} · {formatShortTime(n.createdAt)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleRemoveNote(c, n.id)}
                              className="text-slate-400 hover:text-red-600 shrink-0"
                              title="Delete note"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Transparency Note */}
      <p className="text-[11px] text-slate-500">
        Spam detection and negative-comment badges use transparent rule/keyword checks only. Actions unsupported by each platform&apos;s Official API are visibly disabled.
      </p>

      <QuickOrderModal
        open={quickOrderTarget !== null}
        token={token}
        target={quickOrderTarget}
        onClose={() => setQuickOrderTarget(null)}
        onOrderSaved={({ order, customerName }) => {
          setNotice(
            `Order ${order.orderCode} saved for ${customerName} in Social CRM.`
          );
        }}
      />
    </div>
  );
}

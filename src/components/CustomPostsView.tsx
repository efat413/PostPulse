import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  PenSquare,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Video,
} from 'lucide-react';
import { api, formatShortTime, safeExternalHref } from '../lib/api';
import {
  PLATFORM_META,
  type ConnectionSummary,
  type CustomPostMediaType,
  type CustomPostRecord,
  type CustomPostStatus,
  type PlatformId,
} from '../types';
import { PlatformIcon } from './PlatformIcon';

function toLocalDatetimeInput(iso: string | null | undefined): string {
  const base = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
  if (Number.isNaN(base.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}T${pad(
    base.getHours()
  )}:${pad(base.getMinutes())}`;
}

const STATUS_BADGE: Record<CustomPostStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  partial: 'bg-amber-50 text-amber-700 border-amber-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
};

interface CustomPostsViewProps {
  token: string;
  connections: ConnectionSummary[];
  onGoToConnections: () => void;
}

export function CustomPostsView({
  token,
  connections,
  onGoToConnections,
}: CustomPostsViewProps) {
  const [posts, setPosts] = useState<CustomPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [mediaType, setMediaType] = useState<CustomPostMediaType>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [selectedConnIds, setSelectedConnIds] = useState<string[]>([]);
  const [scheduledLocal, setScheduledLocal] = useState<string>(() => toLocalDatetimeInput(null));
  const [showOverrides, setShowOverrides] = useState(false);
  const [platformCaptions, setPlatformCaptions] = useState<Partial<Record<PlatformId, string>>>({});
  const [filterStatus, setFilterStatus] = useState<'all' | CustomPostStatus>('all');

  const userTimezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCustomPosts(token);
      setPosts(res.customPosts);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load custom posts.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  // Group connections by platform, putting Facebook Pages first for clarity
  const groupedConnections = useMemo(() => {
    const map = new Map<PlatformId, ConnectionSummary[]>();
    for (const c of connections) {
      const existing = map.get(c.platform) ?? [];
      existing.push(c);
      map.set(c.platform, existing);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'facebook') return -1;
      if (b === 'facebook') return 1;
      if (a === 'instagram') return -1;
      if (b === 'instagram') return 1;
      return a.localeCompare(b);
    });
  }, [connections]);

  const selectedPlatforms = useMemo(() => {
    const set = new Set<PlatformId>();
    for (const c of connections) {
      if (selectedConnIds.includes(c.id)) set.add(c.platform);
    }
    return Array.from(set);
  }, [connections, selectedConnIds]);

  const connectionLabelById = useMemo(() => {
    const map = new Map<string, ConnectionSummary>();
    for (const c of connections) map.set(c.id, c);
    return map;
  }, [connections]);

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setCaption('');
    setMediaType('none');
    setMediaUrl('');
    setLinkUrl('');
    setSelectedConnIds([]);
    setScheduledLocal(toLocalDatetimeInput(null));
    setPlatformCaptions({});
    setShowOverrides(false);
  }

  function startEdit(post: CustomPostRecord) {
    setEditingId(post.id);
    setTitle(post.title ?? '');
    setCaption(post.caption);
    setMediaType(post.mediaType);
    setMediaUrl(post.mediaUrl ?? '');
    setLinkUrl(post.linkUrl ?? '');
    setSelectedConnIds(post.targetConnectionIds);
    setScheduledLocal(toLocalDatetimeInput(post.scheduledAt));
    setPlatformCaptions(post.platformCaptions ?? {});
    setShowOverrides(Object.values(post.platformCaptions ?? {}).some((v) => Boolean(v?.trim())));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleConnection(id: string) {
    setSelectedConnIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(mode: 'draft' | 'schedule' | 'publish_now') {
    setError(null);
    setNotice(null);

    if (!caption.trim()) {
      setError('Write a caption before saving or publishing.');
      return;
    }
    if (selectedConnIds.length === 0) {
      setError('Select at least one specific connected Page or account.');
      return;
    }
    if (mediaType !== 'none' && !mediaUrl.trim()) {
      setError(`Paste a public HTTPS ${mediaType} URL or switch media to Text Only.`);
      return;
    }

    let scheduledIso: string | null = null;
    if (mode === 'schedule') {
      if (!scheduledLocal) {
        setError('Pick a date and time to schedule this post.');
        return;
      }
      const parsed = new Date(scheduledLocal);
      if (Number.isNaN(parsed.getTime())) {
        setError('Scheduled date/time is invalid.');
        return;
      }
      scheduledIso = parsed.toISOString();
    }

    setSaving(true);
    try {
      if (editingId) {
        await api.updateCustomPost(token, editingId, {
          title: title.trim() || undefined,
          caption: caption.trim(),
          platformCaptions,
          mediaType,
          mediaUrl: mediaType === 'none' ? undefined : mediaUrl.trim(),
          linkUrl: linkUrl.trim() || undefined,
          targetConnectionIds: selectedConnIds,
          scheduledAt: mode === 'schedule' ? scheduledIso : null,
          timezone: userTimezone,
          status: mode === 'draft' ? 'draft' : 'scheduled',
        });
        if (mode === 'publish_now') {
          await api.publishCustomPostNow(token, editingId);
          setNotice('Custom post published to the selected Pages/accounts.');
        } else {
          setNotice(
            mode === 'schedule'
              ? 'Custom post schedule updated.'
              : 'Custom post draft updated.'
          );
        }
      } else {
        const res = await api.createCustomPost(token, {
          title: title.trim() || undefined,
          caption: caption.trim(),
          platformCaptions,
          mediaType,
          mediaUrl: mediaType === 'none' ? undefined : mediaUrl.trim(),
          linkUrl: linkUrl.trim() || undefined,
          targetConnectionIds: selectedConnIds,
          mode,
          scheduledAt: scheduledIso,
          timezone: userTimezone,
        });
        if (mode === 'publish_now') {
          const okCount = res.customPost.results.filter((r) => r.status === 'success').length;
          const failCount = res.customPost.results.filter(
            (r) => r.status === 'failed' || r.status === 'rate_limited'
          ).length;
          setNotice(
            `Published across ${res.customPost.results.length} target(s): ${okCount} succeeded, ${failCount} failed.`
          );
        } else {
          setNotice(
            mode === 'schedule'
              ? 'Post scheduled for the selected Pages/accounts.'
              : 'Saved to your custom post drafts.'
          );
        }
      }

      resetForm();
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save custom post.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishNow(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    setNotice(null);
    try {
      const res = await api.publishCustomPostNow(token, post.id);
      const okCount = res.customPost.results.filter((r) => r.status === 'success').length;
      const failCount = res.customPost.results.filter(
        (r) => r.status === 'failed' || r.status === 'rate_limited'
      ).length;
      setNotice(`Dispatched "${post.title || 'Custom Post'}": ${okCount} succeeded, ${failCount} failed.`);
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish custom post.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    try {
      await api.deleteCustomPost(token, post.id);
      if (editingId === post.id) resetForm();
      setNotice('Custom post removed.');
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete custom post.');
    } finally {
      setBusyId(null);
    }
  }

  const filteredPosts = useMemo(() => {
    if (filterStatus === 'all') return posts;
    return posts.filter((p) => p.status === filterStatus);
  }, [posts, filterStatus]);

  const scheduledCount = posts.filter((p) => p.status === 'scheduled').length;
  const publishedCount = posts.filter((p) => p.status === 'published' || p.status === 'partial').length;
  const fbPageCount = connections.filter((c) => c.platform === 'facebook').length;
  const safePreviewUrl = mediaUrl.trim() ? safeExternalHref(mediaUrl.trim()) : null;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <PenSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              Custom Posts &amp; Page Scheduler
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Manually compose posts with your own caption, image, or video and schedule them directly to specific connected <strong>Facebook Pages</strong> and other business accounts. Your existing AI automation stays separate and untouched.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToConnections}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Connect Facebook Page / Accounts</span>
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Scheduled Queue</div>
          <div className="mt-1.5 text-2xl font-semibold text-blue-600 font-mono tabular-nums">
            {scheduledCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Published Custom</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-600 font-mono tabular-nums">
            {publishedCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Connected FB Pages</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {fbPageCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Total Accounts</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {connections.length}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-xs font-medium hover:underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="break-words">{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-medium hover:underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Composer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Caption & Media Composer */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {editingId ? 'Edit Custom Post' : 'Create Custom Post'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Title (Optional — used for blogs &amp; queue label)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Weekend Flash Sale Announcement"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">Post Caption</label>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {caption.length} / 5000
              </span>
            </div>
            <textarea
              rows={5}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write your custom caption here..."
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {selectedPlatforms.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowOverrides((prev) => !prev)}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                {showOverrides
                  ? 'Hide platform-specific caption overrides'
                  : 'Customize caption per platform (optional)'}
              </button>
              {showOverrides && (
                <div className="mt-3 space-y-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  {selectedPlatforms.map((platform) => (
                    <div key={platform}>
                      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                        <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                        <span>{PLATFORM_META[platform].name} override</span>
                      </label>
                      <textarea
                        rows={2}
                        value={platformCaptions[platform] ?? ''}
                        onChange={(e) =>
                          setPlatformCaptions((prev) => ({
                            ...prev,
                            [platform]: e.target.value,
                          }))
                        }
                        placeholder={`Leave blank to use main caption for ${PLATFORM_META[platform].shortName}`}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Media Type Picker */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-700">Media Attachment</label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'none', label: 'Text Only', icon: FileText },
                  { id: 'image', label: 'Image URL', icon: ImageIcon },
                  { id: 'video', label: 'Video URL', icon: Video },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMediaType(id)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border inline-flex items-center justify-center gap-1.5 transition-colors ${
                    mediaType === id
                      ? 'bg-blue-50 border-blue-600 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {mediaType !== 'none' && (
              <div className="space-y-2">
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder={
                    mediaType === 'image'
                      ? 'https://your-host.com/photo.jpg'
                      : 'https://your-host.com/video.mp4'
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {mediaType === 'video' && (
                  <p className="text-[11px] text-slate-500">
                    Native video upload runs on <strong>Facebook Pages</strong>, <strong>Instagram Reels</strong>, and <strong>Telegram</strong>. Use a direct public HTTPS MP4/MOV URL. Other channels include the video link in the caption.
                  </p>
                )}
                {safePreviewUrl && mediaType === 'image' && (
                  <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 max-h-56">
                    <img
                      src={safePreviewUrl}
                      alt="Custom post preview"
                      className="w-full h-56 object-cover"
                    />
                  </div>
                )}
                {safePreviewUrl && mediaType === 'video' && (
                  <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-900">
                    <video
                      src={safePreviewUrl}
                      controls
                      preload="metadata"
                      className="w-full max-h-56"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
              <Link2 className="w-3.5 h-3.5" />
              <span>Optional Link URL</span>
            </label>
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://yourwebsite.com/offer"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Schedule Date & Actions */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Schedule Date &amp; Time ({userTimezone})</span>
                </label>
                <input
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('schedule')}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : editingId ? 'Update Schedule' : 'Schedule Post'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('publish_now')}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publish Now</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('draft')}
                className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg"
              >
                Save Draft
              </button>
            </div>
          </div>
        </div>

        {/* Right: Exact Page / Account Selector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Select Target Pages &amp; Accounts
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose the exact <strong>Facebook Page(s)</strong> or connected accounts where this post should go. Personal Facebook profiles are not used.
            </p>
          </div>

          {groupedConnections.length === 0 ? (
            <div className="p-6 text-center bg-slate-50 border border-dashed border-slate-300 rounded-lg space-y-3">
              <div className="text-sm font-medium text-slate-800">No Pages or accounts connected yet</div>
              <p className="text-xs text-slate-500">
                Add your Facebook Page (Page ID + Page Access Token) or other business accounts in Connections first.
              </p>
              <button
                type="button"
                onClick={onGoToConnections}
                className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Go to Connections</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4 overflow-y-auto max-h-[520px] pr-1">
              {groupedConnections.map(([platform, list]) => (
                <div key={platform} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                    <span>
                      {platform === 'facebook' ? 'Facebook Pages' : PLATFORM_META[platform].name}
                    </span>
                    <span className="text-slate-400 font-normal">({list.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {list.map((conn) => {
                      const checked = selectedConnIds.includes(conn.id);
                      return (
                        <label
                          key={conn.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'bg-blue-50/70 border-blue-500'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleConnection(conn.id)}
                            className="mt-0.5 accent-blue-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {conn.accountLabel}
                              </span>
                              {!conn.enabled && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                  Paused
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              {conn.maskedHint}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>Selected targets</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {selectedConnIds.length} account{selectedConnIds.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>

      {/* Custom Posts Queue & History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Scheduled &amp; Published Custom Posts ({filteredPosts.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadPosts()}
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
              title="Refresh queue"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 'scheduled', 'draft', 'published', 'partial', 'failed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border capitalize ${
                    filterStatus === st
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
            No custom posts in this view yet. Create one above and schedule or publish it to your selected Pages.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPosts.map((post) => {
              const busy = busyId === post.id;
              return (
                <div
                  key={post.id}
                  className="p-4 border border-slate-200 rounded-xl space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border capitalize ${
                            STATUS_BADGE[post.status]
                          }`}
                        >
                          {post.status}
                        </span>
                        {post.mediaType !== 'none' && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 inline-flex items-center gap-1 capitalize">
                            {post.mediaType === 'video' ? (
                              <Video className="w-3 h-3" />
                            ) : (
                              <ImageIcon className="w-3 h-3" />
                            )}
                            {post.mediaType}
                          </span>
                        )}
                        {post.scheduledAt && post.status === 'scheduled' && (
                          <span className="text-[11px] font-mono text-blue-700 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatShortTime(post.scheduledAt)}
                          </span>
                        )}
                        {post.publishedAt && (
                          <span className="text-[11px] font-mono text-slate-500">
                            Published {formatShortTime(post.publishedAt)}
                          </span>
                        )}
                      </div>
                      {post.title && (
                        <div className="text-sm font-semibold text-slate-900">{post.title}</div>
                      )}
                      <p className="text-xs text-slate-600 whitespace-pre-wrap line-clamp-3">
                        {post.caption}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        {post.targetConnectionIds.map((cid) => {
                          const conn = connectionLabelById.get(cid);
                          return (
                            <span
                              key={cid}
                              className="text-[11px] px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-700 inline-flex items-center gap-1"
                            >
                              {conn && <PlatformIcon platform={conn.platform} className="w-3 h-3" />}
                              <span>{conn ? conn.accountLabel : 'Removed account'}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePublishNow(post)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>Publish Now</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startEdit(post)}
                        className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200"
                        title="Edit post"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(post)}
                        className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg border border-slate-200"
                        title="Delete post"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {post.results.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 space-y-1">
                      {post.results.map((r, idx) => {
                        const safeHref = r.remoteUrl ? safeExternalHref(r.remoteUrl) : null;
                        return (
                          <div
                            key={`${r.connectionId}_${idx}`}
                            className="text-[11px] flex items-center justify-between gap-2 flex-wrap"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  r.status === 'success'
                                    ? 'bg-emerald-500'
                                    : r.status === 'skipped'
                                      ? 'bg-amber-400'
                                      : 'bg-red-500'
                                }`}
                              />
                              <span className="font-medium text-slate-800">{r.accountLabel}:</span>
                              <span className="text-slate-600 break-words">{r.message}</span>
                            </div>
                            {safeHref && (
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-600 hover:underline inline-flex items-center gap-0.5 shrink-0"
                              >
                                <span>View</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

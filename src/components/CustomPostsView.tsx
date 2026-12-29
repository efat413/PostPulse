import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Hash,
  Image as ImageIcon,
  Layers,
  Link2,
  ListPlus,
  Loader2,
  MessageSquare,
  PenSquare,
  Plus,
  RefreshCw,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { api, formatShortTime, safeExternalHref } from '../lib/api';
import {
  PLATFORM_META,
  type ConnectionSummary,
  type CustomPostMediaType,
  type CustomPostRecord,
  type CustomPostStatus,
  type PlatformId,
  type SeoCaptionMode,
  type SeoCaptionResponse,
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

function composePreviewText(params: {
  caption: string;
  overrideCaption?: string;
  hashtags?: string;
  overrideHashtags?: string;
  mentions?: string;
  ctaText?: string;
  linkUrl?: string;
  productLinkUrl?: string;
}): string {
  const base = (params.overrideCaption?.trim() || params.caption.trim());
  if (!base) return '';
  const parts: string[] = [base];
  const mentions = params.mentions?.trim();
  if (mentions && !base.includes(mentions)) parts.push(mentions);
  const cta = params.ctaText?.trim();
  if (cta && !base.toLowerCase().includes(cta.toLowerCase())) parts.push(cta);
  const link = params.linkUrl?.trim();
  if (link && !parts.join('\n').includes(link)) parts.push(link);
  const prod = params.productLinkUrl?.trim();
  if (prod && !parts.join('\n').includes(prod)) parts.push(`Product: ${prod}`);
  const tagsRaw = params.overrideHashtags?.trim() || params.hashtags?.trim();
  if (tagsRaw) {
    const joined = parts.join('\n');
    const missing = tagsRaw
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .filter((t) => !joined.toLowerCase().includes(t.toLowerCase()));
    if (missing.length > 0) parts.push(missing.join(' '));
  }
  return parts.join('\n\n').trim();
}

const FIRST_COMMENT_PLATFORMS = new Set<PlatformId>(['facebook', 'instagram']);

const STATUS_BADGE: Record<CustomPostStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  queued: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  partial: 'bg-amber-50 text-amber-700 border-amber-200',
  failed: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-300',
};

const UNSUPPORTED_PUBLISH_CHANNELS = [
  { name: 'TikTok', reason: 'Requires approved video.publish scope' },
  { name: 'YouTube', reason: 'Requires approved youtube.upload scope' },
  { name: 'Pinterest', reason: 'Requires approved pins:write scope' },
] as const;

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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Composer state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [mentions, setMentions] = useState('');
  const [ctaText, setCtaText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [productLinkUrl, setProductLinkUrl] = useState('');
  const [firstComment, setFirstComment] = useState('');
  const [mediaType, setMediaType] = useState<CustomPostMediaType>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [carouselUrls, setCarouselUrls] = useState<string[]>(['', '']);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [selectedConnIds, setSelectedConnIds] = useState<string[]>([]);
  const [scheduledLocal, setScheduledLocal] = useState<string>(() => toLocalDatetimeInput(null));

  // Platform overrides & preview
  const [showOverrides, setShowOverrides] = useState(false);
  const [platformCaptions, setPlatformCaptions] = useState<Partial<Record<PlatformId, string>>>({});
  const [platformHashtags, setPlatformHashtags] = useState<Partial<Record<PlatformId, string>>>({});
  const [platformMediaRaw, setPlatformMediaRaw] = useState<Partial<Record<PlatformId, string>>>({});
  const [previewPlatform, setPreviewPlatform] = useState<PlatformId | null>(null);

  const [filterStatus, setFilterStatus] = useState<'all' | CustomPostStatus>('all');

  // AI SEO Caption panel state (drafts only)
  const [seoOpen, setSeoOpen] = useState(false);
  const [seoMode, setSeoMode] = useState<SeoCaptionMode>('generate');
  const [seoLanguage, setSeoLanguage] = useState<'auto' | 'bn' | 'en' | 'banglish'>('auto');
  const [seoTone, setSeoTone] = useState('Balanced');
  const [seoInstruction, setSeoInstruction] = useState('');
  const [seoUseSearch, setSeoUseSearch] = useState(true);
  const [seoLoading, setSeoLoading] = useState(false);
  const [seoError, setSeoError] = useState<string | null>(null);
  const [seoResult, setSeoResult] = useState<SeoCaptionResponse | null>(null);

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
      setError(err instanceof Error ? err.message : 'Unable to load posts.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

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

  const activePreviewPlatform: PlatformId | null = useMemo(() => {
    if (previewPlatform && selectedPlatforms.includes(previewPlatform)) return previewPlatform;
    return selectedPlatforms[0] ?? null;
  }, [previewPlatform, selectedPlatforms]);

  const connectionLabelById = useMemo(() => {
    const map = new Map<string, ConnectionSummary>();
    for (const c of connections) map.set(c.id, c);
    return map;
  }, [connections]);

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setCaption('');
    setHashtags('');
    setSeoResult(null);
    setSeoError(null);
    setMentions('');
    setCtaText('');
    setLinkUrl('');
    setProductLinkUrl('');
    setFirstComment('');
    setMediaType('none');
    setMediaUrl('');
    setCarouselUrls(['', '']);
    setThumbnailUrl('');
    setSelectedConnIds([]);
    setScheduledLocal(toLocalDatetimeInput(null));
    setPlatformCaptions({});
    setPlatformHashtags({});
    setPlatformMediaRaw({});
    setShowOverrides(false);
    setPreviewPlatform(null);
  }

  function startEdit(post: CustomPostRecord) {
    setEditingId(post.id);
    setTitle(post.title ?? '');
    setCaption(post.caption);
    setHashtags(post.hashtags ?? '');
    setMentions(post.mentions ?? '');
    setCtaText(post.ctaText ?? '');
    setLinkUrl(post.linkUrl ?? '');
    setProductLinkUrl(post.productLinkUrl ?? '');
    setFirstComment(post.firstComment ?? '');
    setMediaType(post.mediaType);
    setMediaUrl(post.mediaUrl ?? '');
    setCarouselUrls(
      post.mediaUrls && post.mediaUrls.length >= 2
        ? [...post.mediaUrls]
        : post.mediaUrls?.length === 1
          ? [post.mediaUrls[0], '']
          : ['', '']
    );
    setThumbnailUrl(post.thumbnailUrl ?? '');
    setSelectedConnIds(post.targetConnectionIds);
    setScheduledLocal(toLocalDatetimeInput(post.scheduledAt));
    setPlatformCaptions(post.platformCaptions ?? {});
    setPlatformHashtags(post.platformHashtags ?? {});
    const mediaRawMap: Partial<Record<PlatformId, string>> = {};
    for (const [k, list] of Object.entries(post.platformMediaUrls ?? {})) {
      if (Array.isArray(list) && list.length > 0) {
        mediaRawMap[k as PlatformId] = list.join('\n');
      }
    }
    setPlatformMediaRaw(mediaRawMap);
    const hasAnyOverride =
      Object.values(post.platformCaptions ?? {}).some((v) => Boolean(v?.trim())) ||
      Object.values(post.platformHashtags ?? {}).some((v) => Boolean(v?.trim())) ||
      Object.keys(mediaRawMap).length > 0;
    setShowOverrides(hasAnyOverride);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleConnection(id: string) {
    setSelectedConnIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function buildPlatformMediaPayload(): Partial<Record<PlatformId, string[]>> {
    const out: Partial<Record<PlatformId, string[]>> = {};
    for (const [k, raw] of Object.entries(platformMediaRaw)) {
      if (!raw || !raw.trim()) continue;
      const lines = raw
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 10);
      if (lines.length > 0) out[k as PlatformId] = lines;
    }
    return out;
  }

  async function handleSubmit(mode: 'draft' | 'queue' | 'schedule' | 'publish_now') {
    setError(null);
    setNotice(null);

    if (!caption.trim()) {
      setError('Write a caption before saving, queuing, or publishing.');
      return;
    }
    if (selectedConnIds.length === 0) {
      setError('Select at least one connected Page or account.');
      return;
    }

    const cleanedCarousel = carouselUrls.map((u) => u.trim()).filter(Boolean);
    if ((mediaType === 'image' || mediaType === 'video') && !mediaUrl.trim()) {
      setError(`Paste a public HTTPS ${mediaType} URL or switch media to Text Only.`);
      return;
    }
    if (mediaType === 'carousel' && cleanedCarousel.length < 2) {
      setError('Add at least 2 public HTTPS image URLs for a carousel post.');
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

    const sharedFields = {
      title: title.trim() || undefined,
      caption: caption.trim(),
      platformCaptions,
      hashtags: hashtags.trim() || undefined,
      mentions: mentions.trim() || undefined,
      platformHashtags,
      mediaType,
      mediaUrl:
        mediaType === 'image' || mediaType === 'video'
          ? mediaUrl.trim()
          : mediaType === 'carousel'
            ? cleanedCarousel[0]
            : undefined,
      mediaUrls:
        mediaType === 'carousel'
          ? cleanedCarousel
          : mediaType === 'image' || mediaType === 'video'
            ? [mediaUrl.trim()]
            : [],
      platformMediaUrls: buildPlatformMediaPayload(),
      thumbnailUrl: thumbnailUrl.trim() || undefined,
      linkUrl: linkUrl.trim() || undefined,
      productLinkUrl: productLinkUrl.trim() || undefined,
      ctaText: ctaText.trim() || undefined,
      firstComment: firstComment.trim() || undefined,
      targetConnectionIds: selectedConnIds,
      scheduledAt: mode === 'schedule' ? scheduledIso : null,
      timezone: userTimezone,
    };

    setSaving(true);
    try {
      if (editingId) {
        await api.updateCustomPost(token, editingId, {
          ...sharedFields,
          status:
            mode === 'draft'
              ? 'draft'
              : mode === 'queue'
                ? 'queued'
                : 'scheduled',
        });
        if (mode === 'publish_now') {
          const pub = await api.publishCustomPostNow(token, editingId);
          const okCount = pub.customPost.results.filter((r) => r.status === 'success').length;
          const failCount = pub.customPost.results.filter(
            (r) => r.status === 'failed' || r.status === 'rate_limited'
          ).length;
          setNotice(
            `Published across ${pub.customPost.results.length} target(s): ${okCount} succeeded, ${failCount} failed.`
          );
        } else {
          setNotice(
            mode === 'schedule'
              ? 'Post schedule updated.'
              : mode === 'queue'
                ? 'Post added to the publishing queue.'
                : 'Post draft updated.'
          );
        }
      } else {
        const res = await api.createCustomPost(token, {
          ...sharedFields,
          mode,
        });
        if (mode === 'publish_now') {
          const okCount = res.customPost.results.filter((r) => r.status === 'success').length;
          const failCount = res.customPost.results.filter(
            (r) => r.status === 'failed' || r.status === 'rate_limited'
          ).length;
          setNotice(
            `Published across ${res.customPost.results.length} target(s): ${okCount} succeeded, ${failCount} failed.`
          );
        } else if (mode === 'queue') {
          setNotice(
            res.customPost.scheduledAt
              ? `Added to queue for ${formatShortTime(res.customPost.scheduledAt)}.`
              : 'Added to queue.'
          );
        } else {
          setNotice(
            mode === 'schedule'
              ? 'Post scheduled for selected Pages/accounts.'
              : 'Saved to your post drafts.'
          );
        }
      }

      resetForm();
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save post.');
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
      setNotice(
        `Dispatched "${post.title || 'Post'}": ${okCount} succeeded, ${failCount} failed (already-published accounts preserved).`
      );
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish post.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    setNotice(null);
    try {
      const res = await api.duplicateCustomPost(token, post.id);
      setNotice(`Duplicated as draft "${res.customPost.title || 'Copy'}".`);
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to duplicate post.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(post: CustomPostRecord) {
    setBusyId(post.id);
    setError(null);
    setNotice(null);
    try {
      await api.cancelCustomPost(token, post.id);
      setNotice(`Cancelled scheduled post "${post.title || 'Post'}".`);
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel post.');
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
      setConfirmDeleteId(null);
      setNotice('Post removed.');
      await loadPosts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete post.');
    } finally {
      setBusyId(null);
    }
  }

  const filteredPosts = useMemo(() => {
    if (filterStatus === 'all') return posts;
    return posts.filter((p) => p.status === filterStatus);
  }, [posts, filterStatus]);

  const queueScheduledCount = posts.filter(
    (p) => p.status === 'scheduled' || p.status === 'queued'
  ).length;
  const publishedCount = posts.filter((p) => p.status === 'published').length;
  const issueCount = posts.filter((p) => p.status === 'failed' || p.status === 'partial').length;
  const safeSinglePreviewUrl = mediaUrl.trim() ? safeExternalHref(mediaUrl.trim()) : null;
  const safeThumbPreviewUrl = thumbnailUrl.trim() ? safeExternalHref(thumbnailUrl.trim()) : null;

  const previewMediaUrls = useMemo(() => {
    if (activePreviewPlatform) {
      const overrideLines = (platformMediaRaw[activePreviewPlatform] || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      if (overrideLines.length > 0) return overrideLines;
    }
    if (mediaType === 'carousel') return carouselUrls.map((u) => u.trim()).filter(Boolean);
    if ((mediaType === 'image' || mediaType === 'video') && mediaUrl.trim()) return [mediaUrl.trim()];
    return [];
  }, [activePreviewPlatform, platformMediaRaw, mediaType, carouselUrls, mediaUrl]);

  const previewComposedText = useMemo(() => {
    if (!activePreviewPlatform) return '';
    return composePreviewText({
      caption,
      overrideCaption: platformCaptions[activePreviewPlatform],
      hashtags,
      overrideHashtags: platformHashtags[activePreviewPlatform],
      mentions,
      ctaText,
      linkUrl,
      productLinkUrl,
    });
  }, [
    activePreviewPlatform,
    caption,
    platformCaptions,
    hashtags,
    platformHashtags,
    mentions,
    ctaText,
    linkUrl,
    productLinkUrl,
  ]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <PenSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              Post Composer &amp; Multi-Platform Publishing
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Compose posts with hashtags, mentions, links, CTA, carousels, video, and first comments. Every platform&apos;s Official API result is verified and stored separately.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToConnections}
          className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Manage Connected Accounts</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Scheduled &amp; Queued</div>
          <div className="mt-1.5 text-2xl font-semibold text-blue-600 font-mono tabular-nums">
            {queueScheduledCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Published</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-600 font-mono tabular-nums">
            {publishedCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Partial / Failed</div>
          <div className="mt-1.5 text-2xl font-semibold text-amber-600 font-mono tabular-nums">
            {issueCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Connected Targets</div>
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
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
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
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Composer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Full Post Composer */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {editingId ? 'Edit / Reschedule Post' : 'Create Post'}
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
              Internal Post Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Eid Flash Sale Carousel Campaign"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-medium text-slate-700">Main Caption</label>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSeoOpen((prev) => {
                      const next = !prev;
                      if (next && caption.trim().length > 20 && seoMode === 'generate' && !seoInstruction.trim()) {
                        setSeoMode('modify');
                      }
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
                    seoOpen
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>AI SEO Caption</span>
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {caption.length} / 5000
                </span>
              </div>
            </div>
            <textarea
              rows={4}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write your main caption..."
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            {seoOpen && (
              <div className="mt-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      <span>SEO Caption Generator & Modifier</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Uses your title, caption, product links, and instruction below. Draft only — review before posting.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSeoOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded"
                    aria-label="Close AI SEO panel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setSeoMode('generate')}
                      className={`px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        seoMode === 'generate'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Generate New
                    </button>
                    <button
                      type="button"
                      onClick={() => setSeoMode('modify')}
                      className={`px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        seoMode === 'modify'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Modify Existing
                    </button>
                  </div>

                  <select
                    value={seoLanguage}
                    onChange={(e) => setSeoLanguage(e.target.value as 'auto' | 'bn' | 'en' | 'banglish')}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-700"
                    aria-label="Caption language"
                  >
                    <option value="auto">Language: Auto</option>
                    <option value="bn">Bengali (বাংলা)</option>
                    <option value="en">English</option>
                    <option value="banglish">Banglish</option>
                  </select>

                  <select
                    value={seoTone}
                    onChange={(e) => setSeoTone(e.target.value)}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-lg text-slate-700"
                    aria-label="Caption tone"
                  >
                    <option value="Balanced">Tone: Balanced</option>
                    <option value="Sales / Offer">Sales / Offer</option>
                    <option value="Friendly">Friendly</option>
                    <option value="Professional">Professional</option>
                    <option value="Storytelling">Storytelling</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Product / Topic Instruction Box
                  </label>
                  <textarea
                    rows={2}
                    value={seoInstruction}
                    onChange={(e) => setSeoInstruction(e.target.value)}
                    placeholder="e.g. Premium cotton Panjabi for men in Bangladesh. Highlight breathable fabric, target young professionals, polite CTA to message us. Do not invent prices."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={seoUseSearch}
                      onChange={(e) => setSeoUseSearch(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <Globe className="w-3.5 h-3.5 text-slate-500" />
                    <span>Research live SEO keywords via Google Search</span>
                  </label>

                  <button
                    type="button"
                    disabled={seoLoading}
                    onClick={() => {
                      void (async () => {
                        setSeoError(null);
                        if (!seoInstruction.trim() && !title.trim() && !caption.trim()) {
                          setSeoError('Enter a post title, caption, or product instruction first.');
                          return;
                        }
                        setSeoLoading(true);
                        try {
                          const res = await api.generateSeoCaption(token, {
                            mode: seoMode,
                            instruction: seoInstruction.trim() || undefined,
                            headline: title.trim() || undefined,
                            existingCaption: caption.trim() || undefined,
                            platforms: selectedPlatforms,
                            language: seoLanguage,
                            tone: seoTone,
                            ctaText: ctaText.trim() || undefined,
                            linkUrl: productLinkUrl.trim() || linkUrl.trim() || undefined,
                            useWebSearch: seoUseSearch,
                          });
                          setSeoResult(res.result);
                        } catch (err) {
                          setSeoError(
                            err instanceof Error ? err.message : 'Failed to generate SEO caption.'
                          );
                        } finally {
                          setSeoLoading(false);
                        }
                      })();
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5"
                  >
                    {seoLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{seoUseSearch ? 'Researching & Writing...' : 'Generating...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{seoMode === 'modify' ? 'Modify with SEO' : 'Generate SEO Caption'}</span>
                      </>
                    )}
                  </button>
                </div>

                {seoError && (
                  <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>{seoError}</span>
                  </div>
                )}

                {seoResult && (
                  <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-800">
                        {seoResult.groundedWithSearch
                          ? 'Google Search grounded SEO draft'
                          : 'SEO draft from your input'}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {seoResult.disclaimer}
                      </span>
                    </div>

                    {seoResult.summary && (
                      <p className="text-[11px] text-slate-600">{seoResult.summary}</p>
                    )}

                    {seoResult.keywords.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                          Keywords
                        </div>
                        <div className="text-[11px] text-slate-700">
                          {seoResult.keywords.join(' · ')}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                        Draft Caption
                      </div>
                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
                        {seoResult.caption}
                      </div>
                    </div>

                    {seoResult.hashtags.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                          Suggested Hashtags
                        </div>
                        <div className="text-[11px] font-mono text-blue-700 break-words">
                          {seoResult.hashtags.join(' ')}
                        </div>
                      </div>
                    )}

                    {seoResult.sources.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                          Search Sources
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {seoResult.sources.map((src) => {
                            const safeHref = safeExternalHref(src.url);
                            if (!safeHref) return null;
                            return (
                              <a
                                key={src.url}
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline max-w-[240px] truncate"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{src.title || src.url}</span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setCaption(seoResult.caption);
                          setNotice('SEO draft applied to Main Caption. Review before posting.');
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-md"
                      >
                        Apply Caption
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCaption(seoResult.caption);
                          if (seoResult.hashtags.length > 0) {
                            setHashtags(seoResult.hashtags.join(' '));
                          }
                          setNotice('SEO caption and hashtags applied. Review before posting.');
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md"
                      >
                        Apply + Hashtags
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCaption((prev) =>
                            prev.trim() ? `${prev.trim()}\n\n${seoResult.caption}` : seoResult.caption
                          );
                          setNotice('SEO draft appended to Main Caption.');
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-md"
                      >
                        Append
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Hashtags & Mentions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <Hash className="w-3.5 h-3.5" />
                <span>Hashtags</span>
              </label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#offer #newarrival #bangladesh"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mentions (@handles)
              </label>
              <input
                type="text"
                value={mentions}
                onChange={(e) => setMentions(e.target.value)}
                placeholder="@brandpage @partner"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Links & CTA */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-slate-700 mb-1">
                <Link2 className="w-3.5 h-3.5" />
                <span>Website Link</span>
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://site.com"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-medium text-slate-700 mb-1">
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Product Link</span>
              </label>
              <input
                type="url"
                value={productLinkUrl}
                onChange={(e) => setProductLinkUrl(e.target.value)}
                placeholder="https://site.com/product"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CTA Text</label>
              <input
                type="text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                placeholder="e.g. Order now via inbox"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Media Picker */}
          <div className="space-y-3 pt-1">
            <label className="block text-xs font-medium text-slate-700">Media Attachment</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'none', label: 'Text Only', icon: FileText },
                  { id: 'image', label: 'Single Image', icon: ImageIcon },
                  { id: 'carousel', label: 'Multi-Image', icon: Layers },
                  { id: 'video', label: 'Video URL', icon: Video },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMediaType(id)}
                  className={`px-2.5 py-2 text-xs font-medium rounded-lg border inline-flex items-center justify-center gap-1.5 transition-colors ${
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

            {mediaType === 'image' && (
              <div className="space-y-2">
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://your-host.com/photo.jpg"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {safeSinglePreviewUrl && (
                  <img
                    src={safeSinglePreviewUrl}
                    alt="Image preview"
                    className="w-full h-48 object-cover rounded-lg border border-slate-200 bg-slate-50"
                  />
                )}
              </div>
            )}

            {mediaType === 'carousel' && (
              <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-700">
                    Carousel Images (2–10 public HTTPS URLs)
                  </span>
                  {carouselUrls.length < 10 && (
                    <button
                      type="button"
                      onClick={() => setCarouselUrls((prev) => [...prev, ''])}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      Add Image
                    </button>
                  )}
                </div>
                {carouselUrls.map((u, idx) => {
                  const safeThumb = u.trim() ? safeExternalHref(u.trim()) : null;
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      {safeThumb ? (
                        <img
                          src={safeThumb}
                          alt={`Slide ${idx + 1}`}
                          className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400 shrink-0">
                          {idx + 1}
                        </div>
                      )}
                      <input
                        type="url"
                        value={u}
                        onChange={(e) =>
                          setCarouselUrls((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder={`https://your-host.com/image-${idx + 1}.jpg`}
                        className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                      {carouselUrls.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setCarouselUrls((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          title="Remove slide"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <p className="text-[11px] text-slate-500">
                  Native multi-image carousel publishes to <strong>Facebook Pages</strong> and <strong>Instagram Business</strong>. Other connectors receive the first image with an honest status note.
                </p>
              </div>
            )}

            {mediaType === 'video' && (
              <div className="space-y-2">
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://your-host.com/video.mp4"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Cover / Thumbnail Image URL (Optional — used on Instagram Reels &amp; Telegram)
                  </label>
                  <input
                    type="url"
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="https://your-host.com/cover.jpg"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Official APIs require direct public HTTPS MP4/MOV URLs (local base64 data is not accepted by Meta). Native video runs on <strong>Facebook Pages</strong>, <strong>Instagram Reels</strong>, and <strong>Telegram</strong>.
                </p>
                {safeSinglePreviewUrl && (
                  <video
                    src={safeSinglePreviewUrl}
                    poster={safeThumbPreviewUrl || undefined}
                    controls
                    preload="metadata"
                    className="w-full max-h-52 rounded-lg border border-slate-200 bg-slate-900"
                  />
                )}
              </div>
            )}
          </div>

          {/* First Comment */}
          <div>
            <label className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
              <span className="inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                First Comment (Optional)
              </span>
              <span className="text-[10px] text-slate-500">
                Supported: Facebook Page &amp; Instagram Business
              </span>
            </label>
            <textarea
              rows={2}
              value={firstComment}
              onChange={(e) => setFirstComment(e.target.value)}
              placeholder="e.g. Drop a comment for price or DM us directly!"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Platform-specific Overrides */}
          {selectedPlatforms.length > 0 && (
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowOverrides((prev) => !prev)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                {showOverrides
                  ? 'Hide platform-specific overrides'
                  : 'Customize caption, hashtags, or media per platform'}
              </button>
              {showOverrides && (
                <div className="mt-3 space-y-3">
                  {selectedPlatforms.map((platform) => (
                    <div
                      key={platform}
                      className="p-3 bg-white border border-slate-200 rounded-lg space-y-2"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                        <PlatformIcon platform={platform} className="w-3.5 h-3.5" />
                        <span>{PLATFORM_META[platform].name} override</span>
                      </div>
                      <textarea
                        rows={2}
                        value={platformCaptions[platform] ?? ''}
                        onChange={(e) =>
                          setPlatformCaptions((prev) => ({
                            ...prev,
                            [platform]: e.target.value,
                          }))
                        }
                        placeholder="Platform caption override (leave blank for main caption)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        value={platformHashtags[platform] ?? ''}
                        onChange={(e) =>
                          setPlatformHashtags((prev) => ({
                            ...prev,
                            [platform]: e.target.value,
                          }))
                        }
                        placeholder="Platform hashtags override (e.g. #reels #explore)"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <textarea
                        rows={2}
                        value={platformMediaRaw[platform] ?? ''}
                        onChange={(e) =>
                          setPlatformMediaRaw((prev) => ({
                            ...prev,
                            [platform]: e.target.value,
                          }))
                        }
                        placeholder="Platform media HTTPS URL(s), one per line (optional)"
                        className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Schedule & Publishing Actions */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Schedule Date &amp; Time ({userTimezone})</span>
              </label>
              <input
                type="datetime-local"
                value={scheduledLocal}
                onChange={(e) => setScheduledLocal(e.target.value)}
                className="w-full sm:w-72 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('publish_now')}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{saving ? 'Working...' : 'Publish Now'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('schedule')}
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>{editingId ? 'Update Schedule' : 'Schedule Post'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('queue')}
                className="px-3.5 py-2 text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <ListPlus className="w-3.5 h-3.5" />
                <span>Add to Queue</span>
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

        {/* Right: Target Accounts + Live Platform Preview */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Select Target Accounts</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-account publishing uses only authorized Official API connections. Each account&apos;s result is saved separately.
              </p>
            </div>

            {groupedConnections.length === 0 ? (
              <div className="p-5 text-center bg-slate-50 border border-dashed border-slate-300 rounded-lg space-y-2.5">
                <div className="text-sm font-medium text-slate-800">No accounts connected yet</div>
                <p className="text-xs text-slate-500">
                  Connect your Facebook Page, Instagram Business, LinkedIn, X, or other supported account first.
                </p>
                <button
                  type="button"
                  onClick={onGoToConnections}
                  className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect Account</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 overflow-y-auto max-h-72 pr-1">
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

            {/* Honest API Scope Notice for Unavailable Publishers */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700">
                Not yet enabled for direct publishing
              </div>
              {UNSUPPORTED_PUBLISH_CHANNELS.map((ch) => (
                <div
                  key={ch.name}
                  className="flex items-center justify-between gap-2 text-[11px] text-slate-500"
                >
                  <span className="font-medium text-slate-700">{ch.name}</span>
                  <span className="text-right">{ch.reason}</span>
                </div>
              ))}
            </div>

            <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Selected targets</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {selectedConnIds.length} account{selectedConnIds.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Live Platform-Specific Preview */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Eye className="w-4 h-4 text-slate-500" />
              <span>Platform Preview</span>
            </div>

            {selectedPlatforms.length === 0 || !activePreviewPlatform ? (
              <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
                Select one or more target accounts to preview how your post will appear on each platform.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedPlatforms.map((platform) => (
                    <button
                      key={platform}
                      type="button"
                      onClick={() => setPreviewPlatform(platform)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border inline-flex items-center gap-1.5 ${
                        activePreviewPlatform === platform
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <PlatformIcon platform={platform} className="w-3 h-3" />
                      <span>{PLATFORM_META[platform].shortName}</span>
                    </button>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <PlatformIcon platform={activePreviewPlatform} className="w-4 h-4" />
                      <span>{PLATFORM_META[activePreviewPlatform].name}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                      {previewComposedText.length} chars
                    </span>
                  </div>

                  {previewComposedText ? (
                    <p className="text-xs text-slate-800 whitespace-pre-wrap break-words">
                      {previewComposedText}
                    </p>
                  ) : (
                    <p className="text-xs italic text-slate-400">Your caption preview appears here...</p>
                  )}

                  {previewMediaUrls.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                      {previewMediaUrls.map((u, idx) => {
                        const safe = safeExternalHref(u);
                        if (!safe) return null;
                        if (mediaType === 'video' && idx === 0) {
                          return (
                            <video
                              key={idx}
                              src={safe}
                              poster={safeThumbPreviewUrl || undefined}
                              controls
                              preload="metadata"
                              className="w-full max-h-36 rounded-lg bg-slate-900"
                            />
                          );
                        }
                        return (
                          <img
                            key={idx}
                            src={safe}
                            alt={`Preview ${idx + 1}`}
                            className={`rounded-lg border border-slate-200 object-cover ${
                              previewMediaUrls.length === 1 ? 'w-full h-36' : 'w-20 h-20 shrink-0'
                            }`}
                          />
                        );
                      })}
                    </div>
                  )}

                  {firstComment.trim() && (
                    <div className="pt-2 border-t border-slate-200 text-[11px] space-y-0.5">
                      <div className="font-semibold text-slate-600">
                        First Comment{' '}
                        {FIRST_COMMENT_PLATFORMS.has(activePreviewPlatform)
                          ? '(Official API supported)'
                          : '(Unsupported on this platform)'}
                      </div>
                      <div className="text-slate-700 break-words">{firstComment.trim()}</div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Queue & Publishing History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Queue, Scheduled &amp; Published Posts ({filteredPosts.length})
            </h2>
            <button
              type="button"
              onClick={() => void loadPosts()}
              className="p-1 text-slate-400 hover:text-slate-700 rounded"
              title="Refresh list"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                'all',
                'queued',
                'scheduled',
                'draft',
                'published',
                'partial',
                'failed',
                'cancelled',
              ] as const
            ).map((st) => (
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
            ))}
          </div>
        </div>

        {filteredPosts.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
            No posts in this view yet. Create one above to publish, schedule, or queue it.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPosts.map((post) => {
              const busy = busyId === post.id;
              const isRetryable = post.status === 'partial' || post.status === 'failed';
              const isCancellable = post.status === 'scheduled' || post.status === 'queued';
              const allSucceeded = post.status === 'published';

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
                            ) : post.mediaType === 'carousel' ? (
                              <Layers className="w-3 h-3" />
                            ) : (
                              <ImageIcon className="w-3 h-3" />
                            )}
                            {post.mediaType}
                            {post.mediaType === 'carousel' && post.mediaUrls?.length
                              ? ` (${post.mediaUrls.length})`
                              : ''}
                          </span>
                        )}
                        {post.firstComment && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 inline-flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />
                            1st comment
                          </span>
                        )}
                        {post.scheduledAt && (post.status === 'scheduled' || post.status === 'queued') && (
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

                      {(post.hashtags || post.mentions || post.ctaText) && (
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                          {post.mentions && <span>{post.mentions}</span>}
                          {post.ctaText && <span className="font-medium text-slate-700">CTA: {post.ctaText}</span>}
                          {post.hashtags && <span className="text-blue-700">{post.hashtags}</span>}
                        </div>
                      )}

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

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {!allSucceeded && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePublishNow(post)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          <span>{isRetryable ? 'Retry Failed' : 'Publish Now'}</span>
                        </button>
                      )}
                      {isCancellable && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCancel(post)}
                          className="px-2 py-1.5 text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg inline-flex items-center gap-1"
                          title="Cancel scheduled/queued post"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startEdit(post)}
                        className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200"
                        title="Edit or reschedule"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDuplicate(post)}
                        className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg border border-slate-200"
                        title="Duplicate as draft"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === post.id ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(post)}
                          className="px-2 py-1.5 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(post.id)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg border border-slate-200"
                          title="Delete post"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Per-Platform Publishing Results */}
                  {post.results.length > 0 && (
                    <div className="pt-2.5 border-t border-slate-100 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Platform Publishing Results
                      </div>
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

                  {/* First Comment Results */}
                  {post.firstCommentResults && post.firstCommentResults.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        First Comment Results
                      </div>
                      {post.firstCommentResults.map((fc, idx) => (
                        <div
                          key={`${fc.connectionId}_fc_${idx}`}
                          className="text-[11px] flex items-center gap-1.5 flex-wrap"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              fc.status === 'success'
                                ? 'bg-emerald-500'
                                : fc.status === 'unsupported'
                                  ? 'bg-slate-400'
                                  : 'bg-red-500'
                            }`}
                          />
                          <span className="font-medium text-slate-700">{fc.accountLabel}:</span>
                          <span className="text-slate-500">{fc.message}</span>
                        </div>
                      ))}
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

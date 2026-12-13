import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api, ApiError, formatShortTime, safeExternalHref } from '../lib/api';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  PREDEFINED_NICHES,
  type ConnectionSummary,
  type FreeImageCandidate,
  type GeneratedContentBundle,
  type PlatformId,
  type PostRecord,
  type UserGeminiKeyStatus,
} from '../types';
import { PlatformIcon } from './PlatformIcon';
import { SocialDraftPreviewCard } from './SocialDraftPreviewCard';
import { UserGeminiKeyCard } from './UserGeminiKeyCard';

interface ResearchStudioProps {
  token: string;
  niches: string[];
  connections: ConnectionSummary[];
  activePost: PostRecord | null;
  userGeminiKey: UserGeminiKeyStatus | null;
  onUserGeminiKeyChange: (next: UserGeminiKeyStatus) => void;
  onPostCreatedOrUpdated: (post: PostRecord) => void;
  onRefreshData: () => Promise<void>;
}

const DRAFT_TABS: PlatformId[] = [
  'blogger',
  'wordpress',
  'instagram',
  'bluesky',
  'facebook',
  'x',
  'linkedin',
  'threads',
  'mastodon',
  'telegram',
];

export function ResearchStudio({
  token,
  niches,
  connections,
  activePost,
  userGeminiKey,
  onUserGeminiKeyChange,
  onPostCreatedOrUpdated,
  onRefreshData,
}: ResearchStudioProps) {
  const availableNiches = niches.length > 0 ? niches : [...PREDEFINED_NICHES];
  const [niche, setNiche] = useState<string>(availableNiches[0]);
  const [topic, setTopic] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [customInstruction, setCustomInstruction] = useState('');
  const [initialImageUrl, setInitialImageUrl] = useState('');
  const [autoAttachFreeImage, setAutoAttachFreeImage] = useState(true);
  const [trustedSourcesOnly, setTrustedSourcesOnly] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [searchingImages, setSearchingImages] = useState(false);
  const [imageQuery, setImageQuery] = useState('');
  const [imageCandidates, setImageCandidates] = useState<FreeImageCandidate[]>([]);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<PlatformId>('blogger');
  const [previewMode, setPreviewMode] = useState<'edit' | 'preview'>('edit');
  const [draft, setDraft] = useState<GeneratedContentBundle | null>(
    activePost?.content ?? null
  );
  const connectedPlatforms = useMemo(
    () =>
      ALL_PLATFORMS.filter((p) =>
        connections.some((c) => c.platform === p && c.hasCredentials && c.enabled)
      ),
    [connections]
  );

  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformId[]>(connectedPlatforms);
  const prevConnectedRef = useRef<PlatformId[]>(connectedPlatforms);
  const [useXThread, setUseXThread] = useState(false);
  const [linkSocialToBlog, setLinkSocialToBlog] = useState(true);
  const [appendUtmTracking, setAppendUtmTracking] = useState(false);
  const [includeImage, setIncludeImage] = useState(true);

  useEffect(() => {
    const prev = prevConnectedRef.current;
    const newlyConnected = connectedPlatforms.filter((p) => !prev.includes(p));
    setSelectedPlatforms((current) => {
      const stillConnected = current.filter((p) => connectedPlatforms.includes(p));
      return Array.from(new Set([...stillConnected, ...newlyConnected]));
    });
    prevConnectedRef.current = connectedPlatforms;
  }, [connectedPlatforms]);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setImageCandidates([]);
    setImageQuery(activePost?.content.imageSearchQuery || activePost?.topic || '');
  }, [activePost?.id]);

  useEffect(() => {
    setDraft(activePost?.content ?? null);
  }, [activePost?.id, activePost?.updatedAt]);

  useEffect(() => {
    if (!availableNiches.includes(niche)) {
      setNiche(availableNiches[0]);
    }
  }, [availableNiches, niche]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setGenerating(true);
    try {
      const res = await api.generateContent(token, {
        niche,
        topic: topic.trim() || undefined,
        sourceUrl: sourceUrl.trim() || undefined,
        customInstruction: customInstruction.trim() || undefined,
        imageUrl: initialImageUrl.trim() || undefined,
        autoAttachFreeImage,
        trustedSourcesOnly,
      });
      setDraft(res.post.content);
      setImageCandidates([]);
      setImageQuery(res.post.content.imageSearchQuery || res.post.topic || '');
      onPostCreatedOrUpdated(res.post);
      await onRefreshData();
      const sourceNote = res.keySourceLabel ? ` using ${res.keySourceLabel}` : '';
      const failoverSuffix =
        res.failoverNotes && res.failoverNotes.length > 0
          ? ` (Failover: ${res.failoverNotes[res.failoverNotes.length - 1]})`
          : '';
      setNotice(
        (res.post.content.imageUrl
          ? `Research briefing, multi-platform drafts, and copyright-free photo attached${sourceNote}.`
          : `Research briefing, multi-platform drafts, and visual prompt generated${sourceNote}.`) +
          failoverSuffix
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate content.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveEdits() {
    if (!activePost || !draft) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await api.updatePost(token, activePost.id, draft);
      setDraft(res.post.content);
      onPostCreatedOrUpdated(res.post);
      setNotice('Draft edits saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save edits.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSearchFreeImages() {
    const q = (imageQuery || draft?.imageSearchQuery || activePost?.topic || '').trim();
    if (!q) return;
    setSearchingImages(true);
    setError(null);
    try {
      const res = await api.searchFreeImages(token, q);
      setImageCandidates(res.images);
      if (res.images.length === 0) {
        setNotice('No free stock images found for those keywords. Try shorter English keywords.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to search copyright-free images.');
    } finally {
      setSearchingImages(false);
    }
  }

  async function handlePublishNow() {
    if (!activePost || !draft) return;
    const readySelected = selectedPlatforms.filter((p) => connectedPlatforms.includes(p));
    if (connectedPlatforms.length === 0) {
      setError('No apps are connected yet. Connect Blogger or at least one social media app in Connections first.');
      return;
    }
    if (readySelected.length === 0) {
      setError('Select at least one connected platform to publish.');
      return;
    }
    setError(null);
    setNotice(null);
    setPublishing(true);
    try {
      await api.updatePost(token, activePost.id, draft);
      const res = await api.publishPost(token, activePost.id, {
        platforms: readySelected,
        useXThread,
        linkSocialToBlog,
        appendUtmTracking: linkSocialToBlog && appendUtmTracking,
        includeImage,
        smartLinkUrl: draft.smartLinkUrl?.trim() ?? '',
        smartLinkText: draft.smartLinkText?.trim() ?? '',
      });
      onPostCreatedOrUpdated(res.post);
      await onRefreshData();
      const okCount = res.results.filter((r) => r.status === 'success').length;
      const skipCount = res.results.filter((r) => r.status === 'skipped').length;
      const failCount = res.results.filter(
        (r) => r.status === 'failed' || r.status === 'rate_limited'
      ).length;
      const blogNote = res.blogPostUrl ? ' Blog link attached to social captions.' : '';
      setNotice(
        `Publish sweep complete: ${okCount} succeeded, ${skipCount} skipped, ${failCount} failed.${blogNote}`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Publishing failed.');
    } finally {
      setPublishing(false);
    }
  }

  async function handleCopyImagePrompt() {
    if (!draft?.imagePrompt) return;
    try {
      await navigator.clipboard.writeText(draft.imagePrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard restricted
    }
  }

  function toggleTargetPlatform(platform: PlatformId) {
    if (!connectedPlatforms.includes(platform)) return;
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((p) => p !== platform) : [...prev, platform]
    );
  }

  const enabledAccountsTotal = connections.filter((c) => c.hasCredentials && c.enabled).length;
  const readyPlatformsCount = ALL_PLATFORMS.filter((p) =>
    connections.some((c) => c.platform === p && c.hasCredentials && c.enabled)
  ).length;
  const validDraftImageUrl = draft?.imageUrl ? safeExternalHref(draft.imageUrl) : null;
  const previewImageUrl = includeImage ? validDraftImageUrl : null;
  const activeAccountLabel = useMemo(() => {
    const enabled = connections
      .filter((c) => c.platform === activeTab && c.hasCredentials && c.enabled)
      .sort((a, b) => a.priority - b.priority);
    return enabled[0]?.accountLabel;
  }, [connections, activeTab]);

  return (
    <div className="space-y-6 min-w-0">
      <UserGeminiKeyCard
        token={token}
        status={userGeminiKey}
        variant="compact"
        onStatusChange={onUserGeminiKeyChange}
      />

      {/* Research & Topic Prompt Bar */}
      <form
        onSubmit={handleGenerate}
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Live Topic Research &amp; Content Synthesis
            </h2>
            <p className="text-sm text-slate-500 mt-0.5 break-words">
              Uses Gemini with Google Search Grounding (with automatic live trusted news feed fallback on Free-Tier keys) to fetch current facts and draft tailored posts.
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {readyPlatformsCount} / {ALL_PLATFORMS.length} platforms ready ({enabledAccountsTotal} accounts)
          </span>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-600 mb-2">
            Select Category / Niche ({availableNiches.length} available)
          </span>
          <div className="flex flex-wrap gap-2">
            {availableNiches.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setNiche(item)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors max-w-full break-words text-left ${
                  niche === item
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Custom Topic or Keyword (Optional)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Leave blank to auto-discover top trending story..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Post Cover Image HTTPS URL (Optional)
            </label>
            <div className="relative">
              <ImageIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="url"
                value={initialImageUrl}
                onChange={(e) => setInitialImageUrl(e.target.value)}
                placeholder="Leave blank to auto-attach copyright-free photo..."
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
            <div className="mt-2 flex flex-col gap-1.5">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAttachFreeImage}
                  onChange={(e) => setAutoAttachFreeImage(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span>
                  Auto-find &amp; attach copyright-free photo (Wikimedia Commons / Openverse / Pexels / Pixabay)
                </span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-emerald-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trustedSourcesOnly}
                  onChange={(e) => setTrustedSourcesOnly(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-600"
                />
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Trusted sources &amp; fact-check only (reputable news, official .gov/.edu &amp; verified media)
                </span>
              </label>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Source Article URL or RSS Feed URL (Optional — synthesize directly from a link or feed)
          </label>
          <div className="relative">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://example.com/news-article or https://example.com/feed.xml"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 font-mono"
            />
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="flex-1">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Custom AI Instructions (Optional — language, tone, audience, CTA)</span>
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder="Example: Write in natural Bengali with an authoritative newsroom tone, include 3 actionable takeaways, and end with a question..."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <button
            type="submit"
            disabled={generating}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Researching Web...</span>
              </>
            ) : (
              <>
                <Globe className="w-4 h-4" />
                <span>Generate</span>
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2.5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}
      </form>

      {/* Active Post Workbench */}
      {!activePost || !draft ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-12 text-center">
          <Globe className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">
            Ready to research live stories
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            Pick a niche above, optionally add Custom AI Instructions, and click Generate to pull live Google Search context and build multi-platform drafts.
          </p>
        </div>
      ) : (
        <div className="grid xl:grid-cols-12 gap-6 items-start">
          {/* Left 8 cols: Platform Draft Preview & Editor */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 break-words">
                  {activePost.topic}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                  <span>{activePost.niche}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activePost.sources?.length ?? 0} web sources</span>
                  <span aria-hidden="true">·</span>
                  <span>Updated {formatShortTime(activePost.updatedAt)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('edit')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      previewMode === 'edit'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('preview')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      previewMode === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Preview
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveEdits}
                  disabled={saving}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Draft'}</span>
                </button>
              </div>
            </div>

            {/* Platform Draft Format Tabs */}
            <div className="px-4 sm:px-6 pt-3 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
              {DRAFT_TABS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setActiveTab(p)}
                  className={`pb-3 px-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 ${
                    activeTab === p
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <PlatformIcon platform={p} className="w-4 h-4" />
                  <span>{PLATFORM_META[p].shortName}</span>
                </button>
              ))}
            </div>

            <div className="p-4 sm:p-6">
              {(activeTab === 'blogger' || activeTab === 'wordpress') && (
                <div className="space-y-4">
                  <p className="text-xs text-slate-500">
                    {activeTab === 'wordpress'
                      ? 'WordPress REST API article draft (shared long-form SEO article with Google Blogger).'
                      : 'Google Blogger SEO article draft (shared long-form SEO article with WordPress).'}
                  </p>
                  {previewMode === 'edit' ? (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1.5">
                          SEO Article Title
                        </label>
                        <input
                          type="text"
                          value={draft.seoTitle}
                          onChange={(e) => setDraft({ ...draft, seoTitle: e.target.value })}
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1.5">
                          Meta Description ({draft.metaDescription.length} chars)
                        </label>
                        <input
                          type="text"
                          value={draft.metaDescription}
                          onChange={(e) =>
                            setDraft({ ...draft, metaDescription: e.target.value })
                          }
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1.5">
                          Article Body (Markdown headings &amp; paragraphs)
                        </label>
                        <textarea
                          rows={14}
                          value={draft.bloggerArticleText}
                          onChange={(e) =>
                            setDraft({ ...draft, bloggerArticleText: e.target.value })
                          }
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1.5">
                          Tags (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={(draft.bloggerTags ?? []).join(', ')}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              bloggerTags: e.target.value
                                .split(',')
                                .map((t) => t.trim())
                                .filter(Boolean),
                            })
                          }
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="pt-2 border-t border-slate-200 grid sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-600 mb-1.5">
                            Social Teaser Hook (shared on social platforms with Blog Link)
                          </label>
                          <textarea
                            rows={2}
                            maxLength={320}
                            value={draft.socialTeaser ?? ''}
                            onChange={(e) =>
                              setDraft({ ...draft, socialTeaser: e.target.value })
                            }
                            placeholder="1-2 lines teasing the full article..."
                            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-600 mb-1.5">
                            Published Blog Article Link (auto-filled when Blog publishes first)
                          </label>
                          <input
                            type="url"
                            value={draft.blogPostUrl ?? ''}
                            onChange={(e) =>
                              setDraft({ ...draft, blogPostUrl: e.target.value })
                            }
                            placeholder="Auto-captured from Blogger / WordPress publish URL, or paste manually"
                            className="w-full px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="sm:col-span-2 p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                          <div className="flex items-start gap-2">
                            <Link2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900">
                                Blogger Smartlink — Adsterra / Monetag (Optional)
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                                Automatically links your Smartlink behind the Blogger cover image, lead summary text, and mid/end article CTA links when publishing to Blogger.
                              </p>
                            </div>
                          </div>
                          <div className="grid sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Smartlink URL
                              </label>
                              <input
                                type="url"
                                value={draft.smartLinkUrl ?? ''}
                                onChange={(e) =>
                                  setDraft({ ...draft, smartLinkUrl: e.target.value })
                                }
                                placeholder="https://... (Adsterra / Monetag Smartlink)"
                                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                Linked Text / CTA Label (Optional)
                              </label>
                              <input
                                type="text"
                                maxLength={180}
                                value={draft.smartLinkText ?? ''}
                                onChange={(e) =>
                                  setDraft({ ...draft, smartLinkText: e.target.value })
                                }
                                placeholder="👉 Read Full Story & Exclusive Update →"
                                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    (() => {
                      const validSmartLink = draft.smartLinkUrl
                        ? safeExternalHref(draft.smartLinkUrl)
                        : null;
                      const smartLabel =
                        draft.smartLinkText?.trim() || '👉 Read Full Story & Exclusive Update →';
                      return (
                        <article className="max-w-none space-y-4">
                          {validDraftImageUrl &&
                            (validSmartLink ? (
                              <a
                                href={validSmartLink}
                                target="_blank"
                                rel="noopener noreferrer nofollow sponsored"
                                title="Linked to your Smartlink on Blogger"
                                className="block group relative"
                              >
                                <img
                                  src={validDraftImageUrl}
                                  alt={draft.seoTitle}
                                  referrerPolicy="no-referrer"
                                  className="w-full max-h-72 object-cover rounded-lg border border-blue-300 group-hover:opacity-95 transition-opacity"
                                />
                                <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-700">
                                  <Link2 className="w-3 h-3" /> Cover image linked to Smartlink
                                </span>
                              </a>
                            ) : (
                              <img
                                src={validDraftImageUrl}
                                alt={draft.seoTitle}
                                referrerPolicy="no-referrer"
                                className="w-full max-h-72 object-cover rounded-lg border border-slate-200"
                              />
                            ))}
                          <div className="text-xs text-slate-500 font-mono break-words">
                            /{draft.seoSlug} · {(draft.bloggerTags ?? []).join(' · ')}
                          </div>
                          <h2 className="text-2xl font-bold text-slate-900 leading-snug">
                            {draft.seoTitle}
                          </h2>
                          <p className="text-sm italic border-b border-slate-200 pb-4">
                            {validSmartLink ? (
                              <a
                                href={validSmartLink}
                                target="_blank"
                                rel="noopener noreferrer nofollow sponsored"
                                className="text-blue-700 underline"
                              >
                                {draft.metaDescription}
                              </a>
                            ) : (
                              <span className="text-slate-600">{draft.metaDescription}</span>
                            )}
                          </p>
                          <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
                            {draft.bloggerArticleText.split(/\r?\n/).map((line, idx) => {
                              const trimmed = line.trim();
                              if (!trimmed) return null;
                              if (trimmed.startsWith('## ')) {
                                return (
                                  <h3
                                    key={idx}
                                    className="text-lg font-semibold text-slate-900 pt-2"
                                  >
                                    {trimmed.slice(3)}
                                  </h3>
                                );
                              }
                              if (trimmed.startsWith('### ')) {
                                return (
                                  <h4
                                    key={idx}
                                    className="text-base font-semibold text-slate-900 pt-1"
                                  >
                                    {trimmed.slice(4)}
                                  </h4>
                                );
                              }
                              return <p key={idx}>{trimmed}</p>;
                            })}
                          </div>
                          {validSmartLink && (
                            <div className="pt-2">
                              <a
                                href={validSmartLink}
                                target="_blank"
                                rel="noopener noreferrer nofollow sponsored"
                                className="inline-block px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                              >
                                {smartLabel}
                              </a>
                            </div>
                          )}
                        </article>
                      );
                    })()
                  )}
                </div>
              )}

              {activeTab === 'instagram' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Instagram Business Caption &amp; Hashtags</span>
                    <span
                      className={`font-mono tabular-nums ${
                        (draft.instagramCaption ?? '').length > 2200
                          ? 'text-red-600 font-semibold'
                          : ''
                      }`}
                    >
                      {(draft.instagramCaption ?? '').length} / 2200
                    </span>
                  </div>
                  <progress
                    value={Math.min(2200, (draft.instagramCaption ?? '').length)}
                    max={2200}
                    className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600"
                  />
                  {previewMode === 'edit' ? (
                    <textarea
                      rows={9}
                      maxLength={2200}
                      value={draft.instagramCaption ?? ''}
                      onChange={(e) =>
                        setDraft({ ...draft, instagramCaption: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  ) : (
                    <SocialDraftPreviewCard
                      platform="instagram"
                      draft={draft}
                      accountLabel={activeAccountLabel}
                      imageUrl={previewImageUrl}
                      linkSocialToBlog={linkSocialToBlog}
                    />
                  )}
                </div>
              )}

              {activeTab === 'bluesky' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Bluesky Post (AT Protocol)</span>
                    <span
                      className={`font-mono tabular-nums ${
                        draft.blueskyPost.length > 300 ? 'text-red-600 font-semibold' : ''
                      }`}
                    >
                      {draft.blueskyPost.length} / 300
                    </span>
                  </div>
                  <progress
                    value={Math.min(300, draft.blueskyPost.length)}
                    max={300}
                    className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600"
                  />
                  {previewMode === 'edit' ? (
                    <textarea
                      rows={5}
                      maxLength={300}
                      value={draft.blueskyPost}
                      onChange={(e) => setDraft({ ...draft, blueskyPost: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  ) : (
                    <SocialDraftPreviewCard
                      platform="bluesky"
                      draft={draft}
                      accountLabel={activeAccountLabel}
                      imageUrl={previewImageUrl}
                      linkSocialToBlog={linkSocialToBlog}
                    />
                  )}
                </div>
              )}

              {activeTab === 'facebook' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Facebook Page Post</span>
                    <span className="font-mono tabular-nums">
                      {draft.facebookPost.length} chars
                    </span>
                  </div>
                  {previewMode === 'edit' ? (
                    <textarea
                      rows={8}
                      value={draft.facebookPost}
                      onChange={(e) => setDraft({ ...draft, facebookPost: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  ) : (
                    <SocialDraftPreviewCard
                      platform="facebook"
                      draft={draft}
                      accountLabel={activeAccountLabel}
                      imageUrl={previewImageUrl}
                      linkSocialToBlog={linkSocialToBlog}
                    />
                  )}
                </div>
              )}

              {activeTab === 'x' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600">
                      Publish format for X
                    </span>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setUseXThread(false)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                          !useXThread ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        Single Post
                      </button>
                      <button
                        type="button"
                        onClick={() => setUseXThread(true)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                          useXThread ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        3-Part Thread
                      </button>
                    </div>
                  </div>

                  {previewMode === 'preview' ? (
                    <SocialDraftPreviewCard
                      platform="x"
                      draft={draft}
                      accountLabel={activeAccountLabel}
                      imageUrl={previewImageUrl}
                      useXThread={useXThread}
                      linkSocialToBlog={linkSocialToBlog}
                    />
                  ) : !useXThread ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>Single Post</span>
                        <span
                          className={`font-mono tabular-nums ${
                            draft.xPost.length > 280 ? 'text-red-600 font-semibold' : ''
                          }`}
                        >
                          {draft.xPost.length} / 280
                        </span>
                      </div>
                      <progress
                        value={Math.min(280, draft.xPost.length)}
                        max={280}
                        className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600"
                      />
                      <textarea
                        rows={4}
                        maxLength={280}
                        value={draft.xPost}
                        onChange={(e) => setDraft({ ...draft, xPost: e.target.value })}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {(draft.xThread ?? []).map((part, idx) => (
                        <div key={idx} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Post {idx + 1}</span>
                            <span className="font-mono tabular-nums">{part.length} / 280</span>
                          </div>
                          <textarea
                            rows={3}
                            maxLength={280}
                            value={part}
                            onChange={(e) => {
                              const next = [...(draft.xThread ?? [])];
                              next[idx] = e.target.value;
                              setDraft({ ...draft, xThread: next });
                            }}
                            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'linkedin' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>LinkedIn Executive Post</span>
                    <span className="font-mono tabular-nums">
                      {(draft.linkedinPost ?? '').length} / 3000
                    </span>
                  </div>
                  {previewMode === 'edit' ? (
                    <textarea
                      rows={9}
                      maxLength={3000}
                      value={draft.linkedinPost ?? ''}
                      onChange={(e) => setDraft({ ...draft, linkedinPost: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  ) : (
                    <SocialDraftPreviewCard
                      platform="linkedin"
                      draft={draft}
                      accountLabel={activeAccountLabel}
                      imageUrl={previewImageUrl}
                      linkSocialToBlog={linkSocialToBlog}
                    />
                  )}
                </div>
              )}

              {activeTab === 'threads' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Meta Threads Post</span>
                    <span
                      className={`font-mono tabular-nums ${
                        (draft.threadsPost ?? '').length > 500
                          ? 'text-red-600 font-semibold'
                          : ''
                      }`}
                    >
                      {(draft.threadsPost ?? '').length} / 500
                    </span>
                  </div>
                  <progress
                    value={Math.min(500, (draft.threadsPost ?? '').length)}
                    max={500}
                    className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600"
                  />
                  {previewMode === 'edit' ? (
                    <textarea
                      rows={6}
                      maxLength={500}
                      value={draft.threadsPost ?? ''}
                      onChange={(e) => setDraft({ ...draft, threadsPost: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  ) : (
                    <SocialDraftPreviewCard
                      platform="threads"
                      draft={draft}
                      accountLabel={activeAccountLabel}
                      imageUrl={previewImageUrl}
                      linkSocialToBlog={linkSocialToBlog}
                    />
                  )}
                </div>
              )}

              {activeTab === 'mastodon' && (
                <div className="space-y-3">
                  {(() => {
                    const mastodonText = draft.mastodonPost ?? draft.threadsPost ?? '';
                    return (
                      <>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>Mastodon Status Update</span>
                          <span
                            className={`font-mono tabular-nums ${
                              mastodonText.length > 500 ? 'text-red-600 font-semibold' : ''
                            }`}
                          >
                            {mastodonText.length} / 500
                          </span>
                        </div>
                        <progress
                          value={Math.min(500, mastodonText.length)}
                          max={500}
                          className="w-full h-1.5 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-blue-600 [&::-moz-progress-bar]:bg-blue-600"
                        />
                        {previewMode === 'edit' ? (
                          <textarea
                            rows={6}
                            maxLength={500}
                            value={mastodonText}
                            onChange={(e) =>
                              setDraft({ ...draft, mastodonPost: e.target.value })
                            }
                            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        ) : (
                          <SocialDraftPreviewCard
                            platform="mastodon"
                            draft={draft}
                            accountLabel={activeAccountLabel}
                            imageUrl={previewImageUrl}
                            linkSocialToBlog={linkSocialToBlog}
                          />
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              {activeTab === 'telegram' && (
                <div className="space-y-3">
                  {(() => {
                    const telegramText =
                      draft.telegramPost ??
                      [draft.seoTitle, draft.researchSummary, draft.xPost]
                        .filter(Boolean)
                        .join('\n\n');
                    return (
                      <>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>Telegram Channel Broadcast</span>
                          <span
                            className={`font-mono tabular-nums ${
                              telegramText.length > 4000 ? 'text-red-600 font-semibold' : ''
                            }`}
                          >
                            {telegramText.length} / 4000
                          </span>
                        </div>
                        {previewMode === 'edit' ? (
                          <textarea
                            rows={8}
                            maxLength={4000}
                            value={telegramText}
                            onChange={(e) =>
                              setDraft({ ...draft, telegramPost: e.target.value })
                            }
                            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        ) : (
                          <SocialDraftPreviewCard
                            platform="telegram"
                            draft={draft}
                            accountLabel={activeAccountLabel}
                            imageUrl={previewImageUrl}
                            linkSocialToBlog={linkSocialToBlog}
                          />
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 cols: Post Visual Media, Publish Controls & Grounding Citations */}
          <div className="xl:col-span-4 space-y-6 min-w-0">
            {/* Post Visual & Copyright-Free Photo Finder */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">
                  Post Visual (Optional · Copyright-Free)
                </h4>
                {validDraftImageUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        imageUrl: '',
                        imageSource: undefined,
                        imageLicense: undefined,
                        imageAttribution: undefined,
                      })
                    }
                    className="text-xs font-medium text-slate-500 hover:text-red-600"
                  >
                    Remove image
                  </button>
                ) : (
                  <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
                )}
              </div>

              {validDraftImageUrl && (
                <div className="space-y-1.5">
                  <img
                    src={validDraftImageUrl}
                    alt={draft.seoTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-40 object-cover rounded-lg border border-slate-200 bg-slate-100"
                  />
                  {(draft.imageSource || draft.imageLicense) && (
                    <div className="text-[11px] text-slate-500 break-words">
                      {[draft.imageSource, draft.imageLicense].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Attached Image HTTPS URL (Optional across connected blogs &amp; social apps)
                </label>
                <input
                  type="url"
                  value={draft.imageUrl ?? ''}
                  onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                  placeholder="https://... (leave blank for text + link only)"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Browse / Swap Copyright-Free Stock Images */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <label className="block text-xs font-medium text-slate-600">
                  Search &amp; Swap Free Stock / Editorial Photos
                </label>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    value={imageQuery}
                    onChange={(e) => setImageQuery(e.target.value)}
                    placeholder="English keywords (e.g. solar panel)"
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    disabled={searchingImages}
                    onClick={handleSearchFreeImages}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {searchingImages ? 'Searching...' : 'Find Photos'}
                  </button>
                </div>

                {imageCandidates.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {imageCandidates.slice(0, 6).map((img) => {
                      const isSelected = draft.imageUrl === img.url;
                      return (
                        <button
                          key={img.url}
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              imageUrl: img.url,
                              imageSource: img.source,
                              imageLicense: img.license,
                              imageAttribution: img.attribution,
                            })
                          }
                          className={`group text-left rounded-lg overflow-hidden border transition-colors ${
                            isSelected
                              ? 'border-blue-600 ring-2 ring-blue-600/20'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <img
                            src={img.url}
                            alt={img.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-20 object-cover bg-slate-100"
                          />
                          <div className="px-2 py-1 text-[10px] text-slate-600 truncate bg-white">
                            {img.source}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {draft.imagePrompt && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600">
                      Visual Description
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyImagePrompt}
                      className="text-[11px] font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                    >
                      {copiedPrompt ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{draft.imagePrompt}</p>
                </div>
              )}
            </div>

            {/* Publish Box */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">Publish Channels</h4>
                <div className="flex items-center gap-2">
                  {connectedPlatforms.length > 0 &&
                    selectedPlatforms.length < connectedPlatforms.length && (
                      <button
                        type="button"
                        onClick={() => setSelectedPlatforms(connectedPlatforms)}
                        className="text-[11px] font-medium text-blue-600 hover:underline"
                      >
                        Select all connected
                      </button>
                    )}
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {selectedPlatforms.filter((p) => connectedPlatforms.includes(p)).length} /{' '}
                    {connectedPlatforms.length} connected
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkSocialToBlog}
                    onChange={(e) => setLinkSocialToBlog(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                  />
                  <div className="text-xs space-y-0.5 min-w-0">
                    <div className="font-medium text-slate-900">
                      Blog-first sequential publish &amp; link sharing
                    </div>
                    <div className="text-slate-500 leading-relaxed break-words">
                      Publishes the full article to Blogger/WordPress first, captures its live URL,
                      and shares Headline + 2-line teaser + Read More link across connected social apps.
                    </div>
                  </div>
                </label>

                {linkSocialToBlog && (
                  <label className="flex items-start gap-2 pt-2 border-t border-slate-200/80 pl-6 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appendUtmTracking}
                      onChange={(e) => setAppendUtmTracking(e.target.checked)}
                      className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                    />
                    <div className="text-[11px] text-slate-600 leading-relaxed">
                      <span className="font-medium text-slate-800">
                        Append automatic UTM tracking links (Optional)
                      </span>{' '}
                      — Adds <span className="font-mono">utm_source=&lt;platform&gt;&amp;utm_medium=social</span>{' '}
                      to shared blog links for Google Analytics / Search Console attribution.
                    </div>
                  </label>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeImage}
                  onChange={(e) => setIncludeImage(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                />
                <div className="text-xs space-y-0.5 min-w-0">
                  <div className="font-medium text-slate-900">
                    Include cover image when publishing (Optional)
                  </div>
                  <div className="text-slate-500 leading-relaxed break-words">
                    {validDraftImageUrl
                      ? 'Attaches the selected image across connected blogs and social platforms (falls back to text + link if a network declines media).'
                      : 'No image URL attached right now — uncheck or leave blank for text + blog link only.'}
                  </div>
                </div>
              </label>

              {connectedPlatforms.length === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  No apps are connected yet. Connect Blogger, WordPress, or your social media apps
                  in <strong>Connections</strong>—only connected apps can receive posts.
                </div>
              )}

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {ALL_PLATFORMS.map((p) => {
                  const platformConns = connections
                    .filter((c) => c.platform === p)
                    .sort((a, b) => a.priority - b.priority);
                  const enabledConns = platformConns.filter((c) => c.hasCredentials && c.enabled);
                  const isReady = enabledConns.length > 0;
                  const checked = isReady && selectedPlatforms.includes(p);
                  const lastRes = (activePost.publishResults ?? []).find((r) => r.platform === p);

                  return (
                    <label
                      key={p}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 ${
                        isReady
                          ? 'cursor-pointer hover:bg-slate-50'
                          : 'cursor-not-allowed bg-slate-50/60 opacity-65'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!isReady}
                          checked={checked}
                          onChange={() => toggleTargetPlatform(p)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:opacity-40 shrink-0"
                        />
                        <PlatformIcon platform={p} className="w-4 h-4 text-slate-700 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 break-words">
                            {PLATFORM_META[p].shortName}
                          </div>
                          <div className="text-xs text-slate-500 break-words">
                            {isReady
                              ? enabledConns.length > 1
                                ? `${enabledConns[0].accountLabel} (+${enabledConns.length - 1} failover)`
                                : enabledConns[0].accountLabel
                              : platformConns.length > 0
                                ? 'Paused in Connections (skipped)'
                                : 'Not connected (cannot post)'}
                          </div>
                        </div>
                      </div>
                      {lastRes && (
                        <span
                          className={`text-xs font-medium shrink-0 ${
                            lastRes.status === 'success'
                              ? 'text-emerald-700'
                              : lastRes.status === 'skipped'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {lastRes.status === 'success'
                            ? 'Sent'
                            : lastRes.status === 'skipped'
                              ? 'Skipped'
                              : 'Failed'}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={
                  publishing ||
                  connectedPlatforms.length === 0 ||
                  selectedPlatforms.filter((p) => connectedPlatforms.includes(p)).length === 0
                }
                onClick={handlePublishNow}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {publishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Publishing to Connected Apps...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Publish to Connected Apps</span>
                  </>
                )}
              </button>

              {(activePost.publishResults?.length ?? 0) > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="text-xs font-medium text-slate-600">Latest Dispatch Outcomes</div>
                  {(activePost.publishResults ?? []).map((res) => {
                    const validLink = res.remoteUrl ? safeExternalHref(res.remoteUrl) : null;
                    return (
                      <div
                        key={res.platform}
                        className="text-xs text-slate-600 flex items-start justify-between gap-2"
                      >
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                          <strong className="text-slate-900">
                            {PLATFORM_META[res.platform]?.shortName ?? res.platform}
                            {res.accountLabel ? ` (${res.accountLabel})` : ''}:
                          </strong>{' '}
                          {res.message}
                        </span>
                        {validLink && (
                          <a
                            href={validLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:underline shrink-0 inline-flex items-center gap-1"
                          >
                            View <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Grounding Sources */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900">
                Google Search Grounding Briefing
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed break-words">
                {draft.researchSummary || 'Verified real-time search context attached to this draft.'}
              </p>

              <div className="pt-2 border-t border-slate-200 space-y-2">
                {(activePost.sources?.length ?? 0) === 0 ? (
                  <p className="text-xs text-slate-500">No external web citations returned.</p>
                ) : (
                  (activePost.sources ?? []).map((src, i) => {
                    const href = safeExternalHref(src.uri);
                    if (!href) return null;
                    return (
                      <a
                        key={i}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-2 text-xs text-blue-700 hover:text-blue-800 hover:underline py-1"
                      >
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                          {src.title || href}
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      </a>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

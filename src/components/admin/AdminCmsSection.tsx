import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, Plus, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react';
import type { SiteConfig } from '../../types';
import { BrandLogo } from '../BrandLogo';

type CmsCategory = 'brand' | 'seo' | 'hero' | 'features' | 'workflow' | 'legal' | 'niches';

interface AdminCmsSectionProps {
  cmsForm: SiteConfig;
  highlightsText: string;
  nichesText: string;
  cmsSaving: boolean;
  cmsNotice: string | null;
  cmsError: string | null;
  onUpdateCmsForm: (next: SiteConfig) => void;
  onUpdateHighlightsText: (next: string) => void;
  onUpdateNichesText: (next: string) => void;
  onSaveCms: (e: React.FormEvent) => void;
  onResetCms: () => void;
}

const MAX_ICON_BYTES = 300 * 1024;
const ALLOWED_ICON_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/svg+xml',
]);

const CMS_CATEGORIES: { id: CmsCategory; label: string; description: string }[] = [
  { id: 'brand', label: 'Brand, Icon & Nav', description: 'Site icon, favicon, title & nav links' },
  { id: 'seo', label: 'SEO & Search', description: 'Meta tags, Schema.org, sitemap & FAQ' },
  { id: 'hero', label: 'Hero Banner', description: 'Main headline, subtitle & highlights' },
  { id: 'features', label: 'Capability Cards', description: '4 homepage capability blocks' },
  { id: 'workflow', label: 'Workflow & Architecture', description: '3-step flow, channels & architecture' },
  { id: 'legal', label: 'Footer, Support & Legal', description: 'Copyright, Support info, Privacy & Terms' },
  { id: 'niches', label: 'Topic Niches', description: 'Manage studio & cron topic presets' },
];

export function AdminCmsSection({
  cmsForm,
  highlightsText,
  nichesText,
  cmsSaving,
  cmsNotice,
  cmsError,
  onUpdateCmsForm,
  onUpdateHighlightsText,
  onUpdateNichesText,
  onSaveCms,
  onResetCms,
}: AdminCmsSectionProps) {
  const [category, setCategory] = useState<CmsCategory>('brand');
  const [newNicheInput, setNewNicheInput] = useState('');
  const [bulkNicheMode, setBulkNicheMode] = useState(false);
  const [iconStatusMsg, setIconStatusMsg] = useState<string | null>(null);
  const [iconErrorMsg, setIconErrorMsg] = useState<string | null>(null);
  const [downloadingIcon, setDownloadingIcon] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setIconStatusMsg(null);
    setIconErrorMsg(null);
  }, [cmsForm.updatedAt]);

  const parsedNicheChips = nichesText
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);

  function handleAddNicheChip() {
    const trimmed = newNicheInput.trim();
    if (!trimmed) return;
    if (parsedNicheChips.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
      setNewNicheInput('');
      return;
    }
    const next = [...parsedNicheChips, trimmed];
    onUpdateNichesText(next.join('\n'));
    setNewNicheInput('');
  }

  function handleRemoveNicheChip(target: string) {
    const next = parsedNicheChips.filter((item) => item !== target);
    onUpdateNichesText(next.join('\n'));
  }

  function handleIconFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    setIconStatusMsg(null);
    setIconErrorMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_ICON_BYTES) {
      setIconErrorMsg('Icon file is too large. Please upload an image under 300 KB.');
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isAllowedExt =
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.webp') ||
      lowerName.endsWith('.ico') ||
      lowerName.endsWith('.svg');

    if (file.type && !ALLOWED_ICON_MIME.has(file.type.toLowerCase()) && !isAllowedExt) {
      setIconErrorMsg('Unsupported file type. Upload PNG, JPG, WebP, ICO, or SVG.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        setIconErrorMsg('Could not read image file. Please select a valid PNG, JPG, WebP, ICO, or SVG.');
        return;
      }
      onUpdateCmsForm({ ...cmsForm, siteIconDataUrl: result });
      setIconStatusMsg('New icon loaded in preview. Click "Save Live Changes" to publish.');
    };
    reader.onerror = () => {
      setIconErrorMsg('Failed to read the selected icon file.');
    };
    reader.readAsDataURL(file);
  }

  async function handleDownloadServerIcon() {
    setIconErrorMsg(null);
    setIconStatusMsg(null);
    setDownloadingIcon(true);
    try {
      const res = await fetch('/api/site-icon?download=1', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Failed to download icon (${res.status}).`);
      }
      const disposition = res.headers.get('content-disposition') ?? '';
      const nameMatch = /filename="([^"]+)"/i.exec(disposition);
      const fallbackExt = res.headers.get('content-type')?.includes('png')
        ? 'png'
        : res.headers.get('content-type')?.includes('jpeg')
          ? 'jpg'
          : res.headers.get('content-type')?.includes('webp')
            ? 'webp'
            : res.headers.get('content-type')?.includes('icon')
              ? 'ico'
              : 'svg';
      const filename = nameMatch?.[1] || `site-icon.${fallbackExt}`;
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      setIconStatusMsg(`Downloaded active server icon (${filename}).`);
    } catch (err) {
      setIconErrorMsg(err instanceof Error ? err.message : 'Unable to download server icon.');
    } finally {
      setDownloadingIcon(false);
    }
  }

  return (
    <form onSubmit={onSaveCms} className="space-y-5">
      {/* Top Save / Reset Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">
            Site Copy &amp; Topic Niches Editor
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 break-words">
            Select a section to update live headlines, navigation links, cards, or studio niches
            without touching code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={cmsSaving}
            onClick={onResetCms}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Defaults</span>
          </button>
          <button
            type="submit"
            disabled={cmsSaving}
            className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{cmsSaving ? 'Saving...' : 'Save Live Changes'}</span>
          </button>
        </div>
      </div>

      {cmsError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {cmsError}
        </div>
      )}
      {cmsNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800">
          {cmsNotice}
        </div>
      )}

      {/* Split Category Navigation + Focused Section Form */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <nav className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
          {CMS_CATEGORIES.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-lg text-left transition-colors min-w-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-semibold break-words">{item.label}</div>
                <div
                  className={`text-xs mt-0.5 break-words ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.description}
                </div>
              </button>
            );
          })}
        </nav>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5 min-w-0">
          {category === 'brand' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Brand, Site Icon &amp; Top Navigation
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage your website icon/favicon, page title, header links, and sign-in button
                  label.
                </p>
              </div>

              {/* Website Icon & Favicon Management */}
              <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 p-1.5">
                      <BrandLogo
                        iconUrl={cmsForm.siteIconDataUrl}
                        className="w-10 h-10 shrink-0"
                        alt={`${cmsForm.appName} icon preview`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">
                        Website Icon &amp; Browser Favicon
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 break-words">
                        {cmsForm.siteIconDataUrl
                          ? 'Custom icon selected. Automatically used as browser favicon (/favicon.ico), Google Search icon, Apple touch icon, header & footer logo.'
                          : 'Using default built-in brand icon automatically as favicon and logo until you upload a custom one.'}
                      </p>
                    </div>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.ico,.svg,image/png,image/jpeg,image/webp,image/x-icon,image/vnd.microsoft.icon,image/svg+xml"
                  onChange={handleIconFileSelected}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload New Icon</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingIcon}
                    onClick={handleDownloadServerIcon}
                    className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloadingIcon ? 'Downloading...' : 'Download Server Icon'}</span>
                  </button>

                  {cmsForm.siteIconDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setIconErrorMsg(null);
                        onUpdateCmsForm({ ...cmsForm, siteIconDataUrl: '' });
                        setIconStatusMsg(
                          'Reverted to default icon in preview. Click "Save Live Changes" to apply.'
                        );
                      }}
                      className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Use Default Icon</span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 break-words">
                  Accepts PNG, JPG, WebP, ICO, or SVG (max 300 KB). Downloading fetches whichever icon
                  is currently saved on the server.
                </p>

                {iconErrorMsg && (
                  <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                    {iconErrorMsg}
                  </div>
                )}
                {iconStatusMsg && (
                  <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 break-words">
                    {iconStatusMsg}
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    App Name
                  </label>
                  <input
                    type="text"
                    required
                    value={cmsForm.appName}
                    onChange={(e) => onUpdateCmsForm({ ...cmsForm, appName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Header Login Button Label
                  </label>
                  <input
                    type="text"
                    required
                    value={cmsForm.loginButtonLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, loginButtonLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nav Link 1
                  </label>
                  <input
                    type="text"
                    value={cmsForm.navFeaturesLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, navFeaturesLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nav Link 2
                  </label>
                  <input
                    type="text"
                    value={cmsForm.navWorkflowLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, navWorkflowLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nav Link 3
                  </label>
                  <input
                    type="text"
                    value={cmsForm.navChannelsLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, navChannelsLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Nav Link 4
                  </label>
                  <input
                    type="text"
                    value={cmsForm.navArchitectureLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, navArchitectureLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </>
          )}

          {category === 'seo' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Search Engine Optimization (SEO), Social Cards &amp; Schema.org
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  Manage search engine titles, meta descriptions, verification tags, robots
                  indexing, and Schema.org FAQ entries.
                </p>
              </div>

              {/* Live Google Search Snippet Preview */}
              <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500">
                  Google Search Result Snippet Preview
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <BrandLogo
                    iconUrl={cmsForm.siteIconDataUrl}
                    className="w-5 h-5 shrink-0 rounded"
                    alt={`${cmsForm.appName} favicon preview`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800 truncate">
                      {cmsForm.appName || 'PostPulse'}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-mono truncate">
                      {cmsForm.canonicalUrl?.trim() || 'https://postpulse.online/'}
                    </div>
                  </div>
                </div>
                <div className="text-base font-medium text-blue-700 leading-snug break-words pt-0.5">
                  {cmsForm.seoTitle || `${cmsForm.appName} — AI Content Research & Auto-Publishing`}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed break-words">
                  {cmsForm.seoDescription || cmsForm.heroSubtitle}
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      SEO Page Title (&lt;title&gt; &amp; og:title)
                    </label>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        cmsForm.seoTitle.length >= 30 && cmsForm.seoTitle.length <= 60
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {cmsForm.seoTitle.length} / 60 chars (optimal 30–60)
                    </span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={cmsForm.seoTitle}
                    onChange={(e) => onUpdateCmsForm({ ...cmsForm, seoTitle: e.target.value })}
                    placeholder="PostPulse — AI Content Research & Auto-Publishing"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-slate-700">
                      SEO Meta Description (description &amp; og:description)
                    </label>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        cmsForm.seoDescription.length >= 120 &&
                        cmsForm.seoDescription.length <= 160
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {cmsForm.seoDescription.length} / 160 chars (optimal 120–160)
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={320}
                    value={cmsForm.seoDescription}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, seoDescription: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Target SEO Keywords (comma-separated)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={cmsForm.seoKeywords}
                    onChange={(e) => onUpdateCmsForm({ ...cmsForm, seoKeywords: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Custom Canonical Domain URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={cmsForm.canonicalUrl}
                      onChange={(e) =>
                        onUpdateCmsForm({ ...cmsForm, canonicalUrl: e.target.value })
                      }
                      placeholder="https://yourdomain.com (auto-detect if blank)"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cmsForm.robotsIndex !== false}
                        onChange={(e) =>
                          onUpdateCmsForm({ ...cmsForm, robotsIndex: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      <span>Allow Search Engines to Index (index, follow)</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Google Search Console Verification Code
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={cmsForm.googleSiteVerification}
                      onChange={(e) =>
                        onUpdateCmsForm({
                          ...cmsForm,
                          googleSiteVerification: e.target.value,
                        })
                      }
                      placeholder="Paste google-site-verification token"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Bing Webmaster Verification Code
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={cmsForm.bingSiteVerification}
                      onChange={(e) =>
                        onUpdateCmsForm({
                          ...cmsForm,
                          bingSiteVerification: e.target.value,
                        })
                      }
                      placeholder="Paste msvalidate.01 token"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                {/* Technical SEO Endpoints */}
                <div className="p-3.5 border border-slate-200 rounded-xl bg-slate-50/70 space-y-2">
                  <div className="text-xs font-semibold text-slate-900">
                    Active Technical SEO Endpoints
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                    <a
                      href="/sitemap.xml"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>/sitemap.xml</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/robots.txt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>/robots.txt</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/site.webmanifest"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>/site.webmanifest</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/og-image.jpg"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>/og-image.jpg</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/favicon.ico"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>/favicon.ico</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="/llms.txt"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>/llms.txt</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Homepage & Schema.org FAQ Editor */}
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-semibold text-slate-900">
                        Structured FAQ Items (Homepage + Schema.org FAQPage)
                      </h5>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Displayed on the public page and emitted as Google Rich Snippet FAQPage JSON-LD.
                      </p>
                    </div>
                    {cmsForm.faqItems.length < 10 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCmsForm({
                            ...cmsForm,
                            faqItems: [
                              ...cmsForm.faqItems,
                              { question: '', answer: '' },
                            ],
                          })
                        }
                        className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add FAQ</span>
                      </button>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        FAQ Section Kicker
                      </label>
                      <input
                        type="text"
                        value={cmsForm.faqKicker}
                        onChange={(e) =>
                          onUpdateCmsForm({ ...cmsForm, faqKicker: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        FAQ Section Heading
                      </label>
                      <input
                        type="text"
                        value={cmsForm.faqHeading}
                        onChange={(e) =>
                          onUpdateCmsForm({ ...cmsForm, faqHeading: e.target.value })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    {cmsForm.faqItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/70 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            FAQ #{idx + 1}
                          </span>
                          {cmsForm.faqItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = cmsForm.faqItems.filter((_, i) => i !== idx);
                                onUpdateCmsForm({ ...cmsForm, faqItems: next });
                              }}
                              className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={item.question}
                          onChange={(e) => {
                            const next = [...cmsForm.faqItems];
                            next[idx] = { ...item, question: e.target.value };
                            onUpdateCmsForm({ ...cmsForm, faqItems: next });
                          }}
                          placeholder="Question (e.g. What is PostPulse?)"
                          className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
                        />
                        <textarea
                          rows={2}
                          value={item.answer}
                          onChange={(e) => {
                            const next = [...cmsForm.faqItems];
                            next[idx] = { ...item, answer: e.target.value };
                            onUpdateCmsForm({ ...cmsForm, faqItems: next });
                          }}
                          placeholder="Clear, informative answer..."
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {category === 'hero' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">Hero Banner Copy</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shown above the fold on the public homepage.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Hero Kicker
                  </label>
                  <input
                    type="text"
                    value={cmsForm.heroKicker}
                    onChange={(e) => onUpdateCmsForm({ ...cmsForm, heroKicker: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Primary CTA Label
                  </label>
                  <input
                    type="text"
                    value={cmsForm.heroPrimaryCta}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, heroPrimaryCta: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Hero Headline
                  </label>
                  <input
                    type="text"
                    value={cmsForm.heroHeadline}
                    onChange={(e) => onUpdateCmsForm({ ...cmsForm, heroHeadline: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Hero Subtitle
                  </label>
                  <textarea
                    rows={3}
                    value={cmsForm.heroSubtitle}
                    onChange={(e) => onUpdateCmsForm({ ...cmsForm, heroSubtitle: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Hero Highlights (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={highlightsText}
                    onChange={(e) => onUpdateHighlightsText(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </>
          )}

          {category === 'features' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">Capability Cards</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure the heading and four feature cards displayed below the hero.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Section Kicker
                  </label>
                  <input
                    type="text"
                    value={cmsForm.featuresKicker}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, featuresKicker: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Section Heading
                  </label>
                  <input
                    type="text"
                    value={cmsForm.featuresHeading}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, featuresHeading: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {cmsForm.featureCards.map((card, idx) => (
                  <div
                    key={idx}
                    className="p-4 border border-slate-200 rounded-lg space-y-2.5 bg-slate-50/70"
                  >
                    <div className="text-xs font-semibold text-slate-700">Card {idx + 1}</div>
                    <input
                      type="text"
                      value={card.kicker}
                      onChange={(e) => {
                        const next = [...cmsForm.featureCards];
                        next[idx] = { ...card, kicker: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, featureCards: next });
                      }}
                      placeholder="Kicker"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                    <input
                      type="text"
                      value={card.title}
                      onChange={(e) => {
                        const next = [...cmsForm.featureCards];
                        next[idx] = { ...card, title: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, featureCards: next });
                      }}
                      placeholder="Title"
                      className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
                    />
                    <textarea
                      rows={3}
                      value={card.description}
                      onChange={(e) => {
                        const next = [...cmsForm.featureCards];
                        next[idx] = { ...card, description: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, featureCards: next });
                      }}
                      placeholder="Description"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                    <input
                      type="text"
                      value={card.footer}
                      onChange={(e) => {
                        const next = [...cmsForm.featureCards];
                        next[idx] = { ...card, footer: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, featureCards: next });
                      }}
                      placeholder="Footer note"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          {category === 'workflow' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Workflow, Channels &amp; Footer
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize the 3-step pipeline headings, channel header, and footer tagline.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Workflow Kicker
                  </label>
                  <input
                    type="text"
                    value={cmsForm.workflowKicker}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, workflowKicker: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Workflow Heading
                  </label>
                  <input
                    type="text"
                    value={cmsForm.workflowHeading}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, workflowHeading: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-3">
                {cmsForm.workflowSteps.map((step, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 border border-slate-200 rounded-lg space-y-2 bg-slate-50/70"
                  >
                    <input
                      type="text"
                      value={step.stepLabel}
                      onChange={(e) => {
                        const next = [...cmsForm.workflowSteps];
                        next[idx] = { ...step, stepLabel: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, workflowSteps: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                    />
                    <input
                      type="text"
                      value={step.title}
                      onChange={(e) => {
                        const next = [...cmsForm.workflowSteps];
                        next[idx] = { ...step, title: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, workflowSteps: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
                    />
                    <textarea
                      rows={3}
                      value={step.description}
                      onChange={(e) => {
                        const next = [...cmsForm.workflowSteps];
                        next[idx] = { ...step, description: e.target.value };
                        onUpdateCmsForm({ ...cmsForm, workflowSteps: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Channels Kicker
                  </label>
                  <input
                    type="text"
                    value={cmsForm.channelsKicker}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, channelsKicker: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Channels Heading
                  </label>
                  <input
                    type="text"
                    value={cmsForm.channelsHeading}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, channelsHeading: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Architecture Kicker
                  </label>
                  <input
                    type="text"
                    value={cmsForm.architectureKicker}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, architectureKicker: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Architecture Heading
                  </label>
                  <input
                    type="text"
                    value={cmsForm.architectureHeading}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, architectureHeading: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Architecture Description
                  </label>
                  <textarea
                    rows={2}
                    value={cmsForm.architectureDescription}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, architectureDescription: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Footer Tagline
                  </label>
                  <input
                    type="text"
                    value={cmsForm.footerTagline}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, footerTagline: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </>
          )}

          {category === 'legal' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  Footer, Support &amp; Legal Pages
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Edit the footer tagline, copyright notice, Support details, Privacy Policy, and
                  Terms &amp; Conditions dynamically.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Footer Tagline
                  </label>
                  <input
                    type="text"
                    value={cmsForm.footerTagline}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, footerTagline: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Copyright Text
                  </label>
                  <input
                    type="text"
                    value={cmsForm.copyrightText}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, copyrightText: e.target.value })
                    }
                    placeholder="© 2026 PostPulse. All rights reserved."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div>
                  <h5 className="text-xs font-semibold text-slate-900">
                    Footer Support Option &amp; Contact Information
                  </h5>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Displayed when visitors click the Support link in the footer.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Support Link Label
                    </label>
                    <input
                      type="text"
                      value={cmsForm.supportLabel}
                      onChange={(e) =>
                        onUpdateCmsForm({ ...cmsForm, supportLabel: e.target.value })
                      }
                      placeholder="Support"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Support Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={cmsForm.supportEmail}
                      onChange={(e) =>
                        onUpdateCmsForm({ ...cmsForm, supportEmail: e.target.value })
                      }
                      placeholder="support@yourdomain.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Support Channel / Portal URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={cmsForm.supportUrl}
                      onChange={(e) =>
                        onUpdateCmsForm({ ...cmsForm, supportUrl: e.target.value })
                      }
                      placeholder="https://t.me/yourhandle or https://wa.me/..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Support Availability / Hours
                    </label>
                    <input
                      type="text"
                      value={cmsForm.supportHours}
                      onChange={(e) =>
                        onUpdateCmsForm({ ...cmsForm, supportHours: e.target.value })
                      }
                      placeholder="Mon–Sat, 9 AM – 8 PM"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Support Information &amp; Instructions
                  </label>
                  <textarea
                    rows={6}
                    value={cmsForm.supportContent}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, supportContent: e.target.value })
                    }
                    placeholder="Add phone numbers, Telegram/WhatsApp contact details, or help instructions..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Privacy Policy Link Label
                  </label>
                  <input
                    type="text"
                    value={cmsForm.privacyPolicyLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, privacyPolicyLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Privacy Policy Content
                  </label>
                  <textarea
                    rows={7}
                    value={cmsForm.privacyPolicyContent}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, privacyPolicyContent: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Terms &amp; Conditions Link Label
                  </label>
                  <input
                    type="text"
                    value={cmsForm.termsLabel}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, termsLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Terms &amp; Conditions Content
                  </label>
                  <textarea
                    rows={7}
                    value={cmsForm.termsContent}
                    onChange={(e) =>
                      onUpdateCmsForm({ ...cmsForm, termsContent: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </>
          )}

          {category === 'niches' && (
            <>
              <div className="border-b border-slate-200 pb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Active Topic Niches ({parsedNicheChips.length})
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add or remove niche presets shown inside Research Studio and Automation Rules.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkNicheMode((prev) => !prev)}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  {bulkNicheMode ? 'Switch to Interactive Tags' : 'Switch to Bulk Text'}
                </button>
              </div>

              {bulkNicheMode ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Topic Niches (one per line)
                  </label>
                  <textarea
                    rows={10}
                    value={nichesText}
                    onChange={(e) => onUpdateNichesText(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      type="text"
                      value={newNicheInput}
                      onChange={(e) => setNewNicheInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNicheChip();
                        }
                      }}
                      placeholder="Add a new niche (e.g. Robotics & Automation)"
                      className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={handleAddNicheChip}
                      className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Niche</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {parsedNicheChips.map((niche) => (
                      <div
                        key={niche}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 max-w-full"
                      >
                        <span className="break-words">{niche}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveNicheChip(niche)}
                          aria-label={`Remove ${niche}`}
                          className="text-slate-400 hover:text-red-600 transition-colors shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </form>
  );
}

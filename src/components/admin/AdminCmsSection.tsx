import React, { useState } from 'react';
import { Plus, RotateCcw, Save, X } from 'lucide-react';
import type { SiteConfig } from '../../types';

type CmsCategory = 'brand' | 'hero' | 'features' | 'workflow' | 'niches';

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

const CMS_CATEGORIES: { id: CmsCategory; label: string; description: string }[] = [
  { id: 'brand', label: 'Brand & Navigation', description: 'App title, button & header links' },
  { id: 'hero', label: 'Hero Banner', description: 'Main headline, subtitle & highlights' },
  { id: 'features', label: 'Capability Cards', description: '4 homepage capability blocks' },
  { id: 'workflow', label: 'Workflow & Footer', description: '3-step flow, channels & footer' },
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

  return (
    <form onSubmit={onSaveCms} className="space-y-5">
      {/* Top Save / Reset Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Site Copy &amp; Topic Niches Editor
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Select a section on the left to update live headlines, navigation links, cards, or
            studio niches without touching code.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
        <nav className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-2 space-y-1">
          {CMS_CATEGORIES.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-lg text-left transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-semibold">{item.label}</div>
                <div
                  className={`text-xs mt-0.5 ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.description}
                </div>
              </button>
            );
          })}
        </nav>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          {category === 'brand' && (
            <>
              <div className="border-b border-slate-200 pb-3">
                <h4 className="text-sm font-semibold text-slate-900">Brand &amp; Top Navigation</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Controls the page title, header links, and sign-in button label.
                </p>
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
                  <div className="flex items-center gap-2">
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
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={handleAddNicheChip}
                      className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Niche</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {parsedNicheChips.map((niche) => (
                      <div
                        key={niche}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800"
                      >
                        <span>{niche}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveNicheChip(niche)}
                          aria-label={`Remove ${niche}`}
                          className="text-slate-400 hover:text-red-600 transition-colors"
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

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  CloudUpload,
  ExternalLink,
  Globe,
  LifeBuoy,
  Lock,
  Mail,
} from 'lucide-react';
import { safeExternalHref } from '../lib/api';
import { ALL_PLATFORMS, PLATFORM_META, type SiteConfig } from '../types';
import type { AuthModalTab } from './AuthModal';
import { AutomationPipelineBox } from './AutomationPipelineBox';
import { BrandLogo } from './BrandLogo';
import { HeroAutomationVisual } from './HeroAutomationVisual';
import { HeroRoamingBot } from './HeroRoamingBot';
import { PlatformIcon } from './PlatformIcon';

interface LandingViewProps {
  siteConfig: SiteConfig;
  onOpenAuth: (tab: AuthModalTab) => void;
}

type LegalDocType = 'privacy' | 'terms' | 'support';

function readLegalPathFromWindow(): LegalDocType | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (path === '/privacy' || path === '/privacy-policy') return 'privacy';
  if (path === '/terms') return 'terms';
  if (path === '/support') return 'support';
  return null;
}

export function LandingView({ siteConfig, onOpenAuth }: LandingViewProps) {
  const [activeLegalPage, setActiveLegalPage] = useState<LegalDocType | null>(() =>
    readLegalPathFromWindow()
  );
  const safeSupportUrl = siteConfig.supportUrl ? safeExternalHref(siteConfig.supportUrl) : null;

  const openLegalPage = (doc: LegalDocType, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const targetPath = doc === 'privacy' ? '/privacy' : doc === 'terms' ? '/terms' : '/support';
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setActiveLegalPage(doc);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeLegalPage = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setActiveLegalPage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPopState = () => {
      setActiveLegalPage(readLegalPathFromWindow());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (activeLegalPage) {
    const pageTitle =
      activeLegalPage === 'privacy'
        ? siteConfig.privacyPolicyLabel || 'Privacy Policy'
        : activeLegalPage === 'terms'
          ? siteConfig.termsLabel || 'Terms & Conditions'
          : siteConfig.supportLabel || 'Support';
    const rawContent =
      activeLegalPage === 'privacy'
        ? siteConfig.privacyPolicyContent
        : activeLegalPage === 'terms'
          ? siteConfig.termsContent
          : siteConfig.supportContent;

    return (
      <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex flex-col overflow-x-hidden">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
          <div className="max-w-4xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
            <a href="/" onClick={closeLegalPage} className="flex items-center gap-2.5 min-w-0 shrink">
              <BrandLogo
                iconUrl={siteConfig.siteIconDataUrl}
                alt={`${siteConfig.appName} logo`}
                className="w-9 h-9"
              />
              <span className="text-xl leading-none font-bold tracking-tight text-slate-900 font-display truncate">
                {siteConfig.appName}
              </span>
            </a>
            <a
              href="/"
              onClick={closeLegalPage}
              className="text-xs sm:text-sm font-semibold text-blue-600 hover:underline whitespace-nowrap shrink-0"
            >
              &larr; Back to Home
            </a>
          </div>
        </header>

        <main className="flex-1 py-10 sm:py-14">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <article className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
              <div className="border-b border-slate-200 pb-4">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 break-words">
                  {pageTitle}
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  {siteConfig.appName} · Public Policy &amp; Transparency Notice
                </p>
              </div>

              {(activeLegalPage === 'support' || activeLegalPage === 'privacy') &&
                (siteConfig.supportEmail || safeSupportUrl || siteConfig.supportHours) && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    {siteConfig.supportEmail && (
                      <a
                        href={`mailto:${siteConfig.supportEmail}`}
                        className="p-3.5 rounded-xl border border-slate-200 bg-[#F6F8FB] hover:bg-slate-100/80 transition-colors flex items-start gap-2.5 min-w-0"
                      >
                        <Mail className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500">Contact Email</div>
                          <div className="text-xs font-semibold text-slate-900 break-all mt-0.5">
                            {siteConfig.supportEmail}
                          </div>
                        </div>
                      </a>
                    )}
                    {safeSupportUrl && (
                      <a
                        href={safeSupportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3.5 rounded-xl border border-slate-200 bg-[#F6F8FB] hover:bg-slate-100/80 transition-colors flex items-start gap-2.5 min-w-0"
                      >
                        <ExternalLink className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500">Support Channel</div>
                          <div className="text-xs font-semibold text-blue-700 break-all mt-0.5">
                            {safeSupportUrl}
                          </div>
                        </div>
                      </a>
                    )}
                    {siteConfig.supportHours && (
                      <div className="sm:col-span-2 p-3.5 rounded-xl border border-slate-200 bg-[#F6F8FB] flex items-start gap-2.5 min-w-0">
                        <Clock className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500">Availability</div>
                          <div className="text-xs font-medium text-slate-900 break-words mt-0.5">
                            {siteConfig.supportHours}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                {rawContent}
              </div>
            </article>
          </div>
        </main>

        <footer className="bg-white border-t border-slate-200 py-6">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p>{siteConfig.copyrightText}</p>
            <div className="flex flex-wrap items-center gap-5">
              <a href="/" onClick={closeLegalPage} className="hover:text-slate-900 hover:underline">
                Home
              </a>
              <a
                href="/privacy"
                onClick={(e) => openLegalPage('privacy', e)}
                className="hover:text-slate-900 hover:underline"
              >
                {siteConfig.privacyPolicyLabel}
              </a>
              <a
                href="/terms"
                onClick={(e) => openLegalPage('terms', e)}
                className="hover:text-slate-900 hover:underline"
              >
                {siteConfig.termsLabel}
              </a>
              <a
                href="/support"
                onClick={(e) => openLegalPage('support', e)}
                className="hover:text-slate-900 hover:underline"
              >
                {siteConfig.supportLabel || 'Support'}
              </a>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex flex-col overflow-x-hidden">
      {/* Top 3-Zone Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-16 px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Logo Icon on Left + Dynamic App Name Right Beside It */}
          <a href="#top" className="flex items-center gap-2.5 min-w-0 shrink">
            <BrandLogo
              iconUrl={siteConfig.siteIconDataUrl}
              alt={`${siteConfig.appName} logo`}
              className="w-9 h-9"
            />
            <span className="text-xl leading-none font-bold tracking-tight text-slate-900 font-display truncate">
              {siteConfig.appName}
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#features"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {siteConfig.navFeaturesLabel}
            </a>
            <a
              href="#workflow"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {siteConfig.navWorkflowLabel}
            </a>
            <a
              href="#channels"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {siteConfig.navChannelsLabel}
            </a>
            <a
              href="#architecture"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {siteConfig.navArchitectureLabel}
            </a>
          </nav>

          {/* Zone 3: Single Login / Register Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3.5 sm:px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {siteConfig.loginButtonLabel}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 min-w-0">
        {/* Bold Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 sm:pt-12 sm:pb-16 lg:pt-20 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 relative overflow-hidden rounded-2xl flex flex-col justify-center min-w-0 py-2 sm:py-4">
              <HeroRoamingBot />

              <div className="relative z-10">
                <p className="text-xs sm:text-sm font-semibold bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-600 bg-clip-text text-transparent break-words">
                  {siteConfig.heroKicker}
                </p>

                <h1 className="mt-3 pb-1 text-3xl sm:text-4xl lg:text-[3.25rem] font-black tracking-tight leading-[1.12] text-balance break-words hero-headline-gradient">
                  {siteConfig.heroHeadline}
                </h1>

                <p className="mt-4 sm:mt-5 text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl break-words">
                  {siteConfig.heroSubtitle}
                </p>

                <div className="mt-7 sm:mt-8 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-5 sm:px-6 py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:via-indigo-700 hover:to-violet-700 text-white text-sm font-medium rounded-lg transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <span>{siteConfig.heroPrimaryCta}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-8 sm:mt-9 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                  {siteConfig.heroHighlights.map((item, idx) => (
                    <React.Fragment key={idx}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span className="break-words">{item}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex min-w-0">
              <div className="w-full min-w-0">
                <HeroAutomationVisual />
              </div>
            </div>
          </div>
        </section>

        {/* Features Bento Grid */}
        <section
          id="features"
          aria-labelledby="features-section-heading"
          className="bg-white border-y border-slate-200 py-14 sm:py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-blue-600">{siteConfig.featuresKicker}</p>
              <h2
                id="features-section-heading"
                className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance break-words"
              >
                {siteConfig.featuresHeading}
              </h2>
            </div>

            <div className="mt-8 sm:mt-10 grid lg:grid-cols-3 gap-5 sm:gap-6">
              {siteConfig.featureCards.map((card, index) => {
                const isWide = index === 0 || index === 3;
                const Icon =
                  index === 0
                    ? Globe
                    : index === 1
                      ? CalendarClock
                      : index === 2
                        ? Lock
                        : CheckCircle2;

                return (
                  <article
                    key={index}
                    className={`${
                      isWide ? 'lg:col-span-2' : ''
                    } min-w-0 bg-[#F6F8FB] border border-slate-200 rounded-xl p-5 sm:p-7 flex flex-col justify-between gap-4`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
                        <span className="break-words">{card.kicker}</span>
                        <Icon className="w-4 h-4 text-blue-600 shrink-0" />
                      </div>
                      <h3 className="mt-3 text-base sm:text-lg font-semibold text-slate-900 break-words">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl break-words">
                        {card.description}
                      </p>
                    </div>
                    <div className="text-xs text-slate-500 pt-2 border-t border-slate-200 break-words">
                      {card.footer}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Workflow Mechanism Section */}
        <section
          id="workflow"
          aria-labelledby="workflow-section-heading"
          className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16 lg:py-20"
        >
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-blue-600">{siteConfig.workflowKicker}</p>
            <h2
              id="workflow-section-heading"
              className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 break-words"
            >
              {siteConfig.workflowHeading}
            </h2>
          </div>

          <div className="mt-8 sm:mt-10 grid md:grid-cols-3 gap-5 sm:gap-6">
            {siteConfig.workflowSteps.map((step, idx) => (
              <article
                key={idx}
                className="min-w-0 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-2.5"
              >
                <div className="text-xs font-mono text-blue-600 font-semibold">
                  {step.stepLabel}
                </div>
                <h3 className="text-base font-semibold text-slate-900 break-words">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed break-words">
                  {step.description}
                </p>
              </article>
            ))}
          </div>

          <div className="mt-8">
            <AutomationPipelineBox />
          </div>
        </section>

        {/* Supported Channels (All 10 Platforms) */}
        <section
          id="channels"
          aria-labelledby="channels-section-heading"
          className="bg-white border-y border-slate-200 py-14 sm:py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-blue-600">{siteConfig.channelsKicker}</p>
              <h2
                id="channels-section-heading"
                className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 break-words"
              >
                {siteConfig.channelsHeading}
              </h2>
            </div>

            <div className="mt-8 sm:mt-10 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-5">
              {ALL_PLATFORMS.map((pid) => {
                const meta = PLATFORM_META[pid];
                return (
                  <div
                    key={pid}
                    className="min-w-0 bg-[#F6F8FB] border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-900">
                        <PlatformIcon platform={pid} className="w-5 h-5" colored />
                      </div>
                      <h3 className="mt-3.5 text-sm font-semibold text-slate-900 break-words">
                        {meta.name}
                      </h3>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed break-words">
                        {meta.description}
                      </p>
                    </div>
                    <div className="pt-2.5 border-t border-slate-200 text-[11px] font-mono text-slate-500 break-words">
                      {meta.specLabel}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-8 p-4 sm:p-5 rounded-xl bg-[#F6F8FB] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-semibold text-slate-900">
                  Official Google Blogger OAuth 2.0 Integration &amp; Data Transparency
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed break-words">
                  When connecting Google Blogger, {siteConfig.appName} uses official Google OAuth 2.0 (
                  <span className="font-mono text-slate-700">userinfo.email</span> and{' '}
                  <span className="font-mono text-slate-700">blogger</span> scopes) solely to list your
                  authorized blogs and publish articles you explicitly create or schedule. All tokens are
                  encrypted at rest and never shared for advertising or third-party data brokering.
                </p>
              </div>
              <a
                href="/privacy"
                onClick={(e) => openLegalPage('privacy', e)}
                className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap shrink-0"
              >
                Read {siteConfig.privacyPolicyLabel} &rarr;
              </a>
            </div>
          </div>
        </section>

        {/* Architecture & Dynamic CMS Callout */}
        <section id="architecture" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-16 lg:py-20">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 lg:p-10 grid lg:grid-cols-12 gap-6 sm:gap-8 items-center">
            <div className="lg:col-span-8 space-y-3 min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
                <CloudUpload className="w-4 h-4 shrink-0" />
                <span className="break-words">{siteConfig.architectureKicker}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 break-words">
                {siteConfig.architectureHeading}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-2xl break-words">
                {siteConfig.architectureDescription}
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>{siteConfig.loginButtonLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions (Synced with Schema.org FAQPage) */}
        {(siteConfig.faqItems?.length ?? 0) > 0 && (
          <section
            id="faq"
            aria-labelledby="faq-section-heading"
            className="bg-white border-t border-slate-200 py-14 sm:py-16 lg:py-20"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <div className="max-w-2xl">
                <p className="text-sm font-semibold text-blue-600 break-words">
                  {siteConfig.faqKicker}
                </p>
                <h2
                  id="faq-section-heading"
                  className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 break-words"
                >
                  {siteConfig.faqHeading}
                </h2>
              </div>

              <div className="mt-8 sm:mt-10 grid md:grid-cols-2 gap-5 sm:gap-6">
                {siteConfig.faqItems.map((item, idx) => (
                  <article
                    key={idx}
                    className="min-w-0 bg-[#F6F8FB] border border-slate-200 rounded-xl p-5 sm:p-6 space-y-2"
                  >
                    <h3 className="text-base font-semibold text-slate-900 break-words">
                      {item.question}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed break-words">
                      {item.answer}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2.5">
                <BrandLogo
                  iconUrl={siteConfig.siteIconDataUrl}
                  alt={`${siteConfig.appName} logo`}
                  className="w-9 h-9"
                />
                <span className="text-xl leading-none font-bold tracking-tight text-slate-900 font-display break-words">
                  {siteConfig.appName}
                </span>
              </div>
              <p className="text-xs text-slate-500 break-words">{siteConfig.footerTagline}</p>
              {siteConfig.supportEmail && (
                <p className="text-xs text-slate-500 break-all">
                  Contact:{' '}
                  <a
                    href={`mailto:${siteConfig.supportEmail}`}
                    className="font-medium text-slate-700 hover:text-blue-600 hover:underline transition-colors"
                  >
                    {siteConfig.supportEmail}
                  </a>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs font-medium text-slate-600">
              <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap">
                {siteConfig.navFeaturesLabel}
              </a>
              <a href="#workflow" className="hover:text-slate-900 transition-colors whitespace-nowrap">
                {siteConfig.navWorkflowLabel}
              </a>
              <a href="#channels" className="hover:text-slate-900 transition-colors whitespace-nowrap">
                {siteConfig.navChannelsLabel}
              </a>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                {siteConfig.loginButtonLabel}
              </button>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p className="break-words">{siteConfig.copyrightText}</p>
            <div className="flex flex-wrap items-center gap-4 sm:gap-5">
              <a
                href="/support"
                onClick={(e) => openLegalPage('support', e)}
                className="hover:text-slate-900 hover:underline transition-colors whitespace-nowrap inline-flex items-center gap-1.5 font-medium text-slate-700"
              >
                <LifeBuoy className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>{siteConfig.supportLabel || 'Support'}</span>
              </a>
              <a
                href="/privacy"
                onClick={(e) => openLegalPage('privacy', e)}
                className="hover:text-slate-900 hover:underline transition-colors whitespace-nowrap"
              >
                {siteConfig.privacyPolicyLabel}
              </a>
              <a
                href="/terms"
                onClick={(e) => openLegalPage('terms', e)}
                className="hover:text-slate-900 hover:underline transition-colors whitespace-nowrap"
              >
                {siteConfig.termsLabel}
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

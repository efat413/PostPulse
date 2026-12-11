import React from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CloudUpload,
  Globe,
  Lock,
} from 'lucide-react';
import { ALL_PLATFORMS, PLATFORM_META, type SiteConfig } from '../types';
import type { AuthModalTab } from './AuthModal';
import { AutomationPipelineBox } from './AutomationPipelineBox';
import { BrandLogo } from './BrandLogo';
import { HeroAutomationVisual } from './HeroAutomationVisual';
import { PlatformIcon } from './PlatformIcon';

interface LandingViewProps {
  siteConfig: SiteConfig;
  onOpenAuth: (tab: AuthModalTab) => void;
}

export function LandingView({ siteConfig, onOpenAuth }: LandingViewProps) {
  return (
    <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex flex-col">
      {/* Top 3-Zone Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-16 px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Logo Icon on Left + Dynamic App Name Right Beside It */}
          <a href="#top" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BrandLogo className="w-7 h-7 shrink-0" />
            <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              {siteConfig.appName}
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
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
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {siteConfig.loginButtonLabel}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Bold Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-semibold bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-600 bg-clip-text text-transparent">
                {siteConfig.heroKicker}
              </p>

              <h1 className="mt-3 text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-balance bg-gradient-to-r from-blue-700 via-violet-600 to-teal-600 bg-clip-text text-transparent">
                {siteConfig.heroHeadline}
              </h1>

              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {siteConfig.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-6 py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:via-indigo-700 hover:to-violet-700 text-white text-sm font-medium rounded-lg transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>{siteConfig.heroPrimaryCta}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-9 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                {siteConfig.heroHighlights.map((item, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{item}</span>
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full">
                <HeroAutomationVisual />
              </div>
            </div>
          </div>
        </section>

        {/* Features Bento Grid */}
        <section id="features" className="bg-white border-y border-slate-200 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-blue-600">{siteConfig.featuresKicker}</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                {siteConfig.featuresHeading}
              </h2>
            </div>

            <div className="mt-10 grid lg:grid-cols-3 gap-6">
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
                  <div
                    key={index}
                    className={`${
                      isWide ? 'lg:col-span-2' : ''
                    } bg-[#F6F8FB] border border-slate-200 rounded-xl p-7 flex flex-col justify-between gap-4`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                        <span>{card.kicker}</span>
                        <Icon className="w-4 h-4 text-blue-600" />
                      </div>
                      <h3 className="mt-3 text-lg font-semibold text-slate-900">{card.title}</h3>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                        {card.description}
                      </p>
                    </div>
                    <div className="text-xs text-slate-500 pt-2 border-t border-slate-200">
                      {card.footer}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Workflow Mechanism Section */}
        <section id="workflow" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-blue-600">{siteConfig.workflowKicker}</p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {siteConfig.workflowHeading}
            </h2>
          </div>

          <div className="mt-10 grid md:grid-cols-3 gap-6">
            {siteConfig.workflowSteps.map((step, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5"
              >
                <div className="text-xs font-mono text-blue-600 font-semibold">
                  {step.stepLabel}
                </div>
                <h3 className="text-base font-semibold text-slate-900">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.description}</p>
              </div>
            ))}
          </div>

          <div className="mt-8">
            <AutomationPipelineBox />
          </div>
        </section>

        {/* Supported Channels (All 10 Platforms) */}
        <section id="channels" className="bg-white border-y border-slate-200 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-blue-600">{siteConfig.channelsKicker}</p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {siteConfig.channelsHeading}
              </h2>
            </div>

            <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-5 gap-5">
              {ALL_PLATFORMS.map((pid) => {
                const meta = PLATFORM_META[pid];
                return (
                  <div
                    key={pid}
                    className="bg-[#F6F8FB] border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-900">
                        <PlatformIcon platform={pid} className="w-4 h-4" />
                      </div>
                      <h3 className="mt-3.5 text-sm font-semibold text-slate-900">{meta.name}</h3>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        {meta.description}
                      </p>
                    </div>
                    <div className="pt-2.5 border-t border-slate-200 text-[11px] font-mono text-slate-500">
                      {meta.specLabel}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Architecture & Dynamic CMS Callout */}
        <section id="architecture" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 lg:p-10 grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
                <CloudUpload className="w-4 h-4" />
                <span>{siteConfig.architectureKicker}</span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {siteConfig.architectureHeading}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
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
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <BrandLogo className="w-6 h-6" />
              <span className="text-base font-bold tracking-tight text-slate-900 font-display">
                {siteConfig.appName}
              </span>
            </div>
            <p className="text-xs text-slate-500">{siteConfig.footerTagline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600">
            <a href="#features" className="hover:text-slate-900 transition-colors">
              {siteConfig.navFeaturesLabel}
            </a>
            <a href="#workflow" className="hover:text-slate-900 transition-colors">
              {siteConfig.navWorkflowLabel}
            </a>
            <a href="#channels" className="hover:text-slate-900 transition-colors">
              {siteConfig.navChannelsLabel}
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-slate-900 transition-colors"
            >
              {siteConfig.loginButtonLabel}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

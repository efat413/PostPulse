import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  CalendarClock,
  History,
  Link2,
  LogOut,
  Menu,
  Play,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { ArchitectureView } from './components/ArchitectureView';
import { AuthModal, type AuthModalTab } from './components/AuthModal';
import { BackendAdminView } from './components/BackendAdminView';
import { BrandLogo } from './components/BrandLogo';
import { ConnectionsView } from './components/ConnectionsView';
import { ActivityLogsView, PostHistoryView } from './components/HistoryAndLogsView';
import { LandingView } from './components/LandingView';
import { ResearchStudio } from './components/ResearchStudio';
import { SchedulesView } from './components/SchedulesView';
import { api } from './lib/api';
import {
  ALL_PLATFORMS,
  PREDEFINED_NICHES,
  type ActivityLog,
  type AutomationSchedule,
  type ConnectionSummary,
  type PostRecord,
  type SiteConfig,
  type UserProfile,
} from './types';

type SectionId =
  | 'studio'
  | 'schedules'
  | 'history'
  | 'connections'
  | 'logs'
  | 'architecture'
  | 'admin';

const NAV_ITEMS: { id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'studio', label: 'Research & Studio', icon: Sparkles },
  { id: 'schedules', label: 'Automation Rules', icon: CalendarClock },
  { id: 'history', label: 'Post History', icon: History },
  { id: 'connections', label: 'Connections', icon: Link2 },
  { id: 'logs', label: 'Activity Logs', icon: Activity },
  { id: 'architecture', label: 'Architecture', icon: BookOpen },
  { id: 'admin', label: 'Admin Console', icon: Shield },
];

const INITIAL_SITE_CONFIG: SiteConfig = {
  appName: 'DispatchPulse',
  navFeaturesLabel: 'Features',
  navWorkflowLabel: 'Workflow',
  navChannelsLabel: 'Channels',
  navArchitectureLabel: 'Architecture',
  loginButtonLabel: 'Login / Register',
  heroKicker: 'AI Content Research & Auto-Publishing Platform',
  heroHeadline: 'Research live news and publish everywhere on autopilot.',
  heroSubtitle:
    'DispatchPulse pairs Google Search Grounding with structured Gemini synthesis to turn breaking stories into verified SEO articles and social updates across Blogger, Instagram, Bluesky, Facebook, X, LinkedIn, Threads, Mastodon, Telegram, and WordPress.',
  heroPrimaryCta: 'Login / Register',
  heroHighlights: [
    'Live Google Search Grounding',
    'Multi-Account Automatic Failover',
    '24-Hour Daily Cron Scheduler',
  ],
  featuresKicker: 'Platform Capabilities',
  featuresHeading: 'Built for automated editorial accuracy and multi-account resilience.',
  featureCards: [
    {
      kicker: '01. Real-Time Grounding',
      title: 'Verified facts before a single sentence is drafted',
      description:
        'Select Breaking News, Tech, Sports, Politics, Health, or any custom keyword. Stage 1 runs live Google Search Grounding with automatic Gemini key failover, and Stage 2 formats platform-ready drafts.',
      footer: 'Includes Preview & Edit mode · Clickable source citations',
    },
    {
      kicker: '02. 24-Hour Cadence',
      title: 'Evenly spaced automated daily publishing',
      description:
        'Set 1 to 12 daily runs per niche. The background scheduler tracks past topics so automated posts never repeat yesterday’s headline.',
      footer: '60s background evaluation loop',
    },
    {
      kicker: '03. Sequential Failover Pool',
      title: 'Automatic backup account & token failover',
      description:
        'Connect multiple accounts per social network and multiple Gemini API keys in server secrets. When one quota expires or rate-limits, dispatch automatically continues on account #2.',
      footer: 'Priority-ordered backup failover',
    },
    {
      kicker: '04. Dynamic CMS & Telemetry',
      title: 'Editable site copy, dispatch history, and HTTP 429 telemetry',
      description:
        'Admins can customize frontend headlines, niches, and navigation directly from the backend console while monitoring every API dispatch and rate-limit header.',
      footer: 'Per-user isolation · Cloudflare & GitHub ready',
    },
  ],
  workflowKicker: 'How It Works',
  workflowHeading: 'Three steps from breaking topic to published feed.',
  workflowSteps: [
    {
      stepLabel: 'STEP 01',
      title: 'Connect Primary & Backup Accounts',
      description:
        'Add one or multiple accounts for Instagram, Blogger, Bluesky, Facebook, X, LinkedIn, Threads, Mastodon, Telegram, or WordPress with priority ordering.',
    },
    {
      stepLabel: 'STEP 02',
      title: 'Preview & Edit Grounded Drafts',
      description:
        'Review cited web sources alongside formatted long-form articles and tailored social captions before publishing.',
    },
    {
      stepLabel: 'STEP 03',
      title: 'Publish Now or Schedule 24/7',
      description:
        'Dispatch immediately across selected platforms with automatic failover or activate 24-hour daily automation rules.',
    },
  ],
  channelsKicker: 'Publishing Integrations',
  channelsHeading: 'Direct API dispatch across ten social and blogging surfaces.',
  architectureKicker: 'Backend Console & Cloudflare Secrets',
  architectureHeading: 'Manage dynamic text, multi-key failover, and database telemetry.',
  architectureDescription:
    'Administrators sign in with their Cloudflare secret email and password to unlock both the Admin Console and full publishing workspace in a single unified dashboard.',
  footerTagline: 'AI Content Research & Multi-Platform Auto-Publishing',
  niches: [...PREDEFINED_NICHES],
  updatedAt: '',
};

export default function App() {
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(INITIAL_SITE_CONFIG);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');

  const [section, setSection] = useState<SectionId>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [connections, setConnections] = useState<ConnectionSummary[]>([]);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [schedules, setSchedules] = useState<AutomationSchedule[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [activePost, setActivePost] = useState<PostRecord | null>(null);
  const [cronBusy, setCronBusy] = useState(false);
  const [cronNotice, setCronNotice] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getSiteConfig()
      .then((res) => {
        if (res.siteConfig) {
          setSiteConfig(res.siteConfig);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (siteConfig.appName) {
      document.title = siteConfig.appName;
    }
  }, [siteConfig.appName]);

  const refreshAll = useCallback(async (activeToken: string) => {
    const [connRes, postRes, schedRes, logRes] = await Promise.all([
      api.getConnections(activeToken),
      api.getPosts(activeToken),
      api.getSchedules(activeToken),
      api.getLogs(activeToken),
    ]);
    setConnections(connRes.connections);
    setPosts(postRes.posts);
    setSchedules(schedRes.schedules);
    setLogs(logRes.logs);
    setActivePost((prev) => {
      if (!prev) return postRes.posts[0] ?? null;
      return postRes.posts.find((p) => p.id === prev.id) ?? postRes.posts[0] ?? null;
    });
  }, []);

  useEffect(() => {
    if (!token) return;
    void refreshAll(token);
  }, [token, refreshAll]);

  function handleAuthenticated(newToken: string, newUser: UserProfile, newAdminToken?: string) {
    setAuthModalOpen(false);
    setToken(newToken);
    setUser(newUser);
    setAdminToken(newAdminToken ?? null);
    setSection(newAdminToken && newUser.role === 'admin' ? 'admin' : 'studio');
  }

  function handleOpenAdminWorkspace(
    userToken: string,
    adminUser: UserProfile,
    activeAdminToken: string
  ) {
    setAdminToken(activeAdminToken);
    setToken(userToken);
    setUser(adminUser);
    setSection('studio');
  }

  function handleSignOut() {
    setToken(null);
    setUser(null);
    setAdminToken(null);
    setConnections([]);
    setPosts([]);
    setSchedules([]);
    setLogs([]);
    setActivePost(null);
    setSection('studio');
  }

  async function handleRunDueCron() {
    if (!token) return;
    setCronBusy(true);
    setCronNotice(null);
    try {
      const res = await api.runDueCron(token);
      await refreshAll(token);
      setCronNotice(
        res.processed === 0
          ? 'No automation rules are due yet.'
          : `Processed ${res.processed} due rules (${res.succeeded} succeeded, ${res.failed} failed).`
      );
    } catch (err) {
      setCronNotice(err instanceof Error ? err.message : 'Unable to check due cron rules.');
    } finally {
      setCronBusy(false);
    }
  }

  if (!token || !user) {
    return (
      <>
        <LandingView
          siteConfig={siteConfig}
          onOpenAuth={(tab) => {
            setAuthModalTab(tab);
            setAuthModalOpen(true);
          }}
        />
        <AuthModal
          open={authModalOpen}
          appName={siteConfig.appName}
          initialTab={authModalTab}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={handleAuthenticated}
        />
      </>
    );
  }

  const isAdminSession = user.role === 'admin' && Boolean(adminToken);
  const visibleNavItems = isAdminSession
    ? [
        NAV_ITEMS.find((i) => i.id === 'admin')!,
        ...NAV_ITEMS.filter((i) => i.id !== 'admin'),
      ]
    : NAV_ITEMS.filter((i) => i.id !== 'admin');

  const currentNav = visibleNavItems.find((n) => n.id === section) ?? visibleNavItems[0];
  const readyPlatformsCount = ALL_PLATFORMS.filter((p) =>
    connections.some((c) => c.platform === p && c.hasCredentials && c.enabled)
  ).length;
  const activeSchedulesCount = schedules.filter((s) => s.active).length;
  const publishedCount = posts.filter((p) => p.status === 'published' || p.status === 'partial').length;
  const totalSourcesCount = posts.reduce((acc, p) => acc + p.sources.length, 0);
  const initials = (user.displayName || user.email).slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Workspace Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-6 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5 whitespace-nowrap">
              <BrandLogo className="w-7 h-7 shrink-0" />
              <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
                {siteConfig.appName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-4 space-y-5">
            {isAdminSession ? (
              <>
                <div className="space-y-1">
                  <div className="px-3.5 pb-1 text-xs font-medium text-slate-400">
                    Administration
                  </div>
                  {visibleNavItems
                    .filter((item) => item.id === 'admin')
                    .map((item) => {
                      const Icon = item.icon;
                      const isActive = section === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSection(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors flex items-center gap-3 whitespace-nowrap ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                </div>

                <div className="space-y-1">
                  <div className="px-3.5 pb-1 text-xs font-medium text-slate-400">
                    Publishing Studio
                  </div>
                  {visibleNavItems
                    .filter((item) => item.id !== 'admin')
                    .map((item) => {
                      const Icon = item.icon;
                      const isActive = section === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSection(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors flex items-center gap-3 whitespace-nowrap ${
                            isActive
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                </div>
              </>
            ) : (
              <div className="space-y-1">
                {visibleNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors flex items-center gap-3 whitespace-nowrap ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </nav>

          {/* Compact Workspace Summary */}
          <div className="mx-4 mt-4 p-4 border border-slate-200 rounded-xl space-y-2.5 text-xs bg-slate-50/70">
            <div className="font-semibold text-slate-900">Workspace Summary</div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Ready Platforms</span>
              <span className="font-mono tabular-nums text-slate-900">
                {readyPlatformsCount} / {ALL_PLATFORMS.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Active Daily Rules</span>
              <span className="font-mono tabular-nums text-slate-900">{activeSchedulesCount}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Saved Drafts &amp; Posts</span>
              <span className="font-mono tabular-nums text-slate-900">{posts.length}</span>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0 font-mono">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">
                {isAdminSession ? `${user.displayName} (Admin)` : user.displayName}
              </div>
              <div className="text-xs text-slate-500 truncate">{user.email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>{isAdminSession ? 'Admin & Workspace' : 'Workspace'}</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {cronNotice && (
              <span className="hidden md:inline text-xs text-slate-600">{cronNotice}</span>
            )}
            <button
              type="button"
              disabled={cronBusy}
              onClick={handleRunDueCron}
              className="px-4 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{cronBusy ? 'Checking...' : 'Check Due Cron'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {section === 'studio' && (
            <>
              {/* 4-Column Workspace KPI Strip */}
              <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-500">Published Dispatches</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {publishedCount}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-500">Active 24h Rules</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {activeSchedulesCount}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-500">Ready Platforms</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {readyPlatformsCount} / {ALL_PLATFORMS.length}
                  </div>
                </div>
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-500">Grounded Web Citations</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {totalSourcesCount}
                  </div>
                </div>
              </div>

              <ResearchStudio
                token={token}
                niches={siteConfig.niches}
                connections={connections}
                activePost={activePost}
                onPostCreatedOrUpdated={(post) => setActivePost(post)}
                onRefreshData={() => refreshAll(token)}
              />
            </>
          )}

          {section === 'schedules' && (
            <SchedulesView
              token={token}
              niches={siteConfig.niches}
              schedules={schedules}
              onRefresh={() => refreshAll(token)}
            />
          )}

          {section === 'history' && (
            <PostHistoryView
              token={token}
              posts={posts}
              onSelectPost={(post) => {
                setActivePost(post);
                setSection('studio');
              }}
              onRefresh={() => refreshAll(token)}
            />
          )}

          {section === 'connections' && (
            <ConnectionsView
              token={token}
              connections={connections}
              onRefresh={() => refreshAll(token)}
            />
          )}

          {section === 'logs' && <ActivityLogsView logs={logs} />}

          {section === 'architecture' && <ArchitectureView />}

          {section === 'admin' && isAdminSession && (
            <BackendAdminView
              initialAdminToken={adminToken}
              onSiteConfigUpdated={setSiteConfig}
              onOpenWorkspace={handleOpenAdminWorkspace}
            />
          )}
        </main>
      </div>
    </div>
  );
}

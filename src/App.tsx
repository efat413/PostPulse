import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  CalendarClock,
  Globe,
  History,
  Keyboard,
  Layers,
  Link2,
  LogOut,
  Menu,
  Moon,
  Newspaper,
  Play,
  Search,
  Shield,
  Sparkles,
  Sun,
  UserCog,
  X,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { ArchitectureView } from './components/ArchitectureView';
import { AuthModal, type AuthModalTab } from './components/AuthModal';
import { BackendAdminView } from './components/BackendAdminView';
import { BrandLogo } from './components/BrandLogo';
import { ConnectionsView } from './components/ConnectionsView';
import { ActivityLogsView, PostHistoryView } from './components/HistoryAndLogsView';
import { LandingView } from './components/LandingView';
import { ResearchStudio } from './components/ResearchStudio';
import { SchedulesView } from './components/SchedulesView';
import { SMM_TABS, SmmPlatformView, type SmmTabId } from './components/SmmPlatformView';
import {
  CommandPaletteModal,
  KeyboardShortcutsModal,
  ToastProvider,
  type CommandPaletteItem,
} from './components/UiFeedback';
import { api, ApiError } from './lib/api';
import {
  ALL_PLATFORMS,
  PREDEFINED_NICHES,
  type ActivityLog,
  type AutomationSchedule,
  type ConnectionSummary,
  type PostRecord,
  type SiteConfig,
  type UserGeminiKeyStatus,
  type UserProfile,
} from './types';

type WorkspacePlatform = 'blog' | 'smm';

type SectionId =
  | 'studio'
  | 'smm'
  | 'schedules'
  | 'history'
  | 'connections'
  | 'logs'
  | 'architecture'
  | 'admin';

const BLOG_NAV_ITEMS: {
  id: Exclude<SectionId, 'smm' | 'admin' | 'architecture'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'studio', label: 'Research & Studio', icon: Sparkles },
  { id: 'schedules', label: 'Automation Rules', icon: CalendarClock },
  { id: 'history', label: 'Post History', icon: History },
  { id: 'connections', label: 'Connections', icon: Link2 },
  { id: 'logs', label: 'Activity Logs', icon: Activity },
];

const ADMIN_NAV_ITEMS: {
  id: 'admin' | 'architecture';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'admin', label: 'Admin Console', icon: Shield },
  { id: 'architecture', label: 'Architecture', icon: BookOpen },
];

const NAV_ITEMS: { id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  ...BLOG_NAV_ITEMS,
  { id: 'smm', label: 'SMM Platform', icon: Layers },
  ...ADMIN_NAV_ITEMS,
];

const INITIAL_SITE_CONFIG: SiteConfig = {
  appName: 'PostPulse',
  navFeaturesLabel: 'Features',
  navWorkflowLabel: 'Workflow',
  navChannelsLabel: 'Channels',
  navArchitectureLabel: 'Architecture',
  loginButtonLabel: 'Login / Register',
  heroKicker: 'PostPulse Online · AI Content Research & Auto-Publishing Platform',
  heroHeadline: 'Research live news and publish everywhere with PostPulse.',
  heroSubtitle:
    'PostPulse (PostPulse Online) pairs Google Search Grounding with structured Gemini synthesis to turn breaking stories into verified SEO articles and social updates across Blogger, Instagram, Bluesky, Facebook, X, LinkedIn, Threads, Mastodon, Telegram, and WordPress.',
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
        'Admins can customize frontend headlines, SEO tags, niches, and navigation directly from the backend console while monitoring every API dispatch and rate-limit header.',
      footer: 'Per-user isolation · Cloudflare D1 backed',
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
  architectureKicker: 'Backend Console & Cloudflare D1',
  architectureHeading: 'Manage dynamic text, multi-key failover, and Cloudflare D1 data.',
  architectureDescription:
    'Administrators sign in with their Cloudflare secret email and password to unlock both the Admin Console and full publishing workspace backed by Cloudflare D1.',
  faqKicker: 'PostPulse FAQ',
  faqHeading: 'Frequently asked questions about PostPulse.',
  faqItems: [
    {
      question: 'What is PostPulse (PostPulse Online) and how does AI content research work?',
      answer:
        'PostPulse (also searched as PostPulse Online, Post Pulse, or postpulse.online) is an AI content research and multi-platform auto-publishing workspace that uses real-time Google Search Grounding and structured AI synthesis to draft cited SEO blog articles and platform-tailored social posts.',
    },
    {
      question: 'Which blogging and social media platforms does PostPulse support?',
      answer:
        'PostPulse publishes directly via official APIs to 10 channels: Google Blogger, WordPress, Instagram Business, Facebook Pages, X (Twitter) including threads, LinkedIn, Bluesky, Meta Threads, Mastodon, and Telegram.',
    },
    {
      question: 'How does PostPulse handle API rate limits and multi-account failover?',
      answer:
        'You can attach multiple priority-ordered accounts per platform and multiple Gemini API keys in server secrets. If a primary key or social account hits a quota or HTTP 429 rate limit, PostPulse automatically fails over to the next backup account.',
    },
    {
      question: 'Can PostPulse schedule automated daily posts and store data in Cloudflare D1?',
      answer:
        'Yes. PostPulse includes a 24-hour cron automation scheduler (1 to 12 runs per day per niche) with topic deduplication, blog-first link sharing, and persistent storage backed by Cloudflare D1.',
    },
  ],
  footerTagline: 'PostPulse — AI Content Research & Multi-Platform Auto-Publishing',
  copyrightText: '© 2026 PostPulse. All rights reserved.',
  supportLabel: 'Support',
  supportEmail: 'support.postpulse@gmail.com',
  supportUrl: '',
  supportHours: '24/7 Self-Service · Admin Response within 24h',
  supportContent: `Need help with your PostPulse workspace, account approval, or platform API connections?

1. Account & Workspace Help
Contact your workspace administrator using the support details above for account approval, password resets, or access assistance.

2. API Connections & Ping Diagnostics
Open the Connections tab to verify or ping-test your Blogger, WordPress, Instagram, Facebook, X, LinkedIn, Bluesky, Threads, Mastodon, and Telegram tokens at any time.`,
  privacyPolicyLabel: 'Privacy Policy',
  privacyPolicyContent: `PostPulse respects your privacy and handles account information, Google OAuth data, API tokens, and generated editorial drafts solely to operate your publishing workspace.

1. Information We Collect
We store your account email, display name, encrypted social and blog publishing credentials, generated content drafts, automation rules, and activity logs in Cloudflare D1.

2. Google User Data & Blogger API Access
When you connect Google Blogger via Google OAuth 2.0, PostPulse requests access to your Google account email address (userinfo.email) to identify your connected account and Google Blogger permissions (https://www.googleapis.com/auth/blogger) solely to list your authorized blogs and publish or manage articles you explicitly create or schedule.

3. How Google User Data Is Used & Limited Use Compliance
Your Google user data, Blogger blog metadata, content drafts, and connected platform credentials are used exclusively to display your authorized blogs, execute your manual or scheduled publishing workflows, and share published article URLs to your connected channels. We do not sell, rent, or transfer Google user data to third parties (except as strictly necessary to communicate with official Google APIs on your behalf), and we never use Google user data for advertising, profiling, or training AI/ML models. PostPulse's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.

4. Credential Protection & Storage
External platform tokens, passwords, and Google OAuth access/refresh tokens are encrypted at rest using AES-256-GCM before storage and are never exposed in plain text after submission.

5. Account Control, Retention & Revocation
You may edit, pause, or delete connected accounts, posts, and automation schedules from your workspace Connections tab at any time (which removes stored credentials from our database). You may also revoke PostPulse's Google OAuth access anytime from your Google Account Permissions page (https://myaccount.google.com/permissions) or contact your workspace administrator for account deletion.`,
  termsLabel: 'Terms & Conditions',
  termsContent: `By accessing or using PostPulse, you agree to comply with these Terms & Conditions and all applicable publishing platform policies.

1. Authorized Use
You are responsible for the topics, instructions, media, and platform accounts connected to your workspace, and for ensuring you have rights to publish to those channels.

2. Automated Publishing & Third-Party APIs
Scheduled rules and manual dispatches interact with third-party APIs (including Blogger, Instagram, Bluesky, Facebook, X, LinkedIn, Threads, Mastodon, Telegram, and WordPress). Delivery depends on valid credentials and each provider's rate limits and terms of service.

3. Editorial Review
While Google Search Grounding provides cited context for drafts, you remain responsible for reviewing generated content for accuracy and compliance prior to distribution.

4. Service Availability
Workspace administrators reserve the right to approve, suspend, or manage member access and site configuration.`,
  siteIconDataUrl: '',
  seoTitle: 'PostPulse — PostPulse Online | AI Content Research & Auto-Publishing',
  seoDescription:
    'PostPulse (PostPulse Online · postpulse.online) uses Google Search Grounding and AI to research live news, write SEO blog articles, and auto-publish across 10 platforms.',
  seoKeywords:
    'postpulse online, PostPulse Online, Post Pulse Online, postpulse.online, PostPulse, Post Pulse, PostPulse AI, Post Pulse AI, AI content research, AI SEO article generator, Google Search Grounding, live news AI writer, multi-platform auto-publishing, AI social media scheduler, blog to social automation, Blogger auto post, WordPress AI auto publisher, Instagram caption scheduler, X thread scheduler, Facebook Page auto poster, LinkedIn AI scheduler, Bluesky auto post, Threads scheduler, Mastodon auto poster, Telegram channel auto publisher, multi-account failover',
  canonicalUrl: 'https://postpulse.online',
  googleSiteVerification: '',
  bingSiteVerification: '',
  robotsIndex: true,
  niches: [...PREDEFINED_NICHES],
  updatedAt: '',
};

function upsertMetaTag(attrName: 'name' | 'property', key: string, content: string) {
  const selector = `meta[${attrName}="${key}"]`;
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!content.trim()) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function getInitialSiteConfig(): SiteConfig {
  try {
    const el = document.getElementById('d1-site-config');
    if (el?.textContent) {
      const parsed = JSON.parse(el.textContent) as Partial<SiteConfig>;
      if (parsed && typeof parsed === 'object') {
        return { ...INITIAL_SITE_CONFIG, ...parsed };
      }
    }
  } catch {
    // Ignore malformed script tag and fall back to live API fetch
  }
  return INITIAL_SITE_CONFIG;
}

const SESSION_DURATION_MS = 30 * 60 * 1000;
const SESSION_STORAGE_KEY = 'postpulse_auth_session_v1';
const SECTION_STORAGE_KEY = 'postpulse_active_section_v1';
const PLATFORM_STORAGE_KEY = 'postpulse_active_platform_v1';
const SMM_TAB_STORAGE_KEY = 'postpulse_smm_tab_v1';
const ADMIN_TAB_STORAGE_KEY = 'postpulse_admin_tab_v1';
const ADMIN_SUBVIEW_STORAGE_KEY = 'postpulse_admin_subview_v1';

interface PersistedSession {
  token: string;
  user: UserProfile;
  adminToken: string | null;
  expiresAt: number;
}

function loadPersistedSession(): PersistedSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    if (
      !parsed ||
      typeof parsed.token !== 'string' ||
      !parsed.token ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      typeof parsed.expiresAt !== 'number' ||
      parsed.expiresAt <= Date.now()
    ) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.localStorage.removeItem(SECTION_STORAGE_KEY);
      return null;
    }
    return {
      token: parsed.token,
      user: parsed.user,
      adminToken: typeof parsed.adminToken === 'string' && parsed.adminToken ? parsed.adminToken : null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function savePersistedSession(session: PersistedSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

function clearPersistedSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.localStorage.removeItem(SECTION_STORAGE_KEY);
    window.localStorage.removeItem(PLATFORM_STORAGE_KEY);
    window.localStorage.removeItem(SMM_TAB_STORAGE_KEY);
    window.localStorage.removeItem(ADMIN_TAB_STORAGE_KEY);
    window.localStorage.removeItem(ADMIN_SUBVIEW_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function loadPersistedSection(session: PersistedSession | null): SectionId {
  if (!session) return 'studio';
  const isAdmin = session.user.role === 'admin' && Boolean(session.adminToken);
  const fallback: SectionId = isAdmin ? 'admin' : 'studio';
  try {
    const raw = window.localStorage.getItem(SECTION_STORAGE_KEY);
    if (!raw) return fallback;
    if (raw === 'custom-posts' || raw === 'inbox') return 'smm';
    const validIds = NAV_ITEMS.map((item) => item.id);
    if (!validIds.includes(raw as SectionId)) return fallback;
    if ((raw === 'admin' || raw === 'architecture') && !isAdmin) return 'studio';
    return raw as SectionId;
  } catch {
    return fallback;
  }
}

function loadPersistedSmmTab(): SmmTabId {
  try {
    const rawSection = window.localStorage.getItem(SECTION_STORAGE_KEY);
    if (rawSection === 'inbox') return 'inbox';
    if (rawSection === 'custom-posts') return 'custom-posts';
    const rawTab = window.localStorage.getItem(SMM_TAB_STORAGE_KEY);
    const validTabs: SmmTabId[] = [
      'dashboard',
      'accounts',
      'inbox',
      'custom-posts',
      'calendar',
      'media',
      'comments',
      'crm',
      'quick-replies',
      'team',
      'analytics',
      'ai-assistant',
      'workflows',
      'notifications',
      'campaigns',
      'settings',
    ];
    if (rawTab && validTabs.includes(rawTab as SmmTabId)) {
      return rawTab as SmmTabId;
    }
    return 'dashboard';
  } catch {
    return 'dashboard';
  }
}

function loadPersistedPlatform(initialSection: SectionId): WorkspacePlatform {
  if (initialSection === 'smm') return 'smm';
  try {
    const raw = window.localStorage.getItem(PLATFORM_STORAGE_KEY);
    if (raw === 'smm' || raw === 'blog') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'blog';
}

export default function App() {
  const [initialSession] = useState<PersistedSession | null>(() => loadPersistedSession());
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(getInitialSiteConfig);
  const [token, setToken] = useState<string | null>(() => initialSession?.token ?? null);
  const [user, setUser] = useState<UserProfile | null>(() => initialSession?.user ?? null);
  const [adminToken, setAdminToken] = useState<string | null>(() => initialSession?.adminToken ?? null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(
    () => initialSession?.expiresAt ?? null
  );

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [pendingResetToken, setPendingResetToken] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const [section, setSection] = useState<SectionId>(() => loadPersistedSection(initialSession));
  const [platform, setPlatform] = useState<WorkspacePlatform>(() =>
    loadPersistedPlatform(loadPersistedSection(initialSession))
  );
  const [lastBlogSection, setLastBlogSection] = useState<SectionId>(() => {
    const s = loadPersistedSection(initialSession);
    return s === 'smm' || s === 'admin' || s === 'architecture' ? 'studio' : s;
  });
  const [smmTab, setSmmTab] = useState<SmmTabId>(() => loadPersistedSmmTab());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [connections, setConnections] = useState<ConnectionSummary[]>([]);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [schedules, setSchedules] = useState<AutomationSchedule[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [userGeminiKey, setUserGeminiKey] = useState<UserGeminiKeyStatus | null>(null);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);
  const [notificationUnreadCount, setNotificationUnreadCount] = useState(0);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return window.localStorage.getItem('postpulse_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [language, setLanguage] = useState<'en' | 'bn'>(() => {
    try {
      return window.localStorage.getItem('postpulse_lang') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [activePost, setActivePost] = useState<PostRecord | null>(null);
  const [cronBusy, setCronBusy] = useState(false);
  const [cronNotice, setCronNotice] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('postpulse_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('postpulse_lang', language);
    } catch {
      // ignore storage errors
    }
  }, [language]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .getSmmNotifications(token)
      .then((res) => {
        if (!cancelled) setNotificationUnreadCount(res.unreadCount);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, section, smmTab]);

  useEffect(() => {
    let gPrefix = false;
    let gTimer: number | null = null;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        return;
      }
      if (isTyping) return;
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'g') {
        gPrefix = true;
        if (gTimer) window.clearTimeout(gTimer);
        gTimer = window.setTimeout(() => {
          gPrefix = false;
        }, 900);
        return;
      }
      if (gPrefix) {
        gPrefix = false;
        if (k === 'd') {
          setPlatform('smm');
          setSection('smm');
          setSmmTab('dashboard');
        } else if (k === 'i') {
          setPlatform('smm');
          setSection('smm');
          setSmmTab('inbox');
        } else if (k === 'a') {
          setPlatform('smm');
          setSection('smm');
          setSmmTab('analytics');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (gTimer) window.clearTimeout(gTimer);
    };
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tokenFromUrl = params.get('resetToken')?.trim();
      if (tokenFromUrl) {
        clearPersistedSession();
        setToken(null);
        setUser(null);
        setAdminToken(null);
        setSessionExpiresAt(null);
        setPendingResetToken(tokenFromUrl);
        setAuthModalTab('login');
        setAuthModalOpen(true);
        params.delete('resetToken');
        const nextQuery = params.toString();
        const cleanUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {
      // Ignore malformed URL search parameters
    }
  }, []);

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
    const brandName = (siteConfig.appName || 'PostPulse').trim();
    const title = (siteConfig.seoTitle || `${brandName} — AI Content Research & Auto-Publishing`).trim();
    const description = (siteConfig.seoDescription || siteConfig.heroSubtitle || '').trim();
    const robotsValue =
      siteConfig.robotsIndex === false
        ? 'noindex, nofollow'
        : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

    let canonicalOrigin = window.location.origin;
    let canonicalHref = window.location.origin + window.location.pathname;
    let canonicalHost = window.location.hostname || 'postpulse.online';
    if (siteConfig.canonicalUrl?.trim()) {
      try {
        const parsed = new URL(siteConfig.canonicalUrl.trim());
        canonicalOrigin = parsed.origin;
        canonicalHref = `${parsed.toString().replace(/\/+$/, '')}/`;
        canonicalHost = parsed.hostname || canonicalHost;
      } catch {
        // Ignore malformed optional canonical override and fall back to active location
      }
    }
    const ogImageHref = `${canonicalOrigin}/og-image.jpg`;
    const isCustomNonPng =
      Boolean(siteConfig.siteIconDataUrl) &&
      !/^data:image\/png;base64,/i.test(siteConfig.siteIconDataUrl);
    const siteIconHref = isCustomNonPng
      ? `${canonicalOrigin}/api/site-icon`
      : `${canonicalOrigin}/favicon-192x192.png`;

    document.title = title;

    upsertMetaTag('name', 'description', description);
    upsertMetaTag('name', 'keywords', siteConfig.seoKeywords || '');
    upsertMetaTag('name', 'author', brandName);
    upsertMetaTag('name', 'application-name', brandName);
    upsertMetaTag('name', 'robots', robotsValue);
    upsertMetaTag('name', 'googlebot', robotsValue);
    upsertMetaTag('name', 'google-site-verification', siteConfig.googleSiteVerification || '');
    upsertMetaTag('name', 'msvalidate.01', siteConfig.bingSiteVerification || '');

    upsertMetaTag('property', 'og:type', 'website');
    upsertMetaTag('property', 'og:site_name', brandName);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:url', canonicalHref);
    upsertMetaTag('property', 'og:image', ogImageHref);
    upsertMetaTag('property', 'og:image:type', 'image/jpeg');
    upsertMetaTag('property', 'og:image:alt', title);
    upsertMetaTag('property', 'og:logo', siteIconHref);

    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:domain', canonicalHost);
    upsertMetaTag('name', 'twitter:url', canonicalHref);
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);
    upsertMetaTag('name', 'twitter:image', ogImageHref);
    upsertMetaTag('name', 'twitter:image:alt', title);

    let canonicalLink = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalHref;

    let ldScript = document.head.querySelector<HTMLScriptElement>('script#app-jsonld');
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'app-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }

    const spacedBrand = brandName === 'PostPulse' ? 'Post Pulse' : null;
    const altNames = Array.from(
      new Set(
        [
          brandName,
          `${brandName} Online`,
          `${brandName.toLowerCase()} online`,
          ...(spacedBrand ? [spacedBrand, `${spacedBrand} Online`, `${spacedBrand} AI`] : []),
          canonicalHost,
          `${brandName} AI`,
          `${brandName} Auto-Publisher`,
        ].filter(Boolean)
      )
    );

    const faqEntities = (siteConfig.faqItems ?? [])
      .filter((item) => item?.question?.trim() && item?.answer?.trim())
      .map((item) => ({
        '@type': 'Question',
        name: item.question.trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer.trim(),
        },
      }));

    const graph: Array<Record<string, unknown>> = [
      {
        '@type': 'Organization',
        '@id': `${canonicalOrigin}/#organization`,
        name: brandName,
        alternateName: altNames,
        url: canonicalHref,
        logo: {
          '@type': 'ImageObject',
          url: siteIconHref,
          ...(isCustomNonPng ? {} : { width: 192, height: 192 }),
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${canonicalOrigin}/#website`,
        name: brandName,
        alternateName: altNames,
        url: canonicalHref,
        description,
        inLanguage: 'en-US',
        publisher: { '@id': `${canonicalOrigin}/#organization` },
      },
      {
        '@type': 'WebApplication',
        '@id': `${canonicalOrigin}/#webapp`,
        name: brandName,
        alternateName: altNames,
        url: canonicalHref,
        headline: title,
        description,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        image: ogImageHref,
        author: { '@id': `${canonicalOrigin}/#organization` },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalOrigin}/#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: brandName,
            item: canonicalHref,
          },
        ],
      },
    ];

    const howToSteps = (siteConfig.workflowSteps ?? [])
      .filter((step) => step?.title?.trim() && step?.description?.trim())
      .map((step, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: step.title.trim(),
        text: step.description.trim(),
      }));

    if (howToSteps.length > 0) {
      graph.push({
        '@type': 'HowTo',
        '@id': `${canonicalOrigin}/#howto`,
        name: siteConfig.workflowHeading || `How ${brandName} Works`,
        description,
        step: howToSteps,
      });
    }

    if (faqEntities.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        '@id': `${canonicalOrigin}/#faq`,
        mainEntity: faqEntities,
      });
    }

    ldScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': graph,
    });
  }, [siteConfig]);

  useEffect(() => {
    const version = siteConfig.updatedAt ? `?v=${encodeURIComponent(siteConfig.updatedAt)}` : '';
    const isCustomNonPng =
      Boolean(siteConfig.siteIconDataUrl) &&
      !/^data:image\/png;base64,/i.test(siteConfig.siteIconDataUrl);
    const isCustomPng =
      Boolean(siteConfig.siteIconDataUrl) &&
      /^data:image\/png;base64,/i.test(siteConfig.siteIconDataUrl);

    const targetHref = isCustomPng
      ? `/favicon-48x48.png${version}`
      : `/api/site-icon${version}`;
    const appleHref = isCustomNonPng
      ? `/api/site-icon${version}`
      : `/apple-touch-icon.png${version}`;

    let link = document.querySelector<HTMLLinkElement>('link#app-favicon');
    if (!link) {
      link = document.createElement('link');
      link.id = 'app-favicon';
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = targetHref;

    let appleLink =
      document.querySelector<HTMLLinkElement>('link#app-apple-icon') ??
      document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!appleLink) {
      appleLink = document.createElement('link');
      appleLink.id = 'app-apple-icon';
      appleLink.rel = 'apple-touch-icon';
      document.head.appendChild(appleLink);
    }
    appleLink.href = appleHref;
  }, [siteConfig.siteIconDataUrl, siteConfig.updatedAt]);

  const refreshAll = useCallback(async (activeToken: string) => {
    const [connRes, postRes, schedRes, logRes, cfgRes, geminiKeyRes, inboxRes] = await Promise.all([
      api.getConnections(activeToken),
      api.getPosts(activeToken),
      api.getSchedules(activeToken),
      api.getLogs(activeToken),
      api.getSiteConfig().catch(() => null),
      api.getUserGeminiKey(activeToken).catch(() => null),
      api.getInboxOverview(activeToken).catch(() => null),
    ]);
    setConnections(connRes.connections);
    setPosts(postRes.posts);
    setSchedules(schedRes.schedules);
    setLogs(logRes.logs);
    if (cfgRes?.siteConfig) {
      setSiteConfig(cfgRes.siteConfig);
    }
    if (geminiKeyRes) {
      setUserGeminiKey(geminiKeyRes);
    }
    if (inboxRes) {
      setInboxUnreadCount(inboxRes.totalUnread);
    }
    setWorkspaceError(null);
    setActivePost((prev) => {
      if (!prev) return postRes.posts[0] ?? null;
      return postRes.posts.find((p) => p.id === prev.id) ?? postRes.posts[0] ?? null;
    });
  }, []);

  const handleSignOut = useCallback(() => {
    clearPersistedSession();
    setToken(null);
    setUser(null);
    setAdminToken(null);
    setSessionExpiresAt(null);
    setConnections([]);
    setPosts([]);
    setSchedules([]);
    setLogs([]);
    setUserGeminiKey(null);
    setInboxUnreadCount(0);
    setActivePost(null);
    setWorkspaceError(null);
    setCronNotice(null);
    setPlatform('blog');
    setLastBlogSection('studio');
    setSection('studio');
  }, []);

  useEffect(() => {
    if (!token) return;
    try {
      window.localStorage.setItem(SECTION_STORAGE_KEY, section);
    } catch {
      // Ignore storage errors
    }
  }, [token, section]);

  useEffect(() => {
    if (!token) return;
    try {
      window.localStorage.setItem(PLATFORM_STORAGE_KEY, platform);
    } catch {
      // Ignore storage errors
    }
  }, [token, platform]);

  useEffect(() => {
    if (!token) return;
    try {
      window.localStorage.setItem(SMM_TAB_STORAGE_KEY, smmTab);
    } catch {
      // Ignore storage errors
    }
  }, [token, smmTab]);

  useEffect(() => {
    if (!token || !sessionExpiresAt) return;
    const remainingMs = sessionExpiresAt - Date.now();
    if (remainingMs <= 0) {
      handleSignOut();
      return;
    }

    const timer = window.setTimeout(() => {
      handleSignOut();
    }, remainingMs);

    const checkExpiry = () => {
      if (Date.now() >= sessionExpiresAt) {
        handleSignOut();
      }
    };
    window.addEventListener('focus', checkExpiry);
    document.addEventListener('visibilitychange', checkExpiry);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', checkExpiry);
      document.removeEventListener('visibilitychange', checkExpiry);
    };
  }, [token, sessionExpiresAt, handleSignOut]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    refreshAll(token).catch((err) => {
      if (cancelled) return;
      if (err instanceof ApiError && err.status === 401) {
        handleSignOut();
        return;
      }
      setWorkspaceError(
        err instanceof Error ? err.message : 'Unable to load workspace data.'
      );
    });
    return () => {
      cancelled = true;
    };
  }, [token, section, refreshAll, handleSignOut]);

  function handleAuthenticated(newToken: string, newUser: UserProfile, newAdminToken?: string) {
    const nextAdminToken = newAdminToken ?? null;
    const expiresAt = Date.now() + SESSION_DURATION_MS;
    const nextSection: SectionId = nextAdminToken && newUser.role === 'admin' ? 'admin' : 'studio';

    savePersistedSession({
      token: newToken,
      user: newUser,
      adminToken: nextAdminToken,
      expiresAt,
    });
    try {
      window.localStorage.setItem(SECTION_STORAGE_KEY, nextSection);
    } catch {
      // Ignore storage errors
    }

    setAuthModalOpen(false);
    setToken(newToken);
    setUser(newUser);
    setAdminToken(nextAdminToken);
    setSessionExpiresAt(expiresAt);
    setPlatform('blog');
    setLastBlogSection('studio');
    setSection(nextSection);
  }

  function handleOpenAdminWorkspace(
    userToken: string,
    adminUser: UserProfile,
    activeAdminToken: string
  ) {
    const expiresAt = sessionExpiresAt && sessionExpiresAt > Date.now()
      ? sessionExpiresAt
      : Date.now() + SESSION_DURATION_MS;
    savePersistedSession({
      token: userToken,
      user: adminUser,
      adminToken: activeAdminToken,
      expiresAt,
    });
    try {
      window.localStorage.setItem(SECTION_STORAGE_KEY, 'studio');
    } catch {
      // Ignore storage errors
    }
    setAdminToken(activeAdminToken);
    setToken(userToken);
    setUser(adminUser);
    setSessionExpiresAt(expiresAt);
    setPlatform('blog');
    setLastBlogSection('studio');
    setSection('studio');
  }

  function handleAccountUpdated(updatedUser: UserProfile) {
    setUser(updatedUser);
    if (token) {
      savePersistedSession({
        token,
        user: updatedUser,
        adminToken,
        expiresAt:
          sessionExpiresAt && sessionExpiresAt > Date.now()
            ? sessionExpiresAt
            : Date.now() + SESSION_DURATION_MS,
      });
    }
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
            setPendingResetToken(null);
            setAuthModalTab(tab);
            setAuthModalOpen(true);
          }}
        />
        <AuthModal
          open={authModalOpen}
          appName={siteConfig.appName}
          iconUrl={siteConfig.siteIconDataUrl}
          initialTab={authModalTab}
          initialResetToken={pendingResetToken}
          onResetTokenConsumed={() => setPendingResetToken(null)}
          onClose={() => {
            setAuthModalOpen(false);
            setPendingResetToken(null);
          }}
          onAuthenticated={handleAuthenticated}
        />
      </>
    );
  }

  const isAdminSession = user.role === 'admin' && Boolean(adminToken);
  const visibleNavItems = isAdminSession
    ? NAV_ITEMS
    : NAV_ITEMS.filter((i) => i.id !== 'admin' && i.id !== 'architecture');

  const currentNav = visibleNavItems.find((n) => n.id === section) ?? visibleNavItems[0];
  const readyPlatformsCount = ALL_PLATFORMS.filter((p) =>
    connections.some((c) => c.platform === p && c.hasCredentials && c.enabled)
  ).length;
  const activeSchedulesCount = schedules.filter((s) => s.active).length;
  const publishedCount = posts.filter((p) => p.status === 'published' || p.status === 'partial').length;
  const totalSourcesCount = posts.reduce((acc, p) => acc + (p.sources?.length ?? 0), 0);
  const initials = (user.displayName || user.email).slice(0, 2).toUpperCase();

  const handleSwitchPlatform = (next: WorkspacePlatform) => {
    setPlatform(next);
    if (next === 'smm') {
      setSection('smm');
    } else {
      setSection(
        lastBlogSection === 'smm' || lastBlogSection === 'admin' || lastBlogSection === 'architecture'
          ? 'studio'
          : lastBlogSection
      );
    }
    setMobileMenuOpen(false);
  };

  return (
    <ToastProvider>
    <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex overflow-x-hidden">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Workspace Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col justify-between overflow-y-auto transition-transform duration-200 lg:static lg:translate-x-0 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo iconUrl={siteConfig.siteIconDataUrl} className="w-9 h-9" />
              <span className="text-xl leading-none font-bold tracking-tight text-slate-900 font-display truncate">
                {siteConfig.appName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 shrink-0"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Dual Platform Switcher */}
          <div className="px-4 pt-4">
            <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Select Platform
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => handleSwitchPlatform('blog')}
                className={`w-full px-3 py-2.5 rounded-lg border text-left transition-colors flex items-center gap-2.5 ${
                  platform === 'blog' && section !== 'admin' && section !== 'architecture'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Newspaper className="w-4 h-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate leading-tight">
                    Blog &amp; Auto-Post
                  </div>
                  <div
                    className={`text-[10px] truncate leading-tight mt-0.5 ${
                      platform === 'blog' && section !== 'admin' && section !== 'architecture'
                        ? 'text-slate-300'
                        : 'text-slate-500'
                    }`}
                  >
                    AI Research &amp; Auto Blog
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSwitchPlatform('smm')}
                className={`w-full px-3 py-2.5 rounded-lg border text-left transition-colors flex items-center gap-2.5 ${
                  platform === 'smm' && section === 'smm'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate leading-tight">
                    SMM Platform
                  </div>
                  <div
                    className={`text-[10px] truncate leading-tight mt-0.5 ${
                      platform === 'smm' && section === 'smm'
                        ? 'text-blue-100'
                        : 'text-slate-500'
                    }`}
                  >
                    Social, Posts &amp; Inbox
                  </div>
                </div>
                {inboxUnreadCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded font-mono tabular-nums shrink-0 ${
                      platform === 'smm' && section === 'smm'
                        ? 'bg-white text-blue-600'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    {inboxUnreadCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <nav className="p-4 space-y-5">
            {platform === 'smm' ? (
              <div className="space-y-1">
                <div className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  SMM Platform Menu
                </div>
                {SMM_TABS.map((item) => {
                  const Icon = item.icon;
                  const isActive = section === 'smm' && smmTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPlatform('smm');
                        setSection('smm');
                        setSmmTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors flex items-center gap-3 whitespace-nowrap ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="flex-1 text-left">{item.label}</span>
                      {item.id === 'inbox' && inboxUnreadCount > 0 && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded font-mono tabular-nums ${
                            isActive ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'
                          }`}
                        >
                          {inboxUnreadCount}
                        </span>
                      )}
                      {item.id === 'notifications' && notificationUnreadCount > 0 && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded font-mono tabular-nums ${
                            isActive ? 'bg-white text-blue-600' : 'bg-rose-600 text-white'
                          }`}
                        >
                          {notificationUnreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1">
                <div className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Blog &amp; Auto-Post Menu
                </div>
                {BLOG_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPlatform('blog');
                        setLastBlogSection(item.id);
                        setSection(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors flex items-center gap-3 whitespace-nowrap ${
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="flex-1 text-left">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {isAdminSession && (
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Administration
                </div>
                {ADMIN_NAV_ITEMS.map((item) => {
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

          {/* Compact Context Summary */}
          <div className="mx-4 mt-2 p-4 border border-slate-200 rounded-xl space-y-2.5 text-xs bg-slate-50/70">
            {platform === 'smm' ? (
              <>
                <div className="font-semibold text-slate-900">SMM Summary</div>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>Unread Messages</span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    {inboxUnreadCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>SMM Modules</span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    {SMM_TABS.length}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="font-semibold text-slate-900">Auto-Blog Summary</div>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>Ready Platforms</span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    {readyPlatformsCount} / {ALL_PLATFORMS.length}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>Active Daily Rules</span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    {activeSchedulesCount}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-600">
                  <span>Saved Drafts &amp; Posts</span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0">
                    {posts.length}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3 mt-4">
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
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setAccountModalOpen(true);
                setMobileMenuOpen(false);
              }}
              className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>Account Settings</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sm:gap-6 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1.5 text-slate-600 hover:text-slate-900 shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-slate-500 truncate min-w-0">
              <span className="hidden sm:inline">
                {section === 'admin' || section === 'architecture'
                  ? 'Administration'
                  : platform === 'smm'
                    ? 'SMM Platform'
                    : 'Blog & Auto-Post'}
              </span>
              <span className="hidden sm:inline mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">
                {section === 'smm'
                  ? SMM_TABS.find((t) => t.id === smmTab)?.label
                  : currentNav.label}
              </span>
            </div>
          </div>

          <div className="no-print flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              title="Quick Search (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden md:inline rounded border border-slate-200 bg-white px-1 text-[10px]">
                ⌘K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlatform('smm');
                setSection('smm');
                setSmmTab('notifications');
              }}
              className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Notifications"
              aria-label="Open notifications"
            >
              <Bell className="w-4 h-4" />
              {notificationUnreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {notificationUnreadCount > 99 ? '99+' : notificationUnreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setLanguage((prev) => (prev === 'en' ? 'bn' : 'en'))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
              title="Toggle language (EN / BN)"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'en' ? 'EN' : 'বাংলা'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Toggle dark/light theme"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="hidden md:inline-flex rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            {platform === 'blog' && cronNotice && (
              <span className="hidden xl:inline text-xs text-slate-600 max-w-xs truncate">{cronNotice}</span>
            )}
            {platform === 'blog' && section !== 'admin' && section !== 'architecture' && (
              <button
                type="button"
                disabled={cronBusy}
                onClick={handleRunDueCron}
                className="px-3 sm:px-4 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{cronBusy ? 'Checking...' : 'Check Due Cron'}</span>
              </button>
            )}
          </div>
        </header>

        {cronNotice && (
          <div className="md:hidden px-4 py-2 bg-slate-100 border-b border-slate-200 text-xs text-slate-700 break-words">
            {cronNotice}
          </div>
        )}

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {workspaceError && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
              <span className="break-words">{workspaceError}</span>
              <button
                type="button"
                onClick={() => setWorkspaceError(null)}
                className="text-xs font-medium text-red-700 hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {section === 'studio' && (
            <>
              {/* 4-Column Workspace KPI Strip */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px">
                <div className="bg-white p-4 sm:p-5 min-w-0">
                  <div className="text-xs font-medium text-slate-500">Published Dispatches</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {publishedCount}
                  </div>
                </div>
                <div className="bg-white p-4 sm:p-5 min-w-0">
                  <div className="text-xs font-medium text-slate-500">Active 24h Rules</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {activeSchedulesCount}
                  </div>
                </div>
                <div className="bg-white p-4 sm:p-5 min-w-0">
                  <div className="text-xs font-medium text-slate-500">Ready Platforms</div>
                  <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                    {readyPlatformsCount} / {ALL_PLATFORMS.length}
                  </div>
                </div>
                <div className="bg-white p-4 sm:p-5 min-w-0">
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
                userGeminiKey={userGeminiKey}
                onUserGeminiKeyChange={setUserGeminiKey}
                onPostCreatedOrUpdated={(post) => setActivePost(post)}
                onRefreshData={() => refreshAll(token)}
              />
            </>
          )}

          {section === 'smm' && (
            <SmmPlatformView
              token={token}
              connections={connections}
              activeTab={smmTab}
              inboxUnreadCount={inboxUnreadCount}
              notificationUnreadCount={notificationUnreadCount}
              theme={theme}
              language={language}
              onTabChange={setSmmTab}
              onUnreadCountChange={setInboxUnreadCount}
              onNotificationUnreadChange={setNotificationUnreadCount}
              onThemeChange={setTheme}
              onLanguageChange={setLanguage}
              onGoToConnections={() => {
                setPlatform('blog');
                setLastBlogSection('connections');
                setSection('connections');
              }}
            />
          )}

          {section === 'schedules' && (
            <SchedulesView
              token={token}
              niches={siteConfig.niches}
              connections={connections}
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
              userGeminiKey={userGeminiKey}
              onUserGeminiKeyChange={setUserGeminiKey}
              onRefresh={() => refreshAll(token)}
            />
          )}

          {section === 'logs' && <ActivityLogsView logs={logs} />}

          {section === 'architecture' && isAdminSession && <ArchitectureView />}

          {section === 'admin' && isAdminSession && (
            <BackendAdminView
              initialAdminToken={adminToken}
              onSiteConfigUpdated={setSiteConfig}
              onOpenWorkspace={handleOpenAdminWorkspace}
            />
          )}
        </main>
      </div>

      <AccountModal
        open={accountModalOpen}
        token={token}
        user={user}
        isAdminSession={isAdminSession}
        onClose={() => setAccountModalOpen(false)}
        onUserUpdated={handleAccountUpdated}
      />

      <CommandPaletteModal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={[
          ...SMM_TABS.map<CommandPaletteItem>((t) => ({
            id: `smm-${t.id}`,
            label: t.label,
            section: 'SMM Platform',
            keywords: t.description,
            onSelect: () => {
              setPlatform('smm');
              setSection('smm');
              setSmmTab(t.id);
            },
          })),
          ...BLOG_NAV_ITEMS.map<CommandPaletteItem>((b) => ({
            id: `blog-${b.id}`,
            label: b.label,
            section: 'Blog & Auto-Post',
            onSelect: () => {
              setPlatform('blog');
              setLastBlogSection(b.id);
              setSection(b.id);
            },
          })),
          {
            id: 'action-theme',
            label: theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
            section: 'Preferences',
            keywords: 'theme dark light mode',
            onSelect: () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light')),
          },
          {
            id: 'action-lang',
            label: language === 'en' ? 'Switch Language to বাংলা' : 'Switch Language to English',
            section: 'Preferences',
            keywords: 'language bangla english',
            onSelect: () => setLanguage((prev) => (prev === 'en' ? 'bn' : 'en')),
          },
        ]}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  </ToastProvider>
  );
}

import {
  PREDEFINED_NICHES,
  type ActivityLog,
  type AutomationSchedule,
  type CrmCustomerCategory,
  type CrmCustomerRecord,
  type CrmNote,
  type CrmOrderRecord,
  type CrmOrderStatus,
  type CrmPlatform,
  type CustomPostRecord,
  type InboxAttachment,
  type InboxConversation,
  type InboxConversationStatus,
  type InboxInternalNote,
  type InboxMessage,
  type InboxPriority,
  type InboxSupportedPlatform,
  type MediaFileType,
  type MediaFolderRecord,
  type MediaItemRecord,
  type MediaUrlStatus,
  type PlatformId,
  type PostRecord,
  type SavedReplyRecord,
  type SiteConfig,
  type SmmAccountHealthStatus,
  type SmmAccountMetrics,
  type SmmAccountProfile,
  type SmmAccountSettings,
  type SmmCommentRecord,
  type SmmPermissionStatus,
  type SmmPlatformId,
  type SmmTokenStatus,
  type UserApprovalStatus,
} from '../src/types.ts';
import type { EncryptedPayload } from './crypto.ts';
import { isCloudflareWorkerRuntime } from './env.ts';
import {
  d1Batch,
  d1Query,
  d1QueryMulti,
  ensureD1Schema,
  getD1StatusSnapshot,
  isD1Configured,
  markD1SyncError,
  markD1SyncSuccess,
  type D1StatementInput,
  type D1StatusSnapshot,
} from './d1.ts';

export interface StoredUser {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string | null;
  role: 'member' | 'admin';
  approvalStatus: UserApprovalStatus;
  isGuest: boolean;
  createdAt: string;
}

export interface StoredConnection {
  id: string;
  userId: string;
  platform: PlatformId;
  accountLabel: string;
  priority: number;
  enabled: boolean;
  encryptedCredentials: EncryptedPayload;
  maskedHint: string;
  metadata: Record<string, string>;
  updatedAt: string;
}

export interface AdminCredential {
  email: string;
  passwordHash: string;
  claimedAt: string;
}

export interface StoredUserGeminiKey {
  userId: string;
  encryptedKey: EncryptedPayload;
  maskedHint: string;
  updatedAt: string;
}

export interface StoredPasswordReset {
  id: string;
  userId: string;
  email: string;
  codeHash: string;
  tokenHash: string;
  expiresAt: string;
  attempts: number;
  usedAt: string | null;
  createdAt: string;
}

export interface StoredMessagingChannel {
  id: string;
  userId: string;
  platform: InboxSupportedPlatform;
  label: string;
  externalId: string;
  encryptedCredentials: EncryptedPayload;
  maskedHint: string;
  verifyTokenHash: string | null;
  enabled: boolean;
  updatedAt: string;
}

export interface StoredInboxConversation extends InboxConversation {
  userId: string;
}

export interface StoredInboxMessage extends InboxMessage {
  userId: string;
}

export interface StoredSmmAccount {
  id: string;
  userId: string;
  platform: SmmPlatformId;
  label: string;
  externalId: string;
  encryptedCredentials: EncryptedPayload;
  maskedHint: string;
  enabled: boolean;
  isActive: boolean;
  healthStatus: SmmAccountHealthStatus;
  tokenStatus: SmmTokenStatus;
  tokenExpiresAt: string | null;
  permissionStatus: SmmPermissionStatus;
  permissions: string[];
  profile: SmmAccountProfile;
  metrics: SmmAccountMetrics;
  settings: SmmAccountSettings;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSmmComment extends SmmCommentRecord {
  userId: string;
}

export interface StoredSavedReply extends SavedReplyRecord {
  userId: string;
}

export interface DatabaseSchema {
  users: StoredUser[];
  connections: StoredConnection[];
  userGeminiKeys: StoredUserGeminiKey[];
  passwordResets: StoredPasswordReset[];
  posts: PostRecord[];
  schedules: AutomationSchedule[];
  logs: ActivityLog[];
  messagingChannels: StoredMessagingChannel[];
  inboxConversations: StoredInboxConversation[];
  inboxMessages: StoredInboxMessage[];
  savedReplies: StoredSavedReply[];
  customPosts: CustomPostRecord[];
  smmAccounts: StoredSmmAccount[];
  smmComments: StoredSmmComment[];
  mediaFolders: MediaFolderRecord[];
  mediaItems: MediaItemRecord[];
  crmCustomers: CrmCustomerRecord[];
  crmOrders: CrmOrderRecord[];
  adminCredential: AdminCredential | null;
  siteConfig: SiteConfig;
}

export function createDefaultSiteConfig(): SiteConfig {
  return {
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
    updatedAt: new Date().toISOString(),
  };
}

let writeChain: Promise<void> = Promise.resolve();
let inflightHydration: Promise<DatabaseSchema> | null = null;
let memoryDb: DatabaseSchema | null = null;
let recentReadSnapshot: { db: DatabaseSchema; hydratedAt: number } | null = null;
const RECENT_READ_TTL_MS = 3000;

function getMemoryDb(): DatabaseSchema {
  if (!memoryDb) {
    memoryDb = {
      users: [],
      connections: [],
      userGeminiKeys: [],
      passwordResets: [],
      posts: [],
      schedules: [],
      logs: [],
      messagingChannels: [],
      inboxConversations: [],
      inboxMessages: [],
      savedReplies: [],
      customPosts: [],
      smmAccounts: [],
      smmComments: [],
      mediaFolders: [],
      mediaItems: [],
      crmCustomers: [],
      crmOrders: [],
      adminCredential: null,
      siteConfig: createDefaultSiteConfig(),
    };
  }
  return memoryDb;
}

function requireD1ConfiguredOrThrow(): void {
  if (!isD1Configured()) {
    throw new Error(
      'Cloudflare D1 database is not configured. Bind a D1 database as "DB" in Cloudflare Workers or set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and CLOUDFLARE_D1_DATABASE_ID or CLOUDFLARE_D1_DATABASE_NAME.'
    );
  }
}

function normalizeLoadedSiteConfig(raw: Partial<SiteConfig> | null | undefined): SiteConfig {
  const defaults = createDefaultSiteConfig();
  const loadedSiteConfig =
    raw && typeof raw === 'object' ? { ...defaults, ...raw } : defaults;

  if (raw && !('seoTitle' in raw) && raw.appName === 'DispatchPulse') {
    loadedSiteConfig.appName = 'PostPulse';
    if (loadedSiteConfig.copyrightText === '© 2026 DispatchPulse. All rights reserved.') {
      loadedSiteConfig.copyrightText = defaults.copyrightText;
    }
    if (loadedSiteConfig.heroSubtitle.startsWith('DispatchPulse pairs ')) {
      loadedSiteConfig.heroSubtitle = defaults.heroSubtitle;
    }
    if (loadedSiteConfig.footerTagline === 'AI Content Research & Multi-Platform Auto-Publishing') {
      loadedSiteConfig.footerTagline = defaults.footerTagline;
    }
  }

  const LEGACY_DEFAULT_NICHE_SET = new Set([
    'Breaking News',
    'World & Geopolitics',
    'Politics & Policy',
    'Tech & Gadgets',
    'AI & Software',
    'Cybersecurity',
    'Business & Startups',
    'Finance & Markets',
    'Crypto & Web3',
    'Sports',
    'Health & Wellness',
    'Fitness & Nutrition',
    'Science & Space',
    'Climate & Energy',
    'Entertainment & Film',
    'Celebrity & Pop Culture',
    'Gaming & Esports',
    'Automotive & EVs',
    'Real Estate & Housing',
    'Travel & Hospitality',
    'Food & Recipes',
    'Education & Careers',
    'Digital Marketing & SEO',
    'E-Commerce & Retail',
  ]);
  const isBangladeshSpecificNiche = (val: string) =>
    /\b(bangladesh|dhaka|bd|chattogram|chittagong|sylhet|rajshahi|khulna|prothom\s*alo|bangla)\b/i.test(
      val
    );

  if (!Array.isArray(loadedSiteConfig.niches) || loadedSiteConfig.niches.length === 0) {
    loadedSiteConfig.niches = [...PREDEFINED_NICHES];
  } else {
    const cleaned = loadedSiteConfig.niches
      .map((n) => String(n ?? '').trim())
      .filter((n) => n.length > 0 && !isBangladeshSpecificNiche(n));
    const allWereLegacyDefaults =
      cleaned.length > 0 && cleaned.every((n) => LEGACY_DEFAULT_NICHE_SET.has(n));
    if (cleaned.length === 0 || allWereLegacyDefaults) {
      loadedSiteConfig.niches = [...PREDEFINED_NICHES];
    } else if (cleaned.length !== loadedSiteConfig.niches.length) {
      loadedSiteConfig.niches = cleaned;
    }
  }

  if (Array.isArray(loadedSiteConfig.featureCards)) {
    loadedSiteConfig.featureCards = loadedSiteConfig.featureCards.map((card) =>
      typeof card?.footer === 'string' && /aes-256|encrypted vault/i.test(card.footer)
        ? { ...card, footer: 'Priority-ordered backup failover' }
        : card
    );
  }

  if (typeof loadedSiteConfig.siteIconDataUrl !== 'string') {
    loadedSiteConfig.siteIconDataUrl = '';
  }

  if (
    typeof loadedSiteConfig.canonicalUrl !== 'string' ||
    !loadedSiteConfig.canonicalUrl.trim() ||
    /^https?:\/\/postpulse\.app\/?$/i.test(loadedSiteConfig.canonicalUrl.trim())
  ) {
    loadedSiteConfig.canonicalUrl = 'https://postpulse.online';
  }

  if (typeof loadedSiteConfig.robotsIndex !== 'boolean') {
    loadedSiteConfig.robotsIndex = true;
  }

  if (!Array.isArray(loadedSiteConfig.faqItems) || loadedSiteConfig.faqItems.length === 0) {
    loadedSiteConfig.faqItems = defaults.faqItems;
  } else if (
    loadedSiteConfig.faqItems[0]?.question ===
      'What is PostPulse and how does AI content research work?' ||
    loadedSiteConfig.faqItems[0]?.question ===
      'What is PostPulse (Post Pulse) and how does AI content research work?'
  ) {
    loadedSiteConfig.faqItems = [defaults.faqItems[0], ...loadedSiteConfig.faqItems.slice(1)];
  }

  if (loadedSiteConfig.seoTitle === 'PostPulse — AI Content Research & Auto-Publishing') {
    loadedSiteConfig.seoTitle = defaults.seoTitle;
  }

  if (
    loadedSiteConfig.seoDescription ===
      'PostPulse (postpulse.online) researches live news with AI and auto-publishes SEO articles across 10 blog and social platforms.' ||
    loadedSiteConfig.seoDescription ===
      'PostPulse (Post Pulse) uses Google Search Grounding and AI to research live news, write SEO blog articles, and auto-publish across 10 platforms.'
  ) {
    loadedSiteConfig.seoDescription = defaults.seoDescription;
  }

  if (
    loadedSiteConfig.seoKeywords ===
      'PostPulse, postpulse.online, PostPulse AI, AI content research, auto-publishing, Google Search Grounding, multi-platform social scheduler, SEO article generator, Blogger automation, WordPress auto post, X thread scheduler, Instagram Bluesky LinkedIn Threads Mastodon Telegram' ||
    loadedSiteConfig.seoKeywords ===
      'PostPulse, Post Pulse, postpulse.online, PostPulse AI, Post Pulse AI, AI content research, AI SEO article generator, Google Search Grounding, live news AI writer, multi-platform auto-publishing, AI social media scheduler, blog to social automation, Blogger auto post, WordPress AI auto publisher, Instagram caption scheduler, X thread scheduler, Facebook Page auto poster, LinkedIn AI scheduler, Bluesky auto post, Threads scheduler, Mastodon auto poster, Telegram channel auto publisher, multi-account failover'
  ) {
    loadedSiteConfig.seoKeywords = defaults.seoKeywords;
  }

  if (loadedSiteConfig.heroKicker === 'PostPulse · AI Content Research & Auto-Publishing Platform') {
    loadedSiteConfig.heroKicker = defaults.heroKicker;
  }

  if (typeof loadedSiteConfig.supportLabel !== 'string' || !loadedSiteConfig.supportLabel.trim()) {
    loadedSiteConfig.supportLabel = defaults.supportLabel;
  }
  if (typeof loadedSiteConfig.supportEmail !== 'string' || !loadedSiteConfig.supportEmail.trim()) {
    loadedSiteConfig.supportEmail = defaults.supportEmail;
  }
  if (typeof loadedSiteConfig.supportUrl !== 'string') {
    loadedSiteConfig.supportUrl = '';
  }
  if (typeof loadedSiteConfig.supportHours !== 'string') {
    loadedSiteConfig.supportHours = defaults.supportHours;
  }
  if (typeof loadedSiteConfig.supportContent !== 'string' || !loadedSiteConfig.supportContent.trim()) {
    loadedSiteConfig.supportContent = defaults.supportContent;
  }

  if (
    typeof loadedSiteConfig.privacyPolicyContent !== 'string' ||
    !loadedSiteConfig.privacyPolicyContent.trim()
  ) {
    loadedSiteConfig.privacyPolicyContent = defaults.privacyPolicyContent;
  } else if (
    loadedSiteConfig.privacyPolicyContent.startsWith('PostPulse respects your privacy') &&
    !/Google API Services User Data Policy/i.test(loadedSiteConfig.privacyPolicyContent)
  ) {
    loadedSiteConfig.privacyPolicyContent = defaults.privacyPolicyContent;
  }

  return loadedSiteConfig;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function hydrateFromCloudflareD1(): Promise<DatabaseSchema> {
  requireD1ConfiguredOrThrow();
  await ensureD1Schema();

  const [
    usersRes,
    adminRes,
    connRes,
    userKeysRes,
    postsRes,
    schedRes,
    logsRes,
    cfgRes,
    resetsRes,
    channelsRes,
    convsRes,
    msgsRes,
    savedRepliesRes,
    customPostsRes,
    smmAccountsRes,
    smmCommentsRes,
    mediaFoldersRes,
    mediaItemsRes,
    crmCustomersRes,
    crmOrdersRes,
  ] = (await d1QueryMulti([
    {
      sql: 'SELECT id, email, display_name, password_hash, role, approval_status, is_guest, created_at FROM users ORDER BY created_at DESC',
      params: [],
    },
    {
      sql: "SELECT id, email, password_hash, claimed_at FROM admin_credentials WHERE id = 'primary' LIMIT 1",
      params: [],
    },
    {
      sql: 'SELECT id, user_id, platform, account_label, priority, enabled, encrypted_credentials_json, masked_hint, metadata_json, updated_at FROM connections ORDER BY platform ASC, priority ASC',
      params: [],
    },
    {
      sql: 'SELECT user_id, encrypted_key_json, masked_hint, updated_at FROM user_gemini_keys',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, topic, niche, custom_instruction, status, source_mode, schedule_id, sources_json, content_json, publish_results_json, created_at, updated_at FROM posts ORDER BY created_at DESC LIMIT 300',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, name, niche, custom_keywords, rss_feed_url, custom_instruction, posts_per_day, target_platforms_json, all_connected_platforms, publish_blog_first, append_utm_tracking, auto_attach_free_image, trusted_sources_only, smart_link_url, smart_link_text, timezone, active_start_hour, active_end_hour, active, last_run_at, next_run_at, recent_topics_json, total_runs, created_at FROM schedules ORDER BY created_at DESC',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, type, platform, post_id, schedule_id, status, message, http_status, rate_limit_remaining, rate_limit_reset_at, created_at FROM logs ORDER BY created_at DESC LIMIT 500',
      params: [],
    },
    {
      sql: "SELECT id, config_json, updated_at FROM site_config WHERE id = 'default' LIMIT 1",
      params: [],
    },
    {
      sql: 'SELECT id, user_id, email, code_hash, token_hash, expires_at, attempts, used_at, created_at FROM password_resets ORDER BY created_at DESC LIMIT 200',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, platform, label, external_id, encrypted_credentials_json, masked_hint, verify_token_hash, enabled, updated_at FROM messaging_channels ORDER BY updated_at DESC',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, channel_id, platform, external_user_id, sender_name, sender_handle, status, unread_count, last_message_text, last_message_at, meta_json, created_at, updated_at FROM inbox_conversations ORDER BY last_message_at DESC LIMIT 500',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, conversation_id, channel_id, platform, direction, external_message_id, text, delivery_status, error_message, meta_json, created_at FROM inbox_messages ORDER BY created_at ASC LIMIT 2000',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, title, text, shortcut, created_at, updated_at FROM saved_replies ORDER BY updated_at DESC LIMIT 200',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, title, caption, platform_captions_json, media_type, media_url, link_url, target_connection_ids_json, status, scheduled_at, timezone, published_at, results_json, meta_json, created_at, updated_at FROM custom_posts ORDER BY created_at DESC LIMIT 300',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, platform, label, external_id, encrypted_credentials_json, masked_hint, enabled, is_active, health_status, token_status, token_expires_at, permission_status, permissions_json, profile_json, metrics_json, settings_json, last_synced_at, last_error, created_at, updated_at FROM smm_accounts ORDER BY platform ASC, created_at DESC',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, account_id, platform, post_external_id, post_title, external_comment_id, author_name, text, replied, reply_count, meta_json, commented_at, synced_at FROM smm_comments ORDER BY commented_at DESC LIMIT 500',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, name, created_at, updated_at FROM media_folders ORDER BY name ASC LIMIT 300',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, folder_id, name, url, file_type, mime_type, size_bytes, width, height, duration_seconds, fingerprint, is_favorite, is_product_image, product_link_url, sku, url_status, created_at, updated_at FROM media_items ORDER BY created_at DESC LIMIT 800',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, name, avatar_url, platform, external_user_id, handle, phone, email, category, tags_json, notes_json, website_customer_id, website_customer_url, follow_up_at, follow_up_note, first_contact_at, last_contact_at, created_at, updated_at FROM crm_customers ORDER BY last_contact_at DESC LIMIT 800',
      params: [],
    },
    {
      sql: 'SELECT id, user_id, customer_id, conversation_id, order_code, items_summary, product_url, amount, currency, status, created_at, updated_at FROM crm_orders ORDER BY created_at DESC LIMIT 1000',
      params: [],
    },
  ])) as unknown as [
    { results: Array<{ id: string; email: string; display_name: string; password_hash: string | null; role: string; approval_status: string; is_guest: number; created_at: string }> },
    { results: Array<{ id: string; email: string; password_hash: string; claimed_at: string }> },
    { results: Array<{ id: string; user_id: string; platform: string; account_label: string; priority: number; enabled: number; encrypted_credentials_json: string; masked_hint: string; metadata_json: string; updated_at: string }> },
    { results: Array<{ user_id: string; encrypted_key_json: string; masked_hint: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; topic: string; niche: string; custom_instruction: string | null; status: string; source_mode: string; schedule_id: string | null; sources_json: string; content_json: string; publish_results_json: string; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; name: string; niche: string; custom_keywords: string; rss_feed_url: string | null; custom_instruction: string | null; posts_per_day: number; target_platforms_json: string; all_connected_platforms: number; publish_blog_first: number; append_utm_tracking: number; auto_attach_free_image: number; trusted_sources_only: number | null; smart_link_url: string | null; smart_link_text: string | null; timezone: string | null; active_start_hour: number | null; active_end_hour: number | null; active: number; last_run_at: string | null; next_run_at: string; recent_topics_json: string; total_runs: number; created_at: string }> },
    { results: Array<{ id: string; user_id: string; type: string; platform: string; post_id: string | null; schedule_id: string | null; status: string; message: string; http_status: number | null; rate_limit_remaining: number | null; rate_limit_reset_at: string | null; created_at: string }> },
    { results: Array<{ id: string; config_json: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; email: string; code_hash: string; token_hash: string; expires_at: string; attempts: number; used_at: string | null; created_at: string }> },
    { results: Array<{ id: string; user_id: string; platform: string; label: string; external_id: string; encrypted_credentials_json: string; masked_hint: string; verify_token_hash: string | null; enabled: number; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; channel_id: string; platform: string; external_user_id: string; sender_name: string; sender_handle: string | null; status: string; unread_count: number; last_message_text: string; last_message_at: string; meta_json: string | null; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; conversation_id: string; channel_id: string; platform: string; direction: string; external_message_id: string | null; text: string; delivery_status: string; error_message: string | null; meta_json: string | null; created_at: string }> },
    { results: Array<{ id: string; user_id: string; title: string; text: string; shortcut: string | null; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; title: string | null; caption: string; platform_captions_json: string | null; media_type: string; media_url: string | null; link_url: string | null; target_connection_ids_json: string; status: string; scheduled_at: string | null; timezone: string | null; published_at: string | null; results_json: string; meta_json: string | null; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; platform: string; label: string; external_id: string; encrypted_credentials_json: string; masked_hint: string; enabled: number; is_active: number; health_status: string; token_status: string; token_expires_at: string | null; permission_status: string; permissions_json: string; profile_json: string; metrics_json: string; settings_json: string; last_synced_at: string | null; last_error: string | null; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; account_id: string; platform: string; post_external_id: string; post_title: string | null; external_comment_id: string; author_name: string; text: string; replied: number; reply_count: number; meta_json: string | null; commented_at: string; synced_at: string }> },
    { results: Array<{ id: string; user_id: string; name: string; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; folder_id: string | null; name: string; url: string; file_type: string; mime_type: string | null; size_bytes: number | null; width: number | null; height: number | null; duration_seconds: number | null; fingerprint: string | null; is_favorite: number; is_product_image: number; product_link_url: string | null; sku: string | null; url_status: string; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; name: string; avatar_url: string | null; platform: string; external_user_id: string | null; handle: string | null; phone: string | null; email: string | null; category: string; tags_json: string; notes_json: string; website_customer_id: string | null; website_customer_url: string | null; follow_up_at: string | null; follow_up_note: string | null; first_contact_at: string; last_contact_at: string; created_at: string; updated_at: string }> },
    { results: Array<{ id: string; user_id: string; customer_id: string; conversation_id: string | null; order_code: string; items_summary: string; product_url: string | null; amount: number; currency: string; status: string; created_at: string; updated_at: string }> },
  ];

  const users: StoredUser[] = usersRes.results.map((r) => ({
    id: r.id,
    email: r.email,
    displayName: r.display_name,
    passwordHash: r.password_hash,
    role: r.role === 'admin' ? 'admin' : 'member',
    approvalStatus:
      r.approval_status === 'pending' ||
      r.approval_status === 'approved' ||
      r.approval_status === 'rejected'
        ? r.approval_status
        : 'approved',
    isGuest: Boolean(r.is_guest),
    createdAt: r.created_at,
  }));

  const adminRow = adminRes.results[0];
  const adminCredential: AdminCredential | null = adminRow
    ? {
        email: adminRow.email,
        passwordHash: adminRow.password_hash,
        claimedAt: adminRow.claimed_at,
      }
    : null;

  const connections: StoredConnection[] = connRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    platform: r.platform as PlatformId,
    accountLabel: r.account_label,
    priority: typeof r.priority === 'number' ? r.priority : 1,
    enabled: Boolean(r.enabled),
    encryptedCredentials: safeParseJson<EncryptedPayload>(r.encrypted_credentials_json, {
      iv: '',
      tag: '',
      ciphertext: '',
    }),
    maskedHint: r.masked_hint,
    metadata: safeParseJson<Record<string, string>>(r.metadata_json, {}),
    updatedAt: r.updated_at,
  }));

  const userGeminiKeys: StoredUserGeminiKey[] = userKeysRes.results.map((r) => ({
    userId: r.user_id,
    encryptedKey: safeParseJson<EncryptedPayload>(r.encrypted_key_json, {
      iv: '',
      tag: '',
      ciphertext: '',
    }),
    maskedHint: r.masked_hint,
    updatedAt: r.updated_at,
  }));

  const posts: PostRecord[] = postsRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    topic: r.topic,
    niche: r.niche,
    customInstruction: r.custom_instruction ?? undefined,
    status: r.status as PostRecord['status'],
    sourceMode: r.source_mode === 'scheduled' ? 'scheduled' : 'manual',
    scheduleId: r.schedule_id ?? undefined,
    sources: safeParseJson(r.sources_json, []),
    content: safeParseJson(r.content_json, {
      seoTitle: r.topic,
      seoSlug: 'post',
      metaDescription: '',
      bloggerArticleText: '',
      bloggerTags: [],
      blueskyPost: '',
      facebookPost: '',
      instagramCaption: '',
      xPost: '',
      xThread: [],
      linkedinPost: '',
      threadsPost: '',
      researchSummary: '',
    }),
    publishResults: safeParseJson(r.publish_results_json, []),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const schedules: AutomationSchedule[] = schedRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    niche: r.niche,
    customKeywords: r.custom_keywords,
    rssFeedUrl: r.rss_feed_url ?? undefined,
    customInstruction: r.custom_instruction ?? undefined,
    postsPerDay: Number(r.posts_per_day) || 1,
    targetPlatforms: safeParseJson<PlatformId[]>(r.target_platforms_json, []),
    allConnectedPlatforms: Boolean(r.all_connected_platforms),
    publishBlogFirst: Boolean(r.publish_blog_first),
    appendUtmTracking: Boolean(r.append_utm_tracking),
    autoAttachFreeImage: Boolean(r.auto_attach_free_image),
    trustedSourcesOnly: r.trusted_sources_only !== 0,
    smartLinkUrl: r.smart_link_url ?? undefined,
    smartLinkText: r.smart_link_text ?? undefined,
    timezone: r.timezone ?? undefined,
    activeStartHour: typeof r.active_start_hour === 'number' ? r.active_start_hour : null,
    activeEndHour: typeof r.active_end_hour === 'number' ? r.active_end_hour : null,
    active: Boolean(r.active),
    lastRunAt: r.last_run_at,
    nextRunAt: r.next_run_at,
    recentTopics: safeParseJson<string[]>(r.recent_topics_json, []),
    totalRuns: Number(r.total_runs) || 0,
    createdAt: r.created_at,
  }));

  const logs: ActivityLog[] = logsRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    type: r.type as ActivityLog['type'],
    platform: r.platform as ActivityLog['platform'],
    postId: r.post_id ?? undefined,
    scheduleId: r.schedule_id ?? undefined,
    status: r.status as ActivityLog['status'],
    message: r.message,
    httpStatus: typeof r.http_status === 'number' ? r.http_status : undefined,
    rateLimitRemaining:
      typeof r.rate_limit_remaining === 'number' ? r.rate_limit_remaining : undefined,
    rateLimitResetAt: r.rate_limit_reset_at ?? undefined,
    createdAt: r.created_at,
  }));

  const cfgRow = cfgRes.results[0];
  let siteConfig: SiteConfig;
  if (cfgRow) {
    const parsedCfg = safeParseJson<Partial<SiteConfig>>(cfgRow.config_json, {});
    siteConfig = normalizeLoadedSiteConfig(parsedCfg);
  } else {
    siteConfig = createDefaultSiteConfig();
    await d1Query(
      `INSERT OR IGNORE INTO site_config (id, config_json, updated_at)
       VALUES (?, ?, ?)`,
      ['default', JSON.stringify(siteConfig), siteConfig.updatedAt]
    );
  }

  const passwordResets: StoredPasswordReset[] = resetsRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    email: r.email,
    codeHash: r.code_hash,
    tokenHash: r.token_hash,
    expiresAt: r.expires_at,
    attempts: Number(r.attempts) || 0,
    usedAt: r.used_at ?? null,
    createdAt: r.created_at,
  }));

  const messagingChannels: StoredMessagingChannel[] = channelsRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    platform: r.platform as InboxSupportedPlatform,
    label: r.label,
    externalId: r.external_id,
    encryptedCredentials: safeParseJson<EncryptedPayload>(r.encrypted_credentials_json, {
      iv: '',
      tag: '',
      ciphertext: '',
    }),
    maskedHint: r.masked_hint,
    verifyTokenHash: r.verify_token_hash ?? null,
    enabled: Boolean(r.enabled),
    updatedAt: r.updated_at,
  }));

  const inboxConversations: StoredInboxConversation[] = convsRes.results.map((r) => {
    const meta = safeParseJson<{
      avatarUrl?: string | null;
      priority?: InboxPriority;
      assignedTo?: string | null;
      tags?: string[];
      internalNotes?: InboxInternalNote[];
      lastInboundAt?: string | null;
      lastDirection?: 'inbound' | 'outbound';
    }>(r.meta_json, {});
    const status: InboxConversationStatus =
      r.status === 'pending' || r.status === 'resolved' || r.status === 'archived'
        ? r.status
        : 'open';
    return {
      id: r.id,
      userId: r.user_id,
      channelId: r.channel_id,
      platform: r.platform as InboxSupportedPlatform,
      externalUserId: r.external_user_id,
      senderName: r.sender_name,
      senderHandle: r.sender_handle ?? undefined,
      avatarUrl: meta.avatarUrl ?? null,
      status,
      priority: meta.priority ?? 'normal',
      assignedTo: meta.assignedTo ?? null,
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      internalNotes: Array.isArray(meta.internalNotes) ? meta.internalNotes : [],
      unreadCount: Number(r.unread_count) || 0,
      lastMessageText: r.last_message_text,
      lastMessageAt: r.last_message_at,
      lastInboundAt: meta.lastInboundAt ?? null,
      lastDirection: meta.lastDirection,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });

  const inboxMessages: StoredInboxMessage[] = msgsRes.results.map((r) => {
    const meta = safeParseJson<{ attachment?: InboxAttachment }>(r.meta_json, {});
    return {
      id: r.id,
      userId: r.user_id,
      conversationId: r.conversation_id,
      channelId: r.channel_id,
      platform: r.platform as InboxSupportedPlatform,
      direction: r.direction === 'outbound' ? 'outbound' : 'inbound',
      externalMessageId: r.external_message_id ?? undefined,
      text: r.text,
      attachment: meta.attachment,
      deliveryStatus:
        r.delivery_status === 'sent' || r.delivery_status === 'failed'
          ? r.delivery_status
          : 'received',
      errorMessage: r.error_message ?? undefined,
      createdAt: r.created_at,
    };
  });

  const savedReplies: StoredSavedReply[] = savedRepliesRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    title: r.title,
    text: r.text,
    shortcut: r.shortcut ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const customPosts: CustomPostRecord[] = customPostsRes.results.map((r) => {
    const meta = safeParseJson<Partial<CustomPostRecord>>(r.meta_json, {});
    const statusRaw = r.status;
    const status =
      statusRaw === 'queued' ||
      statusRaw === 'scheduled' ||
      statusRaw === 'published' ||
      statusRaw === 'partial' ||
      statusRaw === 'failed' ||
      statusRaw === 'cancelled'
        ? statusRaw
        : 'draft';
    const mediaTypeRaw = r.media_type;
    const mediaType =
      mediaTypeRaw === 'image' ||
      mediaTypeRaw === 'carousel' ||
      mediaTypeRaw === 'video'
        ? mediaTypeRaw
        : 'none';
    return {
      id: r.id,
      userId: r.user_id,
      title: r.title ?? undefined,
      caption: r.caption,
      platformCaptions: safeParseJson(r.platform_captions_json, {}),
      hashtags: typeof meta.hashtags === 'string' ? meta.hashtags : undefined,
      mentions: typeof meta.mentions === 'string' ? meta.mentions : undefined,
      platformHashtags: meta.platformHashtags ?? {},
      mediaType,
      mediaUrl: r.media_url ?? undefined,
      mediaUrls: Array.isArray(meta.mediaUrls) ? meta.mediaUrls : r.media_url ? [r.media_url] : [],
      platformMediaUrls: meta.platformMediaUrls ?? {},
      thumbnailUrl: typeof meta.thumbnailUrl === 'string' ? meta.thumbnailUrl : undefined,
      linkUrl: r.link_url ?? undefined,
      productLinkUrl: typeof meta.productLinkUrl === 'string' ? meta.productLinkUrl : undefined,
      ctaText: typeof meta.ctaText === 'string' ? meta.ctaText : undefined,
      firstComment: typeof meta.firstComment === 'string' ? meta.firstComment : undefined,
      firstCommentResults: Array.isArray(meta.firstCommentResults) ? meta.firstCommentResults : [],
      queueOrder: typeof meta.queueOrder === 'number' ? meta.queueOrder : null,
      recurrence:
        meta.recurrence === 'daily' ||
        meta.recurrence === 'weekly' ||
        meta.recurrence === 'monthly'
          ? meta.recurrence
          : 'none',
      recurrenceEndAt: typeof meta.recurrenceEndAt === 'string' ? meta.recurrenceEndAt : null,
      parentRecurringId: typeof meta.parentRecurringId === 'string' ? meta.parentRecurringId : null,
      targetConnectionIds: safeParseJson<string[]>(r.target_connection_ids_json, []),
      status,
      scheduledAt: r.scheduled_at ?? null,
      timezone: r.timezone ?? undefined,
      publishedAt: r.published_at ?? null,
      results: safeParseJson(r.results_json, []),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });

  const smmAccounts: StoredSmmAccount[] = smmAccountsRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    platform: r.platform as SmmPlatformId,
    label: r.label,
    externalId: r.external_id,
    encryptedCredentials: safeParseJson<EncryptedPayload>(r.encrypted_credentials_json, {
      iv: '',
      tag: '',
      ciphertext: '',
    }),
    maskedHint: r.masked_hint,
    enabled: Boolean(r.enabled),
    isActive: Boolean(r.is_active),
    healthStatus:
      r.health_status === 'healthy' ||
      r.health_status === 'expiring' ||
      r.health_status === 'error' ||
      r.health_status === 'disconnected'
        ? r.health_status
        : 'unverified',
    tokenStatus:
      r.token_status === 'valid' ||
      r.token_status === 'expiring_soon' ||
      r.token_status === 'expired' ||
      r.token_status === 'invalid'
        ? r.token_status
        : 'unknown',
    tokenExpiresAt: r.token_expires_at ?? null,
    permissionStatus:
      r.permission_status === 'granted' ||
      r.permission_status === 'partial' ||
      r.permission_status === 'missing'
        ? r.permission_status
        : 'unknown',
    permissions: safeParseJson<string[]>(r.permissions_json, []),
    profile: safeParseJson<SmmAccountProfile>(r.profile_json, {
      displayName: r.label,
      username: null,
      externalId: r.external_id,
      avatarUrl: null,
      profileUrl: null,
    }),
    metrics: safeParseJson<SmmAccountMetrics>(r.metrics_json, {
      followers: null,
      reach: null,
      impressions: null,
      engagement: null,
      mediaCount: null,
      commentsSynced: false,
      insightsAvailable: false,
      metricsNote: null,
    }),
    settings: safeParseJson<SmmAccountSettings>(r.settings_json, {
      defaultTimezone: 'UTC',
      autoSyncEnabled: true,
      notifyOnTokenExpiry: true,
      defaultVisibility: 'public',
      notes: '',
    }),
    lastSyncedAt: r.last_synced_at ?? null,
    lastError: r.last_error ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const smmComments: StoredSmmComment[] = smmCommentsRes.results.map((r) => {
    const meta = safeParseJson<{
      isHidden?: boolean;
      isLiked?: boolean;
      isPinned?: boolean;
      assignedTo?: string | null;
      internalNotes?: InboxInternalNote[];
      sentiment?: 'positive' | 'neutral' | 'negative';
      isSpam?: boolean;
      spamReason?: string | null;
    }>(r.meta_json, {});
    return {
      id: r.id,
      userId: r.user_id,
      accountId: r.account_id,
      platform: r.platform as SmmPlatformId,
      postExternalId: r.post_external_id,
      postTitle: r.post_title ?? null,
      externalCommentId: r.external_comment_id,
      authorName: r.author_name,
      text: r.text,
      replied: Boolean(r.replied),
      replyCount: Number(r.reply_count) || 0,
      isHidden: Boolean(meta.isHidden),
      isLiked: Boolean(meta.isLiked),
      isPinned: Boolean(meta.isPinned),
      assignedTo: meta.assignedTo ?? null,
      internalNotes: Array.isArray(meta.internalNotes) ? meta.internalNotes : [],
      sentiment: meta.sentiment ?? 'neutral',
      isSpam: Boolean(meta.isSpam),
      spamReason: meta.spamReason ?? null,
      commentedAt: r.commented_at,
      syncedAt: r.synced_at,
    };
  });

  const mediaFolders: MediaFolderRecord[] = mediaFoldersRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const mediaItems: MediaItemRecord[] = mediaItemsRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    folderId: r.folder_id ?? null,
    name: r.name,
    url: r.url,
    fileType: (r.file_type === 'video' ? 'video' : 'image') as MediaFileType,
    mimeType: r.mime_type ?? null,
    sizeBytes: r.size_bytes !== null ? Number(r.size_bytes) : null,
    width: r.width !== null ? Number(r.width) : null,
    height: r.height !== null ? Number(r.height) : null,
    durationSeconds: r.duration_seconds !== null ? Number(r.duration_seconds) : null,
    fingerprint: r.fingerprint ?? null,
    isFavorite: Boolean(r.is_favorite),
    isProductImage: Boolean(r.is_product_image),
    productLinkUrl: r.product_link_url ?? null,
    sku: r.sku ?? null,
    urlStatus: (r.url_status === 'ok' || r.url_status === 'broken' ? r.url_status : 'unchecked') as MediaUrlStatus,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const crmCustomers: CrmCustomerRecord[] = crmCustomersRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: r.name,
    avatarUrl: r.avatar_url ?? null,
    platform: r.platform as CrmPlatform,
    externalUserId: r.external_user_id ?? null,
    handle: r.handle ?? null,
    phone: r.phone ?? null,
    email: r.email ?? null,
    category: (r.category as CrmCustomerCategory) || 'new',
    tags: safeParseJson<string[]>(r.tags_json, []),
    notes: safeParseJson<CrmNote[]>(r.notes_json, []),
    websiteCustomerId: r.website_customer_id ?? null,
    websiteCustomerUrl: r.website_customer_url ?? null,
    followUpAt: r.follow_up_at ?? null,
    followUpNote: r.follow_up_note ?? null,
    firstContactAt: r.first_contact_at,
    lastContactAt: r.last_contact_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const crmOrders: CrmOrderRecord[] = crmOrdersRes.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    customerId: r.customer_id,
    conversationId: r.conversation_id ?? null,
    orderCode: r.order_code,
    itemsSummary: r.items_summary,
    productUrl: r.product_url ?? null,
    amount: Number(r.amount) || 0,
    currency: r.currency || 'BDT',
    status: (r.status as CrmOrderStatus) || 'pending',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const hydrated: DatabaseSchema = {
    users,
    connections,
    userGeminiKeys,
    passwordResets,
    posts,
    schedules,
    logs,
    messagingChannels,
    inboxConversations,
    inboxMessages,
    savedReplies,
    customPosts,
    smmAccounts,
    smmComments,
    mediaFolders,
    mediaItems,
    crmCustomers,
    crmOrders,
    adminCredential,
    siteConfig,
  };

  markD1SyncSuccess();
  recentReadSnapshot = { db: structuredClone(hydrated), hydratedAt: Date.now() };
  return hydrated;
}

export async function initDb(): Promise<void> {
  if (!isD1Configured()) {
    getMemoryDb();
    console.warn(
      '[AI Studio] Cloudflare D1 is not configured — using in-memory store fallback (data resets on restart).'
    );
    return;
  }

  try {
    await hydrateFromCloudflareD1();
  } catch (err) {
    markD1SyncError(err);
    console.error('Cloudflare D1 initialization warning:', err);
  }
}

export async function refreshDbFromD1(): Promise<DatabaseSchema> {
  if (!isD1Configured()) {
    await writeChain.catch(() => {});
    return structuredClone(getMemoryDb());
  }

  if (
    recentReadSnapshot &&
    Date.now() - recentReadSnapshot.hydratedAt <= RECENT_READ_TTL_MS
  ) {
    return structuredClone(recentReadSnapshot.db);
  }

  if (isCloudflareWorkerRuntime()) {
    try {
      return await hydrateFromCloudflareD1();
    } catch (err) {
      markD1SyncError(err);
      throw err;
    }
  }

  // Wait for any queued writes before reading from D1
  await writeChain.catch(() => {});

  if (inflightHydration) {
    return inflightHydration;
  }

  inflightHydration = (async () => {
    try {
      return await hydrateFromCloudflareD1();
    } catch (err) {
      markD1SyncError(err);
      throw err;
    } finally {
      inflightHydration = null;
    }
  })();

  return inflightHydration;
}

export function getDatabaseStatus(): D1StatusSnapshot {
  return getD1StatusSnapshot();
}

function buildRowMaps(db: DatabaseSchema) {
  return {
    users: new Map(db.users.map((u) => [u.id, JSON.stringify(u)])),
    connections: new Map(db.connections.map((c) => [c.id, JSON.stringify(c)])),
    userGeminiKeys: new Map(db.userGeminiKeys.map((k) => [k.userId, JSON.stringify(k)])),
    passwordResets: new Map((db.passwordResets ?? []).map((r) => [r.id, JSON.stringify(r)])),
    posts: new Map(db.posts.map((p) => [p.id, JSON.stringify(p)])),
    schedules: new Map(db.schedules.map((s) => [s.id, JSON.stringify(s)])),
    logs: new Map(db.logs.map((l) => [l.id, JSON.stringify(l)])),
    messagingChannels: new Map(
      (db.messagingChannels ?? []).map((c) => [c.id, JSON.stringify(c)])
    ),
    inboxConversations: new Map(
      (db.inboxConversations ?? []).map((c) => [c.id, JSON.stringify(c)])
    ),
    inboxMessages: new Map((db.inboxMessages ?? []).map((m) => [m.id, JSON.stringify(m)])),
    savedReplies: new Map((db.savedReplies ?? []).map((r) => [r.id, JSON.stringify(r)])),
    customPosts: new Map((db.customPosts ?? []).map((p) => [p.id, JSON.stringify(p)])),
    smmAccounts: new Map((db.smmAccounts ?? []).map((a) => [a.id, JSON.stringify(a)])),
    smmComments: new Map((db.smmComments ?? []).map((c) => [c.id, JSON.stringify(c)])),
    mediaFolders: new Map((db.mediaFolders ?? []).map((f) => [f.id, JSON.stringify(f)])),
    mediaItems: new Map((db.mediaItems ?? []).map((m) => [m.id, JSON.stringify(m)])),
    crmCustomers: new Map((db.crmCustomers ?? []).map((c) => [c.id, JSON.stringify(c)])),
    crmOrders: new Map((db.crmOrders ?? []).map((o) => [o.id, JSON.stringify(o)])),
    adminCredential: db.adminCredential ? JSON.stringify(db.adminCredential) : null,
    siteConfig: JSON.stringify(db.siteConfig),
  };
}

function pushBulkDeleteStatements(
  statements: D1StatementInput[],
  tableName: string,
  idColumn: string,
  ids: string[]
): void {
  const chunkSize = 80;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const slice = ids.slice(i, i + chunkSize);
    const placeholders = slice.map(() => '?').join(', ');
    statements.push({
      sql: `DELETE FROM ${tableName} WHERE ${idColumn} IN (${placeholders})`,
      params: slice,
    });
  }
}

async function persistDiffToD1(
  before: ReturnType<typeof buildRowMaps>,
  db: DatabaseSchema
): Promise<void> {
  await ensureD1Schema();
  const statements: D1StatementInput[] = [];

  // Users diff
  const afterUsers = new Map(db.users.map((u) => [u.id, u]));
  const deletedUserIds: string[] = [];
  for (const [id] of before.users) {
    if (!afterUsers.has(id)) {
      deletedUserIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'users', 'id', deletedUserIds);
  for (const u of db.users) {
    if (before.users.get(u.id) !== JSON.stringify(u)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO users (id, email, display_name, password_hash, role, approval_status, is_guest, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          u.id,
          u.email,
          u.displayName,
          u.passwordHash,
          u.role,
          u.approvalStatus,
          u.isGuest ? 1 : 0,
          u.createdAt,
        ],
      });
    }
  }

  // Admin credential diff
  const afterAdmin = db.adminCredential ? JSON.stringify(db.adminCredential) : null;
  if (afterAdmin !== before.adminCredential) {
    if (db.adminCredential) {
      statements.push({
        sql: `INSERT OR REPLACE INTO admin_credentials (id, email, password_hash, claimed_at)
         VALUES (?, ?, ?, ?)`,
        params: [
          'primary',
          db.adminCredential.email,
          db.adminCredential.passwordHash,
          db.adminCredential.claimedAt,
        ],
      });
    } else {
      statements.push({ sql: 'DELETE FROM admin_credentials WHERE id = ?', params: ['primary'] });
    }
  }

  // Connections diff
  const afterConns = new Map(db.connections.map((c) => [c.id, c]));
  const deletedConnIds: string[] = [];
  for (const [id] of before.connections) {
    if (!afterConns.has(id)) {
      deletedConnIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'connections', 'id', deletedConnIds);
  for (const c of db.connections) {
    if (before.connections.get(c.id) !== JSON.stringify(c)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO connections (id, user_id, platform, account_label, priority, enabled, encrypted_credentials_json, masked_hint, metadata_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          c.id,
          c.userId,
          c.platform,
          c.accountLabel,
          c.priority ?? 1,
          c.enabled ? 1 : 0,
          JSON.stringify(c.encryptedCredentials),
          c.maskedHint,
          JSON.stringify(c.metadata ?? {}),
          c.updatedAt,
        ],
      });
    }
  }

  // User Gemini keys diff
  const afterUserKeys = new Map(db.userGeminiKeys.map((k) => [k.userId, k]));
  const deletedUserKeyIds: string[] = [];
  for (const [userId] of before.userGeminiKeys) {
    if (!afterUserKeys.has(userId)) {
      deletedUserKeyIds.push(userId);
    }
  }
  pushBulkDeleteStatements(statements, 'user_gemini_keys', 'user_id', deletedUserKeyIds);
  for (const k of db.userGeminiKeys) {
    if (before.userGeminiKeys.get(k.userId) !== JSON.stringify(k)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO user_gemini_keys (user_id, encrypted_key_json, masked_hint, updated_at)
         VALUES (?, ?, ?, ?)`,
        params: [k.userId, JSON.stringify(k.encryptedKey), k.maskedHint, k.updatedAt],
      });
    }
  }

  // Posts diff
  const afterPosts = new Map(db.posts.map((p) => [p.id, p]));
  const deletedPostIds: string[] = [];
  for (const [id] of before.posts) {
    if (!afterPosts.has(id)) {
      deletedPostIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'posts', 'id', deletedPostIds);
  for (const p of db.posts) {
    if (before.posts.get(p.id) !== JSON.stringify(p)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO posts (id, user_id, topic, niche, custom_instruction, status, source_mode, schedule_id, sources_json, content_json, publish_results_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          p.id,
          p.userId,
          p.topic,
          p.niche,
          p.customInstruction ?? null,
          p.status,
          p.sourceMode,
          p.scheduleId ?? null,
          JSON.stringify(p.sources),
          JSON.stringify(p.content),
          JSON.stringify(p.publishResults),
          p.createdAt,
          p.updatedAt,
        ],
      });
    }
  }

  // Schedules diff
  const afterSchedules = new Map(db.schedules.map((s) => [s.id, s]));
  const deletedScheduleIds: string[] = [];
  for (const [id] of before.schedules) {
    if (!afterSchedules.has(id)) {
      deletedScheduleIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'schedules', 'id', deletedScheduleIds);
  for (const s of db.schedules) {
    if (before.schedules.get(s.id) !== JSON.stringify(s)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO schedules (id, user_id, name, niche, custom_keywords, rss_feed_url, custom_instruction, posts_per_day, target_platforms_json, all_connected_platforms, publish_blog_first, append_utm_tracking, auto_attach_free_image, trusted_sources_only, smart_link_url, smart_link_text, timezone, active_start_hour, active_end_hour, active, last_run_at, next_run_at, recent_topics_json, total_runs, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          s.id,
          s.userId,
          s.name,
          s.niche,
          s.customKeywords,
          s.rssFeedUrl ?? null,
          s.customInstruction ?? null,
          s.postsPerDay,
          JSON.stringify(s.targetPlatforms),
          s.allConnectedPlatforms ? 1 : 0,
          s.publishBlogFirst !== false ? 1 : 0,
          s.appendUtmTracking ? 1 : 0,
          s.autoAttachFreeImage !== false ? 1 : 0,
          s.trustedSourcesOnly !== false ? 1 : 0,
          s.smartLinkUrl ?? null,
          s.smartLinkText ?? null,
          s.timezone ?? null,
          typeof s.activeStartHour === 'number' ? s.activeStartHour : null,
          typeof s.activeEndHour === 'number' ? s.activeEndHour : null,
          s.active ? 1 : 0,
          s.lastRunAt,
          s.nextRunAt,
          JSON.stringify(s.recentTopics),
          s.totalRuns,
          s.createdAt,
        ],
      });
    }
  }

  // Logs diff (pack deletes + multi-row inserts up to 7 rows = 84 params < 100 D1 bind limit)
  const afterLogs = new Map(db.logs.map((l) => [l.id, l]));
  const deletedLogIds: string[] = [];
  for (const [id] of before.logs) {
    if (!afterLogs.has(id)) {
      deletedLogIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'logs', 'id', deletedLogIds);

  const changedLogs = db.logs.filter((l) => before.logs.get(l.id) !== JSON.stringify(l));
  const logChunkSize = 7;
  for (let i = 0; i < changedLogs.length; i += logChunkSize) {
    const chunk = changedLogs.slice(i, i + logChunkSize);
    const valuesSql = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params: Array<string | number | null> = [];
    for (const l of chunk) {
      params.push(
        l.id,
        l.userId,
        l.type,
        l.platform,
        l.postId ?? null,
        l.scheduleId ?? null,
        l.status,
        l.message,
        l.httpStatus ?? null,
        l.rateLimitRemaining ?? null,
        l.rateLimitResetAt ?? null,
        l.createdAt
      );
    }
    statements.push({
      sql: `INSERT OR REPLACE INTO logs (id, user_id, type, platform, post_id, schedule_id, status, message, http_status, rate_limit_remaining, rate_limit_reset_at, created_at)
       VALUES ${valuesSql}`,
      params,
    });
  }

  // Password resets diff
  const afterResets = new Map((db.passwordResets ?? []).map((r) => [r.id, r]));
  const deletedResetIds: string[] = [];
  for (const [id] of before.passwordResets) {
    if (!afterResets.has(id)) {
      deletedResetIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'password_resets', 'id', deletedResetIds);
  for (const r of db.passwordResets ?? []) {
    if (before.passwordResets.get(r.id) !== JSON.stringify(r)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO password_resets (id, user_id, email, code_hash, token_hash, expires_at, attempts, used_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          r.id,
          r.userId,
          r.email,
          r.codeHash,
          r.tokenHash,
          r.expiresAt,
          r.attempts,
          r.usedAt ?? null,
          r.createdAt,
        ],
      });
    }
  }

  // Messaging channels diff
  const afterChannels = new Map((db.messagingChannels ?? []).map((c) => [c.id, c]));
  const deletedChannelIds: string[] = [];
  for (const [id] of before.messagingChannels) {
    if (!afterChannels.has(id)) {
      deletedChannelIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'messaging_channels', 'id', deletedChannelIds);
  for (const c of db.messagingChannels ?? []) {
    if (before.messagingChannels.get(c.id) !== JSON.stringify(c)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO messaging_channels (id, user_id, platform, label, external_id, encrypted_credentials_json, masked_hint, verify_token_hash, enabled, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          c.id,
          c.userId,
          c.platform,
          c.label,
          c.externalId,
          JSON.stringify(c.encryptedCredentials),
          c.maskedHint,
          c.verifyTokenHash ?? null,
          c.enabled ? 1 : 0,
          c.updatedAt,
        ],
      });
    }
  }

  // Inbox conversations diff
  const afterConvs = new Map((db.inboxConversations ?? []).map((c) => [c.id, c]));
  const deletedConvIds: string[] = [];
  for (const [id] of before.inboxConversations) {
    if (!afterConvs.has(id)) {
      deletedConvIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'inbox_conversations', 'id', deletedConvIds);
  for (const c of db.inboxConversations ?? []) {
    if (before.inboxConversations.get(c.id) !== JSON.stringify(c)) {
      const metaJson = JSON.stringify({
        avatarUrl: c.avatarUrl ?? null,
        priority: c.priority ?? 'normal',
        assignedTo: c.assignedTo ?? null,
        tags: c.tags ?? [],
        internalNotes: c.internalNotes ?? [],
        lastInboundAt: c.lastInboundAt ?? null,
        lastDirection: c.lastDirection,
      });
      statements.push({
        sql: `INSERT OR REPLACE INTO inbox_conversations (id, user_id, channel_id, platform, external_user_id, sender_name, sender_handle, status, unread_count, last_message_text, last_message_at, meta_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          c.id,
          c.userId,
          c.channelId,
          c.platform,
          c.externalUserId,
          c.senderName,
          c.senderHandle ?? null,
          c.status,
          c.unreadCount,
          c.lastMessageText,
          c.lastMessageAt,
          metaJson,
          c.createdAt,
          c.updatedAt,
        ],
      });
    }
  }

  // Inbox messages diff
  const afterMsgs = new Map((db.inboxMessages ?? []).map((m) => [m.id, m]));
  const deletedMsgIds: string[] = [];
  for (const [id] of before.inboxMessages) {
    if (!afterMsgs.has(id)) {
      deletedMsgIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'inbox_messages', 'id', deletedMsgIds);
  const changedMsgs = (db.inboxMessages ?? []).filter(
    (m) => before.inboxMessages.get(m.id) !== JSON.stringify(m)
  );
  const msgChunkSize = 7;
  for (let i = 0; i < changedMsgs.length; i += msgChunkSize) {
    const chunk = changedMsgs.slice(i, i + msgChunkSize);
    const valuesSql = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params: Array<string | number | null> = [];
    for (const m of chunk) {
      params.push(
        m.id,
        m.userId,
        m.conversationId,
        m.channelId,
        m.platform,
        m.direction,
        m.externalMessageId ?? null,
        m.text,
        m.deliveryStatus,
        m.errorMessage ?? null,
        m.attachment ? JSON.stringify({ attachment: m.attachment }) : null,
        m.createdAt
      );
    }
    statements.push({
      sql: `INSERT OR REPLACE INTO inbox_messages (id, user_id, conversation_id, channel_id, platform, direction, external_message_id, text, delivery_status, error_message, meta_json, created_at)
       VALUES ${valuesSql}`,
      params,
    });
  }

  // Saved replies diff
  const afterReplies = new Map((db.savedReplies ?? []).map((r) => [r.id, r]));
  const deletedReplyIds: string[] = [];
  for (const [id] of before.savedReplies) {
    if (!afterReplies.has(id)) {
      deletedReplyIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'saved_replies', 'id', deletedReplyIds);
  for (const r of db.savedReplies ?? []) {
    if (before.savedReplies.get(r.id) !== JSON.stringify(r)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO saved_replies (id, user_id, title, text, shortcut, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        params: [r.id, r.userId, r.title, r.text, r.shortcut ?? null, r.createdAt, r.updatedAt],
      });
    }
  }

  // Custom posts diff
  const afterCustomPosts = new Map((db.customPosts ?? []).map((p) => [p.id, p]));
  const deletedCustomPostIds: string[] = [];
  for (const [id] of before.customPosts) {
    if (!afterCustomPosts.has(id)) {
      deletedCustomPostIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'custom_posts', 'id', deletedCustomPostIds);
  for (const p of db.customPosts ?? []) {
    if (before.customPosts.get(p.id) !== JSON.stringify(p)) {
      const meta = {
        hashtags: p.hashtags,
        mentions: p.mentions,
        platformHashtags: p.platformHashtags ?? {},
        mediaUrls: p.mediaUrls ?? (p.mediaUrl ? [p.mediaUrl] : []),
        platformMediaUrls: p.platformMediaUrls ?? {},
        thumbnailUrl: p.thumbnailUrl,
        productLinkUrl: p.productLinkUrl,
        ctaText: p.ctaText,
        firstComment: p.firstComment,
        firstCommentResults: p.firstCommentResults ?? [],
        queueOrder: p.queueOrder ?? null,
        recurrence: p.recurrence ?? 'none',
        recurrenceEndAt: p.recurrenceEndAt ?? null,
        parentRecurringId: p.parentRecurringId ?? null,
      };
      statements.push({
        sql: `INSERT OR REPLACE INTO custom_posts (id, user_id, title, caption, platform_captions_json, media_type, media_url, link_url, target_connection_ids_json, status, scheduled_at, timezone, published_at, results_json, meta_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          p.id,
          p.userId,
          p.title ?? null,
          p.caption,
          JSON.stringify(p.platformCaptions ?? {}),
          p.mediaType,
          p.mediaUrl ?? null,
          p.linkUrl ?? null,
          JSON.stringify(p.targetConnectionIds ?? []),
          p.status,
          p.scheduledAt ?? null,
          p.timezone ?? null,
          p.publishedAt ?? null,
          JSON.stringify(p.results ?? []),
          JSON.stringify(meta),
          p.createdAt,
          p.updatedAt,
        ],
      });
    }
  }

  // SMM accounts diff
  const afterSmmAccounts = new Map((db.smmAccounts ?? []).map((a) => [a.id, a]));
  const deletedSmmAccountIds: string[] = [];
  for (const [id] of before.smmAccounts) {
    if (!afterSmmAccounts.has(id)) {
      deletedSmmAccountIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'smm_accounts', 'id', deletedSmmAccountIds);
  for (const a of db.smmAccounts ?? []) {
    if (before.smmAccounts.get(a.id) !== JSON.stringify(a)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO smm_accounts (id, user_id, platform, label, external_id, encrypted_credentials_json, masked_hint, enabled, is_active, health_status, token_status, token_expires_at, permission_status, permissions_json, profile_json, metrics_json, settings_json, last_synced_at, last_error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          a.id,
          a.userId,
          a.platform,
          a.label,
          a.externalId,
          JSON.stringify(a.encryptedCredentials),
          a.maskedHint,
          a.enabled ? 1 : 0,
          a.isActive ? 1 : 0,
          a.healthStatus,
          a.tokenStatus,
          a.tokenExpiresAt ?? null,
          a.permissionStatus,
          JSON.stringify(a.permissions ?? []),
          JSON.stringify(a.profile),
          JSON.stringify(a.metrics),
          JSON.stringify(a.settings),
          a.lastSyncedAt ?? null,
          a.lastError ?? null,
          a.createdAt,
          a.updatedAt,
        ],
      });
    }
  }

  // SMM comments diff
  const afterSmmComments = new Map((db.smmComments ?? []).map((c) => [c.id, c]));
  const deletedSmmCommentIds: string[] = [];
  for (const [id] of before.smmComments) {
    if (!afterSmmComments.has(id)) {
      deletedSmmCommentIds.push(id);
    }
  }
  pushBulkDeleteStatements(statements, 'smm_comments', 'id', deletedSmmCommentIds);
  const changedComments = (db.smmComments ?? []).filter(
    (c) => before.smmComments.get(c.id) !== JSON.stringify(c)
  );
  const commentChunkSize = 6;
  for (let i = 0; i < changedComments.length; i += commentChunkSize) {
    const chunk = changedComments.slice(i, i + commentChunkSize);
    const valuesSql = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params: Array<string | number | null> = [];
    for (const c of chunk) {
      const metaJson = JSON.stringify({
        isHidden: Boolean(c.isHidden),
        isLiked: Boolean(c.isLiked),
        isPinned: Boolean(c.isPinned),
        assignedTo: c.assignedTo ?? null,
        internalNotes: c.internalNotes ?? [],
        sentiment: c.sentiment ?? 'neutral',
        isSpam: Boolean(c.isSpam),
        spamReason: c.spamReason ?? null,
      });
      params.push(
        c.id,
        c.userId,
        c.accountId,
        c.platform,
        c.postExternalId,
        c.postTitle ?? null,
        c.externalCommentId,
        c.authorName,
        c.text,
        c.replied ? 1 : 0,
        c.replyCount,
        metaJson,
        c.commentedAt,
        c.syncedAt
      );
    }
    statements.push({
      sql: `INSERT OR REPLACE INTO smm_comments (id, user_id, account_id, platform, post_external_id, post_title, external_comment_id, author_name, text, replied, reply_count, meta_json, commented_at, synced_at)
       VALUES ${valuesSql}`,
      params,
    });
  }

  // Media folders diff
  const afterMediaFolders = new Map((db.mediaFolders ?? []).map((f) => [f.id, f]));
  const deletedFolderIds: string[] = [];
  for (const [id] of before.mediaFolders) {
    if (!afterMediaFolders.has(id)) deletedFolderIds.push(id);
  }
  pushBulkDeleteStatements(statements, 'media_folders', 'id', deletedFolderIds);
  for (const f of db.mediaFolders ?? []) {
    if (before.mediaFolders.get(f.id) !== JSON.stringify(f)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO media_folders (id, user_id, name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        params: [f.id, f.userId, f.name, f.createdAt, f.updatedAt],
      });
    }
  }

  // Media items diff
  const afterMediaItems = new Map((db.mediaItems ?? []).map((m) => [m.id, m]));
  const deletedMediaIds: string[] = [];
  for (const [id] of before.mediaItems) {
    if (!afterMediaItems.has(id)) deletedMediaIds.push(id);
  }
  pushBulkDeleteStatements(statements, 'media_items', 'id', deletedMediaIds);
  for (const m of db.mediaItems ?? []) {
    if (before.mediaItems.get(m.id) !== JSON.stringify(m)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO media_items (id, user_id, folder_id, name, url, file_type, mime_type, size_bytes, width, height, duration_seconds, fingerprint, is_favorite, is_product_image, product_link_url, sku, url_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          m.id,
          m.userId,
          m.folderId ?? null,
          m.name,
          m.url,
          m.fileType,
          m.mimeType ?? null,
          m.sizeBytes ?? null,
          m.width ?? null,
          m.height ?? null,
          m.durationSeconds ?? null,
          m.fingerprint ?? null,
          m.isFavorite ? 1 : 0,
          m.isProductImage ? 1 : 0,
          m.productLinkUrl ?? null,
          m.sku ?? null,
          m.urlStatus,
          m.createdAt,
          m.updatedAt,
        ],
      });
    }
  }

  // CRM customers diff
  const afterCrmCustomers = new Map((db.crmCustomers ?? []).map((c) => [c.id, c]));
  const deletedCustomerIds: string[] = [];
  for (const [id] of before.crmCustomers) {
    if (!afterCrmCustomers.has(id)) deletedCustomerIds.push(id);
  }
  pushBulkDeleteStatements(statements, 'crm_customers', 'id', deletedCustomerIds);
  for (const c of db.crmCustomers ?? []) {
    if (before.crmCustomers.get(c.id) !== JSON.stringify(c)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO crm_customers (id, user_id, name, avatar_url, platform, external_user_id, handle, phone, email, category, tags_json, notes_json, website_customer_id, website_customer_url, follow_up_at, follow_up_note, first_contact_at, last_contact_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          c.id,
          c.userId,
          c.name,
          c.avatarUrl ?? null,
          c.platform,
          c.externalUserId ?? null,
          c.handle ?? null,
          c.phone ?? null,
          c.email ?? null,
          c.category,
          JSON.stringify(c.tags ?? []),
          JSON.stringify(c.notes ?? []),
          c.websiteCustomerId ?? null,
          c.websiteCustomerUrl ?? null,
          c.followUpAt ?? null,
          c.followUpNote ?? null,
          c.firstContactAt,
          c.lastContactAt,
          c.createdAt,
          c.updatedAt,
        ],
      });
    }
  }

  // CRM orders diff
  const afterCrmOrders = new Map((db.crmOrders ?? []).map((o) => [o.id, o]));
  const deletedOrderIds: string[] = [];
  for (const [id] of before.crmOrders) {
    if (!afterCrmOrders.has(id)) deletedOrderIds.push(id);
  }
  pushBulkDeleteStatements(statements, 'crm_orders', 'id', deletedOrderIds);
  for (const o of db.crmOrders ?? []) {
    if (before.crmOrders.get(o.id) !== JSON.stringify(o)) {
      statements.push({
        sql: `INSERT OR REPLACE INTO crm_orders (id, user_id, customer_id, conversation_id, order_code, items_summary, product_url, amount, currency, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          o.id,
          o.userId,
          o.customerId,
          o.conversationId ?? null,
          o.orderCode,
          o.itemsSummary,
          o.productUrl ?? null,
          o.amount,
          o.currency,
          o.status,
          o.createdAt,
          o.updatedAt,
        ],
      });
    }
  }

  // Site config diff
  const afterConfig = JSON.stringify(db.siteConfig);
  if (afterConfig !== before.siteConfig) {
    statements.push({
      sql: `INSERT OR REPLACE INTO site_config (id, config_json, updated_at)
       VALUES (?, ?, ?)`,
      params: ['default', afterConfig, db.siteConfig.updatedAt || new Date().toISOString()],
    });
  }

  await d1Batch(statements);
  markD1SyncSuccess();
}

export async function saveDb(mutator?: (db: DatabaseSchema) => void): Promise<DatabaseSchema> {
  const executeSave = async (): Promise<DatabaseSchema> => {
    recentReadSnapshot = null;

    if (!isD1Configured()) {
      const nextDb = structuredClone(getMemoryDb());
      if (mutator) {
        mutator(nextDb);
      }
      memoryDb = nextDb;
      return structuredClone(nextDb);
    }

    let currentDb: DatabaseSchema;
    try {
      currentDb = await hydrateFromCloudflareD1();
    } catch (err) {
      markD1SyncError(err);
      throw err;
    }

    const before = buildRowMaps(currentDb);
    const nextDb = structuredClone(currentDb);

    if (mutator) {
      mutator(nextDb);
    }

    try {
      await persistDiffToD1(before, nextDb);
      recentReadSnapshot = { db: structuredClone(nextDb), hydratedAt: Date.now() };
    } catch (err) {
      recentReadSnapshot = null;
      markD1SyncError(err);
      throw err;
    }

    return nextDb;
  };

  if (isCloudflareWorkerRuntime()) {
    return executeSave();
  }

  const op = writeChain.catch(() => {}).then(executeSave);

  writeChain = op.then(
    () => undefined,
    () => undefined
  );

  return op;
}

export async function updateConnectionCredentialsFast(
  connectionId: string,
  encryptedCredentials: EncryptedPayload,
  updatedAt: string
): Promise<void> {
  if (!isD1Configured()) {
    const db = getMemoryDb();
    const target = db.connections.find((c) => c.id === connectionId);
    if (target) {
      target.encryptedCredentials = encryptedCredentials;
      target.updatedAt = updatedAt;
    }
    return;
  }

  await ensureD1Schema();
  await d1Query(
    `UPDATE connections
     SET encrypted_credentials_json = ?, updated_at = ?
     WHERE id = ?`,
    [JSON.stringify(encryptedCredentials), updatedAt, connectionId]
  );

  if (recentReadSnapshot) {
    const cached = recentReadSnapshot.db.connections.find((c) => c.id === connectionId);
    if (cached) {
      cached.encryptedCredentials = structuredClone(encryptedCredentials);
      cached.updatedAt = updatedAt;
    }
  }
  markD1SyncSuccess();
}

export function appendLog(
  db: DatabaseSchema,
  entry: Omit<ActivityLog, 'id' | 'createdAt'>
): ActivityLog {
  const log: ActivityLog = {
    ...entry,
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  db.logs.unshift(log);
  if (db.logs.length > 500) {
    db.logs = db.logs.slice(0, 500);
  }
  return log;
}

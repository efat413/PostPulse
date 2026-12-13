export type PlatformId =
  | 'blogger'
  | 'bluesky'
  | 'facebook'
  | 'instagram'
  | 'x'
  | 'linkedin'
  | 'threads'
  | 'mastodon'
  | 'telegram'
  | 'wordpress';

export type PostStatus = 'draft' | 'published' | 'partial' | 'failed';
export type UserApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role?: 'member' | 'admin';
  approvalStatus: UserApprovalStatus;
  isGuest?: boolean;
  createdAt: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface FreeImageCandidate {
  url: string;
  source: 'Wikimedia Commons' | 'Openverse' | 'Pexels' | 'Pixabay';
  license: string;
  title: string;
  attribution?: string;
}

export interface GeneratedContentBundle {
  seoTitle: string;
  seoSlug: string;
  metaDescription: string;
  bloggerArticleText: string;
  bloggerTags: string[];
  blueskyPost: string;
  facebookPost: string;
  instagramCaption: string;
  xPost: string;
  xThread: string[];
  linkedinPost: string;
  threadsPost: string;
  mastodonPost?: string;
  telegramPost?: string;
  socialTeaser?: string;
  researchSummary: string;
  imagePrompt?: string;
  imageSearchQuery?: string;
  imageUrl?: string;
  imageSource?: string;
  imageLicense?: string;
  imageAttribution?: string;
  blogPostUrl?: string;
  smartLinkUrl?: string;
  smartLinkText?: string;
}

export interface PlatformPublishResult {
  platform: PlatformId;
  accountId?: string;
  accountLabel?: string;
  status: 'success' | 'failed' | 'skipped' | 'rate_limited';
  remoteId?: string;
  remoteUrl?: string;
  message: string;
  httpStatus?: number;
  failoverAttempts?: number;
  publishedAt: string;
}

export interface RemoteDeletePlatformResult {
  platform: PlatformId;
  accountId?: string;
  accountLabel?: string;
  status: 'deleted' | 'already_deleted' | 'failed' | 'unsupported' | 'skipped';
  httpStatus?: number;
  message: string;
}

export interface PostRecord {
  id: string;
  userId: string;
  topic: string;
  niche: string;
  customInstruction?: string;
  status: PostStatus;
  sourceMode: 'manual' | 'scheduled';
  scheduleId?: string;
  sources: GroundingSource[];
  content: GeneratedContentBundle;
  publishResults: PlatformPublishResult[];
  createdAt: string;
  updatedAt: string;
}

export interface ConnectionSummary {
  id: string;
  platform: PlatformId;
  accountLabel: string;
  priority: number;
  enabled: boolean;
  hasCredentials: boolean;
  maskedHint: string;
  decryptionAvailable: boolean;
  metadata: Record<string, string>;
  updatedAt: string;
}

export interface AutomationSchedule {
  id: string;
  userId: string;
  name: string;
  niche: string;
  customKeywords: string;
  rssFeedUrl?: string;
  customInstruction?: string;
  postsPerDay: number;
  targetPlatforms: PlatformId[];
  allConnectedPlatforms?: boolean;
  publishBlogFirst?: boolean;
  appendUtmTracking?: boolean;
  autoAttachFreeImage?: boolean;
  trustedSourcesOnly?: boolean;
  smartLinkUrl?: string;
  smartLinkText?: string;
  timezone?: string;
  activeStartHour?: number | null;
  activeEndHour?: number | null;
  active: boolean;
  lastRunAt: string | null;
  nextRunAt: string;
  recentTopics: string[];
  totalRuns: number;
  createdAt: string;
}

export interface ScheduleRunProgress {
  scheduleId: string;
  userId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  percent: number;
  stepIndex: number;
  totalSteps: number;
  stageLabel: string;
  detail?: string;
  topic?: string;
  startedAt: string;
  updatedAt: string;
  error?: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  type: 'research' | 'publish' | 'scheduler' | 'connection' | 'rate_limit' | 'failover';
  platform: PlatformId | 'gemini' | 'system';
  postId?: string;
  scheduleId?: string;
  status: 'success' | 'warning' | 'error';
  message: string;
  httpStatus?: number;
  rateLimitRemaining?: number;
  rateLimitResetAt?: string;
  createdAt: string;
}

export interface SiteFeatureCard {
  kicker: string;
  title: string;
  description: string;
  footer: string;
}

export interface SiteWorkflowStep {
  stepLabel: string;
  title: string;
  description: string;
}

export interface SiteFaqItem {
  question: string;
  answer: string;
}

export interface SiteConfig {
  appName: string;
  navFeaturesLabel: string;
  navWorkflowLabel: string;
  navChannelsLabel: string;
  navArchitectureLabel: string;
  loginButtonLabel: string;
  heroKicker: string;
  heroHeadline: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroHighlights: string[];
  featuresKicker: string;
  featuresHeading: string;
  featureCards: SiteFeatureCard[];
  workflowKicker: string;
  workflowHeading: string;
  workflowSteps: SiteWorkflowStep[];
  channelsKicker: string;
  channelsHeading: string;
  architectureKicker: string;
  architectureHeading: string;
  architectureDescription: string;
  faqKicker: string;
  faqHeading: string;
  faqItems: SiteFaqItem[];
  footerTagline: string;
  copyrightText: string;
  supportLabel: string;
  supportEmail: string;
  supportUrl: string;
  supportHours: string;
  supportContent: string;
  privacyPolicyLabel: string;
  privacyPolicyContent: string;
  termsLabel: string;
  termsContent: string;
  siteIconDataUrl: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  canonicalUrl: string;
  googleSiteVerification: string;
  bingSiteVerification: string;
  robotsIndex: boolean;
  niches: string[];
  updatedAt: string;
}

export interface ConnectionPingResult {
  ok: boolean;
  platform: PlatformId;
  accountId?: string;
  accountLabel?: string;
  httpStatus?: number;
  latencyMs: number;
  remoteIdentity?: string;
  message: string;
  checkedAt: string;
}

export interface SystemKeyPingItem {
  id: string;
  service: 'gemini' | 'd1' | 'pexels' | 'pixabay';
  label: string;
  configured: boolean;
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  message: string;
  checkedAt: string;
}

export interface UserGeminiKeyStatus {
  hasKey: boolean;
  apiKey: string | null;
  maskedHint: string | null;
  decryptionAvailable: boolean;
  updatedAt: string | null;
  serverKeysConfigured: number;
}

export interface UserGeminiKeyPingResult {
  slot: number;
  ok: boolean;
  latencyMs: number;
  message: string;
  checkedAt: string;
}

export interface AdminBackendOverview {
  adminEmail: string;
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
    passwordHashing: string;
    sessionSigning: string;
    cronIntervalSeconds: number;
    geminiKeySlotsConfigured: number;
    database: {
      configured: boolean;
      connected: boolean;
      mode: 'cloudflare-d1' | 'unconfigured';
      transport?: 'binding' | 'http-api' | 'none';
      databaseName: string | null;
      databaseIdHint: string | null;
      lastSyncedAt: string | null;
      lastError: string | null;
    };
    envStatus: {
      geminiApiKey: boolean;
      geminiKeySlots: number;
      pixabayApiKeyConfigured?: boolean;
      pexelsApiKeyConfigured?: boolean;
      googleOAuthConfigured?: boolean;
      emailResetConfigured?: boolean;
      encryptionKeyMode: 'env' | 'ephemeral-memory';
      sessionSecretMode: 'env' | 'ephemeral-memory';
      cronSecretConfigured: boolean;
      adminPasscodeMode: 'env' | 'database';
    };
  };
  counts: {
    users: number;
    pendingUsers: number;
    connections: number;
    posts: number;
    schedules: number;
    logs: number;
  };
  tables: {
    users: Array<{
      id: string;
      email: string;
      displayName: string;
      role?: 'member' | 'admin';
      approvalStatus: UserApprovalStatus;
      isGuest: boolean;
      createdAt: string;
    }>;
    connections: Array<{
      id: string;
      userId: string;
      platform: PlatformId;
      accountLabel: string;
      priority: number;
      enabled: boolean;
      maskedHint: string;
      updatedAt: string;
    }>;
    posts: Array<{
      id: string;
      userId: string;
      topic: string;
      niche: string;
      status: PostStatus;
      sourceMode: 'manual' | 'scheduled';
      sourcesCount: number;
      createdAt: string;
      publishedChannels?: Array<{
        platform: PlatformId;
        accountLabel?: string;
        remoteUrl?: string;
        hasRemoteId: boolean;
      }>;
    }>;
    schedules: Array<{
      id: string;
      userId: string;
      name: string;
      niche: string;
      postsPerDay: number;
      targetPlatforms: PlatformId[];
      active: boolean;
      totalRuns: number;
      nextRunAt: string;
    }>;
    logs: ActivityLog[];
  };
  routes: Array<{
    method: string;
    path: string;
    auth: string;
    purpose: string;
  }>;
  siteConfig: SiteConfig;
}

export const ALL_PLATFORMS: PlatformId[] = [
  'blogger',
  'instagram',
  'bluesky',
  'facebook',
  'x',
  'linkedin',
  'threads',
  'mastodon',
  'telegram',
  'wordpress',
];

export const PREDEFINED_NICHES = [
  'US & Global Breaking News',
  'US News & Politics',
  'World & Geopolitics',
  'US Markets & Economy',
  'Global Business & Startups',
  'AI & Technology',
  'Tech & Gadgets',
  'Cybersecurity',
  'Crypto & Web3',
  'Science & Space',
  'Climate & Energy',
  'US & Global Sports',
  'Health & Wellness',
  'Fitness & Nutrition',
  'Hollywood & Entertainment',
  'Music & Pop Culture',
  'Gaming & Esports',
  'Automotive & EVs',
  'US Real Estate & Housing',
  'Travel & Hospitality',
  'Food & Culture',
  'Careers & Education',
  'Digital Marketing & SEO',
  'E-Commerce & Retail',
] as const;

export const PLATFORM_META: Record<
  PlatformId,
  {
    name: string;
    shortName: string;
    specLabel: string;
    description: string;
    maxChars?: number;
    credentialFields: { key: string; label: string; placeholder: string; secret?: boolean }[];
  }
> = {
  blogger: {
    name: 'Google Blogger',
    shortName: 'Blogger',
    specLabel: 'OAuth 2.0 · Blogger API v3',
    description: 'Publishes full-length SEO articles with headings, tags, and verified citations.',
    credentialFields: [
      { key: 'blogId', label: 'Blog ID', placeholder: 'e.g. 84729103847291' },
      { key: 'accessToken', label: 'OAuth 2.0 Access Token', placeholder: 'ya29.a0...', secret: true },
    ],
  },
  instagram: {
    name: 'Instagram Business',
    shortName: 'Instagram',
    specLabel: 'Graph API v21 · Media + Caption',
    description: 'Publishes image + caption carousels or single posts to Instagram Professional accounts.',
    maxChars: 2200,
    credentialFields: [
      { key: 'igUserId', label: 'Instagram Account ID', placeholder: 'e.g. 17841405793187218' },
      { key: 'defaultImageUrl', label: 'Default HTTPS Cover Image URL', placeholder: 'https://yourdomain.com/cover.jpg' },
      { key: 'accessToken', label: 'Meta Graph Access Token', placeholder: 'EAA...', secret: true },
    ],
  },
  bluesky: {
    name: 'Bluesky (AT Protocol)',
    shortName: 'Bluesky',
    specLabel: 'App Password · ATProto',
    description: 'Creates crisp 300-character updates with topical hashtags via AT Protocol.',
    maxChars: 300,
    credentialFields: [
      { key: 'handle', label: 'Bluesky Handle', placeholder: 'yourname.bsky.social' },
      { key: 'appPassword', label: 'App Password', placeholder: 'xxxx-xxxx-xxxx-xxxx', secret: true },
    ],
  },
  facebook: {
    name: 'Facebook Page',
    shortName: 'Facebook',
    specLabel: 'Page Token · Graph API v21',
    description: 'Publishes conversational Page posts tailored for discussion and link sharing.',
    credentialFields: [
      { key: 'pageId', label: 'Page ID', placeholder: 'e.g. 104928174920' },
      { key: 'pageAccessToken', label: 'Page Access Token', placeholder: 'EAA...', secret: true },
    ],
  },
  x: {
    name: 'X (Twitter)',
    shortName: 'X',
    specLabel: 'OAuth 2.0 · X API v2',
    description: 'Dispatches punchy 280-character posts or chained 3-part threads.',
    maxChars: 280,
    credentialFields: [
      { key: 'handle', label: 'Account Handle', placeholder: '@yourhandle' },
      { key: 'accessToken', label: 'OAuth 2.0 User Access Token', placeholder: 'Bearer user token...', secret: true },
    ],
  },
  linkedin: {
    name: 'LinkedIn',
    shortName: 'LinkedIn',
    specLabel: 'OAuth 2.0 · Posts REST API',
    description: 'Publishes executive commentary and industry takeaways to LinkedIn profiles or pages.',
    maxChars: 3000,
    credentialFields: [
      { key: 'authorUrn', label: 'Author URN', placeholder: 'urn:li:person:... or urn:li:organization:...' },
      { key: 'accessToken', label: 'OAuth 2.0 Access Token', placeholder: 'AQV...', secret: true },
    ],
  },
  threads: {
    name: 'Meta Threads',
    shortName: 'Threads',
    specLabel: 'Threads API v1.0',
    description: 'Publishes conversational 500-character updates to your Meta Threads profile.',
    maxChars: 500,
    credentialFields: [
      { key: 'threadsUserId', label: 'Threads User ID', placeholder: 'e.g. 74920184729' },
      { key: 'accessToken', label: 'Threads Access Token', placeholder: 'THQ...', secret: true },
    ],
  },
  mastodon: {
    name: 'Mastodon',
    shortName: 'Mastodon',
    specLabel: 'OAuth Bearer · Statuses API',
    description: 'Posts updates to any public Mastodon instance with automatic character checks.',
    maxChars: 500,
    credentialFields: [
      { key: 'instanceUrl', label: 'Instance HTTPS URL', placeholder: 'https://mastodon.social' },
      { key: 'accessToken', label: 'Application Access Token', placeholder: 'Token...', secret: true },
    ],
  },
  telegram: {
    name: 'Telegram Channel',
    shortName: 'Telegram',
    specLabel: 'Bot API · sendMessage',
    description: 'Broadcasts formatted news alerts directly to public or private Telegram channels.',
    credentialFields: [
      { key: 'chatId', label: 'Channel @username or Chat ID', placeholder: '@yourchannel or -100123456789' },
      { key: 'botToken', label: 'Bot Token', placeholder: '123456:ABC-DEF...', secret: true },
    ],
  },
  wordpress: {
    name: 'WordPress',
    shortName: 'WordPress',
    specLabel: 'WP REST API v2 · Application Passwords',
    description: 'Publishes long-form articles directly to self-hosted WordPress sites.',
    credentialFields: [
      { key: 'siteUrl', label: 'WordPress HTTPS URL', placeholder: 'https://yourblog.com' },
      { key: 'username', label: 'Username', placeholder: 'editor' },
      { key: 'appPassword', label: 'Application Password', placeholder: 'xxxx xxxx xxxx xxxx', secret: true },
    ],
  },
};

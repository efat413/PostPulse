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

export type IntegrationKeyName =
  | 'META_APP_SECRET'
  | 'META_WEBHOOK_VERIFY_TOKEN'
  | 'PIXABAY_API_KEY'
  | 'PEXELS_API_KEY'
  | 'RESEND_API_KEY'
  | 'RESEND_FROM_EMAIL';

export interface IntegrationKeyMeta {
  keyName: IntegrationKeyName;
  label: string;
  description: string;
  placeholder: string;
  isEmail: boolean;
  configured: boolean;
  source: 'database' | 'env' | 'unset';
  maskedHint: string | null;
  decryptionAvailable: boolean;
  updatedAt: string | null;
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

export type InboxPlatform = 'whatsapp' | 'facebook' | 'instagram' | 'telegram' | 'tiktok';
export type InboxSupportedPlatform = Exclude<InboxPlatform, 'tiktok'>;
export type InboxConversationStatus = 'open' | 'pending' | 'resolved' | 'archived';
export type InboxPriority = 'low' | 'normal' | 'high' | 'urgent';
export type InboxMessageDirection = 'inbound' | 'outbound';
export type InboxDeliveryStatus = 'received' | 'sent' | 'failed';
export type InboxAttachmentType = 'image' | 'video' | 'file';

export interface InboxAttachment {
  type: InboxAttachmentType;
  url: string;
  label?: string;
}

export interface InboxInternalNote {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

export type ReplyTemplateCategory =
  | 'price_inquiry'
  | 'delivery_charge'
  | 'order_confirmation'
  | 'payment'
  | 'tracking'
  | 'product_info'
  | 'return_policy'
  | 'complaint'
  | 'custom';

export interface SavedReplyRecord {
  id: string;
  title: string;
  text: string;
  shortcut?: string;
  category?: ReplyTemplateCategory;
  isFavorite?: boolean;
  variables?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MessagingChannelSummary {
  id: string;
  platform: InboxSupportedPlatform;
  label: string;
  externalId: string;
  maskedHint: string;
  hasVerifyToken: boolean;
  enabled: boolean;
  decryptionAvailable: boolean;
  updatedAt: string;
}

export interface InboxConversation {
  id: string;
  channelId: string;
  channelLabel?: string;
  platform: InboxSupportedPlatform;
  externalUserId: string;
  senderName: string;
  senderHandle?: string;
  avatarUrl?: string | null;
  status: InboxConversationStatus;
  priority?: InboxPriority;
  assignedTo?: string | null;
  tags?: string[];
  internalNotes?: InboxInternalNote[];
  unreadCount: number;
  lastMessageText: string;
  lastMessageAt: string;
  lastInboundAt?: string | null;
  lastDirection?: InboxMessageDirection;
  messageCount?: number;
  aiAgentPaused?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InboxMessage {
  id: string;
  conversationId: string;
  channelId: string;
  platform: InboxSupportedPlatform;
  direction: InboxMessageDirection;
  externalMessageId?: string;
  text: string;
  attachment?: InboxAttachment;
  deliveryStatus: InboxDeliveryStatus;
  errorMessage?: string;
  sentByAiAgent?: boolean;
  matchedProductId?: string | null;
  orderId?: string | null;
  createdAt: string;
}

export interface InboxOverview {
  channels: MessagingChannelSummary[];
  conversations: InboxConversation[];
  savedReplies: SavedReplyRecord[];
  staffOptions: string[];
  totalUnread: number;
  openCount: number;
  unrepliedCount: number;
  metaWebhookUrl: string;
  telegramWebhookBaseUrl: string;
  metaAppSecretConfigured: boolean;
  metaVerifyTokenEnvConfigured: boolean;
}

export const INBOX_PLATFORM_CAPABILITIES: Record<
  InboxSupportedPlatform,
  {
    image: boolean;
    video: boolean;
    file: boolean;
    windowHours: number | null;
    windowNote: string;
  }
> = {
  whatsapp: {
    image: true,
    video: true,
    file: true,
    windowHours: 24,
    windowNote: 'Meta 24-hour customer service window applies after the last inbound message.',
  },
  facebook: {
    image: true,
    video: true,
    file: true,
    windowHours: 24,
    windowNote: 'Meta 24-hour standard messaging window applies after the last inbound message.',
  },
  instagram: {
    image: true,
    video: false,
    file: false,
    windowHours: 24,
    windowNote: 'Instagram Messaging API supports image attachments only within the 24-hour window.',
  },
  telegram: {
    image: true,
    video: true,
    file: true,
    windowHours: null,
    windowNote: 'Telegram Bot API supports image, video, and document attachments with no 24-hour window limit.',
  },
};

export interface InboxChannelPingResult {
  ok: boolean;
  platform: InboxSupportedPlatform;
  httpStatus?: number;
  latencyMs: number;
  remoteIdentity?: string;
  message: string;
  checkedAt: string;
}

export const INBOX_PLATFORMS: InboxSupportedPlatform[] = [
  'whatsapp',
  'facebook',
  'instagram',
  'telegram',
];

export const INBOX_PLATFORM_META: Record<
  InboxPlatform,
  {
    name: string;
    shortName: string;
    badge: string;
    apiLabel: string;
    description: string;
    supported: boolean;
    externalIdLabel?: string;
    externalIdPlaceholder?: string;
    credentialFields: { key: string; label: string; placeholder: string; secret?: boolean }[];
  }
> = {
  whatsapp: {
    name: 'WhatsApp Business',
    shortName: 'WhatsApp',
    badge: 'WA',
    apiLabel: 'Cloud API v21 · Webhook',
    description: 'Receive and reply to customer WhatsApp messages via Meta Cloud API.',
    supported: true,
    externalIdLabel: 'Phone Number ID',
    externalIdPlaceholder: 'e.g. 109482736451234',
    credentialFields: [
      { key: 'phoneNumberId', label: 'Phone Number ID', placeholder: 'e.g. 109482736451234' },
      { key: 'accessToken', label: 'Permanent Access Token', placeholder: 'EAA...', secret: true },
      { key: 'verifyToken', label: 'Webhook Verify Token (optional)', placeholder: 'Custom secret phrase', secret: true },
    ],
  },
  facebook: {
    name: 'Facebook Messenger',
    shortName: 'Facebook',
    badge: 'FB',
    apiLabel: 'Graph API v21 · Page Messaging',
    description: 'Read and reply to Facebook Page inbox messages directly inside this dashboard.',
    supported: true,
    externalIdLabel: 'Facebook Page ID',
    externalIdPlaceholder: 'e.g. 104928174920',
    credentialFields: [
      { key: 'pageId', label: 'Page ID', placeholder: 'e.g. 104928174920' },
      { key: 'pageAccessToken', label: 'Page Access Token', placeholder: 'EAA...', secret: true },
      { key: 'verifyToken', label: 'Webhook Verify Token (optional)', placeholder: 'Custom secret phrase', secret: true },
    ],
  },
  instagram: {
    name: 'Instagram Direct',
    shortName: 'Instagram',
    badge: 'IG',
    apiLabel: 'Instagram Messaging API v21',
    description: 'Handle Business/Creator Instagram DMs with full two-way replies.',
    supported: true,
    externalIdLabel: 'Instagram Account ID',
    externalIdPlaceholder: 'e.g. 17841405793187218',
    credentialFields: [
      { key: 'igUserId', label: 'Instagram Account ID', placeholder: 'e.g. 17841405793187218' },
      { key: 'accessToken', label: 'Meta Graph Access Token', placeholder: 'EAA...', secret: true },
      { key: 'verifyToken', label: 'Webhook Verify Token (optional)', placeholder: 'Custom secret phrase', secret: true },
    ],
  },
  telegram: {
    name: 'Telegram Bot',
    shortName: 'Telegram',
    badge: 'TG',
    apiLabel: 'Bot API · Webhook or Sync',
    description: 'Connect any Telegram bot to read incoming DMs and reply instantly (works with or without webhook).',
    supported: true,
    externalIdLabel: 'Bot Username (optional)',
    externalIdPlaceholder: '@mybusinessbot',
    credentialFields: [
      { key: 'botUsername', label: 'Bot @username (optional)', placeholder: '@mybusinessbot' },
      { key: 'botToken', label: 'Bot Token', placeholder: '123456:ABC-DEF...', secret: true },
      { key: 'verifyToken', label: 'Webhook Secret Token (optional)', placeholder: 'Custom secret token', secret: true },
    ],
  },
  tiktok: {
    name: 'TikTok Business DM',
    shortName: 'TikTok',
    badge: 'TT',
    apiLabel: 'Partner Approval Required',
    description: 'TikTok restricts its official Direct Message API to approved partners and selected regions.',
    supported: false,
    credentialFields: [],
  },
};

export type CustomPostMediaType = 'none' | 'image' | 'carousel' | 'video';
export type CustomPostStatus =
  | 'draft'
  | 'queued'
  | 'scheduled'
  | 'published'
  | 'partial'
  | 'failed'
  | 'cancelled';

export interface CustomPostTargetResult {
  connectionId: string;
  platform: PlatformId;
  accountLabel: string;
  status: 'success' | 'failed' | 'skipped' | 'rate_limited';
  remoteId?: string;
  remoteUrl?: string;
  message: string;
  publishedAt: string;
}

export interface CustomPostFirstCommentResult {
  connectionId: string;
  platform: PlatformId;
  accountLabel: string;
  status: 'success' | 'failed' | 'unsupported';
  remoteId?: string;
  message: string;
  createdAt: string;
}

export type CustomPostRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface CustomPostRecord {
  id: string;
  userId: string;
  title?: string;
  caption: string;
  platformCaptions?: Partial<Record<PlatformId, string>>;
  hashtags?: string;
  mentions?: string;
  platformHashtags?: Partial<Record<PlatformId, string>>;
  mediaType: CustomPostMediaType;
  mediaUrl?: string;
  mediaUrls?: string[];
  platformMediaUrls?: Partial<Record<PlatformId, string[]>>;
  thumbnailUrl?: string;
  linkUrl?: string;
  productLinkUrl?: string;
  ctaText?: string;
  firstComment?: string;
  firstCommentResults?: CustomPostFirstCommentResult[];
  queueOrder?: number | null;
  recurrence?: CustomPostRecurrence;
  recurrenceEndAt?: string | null;
  parentRecurringId?: string | null;
  targetConnectionIds: string[];
  status: CustomPostStatus;
  scheduledAt: string | null;
  timezone?: string;
  publishedAt: string | null;
  results: CustomPostTargetResult[];
  createdAt: string;
  updatedAt: string;
}

export interface CalendarQueueSettings {
  paused: boolean;
  defaultTimezone: string;
  updatedAt: string;
}

export interface ScheduleConflict {
  postIdA: string;
  postIdB: string;
  sharedConnectionIds: string[];
  minutesApart: number;
}

// --- SMM Platform: Part 01 (Social Dashboard) & Part 02 (Social Account Management) ---
export type SmmPlatformId =
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'whatsapp'
  | 'linkedin'
  | 'pinterest'
  | 'x';

export type SmmDashboardRange = 'daily' | 'weekly' | 'monthly';

export type SmmAccountHealthStatus =
  | 'healthy'
  | 'expiring'
  | 'error'
  | 'disconnected'
  | 'unverified';

export type SmmTokenStatus =
  | 'valid'
  | 'expiring_soon'
  | 'expired'
  | 'invalid'
  | 'unknown';

export type SmmPermissionStatus = 'granted' | 'partial' | 'missing' | 'unknown';

export interface SmmAccountProfile {
  displayName: string | null;
  username: string | null;
  externalId: string;
  avatarUrl: string | null;
  profileUrl: string | null;
  category?: string | null;
}

export interface SmmAccountSettings {
  defaultTimezone: string;
  autoSyncEnabled: boolean;
  notifyOnTokenExpiry: boolean;
  defaultVisibility: 'public' | 'unlisted' | 'private';
  notes: string;
}

export interface SmmAccountMetrics {
  followers: number | null;
  reach: number | null;
  impressions: number | null;
  engagement: number | null;
  mediaCount: number | null;
  commentsSynced: boolean;
  insightsAvailable: boolean;
  metricsNote: string | null;
}

export interface SmmSocialAccountSummary {
  id: string;
  platform: SmmPlatformId;
  label: string;
  externalId: string;
  maskedHint: string;
  hasCredentials: boolean;
  decryptionAvailable: boolean;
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

export type SmmCommentSentiment = 'positive' | 'neutral' | 'negative';

export interface SmmCommentRecord {
  id: string;
  accountId: string;
  platform: SmmPlatformId;
  postExternalId: string;
  postTitle: string | null;
  externalCommentId: string;
  authorName: string;
  text: string;
  replied: boolean;
  replyCount: number;
  isHidden?: boolean;
  isLiked?: boolean;
  isPinned?: boolean;
  assignedTo?: string | null;
  internalNotes?: InboxInternalNote[];
  sentiment?: SmmCommentSentiment;
  isSpam?: boolean;
  spamReason?: string | null;
  commentedAt: string;
  syncedAt: string;
}

export interface SmmCommentCapability {
  sync: boolean;
  reply: boolean;
  like: boolean;
  hide: boolean;
  delete: boolean;
  pin: boolean;
  reason?: string;
}

export const SMM_COMMENT_CAPABILITIES: Partial<Record<SmmPlatformId, SmmCommentCapability>> = {
  facebook: {
    sync: true,
    reply: true,
    like: true,
    hide: true,
    delete: true,
    pin: false,
    reason: 'Meta Graph API does not support pinning comments remotely.',
  },
  instagram: {
    sync: true,
    reply: true,
    like: false,
    hide: true,
    delete: true,
    pin: false,
    reason: 'Instagram Graph API supports reply, hide/unhide, and delete only (no like or pin endpoint).',
  },
  youtube: {
    sync: true,
    reply: true,
    like: false,
    hide: true,
    delete: true,
    pin: false,
    reason: 'YouTube Data API v3 supports reply, hold/publish moderation, and delete only (no like or pin endpoint).',
  },
  tiktok: {
    sync: false,
    reply: false,
    like: false,
    hide: false,
    delete: false,
    pin: false,
    reason: 'TikTok standard Open API does not expose comment management endpoints (partner approval required).',
  },
};

export interface SmmPlatformStat {
  platform: SmmPlatformId;
  connectedAccounts: number;
  healthyAccounts: number;
  followers: number | null;
  messages: number;
  unreadMessages: number;
  comments: number | null;
  unrepliedComments: number | null;
  scheduledPosts: number;
  publishedPosts: number;
  failedPosts: number;
  reach: number | null;
  impressions: number | null;
  engagement: number | null;
}

export interface SmmDashboardOverview {
  range: SmmDashboardRange;
  selectedAccountId: string | null;
  generatedAt: string;
  summary: {
    totalConnectedAccounts: number;
    totalFollowers: number | null;
    totalMessages: number;
    unreadMessages: number;
    unrepliedMessages: number;
    totalComments: number | null;
    unrepliedComments: number | null;
    scheduledPosts: number;
    publishedPosts: number;
    failedPosts: number;
    totalReach: number | null;
    totalImpressions: number | null;
    totalEngagement: number | null;
  };
  platformStats: SmmPlatformStat[];
  accounts: SmmSocialAccountSummary[];
  tokenAlerts: Array<{
    accountId: string;
    platform: SmmPlatformId;
    label: string;
    tokenStatus: SmmTokenStatus;
    tokenExpiresAt: string | null;
    message: string;
  }>;
  recentActivities: ActivityLog[];
  recentMessages: InboxConversation[];
  recentComments: SmmCommentRecord[];
  upcomingScheduledPosts: CustomPostRecord[];
  commentsAvailable: boolean;
}

export interface SmmPlatformCredentialField {
  key: string;
  label: string;
  placeholder: string;
  secret?: boolean;
  required?: boolean;
  helper?: string;
}

export const SMM_PLATFORMS: SmmPlatformId[] = [
  'facebook',
  'instagram',
  'tiktok',
  'youtube',
  'whatsapp',
  'linkedin',
  'pinterest',
  'x',
];

export const SMM_PLATFORM_META: Record<
  SmmPlatformId,
  {
    name: string;
    shortName: string;
    badge: string;
    apiLabel: string;
    description: string;
    officialAuthNote: string;
    credentialFields: SmmPlatformCredentialField[];
  }
> = {
  facebook: {
    name: 'Facebook Page',
    shortName: 'Facebook',
    badge: 'FB',
    apiLabel: 'Meta Graph API v21 · Official Page Token',
    description: 'Connect an authorized Facebook Page (never a personal profile) for insights, posts, and comments.',
    officialAuthNote: 'Requires a Page Access Token with pages_show_list, pages_read_engagement, and pages_manage_posts permissions.',
    credentialFields: [
      { key: 'pageId', label: 'Facebook Page ID', placeholder: 'e.g. 104928174920', required: true },
      { key: 'pageAccessToken', label: 'Page Access Token (OAuth)', placeholder: 'EAA...', secret: true, required: true },
    ],
  },
  instagram: {
    name: 'Instagram Account',
    shortName: 'Instagram',
    badge: 'IG',
    apiLabel: 'Instagram Graph API v21 · Business/Creator',
    description: 'Connect an Instagram Professional account linked to a Meta Page for real profile, insights, and media comments.',
    officialAuthNote: 'Requires instagram_basic and instagram_manage_insights (plus instagram_manage_comments for comments).',
    credentialFields: [
      { key: 'igUserId', label: 'Instagram Account ID', placeholder: 'e.g. 17841405793187218', required: true },
      { key: 'accessToken', label: 'Meta Graph Access Token (OAuth)', placeholder: 'EAA...', secret: true, required: true },
    ],
  },
  tiktok: {
    name: 'TikTok Account',
    shortName: 'TikTok',
    badge: 'TT',
    apiLabel: 'TikTok Open API v2 · OAuth 2.0',
    description: 'Connect an authorized TikTok account to sync real profile details, follower count, and video counts.',
    officialAuthNote: 'Requires an official TikTok OAuth 2.0 User Access Token with user.info.basic and user.info.stats scopes.',
    credentialFields: [
      { key: 'openId', label: 'Open ID (optional — auto-detected)', placeholder: 'Auto-filled on verify' },
      { key: 'accessToken', label: 'TikTok OAuth 2.0 Access Token', placeholder: 'act....', secret: true, required: true },
    ],
  },
  youtube: {
    name: 'YouTube Channel',
    shortName: 'YouTube',
    badge: 'YT',
    apiLabel: 'YouTube Data API v3 · OAuth 2.0',
    description: 'Connect a YouTube channel via Google OAuth to sync subscriber counts, video stats, and channel comments.',
    officialAuthNote: 'Requires an OAuth 2.0 token with youtube.readonly (or youtube.force-ssl for comment management).',
    credentialFields: [
      { key: 'channelId', label: 'Channel ID (optional if mine=true)', placeholder: 'e.g. UCxxxxxxxxxxxx' },
      { key: 'accessToken', label: 'Google OAuth 2.0 Access Token', placeholder: 'ya29.a0...', secret: true, required: true },
    ],
  },
  whatsapp: {
    name: 'WhatsApp Business',
    shortName: 'WhatsApp',
    badge: 'WA',
    apiLabel: 'Meta WhatsApp Cloud API v21',
    description: 'Connect a WhatsApp Business Phone Number ID to monitor verified business status and quality rating.',
    officialAuthNote: 'Requires a System User Permanent Token with whatsapp_business_management permission.',
    credentialFields: [
      { key: 'phoneNumberId', label: 'Phone Number ID', placeholder: 'e.g. 109482736451234', required: true },
      { key: 'accessToken', label: 'System User Access Token (OAuth)', placeholder: 'EAA...', secret: true, required: true },
    ],
  },
  linkedin: {
    name: 'LinkedIn',
    shortName: 'LinkedIn',
    badge: 'IN',
    apiLabel: 'LinkedIn REST API · OAuth 2.0',
    description: 'Connect an authorized LinkedIn Member Profile or Organization Page with official OAuth token.',
    officialAuthNote: 'Requires openid/profile scope for personal profile or r_organization_social for Organization URNs.',
    credentialFields: [
      { key: 'authorUrn', label: 'Author or Organization URN (optional)', placeholder: 'urn:li:organization:123456' },
      { key: 'accessToken', label: 'LinkedIn OAuth 2.0 Access Token', placeholder: 'AQV...', secret: true, required: true },
    ],
  },
  pinterest: {
    name: 'Pinterest',
    shortName: 'Pinterest',
    badge: 'PI',
    apiLabel: 'Pinterest API v5 · OAuth 2.0',
    description: 'Connect a Pinterest Business account to sync real follower, board, pin, and monthly view metrics.',
    officialAuthNote: 'Requires a Pinterest API v5 OAuth token with user_accounts:read scope.',
    credentialFields: [
      { key: 'username', label: 'Username (optional — auto-detected)', placeholder: '@yourbrand' },
      { key: 'accessToken', label: 'Pinterest OAuth 2.0 Access Token', placeholder: 'pina_...', secret: true, required: true },
    ],
  },
  x: {
    name: 'X (Twitter)',
    shortName: 'X',
    badge: 'X',
    apiLabel: 'X API v2 · OAuth 2.0',
    description: 'Connect an authorized X account via OAuth 2.0 User Context token for real follower and post counts.',
    officialAuthNote: 'Requires users.read and tweet.read scopes on your X Developer App token.',
    credentialFields: [
      { key: 'handle', label: 'Handle (optional — auto-detected)', placeholder: '@yourhandle' },
      { key: 'accessToken', label: 'X OAuth 2.0 User Access Token', placeholder: 'Bearer user token...', secret: true, required: true },
    ],
  },
};

// --- PART 07: Media Library (D1 Metadata & External Hosting References only; NO R2/KV/BLOB) ---
export type MediaFileType = 'image' | 'video';
export type MediaUrlStatus = 'ok' | 'broken' | 'unchecked';

export interface MediaFolderRecord {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface MediaItemRecord {
  id: string;
  userId: string;
  folderId: string | null;
  name: string;
  url: string;
  fileType: MediaFileType;
  mimeType: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  fingerprint: string | null;
  isFavorite: boolean;
  isProductImage: boolean;
  productLinkUrl: string | null;
  sku: string | null;
  urlStatus: MediaUrlStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MediaUsageRef {
  postId: string;
  title: string;
  status: CustomPostStatus;
}

export interface MediaItemWithUsage extends MediaItemRecord {
  usedInPosts: MediaUsageRef[];
  duplicateOfIds: string[];
}

// --- PART 08: Social CRM & Customer Management ---
export type CrmCustomerCategory =
  | 'new'
  | 'potential'
  | 'interested'
  | 'regular'
  | 'vip'
  | 'pending_order'
  | 'complaint';

export type CrmOrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export type CrmPlatform =
  | 'facebook'
  | 'instagram'
  | 'whatsapp'
  | 'telegram'
  | 'youtube'
  | 'tiktok'
  | 'linkedin'
  | 'x'
  | 'website';

export interface CrmNote {
  id: string;
  text: string;
  author: string;
  createdAt: string;
}

export interface CrmCustomerRecord {
  id: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  platform: CrmPlatform;
  externalUserId: string | null;
  handle: string | null;
  phone: string | null;
  email: string | null;
  category: CrmCustomerCategory;
  tags: string[];
  notes: CrmNote[];
  websiteCustomerId: string | null;
  websiteCustomerUrl: string | null;
  followUpAt: string | null;
  followUpNote: string | null;
  firstContactAt: string;
  lastContactAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrmOrderRecord {
  id: string;
  userId: string;
  customerId: string;
  conversationId: string | null;
  orderCode: string;
  itemsSummary: string;
  productUrl: string | null;
  amount: number;
  currency: string;
  status: CrmOrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CrmCustomerSummary extends CrmCustomerRecord {
  orderCount: number;
  totalPurchase: number;
  lastOrderStatus: CrmOrderStatus | null;
}

export interface CrmCustomerDetail {
  customer: CrmCustomerSummary;
  orders: CrmOrderRecord[];
  messageHistory: Array<{
    id: string;
    direction: 'inbound' | 'outbound';
    text: string;
    platform: string;
    createdAt: string;
  }>;
  commentHistory: Array<{
    id: string;
    text: string;
    postTitle: string | null;
    platform: string;
    replied: boolean;
    commentedAt: string;
  }>;
}

// --- PART 09: Quick Replies & Template Metadata ---
export const REPLY_TEMPLATE_CATEGORIES: Array<{
  id: ReplyTemplateCategory;
  label: string;
  description: string;
}> = [
  { id: 'price_inquiry', label: 'Price Inquiry', description: 'Verified product price replies' },
  { id: 'delivery_charge', label: 'Delivery Charge', description: 'Shipping & delivery fee details' },
  { id: 'order_confirmation', label: 'Order Confirmation', description: 'Confirm received orders manually' },
  { id: 'payment', label: 'Payment', description: 'Payment methods & instructions' },
  { id: 'tracking', label: 'Tracking', description: 'Order dispatch & courier tracking' },
  { id: 'product_info', label: 'Product Info', description: 'Stock, specs & sizing info' },
  { id: 'return_policy', label: 'Return Policy', description: 'Exchange & refund rules' },
  { id: 'complaint', label: 'Complaint', description: 'Apology & escalation templates' },
  { id: 'custom', label: 'Custom Reply', description: 'General reusable replies' },
];

export const TEMPLATE_VARIABLE_HINTS = [
  '{{customer_name}}',
  '{{product_name}}',
  '{{price}}',
  '{{delivery_charge}}',
  '{{order_id}}',
  '{{tracking_id}}',
  '{{payment_method}}',
  '{{store_name}}',
  '{{support_phone}}',
] as const;

// --- PART 10: Team & Staff Management (reuses existing Auth & RBAC) ---
export type StaffRole = 'manager' | 'editor' | 'agent' | 'analyst';

export type StaffPermissionKey =
  | 'manage_posts'
  | 'approve_posts'
  | 'reply_inbox'
  | 'manage_comments'
  | 'manage_crm'
  | 'manage_templates'
  | 'view_analytics'
  | 'use_ai_assistant'
  | 'manage_campaigns'
  | 'manage_workflows'
  | 'view_audit_logs';

export const STAFF_PERMISSION_LABELS: Record<StaffPermissionKey, string> = {
  manage_posts: 'Create & Edit Posts',
  approve_posts: 'Approve Posts',
  reply_inbox: 'Reply in Team Inbox',
  manage_comments: 'Moderate Comments',
  manage_crm: 'Manage CRM & Orders',
  manage_templates: 'Manage Quick Replies',
  view_analytics: 'View Analytics & Reports',
  use_ai_assistant: 'Use AI Assistant (Drafts Only)',
  manage_campaigns: 'Manage Campaigns',
  manage_workflows: 'Manage Workflows',
  view_audit_logs: 'View Audit Logs (Read-Only)',
};

export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, StaffPermissionKey[]> = {
  manager: [
    'manage_posts',
    'approve_posts',
    'reply_inbox',
    'manage_comments',
    'manage_crm',
    'manage_templates',
    'view_analytics',
    'use_ai_assistant',
    'manage_campaigns',
    'manage_workflows',
    'view_audit_logs',
  ],
  editor: [
    'manage_posts',
    'manage_templates',
    'view_analytics',
    'use_ai_assistant',
    'manage_campaigns',
  ],
  agent: [
    'reply_inbox',
    'manage_comments',
    'manage_crm',
    'manage_templates',
    'use_ai_assistant',
  ],
  analyst: ['view_analytics', 'view_audit_logs'],
};

export interface TeamStaffRecord {
  id: string;
  workspaceOwnerId: string;
  userId: string;
  email: string;
  displayName: string;
  staffRole: StaffRole;
  title: string | null;
  permissions: StaffPermissionKey[];
  active: boolean;
  assignedPlatforms: SmmPlatformId[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffPerformanceItem {
  staffId: string;
  userId: string;
  displayName: string;
  staffRole: StaffRole;
  assignedConversations: number;
  resolvedConversations: number;
  assignedComments: number;
  repliedComments: number;
  openTasks: number;
  completedTasks: number;
  avgResponseMinutes: number | null;
}

export type TeamTaskType = 'conversation' | 'comment' | 'post_approval' | 'follow_up' | 'general';
export type TeamTaskStatus = 'open' | 'in_progress' | 'done' | 'cancelled';

export interface TeamTaskRecord {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  taskType: TeamTaskType;
  targetType: string | null;
  targetId: string | null;
  assignedToUserId: string | null;
  assignedToName: string | null;
  priority: InboxPriority;
  status: TeamTaskStatus;
  dueAt: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | null;
  notes: InboxInternalNote[];
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

// --- PART 11: Analytics & Reports (Verified Real Metrics Only) ---
export type AnalyticsRange = 'daily' | 'weekly' | 'monthly' | 'custom';

export interface AnalyticsPostSummary {
  id: string;
  title: string;
  status: CustomPostStatus;
  publishedAt: string | null;
  targetCount: number;
  successCount: number;
  failedCount: number;
  platforms: PlatformId[];
  engagementAvailable: boolean;
}

export interface AnalyticsReport {
  range: AnalyticsRange;
  fromIso: string;
  toIso: string;
  generatedAt: string;
  socialMetrics: {
    followers: number | null;
    reach: number | null;
    impressions: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    videoViews: number | null;
    profileVisits: number | null;
    engagementRate: number | null;
    note: string;
  };
  messagingMetrics: {
    totalMessages: number;
    inboundMessages: number;
    outboundMessages: number;
    totalConversations: number;
    unrepliedConversations: number;
    resolvedConversations: number;
    avgResponseMinutes: number | null;
    avgResolutionMinutes: number | null;
  };
  publishingMetrics: {
    totalPosts: number;
    publishedPosts: number;
    scheduledPosts: number;
    failedPosts: number;
    successRatePercent: number | null;
  };
  crmMetrics: {
    totalCustomers: number;
    newCustomersInRange: number;
    ordersInRange: number;
    confirmedOrderRevenue: number;
    currency: string;
  };
  platformComparison: Array<{
    platform: SmmPlatformId;
    connectedAccounts: number;
    followers: number | null;
    reach: number | null;
    impressions: number | null;
    engagement: number | null;
    messages: number;
    unrepliedMessages: number;
    comments: number | null;
    publishedPosts: number;
    failedPosts: number;
  }>;
  topPosts: AnalyticsPostSummary[];
  lowPosts: AnalyticsPostSummary[];
  staffPerformance: StaffPerformanceItem[];
  dailySeries: Array<{
    date: string;
    messages: number;
    comments: number;
    postsPublished: number;
    postsFailed: number;
    orders: number;
  }>;
}

// --- PART 12: AI Assistant (Drafts Only — Human Approval Required) ---
export type SmmAiTaskType =
  | 'caption'
  | 'hashtags'
  | 'post_ideas'
  | 'reply_suggestions'
  | 'comment_analysis'
  | 'sentiment'
  | 'translate'
  | 'intent'
  | 'calendar_suggestions'
  | 'product_info'
  | 'spam_detection'
  | 'performance_insights';

export interface SmmAiResponse {
  task: SmmAiTaskType;
  summary: string;
  items: string[];
  metadata: Record<string, string | number | boolean | null>;
  disclaimer: string;
  generatedAt: string;
}

// --- PART 13: Automation & Workflow ---
export type WorkflowTriggerType =
  | 'new_message'
  | 'new_comment'
  | 'unreplied_message'
  | 'unreplied_comment'
  | 'failed_post'
  | 'token_expiring'
  | 'customer_followup_due'
  | 'keyword_detected'
  | 'negative_comment'
  | 'order_inquiry';

export type WorkflowActionType =
  | 'notify_only'
  | 'assign_staff'
  | 'tag_customer'
  | 'create_task'
  | 'high_priority_alert';

export interface AutomationWorkflowRecord {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  triggerType: WorkflowTriggerType;
  conditions: {
    keywords?: string[];
    platforms?: string[];
    thresholdMinutes?: number;
    priority?: InboxPriority;
  };
  actionType: WorkflowActionType;
  actionConfig: {
    assignToUserId?: string | null;
    assignToName?: string | null;
    tag?: string | null;
    notifySeverity?: NotificationSeverity;
    taskTitleTemplate?: string | null;
  };
  enabled: boolean;
  runCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRunRecord {
  id: string;
  userId: string;
  workflowId: string;
  workflowName: string;
  triggerType: WorkflowTriggerType;
  eventRefId: string | null;
  status: 'triggered' | 'skipped' | 'failed';
  summary: string;
  createdAt: string;
}

// --- PART 14: Notification Center ---
export type NotificationCategory =
  | 'new_message'
  | 'new_comment'
  | 'unreplied_message'
  | 'unreplied_comment'
  | 'failed_post'
  | 'published_post'
  | 'token_expiry'
  | 'account_disconnected'
  | 'staff_assignment'
  | 'high_priority'
  | 'complaint'
  | 'workflow';

export type NotificationSeverity = 'info' | 'warning' | 'critical' | 'success';

export interface NotificationRecord {
  id: string;
  userId: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  targetTab: string | null;
  targetId: string | null;
  dedupeKey: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  new_message: boolean;
  new_comment: boolean;
  unreplied_message: boolean;
  unreplied_comment: boolean;
  failed_post: boolean;
  published_post: boolean;
  token_expiry: boolean;
  account_disconnected: boolean;
  staff_assignment: boolean;
  high_priority: boolean;
  complaint: boolean;
  workflow: boolean;
}

// --- PART 15: Campaign & Marketing ---
export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed' | 'archived';

export interface CampaignTrackingLink {
  id: string;
  label: string;
  baseUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent?: string;
  utmTerm?: string;
  fullUrl: string;
  clicks: number;
  createdAt: string;
}

export interface CampaignRecord {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  startDate: string | null;
  endDate: string | null;
  platforms: SmmPlatformId[];
  postIds: string[];
  hashtags: string[];
  trackingLinks: CampaignTrackingLink[];
  clicksCount: number;
  conversionsCount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignPerformanceSummary {
  campaignId: string;
  assignedPosts: number;
  publishedPosts: number;
  scheduledPosts: number;
  failedPosts: number;
  clicks: number;
  conversions: number;
  reach: number | null;
  engagement: number | null;
  metricsNote: string;
}

// --- PART 16: Security & System Settings ---
export interface SavedFilterPreset {
  id: string;
  scope: string;
  name: string;
  query: Record<string, string>;
  createdAt: string;
}

export interface WorkspaceSettingsRecord {
  userId: string;
  timezone: string;
  language: 'en' | 'bn';
  theme: 'light' | 'dark';
  dataRetentionDays: number;
  savedFilters: SavedFilterPreset[];
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: string;
  createdAt: string;
}

export interface SecurityOverviewSnapshot {
  database: {
    mode: 'cloudflare-d1' | 'unconfigured';
    connected: boolean;
    transport: 'binding' | 'http-api' | 'none';
    databaseName: string | null;
    databaseIdHint: string | null;
    lastSyncedAt: string | null;
    lastError: string | null;
  };
  apiConfig: {
    geminiConfigured: boolean;
    googleOAuthConfigured: boolean;
    metaAppSecretConfigured: boolean;
    metaVerifyTokenConfigured: boolean;
    resendConfigured: boolean;
    cronSecretConfigured: boolean;
    encryptionKeyEnv: boolean;
    sessionSecretEnv: boolean;
  };
  rateLimitEventsCount: number;
  failedPostsCount: number;
  errorLogsCount: number;
  webhookEventsCount: number;
  retryablePostIds: string[];
  settings: WorkspaceSettingsRecord;
  auditLogs: AuditLogRecord[];
}

export type InboxSearchScope = 'all' | 'messages' | 'phone' | 'customer' | 'notes';

export interface InboxSearchMatch {
  conversationId: string;
  matchedIn: 'message' | 'customer' | 'notes' | 'tags' | 'phone';
  snippet: string;
  messageId?: string;
  matchedAt?: string;
}

export type SeoCaptionMode = 'generate' | 'modify';

export interface SeoCaptionSource {
  url: string;
  title?: string;
}

export interface SeoCaptionResponse {
  mode: SeoCaptionMode;
  summary: string;
  caption: string;
  hashtags: string[];
  keywords: string[];
  sources: SeoCaptionSource[];
  groundedWithSearch: boolean;
  disclaimer: string;
  generatedAt: string;
}

// --- Per-User SMM Chat AI Sales & Order Agent ---
export type ChatAgentLanguage = 'auto' | 'bn' | 'banglish' | 'en';
export type ChatAgentTone = 'friendly' | 'professional' | 'casual';
export type ChatAgentStockStatus = 'in_stock' | 'out_of_stock' | 'preorder';

export interface ChatAgentConfig {
  userId: string;
  enabled: boolean;
  agentName: string;
  storeName: string;
  language: ChatAgentLanguage;
  tone: ChatAgentTone;
  customInstructions: string;
  deliveryInfo: string;
  websiteUrl: string;
  autoSendImages: boolean;
  autoConfirmOrders: boolean;
  updatedAt: string;
}

export interface ChatAgentProduct {
  id: string;
  userId: string;
  name: string;
  price: number | null;
  currency: string;
  colors: string[];
  description: string;
  details: string;
  stockStatus: ChatAgentStockStatus;
  imageUrl: string | null;
  productUrl: string | null;
  sourceUrl: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatAgentOrderCapture {
  isOrderConfirmed: boolean;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  productName: string | null;
  quantity: number | null;
  color: string | null;
  notes: string | null;
  estimatedTotal: number | null;
  currency: string | null;
}

export interface ChatAgentReplyResult {
  replyText: string;
  matchedProduct: ChatAgentProduct | null;
  imageAttachment: { url: string; label: string } | null;
  orderCapture: ChatAgentOrderCapture;
  missingOrderFields: string[];
  intent: string;
  createdOrder: CrmOrderRecord | null;
  createdCustomerId: string | null;
}


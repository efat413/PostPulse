import fs from 'node:fs';
import path from 'node:path';
import {
  PREDEFINED_NICHES,
  type ActivityLog,
  type AutomationSchedule,
  type PlatformId,
  type PostRecord,
  type SiteConfig,
  type UserApprovalStatus,
} from '../src/types.ts';
import type { EncryptedPayload } from './crypto.ts';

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

export interface DatabaseSchema {
  users: StoredUser[];
  connections: StoredConnection[];
  posts: PostRecord[];
  schedules: AutomationSchedule[];
  logs: ActivityLog[];
  adminCredential: AdminCredential | null;
  siteConfig: SiteConfig;
}

export function createDefaultSiteConfig(): SiteConfig {
  return {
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
    updatedAt: new Date().toISOString(),
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'dispatchpulse-db.json');

const emptyDb = (): DatabaseSchema => ({
  users: [],
  connections: [],
  posts: [],
  schedules: [],
  logs: [],
  adminCredential: null,
  siteConfig: createDefaultSiteConfig(),
});

let cachedDb: DatabaseSchema | null = null;
let writeChain: Promise<void> = Promise.resolve();

function ensureLoaded(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      const defaults = createDefaultSiteConfig();
      const loadedSiteConfig =
        parsed.siteConfig && typeof parsed.siteConfig === 'object'
          ? { ...defaults, ...parsed.siteConfig }
          : defaults;

      if (
        Array.isArray(loadedSiteConfig.niches) &&
        loadedSiteConfig.niches.length <= 8
      ) {
        loadedSiteConfig.niches = Array.from(
          new Set([...loadedSiteConfig.niches, ...PREDEFINED_NICHES])
        );
      }

      if (Array.isArray(loadedSiteConfig.featureCards)) {
        loadedSiteConfig.featureCards = loadedSiteConfig.featureCards.map((card) =>
          typeof card?.footer === 'string' && /aes-256|encrypted vault/i.test(card.footer)
            ? { ...card, footer: 'Priority-ordered backup failover' }
            : card
        );
      }

      cachedDb = {
        users: Array.isArray(parsed.users)
          ? parsed.users.map((u) => ({
              ...u,
              role: u.role === 'admin' ? 'admin' : 'member',
              approvalStatus:
                u.approvalStatus === 'pending' ||
                u.approvalStatus === 'approved' ||
                u.approvalStatus === 'rejected'
                  ? u.approvalStatus
                  : 'approved',
            }))
          : [],
        connections: Array.isArray(parsed.connections)
          ? parsed.connections.map((c) => ({
              ...c,
              priority: typeof c.priority === 'number' ? c.priority : 1,
            }))
          : [],
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        adminCredential:
          parsed.adminCredential &&
          typeof parsed.adminCredential.email === 'string' &&
          typeof parsed.adminCredential.passwordHash === 'string'
            ? parsed.adminCredential
            : null,
        siteConfig: loadedSiteConfig,
      };
      return cachedDb;
    }
  } catch {
    // Fall back to clean database if corrupted
  }
  cachedDb = emptyDb();
  return cachedDb;
}

export function getDb(): DatabaseSchema {
  return ensureLoaded();
}

export async function saveDb(mutator?: (db: DatabaseSchema) => void): Promise<DatabaseSchema> {
  const db = ensureLoaded();
  if (mutator) {
    mutator(db);
  }
  const snapshot = JSON.stringify(db, null, 2);

  writeChain = writeChain.then(async () => {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
    await fs.promises.writeFile(tmpFile, snapshot, { encoding: 'utf8', mode: 0o600 });
    await fs.promises.rename(tmpFile, DB_FILE);
  });

  await writeChain;
  return db;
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

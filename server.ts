import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ConnectionPingResult,
  type ConnectionSummary,
  type PlatformId,
  type PlatformPublishResult,
  type PostRecord,
  type PostStatus,
  type SiteConfig,
  type SystemKeyPingItem,
  type UserApprovalStatus,
  type UserProfile,
} from './src/types.ts';
import {
  requireAdmin,
  requireAuth,
  signAdminToken,
  signSessionToken,
  type AdminRequest,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  decryptCredentials,
  encryptCredentials,
  hashPassword,
  maskSecret,
  verifyPassword,
} from './server/crypto.ts';
import { d1Query, isD1Configured } from './server/d1.ts';
import {
  getConfiguredGeminiKeys,
  pingConfiguredGeminiKeys,
  researchAndGenerateBundle,
} from './server/gemini.ts';
import { decodeSiteIconForResponse, validateSiteIconDataUrl } from './server/icon.ts';
import { searchCopyrightFreeImages } from './server/images.ts';
import {
  buildBlogLinkedSocialContent,
  pingConnectionAccount,
  publishWithFailover,
  sortPlatformsBlogFirst,
  validatePublicHttpsUrl,
} from './server/publishers.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  buildWebManifest,
  injectSeoIntoHtml,
  resolveSiteOrigin,
} from './server/seo.ts';
import {
  runDueSchedules,
  runScheduleNow,
  startSchedulerCron,
  validatePlatformsArray,
} from './server/scheduler.ts';
import {
  appendLog,
  createDefaultSiteConfig,
  getDatabaseStatus,
  initDb,
  refreshDbFromD1,
  saveDb,
  type StoredUser,
} from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function asyncHandler<Req extends express.Request = express.Request>(
  fn: (req: Req, res: express.Response, next: express.NextFunction) => Promise<void> | void
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as Req, res, next)).catch(next);
  };
}

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    role: u.role,
    approvalStatus: u.approvalStatus,
    isGuest: u.isGuest,
    createdAt: u.createdAt,
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function validateAndSanitizeCredentials(
  platform: PlatformId,
  rawCreds: unknown
): { ok: true; sanitizedCreds: Record<string, string>; nonSecretMeta: Record<string, string>; primarySecret: string } | { ok: false; error: string } {
  if (!rawCreds || typeof rawCreds !== 'object' || Array.isArray(rawCreds)) {
    return { ok: false, error: 'Credentials object is required.' };
  }

  const fields = PLATFORM_META[platform].credentialFields;
  const sanitizedCreds: Record<string, string> = {};
  const nonSecretMeta: Record<string, string> = {};
  let primarySecret = '';

  for (const field of fields) {
    const val = (rawCreds as Record<string, unknown>)[field.key];
    if (typeof val !== 'string' || !val.trim()) {
      return { ok: false, error: `${field.label} is required.` };
    }
    const trimmed = val.trim().slice(0, 2048);
    if (
      field.key === 'instanceUrl' ||
      field.key === 'siteUrl' ||
      field.key === 'defaultImageUrl'
    ) {
      if (!validatePublicHttpsUrl(trimmed)) {
        return {
          ok: false,
          error: `${field.label} must be a valid public HTTPS URL.`,
        };
      }
    }
    sanitizedCreds[field.key] = trimmed;
    if (field.secret) {
      primarySecret = trimmed;
    } else {
      nonSecretMeta[field.key] = trimmed;
    }
  }

  return { ok: true, sanitizedCreds, nonSecretMeta, primarySecret };
}

function verifyEnvPasscode(candidate: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function ensureAdminWorkspaceUser(adminEmail: string): Promise<StoredUser> {
  const normalized = adminEmail.trim().toLowerCase();
  let adminUser: StoredUser | null = null;
  await saveDb((draft) => {
    let existing = draft.users.find((u) => u.email === normalized);
    if (!existing) {
      existing = {
        id: `usr_admin_${crypto.randomUUID()}`,
        email: normalized,
        displayName: 'Administrator',
        passwordHash: null,
        role: 'admin',
        approvalStatus: 'approved',
        isGuest: false,
        createdAt: new Date().toISOString(),
      };
      draft.users.unshift(existing);
    } else {
      existing.role = 'admin';
      existing.approvalStatus = 'approved';
    }
    adminUser = existing;
  });

  if (!adminUser) {
    throw new Error('Unable to initialize admin workspace.');
  }
  return adminUser;
}

async function startServer() {
  await initDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  function requireD1(
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    if (!isD1Configured()) {
      res.status(503).json({
        error:
          'Cloudflare D1 database is not configured. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and CLOUDFLARE_D1_DATABASE_ID or CLOUDFLARE_D1_DATABASE_NAME.',
      });
      return;
    }
    next();
  }

  async function loadSiteConfigLive(): Promise<SiteConfig> {
    if (!isD1Configured()) {
      return createDefaultSiteConfig();
    }
    const db = await refreshDbFromD1();
    return db.siteConfig;
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      database: getDatabaseStatus(),
    });
  });

  // --- Dynamic Site Config & Icon/Favicon (Public Read from Cloudflare D1) ---
  app.get('/api/site-config', asyncHandler(async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const siteConfig = await loadSiteConfigLive();
    res.json({ siteConfig });
  }));

  const serveSiteIcon = asyncHandler(async (req, res) => {
    const siteConfig = await loadSiteConfigLive().catch(() => createDefaultSiteConfig());
    const icon = decodeSiteIconForResponse(siteConfig.siteIconDataUrl);
    const isDownload = req.query.download === '1' || req.query.download === 'true';

    res.setHeader('Content-Type', icon.contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    );
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');

    if (isDownload) {
      const safeBase =
        (siteConfig.appName || 'site-icon')
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'site-icon';
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeBase}-icon.${icon.ext}"`
      );
    }

    res.send(icon.buffer);
  });

  app.get('/api/site-icon', serveSiteIcon);
  app.get('/favicon.ico', serveSiteIcon);

  // --- Technical SEO Routes (robots.txt, sitemap.xml, site.webmanifest) ---
  app.get('/robots.txt', asyncHandler(async (req, res) => {
    const siteConfig = await loadSiteConfigLive();
    const { origin } = resolveSiteOrigin(req, siteConfig);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(buildRobotsTxt(origin, siteConfig));
  }));

  app.get('/sitemap.xml', asyncHandler(async (req, res) => {
    const siteConfig = await loadSiteConfigLive();
    const { origin, canonicalUrl } = resolveSiteOrigin(req, siteConfig);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(buildSitemapXml(origin, canonicalUrl, siteConfig));
  }));

  app.get('/site.webmanifest', asyncHandler(async (_req, res) => {
    const siteConfig = await loadSiteConfigLive();
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.json(buildWebManifest(siteConfig));
  }));

  // --- Authentication Routes ---
  app.post('/api/auth/register', requireD1, asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 80) : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const db = await refreshDbFromD1();
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
    if (
      (envEmail && email === envEmail) ||
      (db.adminCredential && db.adminCredential.email === email)
    ) {
      res.status(409).json({ error: 'This email is reserved for administrator access.' });
      return;
    }

    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const user: StoredUser = {
      id: `usr_${crypto.randomUUID()}`,
      email,
      displayName: displayName || email.split('@')[0],
      passwordHash: hashPassword(password),
      role: 'member',
      approvalStatus: 'pending',
      isGuest: false,
      createdAt: new Date().toISOString(),
    };

    await saveDb((draft) => {
      draft.users.push(user);
    });

    res.status(201).json({
      pendingApproval: true,
      message:
        'Registration submitted. An administrator must approve your account before you can sign in.',
      user: toPublicUser(user),
    });
  }));

  app.post('/api/auth/login', requireD1, asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
    const db = await refreshDbFromD1();

    const isEnvAdminEmail = envEmail.length > 0 && email === envEmail;
    const isClaimedAdminEmail =
      !isEnvAdminEmail && db.adminCredential !== null && email === db.adminCredential.email;

    if (isEnvAdminEmail || isClaimedAdminEmail) {
      let adminVerified = false;
      if (envPass.length > 0) {
        adminVerified = verifyEnvPasscode(password, envPass);
      } else if (db.adminCredential && email === db.adminCredential.email) {
        adminVerified = verifyPassword(password, db.adminCredential.passwordHash);
      }

      if (adminVerified) {
        const adminUser = await ensureAdminWorkspaceUser(email);
        const token = signSessionToken(adminUser);
        const adminToken = signAdminToken(email);
        res.json({ token, user: toPublicUser(adminUser), adminToken });
        return;
      }

      if (envPass.length > 0 || (db.adminCredential && email === db.adminCredential.email)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
    }

    const user = db.users.find((u) => u.email === email);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.approvalStatus === 'pending') {
      res.status(403).json({
        error:
          'Your account is pending admin approval. Please wait until the administrator approves your registration.',
        approvalStatus: 'pending',
      });
      return;
    }

    if (user.approvalStatus === 'rejected') {
      res.status(403).json({
        error: 'Your account registration was declined by an administrator.',
        approvalStatus: 'rejected',
      });
      return;
    }

    const token = signSessionToken(user);
    if (user.role === 'admin') {
      res.json({ token, user: toPublicUser(user), adminToken: signAdminToken(user.email) });
      return;
    }
    res.json({ token, user: toPublicUser(user) });
  }));

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  // --- Multi-Account Social & Blog Connections Routes ---
  app.get('/api/connections', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const userConns = db.connections
      .filter((c) => c.userId === userId)
      .sort((a, b) => {
        if (a.platform !== b.platform) return a.platform.localeCompare(b.platform);
        return (a.priority ?? 1) - (b.priority ?? 1);
      });

    const summaries: ConnectionSummary[] = userConns.map((c) => ({
      id: c.id,
      platform: c.platform,
      accountLabel: c.accountLabel,
      priority: c.priority ?? 1,
      enabled: c.enabled,
      hasCredentials: true,
      maskedHint: c.maskedHint,
      decryptionAvailable: decryptCredentials(c.encryptedCredentials) !== null,
      metadata: c.metadata,
      updatedAt: c.updatedAt,
    }));

    res.json({ connections: summaries });
  }));

  app.post('/api/connections', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const platform = req.body?.platform as PlatformId;
    if (!ALL_PLATFORMS.includes(platform)) {
      res.status(400).json({ error: 'Unsupported platform.' });
      return;
    }

    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const existingForPlatform = db.connections.filter(
      (c) => c.userId === userId && c.platform === platform
    );
    if (existingForPlatform.length >= 10) {
      res.status(400).json({ error: 'Maximum of 10 failover accounts per platform reached.' });
      return;
    }

    const validation = validateAndSanitizeCredentials(platform, req.body?.credentials);
    if (validation.ok === false) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const nextPriority =
      typeof req.body?.priority === 'number' &&
      Number.isInteger(req.body.priority) &&
      req.body.priority >= 1 &&
      req.body.priority <= 20
        ? req.body.priority
        : existingForPlatform.length + 1;

    const accountLabel =
      typeof req.body?.accountLabel === 'string' && req.body.accountLabel.trim()
        ? req.body.accountLabel.trim().slice(0, 100)
        : `${PLATFORM_META[platform].shortName} Account #${existingForPlatform.length + 1}`;

    const nowIso = new Date().toISOString();
    const encryptedCredentials = encryptCredentials(validation.sanitizedCreds);
    const maskedHint = maskSecret(
      validation.primarySecret || Object.values(validation.sanitizedCreds)[0] || ''
    );
    const id = `conn_${crypto.randomUUID()}`;

    await saveDb((draft) => {
      draft.connections.push({
        id,
        userId,
        platform,
        accountLabel,
        priority: nextPriority,
        enabled: true,
        encryptedCredentials,
        maskedHint,
        metadata: validation.nonSecretMeta,
        updatedAt: nowIso,
      });

      appendLog(draft, {
        userId,
        type: 'connection',
        platform,
        status: 'success',
        message: `Connected ${accountLabel} (Priority #${nextPriority}) for ${PLATFORM_META[platform].name}.`,
      });
    });

    res.status(201).json({
      connection: {
        id,
        platform,
        accountLabel,
        priority: nextPriority,
        enabled: true,
        hasCredentials: true,
        maskedHint,
        decryptionAvailable: true,
        metadata: validation.nonSecretMeta,
        updatedAt: nowIso,
      } satisfies ConnectionSummary,
    });
  }));

  app.put('/api/connections/:id', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const connId = req.params.id;
    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const existing = db.connections.find((c) => c.id === connId && c.userId === userId);
    if (!existing) {
      res.status(404).json({ error: 'Connection account not found.' });
      return;
    }

    const validation = validateAndSanitizeCredentials(existing.platform, req.body?.credentials);
    if (validation.ok === false) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const accountLabel =
      typeof req.body?.accountLabel === 'string' && req.body.accountLabel.trim()
        ? req.body.accountLabel.trim().slice(0, 100)
        : existing.accountLabel;

    const priority =
      typeof req.body?.priority === 'number' &&
      Number.isInteger(req.body.priority) &&
      req.body.priority >= 1 &&
      req.body.priority <= 20
        ? req.body.priority
        : existing.priority;

    const nowIso = new Date().toISOString();
    const encryptedCredentials = encryptCredentials(validation.sanitizedCreds);
    const maskedHint = maskSecret(
      validation.primarySecret || Object.values(validation.sanitizedCreds)[0] || ''
    );

    await saveDb((draft) => {
      const target = draft.connections.find((c) => c.id === connId && c.userId === userId);
      if (!target) return;
      target.accountLabel = accountLabel;
      target.priority = priority;
      target.encryptedCredentials = encryptedCredentials;
      target.maskedHint = maskedHint;
      target.metadata = validation.nonSecretMeta;
      target.updatedAt = nowIso;

      appendLog(draft, {
        userId,
        type: 'connection',
        platform: existing.platform,
        status: 'success',
        message: `Updated encrypted credentials for ${accountLabel} (Priority #${priority}).`,
      });
    });

    res.json({
      connection: {
        id: existing.id,
        platform: existing.platform,
        accountLabel,
        priority,
        enabled: existing.enabled,
        hasCredentials: true,
        maskedHint,
        decryptionAvailable: true,
        metadata: validation.nonSecretMeta,
        updatedAt: nowIso,
      } satisfies ConnectionSummary,
    });
  }));

  app.patch('/api/connections/:id/toggle', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const connId = req.params.id;
    const enabled = Boolean(req.body?.enabled);
    const userId = req.user!.id;
    let found = false;

    await saveDb((draft) => {
      const conn = draft.connections.find((c) => c.id === connId && c.userId === userId);
      if (conn) {
        conn.enabled = enabled;
        conn.updatedAt = new Date().toISOString();
        found = true;
        appendLog(draft, {
          userId,
          type: 'connection',
          platform: conn.platform,
          status: 'success',
          message: `${conn.accountLabel} (${PLATFORM_META[conn.platform].shortName}) ${
            enabled ? 'enabled' : 'disabled'
          }.`,
        });
      }
    });

    if (!found) {
      res.status(404).json({ error: 'Account connection not found.' });
      return;
    }

    res.json({ ok: true, enabled });
  }));

  app.delete('/api/connections/:id', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const connId = req.params.id;
    const userId = req.user!.id;
    let removedLabel = '';
    let removedPlatform: PlatformId = 'blogger';

    await saveDb((draft) => {
      const target = draft.connections.find((c) => c.id === connId && c.userId === userId);
      if (target) {
        removedLabel = target.accountLabel;
        removedPlatform = target.platform;
        draft.connections = draft.connections.filter(
          (c) => !(c.id === connId && c.userId === userId)
        );
        appendLog(draft, {
          userId,
          type: 'connection',
          platform: removedPlatform,
          status: 'warning',
          message: `Removed ${removedLabel}.`,
        });
      }
    });

    if (!removedLabel) {
      res.status(404).json({ error: 'Connection not found.' });
      return;
    }

    res.json({ ok: true });
  }));

  app.post('/api/connections/ping-preview', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const platform = req.body?.platform as PlatformId;
    if (!ALL_PLATFORMS.includes(platform)) {
      res.status(400).json({ error: 'Unsupported platform.' });
      return;
    }

    const validation = validateAndSanitizeCredentials(platform, req.body?.credentials);
    if (validation.ok === false) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const result: ConnectionPingResult = await pingConnectionAccount({
      platform,
      credentials: validation.sanitizedCreds,
    });

    res.json({ result });
  }));

  app.post('/api/connections/:id/ping', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const connId = req.params.id;
    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const existing = db.connections.find((c) => c.id === connId && c.userId === userId);
    if (!existing) {
      res.status(404).json({ error: 'Connection account not found.' });
      return;
    }

    const creds = decryptCredentials(existing.encryptedCredentials);
    if (!creds) {
      res.json({
        result: {
          ok: false,
          platform: existing.platform,
          accountId: existing.id,
          accountLabel: existing.accountLabel,
          latencyMs: 1,
          message:
            'Stored credentials could not be decrypted. Edit and re-save this account or set ENCRYPTION_KEY.',
          checkedAt: new Date().toISOString(),
        } satisfies ConnectionPingResult,
      });
      return;
    }

    const result = await pingConnectionAccount({
      platform: existing.platform,
      credentials: creds,
      accountId: existing.id,
      accountLabel: existing.accountLabel,
    });

    await saveDb((draft) => {
      appendLog(draft, {
        userId,
        type: 'connection',
        platform: existing.platform,
        status: result.ok ? 'success' : 'error',
        httpStatus: result.httpStatus,
        message: `Ping test (${existing.accountLabel}): ${result.message} (${result.latencyMs}ms)`,
      });
    }).catch(() => {});

    res.json({ result });
  }));

  // --- Copyright-Free Stock & Editorial Image Search ---
  app.post('/api/images/search', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 120) : '';
    if (!query) {
      res.status(400).json({ error: 'Search keywords are required.' });
      return;
    }

    try {
      const images = await searchCopyrightFreeImages(query, 8);
      res.json({ images });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to search copyright-free images.',
      });
    }
  }));

  // --- Gemini Research & Generation Routes ---
  app.post('/api/generate', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim().slice(0, 80) : '';
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 200) : '';
    const customInstruction =
      typeof req.body?.customInstruction === 'string'
        ? req.body.customInstruction.trim().slice(0, 1000)
        : '';
    const rawImageUrl =
      typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim().slice(0, 2048) : '';
    const autoAttachFreeImage = req.body?.autoAttachFreeImage !== false;

    if (!niche) {
      res.status(400).json({ error: 'Please select a niche or category.' });
      return;
    }

    let validImageUrl: string | undefined;
    if (rawImageUrl) {
      const parsed = validatePublicHttpsUrl(rawImageUrl);
      if (!parsed) {
        res.status(400).json({ error: 'Post image URL must be a valid public HTTPS URL.' });
        return;
      }
      validImageUrl = parsed.toString();
    }

    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const recentUserTopics = db.posts
      .filter((p) => p.userId === userId)
      .slice(0, 15)
      .map((p) => p.topic);

    try {
      const generated = await researchAndGenerateBundle({
        niche,
        topic: topic || undefined,
        customInstruction: customInstruction || undefined,
        imageUrl: validImageUrl,
        autoAttachFreeImage,
        avoidTopics: topic ? [] : recentUserTopics,
      });

      const nowIso = new Date().toISOString();
      const post: PostRecord = {
        id: `post_${crypto.randomUUID()}`,
        userId,
        topic: generated.chosenTopic,
        niche,
        customInstruction: customInstruction || undefined,
        status: 'draft',
        sourceMode: 'manual',
        sources: generated.sources,
        content: generated.content,
        publishResults: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await saveDb((draft) => {
        draft.posts.unshift(post);
        for (const note of generated.failoverNotes) {
          appendLog(draft, {
            userId,
            type: 'failover',
            platform: 'gemini',
            postId: post.id,
            status: 'warning',
            message: note,
          });
        }
        appendLog(draft, {
          userId,
          type: 'research',
          platform: 'gemini',
          postId: post.id,
          status: 'success',
          message: `Researched "${post.topic}" via Gemini key slot #${generated.keySlotUsed} with ${post.sources.length} Google Search grounding sources.`,
        });
      });

      res.status(201).json({ post });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate content.';
      await saveDb((draft) => {
        appendLog(draft, {
          userId,
          type: 'research',
          platform: 'gemini',
          status: 'error',
          message,
        });
      }).catch(() => {});
      res.status(502).json({ error: message });
    }
  }));

  // --- Post History & Publishing Routes ---
  app.get('/api/posts', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const posts = db.posts.filter((p) => p.userId === userId).slice(0, 100);
    res.json({ posts });
  }));

  app.patch('/api/posts/:id', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const postId = req.params.id;
    const contentUpdate = req.body?.content;

    if (!contentUpdate || typeof contentUpdate !== 'object') {
      res.status(400).json({ error: 'Content update payload is required.' });
      return;
    }

    let updatedPost: PostRecord | null = null;

    await saveDb((draft) => {
      const post = draft.posts.find((p) => p.id === postId && p.userId === userId);
      if (!post) return;

      if (typeof contentUpdate.seoTitle === 'string') {
        post.content.seoTitle = contentUpdate.seoTitle.slice(0, 140);
      }
      if (typeof contentUpdate.metaDescription === 'string') {
        post.content.metaDescription = contentUpdate.metaDescription.slice(0, 220);
      }
      if (typeof contentUpdate.bloggerArticleText === 'string') {
        post.content.bloggerArticleText = contentUpdate.bloggerArticleText.slice(0, 20000);
      }
      if (typeof contentUpdate.blueskyPost === 'string') {
        post.content.blueskyPost = contentUpdate.blueskyPost.slice(0, 300);
      }
      if (typeof contentUpdate.facebookPost === 'string') {
        post.content.facebookPost = contentUpdate.facebookPost.slice(0, 5000);
      }
      if (typeof contentUpdate.instagramCaption === 'string') {
        post.content.instagramCaption = contentUpdate.instagramCaption.slice(0, 2200);
      }
      if (typeof contentUpdate.xPost === 'string') {
        post.content.xPost = contentUpdate.xPost.slice(0, 280);
      }
      if (typeof contentUpdate.linkedinPost === 'string') {
        post.content.linkedinPost = contentUpdate.linkedinPost.slice(0, 3000);
      }
      if (typeof contentUpdate.threadsPost === 'string') {
        post.content.threadsPost = contentUpdate.threadsPost.slice(0, 500);
      }
      if (typeof contentUpdate.socialTeaser === 'string') {
        post.content.socialTeaser = contentUpdate.socialTeaser.slice(0, 320);
      }
      if (Array.isArray(contentUpdate.xThread)) {
        post.content.xThread = contentUpdate.xThread
          .slice(0, 5)
          .map((t: unknown) => String(t ?? '').slice(0, 280));
      }
      if (Array.isArray(contentUpdate.bloggerTags)) {
        post.content.bloggerTags = contentUpdate.bloggerTags
          .slice(0, 8)
          .map((t: unknown) => String(t ?? '').trim().slice(0, 40))
          .filter(Boolean);
      }
      if (typeof contentUpdate.imagePrompt === 'string') {
        post.content.imagePrompt = contentUpdate.imagePrompt.slice(0, 500);
      }
      if (typeof contentUpdate.imageSource === 'string') {
        post.content.imageSource = contentUpdate.imageSource.slice(0, 60);
      }
      if (typeof contentUpdate.imageLicense === 'string') {
        post.content.imageLicense = contentUpdate.imageLicense.slice(0, 80);
      }
      if (typeof contentUpdate.imageAttribution === 'string') {
        post.content.imageAttribution = contentUpdate.imageAttribution.slice(0, 140);
      }
      if (contentUpdate.blogPostUrl === null || typeof contentUpdate.blogPostUrl === 'string') {
        const trimmedBlogUrl =
          typeof contentUpdate.blogPostUrl === 'string' ? contentUpdate.blogPostUrl.trim() : '';
        if (!trimmedBlogUrl) {
          post.content.blogPostUrl = undefined;
        } else {
          const validBlog = validatePublicHttpsUrl(trimmedBlogUrl);
          if (validBlog) {
            post.content.blogPostUrl = validBlog.toString();
          }
        }
      }
      if (contentUpdate.imageUrl === null || typeof contentUpdate.imageUrl === 'string') {
        const trimmedImg = typeof contentUpdate.imageUrl === 'string' ? contentUpdate.imageUrl.trim() : '';
        if (!trimmedImg) {
          post.content.imageUrl = undefined;
          post.content.imageSource = undefined;
          post.content.imageLicense = undefined;
          post.content.imageAttribution = undefined;
        } else {
          const valid = validatePublicHttpsUrl(trimmedImg);
          if (valid) {
            post.content.imageUrl = valid.toString();
          }
        }
      }
      post.updatedAt = new Date().toISOString();
      updatedPost = post;
    });

    if (!updatedPost) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    res.json({ post: updatedPost });
  }));

  app.post('/api/posts/:id/publish', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const postId = req.params.id;
    const requestedPlatforms = validatePlatformsArray(req.body?.platforms);
    const allConnectedPlatforms = Boolean(req.body?.allConnectedPlatforms);
    const useXThread = Boolean(req.body?.useXThread);
    const linkSocialToBlog = req.body?.linkSocialToBlog !== false;
    const includeImage = req.body?.includeImage !== false;

    const db = await refreshDbFromD1();
    const post = db.posts.find((p) => p.id === postId && p.userId === userId);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    const userConns = db.connections.filter((c) => c.userId === userId);
    const connectedEnabledPlatforms = Array.from(
      new Set(userConns.filter((c) => c.enabled).map((c) => c.platform))
    );

    if (connectedEnabledPlatforms.length === 0) {
      res.status(400).json({
        error: 'No connected & enabled apps found. Add your blog or social media accounts in Connections first.',
      });
      return;
    }

    const targetPlatforms = allConnectedPlatforms
      ? connectedEnabledPlatforms
      : requestedPlatforms.filter((p) => connectedEnabledPlatforms.includes(p));

    if (targetPlatforms.length === 0) {
      res.status(400).json({
        error: 'Select at least one connected & enabled platform to publish.',
      });
      return;
    }

    const newResults: PlatformPublishResult[] = [];
    const orderedPlatforms = linkSocialToBlog
      ? sortPlatformsBlogFirst(targetPlatforms)
      : targetPlatforms;

    const priorBlogResult = post.publishResults.find(
      (r) =>
        (r.platform === 'blogger' || r.platform === 'wordpress') &&
        r.status === 'success' &&
        Boolean(r.remoteUrl)
    );
    let activeBlogUrl = post.content.blogPostUrl || priorBlogResult?.remoteUrl || '';

    for (const platform of orderedPlatforms) {
      const isBlogPlatform = platform === 'blogger' || platform === 'wordpress';
      const baseContent =
        linkSocialToBlog && !isBlogPlatform && activeBlogUrl
          ? buildBlogLinkedSocialContent(post.content, activeBlogUrl)
          : post.content;
      const contentForPlatform = includeImage
        ? baseContent
        : {
            ...baseContent,
            imageUrl: undefined,
            imageAttribution: undefined,
          };

      const outcome = await publishWithFailover({
        platform,
        connections: userConns,
        content: contentForPlatform,
        sources: post.sources,
        useXThread,
      });
      newResults.push(outcome.result);

      if (isBlogPlatform && outcome.result.status === 'success' && outcome.result.remoteUrl) {
        activeBlogUrl = outcome.result.remoteUrl;
      }

      await saveDb((draft) => {
        if (outcome.failoverNotes && outcome.failoverNotes.length > 0) {
          for (const note of outcome.failoverNotes) {
            appendLog(draft, {
              userId,
              type: 'failover',
              platform,
              postId: post.id,
              status: 'warning',
              message: note,
            });
          }
        }
        appendLog(draft, {
          userId,
          type: outcome.result.status === 'rate_limited' ? 'rate_limit' : 'publish',
          platform,
          postId: post.id,
          status:
            outcome.result.status === 'success'
              ? 'success'
              : outcome.result.status === 'skipped' || outcome.result.status === 'rate_limited'
                ? 'warning'
                : 'error',
          message: outcome.result.message,
          httpStatus: outcome.result.httpStatus,
          rateLimitRemaining: outcome.rateLimitRemaining,
          rateLimitResetAt: outcome.rateLimitResetAt,
        });
      });
    }

    let updatedPost: PostRecord | null = null;
    await saveDb((draft) => {
      const target = draft.posts.find((p) => p.id === postId && p.userId === userId);
      if (!target) return;

      const merged = [...target.publishResults];
      for (const r of newResults) {
        const idx = merged.findIndex((m) => m.platform === r.platform);
        if (idx >= 0) merged[idx] = r;
        else merged.push(r);
      }
      target.publishResults = merged;
      if (activeBlogUrl) {
        target.content.blogPostUrl = activeBlogUrl;
      }

      const successes = merged.filter((m) => m.status === 'success').length;
      const failures = merged.filter(
        (m) => m.status === 'failed' || m.status === 'rate_limited'
      ).length;

      let status: PostStatus = 'draft';
      if (successes > 0 && failures === 0) status = 'published';
      else if (successes > 0 && failures > 0) status = 'partial';
      else if (failures > 0) status = 'failed';

      target.status = status;
      target.updatedAt = new Date().toISOString();
      updatedPost = target;
    });

    res.json({
      post: updatedPost,
      results: newResults,
      blogPostUrl: activeBlogUrl || null,
    });
  }));

  app.delete('/api/posts/:id', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const postId = req.params.id;
    let deleted = false;

    await saveDb((draft) => {
      const before = draft.posts.length;
      draft.posts = draft.posts.filter((p) => !(p.id === postId && p.userId === userId));
      deleted = draft.posts.length < before;
    });

    if (!deleted) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    res.json({ ok: true });
  }));

  // --- 24-Hour Automated Daily Scheduler Routes ---
  app.get('/api/schedules', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const schedules = db.schedules.filter((s) => s.userId === userId);
    res.json({ schedules });
  }));

  app.post('/api/schedules', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const niche = typeof req.body?.niche === 'string' ? req.body.niche.trim().slice(0, 80) : '';
    const customKeywords =
      typeof req.body?.customKeywords === 'string' ? req.body.customKeywords.trim().slice(0, 180) : '';
    const customInstruction =
      typeof req.body?.customInstruction === 'string'
        ? req.body.customInstruction.trim().slice(0, 1000)
        : '';
    const postsPerDay = Number(req.body?.postsPerDay);
    const targetPlatforms = validatePlatformsArray(req.body?.targetPlatforms);
    const allConnectedPlatforms = Boolean(req.body?.allConnectedPlatforms);
    const publishBlogFirst = req.body?.publishBlogFirst !== false;
    const autoAttachFreeImage = req.body?.autoAttachFreeImage !== false;

    if (!niche) {
      res.status(400).json({ error: 'Niche is required.' });
      return;
    }
    if (!Number.isInteger(postsPerDay) || postsPerDay < 1 || postsPerDay > 12) {
      res.status(400).json({ error: 'Posts per day must be an integer between 1 and 12.' });
      return;
    }
    if (!allConnectedPlatforms && targetPlatforms.length === 0) {
      res.status(400).json({
        error: 'Select at least one connected platform or enable auto-publish to all connected apps.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const intervalMs = Math.round((24 / postsPerDay) * 3600 * 1000);
    const nextRunAt = new Date(Date.now() + intervalMs).toISOString();

    const schedule = {
      id: `sched_${crypto.randomUUID()}`,
      userId,
      name: name || `${niche} Auto-Dispatch`,
      niche,
      customKeywords,
      customInstruction: customInstruction || undefined,
      postsPerDay,
      targetPlatforms,
      allConnectedPlatforms,
      publishBlogFirst,
      autoAttachFreeImage,
      active: true,
      lastRunAt: null,
      nextRunAt,
      recentTopics: [],
      totalRuns: 0,
      createdAt: nowIso,
    };

    await saveDb((draft) => {
      draft.schedules.unshift(schedule);
      appendLog(draft, {
        userId,
        type: 'scheduler',
        platform: 'system',
        scheduleId: schedule.id,
        status: 'success',
        message: `Created 24h schedule "${schedule.name}" (${postsPerDay} posts/day across ${
          allConnectedPlatforms ? 'all connected apps' : targetPlatforms.join(', ')
        }).`,
      });
    });

    res.status(201).json({ schedule });
  }));

  app.patch('/api/schedules/:id/toggle', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const schedId = req.params.id;
    const active = Boolean(req.body?.active);
    let updated = null;

    await saveDb((draft) => {
      const sched = draft.schedules.find((s) => s.id === schedId && s.userId === userId);
      if (sched) {
        sched.active = active;
        updated = sched;
      }
    });

    if (!updated) {
      res.status(404).json({ error: 'Schedule not found.' });
      return;
    }
    res.json({ schedule: updated });
  }));

  app.post('/api/schedules/:id/run', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const schedId = req.params.id;
    const db = await refreshDbFromD1();
    const schedule = db.schedules.find((s) => s.id === schedId && s.userId === userId);
    if (!schedule) {
      res.status(404).json({ error: 'Schedule not found.' });
      return;
    }

    const result = await runScheduleNow(schedule);
    if (result.error) {
      res.status(502).json({ error: result.error });
      return;
    }
    res.json({ post: result.post });
  }));

  app.delete('/api/schedules/:id', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const schedId = req.params.id;
    let deleted = false;

    await saveDb((draft) => {
      const before = draft.schedules.length;
      draft.schedules = draft.schedules.filter((s) => !(s.id === schedId && s.userId === userId));
      deleted = draft.schedules.length < before;
    });

    if (!deleted) {
      res.status(404).json({ error: 'Schedule not found.' });
      return;
    }
    res.json({ ok: true });
  }));

  // --- Cron Job Endpoint ---
  app.post('/api/cron/run', requireD1, asyncHandler(async (req, res) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = req.headers.authorization ?? '';

    if (cronSecret && authHeader.startsWith('Bearer ')) {
      const candidate = authHeader.slice('Bearer '.length).trim();
      const a = Buffer.from(candidate, 'utf8');
      const b = Buffer.from(cronSecret, 'utf8');
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        const stats = await runDueSchedules();
        res.json({ ok: true, ...stats });
        return;
      }
    }

    await new Promise<void>((resolve, reject) => {
      void requireAuth(req as AuthenticatedRequest, res, (err?: unknown) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });

    const userId = (req as AuthenticatedRequest).user?.id;
    if (!userId || res.headersSent) {
      return;
    }
    const stats = await runDueSchedules(userId);
    res.json({ ok: true, ...stats });
  }));

  // --- Activity & Rate-Limit Logs ---
  app.get('/api/logs', requireAuth, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const userId = req.user!.id;
    const db = await refreshDbFromD1();
    const logs = db.logs.filter((l) => l.userId === userId).slice(0, 150);
    res.json({ logs });
  }));

  // --- Admin Backend Console & Dynamic CMS Routes ---
  app.post('/api/admin/login', requireD1, asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Admin email and password are required.' });
      return;
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';

    if (envPass.length > 0) {
      const passOk = verifyEnvPasscode(password, envPass);
      const emailOk = !envEmail || email === envEmail;
      if (!passOk || !emailOk) {
        res.status(401).json({ error: 'Invalid admin email or passcode.' });
        return;
      }
      const adminUser = await ensureAdminWorkspaceUser(email);
      res.json({
        adminToken: signAdminToken(email),
        email,
        token: signSessionToken(adminUser),
        user: toPublicUser(adminUser),
      });
      return;
    }

    const db = await refreshDbFromD1();
    const matchedAdminCred =
      db.adminCredential !== null &&
      db.adminCredential.email === email &&
      verifyPassword(password, db.adminCredential.passwordHash);

    const matchedAdminUser = db.users.find(
      (u) =>
        u.email === email &&
        u.role === 'admin' &&
        u.approvalStatus === 'approved' &&
        Boolean(u.passwordHash) &&
        verifyPassword(password, u.passwordHash!)
    );

    if (!matchedAdminCred && !matchedAdminUser) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    const adminUser = await ensureAdminWorkspaceUser(email);
    res.json({
      adminToken: signAdminToken(email),
      email,
      token: signSessionToken(adminUser),
      user: toPublicUser(adminUser),
    });
  }));

  app.put('/api/admin/site-config', requireD1, requireAdmin, asyncHandler<AdminRequest>(async (req, res) => {
    if (req.body?.reset === true) {
      const defaults = createDefaultSiteConfig();
      await saveDb((draft) => {
        draft.siteConfig = defaults;
      });
      res.json({ siteConfig: defaults });
      return;
    }

    const incoming = req.body?.siteConfig as Partial<SiteConfig> | undefined;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'siteConfig object is required.' });
      return;
    }

    const pickStr = (val: unknown, fallback: string, maxLen = 400): string =>
      typeof val === 'string' && val.trim() ? val.trim().slice(0, maxLen) : fallback;

    let nextCanonicalUrl: string | undefined;
    if ('canonicalUrl' in incoming) {
      const rawCanonical =
        typeof incoming.canonicalUrl === 'string' ? incoming.canonicalUrl.trim() : '';
      if (!rawCanonical) {
        nextCanonicalUrl = '';
      } else {
        try {
          const parsed = new URL(rawCanonical);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            res.status(400).json({ error: 'Canonical URL must start with https:// or http://.' });
            return;
          }
          nextCanonicalUrl = parsed.toString().replace(/\/+$/, '');
        } catch {
          res.status(400).json({ error: 'Canonical URL must be a valid URL (e.g. https://yourdomain.com).' });
          return;
        }
      }
    }

    let nextSiteIconDataUrl: string | undefined;
    if ('siteIconDataUrl' in incoming) {
      const iconCheck = validateSiteIconDataUrl(incoming.siteIconDataUrl);
      if (iconCheck.ok === false) {
        res.status(400).json({ error: iconCheck.error });
        return;
      }
      nextSiteIconDataUrl = iconCheck.dataUrl;
    }

    let nextSupportEmail: string | undefined;
    if ('supportEmail' in incoming) {
      const rawEmail = typeof incoming.supportEmail === 'string' ? incoming.supportEmail.trim() : '';
      if (!rawEmail) {
        nextSupportEmail = '';
      } else if (!isValidEmail(rawEmail)) {
        res.status(400).json({ error: 'Support email must be a valid email address.' });
        return;
      } else {
        nextSupportEmail = rawEmail.slice(0, 160);
      }
    }

    let nextSupportUrl: string | undefined;
    if ('supportUrl' in incoming) {
      const rawUrl = typeof incoming.supportUrl === 'string' ? incoming.supportUrl.trim() : '';
      if (!rawUrl) {
        nextSupportUrl = '';
      } else {
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            res.status(400).json({ error: 'Support URL must start with https:// or http://.' });
            return;
          }
          nextSupportUrl = parsed.toString();
        } catch {
          res.status(400).json({ error: 'Support URL must be a valid URL (e.g. https://t.me/support).' });
          return;
        }
      }
    }

    let updatedConfig: SiteConfig | null = null;

    await saveDb((draft) => {
      const cur = draft.siteConfig;
      const nextNiches = Array.isArray(incoming.niches)
        ? incoming.niches
            .map((n) => String(n ?? '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 40)
        : cur.niches;

      const nextHighlights = Array.isArray(incoming.heroHighlights)
        ? incoming.heroHighlights
            .map((h) => String(h ?? '').trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 6)
        : cur.heroHighlights;

      const nextFeatureCards = Array.isArray(incoming.featureCards)
        ? incoming.featureCards.slice(0, 4).map((card, idx) => {
            const base = cur.featureCards[idx] ?? cur.featureCards[0];
            return {
              kicker: pickStr(card?.kicker, base.kicker, 60),
              title: pickStr(card?.title, base.title, 140),
              description: pickStr(card?.description, base.description, 450),
              footer: pickStr(card?.footer, base.footer, 140),
            };
          })
        : cur.featureCards;

      const nextWorkflowSteps = Array.isArray(incoming.workflowSteps)
        ? incoming.workflowSteps.slice(0, 3).map((step, idx) => {
            const base = cur.workflowSteps[idx] ?? cur.workflowSteps[0];
            return {
              stepLabel: pickStr(step?.stepLabel, base.stepLabel, 30),
              title: pickStr(step?.title, base.title, 120),
              description: pickStr(step?.description, base.description, 320),
            };
          })
        : cur.workflowSteps;

      const nextFaqItems = Array.isArray(incoming.faqItems)
        ? incoming.faqItems
            .slice(0, 10)
            .map((item) => ({
              question: typeof item?.question === 'string' ? item.question.trim().slice(0, 220) : '',
              answer: typeof item?.answer === 'string' ? item.answer.trim().slice(0, 1000) : '',
            }))
            .filter((item) => item.question.length > 0 && item.answer.length > 0)
        : cur.faqItems;

      draft.siteConfig = {
        appName: pickStr(incoming.appName, cur.appName, 60),
        navFeaturesLabel: pickStr(incoming.navFeaturesLabel, cur.navFeaturesLabel, 30),
        navWorkflowLabel: pickStr(incoming.navWorkflowLabel, cur.navWorkflowLabel, 30),
        navChannelsLabel: pickStr(incoming.navChannelsLabel, cur.navChannelsLabel, 30),
        navArchitectureLabel: pickStr(incoming.navArchitectureLabel, cur.navArchitectureLabel, 30),
        loginButtonLabel: pickStr(incoming.loginButtonLabel, cur.loginButtonLabel, 40),
        heroKicker: pickStr(incoming.heroKicker, cur.heroKicker, 120),
        heroHeadline: pickStr(incoming.heroHeadline, cur.heroHeadline, 180),
        heroSubtitle: pickStr(incoming.heroSubtitle, cur.heroSubtitle, 500),
        heroPrimaryCta: pickStr(incoming.heroPrimaryCta, cur.heroPrimaryCta, 60),
        heroHighlights: nextHighlights.length > 0 ? nextHighlights : cur.heroHighlights,
        featuresKicker: pickStr(incoming.featuresKicker, cur.featuresKicker, 80),
        featuresHeading: pickStr(incoming.featuresHeading, cur.featuresHeading, 180),
        featureCards: nextFeatureCards,
        workflowKicker: pickStr(incoming.workflowKicker, cur.workflowKicker, 80),
        workflowHeading: pickStr(incoming.workflowHeading, cur.workflowHeading, 180),
        workflowSteps: nextWorkflowSteps,
        channelsKicker: pickStr(incoming.channelsKicker, cur.channelsKicker, 80),
        channelsHeading: pickStr(incoming.channelsHeading, cur.channelsHeading, 180),
        architectureKicker: pickStr(incoming.architectureKicker, cur.architectureKicker, 80),
        architectureHeading: pickStr(incoming.architectureHeading, cur.architectureHeading, 180),
        architectureDescription: pickStr(
          incoming.architectureDescription,
          cur.architectureDescription,
          450
        ),
        faqKicker: pickStr(incoming.faqKicker, cur.faqKicker, 80),
        faqHeading: pickStr(incoming.faqHeading, cur.faqHeading, 180),
        faqItems: nextFaqItems.length > 0 ? nextFaqItems : cur.faqItems,
        footerTagline: pickStr(incoming.footerTagline, cur.footerTagline, 180),
        copyrightText: pickStr(incoming.copyrightText, cur.copyrightText, 240),
        supportLabel: pickStr(incoming.supportLabel, cur.supportLabel, 60),
        supportEmail: nextSupportEmail !== undefined ? nextSupportEmail : cur.supportEmail ?? '',
        supportUrl: nextSupportUrl !== undefined ? nextSupportUrl : cur.supportUrl ?? '',
        supportHours:
          typeof incoming.supportHours === 'string'
            ? incoming.supportHours.trim().slice(0, 140)
            : cur.supportHours ?? '',
        supportContent:
          typeof incoming.supportContent === 'string'
            ? incoming.supportContent.trim().slice(0, 15000)
            : cur.supportContent,
        privacyPolicyLabel: pickStr(incoming.privacyPolicyLabel, cur.privacyPolicyLabel, 60),
        privacyPolicyContent: pickStr(
          incoming.privacyPolicyContent,
          cur.privacyPolicyContent,
          15000
        ),
        termsLabel: pickStr(incoming.termsLabel, cur.termsLabel, 60),
        termsContent: pickStr(incoming.termsContent, cur.termsContent, 15000),
        siteIconDataUrl:
          nextSiteIconDataUrl !== undefined ? nextSiteIconDataUrl : cur.siteIconDataUrl ?? '',
        seoTitle: pickStr(incoming.seoTitle, cur.seoTitle, 120),
        seoDescription: pickStr(incoming.seoDescription, cur.seoDescription, 320),
        seoKeywords:
          typeof incoming.seoKeywords === 'string'
            ? incoming.seoKeywords.trim().slice(0, 600)
            : cur.seoKeywords,
        canonicalUrl:
          nextCanonicalUrl !== undefined ? nextCanonicalUrl : cur.canonicalUrl ?? '',
        googleSiteVerification:
          typeof incoming.googleSiteVerification === 'string'
            ? incoming.googleSiteVerification.trim().slice(0, 140)
            : cur.googleSiteVerification ?? '',
        bingSiteVerification:
          typeof incoming.bingSiteVerification === 'string'
            ? incoming.bingSiteVerification.trim().slice(0, 140)
            : cur.bingSiteVerification ?? '',
        robotsIndex:
          typeof incoming.robotsIndex === 'boolean' ? incoming.robotsIndex : cur.robotsIndex,
        niches: nextNiches.length > 0 ? nextNiches : cur.niches,
        updatedAt: new Date().toISOString(),
      };
      updatedConfig = draft.siteConfig;
    });

    res.json({ siteConfig: updatedConfig });
  }));

  app.post('/api/admin/workspace-session', requireD1, requireAdmin, asyncHandler<AdminRequest>(async (req, res) => {
    const adminEmail = (req.adminEmail ?? '').trim().toLowerCase();
    if (!adminEmail) {
      res.status(400).json({ error: 'Admin email is unavailable in session.' });
      return;
    }

    try {
      const adminUser = await ensureAdminWorkspaceUser(adminEmail);
      const token = signSessionToken(adminUser);
      res.json({ token, user: toPublicUser(adminUser) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to initialize admin workspace.',
      });
    }
  }));

  app.patch('/api/admin/users/:id/approval', requireD1, requireAdmin, asyncHandler<AdminRequest>(async (req, res) => {
    const targetUserId = req.params.id;
    const statusInput = req.body?.approvalStatus as UserApprovalStatus;
    if (!['pending', 'approved', 'rejected'].includes(statusInput)) {
      res.status(400).json({ error: 'approvalStatus must be pending, approved, or rejected.' });
      return;
    }

    let updatedUser: StoredUser | null = null;
    await saveDb((draft) => {
      const target = draft.users.find((u) => u.id === targetUserId);
      if (target) {
        target.approvalStatus = statusInput;
        updatedUser = target;
      }
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ user: toPublicUser(updatedUser) });
  }));

  app.post('/api/admin/users/:id/reset-password', requireD1, requireAdmin, asyncHandler<AdminRequest>(async (req, res) => {
    const targetUserId = req.params.id;
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const db = await refreshDbFromD1();
    const existing = db.users.find((u) => u.id === targetUserId);
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (existing.role === 'admin') {
      res.status(403).json({
        error: 'Administrator credentials are managed via environment secrets or database configuration.',
      });
      return;
    }

    const nextHash = hashPassword(newPassword);
    let updatedEmail = existing.email;

    await saveDb((draft) => {
      const target = draft.users.find((u) => u.id === targetUserId);
      if (!target) return;
      target.passwordHash = nextHash;
      updatedEmail = target.email;
      appendLog(draft, {
        userId: target.id,
        type: 'connection',
        platform: 'system',
        status: 'warning',
        message: 'Administrator reset account password.',
      });
    });

    res.json({
      ok: true,
      message: `Password reset for ${updatedEmail}. Existing passwords remain hidden and salted with scrypt.`,
    });
  }));

  app.post('/api/admin/ping-keys', requireAdmin, asyncHandler<AdminRequest>(async (_req, res) => {
    const items: SystemKeyPingItem[] = [];
    const checkedAt = new Date().toISOString();

    // 1. Cloudflare D1 Database Ping
    if (isD1Configured()) {
      const started = Date.now();
      try {
        await d1Query('SELECT 1 AS ok');
        items.push({
          id: 'cloudflare-d1',
          service: 'd1',
          label: 'Cloudflare D1 Database',
          configured: true,
          ok: true,
          httpStatus: 200,
          latencyMs: Math.max(1, Date.now() - started),
          message: 'Ping OK — Cloudflare D1 SQL API responded to SELECT 1.',
          checkedAt,
        });
      } catch (err) {
        items.push({
          id: 'cloudflare-d1',
          service: 'd1',
          label: 'Cloudflare D1 Database',
          configured: true,
          ok: false,
          latencyMs: Math.max(1, Date.now() - started),
          message: err instanceof Error ? err.message : 'Cloudflare D1 ping failed.',
          checkedAt,
        });
      }
    } else {
      items.push({
        id: 'cloudflare-d1',
        service: 'd1',
        label: 'Cloudflare D1 Database',
        configured: false,
        ok: false,
        latencyMs: 0,
        message: 'Cloudflare D1 secrets not configured.',
        checkedAt,
      });
    }

    // 2. Gemini API Keys Pool Ping
    const geminiPings = await pingConfiguredGeminiKeys();
    if (geminiPings.length === 0) {
      items.push({
        id: 'gemini-slot-1',
        service: 'gemini',
        label: 'GEMINI_API_KEY',
        configured: false,
        ok: false,
        latencyMs: 0,
        message: 'No Gemini API keys configured in Environment Secrets.',
        checkedAt,
      });
    } else {
      for (const gp of geminiPings) {
        items.push({
          id: `gemini-slot-${gp.slot}`,
          service: 'gemini',
          label: `Gemini API Key Slot #${gp.slot}`,
          configured: true,
          ok: gp.ok,
          httpStatus: gp.ok ? 200 : undefined,
          latencyMs: gp.latencyMs,
          message: gp.message,
          checkedAt: gp.checkedAt,
        });
      }
    }

    // 3. Pexels Stock Photo API Key Ping (Optional)
    const pexelsKey = process.env.PEXELS_API_KEY?.trim();
    if (pexelsKey) {
      const started = Date.now();
      try {
        const pexRes = await fetch('https://api.pexels.com/v1/search?query=news&per_page=1', {
          headers: { Authorization: pexelsKey },
          signal: AbortSignal.timeout(10000),
        });
        items.push({
          id: 'pexels-api',
          service: 'pexels',
          label: 'PEXELS_API_KEY',
          configured: true,
          ok: pexRes.ok,
          httpStatus: pexRes.status,
          latencyMs: Math.max(1, Date.now() - started),
          message: pexRes.ok
            ? 'Ping OK — Pexels API key verified.'
            : `Pexels API returned HTTP ${pexRes.status}.`,
          checkedAt,
        });
      } catch (err) {
        items.push({
          id: 'pexels-api',
          service: 'pexels',
          label: 'PEXELS_API_KEY',
          configured: true,
          ok: false,
          latencyMs: Math.max(1, Date.now() - started),
          message: err instanceof Error ? err.message : 'Pexels API unreachable.',
          checkedAt,
        });
      }
    } else {
      items.push({
        id: 'pexels-api',
        service: 'pexels',
        label: 'PEXELS_API_KEY (Optional)',
        configured: false,
        ok: false,
        latencyMs: 0,
        message: 'Not set (Wikimedia & Openverse remain active without a key).',
        checkedAt,
      });
    }

    // 4. Pixabay Stock Photo API Key Ping (Optional)
    const pixabayKey = process.env.PIXABAY_API_KEY?.trim();
    if (pixabayKey) {
      const started = Date.now();
      try {
        const pixRes = await fetch(
          `https://pixabay.com/api/?key=${encodeURIComponent(pixabayKey)}&q=news&per_page=3`,
          { signal: AbortSignal.timeout(10000) }
        );
        items.push({
          id: 'pixabay-api',
          service: 'pixabay',
          label: 'PIXABAY_API_KEY',
          configured: true,
          ok: pixRes.ok,
          httpStatus: pixRes.status,
          latencyMs: Math.max(1, Date.now() - started),
          message: pixRes.ok
            ? 'Ping OK — Pixabay API key verified.'
            : `Pixabay API returned HTTP ${pixRes.status}.`,
          checkedAt,
        });
      } catch (err) {
        items.push({
          id: 'pixabay-api',
          service: 'pixabay',
          label: 'PIXABAY_API_KEY',
          configured: true,
          ok: false,
          latencyMs: Math.max(1, Date.now() - started),
          message: err instanceof Error ? err.message : 'Pixabay API unreachable.',
          checkedAt,
        });
      }
    } else {
      items.push({
        id: 'pixabay-api',
        service: 'pixabay',
        label: 'PIXABAY_API_KEY (Optional)',
        configured: false,
        ok: false,
        latencyMs: 0,
        message: 'Not set (Wikimedia & Openverse remain active without a key).',
        checkedAt,
      });
    }

    res.json({ items, checkedAt });
  }));

  app.get('/api/admin/overview', requireD1, requireAdmin, asyncHandler<AdminRequest>(async (req, res) => {
    const db = await refreshDbFromD1();
    const geminiSlots = getConfiguredGeminiKeys().length;
    const pendingUsers = db.users.filter((u) => u.approvalStatus === 'pending').length;

    res.json({
      adminEmail: req.adminEmail,
      runtime: {
        nodeVersion: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        passwordHashing: 'scrypt (64-byte derived + 16-byte salt)',
        sessionSigning: 'HMAC-SHA256 Bearer Token',
        cronIntervalSeconds: 60,
        geminiKeySlotsConfigured: geminiSlots,
        database: getDatabaseStatus(),
        envStatus: {
          geminiApiKey: geminiSlots > 0,
          geminiKeySlots: geminiSlots,
          pixabayApiKeyConfigured: Boolean(process.env.PIXABAY_API_KEY?.trim()),
          pexelsApiKeyConfigured: Boolean(process.env.PEXELS_API_KEY?.trim()),
          encryptionKeyMode: process.env.ENCRYPTION_KEY?.trim() ? 'env' : 'ephemeral-memory',
          sessionSecretMode: process.env.SESSION_SECRET?.trim() ? 'env' : 'ephemeral-memory',
          cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
          adminPasscodeMode: process.env.ADMIN_PASSCODE?.trim() ? 'env' : 'database',
        },
      },
      counts: {
        users: db.users.length,
        pendingUsers,
        connections: db.connections.length,
        posts: db.posts.length,
        schedules: db.schedules.length,
        logs: db.logs.length,
      },
      tables: {
        users: db.users.slice(0, 100).map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          role: u.role,
          approvalStatus: u.approvalStatus,
          isGuest: u.isGuest,
          createdAt: u.createdAt,
        })),
        connections: db.connections.slice(0, 50).map((c) => ({
          id: c.id,
          userId: c.userId,
          platform: c.platform,
          accountLabel: c.accountLabel,
          priority: c.priority ?? 1,
          enabled: c.enabled,
          maskedHint: c.maskedHint,
          updatedAt: c.updatedAt,
        })),
        posts: db.posts.slice(0, 50).map((p) => ({
          id: p.id,
          userId: p.userId,
          topic: p.topic,
          niche: p.niche,
          status: p.status,
          sourceMode: p.sourceMode,
          sourcesCount: p.sources.length,
          createdAt: p.createdAt,
        })),
        schedules: db.schedules.slice(0, 50).map((s) => ({
          id: s.id,
          userId: s.userId,
          name: s.name,
          niche: s.niche,
          postsPerDay: s.postsPerDay,
          targetPlatforms: s.targetPlatforms,
          active: s.active,
          totalRuns: s.totalRuns,
          nextRunAt: s.nextRunAt,
        })),
        logs: db.logs.slice(0, 50),
      },
      routes: [
        { method: 'GET', path: '/api/site-config', auth: 'Public', purpose: 'Serve live Admin-editable CMS copy, legal policies, and niches' },
        { method: 'GET', path: '/api/site-icon', auth: 'Public', purpose: 'Serve active or default site icon & favicon (supports ?download=1)' },
        { method: 'POST', path: '/api/auth/register', auth: 'Public', purpose: 'Register scrypt-hashed account awaiting admin approval' },
        { method: 'POST', path: '/api/auth/login', auth: 'Public', purpose: 'Unified login: automatically routes Admin secrets to Admin + Workspace dashboard or approved Members to User workspace' },
        { method: 'POST', path: '/api/connections', auth: 'User Bearer', purpose: 'Add primary or backup social account with priority' },
        { method: 'PUT', path: '/api/connections/:id', auth: 'User Bearer', purpose: 'Update encrypted credentials or failover priority' },
        { method: 'POST', path: '/api/connections/ping-preview', auth: 'User Bearer', purpose: 'Ping test unsaved social/blog API credentials before saving' },
        { method: 'POST', path: '/api/connections/:id/ping', auth: 'User Bearer', purpose: 'Ping test saved account connection and measure live API latency' },
        { method: 'POST', path: '/api/images/search', auth: 'User Bearer', purpose: 'Search copyright-free Wikimedia, Openverse, Pexels & Pixabay photos' },
        { method: 'POST', path: '/api/generate', auth: 'User Bearer', purpose: 'Run Gemini Search Grounding with custom instructions, free photo & multi-key failover' },
        { method: 'POST', path: '/api/posts/:id/publish', auth: 'User Bearer', purpose: 'Blog-first sequential publish + social teaser link sharing across 10 channels' },
        { method: 'POST', path: '/api/schedules', auth: 'User Bearer', purpose: 'Create 24-hour evenly spaced daily rule' },
        { method: 'POST', path: '/api/cron/run', auth: 'CRON_SECRET / User', purpose: 'Execute due automation schedules' },
        { method: 'PATCH', path: '/api/admin/users/:id/approval', auth: 'Admin Bearer', purpose: 'Approve, reject, or suspend registered member accounts' },
        { method: 'POST', path: '/api/admin/users/:id/reset-password', auth: 'Admin Bearer', purpose: 'Set a new scrypt-hashed password for a member account while keeping existing passwords hidden' },
        { method: 'POST', path: '/api/admin/ping-keys', auth: 'Admin Bearer', purpose: 'Live ping test for Cloudflare D1, Gemini key pool, Pexels & Pixabay keys' },
        { method: 'POST', path: '/api/admin/workspace-session', auth: 'Admin Bearer', purpose: 'Launch Admin directly into their own full publishing workspace' },
        { method: 'PUT', path: '/api/admin/site-config', auth: 'Admin Bearer', purpose: 'Dynamically update frontend & backend site settings' },
        { method: 'GET', path: '/api/admin/overview', auth: 'Admin Bearer', purpose: 'Inspect live sanitized backend state' },
      ],
      siteConfig: db.siteConfig,
    });
  }));

  startSchedulerCron();

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api')) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? ((err as { status: number }).status)
          : 500;
      if (status >= 500) {
        console.error(`API error on ${req.method} ${req.path}:`, err);
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : status >= 500
            ? 'Internal server error.'
            : 'Invalid request.';
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/', asyncHandler(async (req, res) => {
      const siteConfig = await loadSiteConfigLive().catch((err) => {
        console.error('Failed to load site config from D1 for HTML SSR:', err);
        return createDefaultSiteConfig();
      });
      const { origin, canonicalUrl } = resolveSiteOrigin(req, siteConfig);
      const rawHtml = await fs.readFile(path.resolve(process.cwd(), 'index.html'), 'utf8');
      const withSeo = injectSeoIntoHtml(rawHtml, siteConfig, origin, canonicalUrl);
      const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(transformed);
    }));

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexHtml = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
    app.use(express.static(distDir, { index: false }));
    app.get('/{*path}', asyncHandler(async (req, res) => {
      const siteConfig = await loadSiteConfigLive().catch((err) => {
        console.error('Failed to load site config from D1 for HTML SSR:', err);
        return createDefaultSiteConfig();
      });
      const { origin, canonicalUrl } = resolveSiteOrigin(req, siteConfig);
      const withSeo = injectSeoIntoHtml(distIndexHtml, siteConfig, origin, canonicalUrl);
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(withSeo);
    }));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PostPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

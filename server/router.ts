import crypto from 'node:crypto';
import {
  ALL_PLATFORMS,
  INBOX_PLATFORM_CAPABILITIES,
  PLATFORM_META,
  type ActivityLog,
  type CalendarQueueSettings,
  type ChatAgentConfig,
  type ChatAgentLanguage,
  type ChatAgentProduct,
  type ChatAgentStockStatus,
  type ChatAgentTone,
  type ConnectionPingResult,
  type ConnectionSummary,
  type CrmCustomerCategory,
  type CrmCustomerRecord,
  type CrmOrderRecord,
  type CrmOrderStatus,
  type CrmPlatform,
  type CustomPostRecord,
  type CustomPostRecurrence,
  type InboxAttachment,
  type InboxAttachmentType,
  type InboxConversationStatus,
  type InboxInternalNote,
  type InboxOverview,
  type InboxPriority,
  type InboxSearchMatch,
  type InboxSearchScope,
  type InboxSupportedPlatform,
  type SeoCaptionMode,
  type MediaFolderRecord,
  type MediaItemRecord,
  type MessagingChannelSummary,
  type PlatformId,
  type PlatformPublishResult,
  type PostRecord,
  type PostStatus,
  type RemoteDeletePlatformResult,
  type AnalyticsRange,
  type AutomationWorkflowRecord,
  type CampaignRecord,
  type CampaignStatus,
  type CampaignTrackingLink,
  type NotificationPreferences,
  type ReplyTemplateCategory,
  type SavedFilterPreset,
  type SavedReplyRecord,
  type SiteConfig,
  type SmmAiTaskType,
  type SmmCommentRecord,
  type SmmDashboardRange,
  type SmmPlatformId,
  type SmmSocialAccountSummary,
  type StaffPermissionKey,
  type StaffRole,
  type SystemKeyPingItem,
  type TeamTaskRecord,
  type TeamTaskStatus,
  type TeamTaskType,
  type UserApprovalStatus,
  type UserProfile,
  type WorkflowActionType,
  type WorkflowTriggerType,
} from '../src/types.ts';
import {
  authenticateAdminHeader,
  authenticateSignedSessionHeader,
  authenticateUserHeader,
  signAdminToken,
  signSessionToken,
} from './auth.ts';
import {
  OAUTH_STATE_COOKIE_NAME,
  buildBloggerGoogleAuthorizeUrl,
  buildOAuthStateCookieHeader,
  createSignedBloggerOAuthStartToken,
  createSignedBloggerOAuthState,
  exchangeBloggerOAuthCode,
  fetchGoogleUserEmail,
  fetchUserBloggerBlogs,
  getBloggerOAuthConfig,
  parseCookieValue,
  renderBloggerOAuthCallbackHtml,
  resolveBloggerOAuthRedirectUri,
  verifySignedBloggerOAuthStartToken,
  verifySignedBloggerOAuthState,
} from './bloggerOAuth.ts';
import {
  decryptCredentials,
  encryptCredentials,
  hashPassword,
  maskSecret,
  verifyPassword,
} from './crypto.ts';
import {
  computeNextQueueSlotIso,
  detectScheduleConflicts,
  dispatchCustomPost,
  getUserQueueSettings,
  isScheduledTimeInPast,
  setUserQueueSettings,
  validateCustomPostInput,
} from './customPosts.ts';
import { d1Query, isD1Configured } from './d1.ts';
import {
  VALID_CRM_CATEGORIES,
  VALID_CRM_ORDER_STATUSES,
  VALID_CRM_PLATFORMS,
  buildCrmCustomerDetail,
  buildCrmCustomerSummaries,
  enrichMediaItemsWithUsage,
  probeMediaUrlReachability,
  validateMediaItemInput,
} from './mediaAndCrm.ts';
import {
  isPasswordResetEmailConfigured,
  isPasswordResetEmailConfiguredAsync,
  sendMemberPasswordResetEmail,
} from './email.ts';
import { getEnv } from './env.ts';
import {
  deleteIntegrationKey,
  ensureIntegrationKeysLoaded,
  isValidIntegrationKeyName,
  listIntegrationKeysMetaAsync,
  resolveIntegrationKey,
  resolveIntegrationKeyAsync,
  sanitizeIntegrationKeyValue,
  saveIntegrationKey,
} from './integrationKeys.ts';
import {
  clearGeminiKeyCooldown,
  getConfiguredGeminiKeys,
  pingConfiguredGeminiKeys,
  pingSingleGeminiKey,
  researchAndGenerateBundle,
} from './gemini.ts';
import {
  resolveSiteIconVariant,
  validateSiteIconDataUrl,
  type SiteIconVariant,
} from './icon.ts';
import { searchCopyrightFreeImages } from './images.ts';
import {
  extractMetaInboundMessages,
  extractTelegramInboundMessage,
  fetchTelegramUpdatesForChannel,
  hashVerifyToken,
  isSupportedInboxPlatform,
  matchesHashConstantTime,
  pingMessagingChannel,
  registerTelegramWebhook,
  sendChannelReply,
  upsertInboundMessageInDb,
  validateInboxChannelInput,
  verifyMetaWebhookSignature,
} from './inbox.ts';
import {
  applySyncOutcomeToDb,
  buildNewCredentialsPayload,
  buildSmmDashboardOverview,
  importExistingConnectionsIntoSmm,
  normalizeSmmSettings,
  syncSmmAccountWithOfficialApi,
  toSmmAccountSummary,
  validateSmmAccountInput,
} from './smm.ts';
import {
  deleteOfficialComment,
  likeOfficialComment,
  replyToOfficialComment,
  setOfficialCommentHidden,
} from './smmComments.ts';
import {
  SMM_AI_TASKS,
  generateSeoCaptionWithGrounding,
  runSmmAiAssist,
} from './smmAi.ts';
import {
  crawlWebsiteForProducts,
  importProductsFromConnectedFacebookPage,
  listConnectedFacebookSources,
  maybeCreateOrderFromCapture,
  runAutoReplyForConversation,
  runChatAgentTurn,
  type ChatTurnMessage,
} from './chatAgent.ts';
import {
  ALL_STAFF_PERMISSIONS,
  buildAnalyticsReport,
  buildCampaignPerformance,
  buildSafeUtmUrl,
  buildStaffPerformance,
  buildWorkspaceBackupSnapshot,
  hasPermission,
  mapTeamStaffRecords,
  resolveWorkspaceAccess,
  runWorkflowReminderSweep,
} from './smmExtended.ts';
import type { StoredSmmAccount } from './store.ts';
import {
  buildBlogLinkedSocialContent,
  deletePublishedPostFromPlatforms,
  pingConnectionAccount,
  publishWithFailover,
  sortPlatformsBlogFirst,
  validatePublicHttpsUrl,
  validatePublicWebUrl,
  type ImageByteCache,
} from './publishers.ts';
import {
  computeNextRunAt,
  getUserScheduleProgress,
  isValidTimeZone,
  runDueSchedules,
  runScheduleNow,
  validatePlatformsArray,
} from './scheduler.ts';
import {
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
  buildWebManifest,
  renderPublicLegalHtmlPage,
  resolveSiteOriginFromRequest,
} from './seo.ts';
import { fetchSourceFromUrl, type ExtractedSourceContext } from './sourceFetch.ts';
import {
  appendAuditLog,
  appendLog,
  appendNotification,
  createDefaultChatAgentConfig,
  createDefaultNotificationPreferences,
  createDefaultSiteConfig,
  getChatAgentConfigForUser,
  getDatabaseStatus,
  getNotificationPreferencesForUser,
  getWorkspaceSettingsForUser,
  refreshDbFromD1,
  saveDb,
  type StoredPasswordReset,
  type StoredUser,
} from './store.ts';

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw Object.assign(new Error('Invalid JSON request body.'), { status: 400 });
  }
}

export async function loadSiteConfigLive(): Promise<SiteConfig> {
  const db = await refreshDbFromD1();
  return db.siteConfig;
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

function resolvePasswordResetOrigin(request: Request, siteConfig: SiteConfig): string {
  const candidates: Array<string | undefined> = [getEnv('APP_URL')];
  try {
    candidates.push(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URL
  }
  candidates.push(siteConfig.canonicalUrl);

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      try {
        const parsed = new URL(candidate.trim());
        if (
          (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
          !parsed.username &&
          !parsed.password
        ) {
          return parsed.origin;
        }
      } catch {
        // Ignore malformed configured URL
      }
    }
  }
  return 'https://postpulse.online';
}

function validateAndSanitizeCredentials(
  platform: PlatformId,
  rawCreds: unknown
):
  | {
      ok: true;
      sanitizedCreds: Record<string, string>;
      nonSecretMeta: Record<string, string>;
      primarySecret: string;
    }
  | { ok: false; error: string } {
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

async function requireUserFromRequest(
  request: Request
): Promise<{ user: StoredUser } | { response: Response }> {
  const auth = await authenticateUserHeader(request.headers.get('authorization'));
  if (auth.ok === false) {
    return {
      response: jsonResponse(
        auth.approvalStatus
          ? { error: auth.error, approvalStatus: auth.approvalStatus }
          : { error: auth.error },
        auth.status
      ),
    };
  }
  return { user: auth.user };
}

function requireAdminFromRequest(
  request: Request
): { email: string } | { response: Response } {
  const auth = authenticateAdminHeader(request.headers.get('authorization'));
  if (auth.ok === false) {
    return { response: jsonResponse({ error: auth.error }, auth.status) };
  }
  return { email: auth.email };
}

export async function handleAppRequest(
  request: Request,
  options?: { waitUntil?: (promise: Promise<unknown>) => void }
): Promise<Response | null> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();
  const scheduleBackground = (promise: Promise<unknown>): void => {
    const safe = promise.catch((err) => {
      console.warn('Background task error:', err instanceof Error ? err.message : err);
    });
    if (options?.waitUntil) {
      options.waitUntil(safe);
    } else {
      void safe;
    }
  };

  try {
    // --- Health & Dynamic Site Config / SEO ---
    if (method === 'GET' && pathname === '/api/health') {
      return jsonResponse({
        ok: true,
        timestamp: new Date().toISOString(),
      });
    }

    if (method === 'GET' && pathname === '/api/site-config') {
      const siteConfig = await loadSiteConfigLive();
      return jsonResponse({ siteConfig }, 200, { 'Cache-Control': 'no-store' });
    }

    if (
      method === 'GET' &&
      (pathname === '/api/site-icon' ||
        pathname === '/favicon.ico' ||
        pathname === '/favicon-48x48.png' ||
        pathname === '/favicon-192x192.png' ||
        pathname === '/apple-touch-icon.png')
    ) {
      const siteConfig = await loadSiteConfigLive().catch(() => createDefaultSiteConfig());
      const variant: SiteIconVariant =
        pathname === '/favicon.ico'
          ? 'ico'
          : pathname === '/favicon-48x48.png'
            ? 'png48'
            : pathname === '/favicon-192x192.png'
              ? 'png192'
              : pathname === '/apple-touch-icon.png'
                ? 'apple180'
                : 'default';
      const icon = resolveSiteIconVariant(siteConfig.siteIconDataUrl, variant);
      const dl = url.searchParams.get('download');
      const isDownload = dl === '1' || dl === 'true';

      const headers: Record<string, string> = {
        'Content-Type': icon.contentType,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'Cache-Control': isDownload ? 'no-cache, must-revalidate' : 'public, max-age=3600, must-revalidate',
      };

      if (isDownload) {
        const safeBase =
          (siteConfig.appName || 'site-icon')
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'site-icon';
        headers['Content-Disposition'] = `attachment; filename="${safeBase}-icon.${icon.ext}"`;
      }

      return new Response(new Uint8Array(icon.buffer), { status: 200, headers });
    }

    if (method === 'GET' && pathname === '/robots.txt') {
      const siteConfig = await loadSiteConfigLive();
      const { origin } = resolveSiteOriginFromRequest(request, siteConfig);
      return new Response(buildRobotsTxt(origin, siteConfig), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    if (method === 'GET' && pathname === '/sitemap.xml') {
      const siteConfig = await loadSiteConfigLive();
      const { origin, canonicalUrl } = resolveSiteOriginFromRequest(request, siteConfig);
      return new Response(buildSitemapXml(origin, canonicalUrl, siteConfig), {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    if (method === 'GET' && pathname === '/site.webmanifest') {
      const siteConfig = await loadSiteConfigLive();
      return new Response(JSON.stringify(buildWebManifest(siteConfig)), {
        status: 200,
        headers: {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    if (method === 'GET' && pathname === '/llms.txt') {
      const siteConfig = await loadSiteConfigLive();
      const { origin, canonicalUrl } = resolveSiteOriginFromRequest(request, siteConfig);
      return new Response(buildLlmsTxt(origin, canonicalUrl, siteConfig), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    if (
      method === 'GET' &&
      (pathname === '/privacy' ||
        pathname === '/privacy/' ||
        pathname === '/privacy-policy' ||
        pathname === '/privacy-policy/' ||
        pathname === '/terms' ||
        pathname === '/terms/' ||
        pathname === '/support' ||
        pathname === '/support/')
    ) {
      const siteConfig = await loadSiteConfigLive().catch(() => createDefaultSiteConfig());
      const { origin } = resolveSiteOriginFromRequest(request, siteConfig);
      const page: 'privacy' | 'terms' | 'support' = pathname.startsWith('/terms')
        ? 'terms'
        : pathname.startsWith('/support')
          ? 'support'
          : 'privacy';
      const html = renderPublicLegalHtmlPage({ page, siteConfig, origin });
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    // --- Top-level Popup OAuth Start (sets SameSite=Lax cookie in first-party popup context) ---
    if (
      method === 'GET' &&
      (pathname === '/auth/blogger/start' || pathname === '/auth/blogger/start/')
    ) {
      const startToken = url.searchParams.get('st') ?? undefined;
      const verifiedStart = verifySignedBloggerOAuthStartToken(startToken);
      const htmlStartError = (status: number, errorMessage: string, openerOrigin?: string) =>
        new Response(
          renderBloggerOAuthCallbackHtml({
            ok: false,
            error: errorMessage,
            openerOrigin,
          }),
          {
            status,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          }
        );

      if (!verifiedStart) {
        return htmlStartError(
          400,
          'OAuth authorization session expired or already used. Please click Continue with Google again.'
        );
      }

      const oauthCfg = getBloggerOAuthConfig();
      if (!oauthCfg.configured) {
        return htmlStartError(
          400,
          'Google OAuth is not configured on the server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.',
          verifiedStart.openerOrigin
        );
      }

      const db = await refreshDbFromD1();
      const user = db.users.find(
        (u) => u.id === verifiedStart.uid && u.approvalStatus === 'approved'
      );
      if (!user) {
        return htmlStartError(
          403,
          'User account is not active or approved.',
          verifiedStart.openerOrigin
        );
      }

      const { state, nonce } = createSignedBloggerOAuthState({
        userId: verifiedStart.uid,
        redirectUri: verifiedStart.redirectUri,
        openerOrigin: verifiedStart.openerOrigin,
        accountLabel: verifiedStart.accountLabel,
        customBlogId: verifiedStart.customBlogId,
        reconnectId: verifiedStart.reconnectId,
      });

      const authorizeUrl = buildBloggerGoogleAuthorizeUrl({
        clientId: oauthCfg.clientId,
        redirectUri: verifiedStart.redirectUri,
        state,
      });

      return new Response(null, {
        status: 302,
        headers: {
          Location: authorizeUrl,
          'Set-Cookie': buildOAuthStateCookieHeader(nonce, 600, request),
          'Cache-Control': 'no-store',
        },
      });
    }

    // --- Google OAuth Callback for Blogger Account Connection ---
    if (method === 'GET' && (pathname === '/auth/callback' || pathname === '/auth/callback/')) {
      const clearStateCookie = buildOAuthStateCookieHeader('', 0, request);
      const htmlCallbackResponse = (status: number, html: string) =>
        new Response(html, {
          status,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Set-Cookie': clearStateCookie,
          },
        });

      const oauthError = url.searchParams.get('error') ?? undefined;
      const code = url.searchParams.get('code') ?? undefined;
      const state = url.searchParams.get('state') ?? undefined;
      const cookieNonce = parseCookieValue(
        request.headers.get('cookie'),
        OAUTH_STATE_COOKIE_NAME
      );

      if (oauthError) {
        return htmlCallbackResponse(
          400,
          renderBloggerOAuthCallbackHtml({
            ok: false,
            error: `Google authorization was cancelled or declined (${oauthError}).`,
          })
        );
      }

      const verifiedState = verifySignedBloggerOAuthState(state, cookieNonce);
      if (!code || !verifiedState) {
        return htmlCallbackResponse(
          400,
          renderBloggerOAuthCallbackHtml({
            ok: false,
            error: 'Invalid or expired OAuth security state. Please click Continue with Google again.',
          })
        );
      }

      try {
        const tokens = await exchangeBloggerOAuthCode({
          code,
          redirectUri: verifiedState.redirectUri,
        });
        const [googleEmail, blogs] = await Promise.all([
          fetchGoogleUserEmail(tokens.accessToken),
          fetchUserBloggerBlogs({
            accessToken: tokens.accessToken,
            customBlogId: verifiedState.customBlogId,
          }),
        ]);

        if (blogs.length === 0) {
          return htmlCallbackResponse(
            400,
            renderBloggerOAuthCallbackHtml({
              ok: false,
              openerOrigin: verifiedState.openerOrigin,
              error:
                'No Blogger blogs were found on this Google account. Create a blog at blogger.com first or use Manual Setup with your Blog ID.',
            })
          );
        }

        const connectedBlogNames: string[] = [];
        const expiresAtStr = String(Date.now() + tokens.expiresIn * 1000);
        const nowIso = new Date().toISOString();

        await saveDb((draft) => {
          const user = draft.users.find(
            (u) => u.id === verifiedState.uid && u.approvalStatus === 'approved'
          );
          if (!user) {
            throw new Error('User account is not active or approved.');
          }

          if (verifiedState.reconnectId) {
            const target = draft.connections.find(
              (c) =>
                c.id === verifiedState.reconnectId &&
                c.userId === user.id &&
                c.platform === 'blogger'
            );
            if (target) {
              const prevCreds = decryptCredentials(target.encryptedCredentials) ?? {};
              const matchedBlog =
                blogs.find((b) => b.id === (target.metadata.blogId || prevCreds.blogId)) ??
                blogs[0];
              const refreshToken = tokens.refreshToken || prevCreds.refreshToken || '';
              if (!refreshToken) {
                throw new Error(
                  'Google did not return an offline refresh token. Please remove app access in Google Account permissions and reconnect.'
                );
              }

              const nextCreds: Record<string, string> = {
                authType: 'google_oauth',
                blogId: matchedBlog.id,
                blogName: matchedBlog.name,
                blogUrl: matchedBlog.url,
                googleEmail: googleEmail || prevCreds.googleEmail || '',
                accessToken: tokens.accessToken,
                refreshToken,
                tokenExpiresAt: expiresAtStr,
              };
              target.encryptedCredentials = encryptCredentials(nextCreds);
              target.maskedHint = googleEmail
                ? `Google: ${googleEmail}`
                : maskSecret(tokens.accessToken);
              target.metadata = {
                blogId: matchedBlog.id,
                blogName: matchedBlog.name,
                blogUrl: matchedBlog.url,
                googleEmail: googleEmail || prevCreds.googleEmail || '',
                authType: 'google_oauth',
              };
              target.enabled = true;
              target.updatedAt = nowIso;
              connectedBlogNames.push(matchedBlog.name);

              appendLog(draft, {
                userId: user.id,
                type: 'connection',
                platform: 'blogger',
                status: 'success',
                message: `Reconnected Blogger "${matchedBlog.name}" via Google OAuth (${googleEmail || 'Google account'}).`,
              });
              return;
            }
          }

          let bloggerCount = draft.connections.filter(
            (c) => c.userId === user.id && c.platform === 'blogger'
          ).length;

          for (const blog of blogs) {
            const existingConn = draft.connections.find(
              (c) =>
                c.userId === user.id &&
                c.platform === 'blogger' &&
                c.metadata.blogId === blog.id
            );

            if (existingConn) {
              const prevCreds = decryptCredentials(existingConn.encryptedCredentials) ?? {};
              const refreshToken = tokens.refreshToken || prevCreds.refreshToken || '';
              const nextCreds: Record<string, string> = {
                authType: 'google_oauth',
                blogId: blog.id,
                blogName: blog.name,
                blogUrl: blog.url,
                googleEmail: googleEmail || prevCreds.googleEmail || '',
                accessToken: tokens.accessToken,
                ...(refreshToken ? { refreshToken } : {}),
                tokenExpiresAt: expiresAtStr,
              };
              if (verifiedState.accountLabel && blogs.length === 1) {
                existingConn.accountLabel = verifiedState.accountLabel;
              }
              existingConn.encryptedCredentials = encryptCredentials(nextCreds);
              existingConn.maskedHint = googleEmail
                ? `Google: ${googleEmail}`
                : maskSecret(tokens.accessToken);
              existingConn.metadata = {
                blogId: blog.id,
                blogName: blog.name,
                blogUrl: blog.url,
                googleEmail: googleEmail || prevCreds.googleEmail || '',
                authType: 'google_oauth',
              };
              existingConn.enabled = true;
              existingConn.updatedAt = nowIso;
              connectedBlogNames.push(blog.name);
              continue;
            }

            if (bloggerCount >= 10) {
              break;
            }

            const refreshToken = tokens.refreshToken || '';
            const nextCreds: Record<string, string> = {
              authType: 'google_oauth',
              blogId: blog.id,
              blogName: blog.name,
              blogUrl: blog.url,
              googleEmail: googleEmail || '',
              accessToken: tokens.accessToken,
              ...(refreshToken ? { refreshToken } : {}),
              tokenExpiresAt: expiresAtStr,
            };

            const nextPriority = bloggerCount + 1;
            const accountLabel =
              verifiedState.accountLabel && blogs.length === 1
                ? verifiedState.accountLabel
                : blog.name.slice(0, 100);

            draft.connections.push({
              id: `conn_${crypto.randomUUID()}`,
              userId: user.id,
              platform: 'blogger',
              accountLabel,
              priority: nextPriority,
              enabled: true,
              encryptedCredentials: encryptCredentials(nextCreds),
              maskedHint: googleEmail
                ? `Google: ${googleEmail}`
                : maskSecret(tokens.accessToken),
              metadata: {
                blogId: blog.id,
                blogName: blog.name,
                blogUrl: blog.url,
                googleEmail: googleEmail || '',
                authType: 'google_oauth',
              },
              updatedAt: nowIso,
            });
            bloggerCount += 1;
            connectedBlogNames.push(blog.name);
          }

          if (connectedBlogNames.length === 0) {
            throw new Error('Maximum of 10 Blogger accounts reached for your workspace.');
          }

          appendLog(draft, {
            userId: user.id,
            type: 'connection',
            platform: 'blogger',
            status: 'success',
            message: `Connected Blogger (${connectedBlogNames.join(', ')}) via Continue with Google${googleEmail ? ` (${googleEmail})` : ''}.`,
          });
        });

        return htmlCallbackResponse(
          200,
          renderBloggerOAuthCallbackHtml({
            ok: true,
            connectedCount: connectedBlogNames.length,
            blogNames: connectedBlogNames,
            openerOrigin: verifiedState.openerOrigin,
          })
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Google Blogger OAuth callback failed.';
        console.error('Blogger OAuth callback error:', err);
        return htmlCallbackResponse(
          500,
          renderBloggerOAuthCallbackHtml({
            ok: false,
            error: message,
            openerOrigin: verifiedState.openerOrigin,
          })
        );
      }
    }

    // Only handle /api/* routes below; non-API routes fall back to Vite / static ASSETS
    if (!pathname.startsWith('/api/')) {
      return null;
    }

    // --- Authentication Routes ---
    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const displayName =
        typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : '';

      if (!isValidEmail(email)) {
        return jsonResponse({ error: 'Please provide a valid email address.' }, 400);
      }
      if (password.length < 8 || password.length > 128) {
        return jsonResponse({ error: 'Password must be between 8 and 128 characters.' }, 400);
      }

      const db = await refreshDbFromD1();
      const envEmail = getEnv('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';
      const envPass = getEnv('ADMIN_PASSCODE')?.trim() ?? '';
      if (
        (envEmail && email === envEmail) ||
        (db.adminCredential && db.adminCredential.email.trim().toLowerCase() === email)
      ) {
        return jsonResponse(
          { error: 'Unable to register with this email address. Please use another email or sign in.' },
          409
        );
      }

      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: 'An account with this email already exists.' }, 409);
      }

      const bootstrapFirstAdmin =
        !envPass &&
        !db.adminCredential &&
        !db.users.some((u) => u.role === 'admin') &&
        (!envEmail || email === envEmail);

      const pwHash = hashPassword(password);
      const nowIso = new Date().toISOString();
      const user: StoredUser = {
        id: `usr_${crypto.randomUUID()}`,
        email,
        displayName: displayName || email.split('@')[0],
        passwordHash: pwHash,
        role: bootstrapFirstAdmin ? 'admin' : 'member',
        approvalStatus: bootstrapFirstAdmin ? 'approved' : 'pending',
        isGuest: false,
        createdAt: nowIso,
      };

      await saveDb((draft) => {
        draft.users.push(user);
        if (bootstrapFirstAdmin) {
          draft.adminCredential = {
            email,
            passwordHash: pwHash,
            claimedAt: nowIso,
          };
        }
      });

      if (bootstrapFirstAdmin) {
        return jsonResponse(
          {
            token: signSessionToken(user),
            adminToken: signAdminToken(user.email),
            user: toPublicUser(user),
          },
          201
        );
      }

      return jsonResponse(
        {
          pendingApproval: true,
          message:
            'Registration submitted. An administrator must approve your account before you can sign in.',
          user: toPublicUser(user),
        },
        201
      );
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!isValidEmail(email) || !password) {
        return jsonResponse({ error: 'Email and password are required.' }, 400);
      }

      const envPass = getEnv('ADMIN_PASSCODE')?.trim() ?? '';
      const envEmail = getEnv('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';
      const db = await refreshDbFromD1();

      const claimedAdminEmail = db.adminCredential?.email?.trim().toLowerCase() ?? '';
      const isEnvAdminMatch =
        envPass.length > 0 &&
        (envEmail.length > 0 ? email === envEmail : !claimedAdminEmail || email === claimedAdminEmail) &&
        verifyEnvPasscode(password, envPass);

      if (isEnvAdminMatch) {
        const adminUser = await ensureAdminWorkspaceUser(email);
        const token = signSessionToken(adminUser);
        const adminToken = signAdminToken(email);
        return jsonResponse({ token, user: toPublicUser(adminUser), adminToken });
      }

      const isEnvAdminEmail = envEmail.length > 0 && email === envEmail;
      const isClaimedAdminEmail =
        !isEnvAdminEmail && claimedAdminEmail.length > 0 && email === claimedAdminEmail;

      if (isEnvAdminEmail || isClaimedAdminEmail) {
        let adminVerified = false;
        if (envPass.length > 0) {
          adminVerified = verifyEnvPasscode(password, envPass);
        } else if (db.adminCredential && email === claimedAdminEmail) {
          adminVerified = verifyPassword(password, db.adminCredential.passwordHash);
        }

        if (adminVerified) {
          const adminUser = await ensureAdminWorkspaceUser(email);
          const token = signSessionToken(adminUser);
          const adminToken = signAdminToken(email);
          return jsonResponse({ token, user: toPublicUser(adminUser), adminToken });
        }

        if (envPass.length > 0 || (db.adminCredential && email === claimedAdminEmail)) {
          return jsonResponse({ error: 'Invalid email or password.' }, 401);
        }
      }

      const user = db.users.find((u) => u.email.toLowerCase() === email);
      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        return jsonResponse({ error: 'Invalid email or password.' }, 401);
      }

      if (user.approvalStatus === 'pending') {
        return jsonResponse(
          {
            error:
              'Your account is pending admin approval. Please wait until the administrator approves your registration.',
            approvalStatus: 'pending',
          },
          403
        );
      }

      if (user.approvalStatus === 'rejected') {
        return jsonResponse(
          {
            error: 'Your account registration was declined by an administrator.',
            approvalStatus: 'rejected',
          },
          403
        );
      }

      const token = signSessionToken(user);
      if (user.role === 'admin') {
        return jsonResponse({ token, user: toPublicUser(user), adminToken: signAdminToken(user.email) });
      }
      return jsonResponse({ token, user: toPublicUser(user) });
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      return jsonResponse({ user: toPublicUser(auth.user) });
    }

    if (method === 'PATCH' && pathname === '/api/auth/account') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);

      const hasDisplayName = 'displayName' in body;
      const nextDisplayName =
        typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : '';
      if (hasDisplayName && !nextDisplayName) {
        return jsonResponse({ error: 'Display name cannot be empty.' }, 400);
      }

      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
      const wantsPasswordChange = newPassword.length > 0 || currentPassword.length > 0;

      if (wantsPasswordChange) {
        if (!currentPassword) {
          return jsonResponse({ error: 'Current password is required.' }, 400);
        }
        if (newPassword.length < 8 || newPassword.length > 128) {
          return jsonResponse(
            { error: 'New password must be between 8 and 128 characters.' },
            400
          );
        }
      }

      const db = await refreshDbFromD1();
      const userId = auth.user.id;
      const existing = db.users.find((u) => u.id === userId);
      if (!existing) {
        return jsonResponse({ error: 'User account not found.' }, 404);
      }

      const envPass = getEnv('ADMIN_PASSCODE')?.trim() ?? '';
      let nextPasswordHash: string | null = null;
      let updateClaimedAdminHash = false;

      if (wantsPasswordChange) {
        const hasDbUserHash = Boolean(existing.passwordHash);
        const isClaimedAdmin =
          existing.role === 'admin' &&
          !envPass &&
          db.adminCredential !== null &&
          db.adminCredential.email === existing.email;

        if (!hasDbUserHash && !isClaimedAdmin) {
          return jsonResponse(
            {
              error:
                'Password changes for this administrator account are managed externally.',
            },
            403
          );
        }

        const expectedHash = hasDbUserHash
          ? existing.passwordHash!
          : db.adminCredential!.passwordHash;
        if (!verifyPassword(currentPassword, expectedHash)) {
          return jsonResponse({ error: 'Current password is incorrect.' }, 401);
        }
        nextPasswordHash = hashPassword(newPassword);
        if (isClaimedAdmin) {
          updateClaimedAdminHash = true;
        }
      }

      let updatedUser: StoredUser | null = null;
      await saveDb((draft) => {
        const target = draft.users.find((u) => u.id === userId);
        if (!target) return;
        if (hasDisplayName) {
          target.displayName = nextDisplayName;
        }
        if (nextPasswordHash) {
          target.passwordHash = nextPasswordHash;
          if (updateClaimedAdminHash && draft.adminCredential) {
            draft.adminCredential.passwordHash = nextPasswordHash;
          }
        }
        appendLog(draft, {
          userId,
          type: 'connection',
          platform: 'system',
          status: 'success',
          message: nextPasswordHash
            ? 'Updated account password.'
            : 'Updated account profile name.',
        });
        updatedUser = target;
      });

      if (!updatedUser) {
        return jsonResponse({ error: 'User account not found.' }, 404);
      }

      return jsonResponse({
        user: toPublicUser(updatedUser),
        message: nextPasswordHash
          ? 'Account profile and password updated.'
          : 'Display name updated.',
      });
    }

    if (method === 'POST' && pathname === '/api/auth/forgot-password') {
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!isValidEmail(email)) {
        return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
      }

      if (!(await isPasswordResetEmailConfiguredAsync())) {
        return jsonResponse(
          {
            error:
              'Password reset email delivery is currently unavailable. Please contact your workspace administrator.',
          },
          503
        );
      }

      const db = await refreshDbFromD1();
      const envEmail = getEnv('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';
      const claimedAdminEmail = db.adminCredential?.email?.trim().toLowerCase() ?? '';
      const user = db.users.find((u) => u.email.toLowerCase() === email);

      // Strictly exclude admins, pending/rejected users, and unknown accounts without leaking account status
      const isExcludedAdmin =
        (envEmail && email === envEmail) ||
        (claimedAdminEmail && email === claimedAdminEmail) ||
        user?.role === 'admin';

      if (!user || isExcludedAdmin || user.approvalStatus !== 'approved') {
        return jsonResponse({
          ok: true,
          message:
            'If an approved member account matches that email, a 6-digit reset code and link have been sent.',
        });
      }

      const nowMs = Date.now();
      const recentReset = (db.passwordResets ?? [])
        .filter((r) => r.email.toLowerCase() === email && !r.usedAt)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
      if (recentReset) {
        const elapsedMs = nowMs - new Date(recentReset.createdAt).getTime();
        if (Number.isFinite(elapsedMs) && elapsedMs < 60_000) {
          return jsonResponse(
            { error: 'Please wait 60 seconds before requesting another reset code.' },
            429
          );
        }
      }

      const rawCode = String(crypto.randomInt(100000, 1000000));
      const rawToken = crypto.randomBytes(24).toString('base64url');
      const codeHash = crypto.createHash('sha256').update(rawCode).digest('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const nowIso = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + 15 * 60 * 1000).toISOString();
      const resetRecord: StoredPasswordReset = {
        id: `rst_${crypto.randomUUID()}`,
        userId: user.id,
        email: user.email,
        codeHash,
        tokenHash,
        expiresAt,
        attempts: 0,
        usedAt: null,
        createdAt: nowIso,
      };

      const siteOrigin = resolvePasswordResetOrigin(request, db.siteConfig);
      const resetUrl = `${siteOrigin}/?resetToken=${encodeURIComponent(rawToken)}`;
      const inactivatedPreviousIds: string[] = [];

      await saveDb((draft) => {
        const cutoffMs = nowMs - 24 * 3600 * 1000;
        draft.passwordResets = (draft.passwordResets ?? []).filter((r) => {
          const createdMs = new Date(r.createdAt).getTime();
          if (Number.isFinite(createdMs) && createdMs < cutoffMs) return false;
          if (r.userId === user.id && !r.usedAt) {
            r.usedAt = nowIso;
            inactivatedPreviousIds.push(r.id);
          }
          return true;
        });
        draft.passwordResets.unshift(resetRecord);
      });

      try {
        await sendMemberPasswordResetEmail({
          toEmail: user.email,
          displayName: user.displayName,
          appName: db.siteConfig.appName || 'PostPulse',
          code: rawCode,
          resetUrl,
        });
      } catch (err) {
        console.error('Member password reset email error:', err);
        await saveDb((draft) => {
          draft.passwordResets = (draft.passwordResets ?? []).filter(
            (r) => r.id !== resetRecord.id
          );
          if (inactivatedPreviousIds.length > 0) {
            const restoreSet = new Set(inactivatedPreviousIds);
            for (const r of draft.passwordResets) {
              if (restoreSet.has(r.id)) {
                r.usedAt = null;
              }
            }
          }
        }).catch(() => {});
        return jsonResponse(
          { error: 'Unable to send reset email right now. Please try again later.' },
          502
        );
      }

      return jsonResponse({
        ok: true,
        message:
          'If an approved member account matches that email, a 6-digit reset code and link have been sent.',
      });
    }

    if (method === 'POST' && pathname === '/api/auth/reset-password') {
      const body = await readJsonBody(request);
      const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      if (newPassword.length < 8 || newPassword.length > 128) {
        return jsonResponse(
          { error: 'New password must be between 8 and 128 characters.' },
          400
        );
      }

      if (!rawToken && (!isValidEmail(rawEmail) || !/^\d{6}$/.test(rawCode))) {
        return jsonResponse(
          { error: 'Provide either a valid reset link token or your email and 6-digit code.' },
          400
        );
      }

      const db = await refreshDbFromD1();
      const nowMs = Date.now();
      const envEmail = getEnv('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';
      const claimedAdminEmail = db.adminCredential?.email?.trim().toLowerCase() ?? '';

      let matchedReset: StoredPasswordReset | undefined;

      if (rawToken) {
        const providedTokenBuf = crypto.createHash('sha256').update(rawToken).digest();
        matchedReset = (db.passwordResets ?? []).find((r) => {
          if (r.usedAt) return false;
          const expMs = new Date(r.expiresAt).getTime();
          if (!Number.isFinite(expMs) || expMs <= nowMs) return false;
          const storedBuf = Buffer.from(r.tokenHash, 'hex');
          return (
            storedBuf.length === providedTokenBuf.length &&
            crypto.timingSafeEqual(storedBuf, providedTokenBuf)
          );
        });
        if (!matchedReset) {
          return jsonResponse({ error: 'This reset link is invalid or has expired.' }, 400);
        }
      } else {
        const candidateReset = (db.passwordResets ?? [])
          .filter((r) => {
            if (r.email.toLowerCase() !== rawEmail || r.usedAt) return false;
            const expMs = new Date(r.expiresAt).getTime();
            return Number.isFinite(expMs) && expMs > nowMs;
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

        if (!candidateReset) {
          return jsonResponse({ error: 'Invalid or expired verification code.' }, 400);
        }
        if (candidateReset.attempts >= 5) {
          return jsonResponse(
            { error: 'Too many incorrect attempts. Please request a new reset code.' },
            429
          );
        }

        const providedCodeBuf = crypto.createHash('sha256').update(rawCode).digest();
        const storedCodeBuf = Buffer.from(candidateReset.codeHash, 'hex');
        const codeMatches =
          storedCodeBuf.length === providedCodeBuf.length &&
          crypto.timingSafeEqual(storedCodeBuf, providedCodeBuf);

        if (!codeMatches) {
          let lockedOut = false;
          const lockIso = new Date().toISOString();
          await saveDb((draft) => {
            const target = (draft.passwordResets ?? []).find((r) => r.id === candidateReset.id);
            if (target) {
              target.attempts += 1;
              if (target.attempts >= 5) {
                target.usedAt = lockIso;
                lockedOut = true;
              }
            }
          });
          if (lockedOut) {
            return jsonResponse(
              { error: 'Too many incorrect attempts. Please request a new reset code.' },
              429
            );
          }
          return jsonResponse({ error: 'Invalid verification code.' }, 400);
        }
        matchedReset = candidateReset;
      }

      const targetUser = db.users.find((u) => u.id === matchedReset!.userId);
      const targetEmail = targetUser?.email.toLowerCase() ?? '';
      if (
        !targetUser ||
        targetUser.role === 'admin' ||
        (envEmail && targetEmail === envEmail) ||
        (claimedAdminEmail && targetEmail === claimedAdminEmail)
      ) {
        return jsonResponse(
          { error: 'Password reset is only available for member accounts.' },
          403
        );
      }
      if (targetUser.approvalStatus !== 'approved') {
        return jsonResponse({ error: 'Account is not active for password reset.' }, 403);
      }

      const nextHash = hashPassword(newPassword);
      const nowIso = new Date().toISOString();
      const cutoffMs = Date.now() - 24 * 3600 * 1000;

      await saveDb((draft) => {
        const user = draft.users.find((u) => u.id === targetUser.id);
        if (user) {
          user.passwordHash = nextHash;
        }
        draft.passwordResets = (draft.passwordResets ?? []).filter((r) => {
          const createdMs = new Date(r.createdAt).getTime();
          if (Number.isFinite(createdMs) && createdMs < cutoffMs) return false;
          if (r.userId === targetUser.id && !r.usedAt) {
            r.usedAt = nowIso;
          }
          return true;
        });
        appendLog(draft, {
          userId: targetUser.id,
          type: 'connection',
          platform: 'system',
          status: 'success',
          message: 'Member password updated via email reset verification.',
        });
      });

      return jsonResponse({
        ok: true,
        email: targetUser.email,
        message: 'Your password has been updated. You can now log in with your new password.',
      });
    }

    // --- Blogger Continue-with-Google OAuth Routes ---
    if (method === 'GET' && pathname === '/api/oauth/blogger/status') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const oauthCfg = getBloggerOAuthConfig();
      return jsonResponse({
        configured: oauthCfg.configured,
        redirectUri: resolveBloggerOAuthRedirectUri(request),
      });
    }

    if (method === 'GET' && pathname === '/api/oauth/blogger/url') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;

      const oauthCfg = getBloggerOAuthConfig();
      const redirectUri = resolveBloggerOAuthRedirectUri(request);
      if (!oauthCfg.configured) {
        return jsonResponse(
          {
            error:
              'Google sign-in is currently unavailable. Please use Manual Setup (Blog ID + Access Token) below.',
            redirectUri,
          },
          400
        );
      }

      const accountLabel = url.searchParams.get('accountLabel') ?? undefined;
      const customBlogId = url.searchParams.get('customBlogId') ?? undefined;
      const reconnectId = url.searchParams.get('reconnectId') ?? undefined;
      const openerOrigin = url.searchParams.get('openerOrigin') ?? undefined;

      const startToken = createSignedBloggerOAuthStartToken({
        userId: auth.user.id,
        redirectUri,
        openerOrigin,
        accountLabel,
        customBlogId,
        reconnectId,
      });

      const startOrigin = new URL(redirectUri).origin;
      const startUrl = `${startOrigin}/auth/blogger/start?st=${encodeURIComponent(startToken)}`;

      return jsonResponse(
        { url: startUrl, redirectUri },
        200,
        {
          'Cache-Control': 'no-store',
        }
      );
    }

    // --- Personal User Gemini API Key Routes ---
    if (method === 'GET' && pathname === '/api/user/gemini-key') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const entry = db.userGeminiKeys.find((k) => k.userId === auth.user.id);
      const serverKeysConfigured = getConfiguredGeminiKeys().length;

      if (!entry) {
        return jsonResponse(
          {
            hasKey: false,
            apiKey: null,
            maskedHint: null,
            decryptionAvailable: true,
            updatedAt: null,
            serverKeysConfigured,
          },
          200,
          { 'Cache-Control': 'no-store' }
        );
      }

      const decrypted = decryptCredentials(entry.encryptedKey);
      const apiKey = decrypted?.apiKey?.trim() || null;
      return jsonResponse(
        {
          hasKey: true,
          apiKey,
          maskedHint: entry.maskedHint,
          decryptionAvailable: apiKey !== null,
          updatedAt: entry.updatedAt,
          serverKeysConfigured,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (method === 'PUT' && pathname === '/api/user/gemini-key') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const rawKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

      if (!rawKey) {
        return jsonResponse({ error: 'Gemini API key is required.' }, 400);
      }
      if (rawKey.length < 10 || rawKey.length > 256 || /\s/.test(rawKey)) {
        return jsonResponse(
          { error: 'Please paste a valid Gemini API key without spaces or line breaks.' },
          400
        );
      }

      const nowIso = new Date().toISOString();
      const encryptedKey = encryptCredentials({ apiKey: rawKey });
      const maskedHint = maskSecret(rawKey);
      const userId = auth.user.id;

      await saveDb((draft) => {
        const existing = draft.userGeminiKeys.find((k) => k.userId === userId);
        if (existing) {
          existing.encryptedKey = encryptedKey;
          existing.maskedHint = maskedHint;
          existing.updatedAt = nowIso;
        } else {
          draft.userGeminiKeys.push({
            userId,
            encryptedKey,
            maskedHint,
            updatedAt: nowIso,
          });
        }

        appendLog(draft, {
          userId,
          type: 'connection',
          platform: 'gemini',
          status: 'success',
          message: `Saved personal Gemini API key (${maskedHint}). Future AI research & automation runs will use this key first.`,
        });
      });

      clearGeminiKeyCooldown(rawKey);
      return jsonResponse(
        {
          hasKey: true,
          apiKey: rawKey,
          maskedHint,
          decryptionAvailable: true,
          updatedAt: nowIso,
          serverKeysConfigured: getConfiguredGeminiKeys().length,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (method === 'DELETE' && pathname === '/api/user/gemini-key') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      let removed = false;

      await saveDb((draft) => {
        const before = draft.userGeminiKeys.length;
        draft.userGeminiKeys = draft.userGeminiKeys.filter((k) => k.userId !== userId);
        removed = draft.userGeminiKeys.length < before;
        if (removed) {
          appendLog(draft, {
            userId,
            type: 'connection',
            platform: 'gemini',
            status: 'warning',
            message: 'Removed Gemini API key from your account.',
          });
        }
      });

      return jsonResponse(
        {
          ok: true,
          removed,
          hasKey: false,
          apiKey: null,
          maskedHint: null,
          decryptionAvailable: true,
          updatedAt: null,
          serverKeysConfigured: getConfiguredGeminiKeys().length,
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (method === 'POST' && pathname === '/api/user/gemini-key/ping') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request).catch((): Record<string, unknown> => ({}));
      let keyToTest = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';

      if (!keyToTest) {
        const db = await refreshDbFromD1();
        const entry = db.userGeminiKeys.find((k) => k.userId === auth.user.id);
        if (!entry) {
          return jsonResponse({ error: 'No personal Gemini API key is saved yet.' }, 400);
        }
        keyToTest = decryptCredentials(entry.encryptedKey)?.apiKey?.trim() || '';
        if (!keyToTest) {
          return jsonResponse(
            {
              error:
                'Saved personal Gemini API key could not be decrypted. Please paste and save it again.',
            },
            400
          );
        }
      }

      if (keyToTest.length < 10 || keyToTest.length > 256 || /\s/.test(keyToTest)) {
        return jsonResponse(
          { error: 'Please paste a valid Gemini API key without spaces or line breaks.' },
          400
        );
      }

      const result = await pingSingleGeminiKey(keyToTest, { slot: 1, isUserKey: true });
      return jsonResponse({ result }, 200, { 'Cache-Control': 'no-store' });
    }

    // --- Multi-Account Social & Blog Connections Routes ---
    if (method === 'GET' && pathname === '/api/connections') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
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

      return jsonResponse({ connections: summaries });
    }

    if (method === 'POST' && pathname === '/api/connections') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const platform = body.platform as PlatformId;
      if (!ALL_PLATFORMS.includes(platform)) {
        return jsonResponse({ error: 'Unsupported platform.' }, 400);
      }

      const userId = auth.user.id;
      const db = await refreshDbFromD1();
      const existingForPlatform = db.connections.filter(
        (c) => c.userId === userId && c.platform === platform
      );
      if (existingForPlatform.length >= 10) {
        return jsonResponse({ error: 'Maximum of 10 failover accounts per platform reached.' }, 400);
      }

      const validation = validateAndSanitizeCredentials(platform, body.credentials);
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const nextPriority =
        typeof body.priority === 'number' &&
        Number.isInteger(body.priority) &&
        body.priority >= 1 &&
        body.priority <= 20
          ? body.priority
          : existingForPlatform.length + 1;

      const accountLabel =
        typeof body.accountLabel === 'string' && body.accountLabel.trim()
          ? body.accountLabel.trim().slice(0, 100)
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

      return jsonResponse(
        {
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
        },
        201
      );
    }

    if (method === 'POST' && pathname === '/api/connections/ping-preview') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const platform = body.platform as PlatformId;
      if (!ALL_PLATFORMS.includes(platform)) {
        return jsonResponse({ error: 'Unsupported platform.' }, 400);
      }

      const validation = validateAndSanitizeCredentials(platform, body.credentials);
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const result: ConnectionPingResult = await pingConnectionAccount({
        platform,
        credentials: validation.sanitizedCreds,
      });

      return jsonResponse({ result });
    }

    const connToggleMatch = pathname.match(/^\/api\/connections\/([^/]+)\/toggle$/);
    if (method === 'PATCH' && connToggleMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const connId = decodeURIComponent(connToggleMatch[1]);
      const body = await readJsonBody(request);
      const enabled = Boolean(body.enabled);
      const userId = auth.user.id;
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
        return jsonResponse({ error: 'Account connection not found.' }, 404);
      }
      return jsonResponse({ ok: true, enabled });
    }

    const connPingMatch = pathname.match(/^\/api\/connections\/([^/]+)\/ping$/);
    if (method === 'POST' && connPingMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const connId = decodeURIComponent(connPingMatch[1]);
      const userId = auth.user.id;
      const db = await refreshDbFromD1();
      const existing = db.connections.find((c) => c.id === connId && c.userId === userId);
      if (!existing) {
        return jsonResponse({ error: 'Connection account not found.' }, 404);
      }

      const creds = decryptCredentials(existing.encryptedCredentials);
      if (!creds) {
        return jsonResponse({
          result: {
            ok: false,
            platform: existing.platform,
            accountId: existing.id,
            accountLabel: existing.accountLabel,
            latencyMs: 1,
            message:
              'Stored credentials could not be verified. Please edit and re-save this account.',
            checkedAt: new Date().toISOString(),
          } satisfies ConnectionPingResult,
        });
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

      return jsonResponse({ result });
    }

    const connIdMatch = pathname.match(/^\/api\/connections\/([^/]+)$/);
    if (method === 'PUT' && connIdMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const connId = decodeURIComponent(connIdMatch[1]);
      const body = await readJsonBody(request);
      const userId = auth.user.id;
      const db = await refreshDbFromD1();
      const existing = db.connections.find((c) => c.id === connId && c.userId === userId);
      if (!existing) {
        return jsonResponse({ error: 'Connection account not found.' }, 404);
      }

      const existingDecrypted = decryptCredentials(existing.encryptedCredentials);
      const rawIncomingCreds =
        body.credentials && typeof body.credentials === 'object' && !Array.isArray(body.credentials)
          ? (body.credentials as Record<string, unknown>)
          : {};
      const incomingAccessToken =
        typeof rawIncomingCreds.accessToken === 'string' ? rawIncomingCreds.accessToken.trim() : '';
      const preserveBloggerOAuth =
        existing.platform === 'blogger' &&
        existingDecrypted?.authType === 'google_oauth' &&
        (body.keepOAuthCredentials === true || !incomingAccessToken);

      let sanitizedCreds: Record<string, string>;
      let nonSecretMeta: Record<string, string>;
      let primarySecret: string;

      if (preserveBloggerOAuth && existingDecrypted) {
        const nextBlogId =
          typeof rawIncomingCreds.blogId === 'string' && rawIncomingCreds.blogId.trim()
            ? rawIncomingCreds.blogId.trim().slice(0, 128)
            : (existingDecrypted.blogId ?? '').trim();
        if (!nextBlogId) {
          return jsonResponse({ error: 'Blog ID is required.' }, 400);
        }
        sanitizedCreds = {
          ...existingDecrypted,
          blogId: nextBlogId,
        };
        nonSecretMeta = {
          ...existing.metadata,
          blogId: nextBlogId,
          authType: 'google_oauth',
        };
        primarySecret = existingDecrypted.accessToken ?? '';
      } else {
        const validation = validateAndSanitizeCredentials(existing.platform, body.credentials);
        if (validation.ok === false) {
          return jsonResponse({ error: validation.error }, 400);
        }
        sanitizedCreds = validation.sanitizedCreds;
        nonSecretMeta = validation.nonSecretMeta;
        primarySecret = validation.primarySecret;
      }

      const accountLabel =
        typeof body.accountLabel === 'string' && body.accountLabel.trim()
          ? body.accountLabel.trim().slice(0, 100)
          : existing.accountLabel;

      const priority =
        typeof body.priority === 'number' &&
        Number.isInteger(body.priority) &&
        body.priority >= 1 &&
        body.priority <= 20
          ? body.priority
          : existing.priority;

      const nowIso = new Date().toISOString();
      const encryptedCredentials = encryptCredentials(sanitizedCreds);
      const maskedHint = preserveBloggerOAuth && nonSecretMeta.googleEmail
        ? `Google: ${nonSecretMeta.googleEmail}`
        : maskSecret(primarySecret || Object.values(sanitizedCreds)[0] || '');

      await saveDb((draft) => {
        const target = draft.connections.find((c) => c.id === connId && c.userId === userId);
        if (!target) return;
        target.accountLabel = accountLabel;
        target.priority = priority;
        target.encryptedCredentials = encryptedCredentials;
        target.maskedHint = maskedHint;
        target.metadata = nonSecretMeta;
        target.updatedAt = nowIso;

        appendLog(draft, {
          userId,
          type: 'connection',
          platform: existing.platform,
          status: 'success',
          message: `Updated ${preserveBloggerOAuth ? 'Google OAuth settings' : 'encrypted credentials'} for ${accountLabel} (Priority #${priority}).`,
        });
      });

      return jsonResponse({
        connection: {
          id: existing.id,
          platform: existing.platform,
          accountLabel,
          priority,
          enabled: existing.enabled,
          hasCredentials: true,
          maskedHint,
          decryptionAvailable: true,
          metadata: nonSecretMeta,
          updatedAt: nowIso,
        } satisfies ConnectionSummary,
      });
    }

    if (method === 'DELETE' && connIdMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const connId = decodeURIComponent(connIdMatch[1]);
      const userId = auth.user.id;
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
        return jsonResponse({ error: 'Connection not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    // --- Copyright-Free Image Search ---
    if (method === 'POST' && pathname === '/api/images/search') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const query = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
      if (!query) {
        return jsonResponse({ error: 'Search keywords are required.' }, 400);
      }

      try {
        const images = await searchCopyrightFreeImages(query, 8);
        return jsonResponse({ images });
      } catch (err) {
        console.error('Image search failed:', err);
        return jsonResponse(
          {
            error: 'Unable to search copyright-free images right now. Please try again.',
          },
          502
        );
      }
    }

    // --- Gemini Research & Generation ---
    if (method === 'POST' && pathname === '/api/generate') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const niche = typeof body.niche === 'string' ? body.niche.trim().slice(0, 80) : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 200) : '';
      const customInstruction =
        typeof body.customInstruction === 'string'
          ? body.customInstruction.trim().slice(0, 1000)
          : '';
      const rawImageUrl =
        typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 2048) : '';
      const rawSourceUrl =
        typeof body.sourceUrl === 'string' ? body.sourceUrl.trim().slice(0, 2048) : '';
      const autoAttachFreeImage = body.autoAttachFreeImage !== false;
      const trustedSourcesOnly = body.trustedSourcesOnly !== false;

      if (!niche) {
        return jsonResponse({ error: 'Please select a niche or category.' }, 400);
      }

      let validImageUrl: string | undefined;
      if (rawImageUrl) {
        const parsed = validatePublicHttpsUrl(rawImageUrl);
        if (!parsed) {
          return jsonResponse({ error: 'Post image URL must be a valid public HTTPS URL.' }, 400);
        }
        validImageUrl = parsed.toString();
      }

      let sourceContext: ExtractedSourceContext | null = null;
      let allowedSourceHost: string | null = null;
      if (rawSourceUrl) {
        try {
          allowedSourceHost = new URL(rawSourceUrl).hostname;
        } catch {
          allowedSourceHost = null;
        }
        try {
          sourceContext = await fetchSourceFromUrl(rawSourceUrl);
        } catch (err) {
          return jsonResponse(
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Unable to fetch content from that source URL.',
            },
            400
          );
        }
      }

      const userId = auth.user.id;
      const db = await refreshDbFromD1();
      const recentUserTopics = db.posts
        .filter((p) => p.userId === userId)
        .slice(0, 15)
        .map((p) => p.topic);

      const storedUserKey = db.userGeminiKeys.find((k) => k.userId === userId);
      const decryptedUserKey = storedUserKey
        ? decryptCredentials(storedUserKey.encryptedKey)?.apiKey?.trim() || null
        : null;
      if (storedUserKey && !decryptedUserKey) {
        return jsonResponse(
          {
            error:
              'Your saved Gemini API key could not be decrypted after a server restart because ENCRYPTION_KEY is not set or changed. Please re-save your Gemini API key in Research Studio or Connections.',
          },
          400
        );
      }

      try {
        const generated = await researchAndGenerateBundle({
          niche,
          topic: topic || undefined,
          customInstruction: customInstruction || undefined,
          imageUrl: validImageUrl,
          autoAttachFreeImage,
          avoidTopics: topic || sourceContext ? [] : recentUserTopics,
          userGeminiKey: decryptedUserKey,
          sourceContext,
          requireTrustedVerification: trustedSourcesOnly,
          allowedSourceHost,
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
            message: generated.usedUserKey
              ? `Researched "${post.topic}" via your Gemini API key with ${post.sources.length} web grounding sources.`
              : `Researched "${post.topic}" with ${post.sources.length} web grounding sources.`,
          });
        });

        return jsonResponse(
          {
            post,
            usedUserKey: generated.usedUserKey,
            keySourceLabel: generated.usedUserKey ? 'your Gemini API key' : undefined,
            failoverNotes: generated.usedUserKey ? generated.failoverNotes : [],
          },
          201
        );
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
        return jsonResponse({ error: message }, 502);
      }
    }

    // --- Post History & Publishing ---
    if (method === 'GET' && pathname === '/api/posts') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const posts = db.posts.filter((p) => p.userId === auth.user.id).slice(0, 100);
      return jsonResponse({ posts });
    }

    const postPublishMatch = pathname.match(/^\/api\/posts\/([^/]+)\/publish$/);
    if (method === 'POST' && postPublishMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const postId = decodeURIComponent(postPublishMatch[1]);
      const body = await readJsonBody(request);
      const requestedPlatforms = validatePlatformsArray(body.platforms);
      const allConnectedPlatforms = Boolean(body.allConnectedPlatforms);
      const useXThread = Boolean(body.useXThread);
      const linkSocialToBlog = body.linkSocialToBlog !== false;
      const appendUtmTracking = Boolean(body.appendUtmTracking);
      const includeImage = body.includeImage !== false;
      const hasSmartLinkOverride = typeof body.smartLinkUrl === 'string';
      let overrideSmartLinkUrl: string | undefined;
      if (hasSmartLinkOverride) {
        const rawSmartLink = (body.smartLinkUrl as string).trim();
        if (rawSmartLink) {
          const parsedSmartLink = validatePublicWebUrl(rawSmartLink);
          if (!parsedSmartLink) {
            return jsonResponse(
              { error: 'Smartlink URL must be a valid public http:// or https:// URL.' },
              400
            );
          }
          overrideSmartLinkUrl = parsedSmartLink.toString();
        } else {
          overrideSmartLinkUrl = '';
        }
      }
      const hasSmartLinkTextOverride = typeof body.smartLinkText === 'string';
      const overrideSmartLinkText = hasSmartLinkTextOverride
        ? (body.smartLinkText as string).trim().slice(0, 180)
        : undefined;

      const db = await refreshDbFromD1();
      const post = db.posts.find((p) => p.id === postId && p.userId === userId);
      if (!post) {
        return jsonResponse({ error: 'Post not found.' }, 404);
      }

      const userConns = db.connections.filter((c) => c.userId === userId);
      const connectedEnabledPlatforms = Array.from(
        new Set(userConns.filter((c) => c.enabled).map((c) => c.platform))
      );

      if (connectedEnabledPlatforms.length === 0) {
        return jsonResponse(
          {
            error:
              'No connected & enabled apps found. Add your blog or social media accounts in Connections first.',
          },
          400
        );
      }

      const targetPlatforms = allConnectedPlatforms
        ? connectedEnabledPlatforms
        : requestedPlatforms.filter((p) => connectedEnabledPlatforms.includes(p));

      if (targetPlatforms.length === 0) {
        return jsonResponse(
          {
            error: 'Select at least one connected & enabled platform to publish.',
          },
          400
        );
      }

      const newResults: PlatformPublishResult[] = [];
      const pendingLogs: Array<Omit<ActivityLog, 'id' | 'createdAt'>> = [];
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

      const effectivePostContent = {
        ...post.content,
        ...(hasSmartLinkOverride
          ? { smartLinkUrl: overrideSmartLinkUrl || undefined }
          : {}),
        ...(hasSmartLinkTextOverride
          ? { smartLinkText: overrideSmartLinkText || undefined }
          : {}),
      };

      const sharedImageCache: ImageByteCache = new Map();

      for (const platform of orderedPlatforms) {
        const isBlogPlatform = platform === 'blogger' || platform === 'wordpress';
        const baseContent =
          linkSocialToBlog && !isBlogPlatform && activeBlogUrl
            ? buildBlogLinkedSocialContent(effectivePostContent, activeBlogUrl, {
                appendUtm: appendUtmTracking,
                targetPlatform: platform,
                campaignHint: effectivePostContent.seoSlug,
              })
            : effectivePostContent;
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
          imageCache: sharedImageCache,
        });
        newResults.push(outcome.result);

        if (isBlogPlatform && outcome.result.status === 'success' && outcome.result.remoteUrl) {
          activeBlogUrl = outcome.result.remoteUrl;
        }

        if (outcome.failoverNotes && outcome.failoverNotes.length > 0) {
          for (const note of outcome.failoverNotes) {
            pendingLogs.push({
              userId,
              type: 'failover',
              platform,
              postId: post.id,
              status: 'warning',
              message: note,
            });
          }
        }
        pendingLogs.push({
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
      }

      let updatedPost: PostRecord | null = null;
      await saveDb((draft) => {
        for (const entry of pendingLogs) {
          appendLog(draft, entry);
        }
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
        if (hasSmartLinkOverride) {
          target.content.smartLinkUrl = overrideSmartLinkUrl || undefined;
        }
        if (hasSmartLinkTextOverride) {
          target.content.smartLinkText = overrideSmartLinkText || undefined;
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

      return jsonResponse({
        post: updatedPost,
        results: newResults,
        blogPostUrl: activeBlogUrl || null,
      });
    }

    const postIdMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
    if (method === 'PATCH' && postIdMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const postId = decodeURIComponent(postIdMatch[1]);
      const body = await readJsonBody(request);
      const contentUpdate = body.content as Record<string, unknown> | undefined;

      if (!contentUpdate || typeof contentUpdate !== 'object') {
        return jsonResponse({ error: 'Content update payload is required.' }, 400);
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
        if (typeof contentUpdate.mastodonPost === 'string') {
          post.content.mastodonPost = contentUpdate.mastodonPost.slice(0, 500);
        }
        if (typeof contentUpdate.telegramPost === 'string') {
          post.content.telegramPost = contentUpdate.telegramPost.slice(0, 4000);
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
          const trimmedImg =
            typeof contentUpdate.imageUrl === 'string' ? contentUpdate.imageUrl.trim() : '';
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
        if (contentUpdate.smartLinkUrl === null || typeof contentUpdate.smartLinkUrl === 'string') {
          const trimmedSmartUrl =
            typeof contentUpdate.smartLinkUrl === 'string' ? contentUpdate.smartLinkUrl.trim() : '';
          if (!trimmedSmartUrl) {
            post.content.smartLinkUrl = undefined;
          } else {
            const validSmart = validatePublicWebUrl(trimmedSmartUrl);
            if (validSmart) {
              post.content.smartLinkUrl = validSmart.toString();
            }
          }
        }
        if (contentUpdate.smartLinkText === null || typeof contentUpdate.smartLinkText === 'string') {
          const trimmedSmartText =
            typeof contentUpdate.smartLinkText === 'string'
              ? contentUpdate.smartLinkText.trim().slice(0, 180)
              : '';
          post.content.smartLinkText = trimmedSmartText || undefined;
        }
        post.updatedAt = new Date().toISOString();
        updatedPost = post;
      });

      if (!updatedPost) {
        return jsonResponse({ error: 'Post not found.' }, 404);
      }
      return jsonResponse({ post: updatedPost });
    }

    if (method === 'DELETE' && postIdMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const postId = decodeURIComponent(postIdMatch[1]);
      const deleteRemote =
        url.searchParams.get('remote') === '1' ||
        url.searchParams.get('deleteRemote') === 'true';

      if (!deleteRemote) {
        let deleted = false;
        await saveDb((draft) => {
          const before = draft.posts.length;
          draft.posts = draft.posts.filter((p) => !(p.id === postId && p.userId === userId));
          deleted = draft.posts.length < before;
        });
        if (!deleted) {
          return jsonResponse({ error: 'Post not found.' }, 404);
        }
        return jsonResponse({ ok: true, deletedFromDb: true, remoteResults: [] });
      }

      const db = await refreshDbFromD1();
      const targetPost = db.posts.find((p) => p.id === postId && p.userId === userId);
      if (!targetPost) {
        return jsonResponse({ error: 'Post not found.' }, 404);
      }

      const ownerConnections = db.connections.filter((c) => c.userId === targetPost.userId);
      const remoteResults = await deletePublishedPostFromPlatforms({
        post: targetPost,
        connections: ownerConnections,
      });

      const clearedKeys = new Set(
        remoteResults
          .filter((r) => r.status === 'deleted' || r.status === 'already_deleted')
          .map((r) => `${r.platform}:${r.accountId ?? ''}`)
      );
      const hasUnresolvedRemote = remoteResults.some(
        (r) => r.status === 'failed' || r.status === 'unsupported'
      );

      let deletedFromDb = false;
      let updatedPost: PostRecord | null = null;
      await saveDb((draft) => {
        const idx = draft.posts.findIndex((p) => p.id === postId && p.userId === userId);
        if (idx === -1) return;

        const deletedCount = remoteResults.filter(
          (r) => r.status === 'deleted' || r.status === 'already_deleted'
        ).length;
        const failedCount = remoteResults.filter(
          (r) => r.status === 'failed' || r.status === 'unsupported'
        ).length;

        if (remoteResults.length > 0) {
          appendLog(draft, {
            userId,
            type: 'publish',
            platform: 'system',
            postId,
            status: failedCount > 0 ? 'warning' : 'success',
            message: `Remote delete for "${targetPost.topic.slice(0, 60)}": ${deletedCount} removed${failedCount > 0 ? `, ${failedCount} unresolved` : ''}.`,
          });
        }

        if (!hasUnresolvedRemote) {
          draft.posts.splice(idx, 1);
          deletedFromDb = true;
        } else {
          const cur = draft.posts[idx];
          const remainingResults = (cur.publishResults ?? []).filter(
            (r) =>
              !(
                r.status === 'success' &&
                (clearedKeys.has(`${r.platform}:${r.accountId ?? ''}`) ||
                  clearedKeys.has(`${r.platform}:`))
              )
          );
          cur.publishResults = remainingResults;
          cur.updatedAt = new Date().toISOString();
          updatedPost = cur;
        }
      });

      return jsonResponse({
        ok: true,
        deletedFromDb,
        remoteResults,
        post: updatedPost,
      });
    }

    // --- 24-Hour Automated Daily Scheduler Routes ---
    if (method === 'GET' && pathname === '/api/schedules') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const schedules = db.schedules.filter((s) => s.userId === auth.user.id);
      const progress = getUserScheduleProgress(auth.user.id);
      return jsonResponse({ schedules, progress });
    }

    if (method === 'GET' && pathname === '/api/schedules/progress') {
      const auth = authenticateSignedSessionHeader(request.headers.get('authorization'));
      if (auth.ok === false) {
        return jsonResponse({ error: auth.error }, auth.status);
      }
      const progress = getUserScheduleProgress(auth.uid);
      return jsonResponse({ progress });
    }

    if (method === 'POST' && pathname === '/api/schedules') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const body = await readJsonBody(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      const niche = typeof body.niche === 'string' ? body.niche.trim().slice(0, 80) : '';
      const customKeywords =
        typeof body.customKeywords === 'string' ? body.customKeywords.trim().slice(0, 180) : '';
      const customInstruction =
        typeof body.customInstruction === 'string'
          ? body.customInstruction.trim().slice(0, 1000)
          : '';
      const postsPerDay = Number(body.postsPerDay);
      const targetPlatforms = validatePlatformsArray(body.targetPlatforms);
      const allConnectedPlatforms = Boolean(body.allConnectedPlatforms);
      const publishBlogFirst = body.publishBlogFirst !== false;
      const appendUtmTracking = Boolean(body.appendUtmTracking);
      const autoAttachFreeImage = body.autoAttachFreeImage !== false;
      const trustedSourcesOnly = body.trustedSourcesOnly !== false;
      const rawRssFeedUrl =
        typeof body.rssFeedUrl === 'string' ? body.rssFeedUrl.trim().slice(0, 2048) : '';
      let rssFeedUrl: string | undefined;
      if (rawRssFeedUrl) {
        const parsedRss = validatePublicWebUrl(rawRssFeedUrl);
        if (!parsedRss) {
          return jsonResponse(
            { error: 'RSS feed URL must be a valid public http:// or https:// URL.' },
            400
          );
        }
        rssFeedUrl = parsedRss.toString();
      }

      const rawSmartLinkUrl =
        typeof body.smartLinkUrl === 'string' ? body.smartLinkUrl.trim().slice(0, 2048) : '';
      const smartLinkText =
        typeof body.smartLinkText === 'string' ? body.smartLinkText.trim().slice(0, 180) : '';

      let smartLinkUrl: string | undefined;
      if (rawSmartLinkUrl) {
        const parsedSmartLink = validatePublicWebUrl(rawSmartLinkUrl);
        if (!parsedSmartLink) {
          return jsonResponse(
            { error: 'Smartlink URL must be a valid public http:// or https:// URL.' },
            400
          );
        }
        smartLinkUrl = parsedSmartLink.toString();
      }

      const rawTimezone =
        typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 64) : '';
      if (rawTimezone && !isValidTimeZone(rawTimezone)) {
        return jsonResponse({ error: 'Please select a valid timezone.' }, 400);
      }
      const timezone = rawTimezone || 'UTC';

      const hasStart = body.activeStartHour !== undefined && body.activeStartHour !== null && body.activeStartHour !== '';
      const hasEnd = body.activeEndHour !== undefined && body.activeEndHour !== null && body.activeEndHour !== '';
      let activeStartHour: number | null = null;
      let activeEndHour: number | null = null;
      if (hasStart || hasEnd) {
        if (!hasStart || !hasEnd) {
          return jsonResponse(
            { error: 'Both start hour and end hour are required for an active posting window.' },
            400
          );
        }
        const sHour = Number(body.activeStartHour);
        const eHour = Number(body.activeEndHour);
        if (
          !Number.isInteger(sHour) ||
          sHour < 0 ||
          sHour > 23 ||
          !Number.isInteger(eHour) ||
          eHour < 0 ||
          eHour > 23
        ) {
          return jsonResponse({ error: 'Active hours must be integers between 0 and 23.' }, 400);
        }
        if (sHour === eHour) {
          return jsonResponse(
            { error: 'Active window start and end hours must be different.' },
            400
          );
        }
        activeStartHour = sHour;
        activeEndHour = eHour;
      }

      if (!niche) {
        return jsonResponse({ error: 'Niche is required.' }, 400);
      }
      if (!Number.isInteger(postsPerDay) || postsPerDay < 1 || postsPerDay > 24) {
        return jsonResponse({ error: 'Posts per day must be an integer between 1 and 24.' }, 400);
      }
      if (!allConnectedPlatforms && targetPlatforms.length === 0) {
        return jsonResponse(
          {
            error:
              'Select at least one connected platform or enable auto-publish to all connected apps.',
          },
          400
        );
      }

      const nowIso = new Date().toISOString();
      const nextRunAt = computeNextRunAt(
        { postsPerDay, timezone, activeStartHour, activeEndHour },
        Date.now()
      );

      const schedule = {
        id: `sched_${crypto.randomUUID()}`,
        userId,
        name: name || `${niche} Auto-Dispatch`,
        niche,
        customKeywords,
        rssFeedUrl,
        customInstruction: customInstruction || undefined,
        postsPerDay,
        targetPlatforms,
        allConnectedPlatforms,
        publishBlogFirst,
        appendUtmTracking,
        autoAttachFreeImage,
        trustedSourcesOnly,
        smartLinkUrl,
        smartLinkText: smartLinkUrl && smartLinkText ? smartLinkText : undefined,
        timezone,
        activeStartHour,
        activeEndHour,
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

      return jsonResponse({ schedule }, 201);
    }

    const schedToggleMatch = pathname.match(/^\/api\/schedules\/([^/]+)\/toggle$/);
    if (method === 'PATCH' && schedToggleMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const schedId = decodeURIComponent(schedToggleMatch[1]);
      const body = await readJsonBody(request);
      const active = Boolean(body.active);
      let updated = null;

      await saveDb((draft) => {
        const sched = draft.schedules.find((s) => s.id === schedId && s.userId === userId);
        if (sched) {
          sched.active = active;
          updated = sched;
        }
      });

      if (!updated) {
        return jsonResponse({ error: 'Schedule not found.' }, 404);
      }
      return jsonResponse({ schedule: updated });
    }

    const schedPatchMatch = pathname.match(/^\/api\/schedules\/([^/]+)$/);
    if (method === 'PATCH' && schedPatchMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const schedId = decodeURIComponent(schedPatchMatch[1]);
      const body = await readJsonBody(request);

      const hasName = 'name' in body;
      const nextName = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';

      const hasNiche = 'niche' in body;
      const nextNiche = typeof body.niche === 'string' ? body.niche.trim().slice(0, 80) : '';
      if (hasNiche && !nextNiche) {
        return jsonResponse({ error: 'Niche is required.' }, 400);
      }

      const hasKeywords = 'customKeywords' in body;
      const nextKeywords =
        typeof body.customKeywords === 'string' ? body.customKeywords.trim().slice(0, 180) : '';

      const hasInstruction = 'customInstruction' in body;
      const nextInstruction =
        typeof body.customInstruction === 'string'
          ? body.customInstruction.trim().slice(0, 1000)
          : '';

      const hasPostsPerDay = 'postsPerDay' in body;
      const nextPostsPerDay = Number(body.postsPerDay);
      if (
        hasPostsPerDay &&
        (!Number.isInteger(nextPostsPerDay) || nextPostsPerDay < 1 || nextPostsPerDay > 24)
      ) {
        return jsonResponse({ error: 'Posts per day must be an integer between 1 and 24.' }, 400);
      }

      const hasAllConnected = 'allConnectedPlatforms' in body;
      const nextAllConnected = Boolean(body.allConnectedPlatforms);

      const hasTargetPlatforms = 'targetPlatforms' in body;
      const nextTargetPlatforms = hasTargetPlatforms
        ? validatePlatformsArray(body.targetPlatforms)
        : undefined;

      const hasPublishBlogFirst = 'publishBlogFirst' in body;
      const nextPublishBlogFirst = body.publishBlogFirst !== false;

      const hasAppendUtmTracking = 'appendUtmTracking' in body;
      const nextAppendUtmTracking = Boolean(body.appendUtmTracking);

      const hasAutoAttachFreeImage = 'autoAttachFreeImage' in body;
      const nextAutoAttachFreeImage = body.autoAttachFreeImage !== false;

      const hasTrustedSourcesOnly = 'trustedSourcesOnly' in body;
      const nextTrustedSourcesOnly = body.trustedSourcesOnly !== false;

      let parsedRssFeedUrl: string | null | undefined;
      if (body.rssFeedUrl === null || typeof body.rssFeedUrl === 'string') {
        const raw = typeof body.rssFeedUrl === 'string' ? body.rssFeedUrl.trim().slice(0, 2048) : '';
        if (!raw) {
          parsedRssFeedUrl = null;
        } else {
          const valid = validatePublicWebUrl(raw);
          if (!valid) {
            return jsonResponse(
              { error: 'RSS feed URL must be a valid public http:// or https:// URL.' },
              400
            );
          }
          parsedRssFeedUrl = valid.toString();
        }
      }

      let parsedSmartUrl: string | null | undefined;
      if (body.smartLinkUrl === null || typeof body.smartLinkUrl === 'string') {
        const raw = typeof body.smartLinkUrl === 'string' ? body.smartLinkUrl.trim().slice(0, 2048) : '';
        if (!raw) {
          parsedSmartUrl = null;
        } else {
          const valid = validatePublicWebUrl(raw);
          if (!valid) {
            return jsonResponse(
              { error: 'Smartlink URL must be a valid public http:// or https:// URL.' },
              400
            );
          }
          parsedSmartUrl = valid.toString();
        }
      }

      const hasTextUpdate = body.smartLinkText === null || typeof body.smartLinkText === 'string';
      const nextSmartText =
        typeof body.smartLinkText === 'string' ? body.smartLinkText.trim().slice(0, 180) : '';

      const hasTimezone = 'timezone' in body;
      const nextTimezoneRaw =
        typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 64) : '';
      if (hasTimezone && nextTimezoneRaw && !isValidTimeZone(nextTimezoneRaw)) {
        return jsonResponse({ error: 'Please select a valid timezone.' }, 400);
      }

      const hasWindowUpdate = 'activeStartHour' in body || 'activeEndHour' in body;
      let nextWindowStart: number | null | undefined;
      let nextWindowEnd: number | null | undefined;
      if (hasWindowUpdate) {
        const sEmpty =
          body.activeStartHour === null ||
          body.activeStartHour === undefined ||
          body.activeStartHour === '';
        const eEmpty =
          body.activeEndHour === null || body.activeEndHour === undefined || body.activeEndHour === '';
        if (sEmpty && eEmpty) {
          nextWindowStart = null;
          nextWindowEnd = null;
        } else if (sEmpty || eEmpty) {
          return jsonResponse(
            { error: 'Both start hour and end hour are required for an active posting window.' },
            400
          );
        } else {
          const sHour = Number(body.activeStartHour);
          const eHour = Number(body.activeEndHour);
          if (
            !Number.isInteger(sHour) ||
            sHour < 0 ||
            sHour > 23 ||
            !Number.isInteger(eHour) ||
            eHour < 0 ||
            eHour > 23
          ) {
            return jsonResponse({ error: 'Active hours must be integers between 0 and 23.' }, 400);
          }
          if (sHour === eHour) {
            return jsonResponse(
              { error: 'Active window start and end hours must be different.' },
              400
            );
          }
          nextWindowStart = sHour;
          nextWindowEnd = eHour;
        }
      }

      let updated: Record<string, unknown> | null = null;
      let validationError: string | null = null;

      await saveDb((draft) => {
        const sched = draft.schedules.find((s) => s.id === schedId && s.userId === userId);
        if (!sched) return;

        const effectiveAllConnected = hasAllConnected
          ? nextAllConnected
          : Boolean(sched.allConnectedPlatforms);
        const effectiveTargets = nextTargetPlatforms ?? sched.targetPlatforms;
        if (!effectiveAllConnected && effectiveTargets.length === 0) {
          validationError =
            'Select at least one connected platform or enable auto-publish to all connected apps.';
          return;
        }

        if (hasNiche) {
          sched.niche = nextNiche;
        }
        if (hasName) {
          sched.name = nextName || `${sched.niche} Auto-Dispatch`;
        }
        if (hasKeywords) {
          sched.customKeywords = nextKeywords;
        }
        if (parsedRssFeedUrl !== undefined) {
          sched.rssFeedUrl = parsedRssFeedUrl || undefined;
        }
        if (hasInstruction) {
          sched.customInstruction = nextInstruction || undefined;
        }
        if (hasAllConnected) {
          sched.allConnectedPlatforms = nextAllConnected;
        }
        if (nextTargetPlatforms !== undefined) {
          sched.targetPlatforms = nextTargetPlatforms;
        }
        if (hasPublishBlogFirst) {
          sched.publishBlogFirst = nextPublishBlogFirst;
        }
        if (hasAppendUtmTracking) {
          sched.appendUtmTracking = nextAppendUtmTracking;
        }
        if (hasAutoAttachFreeImage) {
          sched.autoAttachFreeImage = nextAutoAttachFreeImage;
        }
        if (hasTrustedSourcesOnly) {
          sched.trustedSourcesOnly = nextTrustedSourcesOnly;
        }
        let timingChanged = false;
        if (hasTimezone) {
          sched.timezone = nextTimezoneRaw || 'UTC';
          timingChanged = true;
        }
        if (hasWindowUpdate) {
          sched.activeStartHour = nextWindowStart ?? null;
          sched.activeEndHour = nextWindowEnd ?? null;
          timingChanged = true;
        }
        if (hasPostsPerDay && nextPostsPerDay !== sched.postsPerDay) {
          sched.postsPerDay = nextPostsPerDay;
          timingChanged = true;
        }
        if (timingChanged) {
          const baseFromMs = sched.lastRunAt ? new Date(sched.lastRunAt).getTime() : Date.now();
          const safeFromMs = Number.isFinite(baseFromMs) ? Math.max(Date.now(), baseFromMs) : Date.now();
          sched.nextRunAt = computeNextRunAt(sched, safeFromMs);
        }
        if (parsedSmartUrl !== undefined) {
          sched.smartLinkUrl = parsedSmartUrl || undefined;
          if (!sched.smartLinkUrl) {
            sched.smartLinkText = undefined;
          }
        }
        if (hasTextUpdate) {
          sched.smartLinkText = sched.smartLinkUrl && nextSmartText ? nextSmartText : undefined;
        }

        appendLog(draft, {
          userId,
          type: 'scheduler',
          platform: 'system',
          scheduleId: sched.id,
          status: 'success',
          message: `Updated schedule "${sched.name}" (${sched.postsPerDay} posts/day).`,
        });

        updated = sched as unknown as Record<string, unknown>;
      });

      if (validationError) {
        return jsonResponse({ error: validationError }, 400);
      }
      if (!updated) {
        return jsonResponse({ error: 'Schedule not found.' }, 404);
      }
      return jsonResponse({ schedule: updated });
    }

    const schedRunMatch = pathname.match(/^\/api\/schedules\/([^/]+)\/run$/);
    if (method === 'POST' && schedRunMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const schedId = decodeURIComponent(schedRunMatch[1]);
      const db = await refreshDbFromD1();
      const schedule = db.schedules.find((s) => s.id === schedId && s.userId === userId);
      if (!schedule) {
        return jsonResponse({ error: 'Schedule not found.' }, 404);
      }

      const result = await runScheduleNow(schedule);
      if (result.error) {
        return jsonResponse({ error: result.error }, 502);
      }
      return jsonResponse({ post: result.post });
    }

    const schedIdMatch = pathname.match(/^\/api\/schedules\/([^/]+)$/);
    if (method === 'DELETE' && schedIdMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const schedId = decodeURIComponent(schedIdMatch[1]);
      let deleted = false;

      await saveDb((draft) => {
        const before = draft.schedules.length;
        draft.schedules = draft.schedules.filter((s) => !(s.id === schedId && s.userId === userId));
        deleted = draft.schedules.length < before;
      });

      if (!deleted) {
        return jsonResponse({ error: 'Schedule not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    // --- Cron Job Endpoint ---
    if (method === 'POST' && pathname === '/api/cron/run') {
      const cronSecret = getEnv('CRON_SECRET')?.trim();
      const authHeader = request.headers.get('authorization') ?? '';

      if (cronSecret && authHeader.startsWith('Bearer ')) {
        const candidate = authHeader.slice('Bearer '.length).trim();
        const a = Buffer.from(candidate, 'utf8');
        const b = Buffer.from(cronSecret, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          const stats = await runDueSchedules();
          return jsonResponse({ ok: true, ...stats });
        }
      }

      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const stats = await runDueSchedules(auth.user.id);
      return jsonResponse({ ok: true, ...stats });
    }

    // --- Activity & Rate-Limit Logs ---
    if (method === 'GET' && pathname === '/api/logs') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const logs = db.logs.filter((l) => l.userId === auth.user.id).slice(0, 150);
      return jsonResponse({ logs });
    }

    // --- Admin Backend Console & Dynamic CMS Routes ---
    if (method === 'POST' && pathname === '/api/admin/login') {
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!isValidEmail(email) || !password) {
        return jsonResponse({ error: 'Admin email and password are required.' }, 400);
      }

      const envPass = getEnv('ADMIN_PASSCODE')?.trim() ?? '';
      const envEmail = getEnv('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';

      if (envPass.length > 0) {
        const passOk = verifyEnvPasscode(password, envPass);
        const emailOk = !envEmail || email === envEmail;
        if (!passOk || !emailOk) {
          return jsonResponse({ error: 'Invalid admin email or passcode.' }, 401);
        }
        const adminUser = await ensureAdminWorkspaceUser(email);
        return jsonResponse({
          adminToken: signAdminToken(email),
          email,
          token: signSessionToken(adminUser),
          user: toPublicUser(adminUser),
        });
      }

      const db = await refreshDbFromD1();
      const matchedAdminCred =
        db.adminCredential !== null &&
        db.adminCredential.email.trim().toLowerCase() === email &&
        verifyPassword(password, db.adminCredential.passwordHash);

      const matchedAdminUser = db.users.find(
        (u) =>
          u.email.trim().toLowerCase() === email &&
          u.role === 'admin' &&
          u.approvalStatus === 'approved' &&
          Boolean(u.passwordHash) &&
          verifyPassword(password, u.passwordHash!)
      );

      if (!matchedAdminCred && !matchedAdminUser) {
        return jsonResponse({ error: 'Invalid admin email or password.' }, 401);
      }

      const adminUser = await ensureAdminWorkspaceUser(email);
      return jsonResponse({
        adminToken: signAdminToken(email),
        email,
        token: signSessionToken(adminUser),
        user: toPublicUser(adminUser),
      });
    }

    if (method === 'PUT' && pathname === '/api/admin/site-config') {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;

      const body = await readJsonBody(request);
      if (body.reset === true) {
        const defaults = createDefaultSiteConfig();
        await saveDb((draft) => {
          draft.siteConfig = defaults;
        });
        return jsonResponse({ siteConfig: defaults });
      }

      const incoming = body.siteConfig as Partial<SiteConfig> | undefined;
      if (!incoming || typeof incoming !== 'object') {
        return jsonResponse({ error: 'siteConfig object is required.' }, 400);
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
              return jsonResponse({ error: 'Canonical URL must start with https:// or http://.' }, 400);
            }
            nextCanonicalUrl = parsed.toString().replace(/\/+$/, '');
          } catch {
            return jsonResponse(
              { error: 'Canonical URL must be a valid URL (e.g. https://yourdomain.com).' },
              400
            );
          }
        }
      }

      let nextSiteIconDataUrl: string | undefined;
      if ('siteIconDataUrl' in incoming) {
        const iconCheck = validateSiteIconDataUrl(incoming.siteIconDataUrl);
        if (iconCheck.ok === false) {
          return jsonResponse({ error: iconCheck.error }, 400);
        }
        nextSiteIconDataUrl = iconCheck.dataUrl;
      }

      let nextSupportEmail: string | undefined;
      if ('supportEmail' in incoming) {
        const rawEmail =
          typeof incoming.supportEmail === 'string' ? incoming.supportEmail.trim() : '';
        if (!rawEmail) {
          nextSupportEmail = '';
        } else if (!isValidEmail(rawEmail)) {
          return jsonResponse({ error: 'Support email must be a valid email address.' }, 400);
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
              return jsonResponse({ error: 'Support URL must start with https:// or http://.' }, 400);
            }
            nextSupportUrl = parsed.toString();
          } catch {
            return jsonResponse(
              { error: 'Support URL must be a valid URL (e.g. https://t.me/support).' },
              400
            );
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
                question:
                  typeof item?.question === 'string' ? item.question.trim().slice(0, 220) : '',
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

      return jsonResponse({ siteConfig: updatedConfig });
    }

    if (method === 'POST' && pathname === '/api/admin/workspace-session') {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;
      const adminEmail = admin.email.trim().toLowerCase();
      if (!adminEmail) {
        return jsonResponse({ error: 'Admin email is unavailable in session.' }, 400);
      }

      const adminUser = await ensureAdminWorkspaceUser(adminEmail);
      const token = signSessionToken(adminUser);
      return jsonResponse({ token, user: toPublicUser(adminUser) });
    }

    const adminApproveMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/approval$/);
    if (method === 'PATCH' && adminApproveMatch) {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;
      const targetUserId = decodeURIComponent(adminApproveMatch[1]);
      const body = await readJsonBody(request);
      const statusInput = body.approvalStatus as UserApprovalStatus;
      if (!['pending', 'approved', 'rejected'].includes(statusInput)) {
        return jsonResponse({ error: 'approvalStatus must be pending, approved, or rejected.' }, 400);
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
        return jsonResponse({ error: 'User not found.' }, 404);
      }
      return jsonResponse({ user: toPublicUser(updatedUser) });
    }

    const adminResetPwMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/reset-password$/);
    if (method === 'POST' && adminResetPwMatch) {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;
      const targetUserId = decodeURIComponent(adminResetPwMatch[1]);
      const body = await readJsonBody(request);
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      if (newPassword.length < 8 || newPassword.length > 128) {
        return jsonResponse({ error: 'New password must be between 8 and 128 characters.' }, 400);
      }

      const db = await refreshDbFromD1();
      const existing = db.users.find((u) => u.id === targetUserId);
      if (!existing) {
        return jsonResponse({ error: 'User not found.' }, 404);
      }
      if (existing.role === 'admin') {
        return jsonResponse(
          {
            error:
              'Administrator credentials are managed via environment secrets or database configuration.',
          },
          403
        );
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

      return jsonResponse({
        ok: true,
        message: `Password reset for ${updatedEmail}. Existing passwords remain hidden and salted with scrypt.`,
      });
    }

    const adminDeletePostMatch = pathname.match(/^\/api\/admin\/posts\/([^/]+)$/);
    if (method === 'DELETE' && adminDeletePostMatch) {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;

      const postId = decodeURIComponent(adminDeletePostMatch[1]);
      const deleteRemote =
        url.searchParams.get('remote') === '1' ||
        url.searchParams.get('deleteRemote') === 'true';

      if (!deleteRemote) {
        let deleted = false;
        await saveDb((draft) => {
          const before = draft.posts.length;
          draft.posts = draft.posts.filter((p) => p.id !== postId);
          deleted = draft.posts.length < before;
        });
        if (!deleted) {
          return jsonResponse({ error: 'Post not found.' }, 404);
        }
        return jsonResponse({ ok: true, deletedFromDb: true, remoteResults: [] });
      }

      const db = await refreshDbFromD1();
      const targetPost = db.posts.find((p) => p.id === postId);
      if (!targetPost) {
        return jsonResponse({ error: 'Post not found.' }, 404);
      }

      const ownerConnections = db.connections.filter((c) => c.userId === targetPost.userId);
      const remoteResults: RemoteDeletePlatformResult[] = await deletePublishedPostFromPlatforms({
        post: targetPost,
        connections: ownerConnections,
      });

      const clearedKeys = new Set(
        remoteResults
          .filter((r) => r.status === 'deleted' || r.status === 'already_deleted')
          .map((r) => `${r.platform}:${r.accountId ?? ''}`)
      );
      const hasUnresolvedRemote = remoteResults.some(
        (r) => r.status === 'failed' || r.status === 'unsupported'
      );

      let deletedFromDb = false;
      await saveDb((draft) => {
        const idx = draft.posts.findIndex((p) => p.id === postId);
        if (idx === -1) return;

        const deletedCount = remoteResults.filter(
          (r) => r.status === 'deleted' || r.status === 'already_deleted'
        ).length;
        const failedCount = remoteResults.filter(
          (r) => r.status === 'failed' || r.status === 'unsupported'
        ).length;

        if (remoteResults.length > 0) {
          appendLog(draft, {
            userId: targetPost.userId,
            type: 'publish',
            platform: 'system',
            postId,
            status: failedCount > 0 ? 'warning' : 'success',
            message: `Admin remote delete for "${targetPost.topic.slice(0, 60)}": ${deletedCount} removed${failedCount > 0 ? `, ${failedCount} unresolved` : ''}.`,
          });
        }

        if (!hasUnresolvedRemote) {
          draft.posts.splice(idx, 1);
          deletedFromDb = true;
        } else {
          const cur = draft.posts[idx];
          cur.publishResults = (cur.publishResults ?? []).filter(
            (r) =>
              !(
                r.status === 'success' &&
                (clearedKeys.has(`${r.platform}:${r.accountId ?? ''}`) ||
                  clearedKeys.has(`${r.platform}:`))
              )
          );
          cur.updatedAt = new Date().toISOString();
        }
      });

      return jsonResponse({
        ok: true,
        deletedFromDb,
        remoteResults,
      });
    }

    if (method === 'POST' && pathname === '/api/admin/ping-keys') {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;

      const body = await readJsonBody(request).catch((): Record<string, unknown> => ({}));
      const scope = body.scope === 'gemini' ? 'gemini' : 'all';

      const items: SystemKeyPingItem[] = [];
      const checkedAt = new Date().toISOString();

      if (scope === 'all') {
        // 1. Cloudflare D1 Database Ping
        if (isD1Configured()) {
          const started = Date.now();
          try {
            await d1Query('SELECT 1 AS ok');
            const d1Snap = getDatabaseStatus();
            items.push({
              id: 'cloudflare-d1',
              service: 'd1',
              label: 'Cloudflare D1 Database',
              configured: true,
              ok: true,
              httpStatus: 200,
              latencyMs: Math.max(1, Date.now() - started),
              message:
                d1Snap.transport === 'binding'
                  ? 'Ping OK — Cloudflare Worker D1 Binding responded to SELECT 1.'
                  : 'Ping OK — Cloudflare D1 HTTP SQL API responded to SELECT 1.',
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
            message: 'Cloudflare D1 binding (DB) or HTTP secrets not configured.',
            checkedAt,
          });
        }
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

      if (scope === 'gemini') {
        return jsonResponse({ items, checkedAt });
      }

      // 3. Pexels Stock Photo API Key Ping (Optional)
      const pexelsKey = await resolveIntegrationKeyAsync('PEXELS_API_KEY');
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
      const pixabayKey = await resolveIntegrationKeyAsync('PIXABAY_API_KEY');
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

      return jsonResponse({ items, checkedAt });
    }

    if (method === 'GET' && pathname === '/api/admin/overview') {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;

      const db = await refreshDbFromD1();
      await ensureIntegrationKeysLoaded();
      const geminiSlots = getConfiguredGeminiKeys().length;
      const pendingUsers = db.users.filter((u) => u.approvalStatus === 'pending').length;

      return jsonResponse({
        adminEmail: admin.email,
        runtime: {
          nodeVersion:
            typeof process !== 'undefined' && typeof process.version === 'string'
              ? process.version
              : 'Cloudflare Workers (nodejs_compat)',
          uptimeSeconds:
            typeof process !== 'undefined' && typeof process.uptime === 'function'
              ? Math.floor(process.uptime())
              : 0,
          passwordHashing: 'scrypt (64-byte derived + 16-byte salt)',
          sessionSigning: 'HMAC-SHA256 Bearer Token',
          cronIntervalSeconds: 60,
          geminiKeySlotsConfigured: geminiSlots,
          database: getDatabaseStatus(),
          envStatus: {
            geminiApiKey: geminiSlots > 0,
            geminiKeySlots: geminiSlots,
            pixabayApiKeyConfigured: Boolean(resolveIntegrationKey('PIXABAY_API_KEY')),
            pexelsApiKeyConfigured: Boolean(resolveIntegrationKey('PEXELS_API_KEY')),
            googleOAuthConfigured: getBloggerOAuthConfig().configured,
            emailResetConfigured: isPasswordResetEmailConfigured(),
            encryptionKeyMode: getEnv('ENCRYPTION_KEY')?.trim() ? 'env' : 'ephemeral-memory',
            sessionSecretMode: getEnv('SESSION_SECRET')?.trim() ? 'env' : 'ephemeral-memory',
            cronSecretConfigured: Boolean(getEnv('CRON_SECRET')?.trim()),
            adminPasscodeMode: getEnv('ADMIN_PASSCODE')?.trim() ? 'env' : 'database',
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
            publishedChannels: (p.publishResults ?? [])
              .filter((r) => r.status === 'success')
              .map((r) => ({
                platform: r.platform,
                accountLabel: r.accountLabel,
                remoteUrl: r.remoteUrl,
                hasRemoteId: Boolean(r.remoteId),
              })),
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
          {
            method: 'GET',
            path: '/api/site-config',
            auth: 'Public',
            purpose: 'Serve live Admin-editable CMS copy, legal policies, and niches',
          },
          {
            method: 'GET',
            path: '/api/site-icon',
            auth: 'Public',
            purpose: 'Serve active or default site icon & favicon (supports ?download=1)',
          },
          {
            method: 'POST',
            path: '/api/auth/register',
            auth: 'Public',
            purpose: 'Register scrypt-hashed account awaiting admin approval',
          },
          {
            method: 'POST',
            path: '/api/auth/login',
            auth: 'Public',
            purpose:
              'Unified login: automatically routes Admin secrets to Admin + Workspace dashboard or approved Members to User workspace',
          },
          {
            method: 'GET',
            path: '/api/oauth/blogger/status',
            auth: 'User Bearer',
            purpose: 'Check Blogger Google OAuth configuration & callback URI',
          },
          {
            method: 'GET',
            path: '/api/oauth/blogger/url',
            auth: 'User Bearer',
            purpose: 'Generate Google OAuth authorization URL with browser-bound state',
          },
          {
            method: 'GET',
            path: '/auth/callback',
            auth: 'OAuth State Cookie',
            purpose: 'Exchange Google OAuth code for offline Blogger refresh_token in Cloudflare D1',
          },
          {
            method: 'POST',
            path: '/api/connections',
            auth: 'User Bearer',
            purpose: 'Add primary or backup social account with priority',
          },
          {
            method: 'PUT',
            path: '/api/connections/:id',
            auth: 'User Bearer',
            purpose: 'Update encrypted credentials or failover priority',
          },
          {
            method: 'POST',
            path: '/api/connections/ping-preview',
            auth: 'User Bearer',
            purpose: 'Ping test unsaved social/blog API credentials before saving',
          },
          {
            method: 'POST',
            path: '/api/connections/:id/ping',
            auth: 'User Bearer',
            purpose: 'Ping test saved account connection and measure live API latency',
          },
          {
            method: 'POST',
            path: '/api/images/search',
            auth: 'User Bearer',
            purpose: 'Search copyright-free Wikimedia, Openverse, Pexels & Pixabay photos',
          },
          {
            method: 'POST',
            path: '/api/generate',
            auth: 'User Bearer',
            purpose: 'Run Gemini Search Grounding with custom instructions, free photo & multi-key failover',
          },
          {
            method: 'POST',
            path: '/api/posts/:id/publish',
            auth: 'User Bearer',
            purpose: 'Blog-first sequential publish + social teaser link sharing across 10 channels',
          },
          {
            method: 'POST',
            path: '/api/schedules',
            auth: 'User Bearer',
            purpose: 'Create 24-hour evenly spaced daily rule',
          },
          {
            method: 'POST',
            path: '/api/auth/forgot-password',
            auth: 'Public (Members Only)',
            purpose: 'Send a 6-digit password reset code and direct email link to approved member accounts',
          },
          {
            method: 'POST',
            path: '/api/auth/reset-password',
            auth: 'Public (Members Only)',
            purpose: 'Verify reset code or email link token and update a member password',
          },
          {
            method: 'POST',
            path: '/api/cron/run',
            auth: 'CRON_SECRET / User',
            purpose: 'Execute due automation schedules',
          },
          {
            method: 'PATCH',
            path: '/api/admin/users/:id/approval',
            auth: 'Admin Bearer',
            purpose: 'Approve, reject, or suspend registered member accounts',
          },
          {
            method: 'POST',
            path: '/api/admin/users/:id/reset-password',
            auth: 'Admin Bearer',
            purpose:
              'Set a new scrypt-hashed password for a member account while keeping existing passwords hidden',
          },
          {
            method: 'POST',
            path: '/api/admin/ping-keys',
            auth: 'Admin Bearer',
            purpose: 'Live ping test for Cloudflare D1, Gemini key pool, Pexels & Pixabay keys',
          },
          {
            method: 'POST',
            path: '/api/admin/workspace-session',
            auth: 'Admin Bearer',
            purpose: 'Launch Admin directly into their own full publishing workspace',
          },
          {
            method: 'PUT',
            path: '/api/admin/site-config',
            auth: 'Admin Bearer',
            purpose: 'Dynamically update frontend & backend site settings',
          },
          {
            method: 'DELETE',
            path: '/api/admin/posts/:id',
            auth: 'Admin Bearer',
            purpose: 'Delete a post from database and optionally remove live posts from connected social/blog platforms (?remote=1)',
          },
          {
            method: 'GET',
            path: '/api/admin/overview',
            auth: 'Admin Bearer',
            purpose: 'Inspect live sanitized backend state',
          },
          {
            method: 'GET',
            path: '/api/inbox/search',
            auth: 'User Bearer',
            purpose: 'Deep full-text search across inbox messages, phone numbers, customers, notes & tags',
          },
          {
            method: 'GET',
            path: '/api/smm/analytics',
            auth: 'User Bearer',
            purpose: 'Verified analytics & CSV/Excel/PDF reporting across real workspace records',
          },
          {
            method: 'POST',
            path: '/api/smm/ai/assist',
            auth: 'User Bearer',
            purpose: 'Drafts-only AI assistant for captions, replies, sentiment & translations',
          },
          {
            method: 'POST',
            path: '/api/smm/ai/seo-caption',
            auth: 'User Bearer',
            purpose: 'SEO caption generator & modifier with optional Google Search keyword grounding',
          },
          {
            method: 'GET',
            path: '/api/smm/settings/overview',
            auth: 'User Bearer',
            purpose: 'Inspect D1 configuration status, API readiness, retention & audit logs',
          },
          {
            method: 'GET',
            path: '/api/smm/settings/backup',
            auth: 'User Bearer',
            purpose: 'Export sanitized workspace backup snapshot as JSON',
          },
        ],
        siteConfig: db.siteConfig,
      });
    }

    // --- Admin Integration Keys & Webhooks (AES-256-GCM encrypted in D1) ---
    if (method === 'GET' && pathname === '/api/admin/integration-keys') {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;
      try {
        const result = await listIntegrationKeysMetaAsync();
        return jsonResponse(result);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unable to load integration keys.' },
          500
        );
      }
    }

    if (method === 'PUT' && pathname === '/api/admin/integration-keys') {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;
      const body = (await request.json().catch(() => null)) as {
        keyName?: unknown;
        value?: unknown;
      } | null;
      const rawKeyName = typeof body?.keyName === 'string' ? body.keyName.trim() : '';
      if (!isValidIntegrationKeyName(rawKeyName)) {
        return jsonResponse({ error: 'Invalid integration key name.' }, 400);
      }
      const validated = sanitizeIntegrationKeyValue(rawKeyName, body?.value);
      if (!validated.ok) {
        return jsonResponse({ error: validated.error }, 400);
      }
      try {
        const result = await saveIntegrationKey(rawKeyName, validated.value);
        return jsonResponse(result);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unable to save integration key.' },
          500
        );
      }
    }

    if (method === 'DELETE' && pathname.startsWith('/api/admin/integration-keys/')) {
      const admin = requireAdminFromRequest(request);
      if ('response' in admin) return admin.response;
      const rawKeyName = decodeURIComponent(
        pathname.slice('/api/admin/integration-keys/'.length)
      ).trim();
      if (!isValidIntegrationKeyName(rawKeyName)) {
        return jsonResponse({ error: 'Invalid integration key name.' }, 400);
      }
      try {
        const result = await deleteIntegrationKey(rawKeyName);
        return jsonResponse(result);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unable to delete integration key.' },
          500
        );
      }
    }

    // --- Unified Messaging Inbox: Public Webhooks (Verified) ---
    if (method === 'GET' && pathname === '/api/webhooks/meta') {
      const mode = url.searchParams.get('hub.mode');
      const challenge = url.searchParams.get('hub.challenge') ?? '';
      const verifyToken = url.searchParams.get('hub.verify_token') ?? '';
      if (mode !== 'subscribe' || !verifyToken) {
        return new Response('Forbidden', { status: 403 });
      }
      const envVerify = await resolveIntegrationKeyAsync('META_WEBHOOK_VERIFY_TOKEN');
      let matched = Boolean(envVerify) && matchesHashConstantTime(verifyToken, hashVerifyToken(envVerify));
      if (!matched) {
        const db = await refreshDbFromD1();
        matched = (db.messagingChannels ?? []).some(
          (ch) =>
            ch.platform !== 'telegram' &&
            Boolean(ch.verifyTokenHash) &&
            matchesHashConstantTime(verifyToken, ch.verifyTokenHash)
        );
      }
      if (!matched) {
        return new Response('Forbidden', { status: 403 });
      }
      return new Response(challenge, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    if (method === 'POST' && pathname === '/api/webhooks/meta') {
      await ensureIntegrationKeysLoaded();
      const rawBody = await request.text();
      const sigCheck = verifyMetaWebhookSignature(
        rawBody,
        request.headers.get('x-hub-signature-256')
      );
      if (!sigCheck.ok) {
        return jsonResponse({ error: 'Invalid webhook signature.' }, 401);
      }

      let payload: unknown = null;
      try {
        payload = rawBody.trim() ? JSON.parse(rawBody) : {};
      } catch {
        return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
      }

      const incoming = extractMetaInboundMessages(payload);
      if (incoming.length === 0) {
        return jsonResponse({ ok: true, received: 0, stored: 0 });
      }

      let stored = 0;
      const autoReplyTargets: Array<{ userId: string; conversationId: string }> = [];
      await saveDb((draft) => {
        for (const msg of incoming) {
          const matchingChannels = (draft.messagingChannels ?? []).filter(
            (ch) =>
              ch.enabled &&
              ch.platform === msg.platform &&
              ch.externalId === msg.channelExternalId
          );
          for (const ch of matchingChannels) {
            const res = upsertInboundMessageInDb(draft, ch, msg);
            if (res.inserted) {
              stored += 1;
              autoReplyTargets.push({ userId: ch.userId, conversationId: res.conversation.id });
            }
          }
        }
      });

      for (const target of autoReplyTargets) {
        scheduleBackground(runAutoReplyForConversation(target.userId, target.conversationId));
      }

      return jsonResponse({ ok: true, received: incoming.length, stored });
    }

    const tgWebhookMatch = /^\/api\/webhooks\/telegram\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'POST' && tgWebhookMatch) {
      const channelId = tgWebhookMatch[1];
      const db = await refreshDbFromD1();
      const channel = (db.messagingChannels ?? []).find(
        (ch) => ch.id === channelId && ch.platform === 'telegram' && ch.enabled
      );
      if (!channel) {
        return jsonResponse({ error: 'Channel not found.' }, 404);
      }
      if (channel.verifyTokenHash) {
        const headerToken = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
        if (!matchesHashConstantTime(headerToken, channel.verifyTokenHash)) {
          return jsonResponse({ error: 'Invalid webhook secret token.' }, 401);
        }
      }

      const update = await readJsonBody(request);
      const incoming = extractTelegramInboundMessage(update);
      if (!incoming) {
        return jsonResponse({ ok: true, stored: 0 });
      }

      let stored = 0;
      let autoReplyTarget: { userId: string; conversationId: string } | null = null;
      await saveDb((draft) => {
        const fresh = (draft.messagingChannels ?? []).find((ch) => ch.id === channelId);
        if (!fresh || !fresh.enabled) return;
        const res = upsertInboundMessageInDb(draft, fresh, incoming);
        if (res.inserted) {
          stored += 1;
          autoReplyTarget = { userId: fresh.userId, conversationId: res.conversation.id };
        }
      });
      if (autoReplyTarget) {
        const t = autoReplyTarget as { userId: string; conversationId: string };
        scheduleBackground(runAutoReplyForConversation(t.userId, t.conversationId));
      }
      return jsonResponse({ ok: true, stored });
    }

    // --- Unified Messaging Inbox: Authenticated Control Dashboard Routes ---
    if (method === 'GET' && pathname === '/api/inbox/overview') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const db = await refreshDbFromD1();
      const { origin } = resolveSiteOriginFromRequest(request, db.siteConfig);

      const userChannels = (db.messagingChannels ?? [])
        .filter((c) => c.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const channelLabelMap = new Map(userChannels.map((c) => [c.id, c.label]));

      const channels: MessagingChannelSummary[] = userChannels.map((c) => ({
        id: c.id,
        platform: c.platform,
        label: c.label,
        externalId: c.externalId,
        maskedHint: c.maskedHint,
        hasVerifyToken: Boolean(c.verifyTokenHash),
        enabled: c.enabled,
        decryptionAvailable: decryptCredentials(c.encryptedCredentials) !== null,
        updatedAt: c.updatedAt,
      }));

      const msgStatsByConv = new Map<
        string,
        { count: number; lastDirection: 'inbound' | 'outbound'; lastInboundAt: string | null }
      >();
      for (const m of db.inboxMessages ?? []) {
        if (m.userId !== userId) continue;
        const cur = msgStatsByConv.get(m.conversationId) ?? {
          count: 0,
          lastDirection: m.direction,
          lastInboundAt: null,
        };
        cur.count += 1;
        cur.lastDirection = m.direction;
        if (m.direction === 'inbound') {
          if (!cur.lastInboundAt || m.createdAt > cur.lastInboundAt) {
            cur.lastInboundAt = m.createdAt;
          }
        }
        msgStatsByConv.set(m.conversationId, cur);
      }

      const conversations = (db.inboxConversations ?? [])
        .filter((c) => c.userId === userId)
        .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
        .map((c) => {
          const stat = msgStatsByConv.get(c.id);
          return {
            id: c.id,
            channelId: c.channelId,
            channelLabel: channelLabelMap.get(c.channelId),
            platform: c.platform,
            externalUserId: c.externalUserId,
            senderName: c.senderName,
            senderHandle: c.senderHandle,
            avatarUrl: c.avatarUrl ?? null,
            status: c.status,
            priority: c.priority ?? 'normal',
            assignedTo: c.assignedTo ?? null,
            tags: c.tags ?? [],
            internalNotes: c.internalNotes ?? [],
            unreadCount: c.unreadCount,
            lastMessageText: c.lastMessageText,
            lastMessageAt: c.lastMessageAt,
            lastInboundAt: c.lastInboundAt ?? stat?.lastInboundAt ?? null,
            lastDirection: c.lastDirection ?? stat?.lastDirection ?? 'inbound',
            messageCount: stat?.count ?? 0,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          };
        });

      const savedReplies: SavedReplyRecord[] = (db.savedReplies ?? [])
        .filter((r) => r.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(({ userId: _uid, ...rest }) => rest);

      const staffSet = new Set<string>();
      for (const u of db.users) {
        if (u.approvalStatus === 'approved' && !u.isGuest && u.displayName) {
          staffSet.add(u.displayName);
        }
      }
      staffSet.add(auth.user.displayName);

      const unrepliedCount = conversations.filter(
        (c) =>
          (c.status === 'open' || c.status === 'pending') &&
          c.lastDirection === 'inbound'
      ).length;

      await ensureIntegrationKeysLoaded();
      const overview: InboxOverview = {
        channels,
        conversations,
        savedReplies,
        staffOptions: Array.from(staffSet).slice(0, 40),
        totalUnread: conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
        openCount: conversations.filter((c) => c.status === 'open').length,
        unrepliedCount,
        metaWebhookUrl: `${origin}/api/webhooks/meta`,
        telegramWebhookBaseUrl: `${origin}/api/webhooks/telegram/`,
        metaAppSecretConfigured: Boolean(resolveIntegrationKey('META_APP_SECRET')),
        metaVerifyTokenEnvConfigured: Boolean(resolveIntegrationKey('META_WEBHOOK_VERIFY_TOKEN')),
      };
      return jsonResponse(overview);
    }

    if (method === 'GET' && pathname === '/api/inbox/search') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const userId = auth.user.id;
      const rawQ = (url.searchParams.get('q') ?? '').trim();
      if (rawQ.length < 2) {
        return jsonResponse({ matches: [] as InboxSearchMatch[] });
      }
      const rawScope = (url.searchParams.get('scope') ?? 'all').trim().toLowerCase();
      const scope: InboxSearchScope =
        rawScope === 'messages' ||
        rawScope === 'phone' ||
        rawScope === 'customer' ||
        rawScope === 'notes'
          ? rawScope
          : 'all';

      const qLower = rawQ.toLowerCase();
      const qDigits = rawQ.replace(/\D/g, '');
      const normalizedPhoneTail =
        qDigits.length >= 6
          ? qDigits.startsWith('880') && qDigits.length >= 11
            ? qDigits.slice(3)
            : qDigits.startsWith('0') && qDigits.length >= 10
              ? qDigits.slice(1)
              : qDigits
          : '';
      const usePhoneMatch = scope === 'phone' || (qDigits.length >= 5 && qDigits.length >= rawQ.replace(/[\s+\-()]/g, '').length * 0.7);

      const matchesPhone = (text: string): boolean => {
        if (!qDigits || qDigits.length < 4) return false;
        const textDigits = text.replace(/\D/g, '');
        if (!textDigits) return false;
        if (textDigits.includes(qDigits)) return true;
        if (normalizedPhoneTail && normalizedPhoneTail.length >= 6 && textDigits.includes(normalizedPhoneTail)) {
          return true;
        }
        return false;
      };

      const makeSnippet = (text: string, needleLower: string): string => {
        const clean = text.replace(/\s+/g, ' ').trim();
        if (clean.length <= 110) return clean;
        let idx = needleLower ? clean.toLowerCase().indexOf(needleLower) : -1;
        if (idx < 0 && qDigits.length >= 4) {
          const digitTarget = (
            normalizedPhoneTail && normalizedPhoneTail.length >= 6 ? normalizedPhoneTail : qDigits
          ).slice(0, 15);
          const m = clean.match(new RegExp(digitTarget.split('').join('[^\\d]{0,3}')));
          if (m && typeof m.index === 'number') idx = m.index;
        }
        if (idx < 0) return `${clean.slice(0, 108)}…`;
        const start = Math.max(0, idx - 34);
        const end = Math.min(clean.length, idx + Math.max(needleLower.length, 20) + 56);
        return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
      };

      const db = await refreshDbFromD1();
      const userConvs = (db.inboxConversations ?? []).filter((c) => c.userId === userId);
      const convMap = new Map(userConvs.map((c) => [c.id, c]));
      const bestByConv = new Map<string, InboxSearchMatch>();

      const recordMatch = (candidate: InboxSearchMatch) => {
        const existing = bestByConv.get(candidate.conversationId);
        if (!existing) {
          bestByConv.set(candidate.conversationId, candidate);
          return;
        }
        if ((candidate.matchedAt ?? '') > (existing.matchedAt ?? '')) {
          bestByConv.set(candidate.conversationId, candidate);
        }
      };

      for (const c of userConvs) {
        if (scope === 'all' || scope === 'customer' || scope === 'phone') {
          const customerHay = `${c.senderName} ${c.senderHandle ?? ''} ${c.externalUserId ?? ''} ${c.channelLabel ?? ''} ${c.assignedTo ?? ''}`;
          const hitText = customerHay.toLowerCase().includes(qLower);
          const hitPhone = usePhoneMatch && matchesPhone(customerHay);
          if (scope === 'phone' ? hitPhone : hitText || hitPhone) {
            recordMatch({
              conversationId: c.id,
              matchedIn: hitPhone ? 'phone' : 'customer',
              snippet: makeSnippet(
                [c.senderName, c.senderHandle, c.externalUserId].filter(Boolean).join(' · '),
                qLower
              ),
              matchedAt: c.lastMessageAt,
            });
          }
        }

        if (scope === 'all' || scope === 'notes') {
          for (const tag of c.tags ?? []) {
            if (tag.toLowerCase().includes(qLower)) {
              recordMatch({
                conversationId: c.id,
                matchedIn: 'tags',
                snippet: `#${tag}`,
                matchedAt: c.lastMessageAt,
              });
              break;
            }
          }
          for (const note of c.internalNotes ?? []) {
            const noteHay = `${note.text} ${note.author ?? ''}`;
            const hitNote = noteHay.toLowerCase().includes(qLower) || (usePhoneMatch && matchesPhone(noteHay));
            if (hitNote) {
              recordMatch({
                conversationId: c.id,
                matchedIn: 'notes',
                snippet: makeSnippet(note.text, qLower),
                matchedAt: note.createdAt,
              });
              break;
            }
          }
        }
      }

      if (scope === 'all' || scope === 'messages' || scope === 'phone') {
        const userMsgs = (db.inboxMessages ?? [])
          .filter((m) => m.userId === userId && convMap.has(m.conversationId))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        for (const m of userMsgs) {
          const hay = `${m.text ?? ''} ${m.attachment?.label ?? ''}`;
          if (!hay.trim()) continue;
          const hitPhone = usePhoneMatch && matchesPhone(hay);
          const hitText = hay.toLowerCase().includes(qLower);
          if (scope === 'phone' ? hitPhone : hitText || hitPhone) {
            const existing = bestByConv.get(m.conversationId);
            if (!existing || existing.matchedIn !== 'message' || (m.createdAt > (existing.matchedAt ?? ''))) {
              if (!existing || existing.matchedIn !== 'phone' || hitPhone) {
                bestByConv.set(m.conversationId, {
                  conversationId: m.conversationId,
                  matchedIn: hitPhone ? 'phone' : 'message',
                  snippet: makeSnippet(hay, qLower),
                  messageId: m.id,
                  matchedAt: m.createdAt,
                });
              }
            }
          }
        }
      }

      const matches = Array.from(bestByConv.values())
        .sort((a, b) => (b.matchedAt ?? '').localeCompare(a.matchedAt ?? ''))
        .slice(0, 100);

      return jsonResponse({ matches });
    }

    if (method === 'POST' && pathname === '/api/inbox/channels') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      if (!isSupportedInboxPlatform(body.platform)) {
        return jsonResponse(
          { error: 'Unsupported messaging platform. Choose WhatsApp, Facebook, Instagram, or Telegram.' },
          400
        );
      }
      const platform: InboxSupportedPlatform = body.platform;
      const validation = validateInboxChannelInput(platform, body.credentials);
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const userId = auth.user.id;
      const label =
        typeof body.label === 'string' && body.label.trim()
          ? body.label.trim().slice(0, 80)
          : `${platform.charAt(0).toUpperCase() + platform.slice(1)} Inbox`;
      const nowIso = new Date().toISOString();
      const channelId = `mch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const encryptedCredentials = encryptCredentials(validation.sanitizedCreds);
      const verifyTokenHash = validation.verifyToken
        ? hashVerifyToken(validation.verifyToken)
        : null;

      await saveDb((draft) => {
        draft.messagingChannels ??= [];
        draft.messagingChannels.unshift({
          id: channelId,
          userId,
          platform,
          label,
          externalId: validation.externalId,
          encryptedCredentials,
          maskedHint: validation.maskedHint,
          verifyTokenHash,
          enabled: true,
          updatedAt: nowIso,
        });
        appendLog(draft, {
          userId,
          type: 'connection',
          platform: platform === 'whatsapp' ? 'system' : platform,
          status: 'success',
          message: `Connected messaging inbox channel "${label}" (${platform}).`,
        });
      });

      const summary: MessagingChannelSummary = {
        id: channelId,
        platform,
        label,
        externalId: validation.externalId,
        maskedHint: validation.maskedHint,
        hasVerifyToken: Boolean(verifyTokenHash),
        enabled: true,
        decryptionAvailable: true,
        updatedAt: nowIso,
      };
      return jsonResponse({ channel: summary }, 201);
    }

    const inboxChannelToggleMatch = /^\/api\/inbox\/channels\/([a-zA-Z0-9_-]{3,80})\/toggle$/.exec(
      pathname
    );
    if (method === 'PATCH' && inboxChannelToggleMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const channelId = inboxChannelToggleMatch[1];
      const body = await readJsonBody(request);
      const enabled = Boolean(body.enabled);
      let found = false;

      await saveDb((draft) => {
        const target = (draft.messagingChannels ?? []).find(
          (c) => c.id === channelId && c.userId === auth.user.id
        );
        if (target) {
          target.enabled = enabled;
          target.updatedAt = new Date().toISOString();
          found = true;
        }
      });

      if (!found) {
        return jsonResponse({ error: 'Messaging channel not found.' }, 404);
      }
      return jsonResponse({ ok: true, enabled });
    }

    const inboxChannelPingMatch = /^\/api\/inbox\/channels\/([a-zA-Z0-9_-]{3,80})\/ping$/.exec(
      pathname
    );
    if (method === 'POST' && inboxChannelPingMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const channelId = inboxChannelPingMatch[1];
      const db = await refreshDbFromD1();
      const channel = (db.messagingChannels ?? []).find(
        (c) => c.id === channelId && c.userId === auth.user.id
      );
      if (!channel) {
        return jsonResponse({ error: 'Messaging channel not found.' }, 404);
      }
      const result = await pingMessagingChannel(channel);
      return jsonResponse({ result });
    }

    const inboxChannelTgSyncMatch =
      /^\/api\/inbox\/channels\/([a-zA-Z0-9_-]{3,80})\/telegram-sync$/.exec(pathname);
    if (method === 'POST' && inboxChannelTgSyncMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const channelId = inboxChannelTgSyncMatch[1];
      const db = await refreshDbFromD1();
      const channel = (db.messagingChannels ?? []).find(
        (c) => c.id === channelId && c.userId === auth.user.id && c.platform === 'telegram'
      );
      if (!channel) {
        return jsonResponse({ error: 'Telegram messaging channel not found.' }, 404);
      }
      const fetched = await fetchTelegramUpdatesForChannel(channel);
      if (!fetched.ok) {
        return jsonResponse({ error: fetched.error || 'Unable to sync Telegram updates.' }, 400);
      }
      let added = 0;
      const autoReplyConvIds = new Set<string>();
      await saveDb((draft) => {
        const fresh = (draft.messagingChannels ?? []).find(
          (c) => c.id === channelId && c.userId === auth.user.id
        );
        if (!fresh) return;
        for (const msg of fetched.messages) {
          const outcome = upsertInboundMessageInDb(draft, fresh, msg);
          if (outcome.inserted) {
            added += 1;
            autoReplyConvIds.add(outcome.conversation.id);
          }
        }
      });
      for (const convId of autoReplyConvIds) {
        scheduleBackground(runAutoReplyForConversation(auth.user.id, convId));
      }
      return jsonResponse({ ok: true, fetched: fetched.messages.length, added });
    }

    const inboxChannelTgWebhookMatch =
      /^\/api\/inbox\/channels\/([a-zA-Z0-9_-]{3,80})\/telegram-webhook$/.exec(pathname);
    if (method === 'POST' && inboxChannelTgWebhookMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const channelId = inboxChannelTgWebhookMatch[1];
      const body = await readJsonBody(request).catch((): Record<string, unknown> => ({}));
      const db = await refreshDbFromD1();
      const channel = (db.messagingChannels ?? []).find(
        (c) => c.id === channelId && c.userId === auth.user.id && c.platform === 'telegram'
      );
      if (!channel) {
        return jsonResponse({ error: 'Telegram messaging channel not found.' }, 404);
      }
      const { origin } = resolveSiteOriginFromRequest(request, db.siteConfig);
      const customWebhookUrl =
        typeof body.webhookUrl === 'string' && body.webhookUrl.trim()
          ? body.webhookUrl.trim()
          : `${origin}/api/webhooks/telegram/${channel.id}`;
      const secretToken =
        typeof body.secretToken === 'string' && body.secretToken.trim().length >= 6
          ? body.secretToken.trim().slice(0, 128)
          : null;

      const reg = await registerTelegramWebhook({
        channel,
        webhookUrl: customWebhookUrl,
        secretToken,
      });
      if (!reg.ok) {
        return jsonResponse({ error: reg.message }, 400);
      }
      if (secretToken) {
        await saveDb((draft) => {
          const target = (draft.messagingChannels ?? []).find(
            (c) => c.id === channelId && c.userId === auth.user.id
          );
          if (target) {
            target.verifyTokenHash = hashVerifyToken(secretToken);
            target.updatedAt = new Date().toISOString();
          }
        });
      }
      return jsonResponse({ ok: true, message: reg.message, webhookUrl: customWebhookUrl });
    }

    const inboxChannelDeleteMatch = /^\/api\/inbox\/channels\/([a-zA-Z0-9_-]{3,80})$/.exec(
      pathname
    );
    if (method === 'DELETE' && inboxChannelDeleteMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const channelId = inboxChannelDeleteMatch[1];
      let found = false;
      await saveDb((draft) => {
        const beforeLen = (draft.messagingChannels ?? []).length;
        draft.messagingChannels = (draft.messagingChannels ?? []).filter(
          (c) => !(c.id === channelId && c.userId === auth.user.id)
        );
        found = draft.messagingChannels.length < beforeLen;
      });
      if (!found) {
        return jsonResponse({ error: 'Messaging channel not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    const inboxConvMessagesMatch =
      /^\/api\/inbox\/conversations\/([a-zA-Z0-9_-]{3,80})\/messages$/.exec(pathname);
    if (method === 'GET' && inboxConvMessagesMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const convId = inboxConvMessagesMatch[1];
      const db = await refreshDbFromD1();
      const conv = (db.inboxConversations ?? []).find(
        (c) => c.id === convId && c.userId === auth.user.id
      );
      if (!conv) {
        return jsonResponse({ error: 'Conversation not found.' }, 404);
      }
      const messages = (db.inboxMessages ?? [])
        .filter((m) => m.conversationId === convId && m.userId === auth.user.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(({ userId: _uid, ...rest }) => rest);
      return jsonResponse({ messages });
    }

    const inboxConvReplyMatch =
      /^\/api\/inbox\/conversations\/([a-zA-Z0-9_-]{3,80})\/reply$/.exec(pathname);
    if (method === 'POST' && inboxConvReplyMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const convId = inboxConvReplyMatch[1];
      const body = await readJsonBody(request);
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      let attachment: InboxAttachment | undefined;
      if (body.attachment && typeof body.attachment === 'object') {
        const rawAtt = body.attachment as Record<string, unknown>;
        const attType =
          rawAtt.type === 'image' || rawAtt.type === 'video' || rawAtt.type === 'file'
            ? (rawAtt.type as InboxAttachmentType)
            : null;
        const attUrl = typeof rawAtt.url === 'string' ? rawAtt.url.trim() : '';
        if (attType && attUrl) {
          const valid = validatePublicHttpsUrl(attUrl);
          if (!valid) {
            return jsonResponse({ error: 'Attachment URL must be a valid public HTTPS URL.' }, 400);
          }
          attachment = {
            type: attType,
            url: valid.toString(),
            label: typeof rawAtt.label === 'string' ? rawAtt.label.trim().slice(0, 80) : undefined,
          };
        }
      }
      if (!text && !attachment) {
        return jsonResponse({ error: 'Enter a reply message or attach a valid HTTPS media file.' }, 400);
      }
      if (text.length > 4000) {
        return jsonResponse({ error: 'Reply message must be 4000 characters or fewer.' }, 400);
      }

      const db = await refreshDbFromD1();
      const conv = (db.inboxConversations ?? []).find(
        (c) => c.id === convId && c.userId === auth.user.id
      );
      if (!conv) {
        return jsonResponse({ error: 'Conversation not found.' }, 404);
      }
      const channel = (db.messagingChannels ?? []).find(
        (c) => c.id === conv.channelId && c.userId === auth.user.id
      );

      let deliveryStatus: 'sent' | 'failed' = 'failed';
      let errorMessage: string | undefined;
      let externalMessageId: string | undefined;

      if (!channel) {
        errorMessage = 'Connected channel was removed. Reconnect this channel to deliver replies.';
      } else if (!channel.enabled) {
        errorMessage = 'This channel is currently paused. Enable it in Channels & Webhooks first.';
      } else {
        const sent = await sendChannelReply({
          channel,
          recipientExternalId: conv.externalUserId,
          text,
          attachment,
          lastInboundAt: conv.lastInboundAt ?? null,
        });
        if (sent.ok) {
          deliveryStatus = 'sent';
          externalMessageId = sent.externalMessageId;
        } else {
          deliveryStatus = 'failed';
          errorMessage = sent.error || 'Failed to deliver message.';
        }
      }

      const nowIso = new Date().toISOString();
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const previewText = text || (attachment ? `[${attachment.type} attachment]` : '');

      await saveDb((draft) => {
        draft.inboxMessages ??= [];
        draft.inboxMessages.push({
          id: msgId,
          userId: auth.user.id,
          conversationId: convId,
          channelId: conv.channelId,
          platform: conv.platform,
          direction: 'outbound',
          externalMessageId,
          text: text || `[${attachment?.type ?? 'file'} attachment]`,
          attachment,
          deliveryStatus,
          errorMessage,
          createdAt: nowIso,
        });
        const target = (draft.inboxConversations ?? []).find(
          (c) => c.id === convId && c.userId === auth.user.id
        );
        if (target) {
          target.unreadCount = 0;
          // Only mark conversation as replied (lastDirection = outbound) when delivery actually succeeded!
          if (deliveryStatus === 'sent') {
            target.lastDirection = 'outbound';
          }
          target.lastMessageText = previewText.slice(0, 240);
          target.lastMessageAt = nowIso;
          target.updatedAt = nowIso;
        }
      });

      return jsonResponse({
        ok: deliveryStatus === 'sent',
        message: {
          id: msgId,
          conversationId: convId,
          channelId: conv.channelId,
          platform: conv.platform,
          direction: 'outbound',
          externalMessageId,
          text: text || `[${attachment?.type ?? 'file'} attachment]`,
          attachment,
          deliveryStatus,
          errorMessage,
          createdAt: nowIso,
        },
      });
    }

    const inboxConvMatch = /^\/api\/inbox\/conversations\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && inboxConvMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const convId = inboxConvMatch[1];
      const body = await readJsonBody(request);
      let updated: Record<string, unknown> | null = null;

      await saveDb((draft) => {
        const target = (draft.inboxConversations ?? []).find(
          (c) => c.id === convId && c.userId === auth.user.id
        );
        if (!target) return;
        if (
          body.status === 'open' ||
          body.status === 'pending' ||
          body.status === 'resolved' ||
          body.status === 'archived'
        ) {
          target.status = body.status as InboxConversationStatus;
        }
        if (typeof body.unreadCount === 'number' && Number.isFinite(body.unreadCount)) {
          target.unreadCount = Math.max(0, Math.min(999, Math.round(body.unreadCount)));
        }
        if (
          body.priority === 'low' ||
          body.priority === 'normal' ||
          body.priority === 'high' ||
          body.priority === 'urgent'
        ) {
          target.priority = body.priority as InboxPriority;
        }
        if (body.assignedTo === null) {
          target.assignedTo = null;
        } else if (typeof body.assignedTo === 'string') {
          target.assignedTo = body.assignedTo.trim().slice(0, 80) || null;
        }
        if (Array.isArray(body.tags)) {
          target.tags = Array.from(
            new Set(
              body.tags
                .map((t) => (typeof t === 'string' ? t.trim().slice(0, 32) : ''))
                .filter(Boolean)
            )
          ).slice(0, 12);
        }
        if (typeof body.addNote === 'string' && body.addNote.trim()) {
          target.internalNotes ??= [];
          const note: InboxInternalNote = {
            id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: body.addNote.trim().slice(0, 600),
            author: auth.user.displayName || auth.user.email,
            createdAt: new Date().toISOString(),
          };
          target.internalNotes.unshift(note);
          if (target.internalNotes.length > 50) {
            target.internalNotes = target.internalNotes.slice(0, 50);
          }
        }
        if (typeof body.removeNoteId === 'string' && body.removeNoteId) {
          target.internalNotes = (target.internalNotes ?? []).filter(
            (n) => n.id !== body.removeNoteId
          );
        }
        if (typeof body.aiAgentPaused === 'boolean') {
          target.aiAgentPaused = body.aiAgentPaused;
        }
        target.updatedAt = new Date().toISOString();
        const { userId: _uid, ...rest } = target;
        updated = rest;
      });

      if (!updated) {
        return jsonResponse({ error: 'Conversation not found.' }, 404);
      }
      return jsonResponse({ conversation: updated });
    }

    if (method === 'DELETE' && inboxConvMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const convId = inboxConvMatch[1];
      let found = false;

      await saveDb((draft) => {
        const beforeLen = (draft.inboxConversations ?? []).length;
        draft.inboxConversations = (draft.inboxConversations ?? []).filter(
          (c) => !(c.id === convId && c.userId === auth.user.id)
        );
        found = draft.inboxConversations.length < beforeLen;
        if (found) {
          draft.inboxMessages = (draft.inboxMessages ?? []).filter(
            (m) => !(m.conversationId === convId && m.userId === auth.user.id)
          );
        }
      });

      if (!found) {
        return jsonResponse({ error: 'Conversation not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/inbox/test-message') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const platform: InboxSupportedPlatform = isSupportedInboxPlatform(body.platform)
        ? body.platform
        : 'whatsapp';
      const senderName =
        typeof body.senderName === 'string' && body.senderName.trim()
          ? body.senderName.trim().slice(0, 80)
          : 'Sample Customer';
      const text =
        typeof body.text === 'string' && body.text.trim()
          ? body.text.trim().slice(0, 1000)
          : 'Hello! I saw your post and want to know more details.';
      const nowIso = new Date().toISOString();

      let createdConvId = '';
      await saveDb((draft) => {
        draft.messagingChannels ??= [];
        const existingChannel = draft.messagingChannels.find(
          (c) => c.userId === auth.user.id && c.platform === platform
        );
        const channelRef = existingChannel ?? {
          id: `demo_${auth.user.id}_${platform}`,
          userId: auth.user.id,
          platform,
          label: `${platform.charAt(0).toUpperCase() + platform.slice(1)} Preview`,
          externalId: 'preview',
          encryptedCredentials: { iv: '', tag: '', ciphertext: '' },
          maskedHint: 'Preview only',
          verifyTokenHash: null,
          enabled: false,
          updatedAt: nowIso,
        };
        const outcome = upsertInboundMessageInDb(draft, channelRef, {
          platform,
          externalUserId: `test_${senderName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'user'}`,
          senderName,
          senderHandle:
            platform === 'telegram'
              ? '@sample_customer'
              : platform === 'instagram'
                ? '@sample.ig'
                : platform === 'whatsapp'
                  ? '+8801700000000'
                  : undefined,
          text,
          timestampIso: nowIso,
        });
        createdConvId = outcome.conversation.id;
      });

      return jsonResponse({ ok: true, conversationId: createdConvId }, 201);
    }

    // --- Saved Replies (Part 09: Quick Replies & Templates) ---
    const VALID_REPLY_CATEGORIES: ReplyTemplateCategory[] = [
      'price_inquiry',
      'delivery_charge',
      'order_confirmation',
      'payment',
      'tracking',
      'product_info',
      'return_policy',
      'complaint',
      'custom',
    ];
    const extractTemplateVars = (text: string): string[] => {
      const matches = text.match(/\{\{[a-z0-9_]+\}\}/gi) ?? [];
      return Array.from(new Set(matches.map((m) => m.toLowerCase())));
    };

    if (method === 'GET' && pathname === '/api/inbox/saved-replies') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const savedReplies: SavedReplyRecord[] = (db.savedReplies ?? [])
        .filter((r) => r.userId === access.workspaceOwnerId)
        .sort((a, b) => {
          const favDiff = Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite));
          if (favDiff !== 0) return favDiff;
          return b.updatedAt.localeCompare(a.updatedAt);
        })
        .map(({ userId: _uid, ...rest }) => ({
          ...rest,
          category: rest.category ?? 'custom',
          isFavorite: Boolean(rest.isFavorite),
          variables: rest.variables ?? extractTemplateVars(rest.text),
        }));
      return jsonResponse({ savedReplies });
    }

    if (method === 'POST' && pathname === '/api/inbox/saved-replies') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_templates')) {
        return jsonResponse({ error: 'You do not have permission to create templates.' }, 403);
      }
      const body = await readJsonBody(request);
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 2000) : '';
      const shortcut =
        typeof body.shortcut === 'string' && body.shortcut.trim()
          ? body.shortcut.trim().slice(0, 32)
          : undefined;
      const categoryRaw = typeof body.category === 'string' ? body.category.trim() : 'custom';
      const category: ReplyTemplateCategory = VALID_REPLY_CATEGORIES.includes(
        categoryRaw as ReplyTemplateCategory
      )
        ? (categoryRaw as ReplyTemplateCategory)
        : 'custom';
      const isFavorite = Boolean(body.isFavorite);
      const variables = extractTemplateVars(text);
      if (!title || !text) {
        return jsonResponse({ error: 'Title and reply text are required.' }, 400);
      }
      const nowIso = new Date().toISOString();
      const id = `srep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await saveDb((draft) => {
        draft.savedReplies ??= [];
        draft.savedReplies.unshift({
          id,
          userId: access.workspaceOwnerId,
          title,
          text,
          shortcut,
          category,
          isFavorite,
          variables,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'template.created',
          resourceType: 'saved_reply',
          resourceId: id,
          details: `Created template "${title}" (${category}).`,
        });
      });
      return jsonResponse(
        {
          savedReply: {
            id,
            title,
            text,
            shortcut,
            category,
            isFavorite,
            variables,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        },
        201
      );
    }

    const savedReplyItemMatch = /^\/api\/inbox\/saved-replies\/([a-zA-Z0-9_-]{3,80})$/.exec(
      pathname
    );
    if (method === 'PATCH' && savedReplyItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_templates')) {
        return jsonResponse({ error: 'You do not have permission to edit templates.' }, 403);
      }
      const replyId = savedReplyItemMatch[1];
      const body = await readJsonBody(request);
      let updated: SavedReplyRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.savedReplies ?? []).find(
          (r) => r.id === replyId && r.userId === access.workspaceOwnerId
        );
        if (!target) return;
        if (typeof body.title === 'string' && body.title.trim()) {
          target.title = body.title.trim().slice(0, 80);
        }
        if (typeof body.text === 'string' && body.text.trim()) {
          target.text = body.text.trim().slice(0, 2000);
          target.variables = extractTemplateVars(target.text);
        }
        if (body.shortcut !== undefined) {
          target.shortcut =
            typeof body.shortcut === 'string' && body.shortcut.trim()
              ? body.shortcut.trim().slice(0, 32)
              : undefined;
        }
        if (
          typeof body.category === 'string' &&
          VALID_REPLY_CATEGORIES.includes(body.category as ReplyTemplateCategory)
        ) {
          target.category = body.category as ReplyTemplateCategory;
        }
        if (typeof body.isFavorite === 'boolean') {
          target.isFavorite = body.isFavorite;
        }
        target.updatedAt = new Date().toISOString();
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'template.updated',
          resourceType: 'saved_reply',
          resourceId: target.id,
          details: `Updated template "${target.title}".`,
        });
        const { userId: _uid, ...rest } = target;
        updated = rest;
      });
      if (!updated) {
        return jsonResponse({ error: 'Saved reply not found.' }, 404);
      }
      return jsonResponse({ savedReply: updated });
    }

    if (method === 'DELETE' && savedReplyItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_templates')) {
        return jsonResponse({ error: 'You do not have permission to delete templates.' }, 403);
      }
      const replyId = savedReplyItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const target = (draft.savedReplies ?? []).find(
          (r) => r.id === replyId && r.userId === access.workspaceOwnerId
        );
        if (!target) return;
        draft.savedReplies = (draft.savedReplies ?? []).filter(
          (r) => !(r.id === replyId && r.userId === access.workspaceOwnerId)
        );
        removed = true;
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'template.deleted',
          resourceType: 'saved_reply',
          resourceId: replyId,
          details: `Deleted template "${target.title}".`,
        });
      });
      if (!removed) {
        return jsonResponse({ error: 'Saved reply not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    // --- Custom Posts (Manual / Scheduled with Specific Page & Account Selection) ---
    if (method === 'GET' && pathname === '/api/custom-posts') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const posts = (db.customPosts ?? [])
        .filter((p) => p.userId === auth.user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return jsonResponse({ customPosts: posts });
    }

    if (method === 'POST' && pathname === '/api/custom-posts') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const validation = validateCustomPostInput(body);
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const mode =
        body.mode === 'publish_now'
          ? 'publish_now'
          : body.mode === 'schedule'
            ? 'schedule'
            : body.mode === 'queue'
              ? 'queue'
              : 'draft';

      if (mode === 'schedule' && !validation.scheduledAt) {
        return jsonResponse(
          { error: 'Choose a date and time to schedule this custom post.' },
          400
        );
      }
      if (mode === 'schedule' && validation.scheduledAt && isScheduledTimeInPast(validation.scheduledAt)) {
        return jsonResponse(
          { error: 'Cannot schedule a post in the past. Choose a future date and time.' },
          400
        );
      }

      const db = await refreshDbFromD1();
      const ownedConnIds = new Set(
        db.connections.filter((c) => c.userId === auth.user.id).map((c) => c.id)
      );
      const validTargets = validation.targetConnectionIds.filter((id) => ownedConnIds.has(id));
      if (validTargets.length === 0) {
        return jsonResponse(
          { error: 'None of the selected Pages/accounts belong to your workspace.' },
          400
        );
      }

      const nowIso = new Date().toISOString();
      const postId = `cpost_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const queueSlotIso =
        mode === 'queue'
          ? computeNextQueueSlotIso(db.customPosts ?? [], auth.user.id)
          : null;
      const queueOrder =
        mode === 'queue'
          ? (db.customPosts ?? []).filter(
              (p) => p.userId === auth.user.id && p.status === 'queued'
            ).length + 1
          : null;

      const record: CustomPostRecord = {
        id: postId,
        userId: auth.user.id,
        title: validation.title,
        caption: validation.caption,
        platformCaptions: validation.platformCaptions,
        hashtags: validation.hashtags,
        mentions: validation.mentions,
        platformHashtags: validation.platformHashtags,
        mediaType: validation.mediaType,
        mediaUrl: validation.mediaUrl,
        mediaUrls: validation.mediaUrls,
        platformMediaUrls: validation.platformMediaUrls,
        thumbnailUrl: validation.thumbnailUrl,
        linkUrl: validation.linkUrl,
        productLinkUrl: validation.productLinkUrl,
        ctaText: validation.ctaText,
        firstComment: validation.firstComment,
        firstCommentResults: [],
        queueOrder,
        recurrence: validation.recurrence,
        recurrenceEndAt: validation.recurrenceEndAt,
        parentRecurringId: null,
        targetConnectionIds: validTargets,
        status:
          mode === 'schedule'
            ? 'scheduled'
            : mode === 'queue'
              ? 'queued'
              : 'draft',
        scheduledAt:
          mode === 'schedule'
            ? validation.scheduledAt
            : mode === 'queue'
              ? queueSlotIso
              : null,
        timezone: validation.timezone,
        publishedAt: null,
        results: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await saveDb((draft) => {
        draft.customPosts ??= [];
        draft.customPosts.unshift(record);
      });

      if (mode === 'publish_now') {
        const published = await dispatchCustomPost(postId);
        return jsonResponse({ customPost: published ?? record }, 201);
      }

      return jsonResponse({ customPost: record }, 201);
    }

    const customPostPublishMatch =
      /^\/api\/custom-posts\/([a-zA-Z0-9_-]{3,80})\/publish$/.exec(pathname);
    if (method === 'POST' && customPostPublishMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const postId = customPostPublishMatch[1];
      const db = await refreshDbFromD1();
      const existing = (db.customPosts ?? []).find(
        (p) => p.id === postId && p.userId === auth.user.id
      );
      if (!existing) {
        return jsonResponse({ error: 'Custom post not found.' }, 404);
      }
      const published = await dispatchCustomPost(postId);
      if (!published) {
        return jsonResponse({ error: 'This custom post is already being published.' }, 409);
      }
      return jsonResponse({ customPost: published });
    }

    const customPostDuplicateMatch =
      /^\/api\/custom-posts\/([a-zA-Z0-9_-]{3,80})\/duplicate$/.exec(pathname);
    if (method === 'POST' && customPostDuplicateMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const postId = customPostDuplicateMatch[1];
      const db = await refreshDbFromD1();
      const existing = (db.customPosts ?? []).find(
        (p) => p.id === postId && p.userId === auth.user.id
      );
      if (!existing) {
        return jsonResponse({ error: 'Custom post not found.' }, 404);
      }
      const nowIso = new Date().toISOString();
      const copyId = `cpost_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const copy: CustomPostRecord = {
        ...structuredClone(existing),
        id: copyId,
        title: existing.title ? `${existing.title.slice(0, 110)} (Copy)` : 'Untitled Post (Copy)',
        status: 'draft',
        scheduledAt: null,
        publishedAt: null,
        queueOrder: null,
        results: [],
        firstCommentResults: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveDb((draft) => {
        draft.customPosts ??= [];
        draft.customPosts.unshift(copy);
      });
      return jsonResponse({ customPost: copy }, 201);
    }

    const customPostCancelMatch =
      /^\/api\/custom-posts\/([a-zA-Z0-9_-]{3,80})\/cancel$/.exec(pathname);
    if (method === 'POST' && customPostCancelMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const postId = customPostCancelMatch[1];
      let updated: CustomPostRecord | null = null;
      let notFound = false;
      let invalidState = false;
      await saveDb((draft) => {
        const target = (draft.customPosts ?? []).find(
          (p) => p.id === postId && p.userId === auth.user.id
        );
        if (!target) {
          notFound = true;
          return;
        }
        if (target.status !== 'scheduled' && target.status !== 'queued') {
          invalidState = true;
          return;
        }
        target.status = 'cancelled';
        target.scheduledAt = null;
        target.queueOrder = null;
        target.updatedAt = new Date().toISOString();
        updated = structuredClone(target);
      });
      if (notFound) return jsonResponse({ error: 'Custom post not found.' }, 404);
      if (invalidState) {
        return jsonResponse(
          { error: 'Only scheduled or queued posts can be cancelled.' },
          400
        );
      }
      return jsonResponse({ customPost: updated });
    }

    const customPostItemMatch = /^\/api\/custom-posts\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && customPostItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const postId = customPostItemMatch[1];
      const body = await readJsonBody(request);
      const db = await refreshDbFromD1();
      const existing = (db.customPosts ?? []).find(
        (p) => p.id === postId && p.userId === auth.user.id
      );
      if (!existing) {
        return jsonResponse({ error: 'Custom post not found.' }, 404);
      }

      const merged = {
        title: body.title !== undefined ? body.title : existing.title,
        caption: body.caption !== undefined ? body.caption : existing.caption,
        platformCaptions:
          body.platformCaptions !== undefined
            ? body.platformCaptions
            : existing.platformCaptions,
        hashtags: body.hashtags !== undefined ? body.hashtags : existing.hashtags,
        mentions: body.mentions !== undefined ? body.mentions : existing.mentions,
        platformHashtags:
          body.platformHashtags !== undefined
            ? body.platformHashtags
            : existing.platformHashtags,
        mediaType: body.mediaType !== undefined ? body.mediaType : existing.mediaType,
        mediaUrl: body.mediaUrl !== undefined ? body.mediaUrl : existing.mediaUrl,
        mediaUrls: body.mediaUrls !== undefined ? body.mediaUrls : existing.mediaUrls,
        platformMediaUrls:
          body.platformMediaUrls !== undefined
            ? body.platformMediaUrls
            : existing.platformMediaUrls,
        thumbnailUrl:
          body.thumbnailUrl !== undefined ? body.thumbnailUrl : existing.thumbnailUrl,
        linkUrl: body.linkUrl !== undefined ? body.linkUrl : existing.linkUrl,
        productLinkUrl:
          body.productLinkUrl !== undefined ? body.productLinkUrl : existing.productLinkUrl,
        ctaText: body.ctaText !== undefined ? body.ctaText : existing.ctaText,
        firstComment:
          body.firstComment !== undefined ? body.firstComment : existing.firstComment,
        targetConnectionIds:
          body.targetConnectionIds !== undefined
            ? body.targetConnectionIds
            : existing.targetConnectionIds,
        scheduledAt:
          body.scheduledAt !== undefined ? body.scheduledAt : existing.scheduledAt,
        timezone: body.timezone !== undefined ? body.timezone : existing.timezone,
        recurrence:
          body.recurrence !== undefined ? body.recurrence : existing.recurrence,
        recurrenceEndAt:
          body.recurrenceEndAt !== undefined
            ? body.recurrenceEndAt
            : existing.recurrenceEndAt,
      };
      const validation = validateCustomPostInput(merged);
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const nextStatusCandidate =
        body.status === 'queued' ||
        body.status === 'scheduled' ||
        body.status === 'draft' ||
        body.status === 'cancelled'
          ? body.status
          : existing.status;

      if (
        nextStatusCandidate === 'scheduled' &&
        body.scheduledAt !== undefined &&
        validation.scheduledAt &&
        isScheduledTimeInPast(validation.scheduledAt)
      ) {
        return jsonResponse(
          { error: 'Cannot schedule a post in the past. Choose a future date and time.' },
          400
        );
      }

      const ownedConnIds = new Set(
        db.connections.filter((c) => c.userId === auth.user.id).map((c) => c.id)
      );
      const validTargets = validation.targetConnectionIds.filter((id) => ownedConnIds.has(id));
      if (validTargets.length === 0) {
        return jsonResponse({ error: 'Select at least one valid connected Page/account.' }, 400);
      }

      let updated: CustomPostRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.customPosts ?? []).find(
          (p) => p.id === postId && p.userId === auth.user.id
        );
        if (!target) return;
        target.title = validation.title;
        target.caption = validation.caption;
        target.platformCaptions = validation.platformCaptions;
        target.hashtags = validation.hashtags;
        target.mentions = validation.mentions;
        target.platformHashtags = validation.platformHashtags;
        target.mediaType = validation.mediaType;
        target.mediaUrl = validation.mediaUrl;
        target.mediaUrls = validation.mediaUrls;
        target.platformMediaUrls = validation.platformMediaUrls;
        target.thumbnailUrl = validation.thumbnailUrl;
        target.linkUrl = validation.linkUrl;
        target.productLinkUrl = validation.productLinkUrl;
        target.ctaText = validation.ctaText;
        target.firstComment = validation.firstComment;
        target.targetConnectionIds = validTargets;
        target.scheduledAt = validation.scheduledAt;
        target.timezone = validation.timezone;
        target.recurrence = validation.recurrence;
        target.recurrenceEndAt = validation.recurrenceEndAt;
        if (body.status === 'queued') {
          target.status = 'queued';
          target.scheduledAt =
            validation.scheduledAt ||
            computeNextQueueSlotIso(draft.customPosts ?? [], auth.user.id);
        } else if (body.status === 'draft' || body.status === 'cancelled') {
          target.status = body.status;
          target.scheduledAt = null;
          target.queueOrder = null;
        } else if (body.status === 'scheduled') {
          target.status = 'scheduled';
        } else if (
          validation.scheduledAt &&
          (target.status === 'draft' || target.status === 'cancelled')
        ) {
          target.status = 'scheduled';
        }
        target.updatedAt = new Date().toISOString();
        updated = structuredClone(target);
      });

      return jsonResponse({ customPost: updated });
    }

    const customPostRescheduleMatch =
      /^\/api\/custom-posts\/([a-zA-Z0-9_-]{3,80})\/reschedule$/.exec(pathname);
    if (method === 'POST' && customPostRescheduleMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const postId = customPostRescheduleMatch[1];
      const body = await readJsonBody(request);
      const rawDate = typeof body.scheduledAt === 'string' ? body.scheduledAt.trim() : '';
      if (!rawDate) {
        return jsonResponse({ error: 'A future scheduled date/time is required.' }, 400);
      }
      const parsedDate = new Date(rawDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return jsonResponse({ error: 'Invalid date/time format.' }, 400);
      }
      const iso = parsedDate.toISOString();
      if (isScheduledTimeInPast(iso)) {
        return jsonResponse(
          { error: 'Cannot reschedule a post into the past. Choose a future date/time.' },
          400
        );
      }
      const recurrence: CustomPostRecurrence | undefined =
        body.recurrence === 'none' ||
        body.recurrence === 'daily' ||
        body.recurrence === 'weekly' ||
        body.recurrence === 'monthly'
          ? body.recurrence
          : undefined;
      let recurrenceEndAt: string | null | undefined = undefined;
      if (body.recurrenceEndAt === null || body.recurrenceEndAt === '') {
        recurrenceEndAt = null;
      } else if (typeof body.recurrenceEndAt === 'string' && body.recurrenceEndAt.trim()) {
        const parsedEnd = new Date(body.recurrenceEndAt.trim());
        if (Number.isNaN(parsedEnd.getTime())) {
          return jsonResponse({ error: 'Invalid recurring end date.' }, 400);
        }
        recurrenceEndAt = parsedEnd.toISOString();
      }
      const tz =
        typeof body.timezone === 'string' && body.timezone.trim()
          ? body.timezone.trim().slice(0, 64)
          : undefined;

      let updated: CustomPostRecord | null = null;
      let notFound = false;
      let alreadyPublished = false;
      await saveDb((draft) => {
        const target = (draft.customPosts ?? []).find(
          (p) => p.id === postId && p.userId === auth.user.id
        );
        if (!target) {
          notFound = true;
          return;
        }
        if (target.status === 'published') {
          alreadyPublished = true;
          return;
        }
        target.scheduledAt = iso;
        target.status = body.status === 'queued' ? 'queued' : 'scheduled';
        if (tz) target.timezone = tz;
        if (recurrence !== undefined) target.recurrence = recurrence;
        if (recurrenceEndAt !== undefined) target.recurrenceEndAt = recurrenceEndAt;
        target.updatedAt = new Date().toISOString();
        updated = structuredClone(target);
      });
      if (notFound) return jsonResponse({ error: 'Custom post not found.' }, 404);
      if (alreadyPublished) {
        return jsonResponse(
          { error: 'Published posts cannot be rescheduled. Duplicate it to schedule again.' },
          400
        );
      }
      const refreshed = await refreshDbFromD1();
      const userPosts = (refreshed.customPosts ?? []).filter((p) => p.userId === auth.user.id);
      return jsonResponse({
        customPost: updated,
        conflicts: detectScheduleConflicts(userPosts),
      });
    }

    // --- PART 06: Content Calendar & Queue Management ---
    if (method === 'GET' && pathname === '/api/calendar/overview') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const posts = (db.customPosts ?? [])
        .filter((p) => p.userId === auth.user.id)
        .sort((a, b) => (a.scheduledAt || a.createdAt).localeCompare(b.scheduledAt || b.createdAt));
      const conflicts = detectScheduleConflicts(posts);
      const queueSettings = await getUserQueueSettings(auth.user.id);
      return jsonResponse({
        posts,
        conflicts,
        queueSettings,
        cronSchedule: '*/5 * * * *',
      });
    }

    if (method === 'PATCH' && pathname === '/api/calendar/queue-settings') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const patch: Partial<Pick<CalendarQueueSettings, 'paused' | 'defaultTimezone'>> = {};
      if (typeof body.paused === 'boolean') patch.paused = body.paused;
      if (typeof body.defaultTimezone === 'string' && body.defaultTimezone.trim()) {
        patch.defaultTimezone = body.defaultTimezone.trim().slice(0, 64);
      }
      const queueSettings = await setUserQueueSettings(auth.user.id, patch);
      return jsonResponse({ queueSettings });
    }

    if (method === 'POST' && pathname === '/api/calendar/queue-swap') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const postIdA = typeof body.postIdA === 'string' ? body.postIdA.trim() : '';
      const postIdB = typeof body.postIdB === 'string' ? body.postIdB.trim() : '';
      if (!postIdA || !postIdB || postIdA === postIdB) {
        return jsonResponse({ error: 'Provide two distinct queued post IDs to swap.' }, 400);
      }
      let swapped = false;
      await saveDb((draft) => {
        const a = (draft.customPosts ?? []).find(
          (p) => p.id === postIdA && p.userId === auth.user.id && p.status === 'queued'
        );
        const b = (draft.customPosts ?? []).find(
          (p) => p.id === postIdB && p.userId === auth.user.id && p.status === 'queued'
        );
        if (!a || !b) return;
        const tempSched = a.scheduledAt;
        a.scheduledAt = b.scheduledAt;
        b.scheduledAt = tempSched;
        const nowIso = new Date().toISOString();
        a.updatedAt = nowIso;
        b.updatedAt = nowIso;
        swapped = true;
      });
      if (!swapped) {
        return jsonResponse({ error: 'Both posts must be in your active queue.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/calendar/bulk-schedule') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const postIds = Array.isArray(body.postIds)
        ? Array.from(
            new Set(
              body.postIds
                .map((id) => (typeof id === 'string' ? id.trim() : ''))
                .filter(Boolean)
            )
          ).slice(0, 50)
        : [];
      if (postIds.length === 0) {
        return jsonResponse({ error: 'Select at least one post for bulk scheduling.' }, 400);
      }
      const rawStart = typeof body.startAt === 'string' ? body.startAt.trim() : '';
      const startDate = new Date(rawStart);
      if (!rawStart || Number.isNaN(startDate.getTime())) {
        return jsonResponse({ error: 'Provide a valid starting date and time.' }, 400);
      }
      if (isScheduledTimeInPast(startDate.toISOString())) {
        return jsonResponse({ error: 'Bulk schedule start time must be in the future.' }, 400);
      }
      const intervalHoursRaw = Number(body.intervalHours);
      const intervalHours =
        Number.isFinite(intervalHoursRaw) && intervalHoursRaw >= 0.5 && intervalHoursRaw <= 720
          ? intervalHoursRaw
          : 24;
      const tz =
        typeof body.timezone === 'string' && body.timezone.trim()
          ? body.timezone.trim().slice(0, 64)
          : undefined;

      const updated: CustomPostRecord[] = [];
      const intervalMs = Math.round(intervalHours * 60 * 60 * 1000);
      await saveDb((draft) => {
        let slotIdx = 0;
        const nowIso = new Date().toISOString();
        for (const id of postIds) {
          const target = (draft.customPosts ?? []).find(
            (p) => p.id === id && p.userId === auth.user.id && p.status !== 'published'
          );
          if (!target) continue;
          const slotIso = new Date(startDate.getTime() + slotIdx * intervalMs).toISOString();
          target.scheduledAt = slotIso;
          target.status = 'scheduled';
          if (tz) target.timezone = tz;
          target.updatedAt = nowIso;
          updated.push(structuredClone(target));
          slotIdx += 1;
        }
      });

      const refreshed = await refreshDbFromD1();
      const userPosts = (refreshed.customPosts ?? []).filter((p) => p.userId === auth.user.id);
      return jsonResponse({
        updated,
        conflicts: detectScheduleConflicts(userPosts),
      });
    }

    // --- PART 07: Media Library (Metadata & External HTTPS Refs only — NO R2/KV/BLOB) ---
    if (method === 'GET' && pathname === '/api/media/overview') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const folders = (db.mediaFolders ?? [])
        .filter((f) => f.userId === auth.user.id)
        .sort((a, b) => a.name.localeCompare(b.name));
      const userItems = (db.mediaItems ?? [])
        .filter((m) => m.userId === auth.user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const userPosts = (db.customPosts ?? []).filter((p) => p.userId === auth.user.id);
      return jsonResponse({
        folders,
        items: enrichMediaItemsWithUsage(userItems, userPosts),
      });
    }

    if (method === 'POST' && pathname === '/api/media/folders') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 64) : '';
      if (!name) return jsonResponse({ error: 'Folder name is required.' }, 400);
      const nowIso = new Date().toISOString();
      const folder: MediaFolderRecord = {
        id: `mfold_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: auth.user.id,
        name,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveDb((draft) => {
        draft.mediaFolders ??= [];
        draft.mediaFolders.push(folder);
      });
      return jsonResponse({ folder }, 201);
    }

    const mediaFolderMatch = /^\/api\/media\/folders\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && mediaFolderMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 64) : '';
      if (!name) return jsonResponse({ error: 'Folder name is required.' }, 400);
      let updated: MediaFolderRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.mediaFolders ?? []).find(
          (f) => f.id === mediaFolderMatch[1] && f.userId === auth.user.id
        );
        if (!target) return;
        target.name = name;
        target.updatedAt = new Date().toISOString();
        updated = structuredClone(target);
      });
      if (!updated) return jsonResponse({ error: 'Folder not found.' }, 404);
      return jsonResponse({ folder: updated });
    }

    if (method === 'DELETE' && mediaFolderMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const folderId = mediaFolderMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.mediaFolders ?? []).length;
        draft.mediaFolders = (draft.mediaFolders ?? []).filter(
          (f) => !(f.id === folderId && f.userId === auth.user.id)
        );
        removed = draft.mediaFolders.length < before;
        if (removed) {
          for (const item of draft.mediaItems ?? []) {
            if (item.userId === auth.user.id && item.folderId === folderId) {
              item.folderId = null;
            }
          }
        }
      });
      if (!removed) return jsonResponse({ error: 'Folder not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/media/items') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const rawItems = Array.isArray(body.items) ? body.items.slice(0, 20) : [body];
      const verifyNow = Boolean(body.verifyUrls);
      const created: MediaItemRecord[] = [];
      const db = await refreshDbFromD1();
      const ownedFolderIds = new Set(
        (db.mediaFolders ?? []).filter((f) => f.userId === auth.user.id).map((f) => f.id)
      );

      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object') continue;
        const v = validateMediaItemInput(raw as Record<string, unknown>);
        if (v.ok === false) {
          return jsonResponse({ error: v.error }, 400);
        }
        const safeFolderId =
          v.folderId && ownedFolderIds.has(v.folderId) ? v.folderId : null;
        const urlStatus = verifyNow ? await probeMediaUrlReachability(v.url) : 'unchecked';
        const nowIso = new Date().toISOString();
        created.push({
          id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          userId: auth.user.id,
          folderId: safeFolderId,
          name: v.name,
          url: v.url,
          fileType: v.fileType,
          mimeType: v.mimeType,
          sizeBytes: v.sizeBytes,
          width: v.width,
          height: v.height,
          durationSeconds: v.durationSeconds,
          fingerprint: v.fingerprint,
          isFavorite: false,
          isProductImage: v.isProductImage,
          productLinkUrl: v.productLinkUrl,
          sku: v.sku,
          urlStatus,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      if (created.length === 0) {
        return jsonResponse({ error: 'No valid media items provided.' }, 400);
      }

      await saveDb((draft) => {
        draft.mediaItems ??= [];
        draft.mediaItems.unshift(...created);
      });
      return jsonResponse({ items: created }, 201);
    }

    const mediaVerifyMatch = /^\/api\/media\/items\/([a-zA-Z0-9_-]{3,80})\/verify$/.exec(pathname);
    if (method === 'POST' && mediaVerifyMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const itemId = mediaVerifyMatch[1];
      const db = await refreshDbFromD1();
      const target = (db.mediaItems ?? []).find(
        (m) => m.id === itemId && m.userId === auth.user.id
      );
      if (!target) return jsonResponse({ error: 'Media item not found.' }, 404);
      const nextStatus = await probeMediaUrlReachability(target.url);
      let updated: MediaItemRecord | null = null;
      await saveDb((draft) => {
        const row = (draft.mediaItems ?? []).find(
          (m) => m.id === itemId && m.userId === auth.user.id
        );
        if (!row) return;
        row.urlStatus = nextStatus;
        row.updatedAt = new Date().toISOString();
        updated = structuredClone(row);
      });
      return jsonResponse({ item: updated });
    }

    const mediaItemMatch = /^\/api\/media\/items\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && mediaItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const itemId = mediaItemMatch[1];
      const body = await readJsonBody(request);
      const db = await refreshDbFromD1();
      const ownedFolderIds = new Set(
        (db.mediaFolders ?? []).filter((f) => f.userId === auth.user.id).map((f) => f.id)
      );

      let productUrlValidated: string | null | undefined = undefined;
      if (body.productLinkUrl === null || body.productLinkUrl === '') {
        productUrlValidated = null;
      } else if (typeof body.productLinkUrl === 'string' && body.productLinkUrl.trim()) {
        const p = validatePublicWebUrl(body.productLinkUrl.trim());
        if (!p) {
          return jsonResponse({ error: 'Product link URL must be a valid public HTTP/HTTPS address.' }, 400);
        }
        productUrlValidated = p.toString();
      }

      let updated: MediaItemRecord | null = null;
      await saveDb((draft) => {
        const row = (draft.mediaItems ?? []).find(
          (m) => m.id === itemId && m.userId === auth.user.id
        );
        if (!row) return;
        if (typeof body.name === 'string' && body.name.trim()) {
          row.name = body.name.trim().slice(0, 140);
        }
        if (body.folderId === null || body.folderId === '') {
          row.folderId = null;
        } else if (typeof body.folderId === 'string' && ownedFolderIds.has(body.folderId)) {
          row.folderId = body.folderId;
        }
        if (typeof body.isFavorite === 'boolean') row.isFavorite = body.isFavorite;
        if (typeof body.isProductImage === 'boolean') row.isProductImage = body.isProductImage;
        if (productUrlValidated !== undefined) row.productLinkUrl = productUrlValidated;
        if (body.sku === null) row.sku = null;
        else if (typeof body.sku === 'string') row.sku = body.sku.trim().slice(0, 64) || null;
        row.updatedAt = new Date().toISOString();
        updated = structuredClone(row);
      });
      if (!updated) return jsonResponse({ error: 'Media item not found.' }, 404);
      return jsonResponse({ item: updated });
    }

    if (method === 'DELETE' && mediaItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const itemId = mediaItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.mediaItems ?? []).length;
        draft.mediaItems = (draft.mediaItems ?? []).filter(
          (m) => !(m.id === itemId && m.userId === auth.user.id)
        );
        removed = draft.mediaItems.length < before;
      });
      if (!removed) return jsonResponse({ error: 'Media item not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    // --- PART 08: Social CRM & Customer Management ---
    if (method === 'GET' && pathname === '/api/crm/customers') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const customers = (db.crmCustomers ?? [])
        .filter((c) => c.userId === auth.user.id)
        .sort((a, b) => b.lastContactAt.localeCompare(a.lastContactAt));
      const orders = (db.crmOrders ?? [])
        .filter((o) => o.userId === auth.user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return jsonResponse({
        customers: buildCrmCustomerSummaries(customers, orders),
        orders,
      });
    }

    if (method === 'POST' && pathname === '/api/crm/sync-from-inbox') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      let imported = 0;
      let skipped = 0;
      await saveDb((draft) => {
        draft.crmCustomers ??= [];
        const existingKeys = new Set(
          draft.crmCustomers
            .filter((c) => c.userId === auth.user.id && c.externalUserId)
            .map((c) => `${c.platform}:${c.externalUserId}`)
        );
        for (const conv of draft.inboxConversations ?? []) {
          if (conv.userId !== auth.user.id) continue;
          const key = `${conv.platform}:${conv.externalUserId}`;
          if (existingKeys.has(key)) {
            skipped += 1;
            continue;
          }
          const nowIso = new Date().toISOString();
          draft.crmCustomers.unshift({
            id: `crm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            userId: auth.user.id,
            name: conv.senderName,
            avatarUrl: null,
            platform: (VALID_CRM_PLATFORMS.has(conv.platform as CrmPlatform)
              ? conv.platform
              : 'facebook') as CrmPlatform,
            externalUserId: conv.externalUserId,
            handle: conv.senderHandle ?? null,
            phone: conv.platform === 'whatsapp' && conv.senderHandle ? conv.senderHandle : null,
            email: null,
            category: 'new',
            tags: [],
            notes: [],
            websiteCustomerId: null,
            websiteCustomerUrl: null,
            followUpAt: null,
            followUpNote: null,
            firstContactAt: conv.createdAt,
            lastContactAt: conv.lastMessageAt,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          existingKeys.add(key);
          imported += 1;
        }
      });
      return jsonResponse({ imported, skipped });
    }

    if (method === 'POST' && pathname === '/api/crm/customers') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
      if (!name) return jsonResponse({ error: 'Customer name is required.' }, 400);
      const platform: CrmPlatform =
        typeof body.platform === 'string' && VALID_CRM_PLATFORMS.has(body.platform as CrmPlatform)
          ? (body.platform as CrmPlatform)
          : 'facebook';
      const category: CrmCustomerCategory =
        typeof body.category === 'string' &&
        VALID_CRM_CATEGORIES.has(body.category as CrmCustomerCategory)
          ? (body.category as CrmCustomerCategory)
          : 'new';

      let avatarUrl: string | null = null;
      if (typeof body.avatarUrl === 'string' && body.avatarUrl.trim()) {
        const parsed = validatePublicHttpsUrl(body.avatarUrl.trim());
        if (!parsed) return jsonResponse({ error: 'Avatar URL must be a valid public HTTPS link.' }, 400);
        avatarUrl = parsed.toString();
      }
      let websiteCustomerUrl: string | null = null;
      if (typeof body.websiteCustomerUrl === 'string' && body.websiteCustomerUrl.trim()) {
        const parsed = validatePublicWebUrl(body.websiteCustomerUrl.trim());
        if (!parsed) return jsonResponse({ error: 'Website customer URL must be a valid public HTTP/HTTPS link.' }, 400);
        websiteCustomerUrl = parsed.toString();
      }

      const nowIso = new Date().toISOString();
      const customer: CrmCustomerRecord = {
        id: `crm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        userId: auth.user.id,
        name,
        avatarUrl,
        platform,
        externalUserId:
          typeof body.externalUserId === 'string' && body.externalUserId.trim()
            ? body.externalUserId.trim().slice(0, 120)
            : null,
        handle:
          typeof body.handle === 'string' && body.handle.trim()
            ? body.handle.trim().slice(0, 100)
            : null,
        phone:
          typeof body.phone === 'string' && body.phone.trim()
            ? body.phone.trim().slice(0, 40)
            : null,
        email:
          typeof body.email === 'string' && body.email.trim()
            ? body.email.trim().slice(0, 120)
            : null,
        category,
        tags: Array.isArray(body.tags)
          ? Array.from(
              new Set(
                body.tags
                  .map((t) => (typeof t === 'string' ? t.trim().slice(0, 32) : ''))
                  .filter(Boolean)
              )
            ).slice(0, 12)
          : [],
        notes: [],
        websiteCustomerId:
          typeof body.websiteCustomerId === 'string' && body.websiteCustomerId.trim()
            ? body.websiteCustomerId.trim().slice(0, 80)
            : null,
        websiteCustomerUrl,
        followUpAt:
          typeof body.followUpAt === 'string' && body.followUpAt.trim()
            ? (() => {
                const d = new Date(body.followUpAt.trim());
                return Number.isNaN(d.getTime()) ? null : d.toISOString();
              })()
            : null,
        followUpNote:
          typeof body.followUpNote === 'string' && body.followUpNote.trim()
            ? body.followUpNote.trim().slice(0, 300)
            : null,
        firstContactAt: nowIso,
        lastContactAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveDb((draft) => {
        draft.crmCustomers ??= [];
        draft.crmCustomers.unshift(customer);
      });
      return jsonResponse({ customer }, 201);
    }

    const crmCustomerMatch = /^\/api\/crm\/customers\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'GET' && crmCustomerMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const detail = buildCrmCustomerDetail(db, auth.user.id, crmCustomerMatch[1]);
      if (!detail) return jsonResponse({ error: 'Customer not found.' }, 404);
      return jsonResponse(detail);
    }

    if (method === 'PATCH' && crmCustomerMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const customerId = crmCustomerMatch[1];
      const body = await readJsonBody(request);

      let websiteUrlChecked: string | null | undefined = undefined;
      if (body.websiteCustomerUrl === null || body.websiteCustomerUrl === '') {
        websiteUrlChecked = null;
      } else if (typeof body.websiteCustomerUrl === 'string' && body.websiteCustomerUrl.trim()) {
        const p = validatePublicWebUrl(body.websiteCustomerUrl.trim());
        if (!p) return jsonResponse({ error: 'Website customer URL must be valid HTTP/HTTPS.' }, 400);
        websiteUrlChecked = p.toString();
      }

      let updated: CrmCustomerRecord | null = null;
      await saveDb((draft) => {
        const row = (draft.crmCustomers ?? []).find(
          (c) => c.id === customerId && c.userId === auth.user.id
        );
        if (!row) return;
        if (typeof body.name === 'string' && body.name.trim()) {
          row.name = body.name.trim().slice(0, 120);
        }
        if (body.phone === null) row.phone = null;
        else if (typeof body.phone === 'string') row.phone = body.phone.trim().slice(0, 40) || null;
        if (body.email === null) row.email = null;
        else if (typeof body.email === 'string') row.email = body.email.trim().slice(0, 120) || null;
        if (body.handle === null) row.handle = null;
        else if (typeof body.handle === 'string') row.handle = body.handle.trim().slice(0, 100) || null;
        if (
          typeof body.category === 'string' &&
          VALID_CRM_CATEGORIES.has(body.category as CrmCustomerCategory)
        ) {
          row.category = body.category as CrmCustomerCategory;
        }
        if (Array.isArray(body.tags)) {
          row.tags = Array.from(
            new Set(
              body.tags
                .map((t) => (typeof t === 'string' ? t.trim().slice(0, 32) : ''))
                .filter(Boolean)
            )
          ).slice(0, 12);
        }
        if (body.websiteCustomerId === null) row.websiteCustomerId = null;
        else if (typeof body.websiteCustomerId === 'string') {
          row.websiteCustomerId = body.websiteCustomerId.trim().slice(0, 80) || null;
        }
        if (websiteUrlChecked !== undefined) row.websiteCustomerUrl = websiteUrlChecked;
        if (body.followUpAt === null || body.followUpAt === '') {
          row.followUpAt = null;
        } else if (typeof body.followUpAt === 'string' && body.followUpAt.trim()) {
          const d = new Date(body.followUpAt.trim());
          if (!Number.isNaN(d.getTime())) row.followUpAt = d.toISOString();
        }
        if (body.followUpNote === null) row.followUpNote = null;
        else if (typeof body.followUpNote === 'string') {
          row.followUpNote = body.followUpNote.trim().slice(0, 300) || null;
        }
        if (typeof body.addNote === 'string' && body.addNote.trim()) {
          row.notes ??= [];
          row.notes.unshift({
            id: `cnote_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: body.addNote.trim().slice(0, 600),
            author: auth.user.displayName || auth.user.email,
            createdAt: new Date().toISOString(),
          });
          row.notes = row.notes.slice(0, 60);
        }
        if (typeof body.removeNoteId === 'string' && body.removeNoteId) {
          row.notes = (row.notes ?? []).filter((n) => n.id !== body.removeNoteId);
        }
        row.updatedAt = new Date().toISOString();
        updated = structuredClone(row);
      });
      if (!updated) return jsonResponse({ error: 'Customer not found.' }, 404);
      return jsonResponse({ customer: updated });
    }

    if (method === 'DELETE' && crmCustomerMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const customerId = crmCustomerMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.crmCustomers ?? []).length;
        draft.crmCustomers = (draft.crmCustomers ?? []).filter(
          (c) => !(c.id === customerId && c.userId === auth.user.id)
        );
        removed = draft.crmCustomers.length < before;
        if (removed) {
          draft.crmOrders = (draft.crmOrders ?? []).filter(
            (o) => !(o.customerId === customerId && o.userId === auth.user.id)
          );
        }
      });
      if (!removed) return jsonResponse({ error: 'Customer not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/crm/orders') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : '';
      const itemsSummary =
        typeof body.itemsSummary === 'string' ? body.itemsSummary.trim().slice(0, 400) : '';
      const amount = Number(body.amount);
      if (!customerId || !itemsSummary || !Number.isFinite(amount) || amount < 0) {
        return jsonResponse(
          { error: 'Customer, items summary, and valid non-negative amount are required.' },
          400
        );
      }
      let productUrl: string | null = null;
      if (typeof body.productUrl === 'string' && body.productUrl.trim()) {
        const p = validatePublicWebUrl(body.productUrl.trim());
        if (!p) return jsonResponse({ error: 'Product URL must be valid HTTP/HTTPS.' }, 400);
        productUrl = p.toString();
      }
      const status: CrmOrderStatus =
        typeof body.status === 'string' &&
        VALID_CRM_ORDER_STATUSES.has(body.status as CrmOrderStatus)
          ? (body.status as CrmOrderStatus)
          : 'pending';
      const nowIso = new Date().toISOString();
      const order: CrmOrderRecord = {
        id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: auth.user.id,
        customerId,
        conversationId:
          typeof body.conversationId === 'string' && body.conversationId.trim()
            ? body.conversationId.trim().slice(0, 80)
            : null,
        orderCode: `ORD-${Date.now().toString().slice(-6)}`,
        itemsSummary,
        productUrl,
        amount: Math.round(amount * 100) / 100,
        currency:
          typeof body.currency === 'string' && body.currency.trim()
            ? body.currency.trim().toUpperCase().slice(0, 8)
            : 'BDT',
        status,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      let custFound = false;
      await saveDb((draft) => {
        const cust = (draft.crmCustomers ?? []).find(
          (c) => c.id === customerId && c.userId === auth.user.id
        );
        if (!cust) return;
        custFound = true;
        draft.crmOrders ??= [];
        draft.crmOrders.unshift(order);
        cust.lastContactAt = nowIso;
        if (status === 'pending' && cust.category === 'new') {
          cust.category = 'pending_order';
        }
        cust.updatedAt = nowIso;
      });
      if (!custFound) return jsonResponse({ error: 'Customer not found.' }, 404);
      return jsonResponse({ order }, 201);
    }

    const crmOrderMatch = /^\/api\/crm\/orders\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && crmOrderMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      let updated: CrmOrderRecord | null = null;
      await saveDb((draft) => {
        const row = (draft.crmOrders ?? []).find(
          (o) => o.id === crmOrderMatch[1] && o.userId === auth.user.id
        );
        if (!row) return;
        if (
          typeof body.status === 'string' &&
          VALID_CRM_ORDER_STATUSES.has(body.status as CrmOrderStatus)
        ) {
          row.status = body.status as CrmOrderStatus;
        }
        if (typeof body.itemsSummary === 'string' && body.itemsSummary.trim()) {
          row.itemsSummary = body.itemsSummary.trim().slice(0, 400);
        }
        if (typeof body.amount === 'number' && Number.isFinite(body.amount) && body.amount >= 0) {
          row.amount = Math.round(body.amount * 100) / 100;
        }
        row.updatedAt = new Date().toISOString();
        updated = structuredClone(row);
      });
      if (!updated) return jsonResponse({ error: 'Order not found.' }, 404);
      return jsonResponse({ order: updated });
    }

    if (method === 'DELETE' && crmOrderMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.crmOrders ?? []).length;
        draft.crmOrders = (draft.crmOrders ?? []).filter(
          (o) => !(o.id === crmOrderMatch[1] && o.userId === auth.user.id)
        );
        removed = draft.crmOrders.length < before;
      });
      if (!removed) return jsonResponse({ error: 'Order not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'DELETE' && customPostItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const postId = customPostItemMatch[1];
      let found = false;
      await saveDb((draft) => {
        const beforeLen = (draft.customPosts ?? []).length;
        draft.customPosts = (draft.customPosts ?? []).filter(
          (p) => !(p.id === postId && p.userId === auth.user.id)
        );
        found = draft.customPosts.length < beforeLen;
      });
      if (!found) {
        return jsonResponse({ error: 'Custom post not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    // --- SMM Platform: Part 01 (Social Dashboard) & Part 02 (Social Account Management) ---
    if (method === 'GET' && pathname === '/api/smm/dashboard') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const rawRange = url.searchParams.get('range');
      const range: SmmDashboardRange =
        rawRange === 'daily' || rawRange === 'weekly' || rawRange === 'monthly'
          ? rawRange
          : 'weekly';
      const accountId = url.searchParams.get('accountId')?.trim() || null;
      const db = await refreshDbFromD1();
      const overview = buildSmmDashboardOverview(db, auth.user.id, range, accountId);
      return jsonResponse(overview);
    }

    if (method === 'GET' && pathname === '/api/smm/accounts') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const accounts = (db.smmAccounts ?? [])
        .filter((a) => a.userId === auth.user.id)
        .map(toSmmAccountSummary);
      return jsonResponse({ accounts });
    }

    if (method === 'POST' && pathname === '/api/smm/accounts/import-existing') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      let stats = { imported: 0, skipped: 0 };
      await saveDb((draft) => {
        stats = importExistingConnectionsIntoSmm(draft, auth.user.id);
      });
      const db = await refreshDbFromD1();
      const accounts = (db.smmAccounts ?? [])
        .filter((a) => a.userId === auth.user.id)
        .map(toSmmAccountSummary);
      return jsonResponse({ ...stats, accounts });
    }

    if (method === 'POST' && pathname === '/api/smm/accounts/sync-all') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const userAccounts = (db.smmAccounts ?? []).filter(
        (a) => a.userId === auth.user.id && a.enabled
      );
      let succeeded = 0;
      let failed = 0;
      for (const acc of userAccounts) {
        const outcome = await syncSmmAccountWithOfficialApi(acc);
        if (outcome.ok) succeeded += 1;
        else failed += 1;
        await saveDb((draft) => {
          applySyncOutcomeToDb(draft, acc.id, outcome);
        });
      }
      const latestDb = await refreshDbFromD1();
      const accounts = (latestDb.smmAccounts ?? [])
        .filter((a) => a.userId === auth.user.id)
        .map(toSmmAccountSummary);
      return jsonResponse({
        total: userAccounts.length,
        succeeded,
        failed,
        accounts,
      });
    }

    if (method === 'POST' && pathname === '/api/smm/accounts') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const validation = validateSmmAccountInput(body, { requireCredentials: true });
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const nowIso = new Date().toISOString();
      const accountId = `smma_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const encryptedCredentials = buildNewCredentialsPayload(validation.credentials);

      const newAccount: StoredSmmAccount = {
        id: accountId,
        userId: auth.user.id,
        platform: validation.platform,
        label: validation.label,
        externalId: validation.externalId || accountId,
        encryptedCredentials,
        maskedHint: validation.maskedHint,
        enabled: true,
        isActive: false,
        healthStatus: 'unverified',
        tokenStatus: 'unknown',
        tokenExpiresAt: validation.tokenExpiresAt,
        permissionStatus: 'unknown',
        permissions: [],
        profile: {
          displayName: validation.label,
          username: null,
          externalId: validation.externalId || accountId,
          avatarUrl: null,
          profileUrl: null,
        },
        metrics: {
          followers: null,
          reach: null,
          impressions: null,
          engagement: null,
          mediaCount: null,
          commentsSynced: false,
          insightsAvailable: false,
          metricsNote: null,
        },
        settings: validation.settings,
        lastSyncedAt: null,
        lastError: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // Verify immediately against the official platform API before accepting as healthy
      const syncOutcome = await syncSmmAccountWithOfficialApi(newAccount);
      let savedSummary: SmmSocialAccountSummary | null = null;
      await saveDb((draft) => {
        draft.smmAccounts ??= [];
        const hasActive = draft.smmAccounts.some((a) => a.userId === auth.user.id && a.isActive);
        newAccount.isActive = !hasActive;
        draft.smmAccounts.unshift(newAccount);
        const applied = applySyncOutcomeToDb(draft, accountId, syncOutcome);
        savedSummary = toSmmAccountSummary(applied ?? newAccount);
      });

      return jsonResponse(
        {
          account: savedSummary,
          verified: syncOutcome.ok,
          verifyMessage: syncOutcome.ok
            ? 'Connected and verified via official API.'
            : syncOutcome.error || 'Saved, but official API verification failed.',
        },
        201
      );
    }

    const smmSyncMatch = /^\/api\/smm\/accounts\/([a-zA-Z0-9_-]{3,80})\/sync$/.exec(pathname);
    if (method === 'POST' && smmSyncMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const accountId = smmSyncMatch[1];
      const db = await refreshDbFromD1();
      const target = (db.smmAccounts ?? []).find(
        (a) => a.id === accountId && a.userId === auth.user.id
      );
      if (!target) {
        return jsonResponse({ error: 'Social account not found.' }, 404);
      }
      const outcome = await syncSmmAccountWithOfficialApi(target);
      let updated: SmmSocialAccountSummary | null = null;
      await saveDb((draft) => {
        const applied = applySyncOutcomeToDb(draft, target.id, outcome);
        if (applied) updated = toSmmAccountSummary(applied);
      });
      return jsonResponse({
        account: updated,
        ok: outcome.ok,
        message: outcome.ok
          ? 'Synced latest real data from official API.'
          : outcome.error || 'Official API sync failed.',
      });
    }

    const smmReconnectMatch =
      /^\/api\/smm\/accounts\/([a-zA-Z0-9_-]{3,80})\/reconnect$/.exec(pathname);
    if (method === 'POST' && smmReconnectMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const accountId = smmReconnectMatch[1];
      const body = await readJsonBody(request);
      const db = await refreshDbFromD1();
      const existing = (db.smmAccounts ?? []).find(
        (a) => a.id === accountId && a.userId === auth.user.id
      );
      if (!existing) {
        return jsonResponse({ error: 'Social account not found.' }, 404);
      }

      const validation = validateSmmAccountInput(
        {
          platform: existing.platform,
          label: typeof body.label === 'string' && body.label.trim() ? body.label : existing.label,
          credentials: body.credentials,
          tokenExpiresAt:
            body.tokenExpiresAt !== undefined ? body.tokenExpiresAt : existing.tokenExpiresAt,
          settings: existing.settings,
        },
        { requireCredentials: true }
      );
      if (validation.ok === false) {
        return jsonResponse({ error: validation.error }, 400);
      }

      const encryptedCredentials = buildNewCredentialsPayload(validation.credentials);
      const candidate: StoredSmmAccount = {
        ...existing,
        encryptedCredentials,
        maskedHint: validation.maskedHint,
        externalId: validation.externalId || existing.externalId,
        tokenExpiresAt: validation.tokenExpiresAt,
        enabled: true,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
      const outcome = await syncSmmAccountWithOfficialApi(candidate);
      let updated: SmmSocialAccountSummary | null = null;
      await saveDb((draft) => {
        const target = (draft.smmAccounts ?? []).find(
          (a) => a.id === accountId && a.userId === auth.user.id
        );
        if (!target) return;
        target.encryptedCredentials = encryptedCredentials;
        target.maskedHint = validation.maskedHint;
        target.externalId = validation.externalId || target.externalId;
        target.tokenExpiresAt = validation.tokenExpiresAt;
        target.enabled = true;
        const applied = applySyncOutcomeToDb(draft, target.id, outcome);
        if (applied) updated = toSmmAccountSummary(applied);
      });

      return jsonResponse({
        account: updated,
        ok: outcome.ok,
        message: outcome.ok
          ? 'Reconnected and verified via official API.'
          : outcome.error || 'Token updated, but verification failed.',
      });
    }

    const smmAccountItemMatch = /^\/api\/smm\/accounts\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && smmAccountItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const accountId = smmAccountItemMatch[1];
      const body = await readJsonBody(request);
      let updated: SmmSocialAccountSummary | null = null;
      let notFound = false;

      await saveDb((draft) => {
        const target = (draft.smmAccounts ?? []).find(
          (a) => a.id === accountId && a.userId === auth.user.id
        );
        if (!target) {
          notFound = true;
          return;
        }
        if (typeof body.label === 'string' && body.label.trim()) {
          target.label = body.label.trim().slice(0, 80);
        }
        if (typeof body.enabled === 'boolean') {
          target.enabled = body.enabled;
        }
        if (body.isActive === true) {
          for (const acc of draft.smmAccounts ?? []) {
            if (acc.userId === auth.user.id) {
              acc.isActive = acc.id === target.id;
            }
          }
        }
        if (body.tokenExpiresAt === null) {
          target.tokenExpiresAt = null;
        } else if (typeof body.tokenExpiresAt === 'string' && body.tokenExpiresAt.trim()) {
          const parsed = new Date(body.tokenExpiresAt.trim());
          if (!Number.isNaN(parsed.getTime())) {
            target.tokenExpiresAt = parsed.toISOString();
          }
        }
        if (body.settings && typeof body.settings === 'object') {
          target.settings = normalizeSmmSettings(body.settings, target.settings);
        }
        target.updatedAt = new Date().toISOString();
        updated = toSmmAccountSummary(target);
      });

      if (notFound) {
        return jsonResponse({ error: 'Social account not found.' }, 404);
      }
      return jsonResponse({ account: updated });
    }

    if (method === 'DELETE' && smmAccountItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const accountId = smmAccountItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.smmAccounts ?? []).length;
        draft.smmAccounts = (draft.smmAccounts ?? []).filter(
          (a) => !(a.id === accountId && a.userId === auth.user.id)
        );
        draft.smmComments = (draft.smmComments ?? []).filter(
          (c) => !(c.accountId === accountId && c.userId === auth.user.id)
        );
        removed = draft.smmAccounts.length < before;
      });
      if (!removed) {
        return jsonResponse({ error: 'Social account not found.' }, 404);
      }
      return jsonResponse({ ok: true });
    }

    // --- SMM Platform: Part 04 (Comment Management) ---
    if (method === 'GET' && pathname === '/api/smm/comments') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const userAccounts = (db.smmAccounts ?? []).filter((a) => a.userId === auth.user.id);
      const accountMap = new Map(userAccounts.map((a) => [a.id, a.label]));
      const comments: SmmCommentRecord[] = (db.smmComments ?? [])
        .filter((c) => c.userId === auth.user.id)
        .sort((a, b) => b.commentedAt.localeCompare(a.commentedAt))
        .map(({ userId: _uid, ...rest }) => rest);

      const staffSet = new Set<string>();
      for (const u of db.users) {
        if (u.approvalStatus === 'approved' && !u.isGuest && u.displayName) {
          staffSet.add(u.displayName);
        }
      }
      staffSet.add(auth.user.displayName);

      return jsonResponse({
        comments,
        accounts: userAccounts.map((a) => ({
          id: a.id,
          platform: a.platform,
          label: accountMap.get(a.id) ?? a.label,
          commentsSynced: Boolean(a.metrics?.commentsSynced),
          enabled: a.enabled,
        })),
        staffOptions: Array.from(staffSet).slice(0, 40),
      });
    }

    const smmCommentReplyMatch =
      /^\/api\/smm\/comments\/([a-zA-Z0-9_.:-]{3,140})\/reply$/.exec(pathname);
    if (method === 'POST' && smmCommentReplyMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const commentId = decodeURIComponent(smmCommentReplyMatch[1]);
      const body = await readJsonBody(request);
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 2000) {
        return jsonResponse({ error: 'Reply must be between 1 and 2000 characters.' }, 400);
      }
      const db = await refreshDbFromD1();
      const comment = (db.smmComments ?? []).find(
        (c) => c.id === commentId && c.userId === auth.user.id
      );
      if (!comment) {
        return jsonResponse({ error: 'Comment not found.' }, 404);
      }
      const account = (db.smmAccounts ?? []).find(
        (a) => a.id === comment.accountId && a.userId === auth.user.id
      );
      if (!account || !account.enabled) {
        return jsonResponse({ error: 'Connected account is missing or paused.' }, 400);
      }
      const result = await replyToOfficialComment({ account, comment, text });
      if (!result.ok) {
        return jsonResponse({ error: result.error || 'Unable to reply to comment.' }, 400);
      }
      let updated: SmmCommentRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.smmComments ?? []).find(
          (c) => c.id === commentId && c.userId === auth.user.id
        );
        if (!target) return;
        target.replied = true;
        target.replyCount = (target.replyCount || 0) + 1;
        const { userId: _uid, ...rest } = target;
        updated = rest;
      });
      return jsonResponse({ ok: true, comment: updated, externalReplyId: result.externalReplyId });
    }

    const smmCommentLikeMatch =
      /^\/api\/smm\/comments\/([a-zA-Z0-9_.:-]{3,140})\/like$/.exec(pathname);
    if (method === 'POST' && smmCommentLikeMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const commentId = decodeURIComponent(smmCommentLikeMatch[1]);
      const db = await refreshDbFromD1();
      const comment = (db.smmComments ?? []).find(
        (c) => c.id === commentId && c.userId === auth.user.id
      );
      if (!comment) {
        return jsonResponse({ error: 'Comment not found.' }, 404);
      }
      const account = (db.smmAccounts ?? []).find(
        (a) => a.id === comment.accountId && a.userId === auth.user.id
      );
      if (!account || !account.enabled) {
        return jsonResponse({ error: 'Connected account is missing or paused.' }, 400);
      }
      const result = await likeOfficialComment({ account, comment });
      if (!result.ok) {
        return jsonResponse({ error: result.error || 'Unable to like comment.' }, 400);
      }
      let updated: SmmCommentRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.smmComments ?? []).find(
          (c) => c.id === commentId && c.userId === auth.user.id
        );
        if (!target) return;
        target.isLiked = true;
        const { userId: _uid, ...rest } = target;
        updated = rest;
      });
      return jsonResponse({ ok: true, comment: updated });
    }

    const smmCommentHideMatch =
      /^\/api\/smm\/comments\/([a-zA-Z0-9_.:-]{3,140})\/hide$/.exec(pathname);
    if (method === 'POST' && smmCommentHideMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const commentId = decodeURIComponent(smmCommentHideMatch[1]);
      const body = await readJsonBody(request);
      const hidden = Boolean(body.hidden);
      const db = await refreshDbFromD1();
      const comment = (db.smmComments ?? []).find(
        (c) => c.id === commentId && c.userId === auth.user.id
      );
      if (!comment) {
        return jsonResponse({ error: 'Comment not found.' }, 404);
      }
      const account = (db.smmAccounts ?? []).find(
        (a) => a.id === comment.accountId && a.userId === auth.user.id
      );
      if (!account || !account.enabled) {
        return jsonResponse({ error: 'Connected account is missing or paused.' }, 400);
      }
      const result = await setOfficialCommentHidden({ account, comment, hidden });
      if (!result.ok) {
        return jsonResponse({ error: result.error || 'Unable to update comment visibility.' }, 400);
      }
      let updated: SmmCommentRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.smmComments ?? []).find(
          (c) => c.id === commentId && c.userId === auth.user.id
        );
        if (!target) return;
        target.isHidden = hidden;
        const { userId: _uid, ...rest } = target;
        updated = rest;
      });
      return jsonResponse({ ok: true, comment: updated });
    }

    const smmCommentItemMatch =
      /^\/api\/smm\/comments\/([a-zA-Z0-9_.:-]{3,140})$/.exec(pathname);
    if (method === 'PATCH' && smmCommentItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const commentId = decodeURIComponent(smmCommentItemMatch[1]);
      const body = await readJsonBody(request);
      let updated: SmmCommentRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.smmComments ?? []).find(
          (c) => c.id === commentId && c.userId === auth.user.id
        );
        if (!target) return;
        if (body.assignedTo === null) {
          target.assignedTo = null;
        } else if (typeof body.assignedTo === 'string') {
          target.assignedTo = body.assignedTo.trim().slice(0, 80) || null;
        }
        if (typeof body.addNote === 'string' && body.addNote.trim()) {
          target.internalNotes ??= [];
          target.internalNotes.unshift({
            id: `cnote_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: body.addNote.trim().slice(0, 600),
            author: auth.user.displayName || auth.user.email,
            createdAt: new Date().toISOString(),
          });
          if (target.internalNotes.length > 50) {
            target.internalNotes = target.internalNotes.slice(0, 50);
          }
        }
        if (typeof body.removeNoteId === 'string' && body.removeNoteId) {
          target.internalNotes = (target.internalNotes ?? []).filter(
            (n) => n.id !== body.removeNoteId
          );
        }
        const { userId: _uid, ...rest } = target;
        updated = rest;
      });
      if (!updated) {
        return jsonResponse({ error: 'Comment not found.' }, 404);
      }
      return jsonResponse({ comment: updated });
    }

    if (method === 'DELETE' && smmCommentItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const commentId = decodeURIComponent(smmCommentItemMatch[1]);
      const db = await refreshDbFromD1();
      const comment = (db.smmComments ?? []).find(
        (c) => c.id === commentId && c.userId === auth.user.id
      );
      if (!comment) {
        return jsonResponse({ error: 'Comment not found.' }, 404);
      }
      const account = (db.smmAccounts ?? []).find(
        (a) => a.id === comment.accountId && a.userId === auth.user.id
      );
      if (!account || !account.enabled) {
        return jsonResponse({ error: 'Connected account is missing or paused.' }, 400);
      }
      const result = await deleteOfficialComment({ account, comment });
      if (!result.ok) {
        return jsonResponse({ error: result.error || 'Unable to delete comment.' }, 400);
      }
      await saveDb((draft) => {
        draft.smmComments = (draft.smmComments ?? []).filter(
          (c) => !(c.id === commentId && c.userId === auth.user.id)
        );
      });
      return jsonResponse({ ok: true });
    }

    // --- PART 10: Team & Staff Management (reuses existing Auth & RBAC) ---
    const VALID_STAFF_ROLES: StaffRole[] = ['manager', 'editor', 'agent', 'analyst'];
    const VALID_TASK_TYPES: TeamTaskType[] = [
      'conversation',
      'comment',
      'post_approval',
      'follow_up',
      'general',
    ];
    const VALID_TASK_STATUSES: TeamTaskStatus[] = ['open', 'in_progress', 'done', 'cancelled'];
    const VALID_SMM_PLATFORMS: SmmPlatformId[] = [
      'facebook',
      'instagram',
      'tiktok',
      'youtube',
      'whatsapp',
      'linkedin',
      'pinterest',
      'x',
    ];

    if (method === 'GET' && pathname === '/api/smm/users-lookup') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      if (!access.isOwnerOrAdmin) {
        return jsonResponse({ error: 'Only workspace owners or admins can list users.' }, 403);
      }
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const users = db.users
        .filter((u) => !u.isGuest && u.id !== access.workspaceOwnerId)
        .filter((u) =>
          q
            ? u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)
            : true
        )
        .slice(0, 30)
        .map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.displayName,
          role: u.role,
          approvalStatus: u.approvalStatus,
        }));
      return jsonResponse({ users });
    }

    if (method === 'GET' && pathname === '/api/smm/staff') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const staff = mapTeamStaffRecords(db, access.workspaceOwnerId);
      return jsonResponse({
        staff,
        currentAccess: {
          workspaceOwnerId: access.workspaceOwnerId,
          actorRole: access.actorRole,
          isOwnerOrAdmin: access.isOwnerOrAdmin,
          permissions: Array.from(access.permissions),
        },
      });
    }

    if (method === 'POST' && pathname === '/api/smm/staff') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!access.isOwnerOrAdmin) {
        return jsonResponse({ error: 'Only workspace owners or admins can add staff.' }, 403);
      }
      const body = await readJsonBody(request);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const targetUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const targetUser = preDb.users.find(
        (u) => !u.isGuest && ((targetUserId && u.id === targetUserId) || (email && u.email.toLowerCase() === email))
      );
      if (!targetUser) {
        return jsonResponse(
          {
            error:
              'User account not found. Ask the staff member to register using the existing login system first, then assign them here.',
          },
          404
        );
      }
      if (targetUser.id === access.workspaceOwnerId) {
        return jsonResponse({ error: 'The workspace owner already has full access.' }, 400);
      }
      const staffRoleRaw = typeof body.staffRole === 'string' ? body.staffRole : 'agent';
      const staffRole: StaffRole = VALID_STAFF_ROLES.includes(staffRoleRaw as StaffRole)
        ? (staffRoleRaw as StaffRole)
        : 'agent';
      const permissions: StaffPermissionKey[] = Array.isArray(body.permissions)
        ? body.permissions.filter((p): p is StaffPermissionKey =>
            ALL_STAFF_PERMISSIONS.includes(p as StaffPermissionKey)
          )
        : [];
      const assignedPlatforms: SmmPlatformId[] = Array.isArray(body.assignedPlatforms)
        ? body.assignedPlatforms.filter((p): p is SmmPlatformId =>
            VALID_SMM_PLATFORMS.includes(p as SmmPlatformId)
          )
        : [];
      const title =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 80)
          : null;
      const nowIso = new Date().toISOString();
      let staffId = '';
      await saveDb((draft) => {
        draft.teamStaff ??= [];
        const existing = draft.teamStaff.find(
          (s) => s.workspaceOwnerId === access.workspaceOwnerId && s.userId === targetUser.id
        );
        if (existing) {
          existing.staffRole = staffRole;
          existing.title = title;
          if (permissions.length > 0) existing.permissions = permissions;
          existing.assignedPlatforms = assignedPlatforms;
          existing.active = true;
          existing.updatedAt = nowIso;
          staffId = existing.id;
        } else {
          staffId = `stf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          draft.teamStaff.unshift({
            id: staffId,
            workspaceOwnerId: access.workspaceOwnerId,
            userId: targetUser.id,
            staffRole,
            title,
            permissions,
            active: true,
            assignedPlatforms,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
        appendNotification(draft, {
          userId: access.workspaceOwnerId,
          category: 'staff_assignment',
          severity: 'info',
          title: 'Staff member updated',
          message: `${targetUser.displayName} assigned as ${staffRole}.`,
          targetTab: 'team',
          targetId: staffId,
          dedupeKey: `staff_add_${staffId}_${nowIso.slice(0, 16)}`,
        });
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'staff.added',
          resourceType: 'team_staff',
          resourceId: staffId,
          details: `Assigned ${targetUser.email} as ${staffRole}.`,
        });
      });
      const updatedDb = await refreshDbFromD1();
      const record = mapTeamStaffRecords(updatedDb, access.workspaceOwnerId).find(
        (s) => s.id === staffId
      );
      return jsonResponse({ staff: record }, 201);
    }

    const smmStaffItemMatch = /^\/api\/smm\/staff\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && smmStaffItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!access.isOwnerOrAdmin) {
        return jsonResponse({ error: 'Only workspace owners or admins can edit staff.' }, 403);
      }
      const staffId = smmStaffItemMatch[1];
      const body = await readJsonBody(request);
      let found = false;
      await saveDb((draft) => {
        const target = (draft.teamStaff ?? []).find(
          (s) => s.id === staffId && s.workspaceOwnerId === access.workspaceOwnerId
        );
        if (!target) return;
        found = true;
        if (
          typeof body.staffRole === 'string' &&
          VALID_STAFF_ROLES.includes(body.staffRole as StaffRole)
        ) {
          target.staffRole = body.staffRole as StaffRole;
        }
        if (body.title !== undefined) {
          target.title =
            typeof body.title === 'string' && body.title.trim()
              ? body.title.trim().slice(0, 80)
              : null;
        }
        if (Array.isArray(body.permissions)) {
          target.permissions = body.permissions.filter((p): p is StaffPermissionKey =>
            ALL_STAFF_PERMISSIONS.includes(p as StaffPermissionKey)
          );
        }
        if (Array.isArray(body.assignedPlatforms)) {
          target.assignedPlatforms = body.assignedPlatforms.filter((p): p is SmmPlatformId =>
            VALID_SMM_PLATFORMS.includes(p as SmmPlatformId)
          );
        }
        if (typeof body.active === 'boolean') {
          target.active = body.active;
        }
        target.updatedAt = new Date().toISOString();
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'staff.updated',
          resourceType: 'team_staff',
          resourceId: target.id,
          details: `Updated staff role (${target.staffRole}) and permissions.`,
        });
      });
      if (!found) return jsonResponse({ error: 'Staff member not found.' }, 404);
      const updatedDb = await refreshDbFromD1();
      const record = mapTeamStaffRecords(updatedDb, access.workspaceOwnerId).find(
        (s) => s.id === staffId
      );
      return jsonResponse({ staff: record });
    }

    if (method === 'DELETE' && smmStaffItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!access.isOwnerOrAdmin) {
        return jsonResponse({ error: 'Only workspace owners or admins can remove staff.' }, 403);
      }
      const staffId = smmStaffItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const target = (draft.teamStaff ?? []).find(
          (s) => s.id === staffId && s.workspaceOwnerId === access.workspaceOwnerId
        );
        if (!target) return;
        draft.teamStaff = (draft.teamStaff ?? []).filter((s) => s.id !== staffId);
        removed = true;
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'staff.removed',
          resourceType: 'team_staff',
          resourceId: staffId,
          details: `Removed staff assignment for user ${target.userId}.`,
        });
      });
      if (!removed) return jsonResponse({ error: 'Staff member not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && pathname === '/api/smm/staff-performance') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      return jsonResponse({
        performance: buildStaffPerformance(db, access.workspaceOwnerId),
      });
    }

    if (method === 'GET' && pathname === '/api/smm/tasks') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const tasks = (db.teamTasks ?? [])
        .filter((t) => t.userId === access.workspaceOwnerId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return jsonResponse({ tasks });
    }

    if (method === 'POST' && pathname === '/api/smm/tasks') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const body = await readJsonBody(request);
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
      if (!title) return jsonResponse({ error: 'Task title is required.' }, 400);
      const taskType: TeamTaskType = VALID_TASK_TYPES.includes(body.taskType as TeamTaskType)
        ? (body.taskType as TeamTaskType)
        : 'general';
      const priority: InboxPriority =
        body.priority === 'low' ||
        body.priority === 'high' ||
        body.priority === 'urgent'
          ? body.priority
          : 'normal';
      const nowIso = new Date().toISOString();
      const task: TeamTaskRecord = {
        id: `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: access.workspaceOwnerId,
        title,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim().slice(0, 1000)
            : null,
        taskType,
        targetType: typeof body.targetType === 'string' ? body.targetType.slice(0, 40) : null,
        targetId: typeof body.targetId === 'string' ? body.targetId.slice(0, 80) : null,
        assignedToUserId:
          typeof body.assignedToUserId === 'string' && body.assignedToUserId.trim()
            ? body.assignedToUserId.trim()
            : null,
        assignedToName:
          typeof body.assignedToName === 'string' && body.assignedToName.trim()
            ? body.assignedToName.trim().slice(0, 80)
            : null,
        priority,
        status: 'open',
        dueAt: typeof body.dueAt === 'string' && body.dueAt.trim() ? body.dueAt.trim() : null,
        approvalStatus: taskType === 'post_approval' ? 'pending' : null,
        notes: [],
        createdByUserId: access.actorUserId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveDb((draft) => {
        draft.teamTasks ??= [];
        draft.teamTasks.unshift(task);
        if (task.assignedToName) {
          appendNotification(draft, {
            userId: access.workspaceOwnerId,
            category: 'staff_assignment',
            severity: task.priority === 'urgent' ? 'warning' : 'info',
            title: `Task assigned to ${task.assignedToName}`,
            message: task.title,
            targetTab: 'team',
            targetId: task.id,
            dedupeKey: `task_assign_${task.id}`,
          });
        }
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'task.created',
          resourceType: 'team_task',
          resourceId: task.id,
          details: `Created task "${task.title}".`,
        });
      });
      return jsonResponse({ task }, 201);
    }

    const smmTaskItemMatch = /^\/api\/smm\/tasks\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && smmTaskItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const taskId = smmTaskItemMatch[1];
      const body = await readJsonBody(request);
      if (
        (body.approvalStatus === 'approved' || body.approvalStatus === 'rejected') &&
        !hasPermission(access, 'approve_posts')
      ) {
        return jsonResponse({ error: 'You do not have permission to approve posts.' }, 403);
      }
      let updated: TeamTaskRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.teamTasks ?? []).find(
          (t) => t.id === taskId && t.userId === access.workspaceOwnerId
        );
        if (!target) return;
        if (typeof body.status === 'string' && VALID_TASK_STATUSES.includes(body.status as TeamTaskStatus)) {
          target.status = body.status as TeamTaskStatus;
        }
        if (
          body.priority === 'low' ||
          body.priority === 'normal' ||
          body.priority === 'high' ||
          body.priority === 'urgent'
        ) {
          target.priority = body.priority;
        }
        if (body.assignedToUserId !== undefined) {
          target.assignedToUserId =
            typeof body.assignedToUserId === 'string' && body.assignedToUserId.trim()
              ? body.assignedToUserId.trim()
              : null;
        }
        if (body.assignedToName !== undefined) {
          target.assignedToName =
            typeof body.assignedToName === 'string' && body.assignedToName.trim()
              ? body.assignedToName.trim().slice(0, 80)
              : null;
        }
        if (
          body.approvalStatus === 'pending' ||
          body.approvalStatus === 'approved' ||
          body.approvalStatus === 'rejected'
        ) {
          target.approvalStatus = body.approvalStatus;
          if (body.approvalStatus === 'approved') target.status = 'done';
        }
        if (typeof body.noteText === 'string' && body.noteText.trim()) {
          target.notes = [
            ...(target.notes ?? []),
            {
              id: `tn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              text: body.noteText.trim().slice(0, 800),
              author: access.actorName,
              createdAt: new Date().toISOString(),
            },
          ];
        }
        target.updatedAt = new Date().toISOString();
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'task.updated',
          resourceType: 'team_task',
          resourceId: target.id,
          details: `Updated task "${target.title}" (status: ${target.status}${target.approvalStatus ? `, approval: ${target.approvalStatus}` : ''}).`,
        });
        updated = target;
      });
      if (!updated) return jsonResponse({ error: 'Task not found.' }, 404);
      return jsonResponse({ task: updated });
    }

    if (method === 'DELETE' && smmTaskItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const taskId = smmTaskItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.teamTasks ?? []).length;
        draft.teamTasks = (draft.teamTasks ?? []).filter(
          (t) => !(t.id === taskId && t.userId === access.workspaceOwnerId)
        );
        removed = draft.teamTasks.length < before;
      });
      if (!removed) return jsonResponse({ error: 'Task not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    // --- PART 11: Analytics & Reports (Real Data Only) ---
    if (method === 'GET' && pathname === '/api/smm/analytics') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      if (!hasPermission(access, 'view_analytics')) {
        return jsonResponse({ error: 'You do not have permission to view analytics.' }, 403);
      }
      const rangeRaw = url.searchParams.get('range') || 'weekly';
      const range: AnalyticsRange =
        rangeRaw === 'daily' ||
        rangeRaw === 'weekly' ||
        rangeRaw === 'monthly' ||
        rangeRaw === 'custom'
          ? rangeRaw
          : 'weekly';
      const report = buildAnalyticsReport(
        db,
        access.workspaceOwnerId,
        range,
        url.searchParams.get('from'),
        url.searchParams.get('to')
      );
      return jsonResponse({ report });
    }

    // --- PART 12: AI Assistant (Drafts Only — gemini-helium via Interactions API) ---
    if (method === 'POST' && pathname === '/api/smm/ai/assist') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      if (!hasPermission(access, 'use_ai_assistant')) {
        return jsonResponse({ error: 'You do not have permission to use AI Assistant.' }, 403);
      }
      const body = await readJsonBody(request);
      const task = typeof body.task === 'string' ? (body.task.trim() as SmmAiTaskType) : 'caption';
      if (!SMM_AI_TASKS.includes(task)) {
        return jsonResponse({ error: 'Invalid AI assistant task.' }, 400);
      }
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt && task !== 'performance_insights') {
        return jsonResponse({ error: 'Prompt or input text is required.' }, 400);
      }
      let realMetricsJson: string | undefined;
      if (task === 'performance_insights') {
        const report = buildAnalyticsReport(db, access.workspaceOwnerId, 'monthly');
        realMetricsJson = JSON.stringify({
          socialMetrics: report.socialMetrics,
          messagingMetrics: report.messagingMetrics,
          publishingMetrics: report.publishingMetrics,
          crmMetrics: report.crmMetrics,
        });
      }
      try {
        const result = await runSmmAiAssist(db, access.workspaceOwnerId, {
          task,
          prompt: prompt || 'Summarize real workspace performance insights and next priorities.',
          platform: typeof body.platform === 'string' ? body.platform.slice(0, 40) : undefined,
          tone: typeof body.tone === 'string' ? body.tone.slice(0, 40) : undefined,
          targetLanguage:
            typeof body.targetLanguage === 'string' ? body.targetLanguage.slice(0, 40) : undefined,
          context: typeof body.context === 'string' ? body.context.slice(0, 3000) : undefined,
          realMetricsJson,
        });
        return jsonResponse({ result });
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'AI request failed.' },
          statusCode
        );
      }
    }

    if (method === 'POST' && pathname === '/api/smm/ai/seo-caption') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      if (!hasPermission(access, 'use_ai_assistant')) {
        return jsonResponse({ error: 'You do not have permission to use AI Assistant.' }, 403);
      }
      const body = await readJsonBody(request);
      const mode: SeoCaptionMode = body.mode === 'modify' ? 'modify' : 'generate';
      const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
      const headline = typeof body.headline === 'string' ? body.headline.trim() : '';
      const productDetails = typeof body.productDetails === 'string' ? body.productDetails.trim() : '';
      const existingCaption = typeof body.existingCaption === 'string' ? body.existingCaption.trim() : '';

      if (!instruction && !headline && !productDetails && !existingCaption) {
        return jsonResponse(
          { error: 'Provide a headline, product details, existing caption, or instruction.' },
          400
        );
      }

      const rawLang = typeof body.language === 'string' ? body.language.trim() : 'auto';
      const language: 'auto' | 'bn' | 'en' | 'banglish' =
        rawLang === 'bn' || rawLang === 'en' || rawLang === 'banglish' ? rawLang : 'auto';
      const platforms = Array.isArray(body.platforms)
        ? body.platforms.map((p) => String(p ?? '').trim()).filter(Boolean).slice(0, 12)
        : [];

      try {
        const result = await generateSeoCaptionWithGrounding(db, access.workspaceOwnerId, {
          mode,
          instruction: instruction || undefined,
          headline: headline || undefined,
          productDetails: productDetails || undefined,
          existingCaption: existingCaption || undefined,
          platforms,
          language,
          tone: typeof body.tone === 'string' ? body.tone.slice(0, 40) : undefined,
          ctaText: typeof body.ctaText === 'string' ? body.ctaText.slice(0, 120) : undefined,
          linkUrl: typeof body.linkUrl === 'string' ? body.linkUrl.slice(0, 300) : undefined,
          useWebSearch: Boolean(body.useWebSearch),
        });
        return jsonResponse({ result });
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'SEO caption request failed.' },
          statusCode
        );
      }
    }

    // --- Per-User SMM Chat AI Sales & Order Agent ---
    const sanitizeChatProductInput = (
      raw: Record<string, unknown>,
      userId: string,
      existing?: ChatAgentProduct
    ): ChatAgentProduct | null => {
      const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 180) : existing?.name ?? '';
      if (!name) return null;
      const nowIso = new Date().toISOString();
      let price: number | null = existing?.price ?? null;
      if (raw.price === null || raw.price === '') {
        price = null;
      } else if (raw.price !== undefined) {
        const n = Number(raw.price);
        price = Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
      }
      const currency =
        typeof raw.currency === 'string' && raw.currency.trim()
          ? raw.currency.trim().toUpperCase().slice(0, 8)
          : existing?.currency || 'BDT';
      let colors: string[] = existing?.colors ?? [];
      if (Array.isArray(raw.colors)) {
        colors = Array.from(
          new Set(raw.colors.map((c) => String(c ?? '').trim().slice(0, 40)).filter(Boolean))
        ).slice(0, 20);
      } else if (typeof raw.colors === 'string') {
        colors = Array.from(
          new Set(raw.colors.split(',').map((c) => c.trim().slice(0, 40)).filter(Boolean))
        ).slice(0, 20);
      }
      const stockRaw =
        typeof raw.stockStatus === 'string' ? raw.stockStatus.trim().toLowerCase() : existing?.stockStatus ?? 'in_stock';
      const stockStatus: ChatAgentStockStatus =
        stockRaw === 'out_of_stock'
          ? 'out_of_stock'
          : stockRaw === 'preorder'
            ? 'preorder'
            : 'in_stock';
      const normalizeOptUrl = (val: unknown, fallback: string | null): string | null => {
        if (val === null || val === '') return null;
        if (typeof val !== 'string') return fallback;
        const t = val.trim();
        if (!t) return null;
        const valid = validatePublicWebUrl(t);
        return valid ? valid.toString() : null;
      };
      return {
        id: existing?.id ?? `prd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        userId,
        name,
        price,
        currency,
        colors,
        description:
          typeof raw.description === 'string'
            ? raw.description.trim().slice(0, 1200)
            : existing?.description ?? '',
        details:
          typeof raw.details === 'string'
            ? raw.details.trim().slice(0, 1200)
            : existing?.details ?? '',
        stockStatus,
        imageUrl: normalizeOptUrl(raw.imageUrl, existing?.imageUrl ?? null),
        productUrl: normalizeOptUrl(raw.productUrl, existing?.productUrl ?? null),
        sourceUrl: normalizeOptUrl(raw.sourceUrl, existing?.sourceUrl ?? null),
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : existing?.enabled ?? true,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };
    };

    if (method === 'GET' && pathname === '/api/smm/chat-agent/config') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const userId = auth.user.id;
      const config = getChatAgentConfigForUser(db, userId);
      const products = (db.chatAgentProducts ?? [])
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      const facebookSources = listConnectedFacebookSources(db, userId);
      const custMap = new Map(
        (db.crmCustomers ?? []).filter((c) => c.userId === userId).map((c) => [c.id, c])
      );
      const capturedOrders = (db.crmOrders ?? [])
        .filter((o) => o.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 100)
        .map((o) => {
          const cust = custMap.get(o.customerId);
          return {
            ...o,
            customerName: cust?.name ?? 'Customer',
            customerPhone: cust?.phone ?? null,
            platform: cust?.platform ?? 'other',
            isAiOrder: Boolean(cust?.tags?.includes('ai-order')),
          };
        });
      return jsonResponse({ config, products, facebookSources, capturedOrders });
    }

    if (method === 'PUT' && pathname === '/api/smm/chat-agent/config') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const userId = auth.user.id;
      if (typeof body.websiteUrl === 'string' && body.websiteUrl.trim()) {
        const rawSite = body.websiteUrl.trim();
        const normalizedSite = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawSite)
          ? rawSite
          : `https://${rawSite}`;
        if (!validatePublicWebUrl(normalizedSite)) {
          return jsonResponse({ error: 'Enter a valid http:// or https:// website URL.' }, 400);
        }
      }
      let saved: ChatAgentConfig | null = null;
      await saveDb((draft) => {
        draft.chatAgentConfigs ??= [];
        const existing = getChatAgentConfigForUser(draft, userId);
        const langRaw = String(body.language ?? existing.language).toLowerCase();
        const language: ChatAgentLanguage =
          langRaw === 'bn' || langRaw === 'banglish' || langRaw === 'en' ? langRaw : 'auto';
        const toneRaw = String(body.tone ?? existing.tone).toLowerCase();
        const tone: ChatAgentTone =
          toneRaw === 'professional' || toneRaw === 'casual' ? toneRaw : 'friendly';
        let websiteUrl = existing.websiteUrl;
        if (typeof body.websiteUrl === 'string') {
          const t = body.websiteUrl.trim();
          if (!t) {
            websiteUrl = '';
          } else {
            const normalizedSite = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t) ? t : `https://${t}`;
            const valid = validatePublicWebUrl(normalizedSite);
            websiteUrl = valid ? valid.toString() : existing.websiteUrl;
          }
        }
        const next: ChatAgentConfig = {
          ...createDefaultChatAgentConfig(userId),
          ...existing,
          userId,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : existing.enabled,
          agentName:
            typeof body.agentName === 'string' && body.agentName.trim()
              ? body.agentName.trim().slice(0, 80)
              : existing.agentName,
          storeName:
            typeof body.storeName === 'string'
              ? body.storeName.trim().slice(0, 120)
              : existing.storeName,
          language,
          tone,
          customInstructions:
            typeof body.customInstructions === 'string'
              ? body.customInstructions.trim().slice(0, 6000)
              : existing.customInstructions,
          deliveryInfo:
            typeof body.deliveryInfo === 'string'
              ? body.deliveryInfo.trim().slice(0, 2000)
              : existing.deliveryInfo,
          websiteUrl,
          autoSendImages:
            typeof body.autoSendImages === 'boolean'
              ? body.autoSendImages
              : existing.autoSendImages,
          autoConfirmOrders:
            typeof body.autoConfirmOrders === 'boolean'
              ? body.autoConfirmOrders
              : existing.autoConfirmOrders,
          updatedAt: new Date().toISOString(),
        };
        const idx = draft.chatAgentConfigs.findIndex((c) => c.userId === userId);
        if (idx >= 0) draft.chatAgentConfigs[idx] = next;
        else draft.chatAgentConfigs.push(next);
        saved = next;
      });
      return jsonResponse({ config: saved });
    }

    if (method === 'GET' && pathname === '/api/smm/chat-agent/products') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const products = (db.chatAgentProducts ?? [])
        .filter((p) => p.userId === auth.user.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return jsonResponse({ products });
    }

    if (method === 'POST' && pathname === '/api/smm/chat-agent/products') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const rawList = Array.isArray(body.products) ? body.products : [body];
      const created: ChatAgentProduct[] = [];
      for (const item of rawList.slice(0, 30)) {
        if (!item || typeof item !== 'object') continue;
        const p = sanitizeChatProductInput(item as Record<string, unknown>, auth.user.id);
        if (p) created.push(p);
      }
      if (created.length === 0) {
        return jsonResponse({ error: 'Enter a valid product name.' }, 400);
      }
      await saveDb((draft) => {
        draft.chatAgentProducts ??= [];
        for (const p of created) {
          draft.chatAgentProducts.unshift(p);
        }
      });
      return jsonResponse(
        Array.isArray(body.products) ? { products: created } : { product: created[0], products: created },
        201
      );
    }

    const chatAgentProductMatch =
      /^\/api\/smm\/chat-agent\/products\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && chatAgentProductMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const prodId = chatAgentProductMatch[1];
      const body = await readJsonBody(request);
      let updated: ChatAgentProduct | null = null;
      await saveDb((draft) => {
        draft.chatAgentProducts ??= [];
        const idx = draft.chatAgentProducts.findIndex(
          (p) => p.id === prodId && p.userId === auth.user.id
        );
        if (idx < 0) return;
        const next = sanitizeChatProductInput(body, auth.user.id, draft.chatAgentProducts[idx]);
        if (!next) return;
        draft.chatAgentProducts[idx] = next;
        updated = next;
      });
      if (!updated) return jsonResponse({ error: 'Product not found.' }, 404);
      return jsonResponse({ product: updated });
    }

    if (method === 'DELETE' && chatAgentProductMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const prodId = chatAgentProductMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const beforeLen = (draft.chatAgentProducts ?? []).length;
        draft.chatAgentProducts = (draft.chatAgentProducts ?? []).filter(
          (p) => !(p.id === prodId && p.userId === auth.user.id)
        );
        removed = draft.chatAgentProducts.length < beforeLen;
      });
      if (!removed) return jsonResponse({ error: 'Product not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && pathname === '/api/smm/chat-agent/crawl-url') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const url = typeof body.url === 'string' ? body.url.trim() : '';
      if (!url) return jsonResponse({ error: 'Enter a website or page URL.' }, 400);
      try {
        const db = await refreshDbFromD1();
        const crawled = await crawlWebsiteForProducts(db, auth.user.id, url);
        return jsonResponse(crawled);
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 400;
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unable to scan website URL.' },
          statusCode
        );
      }
    }

    if (method === 'POST' && pathname === '/api/smm/chat-agent/import-facebook') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const sourceKey = typeof body.sourceKey === 'string' ? body.sourceKey.trim() : '';
      if (!sourceKey) {
        return jsonResponse({ error: 'Select a connected Facebook Page.' }, 400);
      }
      try {
        const db = await refreshDbFromD1();
        const imported = await importProductsFromConnectedFacebookPage(db, auth.user.id, sourceKey);
        return jsonResponse(imported);
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 400;
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unable to import from Facebook Page.' },
          statusCode
        );
      }
    }

    if (method === 'POST' && pathname === '/api/smm/chat-agent/test-chat') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const body = await readJsonBody(request);
      const rawMessages = Array.isArray(body.messages) ? body.messages : [];
      const messages: ChatTurnMessage[] = rawMessages
        .map((m) => {
          if (!m || typeof m !== 'object') return null;
          const row = m as Record<string, unknown>;
          const text = typeof row.text === 'string' ? row.text.trim().slice(0, 1500) : '';
          if (!text) return null;
          return {
            role: row.role === 'agent' ? 'agent' : 'customer',
            text,
          } satisfies ChatTurnMessage;
        })
        .filter((m): m is ChatTurnMessage => m !== null);
      if (messages.length === 0) {
        return jsonResponse({ error: 'Send a message to test your AI Agent.' }, 400);
      }

      try {
        const db = await refreshDbFromD1();
        const result = await runChatAgentTurn(db, auth.user.id, {
          messages,
          customerName:
            typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 80) : 'Test Customer',
          platform: 'simulator',
        });

        let createdOrder = null;
        let createdCustomerId: string | null = null;
        if (Boolean(body.saveOrderToCrm) && result.orderCapture.isOrderConfirmed) {
          await saveDb((draft) => {
            const outcome = maybeCreateOrderFromCapture(draft, {
              userId: auth.user.id,
              conversation: null,
              platform: 'other',
              senderName:
                result.orderCapture.customerName ||
                (typeof body.customerName === 'string' ? body.customerName.trim() : 'Test Customer'),
              orderCapture: result.orderCapture,
              matchedProduct: result.matchedProduct,
            });
            if (outcome) {
              createdOrder = outcome.order;
              createdCustomerId = outcome.customer.id;
            }
          });
        }

        return jsonResponse({
          result: {
            ...result,
            createdOrder,
            createdCustomerId,
          },
        });
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'AI Agent test failed.' },
          statusCode
        );
      }
    }

    const inboxAiAgentMatch =
      /^\/api\/inbox\/conversations\/([a-zA-Z0-9_-]{3,80})\/ai-agent-reply$/.exec(pathname);
    if (method === 'POST' && inboxAiAgentMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const convId = inboxAiAgentMatch[1];
      const body = await readJsonBody(request).catch((): Record<string, unknown> => ({}));
      const sendNow = Boolean(body.sendNow);

      const db = await refreshDbFromD1();
      const conv = (db.inboxConversations ?? []).find(
        (c) => c.id === convId && c.userId === auth.user.id
      );
      if (!conv) {
        return jsonResponse({ error: 'Conversation not found.' }, 404);
      }

      const convMsgs = (db.inboxMessages ?? [])
        .filter((m) => m.conversationId === convId && m.userId === auth.user.id)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      const history: ChatTurnMessage[] = convMsgs.map((m) => ({
        role: m.direction === 'inbound' ? 'customer' : 'agent',
        text: m.text,
      }));
      if (history.length === 0) {
        return jsonResponse({ error: 'No messages in this conversation yet.' }, 400);
      }

      try {
        const turnResult = await runChatAgentTurn(db, auth.user.id, {
          messages: history,
          customerName: conv.senderName,
          platform: conv.platform,
        });

        let createdOrder: CrmOrderRecord | null = null;
        let createdCustomerId: string | null = null;
        let sentMessage: Record<string, unknown> | null = null;

        if (sendNow) {
          const channel = (db.messagingChannels ?? []).find(
            (c) => c.id === conv.channelId && c.userId === auth.user.id
          );
          const caps = INBOX_PLATFORM_CAPABILITIES[conv.platform];
          const attachment: InboxAttachment | undefined =
            turnResult.imageAttachment && caps.image
              ? {
                  type: 'image',
                  url: turnResult.imageAttachment.url,
                  label: turnResult.imageAttachment.label,
                }
              : undefined;

          let deliveryStatus: 'sent' | 'failed' = 'failed';
          let errorMessage: string | undefined;
          let externalMessageId: string | undefined;
          if (!channel || !channel.enabled) {
            errorMessage = 'Connected channel is unavailable or paused.';
          } else {
            const sent = await sendChannelReply({
              channel,
              recipientExternalId: conv.externalUserId,
              text: turnResult.replyText,
              attachment,
              lastInboundAt: conv.lastInboundAt,
            });
            deliveryStatus = sent.ok ? 'sent' : 'failed';
            errorMessage = sent.error;
            externalMessageId = sent.externalMessageId;
          }

          const nowIso = new Date().toISOString();
          const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          await saveDb((draft) => {
            const target = (draft.inboxConversations ?? []).find(
              (c) => c.id === convId && c.userId === auth.user.id
            );
            if (!target) return;
            if (turnResult.orderCapture.isOrderConfirmed) {
              const outcome = maybeCreateOrderFromCapture(draft, {
                userId: auth.user.id,
                conversation: target,
                platform: target.platform,
                senderName: target.senderName,
                senderHandle: target.senderHandle,
                externalUserId: target.externalUserId,
                orderCapture: turnResult.orderCapture,
                matchedProduct: turnResult.matchedProduct,
              });
              if (outcome) {
                createdOrder = outcome.order;
                createdCustomerId = outcome.customer.id;
              }
            }
            const record = {
              id: msgId,
              userId: auth.user.id,
              conversationId: convId,
              channelId: conv.channelId,
              platform: conv.platform,
              direction: 'outbound' as const,
              externalMessageId,
              text: turnResult.replyText,
              attachment,
              deliveryStatus,
              errorMessage,
              sentByAiAgent: true,
              matchedProductId: turnResult.matchedProduct?.id ?? null,
              orderId: createdOrder ? (createdOrder as { id: string }).id : null,
              createdAt: nowIso,
            };
            draft.inboxMessages ??= [];
            draft.inboxMessages.push(record);
            if (deliveryStatus === 'sent') {
              target.unreadCount = 0;
              target.lastDirection = 'outbound';
            }
            target.lastMessageText = turnResult.replyText.slice(0, 240);
            target.lastMessageAt = nowIso;
            target.updatedAt = nowIso;
            const { userId: _u, ...pub } = record;
            sentMessage = pub;
          });
        } else if (turnResult.orderCapture.isOrderConfirmed && Boolean(body.saveOrderIfConfirmed)) {
          await saveDb((draft) => {
            const target = (draft.inboxConversations ?? []).find(
              (c) => c.id === convId && c.userId === auth.user.id
            );
            if (!target) return;
            const outcome = maybeCreateOrderFromCapture(draft, {
              userId: auth.user.id,
              conversation: target,
              platform: target.platform,
              senderName: target.senderName,
              senderHandle: target.senderHandle,
              externalUserId: target.externalUserId,
              orderCapture: turnResult.orderCapture,
              matchedProduct: turnResult.matchedProduct,
            });
            if (outcome) {
              createdOrder = outcome.order;
              createdCustomerId = outcome.customer.id;
            }
          });
        }

        return jsonResponse({
          result: {
            ...turnResult,
            createdOrder,
            createdCustomerId,
          },
          sentMessage,
        });
      } catch (err) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 502;
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'AI Agent reply failed.' },
          statusCode
        );
      }
    }

    // --- PART 13: Automation & Workflow ---
    const VALID_TRIGGERS: WorkflowTriggerType[] = [
      'new_message',
      'new_comment',
      'unreplied_message',
      'unreplied_comment',
      'failed_post',
      'token_expiring',
      'customer_followup_due',
      'keyword_detected',
      'negative_comment',
      'order_inquiry',
    ];
    const VALID_ACTIONS: WorkflowActionType[] = [
      'notify_only',
      'assign_staff',
      'tag_customer',
      'create_task',
      'high_priority_alert',
    ];

    if (method === 'GET' && pathname === '/api/smm/workflows') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const workflows = (db.automationWorkflows ?? []).filter(
        (w) => w.userId === access.workspaceOwnerId
      );
      const runs = (db.automationRuns ?? [])
        .filter((r) => r.userId === access.workspaceOwnerId)
        .slice(0, 100);
      return jsonResponse({ workflows, runs });
    }

    if (method === 'POST' && pathname === '/api/smm/workflows') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_workflows')) {
        return jsonResponse({ error: 'You do not have permission to manage workflows.' }, 403);
      }
      const body = await readJsonBody(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
      const triggerType = body.triggerType as WorkflowTriggerType;
      const actionType = body.actionType as WorkflowActionType;
      if (!name || !VALID_TRIGGERS.includes(triggerType) || !VALID_ACTIONS.includes(actionType)) {
        return jsonResponse({ error: 'Valid workflow name, trigger, and action are required.' }, 400);
      }
      const rawConditions =
        body.conditions && typeof body.conditions === 'object'
          ? (body.conditions as Record<string, unknown>)
          : {};
      const rawActionConfig =
        body.actionConfig && typeof body.actionConfig === 'object'
          ? (body.actionConfig as Record<string, unknown>)
          : {};
      const nowIso = new Date().toISOString();
      const workflow: AutomationWorkflowRecord = {
        id: `wf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: access.workspaceOwnerId,
        name,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim().slice(0, 300)
            : null,
        triggerType,
        conditions: {
          keywords: Array.isArray(rawConditions.keywords)
            ? rawConditions.keywords.map((k: unknown) => String(k).trim()).filter(Boolean).slice(0, 20)
            : [],
          platforms: Array.isArray(rawConditions.platforms)
            ? rawConditions.platforms.map((p: unknown) => String(p).trim()).filter(Boolean).slice(0, 10)
            : [],
          thresholdMinutes:
            typeof rawConditions.thresholdMinutes === 'number'
              ? Math.max(5, Math.min(10080, Math.round(rawConditions.thresholdMinutes)))
              : undefined,
        },
        actionType,
        actionConfig: {
          assignToUserId:
            typeof rawActionConfig.assignToUserId === 'string'
              ? rawActionConfig.assignToUserId
              : null,
          assignToName:
            typeof rawActionConfig.assignToName === 'string'
              ? rawActionConfig.assignToName.slice(0, 80)
              : null,
          tag:
            typeof rawActionConfig.tag === 'string'
              ? rawActionConfig.tag.slice(0, 40)
              : null,
          notifySeverity:
            rawActionConfig.notifySeverity === 'critical' ||
            rawActionConfig.notifySeverity === 'warning' ||
            rawActionConfig.notifySeverity === 'info'
              ? rawActionConfig.notifySeverity
              : 'warning',
          taskTitleTemplate:
            typeof rawActionConfig.taskTitleTemplate === 'string'
              ? rawActionConfig.taskTitleTemplate.slice(0, 120)
              : null,
        },
        enabled: body.enabled !== false,
        runCount: 0,
        lastTriggeredAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveDb((draft) => {
        draft.automationWorkflows ??= [];
        draft.automationWorkflows.unshift(workflow);
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'workflow.created',
          resourceType: 'automation_workflow',
          resourceId: workflow.id,
          details: `Created workflow "${workflow.name}" (${triggerType} -> ${actionType}).`,
        });
      });
      return jsonResponse({ workflow }, 201);
    }

    if (method === 'POST' && pathname === '/api/smm/workflows/evaluate') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_workflows')) {
        return jsonResponse({ error: 'You do not have permission to run workflows.' }, 403);
      }
      const outcome = await runWorkflowReminderSweep(access.workspaceOwnerId);
      return jsonResponse({ ok: true, ...outcome });
    }

    if (method === 'GET' && pathname === '/api/smm/workflows/runs') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const runs = (db.automationRuns ?? [])
        .filter((r) => r.userId === access.workspaceOwnerId)
        .slice(0, 150);
      return jsonResponse({ runs });
    }

    const smmWorkflowItemMatch = /^\/api\/smm\/workflows\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && smmWorkflowItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_workflows')) {
        return jsonResponse({ error: 'You do not have permission to edit workflows.' }, 403);
      }
      const wfId = smmWorkflowItemMatch[1];
      const body = await readJsonBody(request);
      let updated: AutomationWorkflowRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.automationWorkflows ?? []).find(
          (w) => w.id === wfId && w.userId === access.workspaceOwnerId
        );
        if (!target) return;
        if (typeof body.name === 'string' && body.name.trim()) {
          target.name = body.name.trim().slice(0, 100);
        }
        if (body.description !== undefined) {
          target.description =
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim().slice(0, 300)
              : null;
        }
        if (typeof body.enabled === 'boolean') target.enabled = body.enabled;
        if (body.conditions && typeof body.conditions === 'object') {
          target.conditions = { ...target.conditions, ...body.conditions };
        }
        if (body.actionConfig && typeof body.actionConfig === 'object') {
          target.actionConfig = { ...target.actionConfig, ...body.actionConfig };
        }
        target.updatedAt = new Date().toISOString();
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'workflow.updated',
          resourceType: 'automation_workflow',
          resourceId: target.id,
          details: `Updated workflow "${target.name}" (enabled: ${target.enabled}).`,
        });
        updated = target;
      });
      if (!updated) return jsonResponse({ error: 'Workflow not found.' }, 404);
      return jsonResponse({ workflow: updated });
    }

    if (method === 'DELETE' && smmWorkflowItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_workflows')) {
        return jsonResponse({ error: 'You do not have permission to delete workflows.' }, 403);
      }
      const wfId = smmWorkflowItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.automationWorkflows ?? []).length;
        draft.automationWorkflows = (draft.automationWorkflows ?? []).filter(
          (w) => !(w.id === wfId && w.userId === access.workspaceOwnerId)
        );
        removed = draft.automationWorkflows.length < before;
      });
      if (!removed) return jsonResponse({ error: 'Workflow not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    // --- PART 14: Notification Center ---
    if (method === 'GET' && pathname === '/api/smm/notifications') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const list = (db.notifications ?? [])
        .filter((n) => n.userId === access.workspaceOwnerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 200);
      const unreadCount = list.filter((n) => !n.isRead).length;
      return jsonResponse({ notifications: list, unreadCount });
    }

    if (method === 'POST' && pathname === '/api/smm/notifications/read-all') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      await saveDb((draft) => {
        for (const n of draft.notifications ?? []) {
          if (n.userId === access.workspaceOwnerId) n.isRead = true;
        }
      });
      return jsonResponse({ ok: true });
    }

    const notificationReadMatch = /^\/api\/smm\/notifications\/([a-zA-Z0-9_-]{3,80})\/read$/.exec(
      pathname
    );
    if (method === 'PATCH' && notificationReadMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const id = notificationReadMatch[1];
      await saveDb((draft) => {
        const target = (draft.notifications ?? []).find(
          (n) => n.id === id && n.userId === access.workspaceOwnerId
        );
        if (target) target.isRead = true;
      });
      return jsonResponse({ ok: true });
    }

    if (method === 'GET' && pathname === '/api/smm/notification-preferences') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      return jsonResponse({
        preferences: getNotificationPreferencesForUser(db, access.workspaceOwnerId),
      });
    }

    if (method === 'PUT' && pathname === '/api/smm/notification-preferences') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const body = await readJsonBody(request);
      const defaults = createDefaultNotificationPreferences();
      const nextPrefs: NotificationPreferences = { ...defaults };
      for (const key of Object.keys(defaults) as Array<keyof NotificationPreferences>) {
        if (typeof body[key] === 'boolean') nextPrefs[key] = body[key];
      }
      await saveDb((draft) => {
        draft.notificationPreferences ??= [];
        const existing = draft.notificationPreferences.find(
          (p) => p.userId === access.workspaceOwnerId
        );
        const nowIso = new Date().toISOString();
        if (existing) {
          existing.prefs = nextPrefs;
          existing.updatedAt = nowIso;
        } else {
          draft.notificationPreferences.push({
            userId: access.workspaceOwnerId,
            prefs: nextPrefs,
            updatedAt: nowIso,
          });
        }
      });
      return jsonResponse({ preferences: nextPrefs });
    }

    // --- PART 15: Campaigns & Marketing ---
    const VALID_CAMPAIGN_STATUSES: CampaignStatus[] = [
      'draft',
      'active',
      'paused',
      'completed',
      'archived',
    ];

    if (method === 'GET' && pathname === '/api/smm/campaigns') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const campaigns = (db.campaigns ?? []).filter((c) => c.userId === access.workspaceOwnerId);
      const performance = campaigns.map((c) =>
        buildCampaignPerformance(db, access.workspaceOwnerId, c)
      );
      return jsonResponse({ campaigns, performance });
    }

    if (method === 'POST' && pathname === '/api/smm/campaigns') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_campaigns')) {
        return jsonResponse({ error: 'You do not have permission to create campaigns.' }, 403);
      }
      const body = await readJsonBody(request);
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
      if (!name) return jsonResponse({ error: 'Campaign name is required.' }, 400);
      const nowIso = new Date().toISOString();
      const campaign: CampaignRecord = {
        id: `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: access.workspaceOwnerId,
        name,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim().slice(0, 1000)
            : null,
        status: VALID_CAMPAIGN_STATUSES.includes(body.status as CampaignStatus)
          ? (body.status as CampaignStatus)
          : 'draft',
        startDate: typeof body.startDate === 'string' && body.startDate.trim() ? body.startDate.trim() : null,
        endDate: typeof body.endDate === 'string' && body.endDate.trim() ? body.endDate.trim() : null,
        platforms: Array.isArray(body.platforms)
          ? body.platforms.filter((p): p is SmmPlatformId =>
              VALID_SMM_PLATFORMS.includes(p as SmmPlatformId)
            )
          : [],
        postIds: Array.isArray(body.postIds)
          ? body.postIds.map((id: unknown) => String(id).trim()).filter(Boolean).slice(0, 100)
          : [],
        hashtags: Array.isArray(body.hashtags)
          ? body.hashtags
              .map((h: unknown) => String(h).trim().replace(/^#+/, ''))
              .filter(Boolean)
              .map((h: string) => `#${h}`)
              .slice(0, 40)
          : [],
        trackingLinks: [],
        clicksCount: 0,
        conversionsCount: 0,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveDb((draft) => {
        draft.campaigns ??= [];
        draft.campaigns.unshift(campaign);
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'campaign.created',
          resourceType: 'campaign',
          resourceId: campaign.id,
          details: `Created campaign "${campaign.name}".`,
        });
      });
      return jsonResponse({ campaign }, 201);
    }

    const campaignLinkMatch = /^\/api\/smm\/campaigns\/([a-zA-Z0-9_-]{3,80})\/links$/.exec(
      pathname
    );
    if (method === 'POST' && campaignLinkMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_campaigns')) {
        return jsonResponse({ error: 'You do not have permission to edit campaigns.' }, 403);
      }
      const campaignId = campaignLinkMatch[1];
      const body = await readJsonBody(request);
      let fullUrl: string;
      try {
        fullUrl = buildSafeUtmUrl(String(body.baseUrl || ''), {
          utmSource: String(body.utmSource || ''),
          utmMedium: String(body.utmMedium || 'social'),
          utmCampaign: String(body.utmCampaign || 'campaign'),
          utmContent: typeof body.utmContent === 'string' ? body.utmContent : undefined,
          utmTerm: typeof body.utmTerm === 'string' ? body.utmTerm : undefined,
        });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Invalid tracking URL.' },
          400
        );
      }
      const link: CampaignTrackingLink = {
        id: `lnk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: String(body.label || body.utmSource || 'UTM Link').trim().slice(0, 80),
        baseUrl: String(body.baseUrl || '').trim(),
        utmSource: String(body.utmSource || '').trim().slice(0, 80),
        utmMedium: String(body.utmMedium || 'social').trim().slice(0, 80),
        utmCampaign: String(body.utmCampaign || 'campaign').trim().slice(0, 80),
        utmContent: typeof body.utmContent === 'string' ? body.utmContent.trim().slice(0, 80) : undefined,
        utmTerm: typeof body.utmTerm === 'string' ? body.utmTerm.trim().slice(0, 80) : undefined,
        fullUrl,
        clicks: 0,
        createdAt: new Date().toISOString(),
      };
      let updated: CampaignRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.campaigns ?? []).find(
          (c) => c.id === campaignId && c.userId === access.workspaceOwnerId
        );
        if (!target) return;
        target.trackingLinks = [...(target.trackingLinks ?? []), link];
        target.updatedAt = new Date().toISOString();
        updated = target;
      });
      if (!updated) return jsonResponse({ error: 'Campaign not found.' }, 404);
      return jsonResponse({ campaign: updated, link }, 201);
    }

    const campaignClickMatch = /^\/api\/smm\/campaigns\/([a-zA-Z0-9_-]{3,80})\/track-click$/.exec(
      pathname
    );
    if (method === 'POST' && campaignClickMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const campaignId = campaignClickMatch[1];
      const body = await readJsonBody(request);
      const linkId = typeof body.linkId === 'string' ? body.linkId : '';
      const conversion = Boolean(body.conversion);
      let updated: CampaignRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.campaigns ?? []).find(
          (c) => c.id === campaignId && c.userId === access.workspaceOwnerId
        );
        if (!target) return;
        if (conversion) {
          target.conversionsCount = (target.conversionsCount || 0) + 1;
        } else {
          target.clicksCount = (target.clicksCount || 0) + 1;
          const link = (target.trackingLinks ?? []).find((l) => l.id === linkId);
          if (link) link.clicks = (link.clicks || 0) + 1;
        }
        target.updatedAt = new Date().toISOString();
        updated = target;
      });
      if (!updated) return jsonResponse({ error: 'Campaign not found.' }, 404);
      return jsonResponse({ campaign: updated });
    }

    const smmCampaignItemMatch = /^\/api\/smm\/campaigns\/([a-zA-Z0-9_-]{3,80})$/.exec(pathname);
    if (method === 'PATCH' && smmCampaignItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_campaigns')) {
        return jsonResponse({ error: 'You do not have permission to edit campaigns.' }, 403);
      }
      const campaignId = smmCampaignItemMatch[1];
      const body = await readJsonBody(request);
      let updated: CampaignRecord | null = null;
      await saveDb((draft) => {
        const target = (draft.campaigns ?? []).find(
          (c) => c.id === campaignId && c.userId === access.workspaceOwnerId
        );
        if (!target) return;
        if (typeof body.name === 'string' && body.name.trim()) {
          target.name = body.name.trim().slice(0, 120);
        }
        if (body.description !== undefined) {
          target.description =
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim().slice(0, 1000)
              : null;
        }
        if (
          typeof body.status === 'string' &&
          VALID_CAMPAIGN_STATUSES.includes(body.status as CampaignStatus)
        ) {
          target.status = body.status as CampaignStatus;
        }
        if (body.startDate !== undefined) {
          target.startDate =
            typeof body.startDate === 'string' && body.startDate.trim()
              ? body.startDate.trim()
              : null;
        }
        if (body.endDate !== undefined) {
          target.endDate =
            typeof body.endDate === 'string' && body.endDate.trim()
              ? body.endDate.trim()
              : null;
        }
        if (Array.isArray(body.platforms)) {
          target.platforms = body.platforms.filter((p): p is SmmPlatformId =>
            VALID_SMM_PLATFORMS.includes(p as SmmPlatformId)
          );
        }
        if (Array.isArray(body.postIds)) {
          target.postIds = body.postIds.map((id: unknown) => String(id).trim()).filter(Boolean);
        }
        if (Array.isArray(body.hashtags)) {
          target.hashtags = body.hashtags
            .map((h: unknown) => String(h).trim().replace(/^#+/, ''))
            .filter(Boolean)
            .map((h: string) => `#${h}`);
        }
        if (typeof body.notes === 'string') target.notes = body.notes.trim().slice(0, 1000);
        target.updatedAt = new Date().toISOString();
        updated = target;
      });
      if (!updated) return jsonResponse({ error: 'Campaign not found.' }, 404);
      return jsonResponse({ campaign: updated });
    }

    if (method === 'DELETE' && smmCampaignItemMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_campaigns')) {
        return jsonResponse({ error: 'You do not have permission to delete campaigns.' }, 403);
      }
      const campaignId = smmCampaignItemMatch[1];
      let removed = false;
      await saveDb((draft) => {
        const before = (draft.campaigns ?? []).length;
        draft.campaigns = (draft.campaigns ?? []).filter(
          (c) => !(c.id === campaignId && c.userId === access.workspaceOwnerId)
        );
        removed = draft.campaigns.length < before;
      });
      if (!removed) return jsonResponse({ error: 'Campaign not found.' }, 404);
      return jsonResponse({ ok: true });
    }

    // --- PART 16: Security & System Settings ---
    if (method === 'GET' && pathname === '/api/smm/settings/overview') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      const dbStatus = getDatabaseStatus();
      const ownerLogs = db.logs.filter((l) => l.userId === access.workspaceOwnerId);
      const failedPosts = (db.customPosts ?? []).filter(
        (p) => p.userId === access.workspaceOwnerId && p.status === 'failed'
      );
      const canReadAudit = access.isOwnerOrAdmin || hasPermission(access, 'view_audit_logs');
      const auditLogs = canReadAudit
        ? (db.auditLogs ?? [])
            .filter((a) => a.userId === access.workspaceOwnerId)
            .slice(0, 200)
        : [];
      await ensureIntegrationKeysLoaded();
      return jsonResponse({
        overview: {
          database: dbStatus,
          apiConfig: {
            geminiConfigured: getConfiguredGeminiKeys().length > 0,
            googleOAuthConfigured: Boolean(
              getEnv('GOOGLE_CLIENT_ID') && getEnv('GOOGLE_CLIENT_SECRET')
            ),
            metaAppSecretConfigured: Boolean(resolveIntegrationKey('META_APP_SECRET')),
            metaVerifyTokenConfigured: Boolean(resolveIntegrationKey('META_WEBHOOK_VERIFY_TOKEN')),
            resendConfigured: Boolean(resolveIntegrationKey('RESEND_API_KEY')),
            cronSecretConfigured: Boolean(getEnv('CRON_SECRET')),
            encryptionKeyEnv: Boolean(getEnv('ENCRYPTION_KEY')),
            sessionSecretEnv: Boolean(getEnv('SESSION_SECRET')),
          },
          rateLimitEventsCount: ownerLogs.filter((l) => l.httpStatus === 429).length,
          failedPostsCount: failedPosts.length,
          errorLogsCount: ownerLogs.filter((l) => l.status === 'error').length,
          webhookEventsCount: (db.webhookEvents ?? []).length,
          retryablePostIds: failedPosts.slice(0, 25).map((p) => p.id),
          settings: getWorkspaceSettingsForUser(db, access.workspaceOwnerId),
          auditLogs,
        },
      });
    }

    if (method === 'PATCH' && pathname === '/api/smm/settings') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      const body = await readJsonBody(request);
      const settings = getWorkspaceSettingsForUser(preDb, access.workspaceOwnerId);
      const next = {
        ...settings,
        timezone:
          typeof body.timezone === 'string' && isValidTimeZone(body.timezone)
            ? body.timezone
            : settings.timezone,
        language: body.language === 'bn' || body.language === 'en' ? body.language : settings.language,
        theme: body.theme === 'dark' || body.theme === 'light' ? body.theme : settings.theme,
        dataRetentionDays:
          typeof body.dataRetentionDays === 'number'
            ? Math.max(30, Math.min(3650, Math.round(body.dataRetentionDays)))
            : settings.dataRetentionDays,
        savedFilters: Array.isArray(body.savedFilters)
          ? (body.savedFilters as SavedFilterPreset[]).slice(0, 30)
          : settings.savedFilters,
        updatedAt: new Date().toISOString(),
      };
      await saveDb((draft) => {
        draft.workspaceSettings ??= [];
        const idx = draft.workspaceSettings.findIndex(
          (w) => w.userId === access.workspaceOwnerId
        );
        if (idx >= 0) draft.workspaceSettings[idx] = next;
        else draft.workspaceSettings.push(next);
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'settings.updated',
          resourceType: 'workspace_settings',
          resourceId: access.workspaceOwnerId,
          details: `Updated workspace settings (tz=${next.timezone}, lang=${next.language}, theme=${next.theme}, retention=${next.dataRetentionDays}d).`,
        });
      });
      return jsonResponse({ settings: next });
    }

    const retryPostMatch = /^\/api\/smm\/settings\/retry-post\/([a-zA-Z0-9_-]{3,80})$/.exec(
      pathname
    );
    if (method === 'POST' && retryPostMatch) {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const preDb = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(preDb, auth.user);
      if (!hasPermission(access, 'manage_posts')) {
        return jsonResponse({ error: 'You do not have permission to retry posts.' }, 403);
      }
      const postId = retryPostMatch[1];
      const post = (preDb.customPosts ?? []).find(
        (p) => p.id === postId && p.userId === access.workspaceOwnerId
      );
      if (!post) return jsonResponse({ error: 'Post not found.' }, 404);
      const outcome = await dispatchCustomPost(post.id);
      await saveDb((draft) => {
        appendAuditLog(draft, {
          userId: access.workspaceOwnerId,
          actorUserId: access.actorUserId,
          actorName: access.actorName,
          actorRole: access.actorRole,
          action: 'post.retried',
          resourceType: 'custom_post',
          resourceId: post.id,
          details: `Retried failed post "${(post.title || post.caption).slice(0, 60)}".`,
        });
      });
      return jsonResponse({ ok: true, post: outcome });
    }

    if (method === 'GET' && pathname === '/api/smm/settings/backup') {
      const auth = await requireUserFromRequest(request);
      if ('response' in auth) return auth.response;
      const db = await refreshDbFromD1();
      const access = resolveWorkspaceAccess(db, auth.user);
      if (!access.isOwnerOrAdmin) {
        return jsonResponse({ error: 'Only workspace owners or admins can export backups.' }, 403);
      }
      const snapshot = buildWorkspaceBackupSnapshot(db, access.workspaceOwnerId);
      return new Response(JSON.stringify(snapshot, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="postpulse-smm-backup-${new Date().toISOString().slice(0, 10)}.json"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return jsonResponse({ error: 'API endpoint not found.' }, 404);
  } catch (err) {
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status >= 500) {
      console.error(`API error on ${method} ${pathname}:`, err);
    }
    const message =
      status >= 500
        ? 'Something went wrong on our end. Please try again shortly.'
        : err instanceof Error && err.message
          ? err.message
          : 'Invalid request.';
    return jsonResponse({ error: message }, status);
  }
}

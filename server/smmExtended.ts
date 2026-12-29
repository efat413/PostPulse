import {
  DEFAULT_ROLE_PERMISSIONS,
  SMM_PLATFORMS,
  type AnalyticsPostSummary,
  type AnalyticsRange,
  type AnalyticsReport,
  type AutomationRunRecord,
  type AutomationWorkflowRecord,
  type CampaignPerformanceSummary,
  type CampaignRecord,
  type NotificationCategory,
  type NotificationSeverity,
  type SmmPlatformId,
  type StaffPermissionKey,
  type StaffPerformanceItem,
  type StaffRole,
  type TeamStaffRecord,
  type WorkflowTriggerType,
} from '../src/types.ts';
import {
  appendNotification,
  getWorkspaceSettingsForUser,
  refreshDbFromD1,
  saveDb,
  type DatabaseSchema,
  type StoredTeamStaff,
  type StoredUser,
} from './store.ts';

export const ALL_STAFF_PERMISSIONS: StaffPermissionKey[] = [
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
];

export interface WorkspaceAccess {
  workspaceOwnerId: string;
  actorUserId: string;
  actorName: string;
  actorRole: 'owner' | 'admin' | StaffRole;
  isOwnerOrAdmin: boolean;
  staffRecord: StoredTeamStaff | null;
  permissions: Set<StaffPermissionKey>;
}

export function resolveWorkspaceAccess(
  db: DatabaseSchema,
  user: StoredUser,
  requestedOwnerId?: string | null
): WorkspaceAccess {
  const isSiteAdmin = user.role === 'admin';
  const ownMembership = (db.teamStaff ?? []).find(
    (s) =>
      s.active &&
      s.userId === user.id &&
      (!requestedOwnerId || s.workspaceOwnerId === requestedOwnerId)
  );

  // Explicit owner/admin working in their own workspace
  if (!requestedOwnerId || requestedOwnerId === user.id) {
    if (!ownMembership || user.role === 'admin') {
      return {
        workspaceOwnerId: user.id,
        actorUserId: user.id,
        actorName: user.displayName || user.email,
        actorRole: isSiteAdmin ? 'admin' : 'owner',
        isOwnerOrAdmin: true,
        staffRecord: null,
        permissions: new Set(ALL_STAFF_PERMISSIONS),
      };
    }
  }

  // Staff member accessing their assigned workspace owner
  if (ownMembership) {
    const perms =
      Array.isArray(ownMembership.permissions) && ownMembership.permissions.length > 0
        ? ownMembership.permissions
        : DEFAULT_ROLE_PERMISSIONS[ownMembership.staffRole];
    return {
      workspaceOwnerId: ownMembership.workspaceOwnerId,
      actorUserId: user.id,
      actorName: user.displayName || user.email,
      actorRole: ownMembership.staffRole,
      isOwnerOrAdmin: false,
      staffRecord: ownMembership,
      permissions: new Set(perms),
    };
  }

  // Fallback: always isolate user to their own workspace (prevent privilege/cross-tenant escalation)
  return {
    workspaceOwnerId: user.id,
    actorUserId: user.id,
    actorName: user.displayName || user.email,
    actorRole: isSiteAdmin ? 'admin' : 'owner',
    isOwnerOrAdmin: true,
    staffRecord: null,
    permissions: new Set(ALL_STAFF_PERMISSIONS),
  };
}

export function hasPermission(access: WorkspaceAccess, permission: StaffPermissionKey): boolean {
  if (access.isOwnerOrAdmin) return true;
  return access.permissions.has(permission);
}

export function mapTeamStaffRecords(db: DatabaseSchema, ownerId: string): TeamStaffRecord[] {
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  return (db.teamStaff ?? [])
    .filter((s) => s.workspaceOwnerId === ownerId)
    .map((s) => {
      const user = userMap.get(s.userId);
      return {
        id: s.id,
        workspaceOwnerId: s.workspaceOwnerId,
        userId: s.userId,
        email: user?.email ?? 'unknown@local',
        displayName: user?.displayName ?? 'Team Member',
        staffRole: s.staffRole,
        title: s.title,
        permissions: s.permissions,
        active: s.active,
        assignedPlatforms: s.assignedPlatforms,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    });
}

export function buildStaffPerformance(
  db: DatabaseSchema,
  ownerId: string
): StaffPerformanceItem[] {
  const staff = mapTeamStaffRecords(db, ownerId);
  const convs = (db.inboxConversations ?? []).filter((c) => c.userId === ownerId);
  const msgs = (db.inboxMessages ?? []).filter((m) => m.userId === ownerId);
  const comments = (db.smmComments ?? []).filter((c) => c.userId === ownerId);
  const tasks = (db.teamTasks ?? []).filter((t) => t.userId === ownerId);

  const msgsByConv = new Map<string, typeof msgs>();
  for (const m of msgs) {
    const list = msgsByConv.get(m.conversationId) ?? [];
    list.push(m);
    msgsByConv.set(m.conversationId, list);
  }

  return staff.map((member) => {
    const matchName = (val?: string | null) =>
      Boolean(
        val &&
          (val === member.userId ||
            val.toLowerCase() === member.displayName.toLowerCase() ||
            val.toLowerCase() === member.email.toLowerCase())
      );

    const assignedConvs = convs.filter((c) => matchName(c.assignedTo));
    const resolvedConvs = assignedConvs.filter((c) => c.status === 'resolved');
    const assignedComments = comments.filter((c) => matchName(c.assignedTo));
    const repliedComments = assignedComments.filter((c) => c.replied);
    const memberTasks = tasks.filter(
      (t) => t.assignedToUserId === member.userId || matchName(t.assignedToName)
    );
    const openTasks = memberTasks.filter(
      (t) => t.status === 'open' || t.status === 'in_progress'
    ).length;
    const completedTasks = memberTasks.filter((t) => t.status === 'done').length;

    const responseDeltas: number[] = [];
    for (const conv of assignedConvs) {
      const thread = (msgsByConv.get(conv.id) ?? []).sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      let firstInboundMs: number | null = null;
      for (const m of thread) {
        const ts = new Date(m.createdAt).getTime();
        if (!Number.isFinite(ts)) continue;
        if (m.direction === 'inbound' && firstInboundMs === null) {
          firstInboundMs = ts;
        } else if (m.direction === 'outbound' && firstInboundMs !== null && ts >= firstInboundMs) {
          responseDeltas.push((ts - firstInboundMs) / 60_000);
          firstInboundMs = null;
        }
      }
    }

    const avgResponseMinutes =
      responseDeltas.length > 0
        ? Math.round((responseDeltas.reduce((a, b) => a + b, 0) / responseDeltas.length) * 10) / 10
        : null;

    return {
      staffId: member.id,
      userId: member.userId,
      displayName: member.displayName,
      staffRole: member.staffRole,
      assignedConversations: assignedConvs.length,
      resolvedConversations: resolvedConvs.length,
      assignedComments: assignedComments.length,
      repliedComments: repliedComments.length,
      openTasks,
      completedTasks,
      avgResponseMinutes,
    };
  });
}

function sumNullable(values: Array<number | null | undefined>): number | null {
  let hasAny = false;
  let total = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      total += v;
      hasAny = true;
    }
  }
  return hasAny ? total : null;
}

export function resolveAnalyticsBounds(
  range: AnalyticsRange,
  fromParam?: string | null,
  toParam?: string | null
): { fromIso: string; toIso: string; fromMs: number; toMs: number } {
  const now = new Date();
  const toDefault = now.getTime();
  if (range === 'custom' && fromParam && toParam) {
    const f = new Date(fromParam).getTime();
    const t = new Date(toParam).getTime();
    if (Number.isFinite(f) && Number.isFinite(t) && f <= t) {
      return {
        fromIso: new Date(f).toISOString(),
        toIso: new Date(t).toISOString(),
        fromMs: f,
        toMs: t,
      };
    }
  }
  const days = range === 'daily' ? 1 : range === 'weekly' ? 7 : 30;
  const fromMs = toDefault - days * 86_400_000;
  return {
    fromIso: new Date(fromMs).toISOString(),
    toIso: new Date(toDefault).toISOString(),
    fromMs,
    toMs: toDefault,
  };
}

export function buildAnalyticsReport(
  db: DatabaseSchema,
  ownerId: string,
  range: AnalyticsRange,
  fromParam?: string | null,
  toParam?: string | null
): AnalyticsReport {
  const { fromIso, toIso, fromMs, toMs } = resolveAnalyticsBounds(range, fromParam, toParam);
  const inRange = (iso: string | null | undefined) => {
    if (!iso) return false;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) && ms >= fromMs && ms <= toMs;
  };

  const accounts = (db.smmAccounts ?? []).filter((a) => a.userId === ownerId);
  const conversations = (db.inboxConversations ?? []).filter((c) => c.userId === ownerId);
  const messages = (db.inboxMessages ?? []).filter(
    (m) => m.userId === ownerId && inRange(m.createdAt)
  );
  const allMessagesForOwner = (db.inboxMessages ?? []).filter((m) => m.userId === ownerId);
  const comments = (db.smmComments ?? []).filter(
    (c) => c.userId === ownerId && inRange(c.commentedAt)
  );
  const posts = (db.customPosts ?? []).filter(
    (p) => p.userId === ownerId && (inRange(p.publishedAt) || inRange(p.createdAt))
  );
  const customers = (db.crmCustomers ?? []).filter((c) => c.userId === ownerId);
  const orders = (db.crmOrders ?? []).filter(
    (o) => o.userId === ownerId && inRange(o.createdAt)
  );

  // Social API metrics (strictly null when not provided by connected APIs)
  const followers = sumNullable(accounts.map((a) => a.metrics?.followers));
  const reach = sumNullable(accounts.map((a) => a.metrics?.reach));
  const impressions = sumNullable(accounts.map((a) => a.metrics?.impressions));
  const totalEngagement = sumNullable(accounts.map((a) => a.metrics?.engagement));
  const engagementRate =
    totalEngagement !== null && reach !== null && reach > 0
      ? Math.round((totalEngagement / reach) * 10000) / 100
      : null;

  // Messaging metrics & real response/resolution durations
  const inboundMessages = messages.filter((m) => m.direction === 'inbound').length;
  const outboundMessages = messages.filter((m) => m.direction === 'outbound').length;
  const rangeConversations = conversations.filter((c) => inRange(c.lastMessageAt));
  const unrepliedConversations = rangeConversations.filter(
    (c) => c.status !== 'resolved' && c.status !== 'archived' && c.lastDirection === 'inbound'
  ).length;
  const resolvedConversations = rangeConversations.filter((c) => c.status === 'resolved').length;

  const msgsByConv = new Map<string, typeof allMessagesForOwner>();
  for (const m of allMessagesForOwner) {
    const arr = msgsByConv.get(m.conversationId) ?? [];
    arr.push(m);
    msgsByConv.set(m.conversationId, arr);
  }
  const responseMins: number[] = [];
  const resolutionMins: number[] = [];
  for (const c of rangeConversations) {
    const thread = (msgsByConv.get(c.id) ?? []).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    let pendingInboundMs: number | null = null;
    for (const m of thread) {
      const ts = new Date(m.createdAt).getTime();
      if (!Number.isFinite(ts)) continue;
      if (m.direction === 'inbound' && pendingInboundMs === null) {
        pendingInboundMs = ts;
      } else if (m.direction === 'outbound' && pendingInboundMs !== null && ts >= pendingInboundMs) {
        responseMins.push((ts - pendingInboundMs) / 60_000);
        pendingInboundMs = null;
      }
    }
    if (c.status === 'resolved') {
      const createdMs = new Date(c.createdAt).getTime();
      const updatedMs = new Date(c.updatedAt).getTime();
      if (Number.isFinite(createdMs) && Number.isFinite(updatedMs) && updatedMs >= createdMs) {
        resolutionMins.push((updatedMs - createdMs) / 60_000);
      }
    }
  }
  const avgResponseMinutes =
    responseMins.length > 0
      ? Math.round((responseMins.reduce((a, b) => a + b, 0) / responseMins.length) * 10) / 10
      : null;
  const avgResolutionMinutes =
    resolutionMins.length > 0
      ? Math.round((resolutionMins.reduce((a, b) => a + b, 0) / resolutionMins.length) * 10) / 10
      : null;

  // Publishing metrics
  const publishedPosts = posts.filter((p) => p.status === 'published' || p.status === 'partial');
  const scheduledPosts = posts.filter((p) => p.status === 'scheduled' || p.status === 'queued');
  const failedPosts = posts.filter((p) => p.status === 'failed');
  const attemptedCount = publishedPosts.length + failedPosts.length;
  const successRatePercent =
    attemptedCount > 0 ? Math.round((publishedPosts.length / attemptedCount) * 1000) / 10 : null;

  // CRM metrics
  const newCustomersInRange = customers.filter((c) => inRange(c.createdAt)).length;
  const confirmedOrders = orders.filter(
    (o) => o.status !== 'cancelled' && o.status !== 'refunded'
  );
  const confirmedOrderRevenue = confirmedOrders.reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
  const currency = orders[0]?.currency || 'BDT';

  // Platform comparison
  const platformComparison = SMM_PLATFORMS.map((platform) => {
    const platAccounts = accounts.filter((a) => a.platform === platform);
    const platConvs = rangeConversations.filter((c) => c.platform === platform);
    const platComments = comments.filter((c) => c.platform === platform);
    const platCommentsAvailable = platAccounts.some((a) => a.metrics?.commentsSynced);
    const platMsgs = messages.filter((m) => m.platform === platform);
    let pubCount = 0;
    let failCount = 0;
    for (const p of posts) {
      const resultsForPlat = (p.results ?? []).filter((r) => r.platform === platform);
      if (resultsForPlat.some((r) => r.status === 'success')) pubCount += 1;
      else if (resultsForPlat.some((r) => r.status === 'failed' || r.status === 'rate_limited'))
        failCount += 1;
    }

    return {
      platform,
      connectedAccounts: platAccounts.length,
      followers: sumNullable(platAccounts.map((a) => a.metrics?.followers)),
      reach: sumNullable(platAccounts.map((a) => a.metrics?.reach)),
      impressions: sumNullable(platAccounts.map((a) => a.metrics?.impressions)),
      engagement: sumNullable(platAccounts.map((a) => a.metrics?.engagement)),
      messages: platMsgs.length,
      unrepliedMessages: platConvs.filter(
        (c) => c.status !== 'resolved' && c.lastDirection === 'inbound'
      ).length,
      comments: platCommentsAvailable || platComments.length > 0 ? platComments.length : null,
      publishedPosts: pubCount,
      failedPosts: failCount,
    };
  });

  // Top & Low posts ranked strictly by real delivery success count (no fake engagement numbers)
  const postSummaries: AnalyticsPostSummary[] = posts
    .filter((p) => p.status === 'published' || p.status === 'partial' || p.status === 'failed')
    .map((p) => {
      const results = p.results ?? [];
      return {
        id: p.id,
        title: p.title?.trim() || p.caption.slice(0, 72) || 'Untitled post',
        status: p.status,
        publishedAt: p.publishedAt ?? p.createdAt,
        targetCount: p.targetConnectionIds.length,
        successCount: results.filter((r) => r.status === 'success').length,
        failedCount: results.filter((r) => r.status === 'failed' || r.status === 'rate_limited')
          .length,
        platforms: Array.from(new Set(results.map((r) => r.platform))),
        engagementAvailable: false,
      };
    });

  const topPosts = [...postSummaries]
    .sort((a, b) => b.successCount - a.successCount || a.failedCount - b.failedCount)
    .slice(0, 5);
  const lowPosts = [...postSummaries]
    .sort((a, b) => b.failedCount - a.failedCount || a.successCount - b.successCount)
    .slice(0, 5);

  // Daily series (grouped strictly by UTC date key)
  const dailyMap = new Map<
    string,
    { messages: number; comments: number; postsPublished: number; postsFailed: number; orders: number }
  >();
  const ensureDay = (iso: string) => {
    const key = iso.slice(0, 10);
    let bucket = dailyMap.get(key);
    if (!bucket) {
      bucket = { messages: 0, comments: 0, postsPublished: 0, postsFailed: 0, orders: 0 };
      dailyMap.set(key, bucket);
    }
    return bucket;
  };
  for (const m of messages) ensureDay(m.createdAt).messages += 1;
  for (const c of comments) ensureDay(c.commentedAt).comments += 1;
  for (const p of publishedPosts) ensureDay(p.publishedAt ?? p.createdAt).postsPublished += 1;
  for (const p of failedPosts) ensureDay(p.updatedAt ?? p.createdAt).postsFailed += 1;
  for (const o of orders) ensureDay(o.createdAt).orders += 1;

  const dailySeries = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, vals]) => ({ date, ...vals }));

  return {
    range,
    fromIso,
    toIso,
    generatedAt: new Date().toISOString(),
    socialMetrics: {
      followers,
      reach,
      impressions,
      likes: null,
      comments: comments.length > 0 || accounts.some((a) => a.metrics?.commentsSynced) ? comments.length : null,
      shares: null,
      videoViews: null,
      profileVisits: null,
      engagementRate,
      note: 'Likes, shares, video views, and profile visits display "Not Available" until returned by official connected platform insight APIs.',
    },
    messagingMetrics: {
      totalMessages: messages.length,
      inboundMessages,
      outboundMessages,
      totalConversations: rangeConversations.length,
      unrepliedConversations,
      resolvedConversations,
      avgResponseMinutes,
      avgResolutionMinutes,
    },
    publishingMetrics: {
      totalPosts: posts.length,
      publishedPosts: publishedPosts.length,
      scheduledPosts: scheduledPosts.length,
      failedPosts: failedPosts.length,
      successRatePercent,
    },
    crmMetrics: {
      totalCustomers: customers.length,
      newCustomersInRange,
      ordersInRange: orders.length,
      confirmedOrderRevenue,
      currency,
    },
    platformComparison,
    topPosts,
    lowPosts,
    staffPerformance: buildStaffPerformance(db, ownerId),
    dailySeries,
  };
}

export function buildSafeUtmUrl(
  baseUrlRaw: string,
  params: {
    utmSource: string;
    utmMedium: string;
    utmCampaign: string;
    utmContent?: string;
    utmTerm?: string;
  }
): string {
  let parsed: URL;
  try {
    parsed = new URL(baseUrlRaw.trim());
  } catch {
    throw new Error('Tracking base URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Tracking base URL must use http:// or https://.');
  }
  const clean = (v: string) => v.trim().toLowerCase().replace(/\s+/g, '_').slice(0, 100);
  if (params.utmSource.trim()) parsed.searchParams.set('utm_source', clean(params.utmSource));
  if (params.utmMedium.trim()) parsed.searchParams.set('utm_medium', clean(params.utmMedium));
  if (params.utmCampaign.trim()) parsed.searchParams.set('utm_campaign', clean(params.utmCampaign));
  if (params.utmContent?.trim()) parsed.searchParams.set('utm_content', clean(params.utmContent));
  if (params.utmTerm?.trim()) parsed.searchParams.set('utm_term', clean(params.utmTerm));
  return parsed.toString();
}

export function buildCampaignPerformance(
  db: DatabaseSchema,
  ownerId: string,
  campaign: CampaignRecord
): CampaignPerformanceSummary {
  const posts = (db.customPosts ?? []).filter(
    (p) => p.userId === ownerId && campaign.postIds.includes(p.id)
  );
  const accounts = (db.smmAccounts ?? []).filter(
    (a) => a.userId === ownerId && campaign.platforms.includes(a.platform)
  );
  return {
    campaignId: campaign.id,
    assignedPosts: posts.length,
    publishedPosts: posts.filter((p) => p.status === 'published' || p.status === 'partial').length,
    scheduledPosts: posts.filter((p) => p.status === 'scheduled' || p.status === 'queued').length,
    failedPosts: posts.filter((p) => p.status === 'failed').length,
    clicks: campaign.clicksCount,
    conversions: campaign.conversionsCount,
    reach: sumNullable(accounts.map((a) => a.metrics?.reach)),
    engagement: sumNullable(accounts.map((a) => a.metrics?.engagement)),
    metricsNote:
      'Clicks and conversions reflect tracked UTM links recorded in this workspace only. Reach and engagement come strictly from synced official platform accounts.',
  };
}

export interface WorkflowEventInput {
  triggerType: WorkflowTriggerType;
  refId: string;
  platform?: string;
  text?: string;
  title: string;
  message: string;
  targetTab?: string;
  customerId?: string;
  conversationId?: string;
  commentId?: string;
  dedupeKey?: string;
  category?: NotificationCategory;
  severity?: NotificationSeverity;
}

export function evaluateWorkflowsForEvent(
  db: DatabaseSchema,
  ownerId: string,
  event: WorkflowEventInput
): number {
  const workflows = (db.automationWorkflows ?? []).filter(
    (w) => w.userId === ownerId && w.enabled && w.triggerType === event.triggerType
  );
  let triggeredCount = 0;

  for (const wf of workflows) {
    if (
      Array.isArray(wf.conditions.platforms) &&
      wf.conditions.platforms.length > 0 &&
      event.platform &&
      !wf.conditions.platforms.includes(event.platform)
    ) {
      continue;
    }

    if (
      Array.isArray(wf.conditions.keywords) &&
      wf.conditions.keywords.length > 0
    ) {
      const hay = `${event.text ?? ''} ${event.title} ${event.message}`.toLowerCase();
      const matched = wf.conditions.keywords.some((kw) => kw.trim() && hay.includes(kw.trim().toLowerCase()));
      if (!matched) continue;
    }

    const runDedupeKey = `${wf.id}:${event.dedupeKey ?? event.refId}`;
    const alreadyRan = (db.automationRuns ?? []).some(
      (r) => r.userId === ownerId && r.workflowId === wf.id && r.eventRefId === runDedupeKey
    );
    if (alreadyRan) continue;

    let actionSummary = '';
    if (wf.actionType === 'notify_only' || wf.actionType === 'high_priority_alert') {
      const notif = appendNotification(db, {
        userId: ownerId,
        category:
          event.category ??
          (wf.actionType === 'high_priority_alert' ? 'high_priority' : 'workflow'),
        severity:
          wf.actionType === 'high_priority_alert'
            ? 'critical'
            : wf.actionConfig.notifySeverity ?? event.severity ?? 'warning',
        title: `${wf.name}: ${event.title}`,
        message: event.message,
        targetTab: event.targetTab ?? 'workflows',
        targetId: event.refId,
        dedupeKey: `wf_${runDedupeKey}`,
      });
      actionSummary = notif
        ? `Created ${notif.severity} alert notification.`
        : 'Skipped notification due to preferences/deduplication.';
    } else if (wf.actionType === 'assign_staff' && wf.actionConfig.assignToName) {
      if (event.conversationId) {
        const conv = (db.inboxConversations ?? []).find(
          (c) => c.id === event.conversationId && c.userId === ownerId
        );
        if (conv && !conv.assignedTo) {
          conv.assignedTo = wf.actionConfig.assignToName;
          conv.updatedAt = new Date().toISOString();
          actionSummary = `Assigned conversation to ${wf.actionConfig.assignToName}.`;
        } else {
          actionSummary = 'Conversation already assigned or missing.';
        }
      } else if (event.commentId) {
        const cm = (db.smmComments ?? []).find(
          (c) => c.id === event.commentId && c.userId === ownerId
        );
        if (cm && !cm.assignedTo) {
          cm.assignedTo = wf.actionConfig.assignToName;
          actionSummary = `Assigned comment to ${wf.actionConfig.assignToName}.`;
        } else {
          actionSummary = 'Comment already assigned or missing.';
        }
      } else {
        actionSummary = 'No conversation/comment target to assign.';
      }
      appendNotification(db, {
        userId: ownerId,
        category: 'staff_assignment',
        severity: 'info',
        title: `${wf.name}: Assignment`,
        message: actionSummary,
        targetTab: event.targetTab ?? 'team',
        targetId: event.refId,
        dedupeKey: `wf_assign_${runDedupeKey}`,
      });
    } else if (wf.actionType === 'tag_customer' && wf.actionConfig.tag) {
      const cleanTag = wf.actionConfig.tag.trim().slice(0, 40);
      if (event.customerId && cleanTag) {
        const cust = (db.crmCustomers ?? []).find(
          (c) => c.id === event.customerId && c.userId === ownerId
        );
        if (cust && !cust.tags.includes(cleanTag)) {
          cust.tags.push(cleanTag);
          cust.updatedAt = new Date().toISOString();
          actionSummary = `Added tag "${cleanTag}" to ${cust.name}.`;
        } else {
          actionSummary = `Tag "${cleanTag}" already present or customer missing.`;
        }
      } else {
        actionSummary = 'No CRM customer linked to tag.';
      }
    } else if (wf.actionType === 'create_task') {
      if (!db.teamTasks) db.teamTasks = [];
      const nowIso = new Date().toISOString();
      db.teamTasks.unshift({
        id: `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId: ownerId,
        title: (wf.actionConfig.taskTitleTemplate || `${wf.name}: ${event.title}`).slice(0, 140),
        description: event.message.slice(0, 600),
        taskType: event.conversationId
          ? 'conversation'
          : event.commentId
            ? 'comment'
            : event.triggerType === 'customer_followup_due'
              ? 'follow_up'
              : 'general',
        targetType: event.targetTab ?? null,
        targetId: event.refId,
        assignedToUserId: wf.actionConfig.assignToUserId ?? null,
        assignedToName: wf.actionConfig.assignToName ?? null,
        priority: event.severity === 'critical' ? 'urgent' : 'high',
        status: 'open',
        dueAt: null,
        approvalStatus: null,
        notes: [],
        createdByUserId: ownerId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      actionSummary = `Created team task "${(wf.actionConfig.taskTitleTemplate || event.title).slice(0, 60)}".`;
    }

    wf.runCount = (wf.runCount || 0) + 1;
    wf.lastTriggeredAt = new Date().toISOString();
    if (!db.automationRuns) db.automationRuns = [];
    const run: AutomationRunRecord = {
      id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: ownerId,
      workflowId: wf.id,
      workflowName: wf.name,
      triggerType: wf.triggerType,
      eventRefId: runDedupeKey,
      status: 'triggered',
      summary: actionSummary || 'Workflow executed.',
      createdAt: new Date().toISOString(),
    };
    db.automationRuns.unshift(run);
    if (db.automationRuns.length > 500) {
      db.automationRuns = db.automationRuns.slice(0, 500);
    }
    triggeredCount += 1;
  }

  return triggeredCount;
}

export async function runWorkflowReminderSweep(
  userIdFilter?: string
): Promise<{ checkedUsers: number; notificationsCreated: number; workflowsTriggered: number }> {
  const snapshot = await refreshDbFromD1();
  const ownerIds = new Set<string>();
  if (userIdFilter) {
    ownerIds.add(userIdFilter);
  } else {
    for (const u of snapshot.users) {
      if (!u.isGuest && u.approvalStatus === 'approved') ownerIds.add(u.id);
    }
  }

  let notificationsCreated = 0;
  let workflowsTriggered = 0;
  const nowMs = Date.now();
  const dayKey = new Date(nowMs).toISOString().slice(0, 10);

  await saveDb((db) => {
    for (const ownerId of ownerIds) {
      // 1. Unreplied messages older than 2h (or workflow threshold)
      for (const conv of db.inboxConversations ?? []) {
        if (conv.userId !== ownerId) continue;
        if (conv.status === 'resolved' || conv.status === 'archived') continue;
        if (conv.lastDirection !== 'inbound') continue;
        const lastMs = new Date(conv.lastInboundAt ?? conv.lastMessageAt).getTime();
        if (!Number.isFinite(lastMs)) continue;
        const ageMinutes = (nowMs - lastMs) / 60_000;
        if (ageMinutes >= 120) {
          const n = appendNotification(db, {
            userId: ownerId,
            category: 'unreplied_message',
            severity: ageMinutes >= 360 ? 'warning' : 'info',
            title: `Unreplied message from ${conv.senderName}`,
            message: `${conv.platform.toUpperCase()} message waiting ${Math.round(ageMinutes / 60)}h for a human reply.`,
            targetTab: 'inbox',
            targetId: conv.id,
            dedupeKey: `unreplied_msg_${conv.id}_${dayKey}`,
          });
          if (n) notificationsCreated += 1;
          workflowsTriggered += evaluateWorkflowsForEvent(db, ownerId, {
            triggerType: 'unreplied_message',
            refId: conv.id,
            platform: conv.platform,
            text: conv.lastMessageText,
            title: conv.senderName,
            message: `Unreplied for ${Math.round(ageMinutes)} minutes.`,
            targetTab: 'inbox',
            conversationId: conv.id,
            dedupeKey: `${conv.id}_${dayKey}`,
            category: 'unreplied_message',
          });
        }
      }

      // 2. Unreplied comments older than 2h
      for (const cm of db.smmComments ?? []) {
        if (cm.userId !== ownerId || cm.replied || cm.isHidden) continue;
        const ageMinutes = (nowMs - new Date(cm.commentedAt).getTime()) / 60_000;
        if (Number.isFinite(ageMinutes) && ageMinutes >= 120) {
          const n = appendNotification(db, {
            userId: ownerId,
            category: 'unreplied_comment',
            severity: cm.sentiment === 'negative' ? 'warning' : 'info',
            title: `Unreplied ${cm.platform} comment`,
            message: `${cm.authorName}: "${cm.text.slice(0, 90)}"`,
            targetTab: 'comments',
            targetId: cm.id,
            dedupeKey: `unreplied_cm_${cm.id}_${dayKey}`,
          });
          if (n) notificationsCreated += 1;
          workflowsTriggered += evaluateWorkflowsForEvent(db, ownerId, {
            triggerType: 'unreplied_comment',
            refId: cm.id,
            platform: cm.platform,
            text: cm.text,
            title: cm.authorName,
            message: cm.text.slice(0, 140),
            targetTab: 'comments',
            commentId: cm.id,
            dedupeKey: `${cm.id}_${dayKey}`,
            category: 'unreplied_comment',
          });
        }
      }

      // 3. Token expiry / disconnected account alerts
      for (const acc of db.smmAccounts ?? []) {
        if (acc.userId !== ownerId || !acc.enabled) continue;
        if (acc.tokenStatus === 'expiring_soon' || acc.tokenStatus === 'expired') {
          const n = appendNotification(db, {
            userId: ownerId,
            category: 'token_expiry',
            severity: acc.tokenStatus === 'expired' ? 'critical' : 'warning',
            title: `${acc.platform.toUpperCase()} token ${acc.tokenStatus === 'expired' ? 'expired' : 'expiring soon'}`,
            message: `Reconnect "${acc.label}" to avoid publishing interruptions.`,
            targetTab: 'accounts',
            targetId: acc.id,
            dedupeKey: `tok_${acc.id}_${acc.tokenStatus}_${dayKey}`,
          });
          if (n) notificationsCreated += 1;
          workflowsTriggered += evaluateWorkflowsForEvent(db, ownerId, {
            triggerType: 'token_expiring',
            refId: acc.id,
            platform: acc.platform,
            title: acc.label,
            message: `Token status: ${acc.tokenStatus}`,
            targetTab: 'accounts',
            dedupeKey: `${acc.id}_${dayKey}`,
            category: 'token_expiry',
            severity: acc.tokenStatus === 'expired' ? 'critical' : 'warning',
          });
        }
        if (acc.healthStatus === 'disconnected' || acc.healthStatus === 'error') {
          const n = appendNotification(db, {
            userId: ownerId,
            category: 'account_disconnected',
            severity: 'critical',
            title: `Account issue: ${acc.label}`,
            message: acc.lastError || `${acc.platform.toUpperCase()} account needs attention.`,
            targetTab: 'accounts',
            targetId: acc.id,
            dedupeKey: `disc_${acc.id}_${dayKey}`,
          });
          if (n) notificationsCreated += 1;
        }
      }

      // 4. Failed posts alerts
      for (const post of db.customPosts ?? []) {
        if (post.userId !== ownerId || post.status !== 'failed') continue;
        const n = appendNotification(db, {
          userId: ownerId,
          category: 'failed_post',
          severity: 'warning',
          title: 'Failed scheduled post',
          message: `"${(post.title || post.caption).slice(0, 70)}" failed to publish. Review in Calendar or Security Settings to retry.`,
          targetTab: 'calendar',
          targetId: post.id,
          dedupeKey: `fail_post_${post.id}`,
        });
        if (n) notificationsCreated += 1;
        workflowsTriggered += evaluateWorkflowsForEvent(db, ownerId, {
          triggerType: 'failed_post',
          refId: post.id,
          title: post.title || 'Scheduled Post',
          message: post.caption.slice(0, 140),
          targetTab: 'calendar',
          dedupeKey: post.id,
          category: 'failed_post',
          severity: 'warning',
        });
      }

      // 5. CRM follow-up due reminders
      for (const cust of db.crmCustomers ?? []) {
        if (cust.userId !== ownerId || !cust.followUpAt) continue;
        const dueMs = new Date(cust.followUpAt).getTime();
        if (Number.isFinite(dueMs) && dueMs <= nowMs) {
          workflowsTriggered += evaluateWorkflowsForEvent(db, ownerId, {
            triggerType: 'customer_followup_due',
            refId: cust.id,
            platform: cust.platform,
            text: cust.followUpNote ?? '',
            title: `Follow-up due: ${cust.name}`,
            message: cust.followUpNote || 'Customer follow-up date has arrived.',
            targetTab: 'crm',
            customerId: cust.id,
            dedupeKey: `${cust.id}_${dayKey}`,
            category: 'workflow',
          });
        }
      }
    }
  });

  return {
    checkedUsers: ownerIds.size,
    notificationsCreated,
    workflowsTriggered,
  };
}

export function recordWebhookEventInDb(
  db: DatabaseSchema,
  platform: string,
  eventKey: string
): boolean {
  if (!eventKey.trim()) return true;
  if (!db.webhookEvents) db.webhookEvents = [];
  const exists = db.webhookEvents.some((e) => e.eventKey === eventKey);
  if (exists) return false;
  db.webhookEvents.unshift({
    id: `whk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    platform,
    eventKey,
    receivedAt: new Date().toISOString(),
  });
  if (db.webhookEvents.length > 500) {
    db.webhookEvents = db.webhookEvents.slice(0, 500);
  }
  return true;
}

export function buildWorkspaceBackupSnapshot(db: DatabaseSchema, ownerId: string) {
  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: 'parts-09-18-v1',
    note: 'Encrypted credentials, API keys, and password hashes are intentionally excluded from backups for security.',
    workspaceOwnerId: ownerId,
    settings: getWorkspaceSettingsForUser(db, ownerId),
    savedReplies: (db.savedReplies ?? []).filter((r) => r.userId === ownerId),
    customPosts: (db.customPosts ?? []).filter((p) => p.userId === ownerId),
    crmCustomers: (db.crmCustomers ?? []).filter((c) => c.userId === ownerId),
    crmOrders: (db.crmOrders ?? []).filter((o) => o.userId === ownerId),
    mediaFolders: (db.mediaFolders ?? []).filter((f) => f.userId === ownerId),
    mediaItems: (db.mediaItems ?? []).filter((m) => m.userId === ownerId),
    teamStaff: mapTeamStaffRecords(db, ownerId),
    teamTasks: (db.teamTasks ?? []).filter((t) => t.userId === ownerId),
    automationWorkflows: (db.automationWorkflows ?? []).filter((w) => w.userId === ownerId),
    campaigns: (db.campaigns ?? []).filter((c) => c.userId === ownerId),
    auditLogs: (db.auditLogs ?? []).filter((a) => a.userId === ownerId).slice(0, 500),
    smmAccountsMetadata: (db.smmAccounts ?? [])
      .filter((a) => a.userId === ownerId)
      .map(({ encryptedCredentials: _omit, ...rest }) => rest),
  };
}

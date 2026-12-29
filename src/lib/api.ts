import type {
  ActivityLog,
  AdminBackendOverview,
  AutomationSchedule,
  CalendarQueueSettings,
  ChatAgentConfig,
  ChatAgentProduct,
  ChatAgentReplyResult,
  ConnectionPingResult,
  ConnectionSummary,
  CrmCustomerCategory,
  CrmCustomerDetail,
  CrmCustomerRecord,
  CrmCustomerSummary,
  CrmOrderRecord,
  CrmOrderStatus,
  CrmPlatform,
  CustomPostMediaType,
  CustomPostRecord,
  CustomPostRecurrence,
  FreeImageCandidate,
  IntegrationKeyMeta,
  IntegrationKeyName,
  MediaFileType,
  MediaFolderRecord,
  MediaItemRecord,
  MediaItemWithUsage,
  ScheduleConflict,
  GeneratedContentBundle,
  InboxAttachment,
  InboxChannelPingResult,
  InboxConversation,
  InboxConversationStatus,
  InboxMessage,
  InboxOverview,
  InboxPriority,
  InboxSearchMatch,
  InboxSearchScope,
  InboxSupportedPlatform,
  SeoCaptionMode,
  SeoCaptionResponse,
  MessagingChannelSummary,
  PlatformId,
  PlatformPublishResult,
  PostRecord,
  RemoteDeletePlatformResult,
  SavedReplyRecord,
  ScheduleRunProgress,
  SiteConfig,
  SmmAccountSettings,
  SmmCommentRecord,
  SmmDashboardOverview,
  SmmDashboardRange,
  SmmPlatformId,
  SmmSocialAccountSummary,
  SystemKeyPingItem,
  UserApprovalStatus,
  UserGeminiKeyPingResult,
  UserGeminiKeyStatus,
  AnalyticsRange,
  AnalyticsReport,
  AutomationRunRecord,
  AutomationWorkflowRecord,
  CampaignPerformanceSummary,
  CampaignRecord,
  CampaignStatus,
  CampaignTrackingLink,
  NotificationPreferences,
  NotificationRecord,
  ReplyTemplateCategory,
  SavedFilterPreset,
  SecurityOverviewSnapshot,
  SmmAiResponse,
  SmmAiTaskType,
  StaffPermissionKey,
  StaffPerformanceItem,
  StaffRole,
  TeamStaffRecord,
  TeamTaskRecord,
  TeamTaskStatus,
  TeamTaskType,
  UserProfile,
  WorkflowActionType,
  WorkflowTriggerType,
  WorkspaceSettingsRecord,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string> | undefined),
  };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { cache: 'no-store', ...rest, headers: reqHeaders });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export const api = {
  getSiteConfig() {
    return requestJson<{ siteConfig: SiteConfig }>('/api/site-config');
  },
  register(payload: { email: string; password: string; displayName: string }) {
    return requestJson<{
      pendingApproval?: boolean;
      message?: string;
      token?: string;
      adminToken?: string;
      user: UserProfile;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  login(payload: { email: string; password: string }) {
    return requestJson<{ token: string; user: UserProfile; adminToken?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  forgotPassword(email: string) {
    return requestJson<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
  resetPassword(payload: {
    token?: string;
    email?: string;
    code?: string;
    newPassword: string;
  }) {
    return requestJson<{ ok: boolean; email?: string; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateAccount(
    token: string,
    payload: { displayName?: string; currentPassword?: string; newPassword?: string }
  ) {
    return requestJson<{ user: UserProfile; message?: string }>('/api/auth/account', {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  getUserGeminiKey(token: string) {
    return requestJson<UserGeminiKeyStatus>('/api/user/gemini-key', { token });
  },
  saveUserGeminiKey(token: string, apiKey: string) {
    return requestJson<UserGeminiKeyStatus>('/api/user/gemini-key', {
      method: 'PUT',
      token,
      body: JSON.stringify({ apiKey }),
    });
  },
  deleteUserGeminiKey(token: string) {
    return requestJson<UserGeminiKeyStatus & { ok: boolean; removed: boolean }>(
      '/api/user/gemini-key',
      {
        method: 'DELETE',
        token,
      }
    );
  },
  pingUserGeminiKey(token: string, apiKey?: string) {
    return requestJson<{ result: UserGeminiKeyPingResult }>('/api/user/gemini-key/ping', {
      method: 'POST',
      token,
      body: JSON.stringify(apiKey ? { apiKey } : {}),
    });
  },
  getConnections(token: string) {
    return requestJson<{ connections: ConnectionSummary[] }>('/api/connections', { token });
  },
  createConnection(
    token: string,
    payload: {
      platform: PlatformId;
      accountLabel: string;
      priority: number;
      credentials: Record<string, string>;
    }
  ) {
    return requestJson<{ connection: ConnectionSummary }>('/api/connections', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  getBloggerOAuthStatus(token: string) {
    return requestJson<{ configured: boolean; redirectUri: string }>('/api/oauth/blogger/status', {
      token,
      credentials: 'include',
    });
  },
  getBloggerOAuthUrl(
    token: string,
    params?: {
      accountLabel?: string;
      customBlogId?: string;
      reconnectId?: string;
      openerOrigin?: string;
    }
  ) {
    const qs = new URLSearchParams();
    if (params?.accountLabel?.trim()) qs.set('accountLabel', params.accountLabel.trim());
    if (params?.customBlogId?.trim()) qs.set('customBlogId', params.customBlogId.trim());
    if (params?.reconnectId?.trim()) qs.set('reconnectId', params.reconnectId.trim());
    if (params?.openerOrigin?.trim()) qs.set('openerOrigin', params.openerOrigin.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<{ url: string; redirectUri: string }>(`/api/oauth/blogger/url${suffix}`, {
      token,
      credentials: 'include',
    });
  },
  updateConnection(
    token: string,
    id: string,
    payload: {
      accountLabel: string;
      priority: number;
      credentials: Record<string, string>;
      keepOAuthCredentials?: boolean;
    }
  ) {
    return requestJson<{ connection: ConnectionSummary }>(`/api/connections/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    });
  },
  toggleConnection(token: string, id: string, enabled: boolean) {
    return requestJson<{ ok: boolean; enabled: boolean }>(`/api/connections/${id}/toggle`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ enabled }),
    });
  },
  deleteConnection(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/connections/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  pingConnection(token: string, id: string) {
    return requestJson<{ result: ConnectionPingResult }>(`/api/connections/${id}/ping`, {
      method: 'POST',
      token,
    });
  },
  pingConnectionPreview(
    token: string,
    payload: { platform: PlatformId; credentials: Record<string, string> }
  ) {
    return requestJson<{ result: ConnectionPingResult }>('/api/connections/ping-preview', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  generateContent(
    token: string,
    payload: {
      niche: string;
      topic?: string;
      sourceUrl?: string;
      customInstruction?: string;
      imageUrl?: string;
      autoAttachFreeImage?: boolean;
      trustedSourcesOnly?: boolean;
    }
  ) {
    return requestJson<{
      post: PostRecord;
      usedUserKey?: boolean;
      keySourceLabel?: string;
      failoverNotes?: string[];
    }>('/api/generate', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  searchFreeImages(token: string, query: string) {
    return requestJson<{ images: FreeImageCandidate[] }>('/api/images/search', {
      method: 'POST',
      token,
      body: JSON.stringify({ query }),
    });
  },
  getPosts(token: string) {
    return requestJson<{ posts: PostRecord[] }>('/api/posts', { token });
  },
  updatePost(token: string, postId: string, content: Partial<GeneratedContentBundle>) {
    return requestJson<{ post: PostRecord }>(`/api/posts/${postId}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ content }),
    });
  },
  publishPost(
    token: string,
    postId: string,
    payload: {
      platforms: PlatformId[];
      useXThread?: boolean;
      linkSocialToBlog?: boolean;
      appendUtmTracking?: boolean;
      includeImage?: boolean;
      allConnectedPlatforms?: boolean;
      smartLinkUrl?: string;
      smartLinkText?: string;
    }
  ) {
    return requestJson<{
      post: PostRecord;
      results: PlatformPublishResult[];
      blogPostUrl?: string | null;
    }>(`/api/posts/${postId}/publish`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  deletePost(token: string, postId: string, options?: { deleteRemote?: boolean }) {
    const qs = options?.deleteRemote ? '?remote=1' : '';
    return requestJson<{
      ok: boolean;
      deletedFromDb?: boolean;
      remoteResults?: RemoteDeletePlatformResult[];
      post?: PostRecord | null;
    }>(`/api/posts/${postId}${qs}`, {
      method: 'DELETE',
      token,
    });
  },
  getSchedules(token: string) {
    return requestJson<{ schedules: AutomationSchedule[]; progress?: ScheduleRunProgress[] }>(
      '/api/schedules',
      { token }
    );
  },
  getSchedulesProgress(token: string) {
    return requestJson<{ progress: ScheduleRunProgress[] }>('/api/schedules/progress', { token });
  },
  createSchedule(
    token: string,
    payload: {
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
    }
  ) {
    return requestJson<{ schedule: AutomationSchedule }>('/api/schedules', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSchedule(
    token: string,
    id: string,
    payload: {
      name?: string;
      niche?: string;
      customKeywords?: string;
      rssFeedUrl?: string | null;
      customInstruction?: string | null;
      postsPerDay?: number;
      targetPlatforms?: PlatformId[];
      allConnectedPlatforms?: boolean;
      publishBlogFirst?: boolean;
      appendUtmTracking?: boolean;
      autoAttachFreeImage?: boolean;
      trustedSourcesOnly?: boolean;
      smartLinkUrl?: string | null;
      smartLinkText?: string | null;
      timezone?: string;
      activeStartHour?: number | null;
      activeEndHour?: number | null;
    }
  ) {
    return requestJson<{ schedule: AutomationSchedule }>(`/api/schedules/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  toggleSchedule(token: string, id: string, active: boolean) {
    return requestJson<{ schedule: AutomationSchedule }>(`/api/schedules/${id}/toggle`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ active }),
    });
  },
  runScheduleNow(token: string, id: string) {
    return requestJson<{ post: PostRecord }>(`/api/schedules/${id}/run`, {
      method: 'POST',
      token,
    });
  },
  deleteSchedule(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/schedules/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  runDueCron(token: string) {
    return requestJson<{ ok: boolean; processed: number; succeeded: number; failed: number }>(
      '/api/cron/run',
      {
        method: 'POST',
        token,
      }
    );
  },
  getLogs(token: string) {
    return requestJson<{ logs: ActivityLog[] }>('/api/logs', { token });
  },
  loginAdmin(payload: { email: string; password: string }) {
    return requestJson<{
      adminToken: string;
      email: string;
      token?: string;
      user?: UserProfile;
    }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getAdminOverview(adminToken: string) {
    return requestJson<AdminBackendOverview>('/api/admin/overview', { token: adminToken });
  },
  updateSiteConfig(
    adminToken: string,
    payload: { siteConfig?: Partial<SiteConfig>; reset?: boolean }
  ) {
    return requestJson<{ siteConfig: SiteConfig }>('/api/admin/site-config', {
      method: 'PUT',
      token: adminToken,
      body: JSON.stringify(payload),
    });
  },
  openAdminWorkspace(adminToken: string) {
    return requestJson<{ token: string; user: UserProfile }>('/api/admin/workspace-session', {
      method: 'POST',
      token: adminToken,
    });
  },
  updateUserApproval(
    adminToken: string,
    userId: string,
    approvalStatus: UserApprovalStatus
  ) {
    return requestJson<{ user: UserProfile }>(`/api/admin/users/${userId}/approval`, {
      method: 'PATCH',
      token: adminToken,
      body: JSON.stringify({ approvalStatus }),
    });
  },
  resetUserPassword(adminToken: string, userId: string, newPassword: string) {
    return requestJson<{ ok: boolean; message: string }>(
      `/api/admin/users/${userId}/reset-password`,
      {
        method: 'POST',
        token: adminToken,
        body: JSON.stringify({ newPassword }),
      }
    );
  },
  pingAdminKeys(adminToken: string, scope: 'all' | 'gemini' = 'all') {
    return requestJson<{ items: SystemKeyPingItem[]; checkedAt: string }>('/api/admin/ping-keys', {
      method: 'POST',
      token: adminToken,
      body: JSON.stringify({ scope }),
    });
  },
  getIntegrationKeys(adminToken: string) {
    return requestJson<{ keys: IntegrationKeyMeta[]; d1Backed: boolean }>(
      '/api/admin/integration-keys',
      { token: adminToken }
    );
  },
  saveIntegrationKey(adminToken: string, keyName: IntegrationKeyName, value: string) {
    return requestJson<{ keys: IntegrationKeyMeta[]; d1Backed: boolean }>(
      '/api/admin/integration-keys',
      {
        method: 'PUT',
        token: adminToken,
        body: JSON.stringify({ keyName, value }),
      }
    );
  },
  deleteIntegrationKey(adminToken: string, keyName: IntegrationKeyName) {
    return requestJson<{ keys: IntegrationKeyMeta[]; d1Backed: boolean }>(
      `/api/admin/integration-keys/${encodeURIComponent(keyName)}`,
      {
        method: 'DELETE',
        token: adminToken,
      }
    );
  },
  deleteAdminPost(adminToken: string, postId: string, options?: { deleteRemote?: boolean }) {
    const qs = options?.deleteRemote ? '?remote=1' : '';
    return requestJson<{
      ok: boolean;
      deletedFromDb: boolean;
      remoteResults: RemoteDeletePlatformResult[];
    }>(`/api/admin/posts/${postId}${qs}`, {
      method: 'DELETE',
      token: adminToken,
    });
  },
  getInboxOverview(token: string) {
    return requestJson<InboxOverview>('/api/inbox/overview', { token });
  },
  searchInboxMessages(token: string, query: string, scope: InboxSearchScope = 'all') {
    const params = new URLSearchParams({ q: query, scope });
    return requestJson<{ matches: InboxSearchMatch[] }>(
      `/api/inbox/search?${params.toString()}`,
      { token }
    );
  },
  createInboxChannel(
    token: string,
    payload: {
      platform: InboxSupportedPlatform;
      label: string;
      credentials: Record<string, string>;
    }
  ) {
    return requestJson<{ channel: MessagingChannelSummary }>('/api/inbox/channels', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  toggleInboxChannel(token: string, id: string, enabled: boolean) {
    return requestJson<{ ok: boolean; enabled: boolean }>(`/api/inbox/channels/${id}/toggle`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ enabled }),
    });
  },
  deleteInboxChannel(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/inbox/channels/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  pingInboxChannel(token: string, id: string) {
    return requestJson<{ result: InboxChannelPingResult }>(`/api/inbox/channels/${id}/ping`, {
      method: 'POST',
      token,
    });
  },
  syncTelegramInbox(token: string, id: string) {
    return requestJson<{ ok: boolean; fetched: number; added: number }>(
      `/api/inbox/channels/${id}/telegram-sync`,
      { method: 'POST', token }
    );
  },
  setTelegramInboxWebhook(
    token: string,
    id: string,
    payload?: { webhookUrl?: string; secretToken?: string }
  ) {
    return requestJson<{ ok: boolean; message: string; webhookUrl: string }>(
      `/api/inbox/channels/${id}/telegram-webhook`,
      {
        method: 'POST',
        token,
        body: JSON.stringify(payload ?? {}),
      }
    );
  },
  getInboxMessages(token: string, conversationId: string) {
    return requestJson<{ messages: InboxMessage[] }>(
      `/api/inbox/conversations/${conversationId}/messages`,
      { token }
    );
  },
  replyInboxConversation(
    token: string,
    conversationId: string,
    text: string,
    attachment?: InboxAttachment
  ) {
    return requestJson<{ ok: boolean; message: InboxMessage }>(
      `/api/inbox/conversations/${conversationId}/reply`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ text, ...(attachment ? { attachment } : {}) }),
      }
    );
  },
  updateInboxConversation(
    token: string,
    conversationId: string,
    payload: {
      status?: InboxConversationStatus;
      unreadCount?: number;
      priority?: InboxPriority;
      assignedTo?: string | null;
      tags?: string[];
      addNote?: string;
      removeNoteId?: string;
      aiAgentPaused?: boolean;
    }
  ) {
    return requestJson<{ conversation: InboxConversation }>(
      `/api/inbox/conversations/${conversationId}`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
  getSavedReplies(token: string) {
    return requestJson<{ savedReplies: SavedReplyRecord[] }>('/api/inbox/saved-replies', {
      token,
    });
  },
  createSavedReply(
    token: string,
    payload: {
      title: string;
      text: string;
      shortcut?: string;
      category?: ReplyTemplateCategory;
      isFavorite?: boolean;
    }
  ) {
    return requestJson<{ savedReply: SavedReplyRecord }>('/api/inbox/saved-replies', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSavedReply(
    token: string,
    id: string,
    payload: {
      title?: string;
      text?: string;
      shortcut?: string | null;
      category?: ReplyTemplateCategory;
      isFavorite?: boolean;
    }
  ) {
    return requestJson<{ savedReply: SavedReplyRecord }>(
      `/api/inbox/saved-replies/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
  deleteSavedReply(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/inbox/saved-replies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
  },
  deleteInboxConversation(token: string, conversationId: string) {
    return requestJson<{ ok: boolean }>(`/api/inbox/conversations/${conversationId}`, {
      method: 'DELETE',
      token,
    });
  },
  simulateInboxTestMessage(
    token: string,
    payload: { platform: InboxSupportedPlatform; senderName: string; text: string }
  ) {
    return requestJson<{ ok: boolean; conversationId: string }>('/api/inbox/test-message', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  getCustomPosts(token: string) {
    return requestJson<{ customPosts: CustomPostRecord[] }>('/api/custom-posts', { token });
  },
  createCustomPost(
    token: string,
    payload: {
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
      targetConnectionIds: string[];
      mode: 'draft' | 'queue' | 'schedule' | 'publish_now';
      scheduledAt?: string | null;
      timezone?: string;
    }
  ) {
    return requestJson<{ customPost: CustomPostRecord }>('/api/custom-posts', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateCustomPost(
    token: string,
    id: string,
    payload: {
      title?: string;
      caption?: string;
      platformCaptions?: Partial<Record<PlatformId, string>>;
      hashtags?: string;
      mentions?: string;
      platformHashtags?: Partial<Record<PlatformId, string>>;
      mediaType?: CustomPostMediaType;
      mediaUrl?: string;
      mediaUrls?: string[];
      platformMediaUrls?: Partial<Record<PlatformId, string[]>>;
      thumbnailUrl?: string;
      linkUrl?: string;
      productLinkUrl?: string;
      ctaText?: string;
      firstComment?: string;
      targetConnectionIds?: string[];
      scheduledAt?: string | null;
      timezone?: string;
      status?: 'draft' | 'queued' | 'scheduled' | 'cancelled';
    }
  ) {
    return requestJson<{ customPost: CustomPostRecord }>(`/api/custom-posts/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  publishCustomPostNow(token: string, id: string) {
    return requestJson<{ customPost: CustomPostRecord }>(`/api/custom-posts/${id}/publish`, {
      method: 'POST',
      token,
    });
  },
  duplicateCustomPost(token: string, id: string) {
    return requestJson<{ customPost: CustomPostRecord }>(`/api/custom-posts/${id}/duplicate`, {
      method: 'POST',
      token,
    });
  },
  cancelCustomPost(token: string, id: string) {
    return requestJson<{ customPost: CustomPostRecord }>(`/api/custom-posts/${id}/cancel`, {
      method: 'POST',
      token,
    });
  },
  deleteCustomPost(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/custom-posts/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  rescheduleCustomPost(
    token: string,
    id: string,
    payload: {
      scheduledAt: string;
      timezone?: string;
      recurrence?: CustomPostRecurrence;
      recurrenceEndAt?: string | null;
      status?: 'scheduled' | 'queued';
    }
  ) {
    return requestJson<{ customPost: CustomPostRecord; conflicts: ScheduleConflict[] }>(
      `/api/custom-posts/${id}/reschedule`,
      {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
  getCalendarOverview(token: string) {
    return requestJson<{
      posts: CustomPostRecord[];
      conflicts: ScheduleConflict[];
      queueSettings: CalendarQueueSettings;
      cronSchedule: string;
    }>('/api/calendar/overview', { token });
  },
  updateQueueSettings(
    token: string,
    payload: { paused?: boolean; defaultTimezone?: string }
  ) {
    return requestJson<{ queueSettings: CalendarQueueSettings }>(
      '/api/calendar/queue-settings',
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
  swapQueuedPosts(token: string, postIdA: string, postIdB: string) {
    return requestJson<{ ok: boolean }>('/api/calendar/queue-swap', {
      method: 'POST',
      token,
      body: JSON.stringify({ postIdA, postIdB }),
    });
  },
  bulkSchedulePosts(
    token: string,
    payload: {
      postIds: string[];
      startAt: string;
      intervalHours: number;
      timezone?: string;
    }
  ) {
    return requestJson<{ updated: CustomPostRecord[]; conflicts: ScheduleConflict[] }>(
      '/api/calendar/bulk-schedule',
      {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
  // PART 07: Media Library
  getMediaOverview(token: string) {
    return requestJson<{ folders: MediaFolderRecord[]; items: MediaItemWithUsage[] }>(
      '/api/media/overview',
      { token }
    );
  },
  createMediaFolder(token: string, name: string) {
    return requestJson<{ folder: MediaFolderRecord }>('/api/media/folders', {
      method: 'POST',
      token,
      body: JSON.stringify({ name }),
    });
  },
  renameMediaFolder(token: string, id: string, name: string) {
    return requestJson<{ folder: MediaFolderRecord }>(`/api/media/folders/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ name }),
    });
  },
  deleteMediaFolder(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/media/folders/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  addMediaItems(
    token: string,
    items: Array<{
      name?: string;
      url: string;
      fileType?: MediaFileType;
      mimeType?: string | null;
      sizeBytes?: number | null;
      width?: number | null;
      height?: number | null;
      durationSeconds?: number | null;
      fingerprint?: string | null;
      folderId?: string | null;
      isProductImage?: boolean;
      productLinkUrl?: string | null;
      sku?: string | null;
    }>,
    verifyUrls = true
  ) {
    return requestJson<{ items: MediaItemRecord[] }>('/api/media/items', {
      method: 'POST',
      token,
      body: JSON.stringify({ items, verifyUrls }),
    });
  },
  updateMediaItem(
    token: string,
    id: string,
    patch: {
      name?: string;
      folderId?: string | null;
      isFavorite?: boolean;
      isProductImage?: boolean;
      productLinkUrl?: string | null;
      sku?: string | null;
    }
  ) {
    return requestJson<{ item: MediaItemRecord }>(`/api/media/items/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
  },
  verifyMediaItem(token: string, id: string) {
    return requestJson<{ item: MediaItemRecord }>(`/api/media/items/${id}/verify`, {
      method: 'POST',
      token,
    });
  },
  deleteMediaItem(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/media/items/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  // PART 08: Social CRM
  getCrmCustomers(token: string) {
    return requestJson<{ customers: CrmCustomerSummary[]; orders: CrmOrderRecord[] }>(
      '/api/crm/customers',
      { token }
    );
  },
  syncCrmFromInbox(token: string) {
    return requestJson<{ imported: number; skipped: number }>('/api/crm/sync-from-inbox', {
      method: 'POST',
      token,
    });
  },
  createCrmCustomer(
    token: string,
    payload: {
      name: string;
      platform: CrmPlatform;
      handle?: string;
      phone?: string;
      email?: string;
      avatarUrl?: string;
      category?: CrmCustomerCategory;
      tags?: string[];
      websiteCustomerId?: string;
      websiteCustomerUrl?: string;
      followUpAt?: string;
      followUpNote?: string;
    }
  ) {
    return requestJson<{ customer: CrmCustomerRecord }>('/api/crm/customers', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  getCrmCustomerDetail(token: string, id: string) {
    return requestJson<CrmCustomerDetail>(`/api/crm/customers/${id}`, { token });
  },
  updateCrmCustomer(
    token: string,
    id: string,
    patch: {
      name?: string;
      phone?: string | null;
      email?: string | null;
      handle?: string | null;
      category?: CrmCustomerCategory;
      tags?: string[];
      websiteCustomerId?: string | null;
      websiteCustomerUrl?: string | null;
      followUpAt?: string | null;
      followUpNote?: string | null;
      addNote?: string;
      removeNoteId?: string;
    }
  ) {
    return requestJson<{ customer: CrmCustomerRecord }>(`/api/crm/customers/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
  },
  deleteCrmCustomer(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/crm/customers/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  createCrmOrder(
    token: string,
    payload: {
      customerId: string;
      conversationId?: string | null;
      itemsSummary: string;
      productUrl?: string | null;
      amount: number;
      currency?: string;
      status?: CrmOrderStatus;
    }
  ) {
    return requestJson<{ order: CrmOrderRecord }>('/api/crm/orders', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateCrmOrder(
    token: string,
    id: string,
    patch: { status?: CrmOrderStatus; itemsSummary?: string; amount?: number }
  ) {
    return requestJson<{ order: CrmOrderRecord }>(`/api/crm/orders/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(patch),
    });
  },
  deleteCrmOrder(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/crm/orders/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  getSmmDashboard(
    token: string,
    range: SmmDashboardRange = 'weekly',
    accountId?: string | null
  ) {
    const params = new URLSearchParams({ range });
    if (accountId) params.set('accountId', accountId);
    return requestJson<SmmDashboardOverview>(`/api/smm/dashboard?${params.toString()}`, { token });
  },
  getSmmAccounts(token: string) {
    return requestJson<{ accounts: SmmSocialAccountSummary[] }>('/api/smm/accounts', { token });
  },
  connectSmmAccount(
    token: string,
    payload: {
      platform: SmmPlatformId;
      label: string;
      credentials: Record<string, string>;
      tokenExpiresAt?: string | null;
      settings?: Partial<SmmAccountSettings>;
    }
  ) {
    return requestJson<{
      account: SmmSocialAccountSummary;
      verified: boolean;
      verifyMessage: string;
    }>('/api/smm/accounts', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  importExistingSmmAccounts(token: string) {
    return requestJson<{
      imported: number;
      skipped: number;
      accounts: SmmSocialAccountSummary[];
    }>('/api/smm/accounts/import-existing', { method: 'POST', token });
  },
  syncSmmAccount(token: string, id: string) {
    return requestJson<{
      account: SmmSocialAccountSummary;
      ok: boolean;
      message: string;
    }>(`/api/smm/accounts/${id}/sync`, { method: 'POST', token });
  },
  syncAllSmmAccounts(token: string) {
    return requestJson<{
      total: number;
      succeeded: number;
      failed: number;
      accounts: SmmSocialAccountSummary[];
    }>('/api/smm/accounts/sync-all', { method: 'POST', token });
  },
  reconnectSmmAccount(
    token: string,
    id: string,
    payload: {
      label?: string;
      credentials: Record<string, string>;
      tokenExpiresAt?: string | null;
    }
  ) {
    return requestJson<{
      account: SmmSocialAccountSummary;
      ok: boolean;
      message: string;
    }>(`/api/smm/accounts/${id}/reconnect`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSmmAccount(
    token: string,
    id: string,
    payload: {
      label?: string;
      enabled?: boolean;
      isActive?: boolean;
      tokenExpiresAt?: string | null;
      settings?: Partial<SmmAccountSettings>;
    }
  ) {
    return requestJson<{ account: SmmSocialAccountSummary }>(`/api/smm/accounts/${id}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  deleteSmmAccount(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/accounts/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  getSmmComments(token: string) {
    return requestJson<{
      comments: SmmCommentRecord[];
      accounts: Array<{
        id: string;
        platform: SmmPlatformId;
        label: string;
        commentsSynced: boolean;
        enabled: boolean;
      }>;
      staffOptions: string[];
    }>('/api/smm/comments', { token });
  },
  replySmmComment(token: string, id: string, text: string) {
    return requestJson<{ ok: boolean; comment: SmmCommentRecord; externalReplyId?: string }>(
      `/api/smm/comments/${encodeURIComponent(id)}/reply`,
      { method: 'POST', token, body: JSON.stringify({ text }) }
    );
  },
  likeSmmComment(token: string, id: string) {
    return requestJson<{ ok: boolean; comment: SmmCommentRecord }>(
      `/api/smm/comments/${encodeURIComponent(id)}/like`,
      { method: 'POST', token }
    );
  },
  hideSmmComment(token: string, id: string, hidden: boolean) {
    return requestJson<{ ok: boolean; comment: SmmCommentRecord }>(
      `/api/smm/comments/${encodeURIComponent(id)}/hide`,
      { method: 'POST', token, body: JSON.stringify({ hidden }) }
    );
  },
  updateSmmComment(
    token: string,
    id: string,
    payload: { assignedTo?: string | null; addNote?: string; removeNoteId?: string }
  ) {
    return requestJson<{ comment: SmmCommentRecord }>(
      `/api/smm/comments/${encodeURIComponent(id)}`,
      { method: 'PATCH', token, body: JSON.stringify(payload) }
    );
  },
  deleteSmmComment(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/comments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
  },

  // --- PART 10: Team & Staff Management ---
  lookupSmmUsers(token: string, q = '') {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return requestJson<{
      users: Array<{
        id: string;
        email: string;
        displayName: string;
        role: string;
        approvalStatus: UserApprovalStatus;
      }>;
    }>(`/api/smm/users-lookup${qs}`, { token });
  },
  getSmmStaff(token: string) {
    return requestJson<{
      staff: TeamStaffRecord[];
      currentAccess: {
        workspaceOwnerId: string;
        actorRole: string;
        isOwnerOrAdmin: boolean;
        permissions: StaffPermissionKey[];
      };
    }>('/api/smm/staff', { token });
  },
  addSmmStaff(
    token: string,
    payload: {
      email?: string;
      userId?: string;
      staffRole: StaffRole;
      title?: string;
      permissions?: StaffPermissionKey[];
      assignedPlatforms?: SmmPlatformId[];
    }
  ) {
    return requestJson<{ staff: TeamStaffRecord }>('/api/smm/staff', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSmmStaff(
    token: string,
    id: string,
    payload: {
      staffRole?: StaffRole;
      title?: string | null;
      permissions?: StaffPermissionKey[];
      assignedPlatforms?: SmmPlatformId[];
      active?: boolean;
    }
  ) {
    return requestJson<{ staff: TeamStaffRecord }>(`/api/smm/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  removeSmmStaff(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
  },
  getSmmStaffPerformance(token: string) {
    return requestJson<{ performance: StaffPerformanceItem[] }>('/api/smm/staff-performance', {
      token,
    });
  },
  getSmmTasks(token: string) {
    return requestJson<{ tasks: TeamTaskRecord[] }>('/api/smm/tasks', { token });
  },
  createSmmTask(
    token: string,
    payload: {
      title: string;
      description?: string;
      taskType?: TeamTaskType;
      targetType?: string;
      targetId?: string;
      assignedToUserId?: string | null;
      assignedToName?: string | null;
      priority?: InboxPriority;
      dueAt?: string | null;
    }
  ) {
    return requestJson<{ task: TeamTaskRecord }>('/api/smm/tasks', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSmmTask(
    token: string,
    id: string,
    payload: {
      status?: TeamTaskStatus;
      priority?: InboxPriority;
      assignedToUserId?: string | null;
      assignedToName?: string | null;
      approvalStatus?: 'pending' | 'approved' | 'rejected';
      noteText?: string;
    }
  ) {
    return requestJson<{ task: TeamTaskRecord }>(`/api/smm/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  deleteSmmTask(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
  },

  // --- PART 11: Analytics & Reports ---
  getSmmAnalytics(token: string, range: AnalyticsRange, from?: string, to?: string) {
    const params = new URLSearchParams({ range });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return requestJson<{ report: AnalyticsReport }>(`/api/smm/analytics?${params.toString()}`, {
      token,
    });
  },

  // --- PART 12: AI Assistant ---
  runSmmAiAssist(
    token: string,
    payload: {
      task: SmmAiTaskType;
      prompt: string;
      platform?: string;
      tone?: string;
      targetLanguage?: string;
      context?: string;
    }
  ) {
    return requestJson<{ result: SmmAiResponse }>('/api/smm/ai/assist', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  generateSeoCaption(
    token: string,
    payload: {
      mode: SeoCaptionMode;
      instruction?: string;
      headline?: string;
      productDetails?: string;
      existingCaption?: string;
      platforms?: string[];
      language?: 'auto' | 'bn' | 'en' | 'banglish';
      tone?: string;
      ctaText?: string;
      linkUrl?: string;
      useWebSearch?: boolean;
    }
  ) {
    return requestJson<{ result: SeoCaptionResponse }>('/api/smm/ai/seo-caption', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },

  // --- PART 13: Automation & Workflow ---
  getSmmWorkflows(token: string) {
    return requestJson<{ workflows: AutomationWorkflowRecord[]; runs: AutomationRunRecord[] }>(
      '/api/smm/workflows',
      { token }
    );
  },
  createSmmWorkflow(
    token: string,
    payload: {
      name: string;
      description?: string;
      triggerType: WorkflowTriggerType;
      conditions?: AutomationWorkflowRecord['conditions'];
      actionType: WorkflowActionType;
      actionConfig?: AutomationWorkflowRecord['actionConfig'];
      enabled?: boolean;
    }
  ) {
    return requestJson<{ workflow: AutomationWorkflowRecord }>('/api/smm/workflows', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSmmWorkflow(
    token: string,
    id: string,
    payload: Partial<{
      name: string;
      description: string | null;
      enabled: boolean;
      conditions: AutomationWorkflowRecord['conditions'];
      actionConfig: AutomationWorkflowRecord['actionConfig'];
    }>
  ) {
    return requestJson<{ workflow: AutomationWorkflowRecord }>(
      `/api/smm/workflows/${encodeURIComponent(id)}`,
      { method: 'PATCH', token, body: JSON.stringify(payload) }
    );
  },
  deleteSmmWorkflow(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
  },
  evaluateSmmWorkflows(token: string) {
    return requestJson<{
      ok: boolean;
      checkedUsers: number;
      notificationsCreated: number;
      workflowsTriggered: number;
    }>('/api/smm/workflows/evaluate', { method: 'POST', token });
  },

  // --- PART 14: Notification Center ---
  getSmmNotifications(token: string) {
    return requestJson<{ notifications: NotificationRecord[]; unreadCount: number }>(
      '/api/smm/notifications',
      { token }
    );
  },
  markNotificationRead(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      token,
    });
  },
  markAllNotificationsRead(token: string) {
    return requestJson<{ ok: boolean }>('/api/smm/notifications/read-all', {
      method: 'POST',
      token,
    });
  },
  getNotificationPreferences(token: string) {
    return requestJson<{ preferences: NotificationPreferences }>(
      '/api/smm/notification-preferences',
      { token }
    );
  },
  updateNotificationPreferences(token: string, prefs: NotificationPreferences) {
    return requestJson<{ preferences: NotificationPreferences }>(
      '/api/smm/notification-preferences',
      { method: 'PUT', token, body: JSON.stringify(prefs) }
    );
  },

  // --- PART 15: Campaigns & Marketing ---
  getSmmCampaigns(token: string) {
    return requestJson<{
      campaigns: CampaignRecord[];
      performance: CampaignPerformanceSummary[];
    }>('/api/smm/campaigns', { token });
  },
  createSmmCampaign(
    token: string,
    payload: {
      name: string;
      description?: string;
      status?: CampaignStatus;
      startDate?: string | null;
      endDate?: string | null;
      platforms?: SmmPlatformId[];
      postIds?: string[];
      hashtags?: string[];
      notes?: string;
    }
  ) {
    return requestJson<{ campaign: CampaignRecord }>('/api/smm/campaigns', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  updateSmmCampaign(
    token: string,
    id: string,
    payload: Partial<{
      name: string;
      description: string | null;
      status: CampaignStatus;
      startDate: string | null;
      endDate: string | null;
      platforms: SmmPlatformId[];
      postIds: string[];
      hashtags: string[];
      notes: string;
    }>
  ) {
    return requestJson<{ campaign: CampaignRecord }>(
      `/api/smm/campaigns/${encodeURIComponent(id)}`,
      { method: 'PATCH', token, body: JSON.stringify(payload) }
    );
  },
  deleteSmmCampaign(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/smm/campaigns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    });
  },
  addCampaignTrackingLink(
    token: string,
    campaignId: string,
    payload: {
      label: string;
      baseUrl: string;
      utmSource: string;
      utmMedium: string;
      utmCampaign: string;
      utmContent?: string;
      utmTerm?: string;
    }
  ) {
    return requestJson<{ campaign: CampaignRecord; link: CampaignTrackingLink }>(
      `/api/smm/campaigns/${encodeURIComponent(campaignId)}/links`,
      { method: 'POST', token, body: JSON.stringify(payload) }
    );
  },
  recordCampaignEvent(
    token: string,
    campaignId: string,
    payload: { linkId?: string; conversion?: boolean }
  ) {
    return requestJson<{ campaign: CampaignRecord }>(
      `/api/smm/campaigns/${encodeURIComponent(campaignId)}/track-click`,
      { method: 'POST', token, body: JSON.stringify(payload) }
    );
  },

  // --- PART 16: Security & System Settings ---
  getSecurityOverview(token: string) {
    return requestJson<{ overview: SecurityOverviewSnapshot }>('/api/smm/settings/overview', {
      token,
    });
  },
  updateWorkspaceSettings(
    token: string,
    payload: Partial<{
      timezone: string;
      language: 'en' | 'bn';
      theme: 'light' | 'dark';
      dataRetentionDays: number;
      savedFilters: SavedFilterPreset[];
    }>
  ) {
    return requestJson<{ settings: WorkspaceSettingsRecord }>('/api/smm/settings', {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
  retryFailedCustomPost(token: string, postId: string) {
    return requestJson<{ ok: boolean; post: CustomPostRecord | null }>(
      `/api/smm/settings/retry-post/${encodeURIComponent(postId)}`,
      { method: 'POST', token }
    );
  },
  async downloadWorkspaceBackup(token: string): Promise<void> {
    const res = await fetch('/api/smm/settings/backup', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(data.error || 'Backup export failed.', res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `postpulse-smm-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  getChatAgentConfig(token: string) {
    return requestJson<{
      config: ChatAgentConfig;
      products: ChatAgentProduct[];
      facebookSources: Array<{
        sourceKey: string;
        origin: 'connection' | 'inbox_channel' | 'smm_account';
        label: string;
        pageId: string;
      }>;
      capturedOrders: Array<
        CrmOrderRecord & {
          customerName: string;
          customerPhone: string | null;
          platform: string;
          isAiOrder: boolean;
        }
      >;
    }>('/api/smm/chat-agent/config', { token });
  },
  saveChatAgentConfig(token: string, payload: Partial<ChatAgentConfig>) {
    return requestJson<{ config: ChatAgentConfig }>('/api/smm/chat-agent/config', {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    });
  },
  createChatAgentProducts(
    token: string,
    products: Array<Partial<ChatAgentProduct> & { name: string }>
  ) {
    return requestJson<{ product?: ChatAgentProduct; products: ChatAgentProduct[] }>(
      '/api/smm/chat-agent/products',
      {
        method: 'POST',
        token,
        body: JSON.stringify(products.length === 1 ? products[0] : { products }),
      }
    );
  },
  updateChatAgentProduct(token: string, id: string, payload: Partial<ChatAgentProduct>) {
    return requestJson<{ product: ChatAgentProduct }>(
      `/api/smm/chat-agent/products/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
  deleteChatAgentProduct(token: string, id: string) {
    return requestJson<{ ok: boolean }>(
      `/api/smm/chat-agent/products/${encodeURIComponent(id)}`,
      { method: 'DELETE', token }
    );
  },
  crawlChatAgentUrl(token: string, url: string) {
    return requestJson<{
      sourceUrl: string;
      storeName: string;
      deliveryInfo: string;
      notice?: string;
      products: Array<{
        name: string;
        price: number | null;
        currency: string;
        colors: string[];
        description: string;
        details: string;
        stockStatus: 'in_stock' | 'out_of_stock' | 'preorder';
        imageUrl: string | null;
        productUrl: string | null;
        sourceUrl: string;
      }>;
    }>('/api/smm/chat-agent/crawl-url', {
      method: 'POST',
      token,
      body: JSON.stringify({ url }),
    });
  },
  importChatAgentFacebook(token: string, sourceKey: string) {
    return requestJson<{
      sourceUrl: string;
      storeName: string;
      deliveryInfo: string;
      products: Array<{
        name: string;
        price: number | null;
        currency: string;
        colors: string[];
        description: string;
        details: string;
        stockStatus: 'in_stock' | 'out_of_stock' | 'preorder';
        imageUrl: string | null;
        productUrl: string | null;
        sourceUrl: string;
      }>;
    }>('/api/smm/chat-agent/import-facebook', {
      method: 'POST',
      token,
      body: JSON.stringify({ sourceKey }),
    });
  },
  testChatAgent(
    token: string,
    payload: {
      messages: Array<{ role: 'customer' | 'agent'; text: string }>;
      customerName?: string;
      saveOrderToCrm?: boolean;
    }
  ) {
    return requestJson<{ result: ChatAgentReplyResult }>('/api/smm/chat-agent/test-chat', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },
  runInboxAiAgentReply(
    token: string,
    conversationId: string,
    payload: { sendNow?: boolean; saveOrderIfConfirmed?: boolean } = {}
  ) {
    return requestJson<{ result: ChatAgentReplyResult; sentMessage: InboxMessage | null }>(
      `/api/inbox/conversations/${encodeURIComponent(conversationId)}/ai-agent-reply`,
      {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }
    );
  },
};

export function safeExternalHref(rawUri: string): string | null {
  try {
    const parsed = new URL(rawUri);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

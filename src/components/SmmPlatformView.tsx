import React from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  CalendarDays,
  Contact2,
  Images,
  Inbox,
  LayoutDashboard,
  Megaphone,
  MessageSquareReply,
  MessageSquareText,
  PenSquare,
  ShieldCheck,
  Sparkles,
  Users,
  UsersRound,
  Workflow,
} from 'lucide-react';
import type { ConnectionSummary } from '../types';
import { CustomPostsView } from './CustomPostsView';
import { MediaLibraryView } from './MediaLibraryView';
import { SmmAccountsView } from './SmmAccountsView';
import { SmmAiAssistantView } from './SmmAiAssistantView';
import { SmmAnalyticsView } from './SmmAnalyticsView';
import { SmmCalendarView } from './SmmCalendarView';
import { SmmCampaignsView } from './SmmCampaignsView';
import { SmmChatAgentView } from './SmmChatAgentView';
import { SmmCommentsView } from './SmmCommentsView';
import { SmmCrmView } from './SmmCrmView';
import { SmmDashboardView } from './SmmDashboardView';
import { SmmNotificationsView } from './SmmNotificationsView';
import { SmmQuickRepliesView } from './SmmQuickRepliesView';
import { SmmSecuritySettingsView } from './SmmSecuritySettingsView';
import { SmmTeamView } from './SmmTeamView';
import { SmmWorkflowsView } from './SmmWorkflowsView';
import { UnifiedInboxView } from './UnifiedInboxView';

export type SmmTabId =
  | 'dashboard'
  | 'accounts'
  | 'custom-posts'
  | 'calendar'
  | 'media'
  | 'inbox'
  | 'ai-agent'
  | 'comments'
  | 'crm'
  | 'quick-replies'
  | 'team'
  | 'analytics'
  | 'ai-assistant'
  | 'workflows'
  | 'notifications'
  | 'campaigns'
  | 'settings';

interface SmmPlatformViewProps {
  token: string;
  connections: ConnectionSummary[];
  activeTab: SmmTabId;
  inboxUnreadCount: number;
  notificationUnreadCount?: number;
  theme?: 'light' | 'dark';
  language?: 'en' | 'bn';
  onTabChange: (tab: SmmTabId) => void;
  onUnreadCountChange: (count: number) => void;
  onNotificationUnreadChange?: (count: number) => void;
  onThemeChange?: (next: 'light' | 'dark') => void;
  onLanguageChange?: (next: 'en' | 'bn') => void;
  onGoToConnections: () => void;
}

export type SmmTabGroup = 'Overview' | 'Publishing' | 'Engagement' | 'Growth & AI' | 'Workspace';

export const SMM_TABS: {
  id: SmmTabId;
  label: string;
  description: string;
  group: SmmTabGroup;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'dashboard',
    label: 'Social Dashboard',
    description: 'Real-time overview across accounts, messages, comments & posts',
    group: 'Overview',
    icon: LayoutDashboard,
  },
  {
    id: 'accounts',
    label: 'Social Accounts',
    description: 'Official API account management, health & token alerts',
    group: 'Overview',
    icon: Users,
  },
  {
    id: 'custom-posts',
    label: 'Custom Posts',
    description: 'Manual captions, images/videos & targeted Page publishing',
    group: 'Publishing',
    icon: PenSquare,
  },
  {
    id: 'calendar',
    label: 'Content Calendar',
    description: 'Monthly, weekly & daily scheduler, queue & Cloudflare Cron',
    group: 'Publishing',
    icon: CalendarDays,
  },
  {
    id: 'media',
    label: 'Media Library',
    description: 'Metadata-only asset library with external HTTPS URLs, folders & usage tracking',
    group: 'Publishing',
    icon: Images,
  },
  {
    id: 'inbox',
    label: 'Unified Inbox',
    description: 'All connected social media messages in one place',
    group: 'Engagement',
    icon: Inbox,
  },
  {
    id: 'ai-agent',
    label: 'AI Chat Agent',
    description: 'Train your own sales agent with products, website or Facebook Page & auto-confirm orders',
    group: 'Engagement',
    icon: Bot,
  },
  {
    id: 'comments',
    label: 'Comments',
    description: 'Manage Facebook, Instagram, YouTube & TikTok comments via Official API',
    group: 'Engagement',
    icon: MessageSquareText,
  },
  {
    id: 'crm',
    label: 'Social CRM',
    description: 'Customer profiles, order tracking, notes, follow-ups & conversation history',
    group: 'Engagement',
    icon: Contact2,
  },
  {
    id: 'quick-replies',
    label: 'Quick Replies',
    description: 'Manual reply templates with categories, favorites & variables',
    group: 'Engagement',
    icon: MessageSquareReply,
  },
  {
    id: 'analytics',
    label: 'Analytics & Reports',
    description: 'Verified real metrics, trends & CSV / Excel / PDF exports',
    group: 'Growth & AI',
    icon: BarChart3,
  },
  {
    id: 'ai-assistant',
    label: 'AI Assistant',
    description: 'Draft captions, hashtags, reply suggestions & analysis (review required)',
    group: 'Growth & AI',
    icon: Sparkles,
  },
  {
    id: 'campaigns',
    label: 'Campaigns & UTM',
    description: 'Organic campaigns, assigned posts, hashtags & UTM tracking links',
    group: 'Growth & AI',
    icon: Megaphone,
  },
  {
    id: 'workflows',
    label: 'Workflows',
    description: 'Safe alert routing, reminders, assignments & automation history',
    group: 'Growth & AI',
    icon: Workflow,
  },
  {
    id: 'team',
    label: 'Team & Staff',
    description: 'RBAC staff assignments, post approvals, tasks & performance',
    group: 'Workspace',
    icon: UsersRound,
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Deduplicated operational alerts & notification preferences',
    group: 'Workspace',
    icon: Bell,
  },
  {
    id: 'settings',
    label: 'Security & Settings',
    description: 'D1/API status, audit logs, backup export, timezone, language & theme',
    group: 'Workspace',
    icon: ShieldCheck,
  },
];

export function SmmPlatformView({
  token,
  connections,
  activeTab,
  theme = 'light',
  language = 'en',
  onTabChange,
  onUnreadCountChange,
  onNotificationUnreadChange,
  onThemeChange,
  onLanguageChange,
  onGoToConnections,
}: SmmPlatformViewProps) {
  const activeMeta = SMM_TABS.find((t) => t.id === activeTab) ?? SMM_TABS[0];
  const ActiveIcon = activeMeta.icon;

  return (
    <div className="space-y-6">
      {/* Active SMM Page Header (sub-navigation lives in the left sidebar) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-1">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <ActiveIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-900 font-display leading-tight">
              {activeMeta.label}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed sm:truncate">{activeMeta.description}</p>
          </div>
        </div>
      </div>

      {/* Active SMM Module */}
      {activeTab === 'dashboard' && (
        <SmmDashboardView
          token={token}
          onGoToAccounts={() => onTabChange('accounts')}
          onGoToCustomPosts={() => onTabChange('custom-posts')}
          onGoToInbox={() => onTabChange('inbox')}
          onNavigateTab={(tab) => {
            if (SMM_TABS.some((t) => t.id === tab)) {
              onTabChange(tab as SmmTabId);
            }
          }}
        />
      )}

      {activeTab === 'accounts' && <SmmAccountsView token={token} />}

      {activeTab === 'custom-posts' && (
        <CustomPostsView
          token={token}
          connections={connections}
          onGoToConnections={onGoToConnections}
        />
      )}

      {activeTab === 'calendar' && (
        <SmmCalendarView
          token={token}
          connections={connections}
          onGoToComposer={() => onTabChange('custom-posts')}
        />
      )}

      {activeTab === 'media' && <MediaLibraryView token={token} />}

      {activeTab === 'inbox' && (
        <UnifiedInboxView
          token={token}
          onUnreadCountChange={onUnreadCountChange}
        />
      )}

      {activeTab === 'ai-agent' && (
        <SmmChatAgentView
          token={token}
          onNavigateTab={(tab) => {
            if (SMM_TABS.some((t) => t.id === tab)) {
              onTabChange(tab as SmmTabId);
            }
          }}
        />
      )}

      {activeTab === 'comments' && <SmmCommentsView token={token} />}

      {activeTab === 'crm' && <SmmCrmView token={token} />}

      {activeTab === 'quick-replies' && (
        <SmmQuickRepliesView token={token} language={language} />
      )}

      {activeTab === 'team' && <SmmTeamView token={token} />}

      {activeTab === 'analytics' && <SmmAnalyticsView token={token} />}

      {activeTab === 'ai-assistant' && (
        <SmmAiAssistantView
          token={token}
          onNavigateTab={(tab) => {
            if (SMM_TABS.some((t) => t.id === tab)) {
              onTabChange(tab as SmmTabId);
            }
          }}
        />
      )}

      {activeTab === 'workflows' && <SmmWorkflowsView token={token} />}

      {activeTab === 'notifications' && (
        <SmmNotificationsView
          token={token}
          onUnreadChange={onNotificationUnreadChange}
          onNavigateTab={(tab) => {
            if (SMM_TABS.some((t) => t.id === tab)) {
              onTabChange(tab as SmmTabId);
            }
          }}
        />
      )}

      {activeTab === 'campaigns' && <SmmCampaignsView token={token} />}

      {activeTab === 'settings' && (
        <SmmSecuritySettingsView
          token={token}
          theme={theme}
          language={language}
          onThemeChange={onThemeChange ?? (() => {})}
          onLanguageChange={onLanguageChange ?? (() => {})}
        />
      )}
    </div>
  );
}

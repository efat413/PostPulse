import React from 'react';
import {
  CalendarDays,
  Contact2,
  Images,
  Inbox,
  LayoutDashboard,
  MessageSquareText,
  PenSquare,
  Users,
} from 'lucide-react';
import type { ConnectionSummary } from '../types';
import { CustomPostsView } from './CustomPostsView';
import { MediaLibraryView } from './MediaLibraryView';
import { SmmAccountsView } from './SmmAccountsView';
import { SmmCalendarView } from './SmmCalendarView';
import { SmmCommentsView } from './SmmCommentsView';
import { SmmCrmView } from './SmmCrmView';
import { SmmDashboardView } from './SmmDashboardView';
import { UnifiedInboxView } from './UnifiedInboxView';

export type SmmTabId =
  | 'dashboard'
  | 'accounts'
  | 'custom-posts'
  | 'calendar'
  | 'media'
  | 'inbox'
  | 'comments'
  | 'crm';

interface SmmPlatformViewProps {
  token: string;
  connections: ConnectionSummary[];
  activeTab: SmmTabId;
  inboxUnreadCount: number;
  onTabChange: (tab: SmmTabId) => void;
  onUnreadCountChange: (count: number) => void;
  onGoToConnections: () => void;
}

export const SMM_TABS: {
  id: SmmTabId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'dashboard',
    label: 'Social Dashboard',
    description: 'Real-time overview across accounts, messages, comments & posts',
    icon: LayoutDashboard,
  },
  {
    id: 'accounts',
    label: 'Social Accounts',
    description: 'Official API account management, health & token alerts',
    icon: Users,
  },
  {
    id: 'custom-posts',
    label: 'Custom Posts',
    description: 'Manual captions, images/videos & targeted Page publishing',
    icon: PenSquare,
  },
  {
    id: 'calendar',
    label: 'Content Calendar',
    description: 'Monthly, weekly & daily scheduler, queue & Cloudflare Cron',
    icon: CalendarDays,
  },
  {
    id: 'media',
    label: 'Media Library',
    description: 'Metadata-only asset library with external HTTPS URLs, folders & usage tracking',
    icon: Images,
  },
  {
    id: 'inbox',
    label: 'Unified Inbox',
    description: 'All connected social media messages in one place',
    icon: Inbox,
  },
  {
    id: 'comments',
    label: 'Comments',
    description: 'Manage Facebook, Instagram, YouTube & TikTok comments via Official API',
    icon: MessageSquareText,
  },
  {
    id: 'crm',
    label: 'Social CRM',
    description: 'Customer profiles, order tracking, notes, follow-ups & conversation history',
    icon: Contact2,
  },
];

export function SmmPlatformView({
  token,
  connections,
  activeTab,
  onTabChange,
  onUnreadCountChange,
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
            <h1 className="text-lg font-semibold text-slate-900 font-display truncate">
              {activeMeta.label}
            </h1>
            <p className="text-xs text-slate-500 truncate">{activeMeta.description}</p>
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

      {activeTab === 'comments' && <SmmCommentsView token={token} />}

      {activeTab === 'crm' && <SmmCrmView token={token} />}
    </div>
  );
}

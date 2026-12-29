import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Inbox,
  KeyRound,
  MailOpen,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Webhook,
  Wifi,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import {
  INBOX_PLATFORMS,
  INBOX_PLATFORM_META,
  type InboxChannelPingResult,
  type InboxConversation,
  type InboxMessage,
  type InboxOverview,
  type InboxPlatform,
  type InboxSupportedPlatform,
  type MessagingChannelSummary,
} from '../types';
import { PlatformIcon } from './PlatformIcon';

function InboxPlatformBadge({
  platform,
  className = 'w-4 h-4',
}: {
  platform: InboxPlatform;
  className?: string;
}) {
  if (platform === 'facebook' || platform === 'instagram' || platform === 'telegram') {
    return <PlatformIcon platform={platform} className={className} />;
  }
  if (platform === 'whatsapp') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 21l4.8-1.2A8.8 8.8 0 1 0 12 3.2Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M9.4 8.7c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.4-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.8 4.4 3.8 2.2.8 2.6.7 3.1.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.5-.3l-1.5-.7c-.2-.1-.4-.1-.6.1-.2.3-.7.9-.9 1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.1-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5 0-.2 0-.4-.1-.5l-.7-1.6Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 4v9.2a3.8 3.8 0 1 1-3-3.7v2.3a1.6 1.6 0 1 0 1 1.5V4h2c.4 1.9 1.9 3.4 3.8 3.8v2.1a6.4 6.4 0 0 1-3.8-1.4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const PLATFORM_TINT: Record<InboxPlatform, string> = {
  whatsapp: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  facebook: 'bg-blue-50 text-blue-700 border-blue-200',
  instagram: 'bg-pink-50 text-pink-700 border-pink-200',
  telegram: 'bg-sky-50 text-sky-700 border-sky-200',
  tiktok: 'bg-slate-100 text-slate-600 border-slate-200',
};

type InboxTab = 'messages' | 'channels';
type StatusFilter = 'all' | 'open' | 'unread' | 'resolved';

interface UnifiedInboxViewProps {
  token: string;
  onUnreadCountChange?: (count: number) => void;
}

export function UnifiedInboxView({ token, onUnreadCountChange }: UnifiedInboxViewProps) {
  const [activeTab, setActiveTab] = useState<InboxTab>('messages');
  const [overview, setOverview] = useState<InboxOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [platformFilter, setPlatformFilter] = useState<'all' | InboxSupportedPlatform>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [convActionBusy, setConvActionBusy] = useState(false);

  // Channels form state
  const [newPlatform, setNewPlatform] = useState<InboxSupportedPlatform>('whatsapp');
  const [newLabel, setNewLabel] = useState('');
  const [newCredentials, setNewCredentials] = useState<Record<string, string>>({});
  const [savingChannel, setSavingChannel] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [channelBusyId, setChannelBusyId] = useState<string | null>(null);
  const [pingResults, setPingResults] = useState<Record<string, InboxChannelPingResult>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Simulate test message state
  const [testPlatform, setTestPlatform] = useState<InboxSupportedPlatform>('whatsapp');
  const [testSender, setTestSender] = useState('Tariq Ahmed');
  const [testText, setTestText] = useState(
    'Assalamu Alaikum! Is this product available for delivery today?'
  );
  const [sendingTest, setSendingTest] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await api.getInboxOverview(token);
        setOverview(data);
        onUnreadCountChange?.(data.totalUnread);
        setError(null);
        setSelectedConvId((prev) => {
          if (prev && data.conversations.some((c) => c.id === prev)) return prev;
          return data.conversations[0]?.id ?? null;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load inbox dashboard.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, onUnreadCountChange]
  );

  useEffect(() => {
    void loadOverview(false);
    const interval = window.setInterval(() => {
      void loadOverview(true);
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [loadOverview]);

  const loadMessages = useCallback(
    async (convId: string, clearUnread = false) => {
      setMessagesLoading(true);
      try {
        const res = await api.getInboxMessages(token, convId);
        setMessages(res.messages);
        if (clearUnread) {
          await api.updateInboxConversation(token, convId, { unreadCount: 0 }).catch(() => {});
          setOverview((prev) => {
            if (!prev) return prev;
            const conversations = prev.conversations.map((c) =>
              c.id === convId ? { ...c, unreadCount: 0 } : c
            );
            const totalUnread = conversations.reduce((s, c) => s + (c.unreadCount || 0), 0);
            onUnreadCountChange?.(totalUnread);
            return { ...prev, conversations, totalUnread };
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load messages.');
      } finally {
        setMessagesLoading(false);
      }
    },
    [token, onUnreadCountChange]
  );

  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      return;
    }
    const conv = overview?.conversations.find((c) => c.id === selectedConvId);
    void loadMessages(selectedConvId, Boolean(conv && conv.unreadCount > 0));
  }, [selectedConvId, loadMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedConvId]);

  const filteredConversations = useMemo(() => {
    const list = overview?.conversations ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((c) => {
      if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
      if (statusFilter === 'open' && c.status !== 'open') return false;
      if (statusFilter === 'resolved' && c.status !== 'resolved') return false;
      if (statusFilter === 'unread' && (c.unreadCount || 0) === 0) return false;
      if (q) {
        const hay = `${c.senderName} ${c.senderHandle ?? ''} ${c.lastMessageText} ${c.channelLabel ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview?.conversations, platformFilter, statusFilter, searchQuery]);

  const activeConversation: InboxConversation | null = useMemo(() => {
    if (!selectedConvId) return null;
    return overview?.conversations.find((c) => c.id === selectedConvId) ?? null;
  }, [overview?.conversations, selectedConvId]);

  async function handleSendReply(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!activeConversation || !replyText.trim() || sendingReply) return;
    setSendingReply(true);
    setError(null);
    try {
      const res = await api.replyInboxConversation(token, activeConversation.id, replyText.trim());
      setMessages((prev) => [...prev, res.message]);
      setReplyText('');
      if (!res.ok && res.message.errorMessage) {
        setNotice(`Reply saved with delivery issue: ${res.message.errorMessage}`);
      }
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  async function handleToggleConversationStatus() {
    if (!activeConversation || convActionBusy) return;
    setConvActionBusy(true);
    try {
      const nextStatus = activeConversation.status === 'open' ? 'resolved' : 'open';
      await api.updateInboxConversation(token, activeConversation.id, { status: nextStatus });
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update conversation.');
    } finally {
      setConvActionBusy(false);
    }
  }

  async function handleMarkUnread() {
    if (!activeConversation || convActionBusy) return;
    setConvActionBusy(true);
    try {
      await api.updateInboxConversation(token, activeConversation.id, { unreadCount: 1 });
      await loadOverview(true);
      setNotice('Conversation marked as unread.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark unread.');
    } finally {
      setConvActionBusy(false);
    }
  }

  async function handleDeleteConversation() {
    if (!activeConversation || convActionBusy) return;
    setConvActionBusy(true);
    try {
      await api.deleteInboxConversation(token, activeConversation.id);
      setSelectedConvId(null);
      setMobileThreadOpen(false);
      await loadOverview(true);
      setNotice('Conversation deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete conversation.');
    } finally {
      setConvActionBusy(false);
    }
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    setSavingChannel(true);
    setError(null);
    setNotice(null);
    try {
      await api.createInboxChannel(token, {
        platform: newPlatform,
        label: newLabel.trim() || `${INBOX_PLATFORM_META[newPlatform].shortName} Inbox`,
        credentials: newCredentials,
      });
      setNewLabel('');
      setNewCredentials({});
      setShowAddForm(false);
      setNotice(`${INBOX_PLATFORM_META[newPlatform].name} connected to your Inbox dashboard.`);
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save messaging channel.');
    } finally {
      setSavingChannel(false);
    }
  }

  async function handlePingChannel(ch: MessagingChannelSummary) {
    setChannelBusyId(ch.id);
    setError(null);
    try {
      const res = await api.pingInboxChannel(token, ch.id);
      setPingResults((prev) => ({ ...prev, [ch.id]: res.result }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Channel ping failed.');
    } finally {
      setChannelBusyId(null);
    }
  }

  async function handleToggleChannel(ch: MessagingChannelSummary) {
    setChannelBusyId(ch.id);
    try {
      await api.toggleInboxChannel(token, ch.id, !ch.enabled);
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle channel.');
    } finally {
      setChannelBusyId(null);
    }
  }

  async function handleDeleteChannel(ch: MessagingChannelSummary) {
    setChannelBusyId(ch.id);
    try {
      await api.deleteInboxChannel(token, ch.id);
      await loadOverview(true);
      setNotice(`Removed ${ch.label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove channel.');
    } finally {
      setChannelBusyId(null);
    }
  }

  async function handleTelegramSync(ch: MessagingChannelSummary) {
    setChannelBusyId(ch.id);
    setError(null);
    try {
      const res = await api.syncTelegramInbox(token, ch.id);
      await loadOverview(true);
      setNotice(
        res.added > 0
          ? `Synced ${res.added} new Telegram message(s) into your Inbox.`
          : `Telegram checked (${res.fetched} recent updates, no new messages).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Telegram sync failed.');
    } finally {
      setChannelBusyId(null);
    }
  }

  async function handleTelegramRegisterWebhook(ch: MessagingChannelSummary) {
    setChannelBusyId(ch.id);
    setError(null);
    try {
      const res = await api.setTelegramInboxWebhook(token, ch.id);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register Telegram webhook.');
    } finally {
      setChannelBusyId(null);
    }
  }

  async function handleSimulateMessage(e: React.FormEvent) {
    e.preventDefault();
    setSendingTest(true);
    setError(null);
    try {
      const res = await api.simulateInboxTestMessage(token, {
        platform: testPlatform,
        senderName: testSender.trim() || 'Sample Customer',
        text: testText.trim() || 'Hello! I have a question about your service.',
      });
      await loadOverview(true);
      setSelectedConvId(res.conversationId);
      setActiveTab('messages');
      setMobileThreadOpen(true);
      setNotice('Test message added to your Inbox.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to simulate message.');
    } finally {
      setSendingTest(false);
    }
  }

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setNotice(`Copy manually: ${value}`);
    }
  }

  const totalConversations = overview?.conversations.length ?? 0;
  const totalUnread = overview?.totalUnread ?? 0;
  const openCount = overview?.openCount ?? 0;
  const enabledChannelsCount = (overview?.channels ?? []).filter((c) => c.enabled).length;

  return (
    <div className="space-y-6">
      {/* Separate Messaging Control Dashboard Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Inbox className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              Unified Messaging Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Separate control center for WhatsApp, Facebook Messenger, Instagram DMs, and Telegram Bot conversations.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="inline-flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'messages'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Messages</span>
              {totalUnread > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] leading-none rounded bg-blue-600 text-white font-mono tabular-nums">
                  {totalUnread}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('channels')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'channels'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Channels &amp; Webhooks</span>
            </button>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOverview(true)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 4-Column Messaging KPI Strip */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Total Conversations</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalConversations}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Unread Messages</div>
          <div className="mt-1.5 text-2xl font-semibold text-blue-600 font-mono tabular-nums">
            {totalUnread}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Open Threads</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {openCount}
          </div>
        </div>
        <div className="bg-white p-4 sm:p-5 min-w-0">
          <div className="text-xs font-medium text-slate-500">Active Channels</div>
          <div className="mt-1.5 text-2xl font-semibold text-emerald-600 font-mono tabular-nums">
            {enabledChannelsCount} / {INBOX_PLATFORMS.length}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="break-words">{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'messages' ? (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setPlatformFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  platformFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                All Channels
              </button>
              {INBOX_PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatformFilter(p)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1.5 ${
                    platformFilter === p
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <InboxPlatformBadge platform={p} className="w-3.5 h-3.5" />
                  <span>{INBOX_PLATFORM_META[p].shortName}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Filter by conversation status"
              >
                <option value="all">All Status</option>
                <option value="open">Open Only</option>
                <option value="unread">Unread Only</option>
                <option value="resolved">Resolved</option>
              </select>

              <div className="relative flex-1 sm:w-56 min-w-[160px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search sender or text..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Split-Pane Inbox */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
            {/* Conversation List */}
            <div
              className={`lg:col-span-4 border-r border-slate-200 flex flex-col max-h-[640px] ${
                mobileThreadOpen ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Conversations ({filteredConversations.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('channels');
                    setShowAddForm(true);
                  }}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {loading && !overview ? (
                  <div className="p-8 text-center text-xs text-slate-500">Loading inbox...</div>
                ) : filteredConversations.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div className="text-sm font-medium text-slate-800">No conversations yet</div>
                    <p className="text-xs text-slate-500 max-w-[240px] mx-auto">
                      Connect a messaging channel or send a sample test message to try the dashboard right away.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('channels')}
                      className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>Open Channels &amp; Webhooks</span>
                    </button>
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = conv.id === selectedConvId;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => {
                          setSelectedConvId(conv.id);
                          setMobileThreadOpen(true);
                        }}
                        className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                          isSelected
                            ? 'bg-blue-50/80 border-l-2 border-l-blue-600'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                            PLATFORM_TINT[conv.platform]
                          }`}
                        >
                          <InboxPlatformBadge platform={conv.platform} className="w-4 h-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {conv.senderName}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                              {formatShortTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {conv.lastMessageText}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  conv.status === 'open' ? 'bg-emerald-500' : 'bg-slate-300'
                                }`}
                              />
                              <span className="truncate">
                                {INBOX_PLATFORM_META[conv.platform].shortName}
                                {conv.channelLabel ? ` · ${conv.channelLabel}` : ''}
                              </span>
                            </div>
                            {conv.unreadCount > 0 && (
                              <span className="px-1.5 py-0.5 text-[10px] leading-none font-semibold bg-blue-600 text-white rounded font-mono tabular-nums shrink-0">
                                {conv.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Active Conversation Thread */}
            <div
              className={`lg:col-span-8 flex flex-col max-h-[640px] ${
                mobileThreadOpen ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {!activeConversation ? (
                <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
                  <Inbox className="w-8 h-8 text-slate-300" />
                  <div className="text-sm font-medium text-slate-700">
                    Select a conversation to view and reply
                  </div>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Incoming messages from WhatsApp, Facebook, Instagram, and Telegram appear here in one unified thread.
                  </p>
                </div>
              ) : (
                <>
                  {/* Thread Header */}
                  <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileThreadOpen(false)}
                        className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        aria-label="Back to conversations"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <div
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                          PLATFORM_TINT[activeConversation.platform]
                        }`}
                      >
                        <InboxPlatformBadge
                          platform={activeConversation.platform}
                          className="w-4 h-4"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {activeConversation.senderName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {INBOX_PLATFORM_META[activeConversation.platform].name}
                          {activeConversation.senderHandle
                            ? ` · ${activeConversation.senderHandle}`
                            : ''}
                          {activeConversation.channelLabel
                            ? ` · ${activeConversation.channelLabel}`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() => void handleToggleConversationStatus()}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1 ${
                          activeConversation.status === 'open'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{activeConversation.status === 'open' ? 'Resolve' : 'Reopen'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() => void handleMarkUnread()}
                        title="Mark unread"
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200"
                      >
                        <MailOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() => void handleDeleteConversation()}
                        title="Delete conversation"
                        className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg border border-slate-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Message Timeline */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
                    {messagesLoading ? (
                      <div className="py-10 text-center text-xs text-slate-500">
                        Loading messages...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">
                        No messages recorded in this thread yet.
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isOut = msg.direction === 'outbound';
                        return (
                          <div
                            key={msg.id}
                            className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`max-w-[82%] sm:max-w-[70%] rounded-xl px-3.5 py-2.5 text-sm shadow-xs border ${
                                isOut
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-900 border-slate-200'
                              }`}
                            >
                              <div className="whitespace-pre-wrap break-words">{msg.text}</div>
                              <div
                                className={`mt-1.5 flex items-center justify-end gap-1.5 text-[10px] font-mono tabular-nums ${
                                  isOut ? 'text-blue-100' : 'text-slate-400'
                                }`}
                              >
                                <span>{formatShortTime(msg.createdAt)}</span>
                                {isOut && (
                                  <span
                                    className={
                                      msg.deliveryStatus === 'failed'
                                        ? 'text-amber-200 font-semibold'
                                        : ''
                                    }
                                  >
                                    {msg.deliveryStatus === 'sent' ? '· Sent' : '· Not delivered'}
                                  </span>
                                )}
                              </div>
                              {isOut && msg.deliveryStatus === 'failed' && msg.errorMessage && (
                                <div className="mt-1.5 pt-1.5 border-t border-blue-500/40 text-[11px] text-amber-100 break-words">
                                  {msg.errorMessage}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Reply Composer */}
                  <form
                    onSubmit={(e) => void handleSendReply(e)}
                    className="p-3 bg-white border-t border-slate-200 flex items-end gap-2.5"
                  >
                    <textarea
                      rows={2}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendReply();
                        }
                      }}
                      placeholder={`Reply to ${activeConversation.senderName} via ${INBOX_PLATFORM_META[activeConversation.platform].shortName}... (Enter to send)`}
                      className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="px-4 py-2.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sendingReply ? 'Sending...' : 'Send'}</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Webhook Endpoints & Verification Status */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Webhook className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-900">Webhook Endpoints &amp; Security</h2>
              </div>
              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                <span
                  className={`px-2 py-0.5 rounded border font-medium ${
                    overview?.metaAppSecretConfigured
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                  }`}
                >
                  META_APP_SECRET: {overview?.metaAppSecretConfigured ? 'Configured' : 'Optional'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-medium ${
                    overview?.metaVerifyTokenEnvConfigured
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  Env Verify Token:{' '}
                  {overview?.metaVerifyTokenEnvConfigured ? 'Set' : 'Per-Channel'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">
                  Meta Webhook URL (WhatsApp · Facebook · Instagram)
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-1.5 truncate">
                    {overview?.metaWebhookUrl || '/api/webhooks/meta'}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy('meta', overview?.metaWebhookUrl || '/api/webhooks/meta')
                    }
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-100 inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'meta' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'meta' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">
                  Telegram Bot Webhook Base URL
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-1.5 truncate">
                    {overview?.telegramWebhookBaseUrl || '/api/webhooks/telegram/'}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        'tg',
                        overview?.telegramWebhookBaseUrl || '/api/webhooks/telegram/'
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded hover:bg-slate-100 inline-flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === 'tg' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'tg' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                All messaging tokens are encrypted on the server and webhook verify tokens are stored hashed.
              </span>
            </p>
          </div>

          {/* Add Messaging Channel */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Messaging Channels</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Connect business messaging accounts separately from your publishing connections.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="px-3.5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showAddForm ? 'Close Form' : 'Add Channel'}</span>
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={(e) => void handleCreateChannel(e)}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {INBOX_PLATFORMS.map((p) => {
                    const meta = INBOX_PLATFORM_META[p];
                    const selected = newPlatform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setNewPlatform(p);
                          setNewCredentials({});
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors flex items-center gap-2 ${
                          selected
                            ? 'bg-white border-blue-600 ring-1 ring-blue-600 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <InboxPlatformBadge platform={p} className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-semibold truncate">{meta.shortName}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Account / Inbox Label
                    </label>
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder={`e.g. Main Business ${INBOX_PLATFORM_META[newPlatform].shortName}`}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  {INBOX_PLATFORM_META[newPlatform].credentialFields.map((field) => (
                    <div key={field.key} className="sm:col-span-1">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {field.label}
                      </label>
                      <input
                        type={field.secret ? 'password' : 'text'}
                        value={newCredentials[field.key] ?? ''}
                        onChange={(e) =>
                          setNewCredentials((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingChannel}
                    className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{savingChannel ? 'Saving...' : 'Encrypt & Connect'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Connected Channels List */}
            <div className="space-y-3">
              {(overview?.channels ?? []).length === 0 ? (
                <div className="p-6 text-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
                  No messaging channels connected yet. Click &ldquo;Add Channel&rdquo; above to link WhatsApp, Facebook, Instagram, or Telegram.
                </div>
              ) : (
                (overview?.channels ?? []).map((ch) => {
                  const ping = pingResults[ch.id];
                  const busy = channelBusyId === ch.id;
                  return (
                    <div
                      key={ch.id}
                      className="p-4 border border-slate-200 rounded-xl flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                            PLATFORM_TINT[ch.platform]
                          }`}
                        >
                          <InboxPlatformBadge platform={ch.platform} className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900">{ch.label}</span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {INBOX_PLATFORM_META[ch.platform].shortName}
                            </span>
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                                ch.enabled
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {ch.enabled ? 'Active' : 'Paused'}
                            </span>
                          </div>
                          <div className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                            {ch.maskedHint}
                            {ch.hasVerifyToken ? ' · Verify Token Set' : ''}
                          </div>
                          {ping && (
                            <div
                              className={`mt-1 text-xs ${
                                ping.ok ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {ping.message} ({ping.latencyMs}ms)
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        {ch.platform === 'telegram' && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTelegramSync(ch)}
                              className="px-2.5 py-1.5 text-xs font-medium bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100 rounded-lg disabled:opacity-50"
                            >
                              Sync Messages
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTelegramRegisterWebhook(ch)}
                              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                            >
                              Set Webhook
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePingChannel(ch)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Wifi className="w-3.5 h-3.5" />
                          <span>Test</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleChannel(ch)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg disabled:opacity-50"
                        >
                          {ch.enabled ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteChannel(ch)}
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg border border-slate-200 disabled:opacity-50"
                          title="Delete channel"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* TikTok Limitation Notice */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-200/80 text-slate-600 flex items-center justify-center shrink-0">
                <InboxPlatformBadge platform="tiktok" className="w-4 h-4" />
              </div>
              <div className="text-xs text-slate-600">
                <div className="font-semibold text-slate-800">TikTok Direct Messages (API Limited)</div>
                <p className="mt-0.5">
                  TikTok restricts private DM API access to approved enterprise partners and select regions, so live two-way TikTok DM sync is disabled until partner access is granted.
                </p>
              </div>
            </div>
          </div>

          {/* Local Preview / Test Inbound Message Tool */}
          <form
            onSubmit={(e) => void handleSimulateMessage(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Test Inbox With Sample Incoming Message
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Preview how incoming customer messages appear in your unified dashboard before configuring external Meta or Telegram webhooks.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                value={testPlatform}
                onChange={(e) => setTestPlatform(e.target.value as InboxSupportedPlatform)}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                aria-label="Test platform"
              >
                {INBOX_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {INBOX_PLATFORM_META[p].shortName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={testSender}
                onChange={(e) => setTestSender(e.target.value)}
                placeholder="Sender name"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                placeholder="Sample incoming message"
                className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingTest}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg"
              >
                {sendingTest ? 'Creating...' : 'Send Sample to Inbox'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

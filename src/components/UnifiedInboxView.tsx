import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Bell,
  BellOff,
  Bookmark,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  Mail,
  MailOpen,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Smile,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  UserCheck,
  Video,
  Webhook,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { api, formatShortTime, safeExternalHref } from '../lib/api';
import {
  INBOX_PLATFORMS,
  INBOX_PLATFORM_CAPABILITIES,
  INBOX_PLATFORM_META,
  type InboxAttachmentType,
  type InboxChannelPingResult,
  type InboxConversation,
  type InboxConversationStatus,
  type InboxMessage,
  type InboxOverview,
  type InboxPlatform,
  type InboxPriority,
  type InboxSearchMatch,
  type InboxSearchScope,
  type InboxSupportedPlatform,
  type MessagingChannelSummary,
} from '../types';
import { PlatformIcon } from './PlatformIcon';
import { SmmPlatformGlyph } from './SmmPlatformBadge';
import { QuickOrderModal, type QuickOrderTarget } from './QuickOrderModal';

const BOOKMARK_TAG = 'bookmarked';
const ORDER_TAG = 'order';

function isConversationBookmarked(conv: InboxConversation): boolean {
  return (conv.tags ?? []).some((t) => t.toLowerCase() === BOOKMARK_TAG);
}

function isConversationOrdered(conv: InboxConversation): boolean {
  return (conv.tags ?? []).some((t) => t.toLowerCase() === ORDER_TAG);
}

function isConversationAiOrdered(conv: InboxConversation): boolean {
  return (conv.tags ?? []).some((t) => t.toLowerCase() === 'ai-order');
}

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
  return <SmmPlatformGlyph platform={platform} className={className} />;
}

const PLATFORM_TINT: Record<InboxPlatform, string> = {
  whatsapp: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  facebook: 'bg-blue-50 text-blue-700 border-blue-200',
  instagram: 'bg-pink-50 text-pink-700 border-pink-200',
  telegram: 'bg-sky-50 text-sky-700 border-sky-200',
  tiktok: 'bg-slate-100 text-slate-600 border-slate-200',
};

const PRIORITY_STYLE: Record<InboxPriority, string> = {
  low: 'bg-slate-100 text-slate-600',
  normal: 'bg-slate-100 text-slate-700',
  high: 'bg-amber-100 text-amber-800',
  urgent: 'bg-red-100 text-red-700',
};

const QUICK_EMOJIS = ['😊', '👍', '🙏', '✅', '❤️', '🎉', '🔥', '📦', '⏰', '👋', '💬', '🤝'];

type InboxTab = 'messages' | 'channels';
type StatusFilter =
  | 'all'
  | 'bookmarked'
  | 'has-order'
  | 'unread'
  | 'read'
  | 'unreplied'
  | 'replied'
  | 'pending'
  | 'resolved'
  | 'archived';
type TimeFilter =
  | 'all'
  | '1h'
  | '12h'
  | '24h'
  | '7d'
  | '30d'
  | 'today'
  | 'yesterday'
  | 'custom';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getWindowStatus(conv: InboxConversation): {
  expired: boolean;
  label: string;
  tone: 'ok' | 'warn' | 'expired' | 'unlimited';
} {
  const caps = INBOX_PLATFORM_CAPABILITIES[conv.platform];
  if (!caps.windowHours) {
    return { expired: false, label: 'No 24h limit', tone: 'unlimited' };
  }
  if (!conv.lastInboundAt) {
    return { expired: false, label: `${caps.windowHours}h window policy`, tone: 'ok' };
  }
  const elapsedHours = (Date.now() - new Date(conv.lastInboundAt).getTime()) / (1000 * 60 * 60);
  if (!Number.isFinite(elapsedHours)) {
    return { expired: false, label: `${caps.windowHours}h window policy`, tone: 'ok' };
  }
  const remaining = caps.windowHours - elapsedHours;
  if (remaining <= 0) {
    return {
      expired: true,
      label: `24h window expired (${Math.floor(elapsedHours)}h ago)`,
      tone: 'expired',
    };
  }
  if (remaining <= 3) {
    return {
      expired: false,
      label: `${Math.ceil(remaining)}h left in 24h window`,
      tone: 'warn',
    };
  }
  return {
    expired: false,
    label: `${Math.floor(remaining)}h left in 24h window`,
    tone: 'ok',
  };
}

function matchesTimeFilter(
  iso: string,
  filter: TimeFilter,
  customStart: string,
  customEnd: string
): boolean {
  if (filter === 'all') return true;
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return false;
  const now = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (filter === '1h') return now - ts <= 60 * 60 * 1000;
  if (filter === '12h') return now - ts <= 12 * 60 * 60 * 1000;
  if (filter === '24h') return now - ts <= 24 * 60 * 60 * 1000;
  if (filter === '7d') return now - ts <= 7 * 24 * 60 * 60 * 1000;
  if (filter === '30d') return now - ts <= 30 * 24 * 60 * 60 * 1000;
  if (filter === 'today') return ts >= startOfToday.getTime();
  if (filter === 'yesterday') {
    const startYesterday = startOfToday.getTime() - 24 * 60 * 60 * 1000;
    return ts >= startYesterday && ts < startOfToday.getTime();
  }
  if (filter === 'custom') {
    if (customStart) {
      const s = new Date(`${customStart}T00:00:00`).getTime();
      if (Number.isFinite(s) && ts < s) return false;
    }
    if (customEnd) {
      const e = new Date(`${customEnd}T23:59:59`).getTime();
      if (Number.isFinite(e) && ts > e) return false;
    }
  }
  return true;
}

const SEARCH_SCOPES: { id: InboxSearchScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'messages', label: 'Messages' },
  { id: 'phone', label: 'Phone / #' },
  { id: 'customer', label: 'Customer' },
  { id: 'notes', label: 'Notes / Tags' },
];

const MATCH_SOURCE_LABEL: Record<InboxSearchMatch['matchedIn'], string> = {
  message: 'Message',
  phone: 'Phone',
  customer: 'Customer',
  notes: 'Note',
  tags: 'Tag',
};

function highlightMatchedText(
  text: string,
  rawQuery: string,
  isOutbound: boolean
): React.ReactNode {
  const q = rawQuery.trim();
  if (!text || q.length < 2) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let regex: RegExp | null = new RegExp(`(${escaped})`, 'gi');
  if (!regex.test(text)) {
    const qDigits = q.replace(/\D/g, '');
    if (qDigits.length >= 5) {
      const tail = (
        qDigits.startsWith('880') && qDigits.length >= 11
          ? qDigits.slice(3)
          : qDigits.startsWith('0') && qDigits.length >= 10
            ? qDigits.slice(1)
            : qDigits
      ).slice(0, 15);
      regex = new RegExp(`(${tail.split('').join('[^\\d]{0,3}')})`, 'gi');
    } else {
      regex = null;
    }
  }
  if (!regex) return text;
  regex.lastIndex = 0;
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    const isHit = idx % 2 === 1;
    if (!isHit) return <React.Fragment key={idx}>{part}</React.Fragment>;
    return (
      <mark
        key={idx}
        className={
          isOutbound
            ? 'bg-amber-300 text-slate-900 rounded px-0.5'
            : 'bg-amber-200 text-slate-900 rounded px-0.5'
        }
      >
        {part}
      </mark>
    );
  });
}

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

  // Filters
  const [platformFilter, setPlatformFilter] = useState<'all' | InboxSupportedPlatform>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | InboxPriority>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<InboxSearchScope>('all');
  const [deepSearchMatches, setDeepSearchMatches] = useState<InboxSearchMatch[]>([]);
  const [deepSearchLoading, setDeepSearchLoading] = useState(false);

  // Active thread
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [convActionBusy, setConvActionBusy] = useState(false);
  const [quickOrderTarget, setQuickOrderTarget] = useState<QuickOrderTarget | null>(null);

  // Composer state
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [quickReplyOpen, setQuickReplyOpen] = useState(false);
  const [quickReplySearch, setQuickReplySearch] = useState('');
  const [newSavedTitle, setNewSavedTitle] = useState('');
  const [newSavedText, setNewSavedText] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiAgentRunning, setAiAgentRunning] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachType, setAttachType] = useState<InboxAttachmentType>('image');
  const [attachUrl, setAttachUrl] = useState('');

  // Sidebar metadata editors
  const [tagDraft, setTagDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');

  // New message notifications
  const [newMsgBanner, setNewMsgBanner] = useState<string | null>(null);
  const [browserNotifOn, setBrowserNotifOn] = useState(false);
  const prevUnreadRef = useRef<number | null>(null);

  // Delete inline confirm
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);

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
        if (
          prevUnreadRef.current !== null &&
          data.totalUnread > prevUnreadRef.current
        ) {
          const diff = data.totalUnread - prevUnreadRef.current;
          const msg = `${diff} new incoming message${diff > 1 ? 's' : ''} received.`;
          setNewMsgBanner(msg);
          if (
            browserNotifOn &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            try {
              new Notification('New Inbox Message', { body: msg });
            } catch {
              // ignore browser notification errors
            }
          }
        }
        prevUnreadRef.current = data.totalUnread;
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
    [token, onUnreadCountChange, browserNotifOn]
  );

  useEffect(() => {
    void loadOverview(false);
    const interval = window.setInterval(() => {
      void loadOverview(true);
    }, 10_000);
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
            prevUnreadRef.current = totalUnread;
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
    setConfirmDeleteConvId(null);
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

  const activeConversation: InboxConversation | null = useMemo(() => {
    if (!selectedConvId) return null;
    return overview?.conversations.find((c) => c.id === selectedConvId) ?? null;
  }, [overview?.conversations, selectedConvId]);

  // Reset attachment type when switching to a platform that doesn't support the selected type
  useEffect(() => {
    if (!activeConversation) return;
    const caps = INBOX_PLATFORM_CAPABILITIES[activeConversation.platform];
    if (!caps[attachType]) {
      setAttachType('image');
    }
  }, [activeConversation, attachType]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setDeepSearchMatches([]);
      setDeepSearchLoading(false);
      return;
    }
    let cancelled = false;
    setDeepSearchLoading(true);
    const timer = window.setTimeout(() => {
      void api
        .searchInboxMessages(token, q, searchScope)
        .then((res) => {
          if (!cancelled) {
            setDeepSearchMatches(res.matches ?? []);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setDeepSearchMatches([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setDeepSearchLoading(false);
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [token, searchQuery, searchScope]);

  const deepMatchByConvId = useMemo(() => {
    const map = new Map<string, InboxSearchMatch>();
    for (const m of deepSearchMatches) {
      map.set(m.conversationId, m);
    }
    return map;
  }, [deepSearchMatches]);

  const filteredConversations = useMemo(() => {
    const list = overview?.conversations ?? [];
    const q = searchQuery.trim().toLowerCase();
    const qDigits = searchQuery.replace(/\D/g, '');
    const filtered = list.filter((c) => {
      if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
      if (statusFilter === 'bookmarked' && !isConversationBookmarked(c)) return false;
      if (statusFilter === 'has-order' && !isConversationOrdered(c)) return false;
      if (statusFilter === 'unread' && (c.unreadCount || 0) === 0) return false;
      if (statusFilter === 'read' && (c.unreadCount || 0) > 0) return false;
      if (statusFilter === 'unreplied' && c.lastDirection !== 'inbound') return false;
      if (statusFilter === 'replied' && c.lastDirection !== 'outbound') return false;
      if (statusFilter === 'pending' && c.status !== 'pending') return false;
      if (statusFilter === 'resolved' && c.status !== 'resolved') return false;
      if (statusFilter === 'archived' && c.status !== 'archived') return false;
      if (staffFilter !== 'all') {
        if (staffFilter === '__unassigned__' && c.assignedTo) return false;
        if (staffFilter !== '__unassigned__' && c.assignedTo !== staffFilter) return false;
      }
      if (priorityFilter !== 'all' && (c.priority ?? 'normal') !== priorityFilter) return false;
      if (!matchesTimeFilter(c.lastMessageAt, timeFilter, customStart, customEnd)) return false;
      if (q) {
        if (deepMatchByConvId.has(c.id)) return true;
        if (q.length >= 2 && searchScope === 'messages') return false;
        if (searchScope === 'phone') {
          if (qDigits.length < 4) return false;
          const convHay = `${c.senderName} ${c.senderHandle ?? ''} ${c.externalUserId ?? ''} ${c.lastMessageText}`.replace(/\D/g, '');
          return convHay.includes(qDigits);
        }
        if (searchScope === 'notes') {
          const noteHay = `${(c.tags ?? []).join(' ')} ${(c.internalNotes ?? []).map((n) => n.text).join(' ')}`.toLowerCase();
          return noteHay.includes(q);
        }
        const hay = `${c.senderName} ${c.senderHandle ?? ''} ${c.externalUserId ?? ''} ${c.lastMessageText} ${c.channelLabel ?? ''} ${(c.tags ?? []).join(' ')} ${c.assignedTo ?? ''} ${(c.internalNotes ?? []).map((n) => n.text).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return filtered.sort((a, b) =>
      sortOrder === 'newest'
        ? b.lastMessageAt.localeCompare(a.lastMessageAt)
        : a.lastMessageAt.localeCompare(b.lastMessageAt)
    );
  }, [
    overview?.conversations,
    platformFilter,
    statusFilter,
    staffFilter,
    priorityFilter,
    timeFilter,
    customStart,
    customEnd,
    searchQuery,
    searchScope,
    deepMatchByConvId,
    sortOrder,
  ]);

  async function toggleBrowserNotifications() {
    if (typeof Notification === 'undefined') {
      setNotice('Browser notifications are not supported in this browser.');
      return;
    }
    if (browserNotifOn) {
      setBrowserNotifOn(false);
      return;
    }
    if (Notification.permission === 'granted') {
      setBrowserNotifOn(true);
      setNotice('Desktop notifications enabled for new incoming messages.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setBrowserNotifOn(true);
      setNotice('Desktop notifications enabled for new incoming messages.');
    } else {
      setNotice('Notification permission was declined. In-app banners remain active.');
    }
  }

  async function handleSendReply(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!activeConversation || sendingReply) return;
    const trimmedText = replyText.trim();
    const trimmedUrl = attachUrl.trim();
    if (!trimmedText && !trimmedUrl) return;

    setSendingReply(true);
    setError(null);
    try {
      const attachment = trimmedUrl ? { type: attachType, url: trimmedUrl } : undefined;
      const res = await api.replyInboxConversation(
        token,
        activeConversation.id,
        trimmedText,
        attachment
      );
      setMessages((prev) => [...prev, res.message]);
      setReplyText('');
      setAttachUrl('');
      setAttachOpen(false);
      setEmojiOpen(false);
      setQuickReplyOpen(false);
      if (!res.ok && res.message.errorMessage) {
        setError(`Delivery failed: ${res.message.errorMessage}`);
      } else {
        setNotice('Reply sent successfully.');
      }
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  async function handleUpdateConv(payload: Parameters<typeof api.updateInboxConversation>[2], okMsg?: string) {
    if (!activeConversation || convActionBusy) return;
    setConvActionBusy(true);
    setError(null);
    try {
      await api.updateInboxConversation(token, activeConversation.id, payload);
      await loadOverview(true);
      if (okMsg) setNotice(okMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update conversation.');
    } finally {
      setConvActionBusy(false);
    }
  }

  async function handleAddTag(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConversation) return;
    const clean = tagDraft.trim();
    if (!clean) return;
    const next = Array.from(new Set([...(activeConversation.tags ?? []), clean])).slice(0, 12);
    setTagDraft('');
    await handleUpdateConv({ tags: next });
  }

  async function handleRemoveTag(tag: string) {
    if (!activeConversation) return;
    const next = (activeConversation.tags ?? []).filter((t) => t !== tag);
    await handleUpdateConv({ tags: next });
  }

  async function handleToggleBookmark(conv: InboxConversation) {
    if (convActionBusy) return;
    const currentlyBookmarked = isConversationBookmarked(conv);
    const currentTags = conv.tags ?? [];
    const nextTags = currentlyBookmarked
      ? currentTags.filter((t) => t.toLowerCase() !== BOOKMARK_TAG)
      : Array.from(new Set([...currentTags, BOOKMARK_TAG])).slice(0, 12);
    setConvActionBusy(true);
    setError(null);
    try {
      await api.updateInboxConversation(token, conv.id, { tags: nextTags });
      await loadOverview(true);
      setNotice(
        currentlyBookmarked
          ? 'Bookmark removed from conversation.'
          : 'Conversation bookmarked for quick follow-up.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update bookmark.');
    } finally {
      setConvActionBusy(false);
    }
  }

  async function handleMarkOrderedTag(conversationId: string) {
    const conv = (overview?.conversations ?? []).find((c) => c.id === conversationId);
    if (!conv || isConversationOrdered(conv)) return;
    const nextTags = Array.from(new Set([...(conv.tags ?? []), ORDER_TAG])).slice(0, 12);
    try {
      await api.updateInboxConversation(token, conversationId, { tags: nextTags });
      await loadOverview(true);
    } catch {
      // Order is already saved in CRM; ignore tag refresh error
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConversation || !noteDraft.trim()) return;
    const text = noteDraft.trim();
    setNoteDraft('');
    await handleUpdateConv({ addNote: text }, 'Internal note added.');
  }

  async function handleCreateSavedReply(e: React.FormEvent) {
    e.preventDefault();
    if (!newSavedTitle.trim() || !newSavedText.trim() || savingTemplate) return;
    setSavingTemplate(true);
    setError(null);
    try {
      await api.createSavedReply(token, {
        title: newSavedTitle.trim(),
        text: newSavedText.trim(),
      });
      setNewSavedTitle('');
      setNewSavedText('');
      await loadOverview(true);
      setNotice('Saved reply template created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save reply template.');
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteSavedReply(id: string) {
    try {
      await api.deleteSavedReply(token, id);
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete template.');
    }
  }

  async function handleDeleteConversation() {
    if (!activeConversation || convActionBusy) return;
    setConvActionBusy(true);
    try {
      await api.deleteInboxConversation(token, activeConversation.id);
      setSelectedConvId(null);
      setConfirmDeleteConvId(null);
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
  const unrepliedCount = overview?.unrepliedCount ?? 0;
  const openCount = overview?.openCount ?? 0;
  const enabledChannelsCount = (overview?.channels ?? []).filter((c) => c.enabled).length;
  const staffOptions = overview?.staffOptions ?? [];
  const savedReplies = overview?.savedReplies ?? [];

  const filteredSortedReplies = useMemo(() => {
    const q = quickReplySearch.trim().toLowerCase();
    return [...savedReplies]
      .filter((sr) => {
        if (!q) return true;
        return (
          sr.title.toLowerCase().includes(q) ||
          sr.text.toLowerCase().includes(q) ||
          (sr.shortcut ?? '').toLowerCase().includes(q) ||
          (sr.category ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)));
  }, [savedReplies, quickReplySearch]);

  function applyReplyVariables(template: string, conv: InboxConversation | null): string {
    if (!conv) return template;
    const customerName = conv.senderName || 'there';
    const platformName = INBOX_PLATFORM_META[conv.platform].shortName;
    const handle = conv.senderHandle || conv.senderName || '';
    return template
      .replace(/\{\{\s*(customer_name|name)\s*\}\}/gi, customerName)
      .replace(/\{\{\s*platform\s*\}\}/gi, platformName)
      .replace(/\{\{\s*(handle|username)\s*\}\}/gi, handle);
  }

  async function handleGenerateAiDraft() {
    if (!activeConversation) return;
    setAiDrafting(true);
    setError(null);
    setNotice(null);
    try {
      const recentContext = messages
        .slice(-6)
        .map((m) => `${m.direction === 'inbound' ? 'Customer' : 'Agent'}: ${m.text}`)
        .join('\n');
      const lastInbound =
        [...messages].reverse().find((m) => m.direction === 'inbound')?.text ||
        activeConversation.lastMessageText ||
        '';
      const res = await api.runSmmAiAssist(token, {
        task: 'reply_suggestions',
        platform: activeConversation.platform,
        prompt: `Draft one polite, concise reply for customer "${activeConversation.senderName}". Latest message: "${lastInbound}"`,
        context: recentContext || undefined,
      });
      const suggestion = res.result.items?.[0] || res.result.summary;
      if (!suggestion) {
        setError('AI did not return a draft suggestion. Please try again.');
        return;
      }
      setReplyText(suggestion);
      setNotice('AI draft inserted for your review. Verify any details before sending.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate AI reply draft. Ensure a Gemini API key is configured.'
      );
    } finally {
      setAiDrafting(false);
    }
  }

  async function handleRunAiAgentDraft() {
    if (!activeConversation) return;
    setAiAgentRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.runInboxAiAgentReply(token, activeConversation.id, {
        sendNow: false,
        saveOrderIfConfirmed: true,
      });
      const r = res.result;
      setReplyText(r.replyText);
      if (r.imageAttachment?.url && safeExternalHref(r.imageAttachment.url)) {
        setAttachType('image');
        setAttachUrl(r.imageAttachment.url);
        setAttachOpen(true);
      }
      if (r.createdOrder) {
        await loadOverview(true);
        setNotice(
          `AI Agent confirmed order ${r.createdOrder.orderCode}, tagged this chat, and drafted the confirmation reply.`
        );
      } else if (r.matchedProduct && r.imageAttachment?.url) {
        setNotice(
          `AI Agent matched "${r.matchedProduct.name}" and attached its product image. Review and press Send.`
        );
      } else if (r.missingOrderFields.length > 0 && r.intent === 'order_details') {
        setNotice(
          `AI Agent draft ready. Still waiting on customer for: ${r.missingOrderFields.join(', ')}.`
        );
      } else {
        setNotice('AI Agent reply inserted from your product catalog and instructions. Review before sending.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to run your AI Chat Agent. Check AI Chat Agent setup and API key.'
      );
    } finally {
      setAiAgentRunning(false);
    }
  }

  async function handleEscalateToTask() {
    if (!activeConversation) return;
    setCreatingTask(true);
    setError(null);
    setNotice(null);
    try {
      const platformName = INBOX_PLATFORM_META[activeConversation.platform].shortName;
      await api.createSmmTask(token, {
        title: `Follow up: ${activeConversation.senderName} (${platformName})`,
        description: activeConversation.lastMessageText?.slice(0, 400) || undefined,
        taskType: 'conversation',
        targetType: 'conversation',
        targetId: activeConversation.id,
        assignedToName: activeConversation.assignedTo || null,
        priority: activeConversation.priority,
      });
      setNotice(`Task created in Team & Staff for ${activeConversation.senderName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create team task.');
    } finally {
      setCreatingTask(false);
    }
  }

  const activeCaps = activeConversation
    ? INBOX_PLATFORM_CAPABILITIES[activeConversation.platform]
    : null;
  const activeWindow = activeConversation ? getWindowStatus(activeConversation) : null;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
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
          <span className="text-[11px] text-slate-500 hidden md:inline">
            Near real-time sync every 10s · Strict deduplication enabled
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => void toggleBrowserNotifications()}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 ${
              browserNotifOn
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
            title="Toggle browser notification alerts"
          >
            {browserNotifOn ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            <span>{browserNotifOn ? 'Alerts On' : 'Alerts'}</span>
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOverview(true)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* New Incoming Message Toast Banner */}
      {newMsgBanner && (
        <div className="p-3 bg-blue-600 text-white rounded-lg text-xs font-medium flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 shrink-0" />
            <span>{newMsgBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setNewMsgBanner(null)}
            className="text-blue-100 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip — Unread and Unreplied kept strictly separate */}
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-200 grid grid-cols-2 lg:grid-cols-5 gap-px">
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">All Threads</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalConversations}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Unread</div>
          <div className="mt-1 text-xl font-semibold text-blue-600 font-mono tabular-nums">
            {totalUnread}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Unreplied</div>
          <div className="mt-1 text-xl font-semibold text-amber-600 font-mono tabular-nums">
            {unrepliedCount}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Open</div>
          <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
            {openCount}
          </div>
        </div>
        <div className="bg-white p-3.5 min-w-0 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-medium text-slate-500">Active Channels</div>
          <div className="mt-1 text-xl font-semibold text-emerald-600 font-mono tabular-nums">
            {enabledChannelsCount} / {INBOX_PLATFORMS.length}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-3">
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
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-3">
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
        <div className="space-y-3">
          {/* Comprehensive Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlatformFilter('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                  platformFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                All Platforms
              </button>
              {INBOX_PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatformFilter(p)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1.5 ${
                    platformFilter === p
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <InboxPlatformBadge platform={p} className="w-3.5 h-3.5" />
                  <span>{INBOX_PLATFORM_META[p].shortName}</span>
                </button>
              ))}
              <div className="ml-auto relative flex-1 sm:flex-none sm:w-64 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, phone, address, text..."
                  className="w-full pl-8 pr-7 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 rounded"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500 mr-0.5">Search in:</span>
              {SEARCH_SCOPES.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSearchScope(sc.id)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors ${
                    searchScope === sc.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
              {searchQuery.trim().length >= 2 && (
                <span className="text-[11px] text-slate-500 ml-1">
                  {deepSearchLoading
                    ? 'Searching message history...'
                    : `${deepSearchMatches.length} deep match${deepSearchMatches.length === 1 ? '' : 'es'}`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                aria-label="Filter by message status"
              >
                <option value="all">All Status</option>
                <option value="bookmarked">Bookmarked</option>
                <option value="has-order">Ordered</option>
                <option value="unread">Unread</option>
                <option value="read">Read</option>
                <option value="unreplied">Unreplied</option>
                <option value="replied">Replied</option>
                <option value="pending">Pending</option>
                <option value="resolved">Resolved</option>
                <option value="archived">Archived</option>
              </select>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'bookmarked' ? 'all' : 'bookmarked'))
                }
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                  statusFilter === 'bookmarked'
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
                }`}
              >
                <Bookmark
                  className={`w-3.5 h-3.5 ${statusFilter === 'bookmarked' ? 'fill-current' : ''}`}
                />
                <span>
                  Bookmarked
                  <span className="ml-1 font-mono tabular-nums">
                    ({(overview?.conversations ?? []).filter(isConversationBookmarked).length})
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === 'has-order' ? 'all' : 'has-order'))
                }
                className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                  statusFilter === 'has-order'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  Orders
                  <span className="ml-1 font-mono tabular-nums">
                    ({(overview?.conversations ?? []).filter(isConversationOrdered).length})
                  </span>
                </span>
              </button>

              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
                className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                aria-label="Sort order"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
              </select>

              <select
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value as TimeFilter)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                aria-label="Filter by timeframe"
              >
                <option value="all">All Time</option>
                <option value="1h">Last 1 Hour</option>
                <option value="12h">Last 12 Hours</option>
                <option value="24h">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="today">Today</option>
                <option value="yesterday">Yesterday</option>
                <option value="custom">Custom Date Range</option>
              </select>

              <select
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                aria-label="Filter by assigned staff"
              >
                <option value="all">All Staff</option>
                <option value="__unassigned__">Unassigned</option>
                {staffOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | InboxPriority)}
                className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                aria-label="Filter by priority"
              >
                <option value="all">All Priority</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="normal">Normal</option>
                <option value="low">Low</option>
              </select>

              {timeFilter === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
                    aria-label="Start date"
                  />
                  <span className="text-xs text-slate-400">to</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="px-2 py-1 text-xs border border-slate-200 rounded-lg"
                    aria-label="End date"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 3-Pane Unified Inbox */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
            {/* Left: Conversation List */}
            <div
              className={`lg:col-span-4 border-r border-slate-200 flex flex-col max-h-[680px] ${
                mobileThreadOpen ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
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
                  <div className="p-8 text-center space-y-2.5">
                    <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div className="text-sm font-medium text-slate-800">No matching conversations</div>
                    <p className="text-xs text-slate-500 max-w-[230px] mx-auto">
                      Adjust your filters or connect a messaging channel to start receiving customer messages.
                    </p>
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = conv.id === selectedConvId;
                    const isUnread = (conv.unreadCount || 0) > 0;
                    const isUnreplied = conv.lastDirection === 'inbound';
                    const safeAvatar = conv.avatarUrl ? safeExternalHref(conv.avatarUrl) : null;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => {
                          setSelectedConvId(conv.id);
                          setMobileThreadOpen(true);
                        }}
                        className={`w-full text-left p-3 transition-colors flex items-start gap-2.5 ${
                          isSelected
                            ? 'bg-blue-50/80 border-l-2 border-l-blue-600'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="relative shrink-0">
                          {safeAvatar ? (
                            <img
                              src={safeAvatar}
                              alt={conv.senderName}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-800 text-white text-xs font-semibold flex items-center justify-center">
                              {getInitials(conv.senderName)}
                            </div>
                          )}
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border flex items-center justify-center ${PLATFORM_TINT[conv.platform]}`}
                            title={INBOX_PLATFORM_META[conv.platform].name}
                          >
                            <InboxPlatformBadge platform={conv.platform} className="w-2.5 h-2.5" />
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs truncate ${
                                isUnread ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'
                              }`}
                            >
                              {conv.senderName}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono tabular-nums shrink-0">
                              {formatShortTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {conv.lastMessageText}
                          </div>
                          {searchQuery.trim().length >= 2 && deepMatchByConvId.has(conv.id) && (() => {
                            const m = deepMatchByConvId.get(conv.id)!;
                            return (
                              <div className="mt-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] text-amber-800 truncate">
                                <span className="font-semibold">{MATCH_SOURCE_LABEL[m.matchedIn]}:</span>{' '}
                                {highlightMatchedText(m.snippet, searchQuery, false)}
                              </div>
                            );
                          })()}

                          <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                            {isUnread && (
                              <span className="px-1.5 py-0.5 text-[10px] leading-none font-semibold bg-blue-600 text-white rounded font-mono tabular-nums">
                                {conv.unreadCount} unread
                              </span>
                            )}
                            <span
                              className={`px-1.5 py-0.5 text-[10px] leading-none font-medium rounded ${
                                isUnreplied
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {isUnreplied ? 'Unreplied' : 'Replied'}
                            </span>
                            {conv.status !== 'open' && (
                              <span className="px-1.5 py-0.5 text-[10px] leading-none font-medium rounded bg-slate-100 text-slate-600 capitalize">
                                {conv.status}
                              </span>
                            )}
                            {isConversationBookmarked(conv) && (
                              <span className="px-1.5 py-0.5 text-[10px] leading-none font-medium rounded bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-0.5">
                                <Bookmark className="w-2.5 h-2.5 fill-current" />
                                Bookmarked
                              </span>
                            )}
                            {isConversationOrdered(conv) && (
                              <span className="px-1.5 py-0.5 text-[10px] leading-none font-medium rounded bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-0.5">
                                <ShoppingBag className="w-2.5 h-2.5" />
                                {isConversationAiOrdered(conv) ? 'AI Order' : 'Order'}
                              </span>
                            )}
                            {conv.aiAgentPaused && (
                              <span className="px-1.5 py-0.5 text-[10px] leading-none font-medium rounded bg-slate-100 text-slate-500 border border-slate-200 inline-flex items-center gap-0.5">
                                <Bot className="w-2.5 h-2.5" />
                                AI Paused
                              </span>
                            )}
                            {conv.priority && conv.priority !== 'normal' && (
                              <span
                                className={`px-1.5 py-0.5 text-[10px] leading-none font-medium rounded capitalize ${PRIORITY_STYLE[conv.priority]}`}
                              >
                                {conv.priority}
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

            {/* Center + Right: Thread & Details */}
            <div
              className={`lg:col-span-8 flex flex-col min-w-0 max-h-[680px] ${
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
                    Incoming messages from WhatsApp, Facebook, Instagram, and Telegram appear here with separate unread and unreplied tracking.
                  </p>
                </div>
              ) : (
                <>
                  {/* Thread Header */}
                  <div className="px-3.5 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileThreadOpen(false)}
                        className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        aria-label="Back to conversations"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {activeConversation.senderName}
                          </span>
                          {activeWindow && (
                            <span
                              className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium rounded border ${
                                activeWindow.tone === 'expired'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : activeWindow.tone === 'warn'
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : activeWindow.tone === 'unlimited'
                                      ? 'bg-sky-50 border-sky-200 text-sky-700'
                                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              {activeWindow.label}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {INBOX_PLATFORM_META[activeConversation.platform].name}
                          {activeConversation.senderHandle ? ` · ${activeConversation.senderHandle}` : ''}
                          {activeConversation.channelLabel ? ` · ${activeConversation.channelLabel}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 max-w-full flex-wrap">
                      <select
                        value={activeConversation.status}
                        disabled={convActionBusy}
                        onChange={(e) =>
                          void handleUpdateConv(
                            { status: e.target.value as InboxConversationStatus },
                            `Conversation marked as ${e.target.value}.`
                          )
                        }
                        className="px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
                        aria-label="Conversation status"
                      >
                        <option value="open">Open</option>
                        <option value="pending">Pending</option>
                        <option value="resolved">Resolved</option>
                        <option value="archived">Archived</option>
                      </select>

                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() =>
                          void handleUpdateConv(
                            { unreadCount: activeConversation.unreadCount > 0 ? 0 : 1 },
                            activeConversation.unreadCount > 0
                              ? 'Marked as read.'
                              : 'Marked as unread.'
                          )
                        }
                        title={activeConversation.unreadCount > 0 ? 'Mark as read' : 'Mark as unread'}
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200"
                      >
                        {activeConversation.unreadCount > 0 ? (
                          <MailOpen className="w-3.5 h-3.5" />
                        ) : (
                          <Mail className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() => void handleToggleBookmark(activeConversation)}
                        title={
                          isConversationBookmarked(activeConversation)
                            ? 'Remove bookmark'
                            : 'Bookmark conversation for follow-up'
                        }
                        aria-label={
                          isConversationBookmarked(activeConversation)
                            ? 'Remove bookmark'
                            : 'Bookmark conversation'
                        }
                        className={`px-2 py-1 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                          isConversationBookmarked(activeConversation)
                            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            isConversationBookmarked(activeConversation) ? 'fill-current' : ''
                          }`}
                        />
                        <span className="hidden md:inline">
                          {isConversationBookmarked(activeConversation) ? 'Bookmarked' : 'Bookmark'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const latestInbound = [...messages]
                            .reverse()
                            .find((m) => m.direction === 'inbound')?.text;
                          setQuickOrderTarget({
                            name: activeConversation.senderName,
                            platform: activeConversation.platform,
                            handle: activeConversation.senderHandle || activeConversation.externalUserId,
                            conversationId: activeConversation.id,
                            sourceText: latestInbound || activeConversation.lastMessageText,
                            sourceLabel: 'Inbox',
                          });
                        }}
                        title="Save this customer message as an order in Social CRM"
                        className="px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">Save as Order</span>
                      </button>

                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() =>
                          void handleUpdateConv(
                            { aiAgentPaused: !activeConversation.aiAgentPaused },
                            activeConversation.aiAgentPaused
                              ? 'AI Agent auto-reply resumed for this chat.'
                              : 'AI Agent auto-reply paused for this chat.'
                          )
                        }
                        title={
                          activeConversation.aiAgentPaused
                            ? 'Resume AI Agent auto-reply for this customer'
                            : 'Pause AI Agent auto-reply for this customer'
                        }
                        className={`px-2 py-1 text-xs font-medium rounded-lg border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                          activeConversation.aiAgentPaused
                            ? 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                        }`}
                      >
                        <Bot className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">
                          {activeConversation.aiAgentPaused ? 'AI Paused' : 'AI On'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={creatingTask}
                        onClick={() => void handleEscalateToTask()}
                        title="Create follow-up task in Team & Staff"
                        className="px-2 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">
                          {creatingTask ? 'Saving...' : 'Create Task'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={convActionBusy}
                        onClick={() =>
                          void handleUpdateConv(
                            { status: 'archived' },
                            'Conversation archived.'
                          )
                        }
                        title="Archive conversation"
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDetailsOpen((prev) => !prev)}
                        className={`hidden md:inline-flex items-center px-2 py-1 text-xs font-medium rounded-lg border ${
                          detailsOpen
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        Details
                      </button>

                      {confirmDeleteConvId === activeConversation.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={convActionBusy}
                            onClick={() => void handleDeleteConversation()}
                            className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded-md"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteConvId(null)}
                            className="px-1.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100 rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteConvId(activeConversation.id)}
                          title="Delete conversation"
                          className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg border border-slate-200"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Body: Timeline + Optional Details Drawer */}
                  <div className="flex-1 flex min-h-0 overflow-hidden">
                    <div className="flex-1 flex flex-col min-w-0">
                      {/* Messages */}
                      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/70">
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
                            const safeAttUrl = msg.attachment?.url
                              ? safeExternalHref(msg.attachment.url)
                              : null;
                            return (
                              <div
                                key={msg.id}
                                className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                              >
                                <div
                                  className={`max-w-[85%] rounded-xl px-3 py-2 text-sm shadow-xs border ${
                                    isOut
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-white text-slate-900 border-slate-200'
                                  }`}
                                >
                                  {msg.attachment && safeAttUrl && (
                                    <div className="mb-2">
                                      {msg.attachment.type === 'image' ? (
                                        <a href={safeAttUrl} target="_blank" rel="noreferrer">
                                          <img
                                            src={safeAttUrl}
                                            alt="Attachment"
                                            className="max-h-48 rounded-lg object-cover border border-white/20"
                                          />
                                        </a>
                                      ) : (
                                        <a
                                          href={safeAttUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className={`inline-flex items-center gap-1.5 text-xs underline ${
                                            isOut ? 'text-blue-100' : 'text-blue-600'
                                          }`}
                                        >
                                          {msg.attachment.type === 'video' ? (
                                            <Video className="w-3.5 h-3.5" />
                                          ) : (
                                            <FileText className="w-3.5 h-3.5" />
                                          )}
                                          <span className="truncate max-w-[200px]">
                                            {msg.attachment.label || `${msg.attachment.type} attachment`}
                                          </span>
                                        </a>
                                      )}
                                    </div>
                                  )}
                                  <div className="whitespace-pre-wrap break-words text-xs sm:text-sm">
                                    {highlightMatchedText(msg.text, searchQuery, isOut)}
                                  </div>
                                    <div
                                      className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] font-mono tabular-nums ${
                                        isOut ? 'text-blue-100' : 'text-slate-400'
                                      }`}
                                    >
                                      {isOut && msg.sentByAiAgent && (
                                        <span className="inline-flex items-center gap-0.5 font-sans font-semibold px-1 py-0.5 leading-none rounded bg-white/20 text-white">
                                          <Bot className="w-2.5 h-2.5" />
                                          AI Agent
                                        </span>
                                      )}
                                      <span>{formatShortTime(msg.createdAt)}</span>
                                    {isOut && (
                                      <span
                                        className={
                                          msg.deliveryStatus === 'failed'
                                            ? 'text-amber-200 font-semibold'
                                            : ''
                                        }
                                      >
                                        {msg.deliveryStatus === 'sent'
                                          ? '· Delivered to API'
                                          : '· Failed'}
                                      </span>
                                    )}
                                  </div>
                                  {isOut && msg.deliveryStatus === 'failed' && msg.errorMessage && (
                                    <div className="mt-1.5 pt-1 border-t border-blue-500/40 text-[11px] text-amber-100 break-words">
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

                      {/* Composer Popovers */}
                      {(emojiOpen || quickReplyOpen || attachOpen) && (
                        <div className="px-3 py-2.5 border-t border-slate-200 bg-slate-50 space-y-2">
                          {emojiOpen && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {QUICK_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => setReplyText((prev) => `${prev}${em}`)}
                                  className="w-8 h-8 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-base flex items-center justify-center"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          )}

                          {quickReplyOpen && (
                            <div className="space-y-2 max-h-56 overflow-y-auto">
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                                <div className="text-[11px] font-semibold text-slate-700">
                                  Quick Replies ({filteredSortedReplies.length}/{savedReplies.length}) · Auto-fills variables
                                </div>
                                <input
                                  type="search"
                                  value={quickReplySearch}
                                  onChange={(e) => setQuickReplySearch(e.target.value)}
                                  placeholder="Search title, shortcut, category..."
                                  className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded-md sm:w-52"
                                />
                              </div>
                              {filteredSortedReplies.length === 0 ? (
                                <div className="text-[11px] text-slate-500">
                                  {savedReplies.length === 0
                                    ? 'No saved replies yet. Add one below for instant reuse.'
                                    : 'No templates match your search.'}
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  {filteredSortedReplies.map((sr) => (
                                    <div
                                      key={sr.id}
                                      className="flex items-start justify-between gap-2 bg-white border border-slate-200 rounded-lg p-2"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReplyText(applyReplyVariables(sr.text, activeConversation));
                                          setQuickReplyOpen(false);
                                        }}
                                        className="text-left flex-1 min-w-0"
                                      >
                                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate">
                                          <span className="truncate">
                                            {sr.isFavorite ? '★ ' : ''}
                                            {sr.title}
                                          </span>
                                          {(sr.shortcut || sr.category) && (
                                            <span className="text-[10px] font-normal text-slate-500 shrink-0">
                                              {[sr.shortcut, sr.category].filter(Boolean).join(' · ')}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-500 truncate">
                                          {applyReplyVariables(sr.text, activeConversation)}
                                        </div>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteSavedReply(sr.id)}
                                        className="p-1 text-slate-400 hover:text-red-600"
                                        title="Delete template"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <form
                                onSubmit={(e) => void handleCreateSavedReply(e)}
                                className="flex flex-col sm:flex-row gap-1.5 pt-1 border-t border-slate-200"
                              >
                                <input
                                  type="text"
                                  value={newSavedTitle}
                                  onChange={(e) => setNewSavedTitle(e.target.value)}
                                  placeholder="Template title"
                                  className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md sm:w-36"
                                />
                                <input
                                  type="text"
                                  value={newSavedText}
                                  onChange={(e) => setNewSavedText(e.target.value)}
                                  placeholder="Reply text..."
                                  className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                                />
                                <button
                                  type="submit"
                                  disabled={savingTemplate || !newSavedTitle.trim() || !newSavedText.trim()}
                                  className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded-md disabled:opacity-50"
                                >
                                  Save
                                </button>
                              </form>
                            </div>
                          )}

                          {attachOpen && activeCaps && (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {(['image', 'video', 'file'] as InboxAttachmentType[]).map((t) => {
                                  const supported = activeCaps[t];
                                  return (
                                    <button
                                      key={t}
                                      type="button"
                                      disabled={!supported}
                                      onClick={() => setAttachType(t)}
                                      title={
                                        supported
                                          ? `Attach ${t} URL`
                                          : `${INBOX_PLATFORM_META[activeConversation.platform].shortName} API does not support ${t} attachments`
                                      }
                                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md border inline-flex items-center gap-1 capitalize disabled:opacity-40 disabled:cursor-not-allowed ${
                                        attachType === t && supported
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white text-slate-700 border-slate-200'
                                      }`}
                                    >
                                      {t === 'image' ? (
                                        <ImageIcon className="w-3 h-3" />
                                      ) : t === 'video' ? (
                                        <Video className="w-3 h-3" />
                                      ) : (
                                        <FileText className="w-3 h-3" />
                                      )}
                                      <span>{t}</span>
                                      {!supported && <span className="text-[9px]">(N/A)</span>}
                                    </button>
                                  );
                                })}
                              </div>
                              <input
                                type="url"
                                value={attachUrl}
                                onChange={(e) => setAttachUrl(e.target.value)}
                                placeholder={`Public HTTPS ${attachType} URL...`}
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono"
                              />
                              <p className="text-[10px] text-slate-500">{activeCaps.windowNote}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Reply Composer */}
                      <form
                        onSubmit={(e) => void handleSendReply(e)}
                        className="p-2.5 bg-white border-t border-slate-200 space-y-2"
                      >
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEmojiOpen((v) => !v);
                              setQuickReplyOpen(false);
                              setAttachOpen(false);
                            }}
                            className={`p-1.5 rounded-md border text-xs ${
                              emojiOpen
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                            title="Insert emoji"
                          >
                            <Smile className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setQuickReplyOpen((v) => !v);
                              setEmojiOpen(false);
                              setAttachOpen(false);
                            }}
                            className={`px-2 py-1 rounded-md border text-xs inline-flex items-center gap-1 ${
                              quickReplyOpen
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                            title="Quick / Saved Replies"
                          >
                            <Zap className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Saved Reply</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachOpen((v) => !v);
                              setEmojiOpen(false);
                              setQuickReplyOpen(false);
                            }}
                            className={`px-2 py-1 rounded-md border text-xs inline-flex items-center gap-1 ${
                              attachOpen || attachUrl.trim()
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                            title="Attach media URL"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Attach</span>
                          </button>
                          <div className="flex items-center gap-1 ml-auto">
                            <button
                              type="button"
                              disabled={aiAgentRunning || aiDrafting}
                              onClick={() => void handleRunAiAgentDraft()}
                              className="px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1"
                              title="Draft reply using your trained AI Sales Agent (attaches matched product image & tracks orders)"
                            >
                              <Bot className={`w-3.5 h-3.5 ${aiAgentRunning ? 'animate-pulse' : ''}`} />
                              <span>{aiAgentRunning ? 'Thinking...' : 'AI Agent'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={aiDrafting || aiAgentRunning}
                              onClick={() => void handleGenerateAiDraft()}
                              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 text-xs inline-flex items-center gap-1"
                              title="Insert quick AI draft reply (review required before sending)"
                            >
                              <Sparkles className={`w-3.5 h-3.5 text-blue-600 ${aiDrafting ? 'animate-pulse' : ''}`} />
                              <span>{aiDrafting ? 'Drafting...' : 'AI Draft'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex items-end gap-2">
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
                            placeholder={`Reply via ${INBOX_PLATFORM_META[activeConversation.platform].shortName}... (Enter to send)`}
                            className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply || (!replyText.trim() && !attachUrl.trim())}
                            className="px-3.5 py-2.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg inline-flex items-center gap-1.5 shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{sendingReply ? 'Sending...' : 'Send'}</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Right: Metadata / Assignment / Tags / Internal Notes Drawer */}
                    {detailsOpen && (
                      <div className="hidden md:flex w-64 shrink-0 border-l border-slate-200 bg-white flex-col overflow-y-auto p-3.5 space-y-4">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Assign to Staff</span>
                          </label>
                          <select
                            value={activeConversation.assignedTo ?? ''}
                            onChange={(e) =>
                              void handleUpdateConv({
                                assignedTo: e.target.value || null,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="">Unassigned</option>
                            {staffOptions.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-[11px] font-semibold text-slate-700">
                            Priority
                          </label>
                          <select
                            value={activeConversation.priority ?? 'normal'}
                            onChange={(e) =>
                              void handleUpdateConv({
                                priority: e.target.value as InboxPriority,
                              })
                            }
                            className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                          >
                            <option value="low">Low</option>
                            <option value="normal">Normal</option>
                            <option value="high">High</option>
                            <option value="urgent">Urgent</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                            <Tag className="w-3.5 h-3.5" />
                            <span>Customer Tags</span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(activeConversation.tags ?? []).map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 rounded"
                              >
                                {tag}
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveTag(tag)}
                                  className="text-slate-400 hover:text-red-600"
                                  aria-label={`Remove tag ${tag}`}
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <form onSubmit={(e) => void handleAddTag(e)} className="flex gap-1">
                            <input
                              type="text"
                              value={tagDraft}
                              onChange={(e) => setTagDraft(e.target.value)}
                              placeholder="Add tag..."
                              className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-200 rounded-md"
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              Add
                            </button>
                          </form>
                        </div>

                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                            <StickyNote className="w-3.5 h-3.5" />
                            <span>Internal Notes ({(activeConversation.internalNotes ?? []).length})</span>
                          </div>
                          <form onSubmit={(e) => void handleAddNote(e)} className="space-y-1.5">
                            <textarea
                              rows={2}
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="Private team note..."
                              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-md resize-none"
                            />
                            <button
                              type="submit"
                              disabled={!noteDraft.trim() || convActionBusy}
                              className="w-full py-1 text-xs font-medium bg-slate-900 text-white rounded-md disabled:opacity-50"
                            >
                              Save Note
                            </button>
                          </form>
                          <div className="space-y-1.5">
                            {(activeConversation.internalNotes ?? []).map((n) => (
                              <div
                                key={n.id}
                                className="p-2 bg-amber-50 border border-amber-200 rounded-md text-[11px] space-y-1"
                              >
                                <div className="text-slate-800 whitespace-pre-wrap break-words">
                                  {n.text}
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-amber-800">
                                  <span className="truncate">{n.author}</span>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateConv({ removeNoteId: n.id })}
                                    className="hover:text-red-700"
                                    title="Delete note"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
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

          {/* Connected Channels */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Messaging Channels</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Connect business messaging accounts via official API tokens only.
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
                          className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${PLATFORM_TINT[ch.platform]}`}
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

      <QuickOrderModal
        open={quickOrderTarget !== null}
        token={token}
        target={quickOrderTarget}
        onClose={() => setQuickOrderTarget(null)}
        onOrderSaved={({ order, customerName }) => {
          const convId = quickOrderTarget?.conversationId;
          setNotice(
            `Order ${order.orderCode} saved for ${customerName} in Social CRM.`
          );
          if (convId) {
            void handleMarkOrderedTag(convId);
          }
        }}
      />
    </div>
  );
}

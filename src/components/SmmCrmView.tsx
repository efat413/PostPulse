import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  MessageSquareText,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  StickyNote,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CrmCustomerCategory,
  CrmCustomerDetail,
  CrmCustomerSummary,
  CrmOrderStatus,
  CrmPlatform,
  SmmPlatformId,
} from '../types';
import { api, formatShortTime, safeExternalHref } from '../lib/api';
import { SMM_PLATFORM_BADGE_STYLE, SmmPlatformGlyph } from './SmmPlatformBadge';

interface SmmCrmViewProps {
  token: string;
}

const CRM_PLATFORMS: CrmPlatform[] = [
  'facebook',
  'instagram',
  'whatsapp',
  'telegram',
  'youtube',
  'tiktok',
  'linkedin',
  'x',
  'website',
];

const CRM_PLATFORM_LABEL: Record<CrmPlatform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  x: 'X',
  website: 'Website',
};

const CATEGORY_META: Record<
  CrmCustomerCategory,
  { label: string; style: string }
> = {
  new: { label: 'New', style: 'bg-sky-50 text-sky-700 border-sky-200' },
  potential: { label: 'Potential', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  interested: { label: 'Interested', style: 'bg-blue-50 text-blue-700 border-blue-200' },
  regular: { label: 'Regular', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  vip: { label: 'VIP', style: 'bg-amber-50 text-amber-800 border-amber-300' },
  pending_order: { label: 'Pending Order', style: 'bg-orange-50 text-orange-700 border-orange-200' },
  complaint: { label: 'Complaint', style: 'bg-red-50 text-red-700 border-red-200' },
};

const ORDER_STATUS_META: Record<CrmOrderStatus, { label: string; style: string }> = {
  pending: { label: 'Pending', style: 'bg-amber-50 text-amber-700 border-amber-200' },
  confirmed: { label: 'Confirmed', style: 'bg-blue-50 text-blue-700 border-blue-200' },
  processing: { label: 'Processing', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  shipped: { label: 'Shipped', style: 'bg-purple-50 text-purple-700 border-purple-200' },
  delivered: { label: 'Delivered', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelled: { label: 'Cancelled', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  refunded: { label: 'Refunded', style: 'bg-red-50 text-red-700 border-red-200' },
};

const ALL_CATEGORIES = Object.keys(CATEGORY_META) as CrmCustomerCategory[];
const ALL_ORDER_STATUSES = Object.keys(ORDER_STATUS_META) as CrmOrderStatus[];

function PlatformChip({ platform }: { platform: CrmPlatform }) {
  if (platform === 'telegram') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-sky-50 text-sky-700 border-sky-200 text-[11px] font-medium">
        <MessageSquare className="w-3 h-3" />
        Telegram
      </span>
    );
  }
  if (platform === 'website') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-slate-100 text-slate-700 border-slate-200 text-[11px] font-medium">
        <Globe className="w-3 h-3" />
        Website
      </span>
    );
  }
  const smm = platform as SmmPlatformId;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${SMM_PLATFORM_BADGE_STYLE[smm]}`}
    >
      <SmmPlatformGlyph platform={smm} className="w-3 h-3" />
      {CRM_PLATFORM_LABEL[platform]}
    </span>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isFollowUpOverdue(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getTime() <= Date.now();
}

function formatMoney(amount: number, currency = 'BDT'): string {
  if (!Number.isFinite(amount)) return `0 ${currency}`;
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
}

export function SmmCrmView({ token }: SmmCrmViewProps) {
  const [customers, setCustomers] = useState<CrmCustomerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CrmCustomerCategory>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | CrmPlatform>('all');
  const [followUpFilter, setFollowUpFilter] = useState<'all' | 'has_followup' | 'overdue'>('all');

  // Detail Drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CrmCustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<'profile' | 'orders' | 'messages' | 'comments'>(
    'profile'
  );

  // Profile Edit State inside Drawer
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editCategory, setEditCategory] = useState<CrmCustomerCategory>('new');
  const [editWebsiteId, setEditWebsiteId] = useState('');
  const [editWebsiteUrl, setEditWebsiteUrl] = useState('');
  const [editFollowUpAt, setEditFollowUpAt] = useState('');
  const [editFollowUpNote, setEditFollowUpNote] = useState('');
  const [newTagText, setNewTagText] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmDeleteCust, setConfirmDeleteCust] = useState(false);

  // Product Share Helper
  const [shareProductUrl, setShareProductUrl] = useState('');
  const [shareProductLabel, setShareProductLabel] = useState('');
  const [shareCopied, setShareCopied] = useState(false);

  // Order Form
  const [orderItems, setOrderItems] = useState('');
  const [orderAmount, setOrderAmount] = useState('');
  const [orderCurrency, setOrderCurrency] = useState('BDT');
  const [orderProductUrl, setOrderProductUrl] = useState('');
  const [orderStatus, setOrderStatus] = useState<CrmOrderStatus>('pending');
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);

  // Add Customer Modal
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addPlatform, setAddPlatform] = useState<CrmPlatform>('facebook');
  const [addHandle, setAddHandle] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addCategory, setAddCategory] = useState<CrmCustomerCategory>('new');
  const [addTags, setAddTags] = useState('');
  const [addWebsiteId, setAddWebsiteId] = useState('');
  const [addWebsiteUrl, setAddWebsiteUrl] = useState('');
  const [addFollowUpAt, setAddFollowUpAt] = useState('');
  const [addFollowUpNote, setAddFollowUpNote] = useState('');
  const [addSaving, setAddSaving] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getCrmCustomers(token);
      setCustomers(data.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load CRM customers.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const hydrateDetailForm = (d: CrmCustomerDetail) => {
    setEditName(d.customer.name);
    setEditPhone(d.customer.phone ?? '');
    setEditEmail(d.customer.email ?? '');
    setEditHandle(d.customer.handle ?? '');
    setEditCategory(d.customer.category);
    setEditWebsiteId(d.customer.websiteCustomerId ?? '');
    setEditWebsiteUrl(d.customer.websiteCustomerUrl ?? '');
    setEditFollowUpAt(toDatetimeLocalValue(d.customer.followUpAt));
    setEditFollowUpNote(d.customer.followUpNote ?? '');
  };

  const openCustomerDetail = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setDetailLoading(true);
      setConfirmDeleteCust(false);
      setError(null);
      try {
        const data = await api.getCrmCustomerDetail(token, id);
        setDetail(data);
        hydrateDetailForm(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load customer detail.');
      } finally {
        setDetailLoading(false);
      }
    },
    [token]
  );

  const refreshDetailAndList = useCallback(
    async (id: string) => {
      const [listData, detailData] = await Promise.all([
        api.getCrmCustomers(token),
        api.getCrmCustomerDetail(token, id),
      ]);
      setCustomers(listData.customers);
      setDetail(detailData);
      hydrateDetailForm(detailData);
    },
    [token]
  );

  const handleSyncFromInbox = async () => {
    setSyncing(true);
    setError(null);
    try {
      const res = await api.syncCrmFromInbox(token);
      await loadCustomers();
      showNotice(
        `Inbox sync complete: ${res.imported} imported, ${res.skipped} already existed. Profiles remain strictly separated per platform.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync from inbox.');
    } finally {
      setSyncing(false);
    }
  };

  const stats = useMemo(() => {
    const total = customers.length;
    const vipRegular = customers.filter(
      (c) => c.category === 'vip' || c.category === 'regular'
    ).length;
    const pendingOrders = customers.filter(
      (c) => c.category === 'pending_order' || c.lastOrderStatus === 'pending'
    ).length;
    const totalRevenue = customers.reduce((sum, c) => sum + (c.totalPurchase || 0), 0);
    const dueFollowUps = customers.filter((c) => isFollowUpOverdue(c.followUpAt)).length;
    return { total, vipRegular, pendingOrders, totalRevenue, dueFollowUps };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
      if (followUpFilter === 'has_followup' && !c.followUpAt) return false;
      if (followUpFilter === 'overdue' && !isFollowUpOverdue(c.followUpAt)) return false;

      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.handle ?? '').toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q) ||
        (c.websiteCustomerId ?? '').toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [customers, search, categoryFilter, platformFilter, followUpFilter]);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addName.trim()) return;
    setAddSaving(true);
    setError(null);
    try {
      const tags = addTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const { customer } = await api.createCrmCustomer(token, {
        name: addName.trim(),
        platform: addPlatform,
        handle: addHandle.trim() || undefined,
        phone: addPhone.trim() || undefined,
        email: addEmail.trim() || undefined,
        category: addCategory,
        tags: tags.length > 0 ? tags : undefined,
        websiteCustomerId: addWebsiteId.trim() || undefined,
        websiteCustomerUrl: addWebsiteUrl.trim() || undefined,
        followUpAt: addFollowUpAt ? new Date(addFollowUpAt).toISOString() : undefined,
        followUpNote: addFollowUpNote.trim() || undefined,
      });
      setAddOpen(false);
      setAddName('');
      setAddHandle('');
      setAddPhone('');
      setAddEmail('');
      setAddTags('');
      setAddWebsiteId('');
      setAddWebsiteUrl('');
      setAddFollowUpAt('');
      setAddFollowUpNote('');
      await loadCustomers();
      void openCustomerDetail(customer.id);
      showNotice(`Customer "${customer.name}" added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add customer.');
    } finally {
      setAddSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !editName.trim()) return;
    setSavingProfile(true);
    setError(null);
    try {
      await api.updateCrmCustomer(token, detail.customer.id, {
        name: editName.trim(),
        phone: editPhone.trim() || null,
        email: editEmail.trim() || null,
        handle: editHandle.trim() || null,
        category: editCategory,
        websiteCustomerId: editWebsiteId.trim() || null,
        websiteCustomerUrl: editWebsiteUrl.trim() || null,
        followUpAt: editFollowUpAt ? new Date(editFollowUpAt).toISOString() : null,
        followUpNote: editFollowUpNote.trim() || null,
      });
      await refreshDetailAndList(detail.customer.id);
      showNotice('Customer profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update customer.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const tag = newTagText.trim();
    if (!tag) return;
    if (detail.customer.tags.includes(tag)) {
      setNewTagText('');
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      await api.updateCrmCustomer(token, detail.customer.id, {
        tags: [...detail.customer.tags, tag],
      });
      setNewTagText('');
      await refreshDetailAndList(detail.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add tag.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!detail) return;
    setSavingProfile(true);
    setError(null);
    try {
      await api.updateCrmCustomer(token, detail.customer.id, {
        tags: detail.customer.tags.filter((t) => t !== tagToRemove),
      });
      await refreshDetailAndList(detail.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove tag.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !newNoteText.trim()) return;
    setSavingProfile(true);
    setError(null);
    try {
      await api.updateCrmCustomer(token, detail.customer.id, { addNote: newNoteText.trim() });
      setNewNoteText('');
      await refreshDetailAndList(detail.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add note.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRemoveNote = async (noteId: string) => {
    if (!detail) return;
    setSavingProfile(true);
    setError(null);
    try {
      await api.updateCrmCustomer(token, detail.customer.id, { removeNoteId: noteId });
      await refreshDetailAndList(detail.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove note.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!detail) return;
    setSavingProfile(true);
    setError(null);
    try {
      await api.deleteCrmCustomer(token, detail.customer.id);
      setSelectedId(null);
      setDetail(null);
      setConfirmDeleteCust(false);
      await loadCustomers();
      showNotice('Customer deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete customer.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !orderItems.trim()) return;
    const parsedAmount = Number(orderAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Enter a valid non-negative order amount.');
      return;
    }
    setCreatingOrder(true);
    setError(null);
    try {
      await api.createCrmOrder(token, {
        customerId: detail.customer.id,
        itemsSummary: orderItems.trim(),
        amount: parsedAmount,
        currency: orderCurrency.trim() || 'BDT',
        productUrl: orderProductUrl.trim() || null,
        status: orderStatus,
      });
      setOrderItems('');
      setOrderAmount('');
      setOrderProductUrl('');
      setOrderStatus('pending');
      await refreshDetailAndList(detail.customer.id);
      showNotice('Order recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order.');
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: CrmOrderStatus) => {
    if (!detail) return;
    setOrderBusyId(orderId);
    setError(null);
    try {
      await api.updateCrmOrder(token, orderId, { status });
      await refreshDetailAndList(detail.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update order status.');
    } finally {
      setOrderBusyId(null);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!detail) return;
    setOrderBusyId(orderId);
    setError(null);
    try {
      await api.deleteCrmOrder(token, orderId);
      await refreshDetailAndList(detail.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete order.');
    } finally {
      setOrderBusyId(null);
    }
  };

  const handleCopyProductShare = async () => {
    const cleanUrl = shareProductUrl.trim();
    if (!cleanUrl || !detail) return;
    const message = shareProductLabel.trim()
      ? `Hi ${detail.customer.name}, here is the link for ${shareProductLabel.trim()}: ${cleanUrl}`
      : `Hi ${detail.customer.name}, here is the product link: ${cleanUrl}`;
    try {
      await navigator.clipboard.writeText(message);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setError('Could not copy message to clipboard.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Privacy & Strict Rule Banner */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-blue-900">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
          <div>
            <span className="font-semibold">Isolated & Authorized CRM:</span> Profiles are created
            only from real authorized inbox interactions or manual entry. Cross-platform profiles
            are never auto-merged, and missing fields display{' '}
            <span className="font-medium">Not Available</span>.
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncFromInbox}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-white text-blue-700 text-xs font-medium hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync from Inbox
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Customer
          </button>
        </div>
      </div>

      {/* Notices & Errors */}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Total Customers
          </p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            VIP & Regular
          </p>
          <p className="text-2xl font-semibold text-amber-700 mt-1 tabular-nums">
            {stats.vipRegular}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Pending Orders
          </p>
          <p className="text-2xl font-semibold text-orange-600 mt-1 tabular-nums">
            {stats.pendingOrders}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Total Revenue
          </p>
          <p className="text-xl font-semibold text-emerald-700 mt-1.5 tabular-nums truncate">
            {stats.totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 md:col-span-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Due Follow-ups
          </p>
          <p
            className={`text-2xl font-semibold mt-1 tabular-nums ${
              stats.dueFollowUps > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {stats.dueFollowUps}
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, handle, phone, email, website ID, or tag..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | CrmCustomerCategory)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Categories</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_META[cat].label}
              </option>
            ))}
          </select>
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as 'all' | CrmPlatform)}
            className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Platforms</option>
            {CRM_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {CRM_PLATFORM_LABEL[p]}
              </option>
            ))}
          </select>
          <select
            value={followUpFilter}
            onChange={(e) =>
              setFollowUpFilter(e.target.value as 'all' | 'has_followup' | 'overdue')
            }
            className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Follow-ups</option>
            <option value="has_followup">Scheduled Follow-up</option>
            <option value="overdue">Overdue Follow-up</option>
          </select>
        </div>
      </div>

      {/* Customer List Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading customers...
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">No customers found</p>
              <p className="text-xs text-slate-500 mt-1">
                Sync authorized conversations from your Unified Inbox or add a customer manually.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleSyncFromInbox}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync from Inbox
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Customer
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Category & Tags</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Total Purchase</th>
                  <th className="px-4 py-3">Follow-up / Last Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCustomers.map((c) => {
                  const avatarHref = c.avatarUrl ? safeExternalHref(c.avatarUrl) : null;
                  const overdue = isFollowUpOverdue(c.followUpAt);
                  const catMeta = CATEGORY_META[c.category] ?? CATEGORY_META.new;
                  const isSelected = selectedId === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => void openCustomerDetail(c.id)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-[180px]">
                          {avatarHref ? (
                            <img
                              src={avatarHref}
                              alt={c.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                              {getInitials(c.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{c.name}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {c.handle || c.websiteCustomerId || '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <PlatformChip platform={c.platform} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-0.5 text-[11px] min-w-[140px]">
                          <p className={c.phone ? 'text-slate-700' : 'text-slate-400'}>
                            {c.phone || 'Phone: Not Available'}
                          </p>
                          <p className={`truncate max-w-[190px] ${c.email ? 'text-slate-600' : 'text-slate-400'}`}>
                            {c.email || 'Email: Not Available'}
                          </p>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 items-center max-w-[220px]">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${catMeta.style}`}
                          >
                            {catMeta.label}
                          </span>
                          {c.tags.slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]"
                            >
                              #{tag}
                            </span>
                          ))}
                          {c.tags.length > 2 && (
                            <span className="text-[10px] text-slate-400">
                              +{c.tags.length - 2}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-800">{c.orderCount}</span>
                        {c.lastOrderStatus && (
                          <div className="text-[10px] text-slate-500 capitalize">
                            {ORDER_STATUS_META[c.lastOrderStatus]?.label ?? c.lastOrderStatus}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {c.totalPurchase.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="space-y-0.5 text-[11px]">
                          {c.followUpAt ? (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                overdue
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}
                            >
                              <Bell className="w-2.5 h-2.5" />
                              {overdue ? 'Due: ' : ''}
                              {formatShortTime(c.followUpAt)}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[10px]">No follow-up</span>
                          )}
                          <p className="text-[10px] text-slate-500">
                            Last: {formatShortTime(c.lastContactAt)}
                          </p>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Detail Drawer */}
      {selectedId && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
          onClick={() => setSelectedId(null)}
        >
          <aside
            className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70">
              {detail ? (
                <div className="flex items-center gap-3 min-w-0">
                  {detail.customer.avatarUrl && safeExternalHref(detail.customer.avatarUrl) ? (
                    <img
                      src={safeExternalHref(detail.customer.avatarUrl)!}
                      alt={detail.customer.name}
                      className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                      {getInitials(detail.customer.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-semibold text-slate-900 truncate">
                        {detail.customer.name}
                      </h2>
                      <PlatformChip platform={detail.customer.platform} />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      First contact: {formatShortTime(detail.customer.firstContactAt)} · Last:{' '}
                      {formatShortTime(detail.customer.lastContactAt)}
                    </p>
                  </div>
                </div>
              ) : (
                <span className="text-sm font-semibold text-slate-700">Customer Details</span>
              )}
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !detail ? (
              <div className="flex-1 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading customer history...
              </div>
            ) : (
              <>
                {/* Drawer Sub-tabs */}
                <div className="px-5 py-2.5 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
                  {(
                    [
                      { id: 'profile', label: 'Profile & Notes' },
                      { id: 'orders', label: `Orders (${detail.orders.length})` },
                      { id: 'messages', label: `Messages (${detail.messageHistory.length})` },
                      { id: 'comments', label: `Comments (${detail.commentHistory.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDetailTab(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                        detailTab === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {detailTab === 'profile' && (
                    <>
                      {/* Editable Profile Form */}
                      <form
                        onSubmit={handleSaveProfile}
                        className="rounded-xl border border-slate-200 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                            Customer Profile
                          </h3>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            Total Spend:{' '}
                            <strong className="text-emerald-700">
                              {detail.customer.totalPurchase.toLocaleString(undefined, {
                                maximumFractionDigits: 2,
                              })}
                            </strong>
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">Name</label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              required
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Category
                            </label>
                            <select
                              value={editCategory}
                              onChange={(e) =>
                                setEditCategory(e.target.value as CrmCustomerCategory)
                              }
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-blue-500"
                            >
                              {ALL_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {CATEGORY_META[cat].label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="flex items-center gap-1 text-[11px] text-slate-500 mb-1">
                              <Phone className="w-3 h-3" /> Phone (optional)
                            </label>
                            <input
                              type="text"
                              value={editPhone}
                              onChange={(e) => setEditPhone(e.target.value)}
                              placeholder="Not Available"
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div>
                            <label className="flex items-center gap-1 text-[11px] text-slate-500 mb-1">
                              <Mail className="w-3 h-3" /> Email (optional)
                            </label>
                            <input
                              type="email"
                              value={editEmail}
                              onChange={(e) => setEditEmail(e.target.value)}
                              placeholder="Not Available"
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Social Handle / Username
                            </label>
                            <input
                              type="text"
                              value={editHandle}
                              onChange={(e) => setEditHandle(e.target.value)}
                              placeholder="@handle"
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        {/* Manual Website Customer Link */}
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                              <Link2 className="w-3 h-3" />
                              Link with Website Customer (Manual)
                            </p>
                            {detail.customer.websiteCustomerUrl &&
                              safeExternalHref(detail.customer.websiteCustomerUrl) && (
                                <a
                                  href={safeExternalHref(detail.customer.websiteCustomerUrl)!}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"
                                >
                                  Open Profile
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editWebsiteId}
                              onChange={(e) => setEditWebsiteId(e.target.value)}
                              placeholder="Website Customer ID"
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                            <input
                              type="url"
                              value={editWebsiteUrl}
                              onChange={(e) => setEditWebsiteUrl(e.target.value)}
                              placeholder="https://store.example.com/customers/123"
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        {/* Follow-up Reminder */}
                        <div className="pt-2 border-t border-slate-100 space-y-2">
                          <p className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                            <CalendarClock className="w-3 h-3" />
                            Follow-up Reminder
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="datetime-local"
                              value={editFollowUpAt}
                              onChange={(e) => setEditFollowUpAt(e.target.value)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                            <input
                              type="text"
                              value={editFollowUpNote}
                              onChange={(e) => setEditFollowUpNote(e.target.value)}
                              placeholder="Follow-up note..."
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        <div className="pt-2 flex items-center justify-end gap-2">
                          <button
                            type="submit"
                            disabled={savingProfile}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                          >
                            {savingProfile && <Loader2 className="w-3 h-3 animate-spin" />}
                            Save Profile
                          </button>
                        </div>
                      </form>

                      {/* Product Link Sharing Helper */}
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
                        <h3 className="text-xs font-semibold text-emerald-900 inline-flex items-center gap-1.5">
                          <ShoppingBag className="w-3.5 h-3.5" />
                          Product Link Sharing
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={shareProductLabel}
                            onChange={(e) => setShareProductLabel(e.target.value)}
                            placeholder="Product name (optional)"
                            className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                          />
                          <input
                            type="url"
                            value={shareProductUrl}
                            onChange={(e) => setShareProductUrl(e.target.value)}
                            placeholder="https://shop.example.com/product"
                            className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!shareProductUrl.trim()}
                          onClick={handleCopyProductShare}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                        >
                          {shareCopied ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {shareCopied ? 'Share Message Copied' : 'Copy Share Message'}
                        </button>
                      </div>

                      {/* Tags */}
                      <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                        <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5" />
                          Customer Tags
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {detail.customer.tags.length === 0 ? (
                            <span className="text-[11px] text-slate-400">No tags yet.</span>
                          ) : (
                            detail.customer.tags.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px]"
                              >
                                #{tag}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag(tag)}
                                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))
                          )}
                        </div>
                        <form onSubmit={handleAddTag} className="flex gap-2">
                          <input
                            type="text"
                            value={newTagText}
                            onChange={(e) => setNewTagText(e.target.value)}
                            placeholder="Add tag (e.g. wholesale, dhaka)..."
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                          />
                          <button
                            type="submit"
                            disabled={savingProfile || !newTagText.trim()}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            Add Tag
                          </button>
                        </form>
                      </div>

                      {/* Notes */}
                      <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                        <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <StickyNote className="w-3.5 h-3.5" />
                          Customer Notes
                        </h3>
                        <form onSubmit={handleAddNote} className="flex gap-2">
                          <input
                            type="text"
                            value={newNoteText}
                            onChange={(e) => setNewNoteText(e.target.value)}
                            placeholder="Write an internal note..."
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                          />
                          <button
                            type="submit"
                            disabled={savingProfile || !newNoteText.trim()}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                          >
                            Add Note
                          </button>
                        </form>
                        {detail.customer.notes.length === 0 ? (
                          <p className="text-[11px] text-slate-400">No notes added yet.</p>
                        ) : (
                          <div className="space-y-2">
                            {detail.customer.notes.map((n) => (
                              <div
                                key={n.id}
                                className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 flex items-start justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs text-slate-800 whitespace-pre-wrap">
                                    {n.text}
                                  </p>
                                  <p className="text-[10px] text-slate-400 mt-0.5">
                                    {n.author} · {formatShortTime(n.createdAt)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveNote(n.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Danger Zone */}
                      <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                        {confirmDeleteCust ? (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-red-700 font-medium">
                              Delete customer and all their orders?
                            </span>
                            <button
                              type="button"
                              disabled={savingProfile}
                              onClick={handleDeleteCustomer}
                              className="px-3 py-1 rounded-lg bg-red-600 text-white font-medium cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCust(false)}
                              className="px-3 py-1 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCust(true)}
                            className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 font-medium cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Customer Profile
                          </button>
                        )}
                      </div>
                    </>
                  )}

                  {detailTab === 'orders' && (
                    <div className="space-y-4">
                      {/* Create Order Form */}
                      <form
                        onSubmit={handleCreateOrder}
                        className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50"
                      >
                        <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5" />
                          Create Order for {detail.customer.name}
                        </h3>
                        <input
                          type="text"
                          value={orderItems}
                          onChange={(e) => setOrderItems(e.target.value)}
                          placeholder="Items summary (e.g. 2x Cotton Shirt Size L)"
                          required
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-blue-500"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={orderAmount}
                            onChange={(e) => setOrderAmount(e.target.value)}
                            placeholder="Amount"
                            required
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-blue-500"
                          />
                          <input
                            type="text"
                            value={orderCurrency}
                            onChange={(e) => setOrderCurrency(e.target.value.toUpperCase())}
                            placeholder="BDT"
                            maxLength={8}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-blue-500"
                          />
                          <select
                            value={orderStatus}
                            onChange={(e) => setOrderStatus(e.target.value as CrmOrderStatus)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-blue-500"
                          >
                            {ALL_ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {ORDER_STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <input
                          type="url"
                          value={orderProductUrl}
                          onChange={(e) => setOrderProductUrl(e.target.value)}
                          placeholder="Optional product URL (https://...)"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={creatingOrder || !orderItems.trim()}
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                          >
                            {creatingOrder && <Loader2 className="w-3 h-3 animate-spin" />}
                            Save Order
                          </button>
                        </div>
                      </form>

                      {/* Order History */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <h4 className="font-semibold text-slate-800">Previous Orders</h4>
                          <span className="text-slate-500 tabular-nums">
                            Total Purchase (excl. cancelled/refunded):{' '}
                            <strong className="text-emerald-700">
                              {detail.customer.totalPurchase.toLocaleString(undefined, {
                                maximumFractionDigits: 2,
                              })}
                            </strong>
                          </span>
                        </div>

                        {detail.orders.length === 0 ? (
                          <p className="text-xs text-slate-400 text-center py-6 border border-dashed border-slate-200 rounded-xl">
                            No orders recorded for this customer yet.
                          </p>
                        ) : (
                          detail.orders.map((ord) => {
                            const productHref = ord.productUrl
                              ? safeExternalHref(ord.productUrl)
                              : null;
                            return (
                              <div
                                key={ord.id}
                                className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-mono text-[11px] font-semibold text-slate-900">
                                        {ord.orderCode}
                                      </span>
                                      <span className="text-[11px] text-slate-400">
                                        {formatShortTime(ord.createdAt)}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-800 mt-1">
                                      {ord.itemsSummary}
                                    </p>
                                    {productHref && (
                                      <a
                                        href={productHref}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline mt-1"
                                      >
                                        View Product <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                  </div>
                                  <div className="text-right shrink-0 space-y-1.5">
                                    <p className="text-xs font-semibold text-slate-900 tabular-nums">
                                      {formatMoney(ord.amount, ord.currency)}
                                    </p>
                                    <div className="flex items-center gap-1">
                                      <select
                                        value={ord.status}
                                        disabled={orderBusyId === ord.id}
                                        onChange={(e) =>
                                          handleUpdateOrderStatus(
                                            ord.id,
                                            e.target.value as CrmOrderStatus
                                          )
                                        }
                                        className={`px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                                          ORDER_STATUS_META[ord.status]?.style ?? ''
                                        }`}
                                      >
                                        {ALL_ORDER_STATUSES.map((st) => (
                                          <option key={st} value={st}>
                                            {ORDER_STATUS_META[st].label}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        disabled={orderBusyId === ord.id}
                                        onClick={() => handleDeleteOrder(ord.id)}
                                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                        title="Delete order"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {detailTab === 'messages' && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        Showing real authorized messages strictly matching{' '}
                        <strong>{CRM_PLATFORM_LABEL[detail.customer.platform]}</strong> account ID
                        (no cross-platform merging).
                      </p>
                      {detail.messageHistory.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8 border border-dashed border-slate-200 rounded-xl">
                          No linked message history found for this platform account.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {detail.messageHistory.map((m) => (
                            <div
                              key={m.id}
                              className={`rounded-xl px-3.5 py-2.5 text-xs max-w-[88%] ${
                                m.direction === 'outbound'
                                  ? 'ml-auto bg-slate-900 text-white'
                                  : 'bg-slate-100 text-slate-900'
                              }`}
                            >
                              <p className="whitespace-pre-wrap">{m.text}</p>
                              <p
                                className={`text-[10px] mt-1 ${
                                  m.direction === 'outbound' ? 'text-slate-300' : 'text-slate-400'
                                }`}
                              >
                                {m.direction === 'outbound' ? 'Sent' : 'Received'} ·{' '}
                                {formatShortTime(m.createdAt)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {detailTab === 'comments' && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <MessageSquareText className="w-3.5 h-3.5" />
                        Showing real comments strictly matching{' '}
                        <strong>{CRM_PLATFORM_LABEL[detail.customer.platform]}</strong> + exact
                        author name.
                      </p>
                      {detail.commentHistory.length === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-8 border border-dashed border-slate-200 rounded-xl">
                          No linked comment history found for this customer.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {detail.commentHistory.map((cm) => (
                            <div
                              key={cm.id}
                              className="rounded-xl border border-slate-200 p-3 space-y-1 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-slate-500 truncate">
                                  {cm.postTitle || 'Untitled Post'}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                                    cm.replied
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {cm.replied ? 'Replied' : 'Unreplied'}
                                </span>
                              </div>
                              <p className="text-slate-800 whitespace-pre-wrap">{cm.text}</p>
                              <p className="text-[10px] text-slate-400">
                                {formatShortTime(cm.commentedAt)}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {/* Add Customer Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomer}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Add Customer Manually</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Platform
                </label>
                <select
                  value={addPlatform}
                  onChange={(e) => setAddPlatform(e.target.value as CrmPlatform)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-blue-500"
                >
                  {CRM_PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {CRM_PLATFORM_LABEL[p]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Category
                </label>
                <select
                  value={addCategory}
                  onChange={(e) => setAddCategory(e.target.value as CrmCustomerCategory)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-blue-500"
                >
                  {ALL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Handle (optional)
                </label>
                <input
                  type="text"
                  value={addHandle}
                  onChange={(e) => setAddHandle(e.target.value)}
                  placeholder="@handle"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Phone (optional)
                </label>
                <input
                  type="text"
                  value={addPhone}
                  onChange={(e) => setAddPhone(e.target.value)}
                  placeholder="+880..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={addTags}
                  onChange={(e) => setAddTags(e.target.value)}
                  placeholder="vip, dhaka"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Website Customer ID
                </label>
                <input
                  type="text"
                  value={addWebsiteId}
                  onChange={(e) => setAddWebsiteId(e.target.value)}
                  placeholder="CUST-1024"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Website Profile URL
                </label>
                <input
                  type="url"
                  value={addWebsiteUrl}
                  onChange={(e) => setAddWebsiteUrl(e.target.value)}
                  placeholder="https://store.example.com/..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Follow-up Date/Time
                </label>
                <input
                  type="datetime-local"
                  value={addFollowUpAt}
                  onChange={(e) => setAddFollowUpAt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Follow-up Note
                </label>
                <input
                  type="text"
                  value={addFollowUpNote}
                  onChange={(e) => setAddFollowUpNote(e.target.value)}
                  placeholder="Call back about order..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addSaving || !addName.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {addSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Add Customer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

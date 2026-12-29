import React, { useEffect, useState } from 'react';
import {
  CloudUpload,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type {
  AdminBackendOverview,
  SiteConfig,
  SystemKeyPingItem,
  UserApprovalStatus,
  UserProfile,
} from '../types';
import { AdminCmsSection } from './admin/AdminCmsSection';
import { AdminDeploySection } from './admin/AdminDeploySection';
import { AdminMembersSection } from './admin/AdminMembersSection';
import { AdminOverviewSection, type AdminSectionTab } from './admin/AdminOverviewSection';
import { AdminSystemSection, type SystemSubView } from './admin/AdminSystemSection';

export interface AdminConsoleMeta {
  pendingUsers: number;
  totalUsers: number;
  postsCount: number;
  nichesCount: number;
  dbConnected: boolean;
  uptimeSeconds: number;
  routesCount: number;
  geminiSlots: number;
}

interface BackendAdminViewProps {
  initialAdminToken?: string | null;
  activeTab?: AdminSectionTab;
  hideSidebar?: boolean;
  onTabChange?: (tab: AdminSectionTab) => void;
  onMetaChange?: (meta: AdminConsoleMeta | null) => void;
  onBack?: () => void;
  onSiteConfigUpdated?: (config: SiteConfig) => void;
  onOpenWorkspace?: (userToken: string, adminUser: UserProfile, adminToken: string) => void;
}

export function BackendAdminView({
  initialAdminToken = null,
  activeTab,
  hideSidebar = false,
  onTabChange,
  onMetaChange,
  onBack,
  onSiteConfigUpdated,
  onOpenWorkspace,
}: BackendAdminViewProps) {
  const [adminToken, setAdminToken] = useState<string | null>(initialAdminToken);
  const [overview, setOverview] = useState<AdminBackendOverview | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [launchingWorkspace, setLaunchingWorkspace] = useState(false);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [userActionNotice, setUserActionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [internalTab, setInternalTab] = useState<AdminSectionTab>(() => {
    try {
      const saved = window.localStorage.getItem('postpulse_admin_tab_v1') as AdminSectionTab | null;
      if (saved && ['overview', 'members', 'cms', 'system', 'deploy'].includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'overview';
  });
  const tab = activeTab ?? internalTab;
  const setTab = (next: AdminSectionTab) => {
    if (onTabChange) {
      onTabChange(next);
    } else {
      setInternalTab(next);
    }
  };
  const [systemSubView, setSystemSubView] = useState<SystemSubView>(() => {
    try {
      const saved = window.localStorage.getItem('postpulse_admin_subview_v1') as SystemSubView | null;
      if (saved && ['database', 'runtime', 'routes'].includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'database';
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('postpulse_admin_tab_v1', tab);
    } catch {
      // Ignore storage errors
    }
  }, [tab]);

  useEffect(() => {
    try {
      window.localStorage.setItem('postpulse_admin_subview_v1', systemSubView);
    } catch {
      // Ignore storage errors
    }
  }, [systemSubView]);

  useEffect(() => {
    if (!onMetaChange) return;
    if (!overview) {
      onMetaChange(null);
      return;
    }
    onMetaChange({
      pendingUsers: overview.counts.pendingUsers,
      totalUsers: overview.counts.users,
      postsCount: overview.counts.posts,
      nichesCount: overview.siteConfig.niches.length,
      dbConnected: Boolean(overview.runtime.database?.connected),
      uptimeSeconds: overview.runtime.uptimeSeconds || 0,
      routesCount: overview.routes.length,
      geminiSlots: overview.runtime.geminiKeySlotsConfigured,
    });
  }, [overview, onMetaChange]);

  const [cmsForm, setCmsForm] = useState<SiteConfig | null>(null);
  const [highlightsText, setHighlightsText] = useState('');
  const [nichesText, setNichesText] = useState('');
  const [cmsSaving, setCmsSaving] = useState(false);
  const [cmsNotice, setCmsNotice] = useState<string | null>(null);
  const [cmsError, setCmsError] = useState<string | null>(null);

  const [pingScope, setPingScope] = useState<'all' | 'gemini' | null>(null);
  const [pingItems, setPingItems] = useState<SystemKeyPingItem[] | null>(null);
  const [pingCheckedAt, setPingCheckedAt] = useState<string | null>(null);
  const [pingError, setPingError] = useState<string | null>(null);

  async function handlePingKeys(scope: 'all' | 'gemini' = 'all') {
    if (!adminToken) return;
    setPingScope(scope);
    setPingError(null);
    try {
      const res = await api.pingAdminKeys(adminToken, scope);
      setPingItems((prev) => {
        if (scope === 'all' || !prev) return res.items;
        const nonGemini = prev.filter((item) => item.service !== 'gemini');
        return [...res.items, ...nonGemini];
      });
      setPingCheckedAt(res.checkedAt);
    } catch (err) {
      setPingError(err instanceof ApiError ? err.message : 'Unable to run API key ping test.');
    } finally {
      setPingScope(null);
    }
  }

  function syncCmsDraft(cfg: SiteConfig) {
    setCmsForm(cfg);
    setHighlightsText(cfg.heroHighlights.join('\n'));
    setNichesText(cfg.niches.join('\n'));
  }

  async function loadOverview(tokenToUse: string) {
    setBusy(true);
    setError(null);
    try {
      const data = await api.getAdminOverview(tokenToUse);
      setOverview(data);
      syncCmsDraft(data.siteConfig);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAdminToken(null);
        setOverview(null);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to fetch backend overview.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialAdminToken) {
      setAdminToken(initialAdminToken);
      void loadOverview(initialAdminToken);
    }
  }, [initialAdminToken]);

  async function handleAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.loginAdmin({ email, password });
      setAdminToken(res.adminToken);
      setPassword('');
      setPingItems(null);
      setPingCheckedAt(null);
      setPingError(null);
      await loadOverview(res.adminToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Admin authentication failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLaunchWorkspace() {
    if (!adminToken || !onOpenWorkspace) return;
    setLaunchingWorkspace(true);
    setError(null);
    try {
      const res = await api.openAdminWorkspace(adminToken);
      onOpenWorkspace(res.token, res.user, adminToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open publishing studio.');
    } finally {
      setLaunchingWorkspace(false);
    }
  }

  async function handleApprovalChange(userId: string, nextStatus: UserApprovalStatus) {
    if (!adminToken) return;
    setApprovalBusyId(userId);
    setError(null);
    setUserActionNotice(null);
    try {
      await api.updateUserApproval(adminToken, userId, nextStatus);
      await loadOverview(adminToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user status.');
    } finally {
      setApprovalBusyId(null);
    }
  }

  async function handleResetUserPassword(userId: string, newPassword: string): Promise<boolean> {
    if (!adminToken) return false;
    setResetBusy(true);
    setError(null);
    setUserActionNotice(null);
    try {
      const res = await api.resetUserPassword(adminToken, userId, newPassword);
      setUserActionNotice(res.message);
      await loadOverview(adminToken);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset user password.');
      return false;
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSaveCms(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken || !cmsForm) return;
    setCmsSaving(true);
    setCmsNotice(null);
    setCmsError(null);
    try {
      const parsedHighlights = highlightsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedNiches = nichesText
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: Partial<SiteConfig> = {
        ...cmsForm,
        heroHighlights: parsedHighlights.length > 0 ? parsedHighlights : cmsForm.heroHighlights,
        niches: parsedNiches.length > 0 ? parsedNiches : cmsForm.niches,
      };
      const res = await api.updateSiteConfig(adminToken, { siteConfig: payload });
      syncCmsDraft(res.siteConfig);
      if (overview) {
        setOverview({ ...overview, siteConfig: res.siteConfig });
      }
      onSiteConfigUpdated?.(res.siteConfig);
      setCmsNotice('Live site copy, navigation labels, and topic niches saved.');
    } catch (err) {
      setCmsError(err instanceof ApiError ? err.message : 'Failed to save CMS settings.');
    } finally {
      setCmsSaving(false);
    }
  }

  async function handleResetCms() {
    if (!adminToken) return;
    setCmsSaving(true);
    setCmsNotice(null);
    setCmsError(null);
    try {
      const res = await api.updateSiteConfig(adminToken, { reset: true });
      syncCmsDraft(res.siteConfig);
      if (overview) {
        setOverview({ ...overview, siteConfig: res.siteConfig });
      }
      onSiteConfigUpdated?.(res.siteConfig);
      setCmsNotice('Restored default site copy and topic niches.');
    } catch (err) {
      setCmsError(err instanceof ApiError ? err.message : 'Failed to reset CMS settings.');
    } finally {
      setCmsSaving(false);
    }
  }

  if (adminToken && !overview) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center mx-auto">
            <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              {busy ? 'Loading Admin Console...' : 'Unable to load Admin Console'}
            </h2>
            <p className="text-xs text-slate-500 break-words">
              {error ?? 'Connecting to Cloudflare D1 backend telemetry.'}
            </p>
          </div>
          {!busy && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => loadOverview(adminToken)}
                className="px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminToken(null);
                  setError(null);
                }}
                className="px-4 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors"
              >
                Lock Console
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!adminToken || !overview) {
    return (
      <div className="max-w-lg mx-auto py-4 sm:py-8">
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 break-words">
                  Admin Console Login
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  Sign in with your admin email and password to manage members, site text, and your publishing workspace.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleAdminSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@yourdomain.com"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Admin Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-w-[200px] py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>{busy ? 'Verifying...' : 'Sign In to Admin Console'}</span>
              </button>
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="py-2.5 px-4 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  Back
                </button>
              )}
            </div>
          </form>

          <p className="text-xs text-slate-500 border-t border-slate-200 pt-4 leading-relaxed">
            For production deployment, configure <span className="font-mono">ADMIN_EMAIL</span> and{' '}
            <span className="font-mono">ADMIN_PASSCODE</span> in Cloudflare Secrets or environment
            variables.
          </p>
        </div>
      </div>
    );
  }

  const adminNavItems = [
    {
      id: 'overview' as const,
      label: 'Overview',
      meta: 'Charts & health',
      icon: LayoutGrid,
      count: undefined as string | undefined,
    },
    {
      id: 'members' as const,
      label: 'Members',
      meta:
        overview.counts.pendingUsers > 0
          ? `${overview.counts.pendingUsers} pending review`
          : 'Directory & access',
      icon: Users,
      count: String(overview.counts.users),
      alert: overview.counts.pendingUsers > 0,
    },
    {
      id: 'cms' as const,
      label: 'Site & Niches',
      meta: `${overview.siteConfig.niches.length} live niches`,
      icon: SlidersHorizontal,
      count: undefined as string | undefined,
    },
    {
      id: 'system' as const,
      label: 'Data & System',
      meta: overview.runtime.database?.connected ? 'Cloudflare D1' : 'Preview fallback',
      icon: Database,
      count: String(overview.counts.posts),
    },
    {
      id: 'deploy' as const,
      label: 'Deployment',
      meta: 'Worker & Wrangler',
      icon: CloudUpload,
      count: undefined as string | undefined,
    },
  ];

  const activeNavItem = adminNavItems.find((item) => item.id === tab) ?? adminNavItems[0];
  const formattedUptime = (() => {
    const total = Math.max(0, overview.runtime.uptimeSeconds || 0);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  })();

  return (
    <div className="space-y-6 min-w-0">
      {/* Admin Command Header: compact single-row toolbar when unified sidebar is active */}
      {hideSidebar ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight truncate">
              {activeNavItem.label}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono text-slate-700 dark:text-slate-300 break-all">
                {overview.adminEmail}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {overview.runtime.database?.connected ? 'D1 Connected' : 'D1 Fallback'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {overview.runtime.geminiKeySlotsConfigured} AI key(s)
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono tabular-nums ${
                  overview.counts.pendingUsers > 0
                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                    : ''
                }`}
              >
                {overview.counts.pendingUsers} pending
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenWorkspace && (
              <button
                type="button"
                disabled={launchingWorkspace}
                onClick={handleLaunchWorkspace}
                className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>
                  {launchingWorkspace ? 'Opening...' : 'Publishing Studio'}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => loadOverview(adminToken)}
              className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminToken(null);
                setOverview(null);
                setUserActionNotice(null);
                setCmsNotice(null);
                setCmsError(null);
                setPingItems(null);
                setPingCheckedAt(null);
                setPingError(null);
                try {
                  window.localStorage.removeItem('postpulse_admin_tab_v1');
                  window.localStorage.removeItem('postpulse_admin_subview_v1');
                } catch {
                  // Ignore storage errors
                }
              }}
              className="px-3 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Lock
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span>Admin Console</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {activeNavItem.label}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Platform Administration
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono text-slate-700 dark:text-slate-300 break-all">
                {overview.adminEmail}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {overview.runtime.database?.connected ? 'D1 Connected' : 'D1 Unconfigured'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {overview.runtime.geminiKeySlotsConfigured} AI key slot(s)
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {overview.counts.pendingUsers} pending
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenWorkspace && (
              <button
                type="button"
                disabled={launchingWorkspace}
                onClick={handleLaunchWorkspace}
                className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>
                  {launchingWorkspace ? 'Opening...' : 'Publishing Studio'}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => loadOverview(adminToken)}
              className="px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminToken(null);
                setOverview(null);
                setUserActionNotice(null);
                setCmsNotice(null);
                setCmsError(null);
                setPingItems(null);
                setPingCheckedAt(null);
                setPingError(null);
                try {
                  window.localStorage.removeItem('postpulse_admin_tab_v1');
                  window.localStorage.removeItem('postpulse_admin_subview_v1');
                } catch {
                  // Ignore storage errors
                }
              }}
              className="px-3.5 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Lock
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      {!hideSidebar && (
        <div className="flex xl:hidden items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-xl overflow-x-auto max-w-full">
          {adminNavItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                  setCmsNotice(null);
                  setCmsError(null);
                }}
                className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.alert && (
                  <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    ({overview.counts.pendingUsers})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Content Layout: full-width when unified sidebar controls navigation, or two-pane standalone */}
      <div
        className={
          hideSidebar
            ? 'min-w-0 space-y-6'
            : 'grid grid-cols-1 xl:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start'
        }
      >
        {!hideSidebar && (
          <aside className="hidden xl:flex flex-col sticky top-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 gap-3">
            <nav className="space-y-1" aria-label="Admin sections">
              {adminNavItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setError(null);
                      setCmsNotice(null);
                      setCmsError(null);
                    }}
                    className={`w-full px-3 py-2.5 rounded-lg text-left transition-colors flex items-start gap-2.5 ${
                      active
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 mt-0.5 opacity-90" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate">{item.label}</span>
                        {item.count && (
                          <span
                            className={`font-mono tabular-nums text-[11px] ${
                              active
                                ? 'text-white/80'
                                : item.alert
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                  : 'text-slate-400'
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] truncate mt-0.5 ${
                          active ? 'text-white/75' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.meta}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>

            <dl className="pt-3 border-t border-slate-200 dark:border-slate-800 px-2 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Database</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {overview.runtime.database?.connected ? 'D1 Live' : 'Fallback'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Uptime</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {formattedUptime}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Routes</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {overview.routes.length}
                </dd>
              </div>
            </dl>
          </aside>
        )}

        <div className="min-w-0 space-y-6">
          {tab === 'overview' && (
            <AdminOverviewSection
              overview={overview}
              approvalBusyId={approvalBusyId}
              launchingWorkspace={launchingWorkspace}
              hasWorkspaceLauncher={Boolean(onOpenWorkspace)}
              pingScope={pingScope}
              pingItems={pingItems}
              pingCheckedAt={pingCheckedAt}
              pingError={pingError}
              onPingKeys={handlePingKeys}
              onApprovalChange={handleApprovalChange}
              onNavigateTab={(nextTab, nextSubView) => {
                setTab(nextTab);
                if (nextSubView) {
                  setSystemSubView(nextSubView);
                }
                setError(null);
              }}
              onOpenWorkspace={handleLaunchWorkspace}
            />
          )}

          {tab === 'members' && (
            <AdminMembersSection
              users={overview.tables.users}
              approvalBusyId={approvalBusyId}
              resetBusy={resetBusy}
              userActionNotice={userActionNotice}
              onDismissNotice={() => setUserActionNotice(null)}
              onApprovalChange={handleApprovalChange}
              onResetPasswordSubmit={handleResetUserPassword}
            />
          )}

          {tab === 'cms' && cmsForm && (
            <AdminCmsSection
              cmsForm={cmsForm}
              highlightsText={highlightsText}
              nichesText={nichesText}
              cmsSaving={cmsSaving}
              cmsNotice={cmsNotice}
              cmsError={cmsError}
              onUpdateCmsForm={setCmsForm}
              onUpdateHighlightsText={setHighlightsText}
              onUpdateNichesText={setNichesText}
              onSaveCms={handleSaveCms}
              onResetCms={handleResetCms}
            />
          )}

          {tab === 'system' && (
            <AdminSystemSection
              overview={overview}
              adminToken={adminToken}
              subView={systemSubView}
              onSubViewChange={setSystemSubView}
              pingScope={pingScope}
              pingItems={pingItems}
              pingCheckedAt={pingCheckedAt}
              pingError={pingError}
              onPingKeys={handlePingKeys}
              onRefreshOverview={() => loadOverview(adminToken)}
            />
          )}

          {tab === 'deploy' && <AdminDeploySection />}
        </div>
      </div>
    </div>
  );
}

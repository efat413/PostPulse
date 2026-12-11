import React, { useEffect, useState } from 'react';
import {
  CloudUpload,
  Database,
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
  AdminStatus,
  SiteConfig,
  UserApprovalStatus,
  UserProfile,
} from '../types';
import { AdminCmsSection } from './admin/AdminCmsSection';
import { AdminDeploySection } from './admin/AdminDeploySection';
import { AdminMembersSection } from './admin/AdminMembersSection';
import { AdminOverviewSection, type AdminSectionTab } from './admin/AdminOverviewSection';
import { AdminSystemSection } from './admin/AdminSystemSection';

interface BackendAdminViewProps {
  initialAdminToken?: string | null;
  onBack?: () => void;
  onSiteConfigUpdated?: (config: SiteConfig) => void;
  onOpenWorkspace?: (userToken: string, adminUser: UserProfile, adminToken: string) => void;
}

export function BackendAdminView({
  initialAdminToken = null,
  onBack,
  onSiteConfigUpdated,
  onOpenWorkspace,
}: BackendAdminViewProps) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(initialAdminToken);
  const [overview, setOverview] = useState<AdminBackendOverview | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [launchingWorkspace, setLaunchingWorkspace] = useState(false);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [userActionNotice, setUserActionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminSectionTab>('overview');

  const [cmsForm, setCmsForm] = useState<SiteConfig | null>(null);
  const [highlightsText, setHighlightsText] = useState('');
  const [nichesText, setNichesText] = useState('');
  const [cmsSaving, setCmsSaving] = useState(false);
  const [cmsNotice, setCmsNotice] = useState<string | null>(null);
  const [cmsError, setCmsError] = useState<string | null>(null);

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
    void api
      .getAdminStatus()
      .then((res) => setStatus(res))
      .catch(() => setError('Unable to check admin status.'));
    if (initialAdminToken) {
      setAdminToken(initialAdminToken);
      void loadOverview(initialAdminToken);
    }
  }, [initialAdminToken]);

  async function handleAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!status) return;
    setError(null);
    setBusy(true);
    try {
      const shouldClaim = !status.configured && !status.envLocked;
      const res = shouldClaim
        ? await api.claimAdmin({ email, password })
        : await api.loginAdmin({ email, password });
      setAdminToken(res.adminToken);
      setPassword('');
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
    const isFirstRunClaim = status ? !status.configured && !status.envLocked : false;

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
                  {isFirstRunClaim ? 'Claim Admin Backend Access' : 'Admin Console Login'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  {isFirstRunClaim
                    ? 'First-run setup: set your admin email and password to manage member approvals, edit site copy, and open your publishing studio.'
                    : 'Sign in with your admin email and password to manage members, site text, and your publishing workspace.'}
                </p>
              </div>
            </div>
          </div>

          {status?.claimedEmailHint && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>Configured admin account</span>
              <span className="font-mono text-slate-900 break-all">{status.claimedEmailHint}</span>
            </div>
          )}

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
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isFirstRunClaim ? 'Choose a password (min 8 chars)' : 'Enter admin password'}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={busy || !status}
                className="flex-1 min-w-[200px] py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>
                  {busy
                    ? 'Verifying...'
                    : isFirstRunClaim
                      ? 'Set Admin Password & Open'
                      : 'Sign In to Admin Console'}
                </span>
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

  return (
    <div className="space-y-6 min-w-0">
      {/* Top Admin Command Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 break-words">
            Admin Console · <span className="font-mono text-slate-700 break-all">{overview.adminEmail}</span>
          </div>
          <h2 className="mt-1 text-base sm:text-lg font-semibold text-slate-900 break-words">
            Platform Administration &amp; Site Management
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenWorkspace && (
            <button
              type="button"
              disabled={launchingWorkspace}
              onClick={handleLaunchWorkspace}
              className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>
                {launchingWorkspace ? 'Opening Studio...' : 'Open Publishing Studio'}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => loadOverview(adminToken)}
            className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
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
            }}
            className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Lock Console
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Clean 5-Section Admin Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit max-w-full">
        {(
          [
            { id: 'overview', label: 'Overview', icon: LayoutGrid },
            {
              id: 'members',
              label:
                overview.counts.pendingUsers > 0
                  ? `Members (${overview.counts.pendingUsers} pending)`
                  : 'Members',
              icon: Users,
            },
            { id: 'cms', label: 'Site & Niches', icon: SlidersHorizontal },
            { id: 'system', label: 'Data & System', icon: Database },
            { id: 'deploy', label: 'Deployment', icon: CloudUpload },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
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
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <AdminOverviewSection
          overview={overview}
          approvalBusyId={approvalBusyId}
          launchingWorkspace={launchingWorkspace}
          hasWorkspaceLauncher={Boolean(onOpenWorkspace)}
          onApprovalChange={handleApprovalChange}
          onNavigateTab={(nextTab) => {
            setTab(nextTab);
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

      {tab === 'system' && <AdminSystemSection overview={overview} adminToken={adminToken} />}

      {tab === 'deploy' && <AdminDeploySection />}
    </div>
  );
}

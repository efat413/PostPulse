import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api, formatShortTime, safeExternalHref } from '../lib/api';
import {
  SMM_PLATFORMS,
  SMM_PLATFORM_META,
  type SmmAccountHealthStatus,
  type SmmAccountSettings,
  type SmmPermissionStatus,
  type SmmPlatformId,
  type SmmSocialAccountSummary,
  type SmmTokenStatus,
} from '../types';
import { SMM_PLATFORM_BADGE_STYLE, SmmPlatformGlyph } from './SmmPlatformBadge';

interface SmmAccountsViewProps {
  token: string;
}

const HEALTH_STYLE: Record<SmmAccountHealthStatus, { label: string; cls: string }> = {
  healthy: { label: 'Healthy', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  expiring: { label: 'Token Expiring', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  error: { label: 'Error', cls: 'bg-red-50 text-red-700 border-red-200' },
  disconnected: { label: 'Paused', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  unverified: { label: 'Not Verified', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
};

const TOKEN_STYLE: Record<SmmTokenStatus, { label: string; cls: string }> = {
  valid: { label: 'Token Valid', cls: 'text-emerald-700' },
  expiring_soon: { label: 'Expiring Soon', cls: 'text-amber-700' },
  expired: { label: 'Expired', cls: 'text-red-700' },
  invalid: { label: 'Rejected / Invalid', cls: 'text-red-700' },
  unknown: { label: 'Not Verified', cls: 'text-slate-500' },
};

const PERM_STYLE: Record<SmmPermissionStatus, string> = {
  granted: 'Granted',
  partial: 'Partial',
  missing: 'Missing',
  unknown: 'Not Available',
};

export function SmmAccountsView({ token }: SmmAccountsViewProps) {
  const [accounts, setAccounts] = useState<SmmSocialAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [platformFilter, setPlatformFilter] = useState<'all' | SmmPlatformId>('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Connect form
  const [connectOpen, setConnectOpen] = useState(false);
  const [newPlatform, setNewPlatform] = useState<SmmPlatformId>('facebook');
  const [newLabel, setNewLabel] = useState('');
  const [newCreds, setNewCreds] = useState<Record<string, string>>({});
  const [newExpiresAt, setNewExpiresAt] = useState('');
  const [connecting, setConnecting] = useState(false);

  // Busy states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<string | null>(null);

  // Reconnect modal
  const [reconnectTarget, setReconnectTarget] = useState<SmmSocialAccountSummary | null>(null);
  const [reconnectCreds, setReconnectCreds] = useState<Record<string, string>>({});
  const [reconnectExpiresAt, setReconnectExpiresAt] = useState('');
  const [reconnecting, setReconnecting] = useState(false);

  // Account-wise Settings modal
  const [settingsTarget, setSettingsTarget] = useState<SmmSocialAccountSummary | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editSettings, setEditSettings] = useState<SmmAccountSettings>({
    defaultTimezone: 'UTC',
    autoSyncEnabled: true,
    notifyOnTokenExpiry: true,
    defaultVisibility: 'public',
    notes: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSmmAccounts(token);
      setAccounts(res.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load connected accounts.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  function openConnectFor(platform: SmmPlatformId) {
    setNewPlatform(platform);
    setNewLabel('');
    setNewCreds({});
    setNewExpiresAt('');
    setConnectOpen(true);
    setError(null);
  }

  async function handleConnectSubmit(e: React.FormEvent) {
    e.preventDefault();
    setConnecting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.connectSmmAccount(token, {
        platform: newPlatform,
        label: newLabel.trim() || SMM_PLATFORM_META[newPlatform].name,
        credentials: newCreds,
        tokenExpiresAt: newExpiresAt ? new Date(newExpiresAt).toISOString() : null,
      });
      setConnectOpen(false);
      setNewCreds({});
      setNewLabel('');
      setNewExpiresAt('');
      if (res.verified) {
        setNotice(`${SMM_PLATFORM_META[newPlatform].name} connected and verified via official API.`);
      } else {
        setError(`Saved, but official API verification returned: ${res.verifyMessage}`);
      }
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect account.');
    } finally {
      setConnecting(false);
    }
  }

  async function handleImportExisting() {
    setImporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.importExistingSmmAccounts(token);
      setAccounts(res.accounts);
      setNotice(
        res.imported > 0
          ? `Imported ${res.imported} authorized account(s) from existing Connections/Inbox. Click "Sync All" to verify live API data.`
          : 'No new accounts found in existing Connections/Inbox to import.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import existing connections.');
    } finally {
      setImporting(false);
    }
  }

  async function handleSyncAll() {
    setSyncingAll(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.syncAllSmmAccounts(token);
      setAccounts(res.accounts);
      setNotice(
        res.total === 0
          ? 'No enabled accounts to sync.'
          : `Synced ${res.succeeded} of ${res.total} account(s)${res.failed > 0 ? ` (${res.failed} failed)` : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncingAll(false);
    }
  }

  async function handleSyncOne(acc: SmmSocialAccountSummary) {
    setBusyId(acc.id);
    setError(null);
    setNotice(null);
    try {
      const res = await api.syncSmmAccount(token, acc.id);
      if (res.ok) {
        setNotice(`Synced "${acc.label}" from official API.`);
      } else {
        setError(`${acc.label}: ${res.message}`);
      }
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSwitchActive(acc: SmmSocialAccountSummary) {
    setBusyId(acc.id);
    setError(null);
    try {
      await api.updateSmmAccount(token, acc.id, { isActive: true });
      setNotice(`Switched active SMM account to "${acc.profile.displayName || acc.label}".`);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch active account.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleEnabled(acc: SmmSocialAccountSummary) {
    setBusyId(acc.id);
    setError(null);
    try {
      await api.updateSmmAccount(token, acc.id, { enabled: !acc.enabled });
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDisconnect(acc: SmmSocialAccountSummary) {
    setBusyId(acc.id);
    setError(null);
    setNotice(null);
    try {
      await api.deleteSmmAccount(token, acc.id);
      setConfirmDisconnectId(null);
      setNotice(`Disconnected "${acc.label}" and cleared its stored encrypted token.`);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disconnect account.');
    } finally {
      setBusyId(null);
    }
  }

  function openReconnect(acc: SmmSocialAccountSummary) {
    setReconnectTarget(acc);
    setReconnectCreds({});
    setReconnectExpiresAt(acc.tokenExpiresAt ? acc.tokenExpiresAt.slice(0, 10) : '');
    setError(null);
  }

  async function handleReconnectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reconnectTarget) return;
    setReconnecting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.reconnectSmmAccount(token, reconnectTarget.id, {
        credentials: reconnectCreds,
        tokenExpiresAt: reconnectExpiresAt ? new Date(reconnectExpiresAt).toISOString() : null,
      });
      setReconnectTarget(null);
      setReconnectCreds({});
      if (res.ok) {
        setNotice(`Reconnected and verified "${reconnectTarget.label}".`);
      } else {
        setError(`${reconnectTarget.label}: ${res.message}`);
      }
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconnect failed.');
    } finally {
      setReconnecting(false);
    }
  }

  function openSettings(acc: SmmSocialAccountSummary) {
    setSettingsTarget(acc);
    setEditLabel(acc.label);
    setEditSettings({ ...acc.settings });
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settingsTarget) return;
    setSavingSettings(true);
    setError(null);
    try {
      await api.updateSmmAccount(token, settingsTarget.id, {
        label: editLabel.trim() || settingsTarget.label,
        settings: editSettings,
      });
      setSettingsTarget(null);
      setNotice(`Saved settings for "${editLabel.trim() || settingsTarget.label}".`);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  const activeAlerts = accounts.filter(
    (a) =>
      a.enabled &&
      (a.tokenStatus === 'expired' ||
        a.tokenStatus === 'expiring_soon' ||
        a.tokenStatus === 'invalid')
  );

  const filteredAccounts =
    platformFilter === 'all'
      ? accounts
      : accounts.filter((a) => a.platform === platformFilter);

  const activeAccount = accounts.find((a) => a.isActive) ?? null;

  return (
    <div className="space-y-6">
      {/* Official API Policy Notice */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed space-y-1">
          <div className="font-semibold text-slate-900">
            Official API &amp; Token Security Only — Zero Password Collection
          </div>
          <p>
            Connect multiple authorized accounts per platform using official OAuth 2.0 / Graph / System User tokens. Social account passwords are never collected, and tokens are encrypted server-side and never displayed back in the browser.
          </p>
        </div>
      </div>

      {/* Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {activeAccount ? (
            <div className="text-xs text-slate-600 truncate">
              Active Account:{' '}
              <span className="font-semibold text-slate-900">
                {SMM_PLATFORM_META[activeAccount.platform].shortName} —{' '}
                {activeAccount.profile.displayName || activeAccount.label}
              </span>
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              No active account selected yet.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={importing}
            onClick={handleImportExisting}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{importing ? 'Importing...' : 'Import Existing'}</span>
          </button>
          <button
            type="button"
            disabled={syncingAll || accounts.length === 0}
            onClick={handleSyncAll}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span>{syncingAll ? 'Syncing...' : 'Sync All'}</span>
          </button>
          <button
            type="button"
            onClick={() => openConnectFor(platformFilter === 'all' ? 'facebook' : platformFilter)}
            className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Connect Account</span>
          </button>
        </div>
      </div>

      {/* Token Expiry Alerts */}
      {activeAlerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Token Expiry &amp; Health Alerts ({activeAlerts.length})</span>
          </div>
          <div className="space-y-1.5">
            {activeAlerts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs bg-white/80 border border-amber-200/70 rounded-lg px-3 py-2"
              >
                <span className="text-amber-900">
                  <strong>{SMM_PLATFORM_META[acc.platform].name}</strong> — {acc.label}:{' '}
                  {acc.tokenStatus === 'expired'
                    ? 'Token expired.'
                    : acc.tokenStatus === 'invalid'
                      ? acc.lastError || 'Token rejected by official API.'
                      : `Token expires on ${formatShortTime(acc.tokenExpiresAt)}.`}
                </span>
                <button
                  type="button"
                  onClick={() => openReconnect(acc)}
                  className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Reconnect Now
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
          {notice}
        </div>
      )}

      {/* 8 Official Platforms Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {SMM_PLATFORMS.map((pid) => {
          const meta = SMM_PLATFORM_META[pid];
          const count = accounts.filter((a) => a.platform === pid).length;
          const selected = platformFilter === pid;
          return (
            <button
              key={pid}
              type="button"
              onClick={() => setPlatformFilter(selected ? 'all' : pid)}
              className={`p-3.5 rounded-xl border text-left transition-colors ${
                selected
                  ? 'bg-blue-50 border-blue-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${SMM_PLATFORM_BADGE_STYLE[pid]}`}
                >
                  <SmmPlatformGlyph platform={pid} className="w-4 h-4" />
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-slate-700">
                  {count}
                </span>
              </div>
              <div className="mt-2 text-xs font-semibold text-slate-900 truncate">
                {meta.name}
              </div>
              <div className="text-[10px] text-slate-500 truncate">{meta.apiLabel}</div>
            </button>
          );
        })}
      </div>

      {/* Connect Account Panel */}
      {connectOpen && (
        <form
          onSubmit={handleConnectSubmit}
          className="bg-white border border-blue-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Connect Official Social Account
              </h2>
              <p className="text-xs text-slate-500">
                {SMM_PLATFORM_META[newPlatform].officialAuthNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConnectOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700"
              aria-label="Close connect form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">Platform</span>
              <select
                value={newPlatform}
                onChange={(e) => {
                  setNewPlatform(e.target.value as SmmPlatformId);
                  setNewCreds({});
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {SMM_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {SMM_PLATFORM_META[p].name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Account Label (for multi-account switching)
              </span>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder={`e.g. Main ${SMM_PLATFORM_META[newPlatform].shortName} Brand Page`}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {SMM_PLATFORM_META[newPlatform].credentialFields.map((field) => (
              <label key={field.key} className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  {field.label}
                  {field.required ? ' *' : ''}
                </span>
                <input
                  type={field.secret ? 'password' : 'text'}
                  required={field.required}
                  autoComplete="off"
                  value={newCreds[field.key] ?? ''}
                  onChange={(e) =>
                    setNewCreds((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  placeholder={field.placeholder}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </label>
            ))}

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                Token Expiry Date (optional — enables expiry alerts)
              </span>
              <input
                type="date"
                value={newExpiresAt}
                onChange={(e) => setNewExpiresAt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setConnectOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={connecting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{connecting ? 'Verifying Official API...' : 'Verify & Connect Account'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Connected Accounts List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {platformFilter === 'all'
              ? `Connected Accounts (${filteredAccounts.length})`
              : `${SMM_PLATFORM_META[platformFilter].name} Accounts (${filteredAccounts.length})`}
          </h2>
          {platformFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setPlatformFilter('all')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Show All Platforms
            </button>
          )}
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Loading connected accounts...
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              No accounts connected{platformFilter === 'all' ? '' : ` for ${SMM_PLATFORM_META[platformFilter].name}`}
            </p>
            <p className="text-xs text-slate-500">
              Click <strong>Connect Account</strong> to add an authorized account via Official API token, or <strong>Import Existing</strong> to reuse accounts already saved in Connections / Inbox.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {filteredAccounts.map((acc) => {
              const meta = SMM_PLATFORM_META[acc.platform];
              const health = HEALTH_STYLE[acc.healthStatus];
              const tok = TOKEN_STYLE[acc.tokenStatus];
              const safeAvatar = acc.profile.avatarUrl ? safeExternalHref(acc.profile.avatarUrl) : null;
              const safeProfile = acc.profile.profileUrl ? safeExternalHref(acc.profile.profileUrl) : null;
              const isBusy = busyId === acc.id;

              return (
                <article
                  key={acc.id}
                  className={`bg-white border rounded-xl p-4 space-y-3 ${
                    acc.isActive ? 'border-blue-400 ring-1 ring-blue-100' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {safeAvatar ? (
                        <img
                          src={safeAvatar}
                          alt={acc.profile.displayName || acc.label}
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <span
                          className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${SMM_PLATFORM_BADGE_STYLE[acc.platform]}`}
                        >
                          <SmmPlatformGlyph platform={acc.platform} className="w-5 h-5" />
                        </span>
                      )}

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 truncate">
                            {acc.profile.displayName || acc.label}
                          </h3>
                          {acc.isActive && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-blue-600 text-white rounded">
                              Active
                            </span>
                          )}
                          <span className={`px-2 py-0.5 text-[10px] font-medium border rounded ${health.cls}`}>
                            {health.label}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-medium text-slate-700">{meta.name}</span>
                          {acc.profile.username && <span>{acc.profile.username}</span>}
                          <span className="font-mono text-[11px] text-slate-400">
                            ID: {acc.externalId}
                          </span>
                          {safeProfile && (
                            <a
                              href={safeProfile}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
                            >
                              <span>Profile</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!acc.isActive && acc.enabled && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSwitchActive(acc)}
                          className="px-2.5 py-1.5 text-xs font-medium bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Switch Active</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy || !acc.enabled}
                        onClick={() => void handleSyncOne(acc)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg inline-flex items-center gap-1"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>Sync</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openReconnect(acc)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reconnect</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleEnabled(acc)}
                        className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg inline-flex items-center gap-1"
                      >
                        {acc.enabled ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Resume</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openSettings(acc)}
                        className="p-1.5 text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                        aria-label="Account settings"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnectId(acc.id)}
                        className="p-1.5 text-red-600 hover:bg-red-50 bg-white border border-slate-200 rounded-lg"
                        aria-label="Disconnect account"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Status Details Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-400">Token Status</div>
                      <div className={`font-medium ${tok.cls}`}>{tok.label}</div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">
                        {acc.maskedHint}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Token Expiry</div>
                      <div className="font-medium text-slate-700">
                        {acc.tokenExpiresAt ? formatShortTime(acc.tokenExpiresAt) : 'Not Available'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">API Permissions</div>
                      <div className="font-medium text-slate-700">
                        {PERM_STYLE[acc.permissionStatus]}
                      </div>
                      {acc.permissions.length > 0 && (
                        <div className="text-[10px] text-slate-400 truncate">
                          {acc.permissions.slice(0, 3).join(', ')}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Followers (API)</div>
                      <div className="font-medium font-mono text-slate-900">
                        {acc.metrics.followers !== null
                          ? acc.metrics.followers.toLocaleString()
                          : 'Not Available'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Last Sync</div>
                      <div className="font-medium text-slate-700">
                        {acc.lastSyncedAt ? formatShortTime(acc.lastSyncedAt) : 'Never synced'}
                      </div>
                    </div>
                  </div>

                  {acc.lastError && (
                    <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 break-words">
                      {acc.lastError}
                    </div>
                  )}

                  {confirmDisconnectId === acc.id && (
                    <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <span className="text-xs text-red-800">
                        Disconnect <strong>{acc.label}</strong> and permanently delete its encrypted token from this app?
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnectId(null)}
                          className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDisconnect(acc)}
                          className="px-2.5 py-1 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded"
                        >
                          Disconnect
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Reconnect Modal */}
      {reconnectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleReconnectSubmit}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Reconnect {reconnectTarget.label}
              </h3>
              <button
                type="button"
                onClick={() => setReconnectTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {SMM_PLATFORM_META[reconnectTarget.platform].officialAuthNote}
            </p>
            <div className="space-y-3">
              {SMM_PLATFORM_META[reconnectTarget.platform].credentialFields.map((field) => (
                <label key={field.key} className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
                  <input
                    type={field.secret ? 'password' : 'text'}
                    required={field.required}
                    autoComplete="off"
                    value={reconnectCreds[field.key] ?? ''}
                    onChange={(e) =>
                      setReconnectCreds((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </label>
              ))}
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  New Token Expiry Date (optional)
                </span>
                <input
                  type="date"
                  value={reconnectExpiresAt}
                  onChange={(e) => setReconnectExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReconnectTarget(null)}
                className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reconnecting}
                className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg"
              >
                {reconnecting ? 'Verifying...' : 'Update & Verify'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Account-wise Settings Modal */}
      {settingsTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Account Settings — {SMM_PLATFORM_META[settingsTarget.platform].name}
              </h3>
              <button
                type="button"
                onClick={() => setSettingsTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Display Label</span>
                <input
                  type="text"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Default Timezone</span>
                <input
                  type="text"
                  value={editSettings.defaultTimezone}
                  onChange={(e) =>
                    setEditSettings((prev) => ({ ...prev, defaultTimezone: e.target.value }))
                  }
                  placeholder="UTC or Asia/Dhaka"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Default Visibility</span>
                <select
                  value={editSettings.defaultVisibility}
                  onChange={(e) =>
                    setEditSettings((prev) => ({
                      ...prev,
                      defaultVisibility: e.target.value as SmmAccountSettings['defaultVisibility'],
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="public">Public</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="private">Private</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={editSettings.autoSyncEnabled}
                  onChange={(e) =>
                    setEditSettings((prev) => ({ ...prev, autoSyncEnabled: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                <span>Include in Sync All</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={editSettings.notifyOnTokenExpiry}
                  onChange={(e) =>
                    setEditSettings((prev) => ({
                      ...prev,
                      notifyOnTokenExpiry: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300"
                />
                <span>Show token expiry alerts on Social Dashboard</span>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">Internal Notes</span>
                <textarea
                  rows={2}
                  value={editSettings.notes}
                  onChange={(e) =>
                    setEditSettings((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Optional notes about this account..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSettingsTarget(null)}
                className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg"
              >
                {savingSettings ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

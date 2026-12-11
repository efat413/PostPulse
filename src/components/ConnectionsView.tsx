import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { api, ApiError, formatShortTime, safeExternalHref } from '../lib/api';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ConnectionPingResult,
  type ConnectionSummary,
  type PlatformId,
  type UserGeminiKeyStatus,
} from '../types';
import { PlatformIcon } from './PlatformIcon';
import { UserGeminiKeyCard } from './UserGeminiKeyCard';

function GoogleGIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.08.72-2.46 1.16-4.225 1.16-3.25 0-6.01-2.19-7-5.15H.98v3.14C3.02 21.2 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5 14c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.14H.98A11.96 11.96 0 0 0 0 11.64c0 1.93.46 3.76 1.28 5.38L5 14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.02 2.8.98 6.86L5 10c.99-2.96 3.75-5.25 7-5.25Z"
      />
    </svg>
  );
}

interface ConnectionsViewProps {
  token: string;
  connections: ConnectionSummary[];
  userGeminiKey: UserGeminiKeyStatus | null;
  onUserGeminiKeyChange: (next: UserGeminiKeyStatus) => void;
  onRefresh: () => Promise<void>;
}

interface EditorState {
  platform: PlatformId;
  editingId: string | null;
  bloggerMode: 'google_oauth' | 'manual';
  isOAuthAccount: boolean;
  oauthCustomLabel: string;
  accountLabel: string;
  priority: number;
  formValues: Record<string, string>;
}

export function ConnectionsView({
  token,
  connections,
  userGeminiKey,
  onUserGeminiKeyChange,
  onRefresh,
}: ConnectionsViewProps) {
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [oauthStatus, setOAuthStatus] = useState<{
    configured: boolean;
    redirectUri: string;
  } | null>(null);
  const [oauthSuccess, setOauthSuccess] = useState<string | null>(null);
  const [pingBusyId, setPingBusyId] = useState<string | null>(null);
  const [pingAllBusy, setPingAllBusy] = useState(false);
  const [pingResults, setPingResults] = useState<Record<string, ConnectionPingResult>>({});
  const [previewPingBusy, setPreviewPingBusy] = useState(false);
  const [previewPingResult, setPreviewPingResult] = useState<ConnectionPingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const oauthRedirectUriRef = useRef<string | null>(null);
  oauthRedirectUriRef.current = oauthStatus?.redirectUri ?? null;

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getBloggerOAuthStatus(token)
      .then((res) => {
        if (active) setOAuthStatus(res);
      })
      .catch(() => {
        // Ignore if status check cannot be fetched
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const allowedOrigins = new Set<string>([window.location.origin]);
      if (oauthRedirectUriRef.current) {
        try {
          allowedOrigins.add(new URL(oauthRedirectUriRef.current).origin);
        } catch {
          // Ignore invalid redirect URI
        }
      }
      if (!allowedOrigins.has(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as
        | { type?: string; connectedCount?: number; blogNames?: string[]; error?: string }
        | undefined;
      if (!data?.type) return;

      if (data.type === 'BLOGGER_OAUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setGoogleBusy(false);
        setError(null);
        const names = Array.isArray(data.blogNames) ? data.blogNames.filter(Boolean) : [];
        setOauthSuccess(
          names.length > 0
            ? `Connected Blogger (${names.join(', ')}) via Google OAuth with automatic token refresh.`
            : `Connected ${data.connectedCount ?? 1} Blogger blog(s) via Google OAuth.`
        );
        setEditor((prev) => (prev?.platform === 'blogger' ? null : prev));
        await onRefreshRef.current();
      } else if (data.type === 'BLOGGER_OAUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setGoogleBusy(false);
        setOauthSuccess(null);
        setError(data.error || 'Google Blogger authorization failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, []);

  async function handleContinueWithGoogle(params?: {
    accountLabel?: string;
    customBlogId?: string;
    reconnectId?: string;
  }) {
    setError(null);
    setOauthSuccess(null);
    setGoogleBusy(true);

    const popup = window.open('about:blank', 'blogger_google_oauth', 'width=560,height=700');
    if (!popup) {
      setGoogleBusy(false);
      setError('Popup was blocked by your browser. Please allow popups and try again.');
      return;
    }

    try {
      popup.document.title = 'Connecting Google Blogger...';
      popup.document.body.innerHTML =
        '<div style="font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:90vh;color:#334155;font-size:14px;">Redirecting to Google sign-in...</div>';
    } catch {
      // Ignore cross-origin document write if reusing an existing named window
    }

    popupRef.current = popup;
    stopPolling();
    pollTimerRef.current = window.setInterval(() => {
      if (!popup.closed) return;
      stopPolling();
      popupRef.current = null;
      setGoogleBusy(false);
      onRefreshRef.current().catch(() => {});
    }, 500);

    try {
      const { url } = await api.getBloggerOAuthUrl(token, {
        ...params,
        openerOrigin: window.location.origin,
      });
      if (popup.closed) {
        stopPolling();
        popupRef.current = null;
        setGoogleBusy(false);
        return;
      }
      popup.location.replace(url);
      popup.focus();
    } catch (err) {
      stopPolling();
      popupRef.current = null;
      try {
        if (!popup.closed) popup.close();
      } catch {
        // Ignore popup close errors
      }
      setGoogleBusy(false);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to start Google Blogger authorization.'
      );
    }
  }

  function openCreate(platform: PlatformId, existingCount: number) {
    const meta = PLATFORM_META[platform];
    const initial: Record<string, string> = {};
    for (const field of meta.credentialFields) {
      initial[field.key] = '';
    }
    setEditor({
      platform,
      editingId: null,
      bloggerMode: platform === 'blogger' ? 'google_oauth' : 'manual',
      isOAuthAccount: false,
      oauthCustomLabel: '',
      accountLabel: `${meta.shortName} Account #${existingCount + 1}`,
      priority: existingCount + 1,
      formValues: initial,
    });
    setPreviewPingResult(null);
    setError(null);
  }

  function openEdit(conn: ConnectionSummary) {
    const meta = PLATFORM_META[conn.platform];
    const initial: Record<string, string> = {};
    for (const field of meta.credentialFields) {
      initial[field.key] = conn.metadata[field.key] ?? '';
    }
    const isOAuthAccount =
      conn.platform === 'blogger' && conn.metadata.authType === 'google_oauth';
    setEditor({
      platform: conn.platform,
      editingId: conn.id,
      bloggerMode: isOAuthAccount ? 'google_oauth' : 'manual',
      isOAuthAccount,
      oauthCustomLabel: '',
      accountLabel: conn.accountLabel,
      priority: conn.priority,
      formValues: initial,
    });
    setPreviewPingResult(null);
    setError(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    setError(null);
    const activeKey = editor.editingId ?? `new:${editor.platform}`;
    setBusyKey(activeKey);
    try {
      if (editor.editingId) {
        const keepOAuthCredentials =
          editor.platform === 'blogger' &&
          editor.isOAuthAccount &&
          editor.bloggerMode === 'google_oauth' &&
          !editor.formValues.accessToken?.trim();
        const res = await api.updateConnection(token, editor.editingId, {
          accountLabel: editor.accountLabel.trim(),
          priority: editor.priority,
          credentials: editor.formValues,
          keepOAuthCredentials,
        });
        setPingResults((prev) => {
          const next = { ...prev };
          delete next[res.connection.id];
          return next;
        });
      } else {
        await api.createConnection(token, {
          platform: editor.platform,
          accountLabel: editor.accountLabel.trim(),
          priority: editor.priority,
          credentials: editor.formValues,
        });
      }
      setEditor(null);
      setPreviewPingResult(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save credentials.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePreviewPing() {
    if (!editor) return;
    setError(null);
    setPreviewPingBusy(true);
    setPreviewPingResult(null);
    try {
      const res = await api.pingConnectionPreview(token, {
        platform: editor.platform,
        credentials: editor.formValues,
      });
      setPreviewPingResult(res.result);
    } catch (err) {
      setPreviewPingResult({
        ok: false,
        platform: editor.platform,
        latencyMs: 0,
        message: err instanceof ApiError ? err.message : 'Unable to ping API credentials.',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setPreviewPingBusy(false);
    }
  }

  async function handlePingConnection(conn: ConnectionSummary) {
    setError(null);
    setPingBusyId(conn.id);
    try {
      const res = await api.pingConnection(token, conn.id);
      setPingResults((prev) => ({ ...prev, [conn.id]: res.result }));
      await onRefresh();
    } catch (err) {
      setPingResults((prev) => ({
        ...prev,
        [conn.id]: {
          ok: false,
          platform: conn.platform,
          accountId: conn.id,
          accountLabel: conn.accountLabel,
          latencyMs: 0,
          message: err instanceof ApiError ? err.message : 'Ping request failed.',
          checkedAt: new Date().toISOString(),
        },
      }));
    } finally {
      setPingBusyId(null);
    }
  }

  async function handlePingAll() {
    if (connections.length === 0) return;
    setError(null);
    setPingAllBusy(true);
    try {
      const entries = await Promise.all(
        connections.map(async (conn) => {
          try {
            const res = await api.pingConnection(token, conn.id);
            return [conn.id, res.result] as const;
          } catch (err) {
            return [
              conn.id,
              {
                ok: false,
                platform: conn.platform,
                accountId: conn.id,
                accountLabel: conn.accountLabel,
                latencyMs: 0,
                message: err instanceof ApiError ? err.message : 'Ping request failed.',
                checkedAt: new Date().toISOString(),
              } satisfies ConnectionPingResult,
            ] as const;
          }
        })
      );
      setPingResults((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      await onRefresh();
    } finally {
      setPingAllBusy(false);
    }
  }

  async function handleToggle(conn: ConnectionSummary) {
    setError(null);
    setBusyKey(conn.id);
    try {
      await api.toggleConnection(token, conn.id, !conn.enabled);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to toggle account.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(conn: ConnectionSummary) {
    setError(null);
    setBusyKey(conn.id);
    try {
      await api.deleteConnection(token, conn.id);
      if (editor?.editingId === conn.id) {
        setEditor(null);
      }
      setPingResults((prev) => {
        const next = { ...prev };
        delete next[conn.id];
        return next;
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove account.');
    } finally {
      setBusyKey(null);
    }
  }

  const totalAccounts = connections.length;
  const enabledAccounts = connections.filter((c) => c.hasCredentials && c.enabled).length;

  return (
    <div className="space-y-6 min-w-0">
      <UserGeminiKeyCard
        token={token}
        status={userGeminiKey}
        variant="full"
        onStatusChange={onUserGeminiKeyChange}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl min-w-0">
          <h2 className="text-base font-semibold text-slate-900">
            Multi-Platform &amp; Failover Accounts
          </h2>
          <p className="text-sm text-slate-500 mt-1 leading-relaxed break-words">
            Connect one or multiple accounts per social or blogging platform ordered by priority (#1,
            #2, #3...). Run a live Ping Test at any time to verify API keys and account responses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="tabular-nums text-slate-500">
            {enabledAccounts} enabled of {totalAccounts} saved accounts across {ALL_PLATFORMS.length}{' '}
            networks
          </span>
          {totalAccounts > 0 && (
            <button
              type="button"
              disabled={pingAllBusy}
              onClick={handlePingAll}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pingAllBusy ? 'animate-spin' : ''}`} />
              <span>{pingAllBusy ? 'Pinging All...' : 'Ping All Accounts'}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 break-words">
          {error}
        </div>
      )}

      {oauthSuccess && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span className="break-words">{oauthSuccess}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {ALL_PLATFORMS.map((platform) => {
          const meta = PLATFORM_META[platform];
          const platformConns = connections
            .filter((c) => c.platform === platform)
            .sort((a, b) => a.priority - b.priority);
          const enabledCount = platformConns.filter((c) => c.enabled).length;
          const isPlatformEditorOpen = editor?.platform === platform;
          const isSavingThisPlatform =
            busyKey === `new:${platform}` ||
            (editor?.editingId !== null && busyKey === editor?.editingId);

          return (
            <div
              key={platform}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-5 min-w-0"
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-800 shrink-0">
                      <PlatformIcon platform={platform} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 break-words">
                        {meta.name}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono break-words">{meta.specLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {platformConns.length === 0
                            ? 'No accounts connected'
                            : `${enabledCount}/${platformConns.length} enabled`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {platform === 'blogger' && (
                      <button
                        type="button"
                        disabled={googleBusy}
                        onClick={() => handleContinueWithGoogle()}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shadow-2xs"
                      >
                        <GoogleGIcon className="w-3.5 h-3.5" />
                        <span>{googleBusy ? 'Connecting...' : 'Continue with Google'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCreate(platform, platformConns.length)}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{platform === 'blogger' ? 'Manual / Options' : 'Add Account'}</span>
                    </button>
                  </div>
                </div>

                {/* Connected Accounts Failover List */}
                {platformConns.length > 0 && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-[#F6F8FB]/60">
                    {platformConns.map((conn) => {
                      const isRowBusy = busyKey === conn.id;
                      const isPinging = pingBusyId === conn.id || pingAllBusy;
                      const ping = pingResults[conn.id];
                      const isBloggerGoogle =
                        conn.platform === 'blogger' && conn.metadata.authType === 'google_oauth';
                      const safeBlogHref = conn.metadata.blogUrl
                        ? safeExternalHref(conn.metadata.blogUrl)
                        : null;

                      return (
                        <div key={conn.id} className="p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2.5">
                              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-white border border-slate-200 rounded text-slate-800 shrink-0">
                                #{conn.priority}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-slate-900 break-words">
                                    {conn.accountLabel}
                                  </span>
                                  {isBloggerGoogle && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 border border-blue-200 text-blue-700 rounded">
                                      <GoogleGIcon className="w-2.5 h-2.5" />
                                      <span>Auto-Refresh</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono break-all">
                                  {conn.maskedHint}
                                  {conn.metadata.blogId ? ` · Blog ID ${conn.metadata.blogId}` : ''} ·{' '}
                                  {formatShortTime(conn.updatedAt)}
                                </div>
                                {safeBlogHref && (
                                  <a
                                    href={safeBlogHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] text-blue-600 hover:underline break-all inline-block mt-0.5"
                                  >
                                    {safeBlogHref}
                                  </a>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isPinging}
                                onClick={() => handlePingConnection(conn)}
                                className="px-2.5 py-1 text-xs font-medium bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 text-blue-700 rounded-md transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <Activity className={`w-3 h-3 ${isPinging ? 'animate-pulse' : ''}`} />
                                <span>{isPinging ? 'Pinging...' : 'Ping Test'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => handleToggle(conn)}
                                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                                  conn.enabled
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {conn.enabled ? 'Enabled' : 'Paused'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(conn)}
                                className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-md transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => handleDelete(conn)}
                                aria-label={`Remove ${conn.accountLabel}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md border border-transparent hover:border-red-200 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {ping && (
                            <div
                              className={`flex items-start justify-between gap-2 text-xs rounded-md p-2 border ${
                                ping.ok
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-red-50 border-red-200 text-red-700'
                              }`}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                {ping.ok ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                                ) : (
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                                )}
                                <span className="break-words">{ping.message}</span>
                              </div>
                              <span className="font-mono text-[11px] shrink-0 tabular-nums opacity-80">
                                {ping.latencyMs > 0 ? `${ping.latencyMs}ms` : ''}
                                {ping.httpStatus ? ` · HTTP ${ping.httpStatus}` : ''}
                              </span>
                            </div>
                          )}

                          {!conn.decryptionAvailable && (
                            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              <span>
                                Ephemeral encryption key changed on restart. Edit and re-save this
                                account or set ENCRYPTION_KEY.
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add / Edit Account Credential Form */}
                {isPlatformEditorOpen && editor && (
                  <form
                    onSubmit={handleSave}
                    className="pt-4 border-t border-slate-200 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {editor.editingId
                          ? 'Update Account Credentials'
                          : `Add ${meta.shortName} Account`}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Lower priority number runs first
                      </span>
                    </div>

                    {platform === 'blogger' && (
                      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg w-fit max-w-full">
                        <button
                          type="button"
                          onClick={() =>
                            setEditor({ ...editor, bloggerMode: 'google_oauth' })
                          }
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 ${
                            editor.bloggerMode === 'google_oauth'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <GoogleGIcon className="w-3.5 h-3.5" />
                          <span>Continue with Google</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditor({ ...editor, bloggerMode: 'manual' })}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                            editor.bloggerMode === 'manual'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Manual Blog ID &amp; Token
                        </button>
                      </div>
                    )}

                    {platform === 'blogger' && editor.bloggerMode === 'google_oauth' ? (
                      editor.editingId && editor.isOAuthAccount ? (
                        <div className="space-y-3.5">
                          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-blue-900 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-medium inline-flex items-center gap-1.5">
                                <GoogleGIcon className="w-3.5 h-3.5" />
                                <span>Connected via Google OAuth (Auto-Refresh Active)</span>
                              </span>
                              <button
                                type="button"
                                disabled={googleBusy}
                                onClick={() =>
                                  handleContinueWithGoogle({
                                    reconnectId: editor.editingId ?? undefined,
                                  })
                                }
                                className="px-2.5 py-1 bg-white border border-blue-300 hover:bg-blue-50 text-blue-800 rounded-md text-xs font-medium inline-flex items-center gap-1.5"
                              >
                                <GoogleGIcon className="w-3 h-3" />
                                <span>{googleBusy ? 'Connecting...' : 'Reconnect Google'}</span>
                              </button>
                            </div>
                            <p className="text-[11px] text-blue-800/90 leading-relaxed">
                              Your refresh token is encrypted in Cloudflare D1 and automatically
                              renews expired access tokens before publishing. Update label, priority,
                              or Blog ID below, or switch to the Manual tab to replace with a manual
                              token.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Account Label
                              </label>
                              <input
                                type="text"
                                required
                                value={editor.accountLabel}
                                onChange={(e) =>
                                  setEditor({ ...editor, accountLabel: e.target.value })
                                }
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Priority (#)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                required
                                value={editor.priority}
                                onChange={(e) =>
                                  setEditor({
                                    ...editor,
                                    priority: Math.max(
                                      1,
                                      Math.min(20, Number(e.target.value) || 1)
                                    ),
                                  })
                                }
                                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Blog ID
                            </label>
                            <input
                              type="text"
                              required
                              value={editor.formValues.blogId ?? ''}
                              onChange={(e) =>
                                setEditor({
                                  ...editor,
                                  formValues: {
                                    ...editor.formValues,
                                    blogId: e.target.value,
                                  },
                                })
                              }
                              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="submit"
                              disabled={isSavingThisPlatform}
                              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                            >
                              {isSavingThisPlatform ? 'Saving...' : 'Save Settings'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditor(null);
                                setPreviewPingResult(null);
                              }}
                              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs text-slate-600">
                            <p className="leading-relaxed">
                              Sign in with Google once to grant Blogger posting permission. Your
                              blogs are detected automatically and an encrypted{' '}
                              <span className="font-mono text-slate-800">refresh_token</span> is
                              saved in Cloudflare D1 so 24/7 auto-publishing never expires.
                            </p>
                            {oauthStatus && !oauthStatus.configured && (
                              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900 space-y-1">
                                <div className="font-semibold">
                                  Admin Setup Needed for Google OAuth:
                                </div>
                                <div>
                                  Set <span className="font-mono">GOOGLE_CLIENT_ID</span> and{' '}
                                  <span className="font-mono">GOOGLE_CLIENT_SECRET</span> in your
                                  Environment Secrets and add callback URI{' '}
                                  <span className="font-mono break-all">
                                    {oauthStatus.redirectUri}
                                  </span>{' '}
                                  in Google Cloud Console, or use{' '}
                                  <strong>Manual Blog ID &amp; Token</strong>.
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Account Label (Optional)
                              </label>
                              <input
                                type="text"
                                value={editor.oauthCustomLabel}
                                onChange={(e) =>
                                  setEditor({ ...editor, oauthCustomLabel: e.target.value })
                                }
                                placeholder="Auto-named from your blog title"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-700 mb-1">
                                Specific Blog ID (Optional)
                              </label>
                              <input
                                type="text"
                                value={editor.formValues.blogId ?? ''}
                                onChange={(e) =>
                                  setEditor({
                                    ...editor,
                                    formValues: {
                                      ...editor.formValues,
                                      blogId: e.target.value,
                                    },
                                  })
                                }
                                placeholder="Leave blank to detect all blogs"
                                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={googleBusy}
                              onClick={() =>
                                handleContinueWithGoogle({
                                  accountLabel: editor.oauthCustomLabel.trim() || undefined,
                                  customBlogId: editor.formValues.blogId?.trim() || undefined,
                                  reconnectId: editor.editingId ?? undefined,
                                })
                              }
                              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-900 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 shadow-2xs whitespace-nowrap"
                            >
                              <GoogleGIcon className="w-4 h-4" />
                              <span>
                                {googleBusy
                                  ? 'Waiting for Google...'
                                  : 'Continue with Google'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditor(null);
                                setPreviewPingResult(null);
                              }}
                              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Account Label
                            </label>
                            <input
                              type="text"
                              required
                              value={editor.accountLabel}
                              onChange={(e) =>
                                setEditor({ ...editor, accountLabel: e.target.value })
                              }
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Priority (#)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              required
                              value={editor.priority}
                              onChange={(e) =>
                                setEditor({
                                  ...editor,
                                  priority: Math.max(
                                    1,
                                    Math.min(20, Number(e.target.value) || 1)
                                  ),
                                })
                              }
                              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        </div>

                        {meta.credentialFields.map((field) => (
                          <div key={field.key}>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              {field.label}
                            </label>
                            <input
                              type={field.secret ? 'password' : 'text'}
                              required
                              value={editor.formValues[field.key] ?? ''}
                              onChange={(e) =>
                                setEditor({
                                  ...editor,
                                  formValues: {
                                    ...editor.formValues,
                                    [field.key]: e.target.value,
                                  },
                                })
                              }
                              placeholder={field.placeholder}
                              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>
                        ))}

                        {previewPingResult && (
                          <div
                            className={`flex items-start justify-between gap-2 text-xs rounded-lg p-2.5 border ${
                              previewPingResult.ok
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-red-50 border-red-200 text-red-700'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              {previewPingResult.ok ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                              )}
                              <span className="break-words">{previewPingResult.message}</span>
                            </div>
                            {previewPingResult.latencyMs > 0 && (
                              <span className="font-mono text-[11px] shrink-0 tabular-nums opacity-80">
                                {previewPingResult.latencyMs}ms
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="submit"
                            disabled={isSavingThisPlatform}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            {isSavingThisPlatform ? 'Encrypting...' : 'Encrypt & Save'}
                          </button>
                          <button
                            type="button"
                            disabled={previewPingBusy}
                            onClick={handlePreviewPing}
                            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Activity
                              className={`w-3.5 h-3.5 ${previewPingBusy ? 'animate-pulse' : ''}`}
                            />
                            <span>{previewPingBusy ? 'Pinging...' : 'Ping Test Keys'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditor(null);
                              setPreviewPingResult(null);
                            }}
                            className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      </>
                    )}
                  </form>
                )}
              </div>

              {!isPlatformEditorOpen && (
                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="min-w-0 break-words">{meta.description}</span>
                  {enabledCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{enabledCount > 1 ? 'Failover Ready' : 'Ready'}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

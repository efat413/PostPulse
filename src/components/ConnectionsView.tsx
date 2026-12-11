import React, { useState } from 'react';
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
import { api, ApiError, formatShortTime } from '../lib/api';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ConnectionPingResult,
  type ConnectionSummary,
  type PlatformId,
} from '../types';
import { PlatformIcon } from './PlatformIcon';

interface ConnectionsViewProps {
  token: string;
  connections: ConnectionSummary[];
  onRefresh: () => Promise<void>;
}

interface EditorState {
  platform: PlatformId;
  editingId: string | null;
  accountLabel: string;
  priority: number;
  formValues: Record<string, string>;
}

export function ConnectionsView({ token, connections, onRefresh }: ConnectionsViewProps) {
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pingBusyId, setPingBusyId] = useState<string | null>(null);
  const [pingAllBusy, setPingAllBusy] = useState(false);
  const [pingResults, setPingResults] = useState<Record<string, ConnectionPingResult>>({});
  const [previewPingBusy, setPreviewPingBusy] = useState(false);
  const [previewPingResult, setPreviewPingResult] = useState<ConnectionPingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function openCreate(platform: PlatformId, existingCount: number) {
    const meta = PLATFORM_META[platform];
    const initial: Record<string, string> = {};
    for (const field of meta.credentialFields) {
      initial[field.key] = '';
    }
    setEditor({
      platform,
      editingId: null,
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
    setEditor({
      platform: conn.platform,
      editingId: conn.id,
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
        const res = await api.updateConnection(token, editor.editingId, {
          accountLabel: editor.accountLabel.trim(),
          priority: editor.priority,
          credentials: editor.formValues,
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
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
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

                  <button
                    type="button"
                    onClick={() => openCreate(platform, platformConns.length)}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Account</span>
                  </button>
                </div>

                {/* Connected Accounts Failover List */}
                {platformConns.length > 0 && (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-[#F6F8FB]/60">
                    {platformConns.map((conn) => {
                      const isRowBusy = busyKey === conn.id;
                      const isPinging = pingBusyId === conn.id || pingAllBusy;
                      const ping = pingResults[conn.id];

                      return (
                        <div key={conn.id} className="p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2.5">
                              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-white border border-slate-200 rounded text-slate-800 shrink-0">
                                #{conn.priority}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 break-words">
                                  {conn.accountLabel}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono break-all">
                                  {conn.maskedHint} · {formatShortTime(conn.updatedAt)}
                                </div>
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
                        {editor.editingId ? 'Update Account Credentials' : `Add ${meta.shortName} Account`}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Lower priority number runs first
                      </span>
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
                              priority: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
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
                        <Activity className={`w-3.5 h-3.5 ${previewPingBusy ? 'animate-pulse' : ''}`} />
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

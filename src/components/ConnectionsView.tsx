import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { api, ApiError, formatShortTime } from '../lib/api';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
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
        await api.updateConnection(token, editor.editingId, {
          accountLabel: editor.accountLabel.trim(),
          priority: editor.priority,
          credentials: editor.formValues,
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
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save credentials.');
    } finally {
      setBusyKey(null);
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
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-base font-semibold text-slate-900">
            Multi-Platform &amp; Failover Accounts
          </h2>
          <p className="text-sm text-slate-500 mt-1 leading-relaxed">
            Connect one or multiple accounts per social or blogging platform ordered by priority (#1,
            #2, #3...). If your primary token expires or hits a rate limit, publishing automatically
            falls back to your next enabled account.
          </p>
        </div>
        <div className="flex flex-col sm:items-end gap-1 text-xs text-slate-600">
          <span className="tabular-nums text-slate-500">
            {enabledAccounts} enabled of {totalAccounts} saved accounts across {ALL_PLATFORMS.length}{' '}
            networks
          </span>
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
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-800 shrink-0">
                      <PlatformIcon platform={platform} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {meta.name}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono">{meta.specLabel}</span>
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
                      return (
                        <div key={conn.id} className="p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex items-center gap-2.5">
                              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-white border border-slate-200 rounded text-slate-800 shrink-0">
                                #{conn.priority}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {conn.accountLabel}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono truncate">
                                  {conn.maskedHint} · {formatShortTime(conn.updatedAt)}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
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
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        {editor.editingId ? 'Update Account Credentials' : `Add ${meta.shortName} Account`}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Lower priority number runs first
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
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

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={isSavingThisPlatform}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        {isSavingThisPlatform ? 'Encrypting...' : 'Encrypt & Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditor(null)}
                        className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {!isPlatformEditorOpen && (
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
                  <span className="truncate">{meta.description}</span>
                  {enabledCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0 ml-3">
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

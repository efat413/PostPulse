import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api, ApiError, formatShortTime } from '../../lib/api';
import type { IntegrationKeyMeta, IntegrationKeyName } from '../../types';

interface AdminIntegrationKeysCardProps {
  adminToken: string | null;
  onUpdated?: () => Promise<void>;
}

export function AdminIntegrationKeysCard({
  adminToken,
  onUpdated,
}: AdminIntegrationKeysCardProps) {
  const [keys, setKeys] = useState<IntegrationKeyMeta[]>([]);
  const [d1Backed, setD1Backed] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<Partial<Record<IntegrationKeyName, string>>>({});
  const [revealed, setRevealed] = useState<Partial<Record<IntegrationKeyName, boolean>>>({});
  const [savingKey, setSavingKey] = useState<IntegrationKeyName | null>(null);
  const [deletingKey, setDeletingKey] = useState<IntegrationKeyName | null>(null);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<IntegrationKeyName | null>(null);
  const [rowFeedback, setRowFeedback] = useState<
    Partial<Record<IntegrationKeyName, { type: 'success' | 'error'; message: string }>>
  >({});

  const fetchKeys = useCallback(async () => {
    if (!adminToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getIntegrationKeys(adminToken);
      setKeys(data.keys);
      setD1Backed(data.d1Backed);
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err.message
          : 'Failed to load integration key metadata.'
      );
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void fetchKeys();
  }, [fetchKeys]);

  const handleSave = async (item: IntegrationKeyMeta) => {
    if (!adminToken) return;
    const rawValue = (drafts[item.keyName] ?? '').trim();
    if (!rawValue) {
      setRowFeedback((prev) => ({
        ...prev,
        [item.keyName]: { type: 'error', message: 'Enter a value before saving.' },
      }));
      return;
    }
    setSavingKey(item.keyName);
    setConfirmRemoveKey(null);
    setRowFeedback((prev) => ({ ...prev, [item.keyName]: undefined }));
    try {
      const res = await api.saveIntegrationKey(adminToken, item.keyName, rawValue);
      setKeys(res.keys);
      setD1Backed(res.d1Backed);
      // Clear raw input immediately so secrets do not stay in DOM state after submit.
      setDrafts((prev) => ({ ...prev, [item.keyName]: '' }));
      setRevealed((prev) => ({ ...prev, [item.keyName]: false }));
      setRowFeedback((prev) => ({
        ...prev,
        [item.keyName]: {
          type: 'success',
          message: res.d1Backed
            ? 'Encrypted and saved to Cloudflare D1.'
            : 'Saved to preview session memory.',
        },
      }));
      if (onUpdated) {
        await onUpdated().catch(() => undefined);
      }
    } catch (err) {
      setRowFeedback((prev) => ({
        ...prev,
        [item.keyName]: {
          type: 'error',
          message:
            err instanceof ApiError ? err.message : 'Could not save integration key.',
        },
      }));
    } finally {
      setSavingKey(null);
    }
  };

  const handleDelete = async (item: IntegrationKeyMeta) => {
    if (!adminToken) return;
    setDeletingKey(item.keyName);
    setRowFeedback((prev) => ({ ...prev, [item.keyName]: undefined }));
    try {
      const res = await api.deleteIntegrationKey(adminToken, item.keyName);
      setKeys(res.keys);
      setD1Backed(res.d1Backed);
      setConfirmRemoveKey(null);
      setRowFeedback((prev) => ({
        ...prev,
        [item.keyName]: {
          type: 'success',
          message: 'Removed from database. Falling back to environment secret if configured.',
        },
      }));
      if (onUpdated) {
        await onUpdated().catch(() => undefined);
      }
    } catch (err) {
      setRowFeedback((prev) => ({
        ...prev,
        [item.keyName]: {
          type: 'error',
          message:
            err instanceof ApiError ? err.message : 'Could not remove integration key.',
        },
      }));
    } finally {
      setDeletingKey(null);
    }
  };

  const renderStatusText = (item: IntegrationKeyMeta) => {
    if (item.source === 'database') {
      return (
        <span className="text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400">
          {d1Backed ? 'Saved in D1' : 'Saved in Memory'}
          {item.maskedHint ? ` · ${item.maskedHint}` : ''}
        </span>
      );
    }
    if (item.source === 'env') {
      return (
        <span className="text-[11px] font-mono font-medium text-blue-700 dark:text-blue-400">
          From Environment
          {item.maskedHint ? ` · ${item.maskedHint}` : ''}
        </span>
      );
    }
    return (
      <span className="text-[11px] font-mono font-medium text-slate-500 dark:text-slate-400">
        Not Configured
      </span>
    );
  };

  return (
    <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-5 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Integration Keys &amp; Webhooks</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            Manage Meta webhook secrets, stock photo API keys, and email credentials directly from
            the admin panel. Values are encrypted with AES-256-GCM before storage and are never
            sent back to the browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchKeys()}
          disabled={loading || !adminToken}
          className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-300">
        <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Bootstrap secrets (<span className="font-mono text-[11px]">ENCRYPTION_KEY</span>,{' '}
          <span className="font-mono text-[11px]">SESSION_SECRET</span>,{' '}
          <span className="font-mono text-[11px]">ADMIN_PASSCODE</span>, and Cloudflare D1
          credentials) remain in Environment Secrets. Database entries override environment
          fallbacks when present.
        </p>
      </div>

      {!d1Backed && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Cloudflare D1 is not configured in this environment. Saved keys are held in temporary
            server memory until D1 credentials are connected.
          </p>
        </div>
      )}

      {loadError && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{loadError}</span>
        </div>
      )}

      {loading && keys.length === 0 ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading key configuration...</span>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          {keys.map((item) => {
            const draft = drafts[item.keyName] ?? '';
            const isRevealed = Boolean(revealed[item.keyName]);
            const isSaving = savingKey === item.keyName;
            const isDeleting = deletingKey === item.keyName;
            const isConfirming = confirmRemoveKey === item.keyName;
            const feedback = rowFeedback[item.keyName];

            return (
              <div key={item.keyName} className="py-4 first:pt-4 last:pb-0 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                    <label
                      htmlFor={`integration-key-${item.keyName}`}
                      className="text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {item.label}
                    </label>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {item.keyName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 shrink-0">
                    {renderStatusText(item)}
                    {item.updatedAt && item.source === 'database' && (
                      <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                        Updated {formatShortTime(item.updatedAt)}
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {item.description}
                </p>

                {item.source === 'database' && !item.decryptionAvailable && (
                  <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      This stored value could not be decrypted with the current{' '}
                      <span className="font-mono text-[11px]">ENCRYPTION_KEY</span>. Re-enter and
                      save it to replace the record.
                    </span>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSave(item);
                  }}
                  className="flex flex-col sm:flex-row sm:items-center gap-2"
                >
                  <div className="relative flex-1 min-w-0">
                    <input
                      id={`integration-key-${item.keyName}`}
                      type={item.isEmail ? 'email' : isRevealed ? 'text' : 'password'}
                      value={draft}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [item.keyName]: e.target.value }))
                      }
                      placeholder={
                        item.configured
                          ? 'Enter new value to override...'
                          : item.placeholder
                      }
                      autoComplete="off"
                      spellCheck={false}
                      disabled={isSaving || isDeleting || !adminToken}
                      className={`w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 disabled:opacity-50 ${
                        item.isEmail ? '' : 'pr-9'
                      }`}
                    />
                    {!item.isEmail && (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealed((prev) => ({
                            ...prev,
                            [item.keyName]: !prev[item.keyName],
                          }))
                        }
                        aria-label={isRevealed ? `Hide ${item.label}` : `Show ${item.label}`}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                      >
                        {isRevealed ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isSaving || isDeleting || !draft.trim() || !adminToken}
                      className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{d1Backed ? 'Save to D1' : 'Save'}</span>
                    </button>

                    {item.source === 'database' &&
                      (isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            disabled={isDeleting}
                            className="px-3 py-2 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                          >
                            {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Confirm</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveKey(null)}
                            disabled={isDeleting}
                            className="px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveKey(item.keyName)}
                          disabled={isSaving || isDeleting || !adminToken}
                          className="px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      ))}
                  </div>
                </form>

                {feedback && (
                  <div
                    className={`flex items-center gap-1.5 text-xs ${
                      feedback.type === 'success'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {feedback.type === 'success' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{feedback.message}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

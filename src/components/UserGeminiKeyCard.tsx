import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, ApiError, formatShortTime } from '../lib/api';
import type { UserGeminiKeyPingResult, UserGeminiKeyStatus } from '../types';

interface UserGeminiKeyCardProps {
  token: string;
  status: UserGeminiKeyStatus | null;
  variant?: 'full' | 'compact';
  onStatusChange: (next: UserGeminiKeyStatus) => void;
}

export function UserGeminiKeyCard({
  token,
  status,
  variant = 'full',
  onStatusChange,
}: UserGeminiKeyCardProps) {
  const [apiKeyInput, setApiKeyInput] = useState<string>(status?.apiKey ?? '');
  const [showKey, setShowKey] = useState(false);
  const [expanded, setExpanded] = useState<boolean>(variant === 'full');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pingResult, setPingResult] = useState<UserGeminiKeyPingResult | null>(null);

  useEffect(() => {
    setApiKeyInput(status?.apiKey ?? '');
  }, [status?.apiKey, status?.updatedAt, status?.hasKey]);

  useEffect(() => {
    if (variant === 'full') {
      setExpanded(true);
    }
  }, [variant]);

  const hasSavedKey = Boolean(status?.hasKey);
  const serverKeysConfigured = status?.serverKeysConfigured ?? 0;
  const trimmedInput = apiKeyInput.trim();
  const isDirty = trimmedInput !== (status?.apiKey ?? '').trim();

  async function handleSave() {
    if (!trimmedInput) {
      setError('Paste your Gemini API key before saving.');
      setNotice(null);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    setPingResult(null);
    try {
      const updated = await api.saveUserGeminiKey(token, trimmedInput);
      onStatusChange(updated);
      setApiKeyInput(updated.apiKey ?? trimmedInput);
      setNotice(
        'Personal Gemini API key saved to your account. All your AI tasks will now prioritize this key first.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save Gemini API key.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    setError(null);
    setNotice(null);
    setPingResult(null);
    try {
      const updated = await api.deleteUserGeminiKey(token);
      onStatusChange(updated);
      setApiKeyInput('');
      setShowKey(false);
      setNotice(
        serverKeysConfigured > 0
          ? 'Personal Gemini key removed. Your workspace will now use the backend server Gemini key.'
          : 'Personal Gemini key removed.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove Gemini API key.');
    } finally {
      setRemoving(false);
    }
  }

  async function handlePing() {
    if (!trimmedInput && !hasSavedKey) {
      setError('Enter or save a Gemini API key first to test it.');
      return;
    }
    setTesting(true);
    setError(null);
    setPingResult(null);
    try {
      const keyToTest = trimmedInput && (isDirty || !hasSavedKey) ? trimmedInput : undefined;
      const res = await api.pingUserGeminiKey(token, keyToTest);
      setPingResult(res.result);
    } catch (err) {
      setPingResult({
        slot: 0,
        ok: false,
        latencyMs: 0,
        message: err instanceof ApiError ? err.message : 'Unable to test Gemini API key.',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setTesting(false);
    }
  }

  function renderStatusBadge() {
    if (!status) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-slate-100 text-slate-600 border border-slate-200">
          <span>Checking key status...</span>
        </span>
      );
    }
    if (hasSavedKey) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>
            Personal Key Active{status.maskedHint ? ` (${status.maskedHint})` : ''}
          </span>
        </span>
      );
    }
    if (serverKeysConfigured > 0) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-blue-50 text-blue-800 border border-blue-200">
          <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>
            Backend Server Key Active ({serverKeysConfigured}{' '}
            {serverKeysConfigured === 1 ? 'slot' : 'slots'})
          </span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200">
        <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        <span>No Gemini Key Configured</span>
      </span>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-800 shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Personal Gemini API Key
              </h3>
              {renderStatusBadge()}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed break-words">
              {hasSavedKey
                ? 'Your saved Gemini API key runs first for all research, generation, and scheduled posts. Backend server keys act as automatic backup failover.'
                : serverKeysConfigured > 0
                  ? 'Currently using the backend server Gemini key. Paste and save your own Gemini API key anytime to use your own quota first.'
                  : 'Paste and save your personal Gemini API key to enable live Google Search Grounding and AI article generation.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {variant === 'compact' && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{expanded ? 'Hide Key Box' : hasSavedKey ? 'View / Edit Key' : 'Add My Gemini Key'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {status && hasSavedKey && !status.decryptionAvailable && (
        <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Ephemeral encryption key changed on server restart. Re-paste and save your Gemini API
            key again (or configure <span className="font-mono">ENCRYPTION_KEY</span>).
          </span>
        </div>
      )}

      {expanded && (
        <div className="pt-3 border-t border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
                placeholder="Paste your Gemini API key (e.g. AIzaSy...)"
                autoComplete="off"
                spellCheck={false}
                className="w-full pl-3.5 pr-10 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
                title={showKey ? 'Hide API key' : 'Show saved API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition-colors"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={saving || removing || !trimmedInput}
                onClick={() => void handleSave()}
                className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : hasSavedKey ? 'Save / Update Key' : 'Save Key'}</span>
              </button>

              <button
                type="button"
                disabled={testing || (!trimmedInput && !hasSavedKey)}
                onClick={() => void handlePing()}
                className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Activity className={`w-3.5 h-3.5 ${testing ? 'animate-pulse' : ''}`} />
                <span>{testing ? 'Testing...' : 'Test Key'}</span>
              </button>

              {hasSavedKey && (
                <button
                  type="button"
                  disabled={removing || saving}
                  onClick={() => void handleRemove()}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:border-red-300 hover:text-red-600 disabled:opacity-50 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{removing ? 'Removing...' : 'Remove'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Encrypted at rest with AES-256-GCM and stored per user. You can view or edit your saved
              key whenever you log in.
            </span>
            {status?.updatedAt && (
              <span className="font-mono tabular-nums">
                Saved {formatShortTime(status.updatedAt)}
              </span>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
              <span className="break-words">{error}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
              <span className="break-words">{notice}</span>
            </div>
          )}

          {pingResult && (
            <div
              className={`flex items-start justify-between gap-2 text-xs rounded-lg p-2.5 border ${
                pingResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {pingResult.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                )}
                <span className="break-words">{pingResult.message}</span>
              </div>
              {pingResult.latencyMs > 0 && (
                <span className="font-mono text-[11px] shrink-0 tabular-nums opacity-80">
                  {pingResult.latencyMs}ms
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

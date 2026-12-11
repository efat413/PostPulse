import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, UserPlus, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

export type AuthModalTab = 'login' | 'register';

interface AuthModalProps {
  open: boolean;
  appName: string;
  iconUrl?: string;
  initialTab: AuthModalTab;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile, adminToken?: string) => void;
}

export function AuthModal({
  open,
  appName,
  iconUrl,
  initialTab,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthModalTab>(initialTab);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setShowPassword(false);
    setError(null);
    setPendingNotice(null);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPendingNotice(null);
    setLoading(true);
    try {
      if (tab === 'register') {
        const res = await api.register({ email, password, displayName });
        if (res.pendingApproval || !res.token) {
          setPendingNotice(
            res.message ||
              'Registration submitted. An administrator must approve your account before you can sign in.'
          );
          setPassword('');
          return;
        }
        onAuthenticated(res.token, res.user, res.adminToken);
        return;
      }

      const res = await api.login({ email, password });
      onAuthenticated(res.token, res.user, res.adminToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl p-5 sm:p-8 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo iconUrl={iconUrl} className="w-8 h-8" />
            <h2
              id="auth-modal-title"
              className="text-lg leading-tight font-semibold text-slate-900 break-words"
            >
              {tab === 'register' ? `Register on ${appName}` : `Login to ${appName}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 2-Tab Login / Register Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
              setPendingNotice(null);
            }}
            className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              tab === 'login'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
              setPendingNotice(null);
            }}
            className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              tab === 'register'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register
          </button>
        </div>

        {pendingNotice ? (
          <div className="mt-6 space-y-4">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Registration Awaiting Admin Approval</span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">{pendingNotice}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPendingNotice(null);
                setTab('login');
              }}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Return to Login
            </button>
          </div>
        ) : (
          <>
            {tab === 'register' ? (
              <p className="mt-3 text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                New member accounts require administrator approval before workspace access is
                unlocked.
              </p>
            ) : (
              <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                Sign in with your account email and password. Administrators are routed directly to
                the Admin &amp; Publishing Dashboard.
              </p>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {tab === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={tab === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'register' ? 'Minimum 8 characters' : 'Enter password'}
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
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {tab === 'register' ? (
                  <UserPlus className="w-4 h-4" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>
                  {loading
                    ? 'Please wait...'
                    : tab === 'register'
                      ? 'Submit Registration'
                      : 'Login'}
                </span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

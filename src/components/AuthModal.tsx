import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  MailCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

export type AuthModalTab = 'login' | 'register';
type AuthModalView = 'login' | 'register' | 'forgot-request' | 'forgot-verify';

interface AuthModalProps {
  open: boolean;
  appName: string;
  iconUrl?: string;
  initialTab: AuthModalTab;
  initialResetToken?: string | null;
  onResetTokenConsumed?: () => void;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile, adminToken?: string) => void;
}

export function AuthModal({
  open,
  appName,
  iconUrl,
  initialTab,
  initialResetToken,
  onResetTokenConsumed,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [view, setView] = useState<AuthModalView>(initialTab);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const wasOpenRef = React.useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) return;

    if (initialResetToken?.trim()) {
      setShowPassword(false);
      setShowNewPassword(false);
      setError(null);
      setPendingNotice(null);
      setResetNotice(null);
      setResetToken(initialResetToken.trim());
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setView('forgot-verify');
      return;
    }

    if (justOpened) {
      setShowPassword(false);
      setShowNewPassword(false);
      setError(null);
      setPendingNotice(null);
      setResetNotice(null);
      setResetToken('');
      setView(initialTab);
    }
  }, [initialTab, initialResetToken, open]);

  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isForgotView = view === 'forgot-request' || view === 'forgot-verify';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPendingNotice(null);
    setResetNotice(null);
    setLoading(true);
    try {
      if (view === 'register') {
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

      if (view === 'forgot-request') {
        const res = await api.forgotPassword(email.trim());
        setResetNotice(res.message);
        setResetToken('');
        setResetCode('');
        setNewPassword('');
        setConfirmNewPassword('');
        setView('forgot-verify');
        return;
      }

      if (view === 'forgot-verify') {
        if (newPassword.length < 8) {
          setError('New password must be at least 8 characters long.');
          return;
        }
        if (newPassword !== confirmNewPassword) {
          setError('New passwords do not match.');
          return;
        }
        if (!resetToken.trim() && (!email.trim() || !/^\d{6}$/.test(resetCode.trim()))) {
          setError('Enter your member email and the 6-digit verification code from your email.');
          return;
        }

        const res = await api.resetPassword({
          token: resetToken.trim() || undefined,
          email: resetToken.trim() ? undefined : email.trim(),
          code: resetToken.trim() ? undefined : resetCode.trim(),
          newPassword,
        });

        setResetToken('');
        setResetCode('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPassword('');
        if (res.email) {
          setEmail(res.email);
        }
        onResetTokenConsumed?.();
        setResetNotice(res.message);
        setView('login');
        return;
      }

      const res = await api.login({ email, password });
      onAuthenticated(res.token, res.user, res.adminToken);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : isForgotView
            ? 'Unable to process password reset request.'
            : 'Authentication failed.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    if (!email.trim()) {
      setError('Enter your member email address first to resend a verification code.');
      return;
    }
    setError(null);
    setResetNotice(null);
    setLoading(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setResetNotice(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resend verification code.');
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
              {view === 'register'
                ? `Register on ${appName}`
                : isForgotView
                  ? 'Reset Member Password'
                  : `Login to ${appName}`}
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

        {!isForgotView ? (
          <div className="mt-5 grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setView('login');
                setError(null);
                setPendingNotice(null);
                setResetNotice(null);
              }}
              className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                view === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setView('register');
                setError(null);
                setPendingNotice(null);
                setResetNotice(null);
              }}
              className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                view === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
          </div>
        ) : (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => {
                setResetToken('');
                onResetTokenConsumed?.();
                setError(null);
                setResetNotice(null);
                setView('login');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Login</span>
            </button>
          </div>
        )}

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
                setView('login');
              }}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Return to Login
            </button>
          </div>
        ) : (
          <>
            {view === 'register' && (
              <p className="mt-3 text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                New member accounts require administrator approval before workspace access is
                unlocked.
              </p>
            )}
            {view === 'login' && (
              <p className="mt-3 text-xs text-slate-600 leading-relaxed">
                Sign in with your account email and password. Administrators are routed directly to
                the Admin &amp; Publishing Dashboard.
              </p>
            )}
            {view === 'forgot-request' && (
              <p className="mt-3 text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                Enter your approved <strong>member</strong> email address to receive both a 6-digit
                verification code and a direct reset link. Administrator passcodes are managed
                separately via environment secrets.
              </p>
            )}
            {view === 'forgot-verify' && (
              <p className="mt-3 text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                {resetToken
                  ? 'Reset link verified. Choose a strong new password (at least 8 characters) for your member account.'
                  : 'Enter the 6-digit verification code sent to your email along with your new password.'}
              </p>
            )}

            {resetNotice && (
              <div className="mt-3 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{resetNotice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {view === 'register' && (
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

              {(view === 'login' ||
                view === 'register' ||
                view === 'forgot-request' ||
                (view === 'forgot-verify' && !resetToken)) && (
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
              )}

              {(view === 'login' || view === 'register') && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">Password</label>
                    {view === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setResetNotice(null);
                          setView('forgot-request');
                        }}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={view === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={view === 'register' ? 'Minimum 8 characters' : 'Enter password'}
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
              )}

              {view === 'forgot-verify' && (
                <>
                  {!resetToken && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="block text-xs font-medium text-slate-700">
                          6-Digit Verification Code
                        </label>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleResendCode}
                          className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-50"
                        >
                          Resend code
                        </button>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="w-full px-3.5 py-2.5 text-sm font-mono tracking-[0.25em] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        title={showNewPassword ? 'Hide new password' : 'Show new password'}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 transition-colors"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </>
              )}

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
                {view === 'register' ? (
                  <UserPlus className="w-4 h-4" />
                ) : view === 'forgot-request' ? (
                  <MailCheck className="w-4 h-4" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>
                  {loading
                    ? 'Please wait...'
                    : view === 'register'
                      ? 'Submit Registration'
                      : view === 'forgot-request'
                        ? 'Send Verification Code & Link'
                        : view === 'forgot-verify'
                          ? 'Update Password'
                          : 'Login'}
                </span>
              </button>

              {view === 'forgot-request' && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setResetToken('');
                      setView('forgot-verify');
                    }}
                    className="text-xs text-slate-600 hover:text-slate-900 underline"
                  >
                    Already have a 6-digit code? Enter it now
                  </button>
                </div>
              )}

              {view === 'forgot-verify' && resetToken && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setResetToken('');
                      onResetTokenConsumed?.();
                      setError(null);
                    }}
                    className="text-xs text-slate-600 hover:text-slate-900 underline"
                  >
                    Use email &amp; 6-digit verification code instead
                  </button>
                </div>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}

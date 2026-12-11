import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Search,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { formatShortTime } from '../../lib/api';
import type { AdminBackendOverview, UserApprovalStatus } from '../../types';

type MemberFilter = 'all' | UserApprovalStatus;

interface ResetTarget {
  id: string;
  email: string;
  displayName: string;
}

interface AdminMembersSectionProps {
  users: AdminBackendOverview['tables']['users'];
  approvalBusyId: string | null;
  resetBusy: boolean;
  userActionNotice: string | null;
  onDismissNotice: () => void;
  onApprovalChange: (userId: string, nextStatus: UserApprovalStatus) => void;
  onResetPasswordSubmit: (userId: string, newPassword: string) => Promise<boolean>;
}

export function AdminMembersSection({
  users,
  approvalBusyId,
  resetBusy,
  userActionNotice,
  onDismissNotice,
  onApprovalChange,
  onResetPasswordSubmit,
}: AdminMembersSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberFilter>('all');

  const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [copiedTempPassword, setCopiedTempPassword] = useState(false);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const u of users) {
      if (u.approvalStatus === 'pending') pending += 1;
      else if (u.approvalStatus === 'approved') approved += 1;
      else if (u.approvalStatus === 'rejected') rejected += 1;
    }
    return { all: users.length, pending, approved, rejected };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter !== 'all' && u.approvalStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, statusFilter]);

  function generateStrongTempPassword() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const bytes = new Uint8Array(14);
    window.crypto.getRandomValues(bytes);
    const next = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    setNewPasswordInput(next);
    setShowNewPassword(true);
    setCopiedTempPassword(false);
  }

  async function handleCopyTempPassword() {
    if (!newPasswordInput) return;
    try {
      await navigator.clipboard.writeText(newPasswordInput);
      setCopiedTempPassword(true);
      setTimeout(() => setCopiedTempPassword(false), 1800);
    } catch {
      // Clipboard may be restricted
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    const ok = await onResetPasswordSubmit(resetTarget.id, newPasswordInput);
    if (ok) {
      setResetTarget(null);
      setNewPasswordInput('');
      setShowNewPassword(false);
      setCopiedTempPassword(false);
    }
  }

  return (
    <div className="space-y-4">
      {userActionNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-900 flex items-center justify-between gap-3">
          <span>{userActionNotice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            className="text-emerald-700 hover:text-emerald-950"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {resetTarget && (
        <form
          onSubmit={handleResetSubmit}
          className="bg-white border border-blue-200 rounded-xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-slate-900 break-words">
                Reset Password · {resetTarget.displayName} (
                <span className="font-mono break-all">{resetTarget.email}</span>)
              </h4>
              <p className="text-xs text-slate-500 mt-0.5 break-words">
                Current passwords are stored with one-way hashing and remain hidden. Set a new
                temporary password below and copy it to share with the member.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetTarget(null);
                setNewPasswordInput('');
                setShowNewPassword(false);
                setCopiedTempPassword(false);
              }}
              aria-label="Cancel password reset"
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                New Password (minimum 8 characters)
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  value={newPasswordInput}
                  onChange={(e) => {
                    setNewPasswordInput(e.target.value);
                    setCopiedTempPassword(false);
                  }}
                  placeholder="Enter or generate new password"
                  className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={generateStrongTempPassword}
                className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Generate</span>
              </button>
              <button
                type="button"
                disabled={!newPasswordInput}
                onClick={handleCopyTempPassword}
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-700 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedTempPassword ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedTempPassword ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="submit"
                disabled={resetBusy || newPasswordInput.length < 8}
                className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{resetBusy ? 'Saving...' : 'Save Password'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Member Directory Card with Search & Status Segmented Controls */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-fit">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'pending', label: `Pending (${counts.pending})` },
                { id: 'approved', label: `Approved (${counts.approved})` },
                { id: 'rejected', label: `Rejected (${counts.rejected})` },
              ] as const
            ).map((filterTab) => (
              <button
                key={filterTab.id}
                type="button"
                onClick={() => setStatusFilter(filterTab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap font-mono tabular-nums ${
                  statusFilter === filterTab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {filterTab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or email..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="text-sm font-medium text-slate-800">
              {users.length === 0
                ? 'No member accounts registered yet.'
                : 'No accounts match your current filter.'}
            </div>
            {(searchQuery || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
                className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                Clear search and filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredUsers.map((u) => {
                const isRowBusy = approvalBusyId === u.id;
                const isAdminAccount = u.role === 'admin';
                return (
                  <div key={u.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 break-words">
                          {u.displayName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono break-all">{u.email}</div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium capitalize shrink-0 ${
                          u.approvalStatus === 'approved'
                            ? 'text-emerald-700'
                            : u.approvalStatus === 'pending'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {u.approvalStatus === 'approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : u.approvalStatus === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{u.approvalStatus}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>Role: {isAdminAccount ? 'Admin' : 'Member'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Joined {formatShortTime(u.createdAt)}
                      </span>
                    </div>

                    {isAdminAccount ? (
                      <div className="text-xs text-slate-400">Primary Admin</div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {u.approvalStatus !== 'approved' && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => onApprovalChange(u.id, 'approved')}
                            className="px-2.5 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-md transition-colors"
                          >
                            Approve
                          </button>
                        )}
                        {u.approvalStatus !== 'rejected' && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => onApprovalChange(u.id, 'rejected')}
                            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50 rounded-md transition-colors"
                          >
                            Reject
                          </button>
                        )}
                        {u.approvalStatus !== 'pending' && (
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => onApprovalChange(u.id, 'pending')}
                            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors"
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget({
                              id: u.id,
                              email: u.email,
                              displayName: u.displayName,
                            });
                            setNewPasswordInput('');
                            setShowNewPassword(false);
                            setCopiedTempPassword(false);
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 rounded-md transition-colors inline-flex items-center gap-1"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Reset Password</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-medium">Member</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Password</th>
                    <th className="py-3 px-4 font-medium">Access Status</th>
                    <th className="py-3 px-4 font-medium">Joined</th>
                    <th className="py-3 px-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredUsers.map((u) => {
                    const isRowBusy = approvalBusyId === u.id;
                    const isAdminAccount = u.role === 'admin';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{u.displayName}</div>
                          <div className="text-slate-500 font-mono">{u.email}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {isAdminAccount ? 'Admin' : 'Member'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                          ••••••••
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 font-medium capitalize ${
                              u.approvalStatus === 'approved'
                                ? 'text-emerald-700'
                                : u.approvalStatus === 'pending'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {u.approvalStatus === 'approved' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : u.approvalStatus === 'rejected' ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : (
                              <Clock className="w-3.5 h-3.5" />
                            )}
                            <span>{u.approvalStatus}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatShortTime(u.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isAdminAccount ? (
                            <span className="text-slate-400">Primary Admin</span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {u.approvalStatus !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => onApprovalChange(u.id, 'approved')}
                                  className="px-2.5 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-md transition-colors"
                                >
                                  Approve
                                </button>
                              )}
                              {u.approvalStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => onApprovalChange(u.id, 'rejected')}
                                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50 rounded-md transition-colors"
                                >
                                  Reject
                                </button>
                              )}
                              {u.approvalStatus !== 'pending' && (
                                <button
                                  type="button"
                                  disabled={isRowBusy}
                                  onClick={() => onApprovalChange(u.id, 'pending')}
                                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors"
                                >
                                  Suspend
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({
                                    id: u.id,
                                    email: u.email,
                                    displayName: u.displayName,
                                  });
                                  setNewPasswordInput('');
                                  setShowNewPassword(false);
                                  setCopiedTempPassword(false);
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 rounded-md transition-colors inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Reset Password</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

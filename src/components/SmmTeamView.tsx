import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import {
  DEFAULT_ROLE_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  type InboxPriority,
  type StaffPermissionKey,
  type StaffPerformanceItem,
  type StaffRole,
  type TeamStaffRecord,
  type TeamTaskRecord,
  type TeamTaskType,
} from '../types';
import { ConfirmDialog, useToast } from './UiFeedback';

const ALL_PERMS = Object.keys(STAFF_PERMISSION_LABELS) as StaffPermissionKey[];

export function SmmTeamView({ token }: { token: string }) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<'staff' | 'tasks' | 'performance'>('staff');
  const [staff, setStaff] = useState<TeamStaffRecord[]>([]);
  const [tasks, setTasks] = useState<TeamTaskRecord[]>([]);
  const [performance, setPerformance] = useState<StaffPerformanceItem[]>([]);
  const [isOwnerOrAdmin, setIsOwnerOrAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [lookupUsers, setLookupUsers] = useState<
    Array<{ id: string; email: string; displayName: string }>
  >([]);
  const [emailInput, setEmailInput] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('agent');
  const [titleInput, setTitleInput] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<StaffPermissionKey[]>(
    DEFAULT_ROLE_PERMISSIONS.agent
  );

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskType, setTaskType] = useState<TeamTaskType>('general');
  const [taskPriority, setTaskPriority] = useState<InboxPriority>('normal');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [removeTarget, setRemoveTarget] = useState<TeamStaffRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffRes, taskRes, perfRes] = await Promise.all([
        api.getSmmStaff(token),
        api.getSmmTasks(token),
        api.getSmmStaffPerformance(token),
      ]);
      setStaff(staffRes.staff);
      setIsOwnerOrAdmin(staffRes.currentAccess.isOwnerOrAdmin);
      setTasks(taskRes.tasks);
      setPerformance(perfRes.performance);
      if (staffRes.currentAccess.isOwnerOrAdmin) {
        const usersRes = await api.lookupSmmUsers(token).catch(() => ({ users: [] }));
        setLookupUsers(usersRes.users);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team workspace.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRoleChange = (nextRole: StaffRole) => {
    setStaffRole(nextRole);
    setSelectedPerms(DEFAULT_ROLE_PERMISSIONS[nextRole]);
  };

  const togglePerm = (perm: StaffPermissionKey) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    try {
      await api.addSmmStaff(token, {
        email: emailInput.trim(),
        staffRole,
        title: titleInput.trim() || undefined,
        permissions: selectedPerms,
      });
      notify('Staff member assigned using existing RBAC auth.', 'success');
      setEmailInput('');
      setTitleInput('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to assign staff.', 'error');
    }
  };

  const toggleStaffPermLive = async (member: TeamStaffRecord, perm: StaffPermissionKey) => {
    const next = member.permissions.includes(perm)
      ? member.permissions.filter((p) => p !== perm)
      : [...member.permissions, perm];
    try {
      await api.updateSmmStaff(token, member.id, { permissions: next });
      setStaff((prev) => prev.map((s) => (s.id === member.id ? { ...s, permissions: next } : s)));
      notify('Permissions updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update permissions.', 'error');
    }
  };

  const confirmRemoveStaff = async () => {
    if (!removeTarget) return;
    try {
      await api.removeSmmStaff(token, removeTarget.id);
      notify('Staff member removed.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove staff.', 'error');
    } finally {
      setRemoveTarget(null);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const matched = staff.find((s) => s.userId === taskAssignee);
    try {
      await api.createSmmTask(token, {
        title: taskTitle.trim(),
        description: taskDesc.trim() || undefined,
        taskType,
        priority: taskPriority,
        assignedToUserId: matched?.userId ?? null,
        assignedToName: matched?.displayName ?? null,
      });
      setTaskTitle('');
      setTaskDesc('');
      notify('Task created.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create task.', 'error');
    }
  };

  const handleTaskUpdate = async (
    taskId: string,
    payload: Parameters<typeof api.updateSmmTask>[2]
  ) => {
    try {
      await api.updateSmmTask(token, taskId, payload);
      notify('Task updated.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Team & Staff Management</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Reuses existing workspace authentication and RBAC — no separate login system, no role
            escalation, read-only audit logs for staff.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'staff', label: 'Staff & RBAC' },
              { id: 'tasks', label: `Tasks & Approvals (${tasks.filter((t) => t.status !== 'done').length})` },
              { id: 'performance', label: 'Performance' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                subTab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading team data...
        </div>
      ) : subTab === 'staff' ? (
        <div className="space-y-4">
          {isOwnerOrAdmin ? (
            <form
              onSubmit={handleAddStaff}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UserPlus className="h-4 w-4 text-blue-600" />
                Assign Existing User as Staff
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  required
                  list="smm-registered-users"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Registered user email"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <datalist id="smm-registered-users">
                  {lookupUsers.map((u) => (
                    <option key={u.id} value={u.email}>
                      {u.displayName}
                    </option>
                  ))}
                </datalist>
                <select
                  value={staffRole}
                  onChange={(e) => handleRoleChange(e.target.value as StaffRole)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="manager">Manager</option>
                  <option value="editor">Editor</option>
                  <option value="agent">Support Agent</option>
                  <option value="analyst">Analyst (Read-Only)</option>
                </select>
                <input
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Job title (optional)"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {ALL_PERMS.map((perm) => (
                  <label
                    key={perm}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                  >
                    <input
                      type="checkbox"
                      checked={selectedPerms.includes(perm)}
                      onChange={() => togglePerm(perm)}
                    />
                    {STAFF_PERMISSION_LABELS[perm]}
                  </label>
                ))}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Staff Assignment
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <Shield className="h-4 w-4 text-slate-500" />
              Viewing team directory with your assigned role permissions. Only workspace owners or
              admins can add/remove staff or modify RBAC permissions.
            </div>
          )}

          {staff.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No staff assigned yet. Assign registered users above to collaborate on Inbox, Comments,
              and Post Approvals.
            </div>
          ) : (
            <div className="space-y-3">
              {staff.map((member) => (
                <div
                  key={member.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        {member.displayName}{' '}
                        <span className="ml-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold uppercase text-blue-700">
                          {member.staffRole}
                        </span>
                      </h4>
                      <p className="text-xs text-slate-500">
                        {member.email} {member.title ? `· ${member.title}` : ''}
                      </p>
                    </div>
                    {isOwnerOrAdmin && (
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(member)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {ALL_PERMS.map((perm) => {
                      const active = member.permissions.includes(perm);
                      return (
                        <button
                          key={perm}
                          type="button"
                          disabled={!isOwnerOrAdmin}
                          onClick={() => void toggleStaffPermLive(member, perm)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                            active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          } ${isOwnerOrAdmin ? 'hover:opacity-80' : 'cursor-default'}`}
                        >
                          {active ? '✓ ' : ''}
                          {STAFF_PERMISSION_LABELS[perm]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : subTab === 'tasks' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTask}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ClipboardList className="h-4 w-4 text-blue-600" />
              Create Task or Post Approval Request
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TeamTaskType)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="general">General Task</option>
                <option value="conversation">Inbox Conversation</option>
                <option value="comment">Comment Reply</option>
                <option value="post_approval">Post Approval</option>
                <option value="follow_up">Customer Follow-up</option>
              </select>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as InboxPriority)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="low">Low Priority</option>
                <option value="normal">Normal Priority</option>
                <option value="high">High Priority</option>
                <option value="urgent">Urgent</option>
              </select>
              <select
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">Unassigned</option>
                {staff.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              placeholder="Optional instructions or link reference..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Task
            </button>
          </form>

          {tasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No tasks or approvals yet.
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((t) => (
                <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{t.title}</h4>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          {t.taskType.replace('_', ' ')}
                        </span>
                        <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                          {t.priority}
                        </span>
                        <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                          {t.status}
                        </span>
                        {t.approvalStatus && (
                          <span className="rounded bg-purple-50 px-2 py-0.5 font-semibold text-purple-700">
                            Approval: {t.approvalStatus}
                          </span>
                        )}
                        {t.assignedToName && (
                          <span className="text-slate-500">Assigned: {t.assignedToName}</span>
                        )}
                      </div>
                      {t.description && (
                        <p className="mt-2 text-xs text-slate-600">{t.description}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {t.taskType === 'post_approval' && t.approvalStatus !== 'approved' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleTaskUpdate(t.id, { approvalStatus: 'approved' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleTaskUpdate(t.id, { approvalStatus: 'rejected' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            <XCircle className="h-3 w-3" />
                            Reject
                          </button>
                        </>
                      )}
                      {t.status !== 'done' && (
                        <button
                          type="button"
                          onClick={() => void handleTaskUpdate(t.id, { status: 'done' })}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Mark Done
                        </button>
                      )}
                    </div>
                  </div>
                  {t.notes.length > 0 && (
                    <div className="mt-3 space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
                      {t.notes.map((n) => (
                        <div key={n.id} className="text-slate-700">
                          <span className="font-semibold">{n.author}:</span> {n.text}{' '}
                          <span className="text-[10px] text-slate-400">
                            ({formatShortTime(n.createdAt)})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-2.5 flex gap-2">
                    <input
                      value={noteDrafts[t.id] ?? ''}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      placeholder="Add internal note..."
                      className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const text = (noteDrafts[t.id] ?? '').trim();
                        if (!text) return;
                        setNoteDrafts((prev) => ({ ...prev, [t.id]: '' }));
                        void handleTaskUpdate(t.id, { noteText: text });
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Add Note
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Assigned Convs</th>
                <th className="px-4 py-3">Resolved</th>
                <th className="px-4 py-3">Comments Replied</th>
                <th className="px-4 py-3">Tasks Done / Open</th>
                <th className="px-4 py-3">Avg Response</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {performance.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No staff members assigned yet.
                  </td>
                </tr>
              ) : (
                performance.map((p) => (
                  <tr key={p.staffId}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{p.displayName}</td>
                    <td className="px-4 py-3 uppercase text-slate-600">{p.staffRole}</td>
                    <td className="px-4 py-3 tabular-nums">{p.assignedConversations}</td>
                    <td className="px-4 py-3 tabular-nums">{p.resolvedConversations}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {p.repliedComments} / {p.assignedComments}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {p.completedTasks} / {p.openTasks}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {p.avgResponseMinutes !== null ? `${p.avgResponseMinutes} min` : 'Not Available'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove Staff Member"
        message={`Remove ${removeTarget?.displayName ?? ''} from this workspace team? Their login account remains intact.`}
        confirmLabel="Remove"
        destructive
        onConfirm={() => void confirmRemoveStaff()}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}

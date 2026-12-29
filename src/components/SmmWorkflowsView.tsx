import React, { useCallback, useEffect, useState } from 'react';
import {
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Workflow,
} from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import type {
  AutomationRunRecord,
  AutomationWorkflowRecord,
  WorkflowActionType,
  WorkflowTriggerType,
} from '../types';
import { ConfirmDialog, useToast } from './UiFeedback';

const TRIGGERS: Array<{ id: WorkflowTriggerType; label: string }> = [
  { id: 'new_message', label: 'New Message Alert' },
  { id: 'new_comment', label: 'New Comment Alert' },
  { id: 'unreplied_message', label: 'Unreplied Message Reminder' },
  { id: 'unreplied_comment', label: 'Unreplied Comment Reminder' },
  { id: 'failed_post', label: 'Failed Post Alert' },
  { id: 'token_expiring', label: 'Token Expiration Alert' },
  { id: 'customer_followup_due', label: 'Customer Follow-up Reminder' },
  { id: 'keyword_detected', label: 'Keyword Detection' },
  { id: 'negative_comment', label: 'Negative Comment Detection' },
  { id: 'order_inquiry', label: 'Order Inquiry Detection' },
];

const ACTIONS: Array<{ id: WorkflowActionType; label: string }> = [
  { id: 'notify_only', label: 'Send Internal Alert' },
  { id: 'high_priority_alert', label: 'High Priority Alert' },
  { id: 'assign_staff', label: 'Assign to Staff Member' },
  { id: 'tag_customer', label: 'Tag CRM Customer' },
  { id: 'create_task', label: 'Create Team Task' },
];

export function SmmWorkflowsView({ token }: { token: string }) {
  const { notify } = useToast();
  const [workflows, setWorkflows] = useState<AutomationWorkflowRecord[]>([]);
  const [runs, setRuns] = useState<AutomationRunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningSweep, setRunningSweep] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState<WorkflowTriggerType>('unreplied_message');
  const [actionType, setActionType] = useState<WorkflowActionType>('notify_only');
  const [keywords, setKeywords] = useState('');
  const [assignToName, setAssignToName] = useState('');
  const [tag, setTag] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AutomationWorkflowRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSmmWorkflows(token);
      setWorkflows(res.workflows);
      setRuns(res.runs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workflows.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.createSmmWorkflow(token, {
        name: name.trim(),
        description: description.trim() || undefined,
        triggerType,
        conditions: {
          keywords: keywords
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
        },
        actionType,
        actionConfig: {
          assignToName: assignToName.trim() || null,
          tag: tag.trim() || null,
          taskTitleTemplate: taskTitle.trim() || null,
        },
        enabled: true,
      });
      setName('');
      setDescription('');
      setKeywords('');
      setAssignToName('');
      setTag('');
      setTaskTitle('');
      notify('Workflow created.', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create workflow.', 'error');
    }
  };

  const toggleEnabled = async (wf: AutomationWorkflowRecord) => {
    try {
      await api.updateSmmWorkflow(token, wf.id, { enabled: !wf.enabled });
      setWorkflows((prev) =>
        prev.map((item) => (item.id === wf.id ? { ...item, enabled: !wf.enabled } : item))
      );
      notify(wf.enabled ? 'Workflow disabled.' : 'Workflow enabled.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update workflow.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSmmWorkflow(token, deleteTarget.id);
      setWorkflows((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      notify('Workflow deleted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete workflow.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const runNow = async () => {
    setRunningSweep(true);
    try {
      const res = await api.evaluateSmmWorkflows(token);
      notify(
        `Check complete: ${res.notificationsCreated} alerts, ${res.workflowsTriggered} workflow triggers.`,
        'success'
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Workflow check failed.', 'error');
    } finally {
      setRunningSweep(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Workflow className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Automation & Workflows</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Internal reminders, alert routing, staff assignments, CRM tags, and task workflows.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void runNow()}
          disabled={runningSweep}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          <Play className="h-3.5 w-3.5" />
          {runningSweep ? 'Checking...' : 'Run Reminder Check'}
        </button>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Safe automation only: workflows cannot spam, send bulk messages, bypass platform limits,
          or perform sensitive customer-facing actions without human approval.
        </span>
      </div>

      <form onSubmit={handleCreate} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-bold text-slate-900">Workflow Builder</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Workflow name"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <select
            value={triggerType}
            onChange={(e) => setTriggerType(e.target.value as WorkflowTriggerType)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            {TRIGGERS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <select
            value={actionType}
            onChange={(e) => setActionType(e.target.value as WorkflowActionType)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            {ACTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <input
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="Keywords (comma separated)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {actionType === 'assign_staff' && (
            <input
              value={assignToName}
              onChange={(e) => setAssignToName(e.target.value)}
              placeholder="Staff name to assign"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          )}
          {actionType === 'tag_customer' && (
            <input
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="CRM tag (e.g. price-lead)"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          )}
          {actionType === 'create_task' && (
            <input
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Task title template"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          )}
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description (optional)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Workflow
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="space-y-2.5">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading workflows...
          </div>
        ) : workflows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No automation rules configured yet.
          </div>
        ) : (
          workflows.map((wf) => (
            <div
              key={wf.id}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <h4 className="text-sm font-bold text-slate-900">{wf.name}</h4>
                <p className="mt-0.5 text-xs text-slate-600">
                  When <span className="font-semibold">{wf.triggerType.replace(/_/g, ' ')}</span> →{' '}
                  <span className="font-semibold">{wf.actionType.replace(/_/g, ' ')}</span>
                  {wf.conditions.keywords && wf.conditions.keywords.length > 0
                    ? ` · keywords: ${wf.conditions.keywords.join(', ')}`
                    : ''}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Runs: {wf.runCount} · Last triggered: {formatShortTime(wf.lastTriggeredAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleEnabled(wf)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    wf.enabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {wf.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(wf)}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                  aria-label="Delete workflow"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
          Automation History
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-xs">
          <thead className="bg-slate-50 text-left font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Workflow</th>
              <th className="px-4 py-2.5">Trigger</th>
              <th className="px-4 py-2.5">Summary</th>
              <th className="px-4 py-2.5">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {runs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                  No execution history yet.
                </td>
              </tr>
            ) : (
              runs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{r.workflowName}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.triggerType.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-2.5 text-slate-700">{r.summary}</td>
                  <td className="px-4 py-2.5 text-slate-500">{formatShortTime(r.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Workflow"
        message={`Delete "${deleteTarget?.name ?? ''}"? Execution history will remain logged.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, SlidersHorizontal } from 'lucide-react';
import { api, formatShortTime } from '../lib/api';
import type { NotificationCategory, NotificationPreferences, NotificationRecord } from '../types';
import { useToast } from './UiFeedback';

const PREF_LABELS: Array<{ key: NotificationCategory; label: string }> = [
  { key: 'new_message', label: 'New Message Notification' },
  { key: 'new_comment', label: 'New Comment Notification' },
  { key: 'unreplied_message', label: 'Unreplied Message Reminder' },
  { key: 'unreplied_comment', label: 'Unreplied Comment Reminder' },
  { key: 'failed_post', label: 'Failed Post Alert' },
  { key: 'published_post', label: 'Successful Publishing Notification' },
  { key: 'token_expiry', label: 'Token Expiry Notification' },
  { key: 'account_disconnected', label: 'Account Disconnected Notification' },
  { key: 'staff_assignment', label: 'Staff Assignment Notification' },
  { key: 'high_priority', label: 'High Priority Alert' },
  { key: 'complaint', label: 'Complaint Alert' },
  { key: 'workflow', label: 'Workflow Alerts' },
];

export function SmmNotificationsView({
  token,
  onUnreadChange,
  onNavigateTab,
}: {
  token: string;
  onUnreadChange?: (count: number) => void;
  onNavigateTab?: (tab: string) => void;
}) {
  const { notify } = useToast();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, prefRes] = await Promise.all([
        api.getSmmNotifications(token),
        api.getNotificationPreferences(token),
      ]);
      setItems(listRes.notifications);
      onUnreadChange?.(listRes.unreadCount);
      setPrefs(prefRes.preferences);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, notify, onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (id: string) => {
    try {
      await api.markNotificationRead(token, id);
      setItems((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        onUnreadChange?.(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to mark notification read.', 'error');
    }
  };

  const markAllRead = async () => {
    try {
      await api.markAllNotificationsRead(token);
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadChange?.(0);
      notify('All notifications marked as read.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to mark all notifications read.', 'error');
    }
  };

  const togglePref = async (key: NotificationCategory) => {
    if (!prefs) return;
    const previous = prefs;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try {
      await api.updateNotificationPreferences(token, next);
    } catch (err) {
      setPrefs(previous);
      notify(err instanceof Error ? err.message : 'Failed to save preference.', 'error');
    }
  };

  const visible = items.filter((n) => (filter === 'unread' ? !n.isRead : true));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Notification Center</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Deduplicated operational alerts only — no duplicate noise or fake success messages.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilter(filter === 'all' ? 'unread' : 'all')}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {filter === 'all' ? 'Show Unread' : 'Show All'}
          </button>
          <button
            type="button"
            onClick={() => setShowPrefs((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Preferences
          </button>
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </button>
        </div>
      </div>

      {showPrefs && prefs && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-slate-900">Notification Preferences</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {PREF_LABELS.map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={() => void togglePref(item.key)}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading notifications...
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          All caught up! No notifications in this view.
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((n) => {
            const badge =
              n.severity === 'critical'
                ? 'bg-rose-100 text-rose-800'
                : n.severity === 'warning'
                  ? 'bg-amber-100 text-amber-800'
                  : n.severity === 'success'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-blue-50 text-blue-700';
            return (
              <div
                key={n.id}
                className={`flex flex-col gap-2 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                  n.isRead
                    ? 'border-slate-200 bg-white'
                    : 'border-blue-200 bg-blue-50/40 dark:border-blue-900 dark:bg-blue-950/30'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${badge}`}>
                      {n.severity}
                    </span>
                    <span className="text-sm font-bold text-slate-900">{n.title}</span>
                    <span className="text-[11px] text-slate-400">{formatShortTime(n.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {n.targetTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.(n.targetTab!)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Open
                    </button>
                  )}
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => void markRead(n.id)}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

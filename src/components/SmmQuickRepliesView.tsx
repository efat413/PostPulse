import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Edit3,
  MessageSquareText,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  REPLY_TEMPLATE_CATEGORIES,
  TEMPLATE_VARIABLE_HINTS,
  type ReplyTemplateCategory,
  type SavedReplyRecord,
} from '../types';
import { ConfirmDialog, useToast } from './UiFeedback';

export function SmmQuickRepliesView({
  token,
  language = 'en',
}: {
  token: string;
  language?: 'en' | 'bn';
}) {
  const { notify } = useToast();
  const [templates, setTemplates] = useState<SavedReplyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ReplyTemplateCategory | 'all' | 'favorites'>(
    'all'
  );
  const [editing, setEditing] = useState<SavedReplyRecord | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [shortcut, setShortcut] = useState('');
  const [category, setCategory] = useState<ReplyTemplateCategory>('price_inquiry');
  const [text, setText] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SavedReplyRecord | null>(null);

  const [previewVars, setPreviewVars] = useState<Record<string, string>>({
    '{{customer_name}}': 'Rafiq',
    '{{product_name}}': 'Sample Product',
    '{{price}}': '৳[verify]',
    '{{delivery_charge}}': '৳[verify]',
    '{{order_id}}': '#ORD-1001',
    '{{tracking_id}}': 'TRK-[verify]',
    '{{payment_method}}': 'Cash on Delivery / bKash',
    '{{store_name}}': 'Rongdhonu Trade',
    '{{support_phone}}': '[verify phone]',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSavedReplies(token);
      setTemplates(res.savedReplies);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load quick replies.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setShortcut('');
    setCategory('price_inquiry');
    setText('');
    setIsFavorite(false);
    setShowForm(false);
  };

  const openEdit = (tpl: SavedReplyRecord) => {
    setEditing(tpl);
    setTitle(tpl.title);
    setShortcut(tpl.shortcut ?? '');
    setCategory(tpl.category ?? 'custom');
    setText(tpl.text);
    setIsFavorite(Boolean(tpl.isFavorite));
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !text.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await api.updateSavedReply(token, editing.id, {
          title: title.trim(),
          text: text.trim(),
          shortcut: shortcut.trim() || null,
          category,
          isFavorite,
        });
        notify('Template updated.', 'success');
      } else {
        await api.createSavedReply(token, {
          title: title.trim(),
          text: text.trim(),
          shortcut: shortcut.trim() || undefined,
          category,
          isFavorite,
        });
        notify('Template created.', 'success');
      }
      resetForm();
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save template.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleFavorite = async (tpl: SavedReplyRecord) => {
    try {
      await api.updateSavedReply(token, tpl.id, { isFavorite: !tpl.isFavorite });
      setTemplates((prev) =>
        prev.map((item) => (item.id === tpl.id ? { ...item, isFavorite: !tpl.isFavorite } : item))
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update favorite.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSavedReply(token, deleteTarget.id);
      setTemplates((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      notify('Template deleted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete template.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const renderPreview = (raw: string) => {
    let out = raw;
    for (const [k, v] of Object.entries(previewVars)) {
      out = out.split(k).join(v);
    }
    return out;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (categoryFilter === 'favorites' && !tpl.isFavorite) return false;
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'favorites' &&
        (tpl.category ?? 'custom') !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return `${tpl.title} ${tpl.text} ${tpl.shortcut ?? ''} ${tpl.category ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [templates, search, categoryFilter]);

  const copyText = async (raw: string) => {
    try {
      await navigator.clipboard.writeText(renderPreview(raw));
      notify('Copied reply draft to clipboard.', 'success');
    } catch {
      notify('Clipboard copy not available.', 'warning');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">
              {language === 'bn' ? 'কুইক রিপ্লাই ও টেমপ্লেট' : 'Quick Replies & Templates'}
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Reusable manual reply templates with categories, favorites, and dynamic variables.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-3.5 w-3.5" />
          New Template
        </button>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Human-approval policy: templates never auto-reply without permission. Always verify
          product prices, delivery charges, order IDs, and platform messaging rules before sending.
        </span>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {editing ? 'Edit Template' : 'Create Quick Reply Template'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Template title (e.g. Dhaka Delivery Fee)"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ReplyTemplateCategory)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              {REPLY_TEMPLATE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
            <input
              value={shortcut}
              onChange={(e) => setShortcut(e.target.value)}
              placeholder="Shortcut (e.g. /delivery)"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_VARIABLE_HINTS.map((variable) => (
              <button
                key={variable}
                type="button"
                onClick={() => setText((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${variable}`)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700"
              >
                + {variable}
              </button>
            ))}
          </div>
          <textarea
            required
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write the verified reply text..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
          {text.trim() && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <div className="mb-1 font-semibold text-slate-500">Live Variable Preview</div>
              <p className="whitespace-pre-wrap">{renderPreview(text)}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isFavorite}
                onChange={(e) => setIsFavorite(e.target.checked)}
              />
              Mark as favorite template
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Template'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:grid-cols-[1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by title, shortcut, or text..."
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as ReplyTemplateCategory | 'all' | 'favorites')
          }
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="all">All Categories</option>
          <option value="favorites">Favorites Only</option>
          {REPLY_TEMPLATE_CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading templates...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          No quick reply templates match your filter. Create your first verified template above.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((tpl) => {
            const catMeta = REPLY_TEMPLATE_CATEGORIES.find((c) => c.id === (tpl.category ?? 'custom'));
            return (
              <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="truncate text-sm font-bold text-slate-900">{tpl.title}</h4>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                          {catMeta?.label ?? 'Custom Reply'}
                        </span>
                        {tpl.shortcut && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-slate-600">
                            {tpl.shortcut}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(tpl)}
                      className={`rounded-lg p-1.5 ${
                        tpl.isFavorite ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'
                      }`}
                      aria-label="Toggle favorite"
                    >
                      <Star className={`h-4 w-4 ${tpl.isFavorite ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                    {tpl.text}
                  </p>
                  {Array.isArray(tpl.variables) && tpl.variables.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {tpl.variables.map((v) => (
                        <span
                          key={v}
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => void copyText(tpl.text)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3 w-3" />
                    Copy Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3 w-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <details className="rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-xs font-semibold text-slate-700">
          Customize Variable Preview Values (sample only)
        </summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {Object.entries(previewVars).map(([k, v]) => (
            <label key={k} className="block text-[11px]">
              <span className="font-mono text-slate-500">{k}</span>
              <input
                value={v}
                onChange={(e) => setPreviewVars((prev) => ({ ...prev, [k]: e.target.value }))}
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs"
              />
            </label>
          ))}
        </div>
      </details>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Quick Reply Template"
        message={`Delete "${deleteTarget?.title ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

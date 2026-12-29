import React, { useEffect, useState } from 'react';
import { Loader2, ShoppingBag, X } from 'lucide-react';
import { api } from '../lib/api';
import type { CrmOrderRecord, CrmOrderStatus, CrmPlatform } from '../types';

export interface QuickOrderTarget {
  name: string;
  platform: CrmPlatform;
  handle?: string;
  conversationId?: string | null;
  sourceText?: string;
  sourceLabel?: string;
}

interface QuickOrderModalProps {
  open: boolean;
  token: string;
  target: QuickOrderTarget | null;
  onClose: () => void;
  onOrderSaved: (info: { order: CrmOrderRecord; customerName: string }) => void;
}

function extractPhoneCandidate(text?: string): string {
  if (!text) return '';
  const match = text.match(/(?:\+?88)?01[3-9]\d{8}|\+?\d[\d\s-]{8,14}\d/);
  return match ? match[0].trim() : '';
}

const ORDER_STATUS_OPTIONS: { value: CrmOrderStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
];

export function QuickOrderModal({
  open,
  token,
  target,
  onClose,
  onOrderSaved,
}: QuickOrderModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [itemsSummary, setItemsSummary] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('BDT');
  const [status, setStatus] = useState<CrmOrderStatus>('confirmed');
  const [addressNote, setAddressNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    setCustomerName(target.name || '');
    setPhone(extractPhoneCandidate(target.sourceText));
    setItemsSummary('');
    setAmount('');
    setCurrency('BDT');
    setStatus('confirmed');
    setAddressNote(
      target.sourceText ? target.sourceText.trim().slice(0, 240) : ''
    );
    setError(null);
  }, [open, target]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open || !target) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!target || saving) return;

    const cleanName = customerName.trim();
    const cleanItems = itemsSummary.trim();
    const numericAmount = Number(amount);

    if (!cleanName) {
      setError('Please enter a customer name.');
      return;
    }
    if (!cleanItems) {
      setError('Please enter the product or items summary.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      setError('Please enter a valid order amount.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const existingList = await api.getCrmCustomers(token);
      const normName = cleanName.toLowerCase();
      const normHandle = (target.handle || '').trim().toLowerCase();

      const matched = existingList.customers.find((c) => {
        if (c.platform !== target.platform) return false;
        if (normHandle && (c.handle || '').trim().toLowerCase() === normHandle) {
          return true;
        }
        return c.name.trim().toLowerCase() === normName;
      });

      let customerId: string;
      const cleanPhone = phone.trim();
      const cleanNote = addressNote.trim();

      if (matched) {
        customerId = matched.id;
        const patch: Parameters<typeof api.updateCrmCustomer>[2] = {};
        if (cleanPhone && !matched.phone) {
          patch.phone = cleanPhone;
        }
        if (cleanNote) {
          patch.addNote = `Order note (${cleanItems}): ${cleanNote}`;
        }
        if (Object.keys(patch).length > 0) {
          await api.updateCrmCustomer(token, matched.id, patch);
        }
      } else {
        const created = await api.createCrmCustomer(token, {
          name: cleanName,
          platform: target.platform,
          handle: target.handle || undefined,
          phone: cleanPhone || undefined,
          category: status === 'pending' ? 'pending_order' : 'regular',
          tags: ['quick-order'],
          followUpNote: cleanNote || undefined,
        });
        customerId = created.customer.id;
        if (cleanNote) {
          await api.updateCrmCustomer(token, customerId, {
            addNote: `Order note (${cleanItems}): ${cleanNote}`,
          });
        }
      }

      const { order } = await api.createCrmOrder(token, {
        customerId,
        conversationId: target.conversationId ?? undefined,
        itemsSummary: cleanItems,
        amount: numericAmount,
        currency: currency.trim().toUpperCase() || 'BDT',
        status,
      });

      onOrderSaved({ order, customerName: cleanName });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order to Social CRM.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Save quick order to Social CRM"
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Save as Order
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Saves directly to Social CRM · {target.platform}
                {target.sourceLabel ? ` · ${target.sourceLabel}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer full name"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone Number (optional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Product / Items Summary
            </label>
            <input
              type="text"
              required
              value={itemsSummary}
              onChange={(e) => setItemsSummary(e.target.value)}
              placeholder="e.g. 2x Black Hoodie (Size L)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Amount
              </label>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="BDT">BDT</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="INR">INR</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CrmOrderStatus)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {ORDER_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Address / Delivery Note (optional)
            </label>
            <textarea
              rows={2}
              value={addressNote}
              onChange={(e) => setAddressNote(e.target.value)}
              placeholder="Delivery address, size/color notes, or message excerpt..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white inline-flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{saving ? 'Saving...' : 'Save Order'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

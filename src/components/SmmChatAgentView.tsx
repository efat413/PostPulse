import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, formatShortTime, safeExternalHref } from '../lib/api';
import type {
  ChatAgentConfig,
  ChatAgentLanguage,
  ChatAgentOrderCapture,
  ChatAgentProduct,
  ChatAgentStockStatus,
  ChatAgentTone,
  CrmOrderRecord,
} from '../types';
import { useToast } from './UiFeedback';

type AgentSubTab = 'setup' | 'products' | 'simulator' | 'orders';

interface FacebookSourceItem {
  sourceKey: string;
  origin: 'connection' | 'inbox_channel' | 'smm_account';
  label: string;
  pageId: string;
}

interface CapturedOrderRow extends CrmOrderRecord {
  customerName: string;
  customerPhone: string | null;
  platform: string;
  isAiOrder: boolean;
}

interface DraftImportedProduct {
  name: string;
  price: number | null;
  currency: string;
  colors: string[];
  description: string;
  details: string;
  stockStatus: ChatAgentStockStatus;
  imageUrl: string | null;
  productUrl: string | null;
  sourceUrl: string;
  selected: boolean;
}

interface SimMessage {
  id: string;
  role: 'customer' | 'agent';
  text: string;
  imageUrl?: string | null;
  imageLabel?: string | null;
  matchedProduct?: ChatAgentProduct | null;
  orderConfirmed?: boolean;
  orderCode?: string | null;
}

const EMPTY_PRODUCT_FORM = {
  id: '',
  name: '',
  price: '',
  currency: 'BDT',
  colors: '',
  stockStatus: 'in_stock' as ChatAgentStockStatus,
  description: '',
  details: '',
  imageUrl: '',
  productUrl: '',
  enabled: true,
};

export function SmmChatAgentView({
  token,
  onNavigateTab,
}: {
  token: string;
  onNavigateTab?: (tab: string) => void;
}) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<AgentSubTab>('setup');
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const [config, setConfig] = useState<ChatAgentConfig | null>(null);
  const [products, setProducts] = useState<ChatAgentProduct[]>([]);
  const [fbSources, setFbSources] = useState<FacebookSourceItem[]>([]);
  const [orders, setOrders] = useState<CapturedOrderRow[]>([]);

  // Product Import state
  const [importUrl, setImportUrl] = useState('');
  const [crawling, setCrawling] = useState(false);
  const [selectedFbSource, setSelectedFbSource] = useState('');
  const [importingFb, setImportingFb] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importedMeta, setImportedMeta] = useState<{ storeName: string; deliveryInfo: string } | null>(null);
  const [importedDrafts, setImportedDrafts] = useState<DraftImportedProduct[]>([]);
  const [savingImported, setSavingImported] = useState(false);

  // Manual Product Form state
  const [showProductForm, setShowProductForm] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [savingProduct, setSavingProduct] = useState(false);

  // Simulator state
  const [simMessages, setSimMessages] = useState<SimMessage[]>([]);
  const [simInput, setSimInput] = useState('');
  const [simSending, setSimSending] = useState(false);
  const [simSaveOrderToCrm, setSimSaveOrderToCrm] = useState(true);
  const [latestCapture, setLatestCapture] = useState<ChatAgentOrderCapture | null>(null);
  const [latestMissing, setLatestMissing] = useState<string[]>([]);
  const [latestIntent, setLatestIntent] = useState<string>('');
  const [latestCreatedOrder, setLatestCreatedOrder] = useState<CrmOrderRecord | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getChatAgentConfig(token);
      setConfig(data.config);
      setProducts(data.products);
      setFbSources(data.facebookSources);
      setOrders(data.capturedOrders);
      if (data.facebookSources.length > 0) {
        setSelectedFbSource((prev) => prev || data.facebookSources[0].sourceKey);
      }
      if (data.config.websiteUrl) {
        setImportUrl((prev) => prev || data.config.websiteUrl);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load AI Chat Agent.', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await api.saveChatAgentConfig(token, config);
      setConfig(res.config);
      notify('AI Agent settings saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save agent settings.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCrawlUrl = async () => {
    const trimmed = importUrl.trim();
    if (!trimmed) {
      notify('Enter a website or Facebook Page link first.', 'warning');
      return;
    }
    setCrawling(true);
    setImportNotice(null);
    setImportedDrafts([]);
    setImportedMeta(null);
    try {
      const res = await api.crawlChatAgentUrl(token, trimmed);
      setImportedDrafts(res.products.map((p) => ({ ...p, selected: true })));
      if (res.storeName || res.deliveryInfo) {
        setImportedMeta({ storeName: res.storeName, deliveryInfo: res.deliveryInfo });
      }
      if (res.notice) {
        setImportNotice(res.notice);
      }
      if (res.products.length === 0) {
        notify('No clear product cards found on that link. You can add products manually or use a specific product page URL.', 'warning');
      } else {
        notify(`Found ${res.products.length} product(s) from the link! Review and save below.`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to scan website link.', 'error');
    } finally {
      setCrawling(false);
    }
  };

  const handleImportFacebook = async () => {
    if (!selectedFbSource) {
      notify('Select a connected Facebook Page first.', 'warning');
      return;
    }
    setImportingFb(true);
    setImportNotice(null);
    setImportedDrafts([]);
    setImportedMeta(null);
    try {
      const res = await api.importChatAgentFacebook(token, selectedFbSource);
      setImportedDrafts(res.products.map((p) => ({ ...p, selected: true })));
      if (res.storeName || res.deliveryInfo) {
        setImportedMeta({ storeName: res.storeName, deliveryInfo: res.deliveryInfo });
      }
      if (res.products.length === 0) {
        notify('No product posts found on that Facebook Page yet.', 'warning');
      } else {
        notify(`Collected ${res.products.length} product(s) from your Facebook Page!`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to import from Facebook Page.', 'error');
    } finally {
      setImportingFb(false);
    }
  };

  const handleSaveImportedProducts = async () => {
    const selected = importedDrafts.filter((d) => d.selected);
    if (selected.length === 0) {
      notify('Select at least one product to save.', 'warning');
      return;
    }
    setSavingImported(true);
    try {
      const res = await api.createChatAgentProducts(
        token,
        selected.map(({ selected: _sel, ...rest }) => rest)
      );
      setProducts((prev) => [...res.products, ...prev]);
      if (importedMeta && config) {
        const nextCfg: Partial<ChatAgentConfig> = {};
        if (importedMeta.storeName && !config.storeName) nextCfg.storeName = importedMeta.storeName;
        if (importedMeta.deliveryInfo && !config.deliveryInfo) nextCfg.deliveryInfo = importedMeta.deliveryInfo;
        if (Object.keys(nextCfg).length > 0) {
          const updated = await api.saveChatAgentConfig(token, nextCfg);
          setConfig(updated.config);
        }
      }
      setImportedDrafts([]);
      setImportedMeta(null);
      notify(`Saved ${res.products.length} product(s) to your AI Agent catalog!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save imported products.', 'error');
    } finally {
      setSavingImported(false);
    }
  };

  const openAddProduct = () => {
    setProductForm(EMPTY_PRODUCT_FORM);
    setShowProductForm(true);
  };

  const openEditProduct = (p: ChatAgentProduct) => {
    setProductForm({
      id: p.id,
      name: p.name,
      price: p.price !== null ? String(p.price) : '',
      currency: p.currency,
      colors: p.colors.join(', '),
      stockStatus: p.stockStatus,
      description: p.description,
      details: p.details,
      imageUrl: p.imageUrl ?? '',
      productUrl: p.productUrl ?? '',
      enabled: p.enabled,
    });
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim()) {
      notify('Enter a product name.', 'warning');
      return;
    }
    setSavingProduct(true);
    try {
      const payload = {
        name: productForm.name.trim(),
        price: productForm.price.trim() ? Number(productForm.price) : null,
        currency: productForm.currency.trim().toUpperCase() || 'BDT',
        colors: productForm.colors
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        stockStatus: productForm.stockStatus,
        description: productForm.description.trim(),
        details: productForm.details.trim(),
        imageUrl: productForm.imageUrl.trim() || null,
        productUrl: productForm.productUrl.trim() || null,
        enabled: productForm.enabled,
      };
      if (productForm.id) {
        const res = await api.updateChatAgentProduct(token, productForm.id, payload);
        setProducts((prev) => prev.map((p) => (p.id === res.product.id ? res.product : p)));
        notify('Product updated.', 'success');
      } else {
        const res = await api.createChatAgentProducts(token, [payload]);
        setProducts((prev) => [...res.products, ...prev]);
        notify('Product added to your AI Agent.', 'success');
      }
      setShowProductForm(false);
      setProductForm(EMPTY_PRODUCT_FORM);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save product.', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProduct = async (p: ChatAgentProduct) => {
    try {
      const res = await api.updateChatAgentProduct(token, p.id, { enabled: !p.enabled });
      setProducts((prev) => prev.map((item) => (item.id === p.id ? res.product : item)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to toggle product.', 'error');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await api.deleteChatAgentProduct(token, id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      notify('Product removed.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete product.', 'error');
    }
  };

  const handleSendSimMessage = async (e?: React.FormEvent, customText?: string) => {
    if (e) e.preventDefault();
    const text = (customText ?? simInput).trim();
    if (!text || simSending) return;
    const nextUserMsg: SimMessage = {
      id: `sim_u_${Date.now()}`,
      role: 'customer',
      text,
    };
    const nextHistory = [...simMessages, nextUserMsg];
    setSimMessages(nextHistory);
    setSimInput('');
    setSimSending(true);
    try {
      const res = await api.testChatAgent(token, {
        messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        customerName: 'Demo Customer',
        saveOrderToCrm: simSaveOrderToCrm,
      });
      const r = res.result;
      setLatestCapture(r.orderCapture);
      setLatestMissing(r.missingOrderFields);
      setLatestIntent(r.intent);
      if (r.createdOrder) {
        setLatestCreatedOrder(r.createdOrder);
        void loadAll();
        notify(`Order ${r.createdOrder.orderCode} confirmed & marked in CRM!`, 'success');
      }
      setSimMessages((prev) => [
        ...prev,
        {
          id: `sim_a_${Date.now()}`,
          role: 'agent',
          text: r.replyText,
          imageUrl: r.imageAttachment?.url ?? r.matchedProduct?.imageUrl ?? null,
          imageLabel: r.imageAttachment?.label ?? r.matchedProduct?.name ?? null,
          matchedProduct: r.matchedProduct,
          orderConfirmed: r.orderCapture.isOrderConfirmed,
          orderCode: r.createdOrder?.orderCode ?? null,
        },
      ]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'AI Agent test failed.', 'error');
    } finally {
      setSimSending(false);
    }
  };

  const resetSimulator = () => {
    setSimMessages([]);
    setLatestCapture(null);
    setLatestMissing([]);
    setLatestIntent('');
    setLatestCreatedOrder(null);
  };

  if (loading || !config) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center justify-center gap-2 text-sm text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
        Loading your personal AI Chat Agent...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Master Toggle */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">Your Personal AI Sales &amp; Order Agent</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Train your own agent with products, your website link, or your connected Facebook Page. Automatically shares product images, answers questions, and marks confirmed orders.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => {
              const prevConfig = config;
              const next = { ...config, enabled: !config.enabled };
              setConfig(next);
              void api
                .saveChatAgentConfig(token, { enabled: next.enabled })
                .then((res) => {
                  setConfig(res.config);
                  notify(
                    res.config.enabled
                      ? 'Auto-reply enabled for incoming chat messages.'
                      : 'Auto-reply paused.',
                    'success'
                  );
                })
                .catch((err) => {
                  setConfig(prevConfig);
                  notify(err instanceof Error ? err.message : 'Failed to toggle.', 'error');
                });
            }}
            className={`w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl text-xs font-semibold border transition inline-flex items-center gap-1.5 whitespace-nowrap ${
              config.enabled
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                config.enabled ? 'bg-white' : 'bg-slate-400'
              }`}
            />
            {config.enabled ? 'Auto-Reply ON' : 'Auto-Reply OFF'}
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2">
        {(
          [
            { id: 'setup', label: 'Setup & Rules', fullLabel: 'Agent Setup & Instructions', icon: Sparkles },
            { id: 'products', label: `Products (${products.length})`, fullLabel: `Products & Import (${products.length})`, icon: Package },
            { id: 'simulator', label: 'Test Chat', fullLabel: 'Test Chat Simulator', icon: MessageSquare },
            { id: 'orders', label: `Orders (${orders.length})`, fullLabel: `Captured Orders (${orders.length})`, icon: ShoppingBag },
          ] as Array<{ id: AgentSubTab; label: string; fullLabel: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3 sm:px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center sm:justify-start gap-1.5 transition whitespace-nowrap ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden truncate">{tab.label}</span>
              <span className="hidden sm:inline">{tab.fullLabel}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SETUP & INSTRUCTIONS */}
      {subTab === 'setup' && (
        <form onSubmit={handleSaveConfig} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Agent Name</label>
              <input
                value={config.agentName}
                onChange={(e) => setConfig({ ...config, agentName: e.target.value })}
                placeholder="e.g. Ayesha / Shop Bot"
                className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Store / Page Name</label>
              <input
                value={config.storeName}
                onChange={(e) => setConfig({ ...config, storeName: e.target.value })}
                placeholder="e.g. Urban Style BD"
                className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reply Language</label>
              <select
                value={config.language}
                onChange={(e) =>
                  setConfig({ ...config, language: e.target.value as ChatAgentLanguage })
                }
                className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              >
                <option value="auto">Auto (Match Customer)</option>
                <option value="banglish">Banglish (Natural)</option>
                <option value="bn">Bengali (বাংলা)</option>
                <option value="en">English</option>
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tone</label>
              <select
                value={config.tone}
                onChange={(e) => setConfig({ ...config, tone: e.target.value as ChatAgentTone })}
                className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              >
                <option value="friendly">Friendly &amp; Helpful</option>
                <option value="professional">Professional</option>
                <option value="casual">Casual &amp; Warm</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Store Website URL (optional)
            </label>
            <input
              type="text"
              inputMode="url"
              value={config.websiteUrl}
              onChange={(e) => setConfig({ ...config, websiteUrl: e.target.value })}
              placeholder="https://yourstore.com"
              className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Custom Instructions (How your AI Agent should talk &amp; handle customers)
            </label>
            <textarea
              rows={5}
              value={config.customInstructions}
              onChange={(e) => setConfig({ ...config, customInstructions: e.target.value })}
              placeholder="Example: Always greet with Assalamu Alaikum. Give 5% discount only if customer buys 3+ pieces. Never promise same-day delivery outside Dhaka. Ask for Name, Address, Quantity, Color, and Phone to confirm orders."
              className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Delivery Charge, Payment &amp; Return Policy
            </label>
            <textarea
              rows={3}
              value={config.deliveryInfo}
              onChange={(e) => setConfig({ ...config, deliveryInfo: e.target.value })}
              placeholder="Example: Inside Dhaka 70 TK (1-2 days), Outside Dhaka 130 TK (2-4 days). Cash on Delivery available. 7 days exchange policy."
              className="w-full rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoSendImages}
                onChange={(e) => setConfig({ ...config, autoSendImages: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-blue-600 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">
                  Auto-send product image when matched
                </div>
                <div className="text-[11px] text-slate-500 leading-relaxed">
                  When a customer mentions a product name, automatically attach its image with price &amp; details.
                </div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.autoConfirmOrders}
                onChange={(e) => setConfig({ ...config, autoConfirmOrders: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-blue-600 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">
                  Auto-mark &amp; save confirmed orders in CRM
                </div>
                <div className="text-[11px] text-slate-500 leading-relaxed">
                  Once customer gives Name, Address, Quantity &amp; Color, automatically tag the chat and create a CRM order.
                </div>
              </div>
            </label>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSubTab('products')}
              className="text-xs font-semibold text-blue-600 hover:underline text-center sm:text-left"
            >
              Next: Add Products or Import from Website / Facebook →
            </button>
            <button
              type="submit"
              disabled={savingConfig}
              className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              {savingConfig ? 'Saving...' : 'Save Agent Settings'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: PRODUCTS & WEBSITE / FACEBOOK IMPORT */}
      {subTab === 'products' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Import from Website or Facebook Link */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Import from Website / Page Link
                </h3>
              </div>
              <p className="text-xs text-slate-600">
                Paste your website product or shop URL (or public page link). AI reads the page and extracts product headline, price, colors, description, and images automatically.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  inputMode="url"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder="https://yourstore.com/product/hoodie"
                  className="flex-1 min-w-0 w-full rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
                <button
                  type="button"
                  disabled={crawling}
                  onClick={() => void handleCrawlUrl()}
                  className="w-full sm:w-auto justify-center px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  {crawling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  {crawling ? 'Scanning...' : 'Collect Info'}
                </button>
              </div>
            </div>

            {/* Import from Connected Facebook Page */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 min-w-0">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-indigo-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">
                  Import from Connected Facebook Page
                </h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Collect product photos, headlines, prices, colors &amp; descriptions straight from your already-connected Facebook Page&apos;s bio and recent posts.
              </p>
              {fbSources.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span>No connected Facebook Page found for your account yet.</span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('accounts')}
                    className="font-semibold text-blue-600 hover:underline whitespace-nowrap"
                  >
                    Connect Page
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedFbSource}
                    onChange={(e) => setSelectedFbSource(e.target.value)}
                    className="flex-1 min-w-0 w-full rounded-lg border border-slate-300 bg-white text-slate-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                  >
                    {fbSources.map((src) => (
                      <option key={src.sourceKey} value={src.sourceKey}>
                        {src.label} ({src.origin.replace('_', ' ')})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={importingFb}
                    onClick={() => void handleImportFacebook()}
                    className="w-full sm:w-auto justify-center px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    {importingFb ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    {importingFb ? 'Collecting...' : 'Collect Posts'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {importNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {importNotice}
            </div>
          )}

          {/* Extracted Preview */}
          {importedDrafts.length > 0 && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900">
                    Collected {importedDrafts.length} Product(s) — Review &amp; Save
                  </h4>
                  {importedMeta?.storeName && (
                    <p className="text-xs text-slate-600 break-words">
                      Detected Store: <strong>{importedMeta.storeName}</strong>
                      {importedMeta.deliveryInfo ? ` · ${importedMeta.deliveryInfo}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setImportedDrafts([])}
                    className="flex-1 sm:flex-none justify-center px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    disabled={savingImported}
                    onClick={() => void handleSaveImportedProducts()}
                    className="flex-1 sm:flex-none justify-center px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    {savingImported
                      ? 'Saving...'
                      : `Save Selected (${importedDrafts.filter((d) => d.selected).length})`}
                  </button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {importedDrafts.map((draft, idx) => (
                  <label
                    key={`${draft.name}-${idx}`}
                    className={`rounded-xl border bg-white p-3 flex gap-3 cursor-pointer ${
                      draft.selected ? 'border-blue-500 ring-1 ring-blue-500/30' : 'border-slate-200 opacity-70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={draft.selected}
                      onChange={() =>
                        setImportedDrafts((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, selected: !item.selected } : item
                          )
                        )
                      }
                      className="mt-1 rounded border-slate-300 text-blue-600"
                    />
                    <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                      {draft.imageUrl && safeExternalHref(draft.imageUrl) ? (
                        <img
                          src={safeExternalHref(draft.imageUrl) || undefined}
                          alt={draft.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 truncate">{draft.name}</div>
                      <div className="text-xs font-semibold text-emerald-700">
                        {draft.price !== null ? `${draft.price} ${draft.currency}` : 'Price not detected'}
                      </div>
                      {draft.colors.length > 0 && (
                        <div className="text-[11px] text-slate-600 truncate">
                          Colors: {draft.colors.join(', ')}
                        </div>
                      )}
                      {draft.description && (
                        <div className="text-[11px] text-slate-500 line-clamp-2">
                          {draft.description}
                        </div>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Product Catalog List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Your Product Catalog ({products.length})
              </h3>
              <button
                type="button"
                onClick={openAddProduct}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                Add Product Manually
              </button>
            </div>

            {showProductForm && (
              <form
                onSubmit={handleSaveProduct}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
              >
                <div className="text-xs font-bold text-slate-800">
                  {productForm.id ? 'Edit Product' : 'Add New Product'}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Product Name / Headline *
                    </label>
                    <input
                      required
                      value={productForm.name}
                      onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                      placeholder="e.g. Premium Cotton Hoodie"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Price
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={productForm.price}
                      onChange={(e) => setProductForm({ ...productForm, price: e.target.value })}
                      placeholder="1250"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Currency
                    </label>
                    <input
                      value={productForm.currency}
                      onChange={(e) => setProductForm({ ...productForm, currency: e.target.value })}
                      placeholder="BDT"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Colors / Variants (comma-separated)
                    </label>
                    <input
                      value={productForm.colors}
                      onChange={(e) => setProductForm({ ...productForm, colors: e.target.value })}
                      placeholder="Black, Navy Blue, Olive, Maroon"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Stock Status
                    </label>
                    <select
                      value={productForm.stockStatus}
                      onChange={(e) =>
                        setProductForm({
                          ...productForm,
                          stockStatus: e.target.value as ChatAgentStockStatus,
                        })
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    >
                      <option value="in_stock">In Stock</option>
                      <option value="preorder">Pre-order</option>
                      <option value="out_of_stock">Out of Stock</option>
                    </select>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Product Image URL (HTTPS)
                    </label>
                    <input
                      type="url"
                      value={productForm.imageUrl}
                      onChange={(e) => setProductForm({ ...productForm, imageUrl: e.target.value })}
                      placeholder="https://yourstore.com/images/hoodie.jpg"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Product Page Link (optional)
                    </label>
                    <input
                      type="url"
                      value={productForm.productUrl}
                      onChange={(e) =>
                        setProductForm({ ...productForm, productUrl: e.target.value })
                      }
                      placeholder="https://yourstore.com/product/hoodie"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Short Description
                    </label>
                    <textarea
                      rows={2}
                      value={productForm.description}
                      onChange={(e) =>
                        setProductForm({ ...productForm, description: e.target.value })
                      }
                      placeholder="Soft 320 GSM fleece fabric, ideal for winter..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Specs / Details (Sizes, Warranty, Material)
                    </label>
                    <textarea
                      rows={2}
                      value={productForm.details}
                      onChange={(e) => setProductForm({ ...productForm, details: e.target.value })}
                      placeholder="Sizes: M, L, XL, XXL. 100% Cotton."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowProductForm(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProduct}
                    className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    {savingProduct ? 'Saving...' : 'Save Product'}
                  </button>
                </div>
              </form>
            )}

            {products.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                No products added yet. Import from your website link, collect from your connected Facebook Page, or add products manually above.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((p) => {
                  const safeLink = p.productUrl ? safeExternalHref(p.productUrl) : null;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border p-3 flex flex-col gap-2.5 ${
                        p.enabled
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200 bg-slate-50 opacity-65'
                      }`}
                    >
                      <div className="flex gap-3">
                        <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {p.imageUrl && safeExternalHref(p.imageUrl) ? (
                            <img
                              src={safeExternalHref(p.imageUrl) || undefined}
                              alt={p.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 line-clamp-1">
                            {p.name}
                          </div>
                          <div className="text-xs font-semibold text-emerald-700 mt-0.5">
                            {p.price !== null ? `${p.price} ${p.currency}` : 'Price not set'}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {p.stockStatus.replace('_', ' ')}
                            </span>
                            {p.colors.slice(0, 3).map((c) => (
                              <span
                                key={c}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700"
                              >
                                {c}
                              </span>
                            ))}
                            {p.colors.length > 3 && (
                              <span className="text-[10px] text-slate-500">
                                +{p.colors.length - 3}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      {p.description && (
                        <p className="text-[11px] text-slate-600 line-clamp-2 break-words">{p.description}</p>
                      )}
                      {p.details && (
                        <p className="text-[11px] text-slate-500 line-clamp-1 break-words">{p.details}</p>
                      )}
                      <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.enabled}
                            onChange={() => void handleToggleProduct(p)}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          Active
                        </label>
                        <div className="flex items-center gap-1">
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
                              title="Open product link"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
                            title="Edit product"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProduct(p.id)}
                            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                            title="Delete product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TEST CHAT SIMULATOR */}
      {subTab === 'simulator' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white flex flex-col h-[460px] sm:h-[520px] overflow-hidden min-w-0">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-bold text-slate-900 truncate">
                  Live Test Chat — {config.agentName}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={simSaveOrderToCrm}
                    onChange={(e) => setSimSaveOrderToCrm(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 shrink-0"
                  />
                  Save confirmed order to CRM
                </label>
                <button
                  type="button"
                  onClick={resetSimulator}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" />
                  Reset
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 bg-slate-50/50">
              {simMessages.length === 0 && (
                <div className="space-y-3 text-center py-6 sm:py-8 px-1">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Chat like a customer to test product lookup, image sharing, custom instructions, and order confirmation!
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {[
                      products[0]
                        ? `${products[0].name} price koto? color ki ki ache?`
                        : 'Hello, ki ki product ache?',
                      'Order korte chai, delivery charge koto?',
                      'Name: Karim, Address: Mirpur 10 Dhaka, Quantity: 2, Color: Black, Phone: 01711000000',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => void handleSendSimMessage(undefined, sample)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 hover:border-blue-400 max-w-full text-left sm:text-center break-words"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {simMessages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'customer' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] sm:max-w-[82%] min-w-0 break-words rounded-2xl px-3.5 py-2.5 text-xs space-y-2 ${
                      m.role === 'customer'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-800'
                    }`}
                  >
                    {m.imageUrl && safeExternalHref(m.imageUrl) && (
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                        <img
                          src={safeExternalHref(m.imageUrl) || undefined}
                          alt={m.imageLabel || 'Product'}
                          className="w-full max-h-48 object-cover"
                        />
                        {m.matchedProduct && (
                          <div className="px-2.5 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px]">
                            <div className="font-bold text-slate-900 break-words">{m.matchedProduct.name}</div>
                            {m.matchedProduct.price !== null && (
                              <div className="text-emerald-700 font-semibold">
                                {m.matchedProduct.price} {m.matchedProduct.currency}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>
                    {m.orderConfirmed && (
                      <div className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>Order Confirmed{m.orderCode ? ` · ${m.orderCode}` : ''}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {simSending && (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500 inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
                    <span>{config.agentName} is typing...</span>
                  </div>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleSendSimMessage(e)}
              className="p-2.5 sm:p-3 border-t border-slate-200 bg-white flex gap-2"
            >
              <input
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Type message (English / বাংলা / Banglish)..."
                className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={simSending || !simInput.trim()}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                Send
              </button>
            </form>
          </div>

          {/* Live Order Extraction Tracker */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 h-fit min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Order Capture Tracker</h3>
              {latestIntent && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 whitespace-nowrap">
                  {latestIntent}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              AI automatically tracks these fields across the conversation and marks the order once confirmed.
            </p>
            <div className="space-y-2 text-xs">
              {[
                { label: 'Product', value: latestCapture?.productName },
                { label: 'Quantity', value: latestCapture?.quantity ? String(latestCapture.quantity) : null },
                { label: 'Color', value: latestCapture?.color },
                { label: 'Customer Name', value: latestCapture?.customerName },
                { label: 'Delivery Address', value: latestCapture?.address },
                { label: 'Phone (optional)', value: latestCapture?.phone },
                {
                  label: 'Estimated Total',
                  value:
                    latestCapture?.estimatedTotal !== null &&
                    latestCapture?.estimatedTotal !== undefined
                      ? `${latestCapture.estimatedTotal} ${latestCapture.currency || 'BDT'}`
                      : null,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
                >
                  <span className="text-slate-500 font-medium shrink-0">{row.label}</span>
                  <span
                    className={`text-right font-semibold min-w-0 break-words ${
                      row.value ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {row.value || '—'}
                  </span>
                </div>
              ))}
            </div>
            {latestMissing.length > 0 && !latestCapture?.isOrderConfirmed && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 break-words">
                Still needed: <strong>{latestMissing.join(', ')}</strong>
              </div>
            )}
            {latestCapture?.isOrderConfirmed && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Order Confirmed &amp; Marked!
                  {latestCreatedOrder ? ` (${latestCreatedOrder.orderCode})` : ''}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CAPTURED ORDERS */}
      {subTab === 'orders' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">Captured &amp; Marked Orders</h3>
              <p className="text-xs text-slate-500">
                Orders automatically confirmed by your AI Chat Agent and synced to Social CRM.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('crm')}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              Open Social CRM →
            </button>
          </div>
          {orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No orders captured yet. Try the Test Chat Simulator or reply to a customer in Unified Inbox!
            </div>
          ) : (
            <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-semibold whitespace-nowrap">Order</th>
                    <th className="py-2 pr-3 font-semibold whitespace-nowrap">Customer</th>
                    <th className="py-2 pr-3 font-semibold">Order Details (Qty, Color, Address)</th>
                    <th className="py-2 pr-3 font-semibold whitespace-nowrap">Total</th>
                    <th className="py-2 pr-3 font-semibold whitespace-nowrap">Status</th>
                    <th className="py-2 font-semibold whitespace-nowrap">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {ord.orderCode}
                        {ord.isAiOrder && (
                          <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-blue-700">
                            AI
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{ord.customerName}</div>
                        {ord.customerPhone && (
                          <div className="text-[11px] text-slate-500">{ord.customerPhone}</div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 max-w-md break-words">{ord.itemsSummary}</td>
                      <td className="py-2.5 pr-3 font-semibold text-emerald-700 whitespace-nowrap">
                        {ord.amount > 0 ? `${ord.amount} ${ord.currency}` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          {ord.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-slate-500 whitespace-nowrap">
                        {formatShortTime(ord.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Film,
  Folder,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { MediaFileType, MediaFolderRecord, MediaItemWithUsage } from '../types';
import { api, formatShortTime, safeExternalHref } from '../lib/api';

interface MediaLibraryViewProps {
  token: string;
}

type SmartView =
  | 'all'
  | 'uncategorized'
  | 'favorites'
  | 'products'
  | 'duplicates'
  | 'broken'
  | `folder:${string}`;

type SortMode = 'recent' | 'name' | 'size';

interface PendingUploadDraft {
  localId: string;
  name: string;
  url: string;
  fileType: MediaFileType;
  mimeType: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  fingerprint: string | null;
  isProductImage: boolean;
  productLinkUrl: string;
  sku: string;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'Not Available';
  }
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return 'Not Available';
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function guessFileTypeFromUrl(url: string): MediaFileType {
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  if (/\.(mp4|mov|webm|m4v|avi|mkv|ogv)$/.test(clean)) return 'video';
  return 'image';
}

function inferNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segment = parsed.pathname.split('/').filter(Boolean).pop();
    if (segment) return decodeURIComponent(segment).slice(0, 120);
    return parsed.hostname;
  } catch {
    return 'Media Asset';
  }
}

async function computeSha256Hex(file: File): Promise<string | null> {
  try {
    if (!window.crypto?.subtle) return null;
    // Hash only files up to 50 MB to keep browser responsive
    if (file.size > 50 * 1024 * 1024) return null;
    const buffer = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

function readImageDimensions(file: File): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const cleanup = () => URL.revokeObjectURL(objectUrl);
    img.onload = () => {
      const result = { width: img.naturalWidth || null, height: img.naturalHeight || null };
      cleanup();
      resolve(result);
    };
    img.onerror = () => {
      cleanup();
      resolve({ width: null, height: null });
    };
    img.src = objectUrl;
  });
}

function readVideoMetadata(
  file: File
): Promise<{ width: number | null; height: number | null; durationSeconds: number | null }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve({ width: null, height: null, durationSeconds: null });
    }, 6000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const duration = Number.isFinite(video.duration) ? video.duration : null;
      const result = {
        width: video.videoWidth || null,
        height: video.videoHeight || null,
        durationSeconds: duration,
      };
      cleanup();
      resolve(result);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve({ width: null, height: null, durationSeconds: null });
    };
    video.src = objectUrl;
  });
}

export function MediaLibraryView({ token }: MediaLibraryViewProps) {
  const [folders, setFolders] = useState<MediaFolderRecord[]>([]);
  const [items, setItems] = useState<MediaItemWithUsage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [smartView, setSmartView] = useState<SmartView>('all');
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');

  // Folder CRUD
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renamingFolderName, setRenamingFolderName] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [folderBusy, setFolderBusy] = useState(false);

  // Item actions
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [togglingFavId, setTogglingFavId] = useState<string | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const [expandedUsageId, setExpandedUsageId] = useState<string | null>(null);

  // Preview Lightbox
  const [previewItem, setPreviewItem] = useState<MediaItemWithUsage | null>(null);

  // Edit Item Modal
  const [editingItem, setEditingItem] = useState<MediaItemWithUsage | null>(null);
  const [editName, setEditName] = useState('');
  const [editFolderId, setEditFolderId] = useState<string>('');
  const [editIsProduct, setEditIsProduct] = useState(false);
  const [editProductUrl, setEditProductUrl] = useState('');
  const [editSku, setEditSku] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // Upload / Add Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTab, setUploadTab] = useState<'inspect' | 'bulk'>('inspect');
  const [uploadFolderId, setUploadFolderId] = useState<string>('');
  const [verifyOnSave, setVerifyOnSave] = useState(true);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [uploadDrafts, setUploadDrafts] = useState<PendingUploadDraft[]>([]);
  const [bulkUrlsText, setBulkUrlsText] = useState('');
  const [bulkIsProduct, setBulkIsProduct] = useState(false);
  const [bulkProductUrl, setBulkProductUrl] = useState('');
  const [bulkSku, setBulkSku] = useState('');
  const [uploadSaving, setUploadSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getMediaOverview(token);
      setFolders(data.folders);
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load media library.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const stats = useMemo(() => {
    const total = items.length;
    const images = items.filter((i) => i.fileType === 'image').length;
    const videos = items.filter((i) => i.fileType === 'video').length;
    const favorites = items.filter((i) => i.isFavorite).length;
    const products = items.filter((i) => i.isProductImage).length;
    const duplicates = items.filter((i) => i.duplicateOfIds.length > 0).length;
    const broken = items.filter((i) => i.urlStatus === 'broken').length;
    const uncategorized = items.filter((i) => !i.folderId).length;
    return { total, images, videos, favorites, products, duplicates, broken, uncategorized };
  }, [items]);

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.folderId) {
        map.set(item.folderId, (map.get(item.folderId) ?? 0) + 1);
      }
    }
    return map;
  }, [items]);

  const folderMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of folders) map.set(f.id, f.name);
    return map;
  }, [folders]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (smartView === 'uncategorized' && item.folderId) return false;
      if (smartView === 'favorites' && !item.isFavorite) return false;
      if (smartView === 'products' && !item.isProductImage) return false;
      if (smartView === 'duplicates' && item.duplicateOfIds.length === 0) return false;
      if (smartView === 'broken' && item.urlStatus !== 'broken') return false;
      if (smartView.startsWith('folder:')) {
        const fid = smartView.slice('folder:'.length);
        if (item.folderId !== fid) return false;
      }

      if (!q) return true;
      const folderName = item.folderId ? (folderMap.get(item.folderId) ?? '') : '';
      return (
        item.name.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        (item.sku ?? '').toLowerCase().includes(q) ||
        (item.mimeType ?? '').toLowerCase().includes(q) ||
        folderName.toLowerCase().includes(q) ||
        item.usedInPosts.some((u) => u.title.toLowerCase().includes(q))
      );
    });

    const sorted = [...list];
    if (sortMode === 'recent') {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortMode === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      sorted.sort((a, b) => (b.sizeBytes ?? -1) - (a.sizeBytes ?? -1));
    }
    return sorted;
  }, [items, smartView, search, sortMode, folderMap]);

  // Folder handlers
  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    setFolderBusy(true);
    setError(null);
    try {
      const { folder } = await api.createMediaFolder(token, name);
      setFolders((prev) => [...prev, folder]);
      setNewFolderName('');
      setNewFolderOpen(false);
      showNotice(`Folder "${folder.name}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder.');
    } finally {
      setFolderBusy(false);
    }
  };

  const handleRenameFolder = async (id: string) => {
    const name = renamingFolderName.trim();
    if (!name) return;
    setFolderBusy(true);
    setError(null);
    try {
      const { folder } = await api.renameMediaFolder(token, id, name);
      setFolders((prev) => prev.map((f) => (f.id === id ? folder : f)));
      setRenamingFolderId(null);
      setRenamingFolderName('');
      showNotice(`Folder renamed to "${folder.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename folder.');
    } finally {
      setFolderBusy(false);
    }
  };

  const handleDeleteFolder = async (id: string) => {
    setFolderBusy(true);
    setError(null);
    try {
      await api.deleteMediaFolder(token, id);
      setFolders((prev) => prev.filter((f) => f.id !== id));
      setItems((prev) => prev.map((i) => (i.folderId === id ? { ...i, folderId: null } : i)));
      if (smartView === `folder:${id}`) setSmartView('all');
      setConfirmDeleteFolderId(null);
      showNotice('Folder deleted. Assets moved to Uncategorized.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete folder.');
    } finally {
      setFolderBusy(false);
    }
  };

  // Item actions
  const handleToggleFavorite = async (item: MediaItemWithUsage) => {
    setTogglingFavId(item.id);
    setError(null);
    try {
      const { item: updated } = await api.updateMediaItem(token, item.id, {
        isFavorite: !item.isFavorite,
      });
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...updated } : i)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update favorite.');
    } finally {
      setTogglingFavId(null);
    }
  };

  const handleVerifyUrl = async (item: MediaItemWithUsage) => {
    setVerifyingId(item.id);
    setError(null);
    try {
      const { item: updated } = await api.verifyMediaItem(token, item.id);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...updated } : i)));
      showNotice(
        updated.urlStatus === 'ok'
          ? `"${updated.name}" URL is reachable.`
          : `"${updated.name}" URL appears broken or unreachable.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify URL.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleCopyUrl = async (item: MediaItemWithUsage) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } catch {
      setError('Could not copy URL to clipboard.');
    }
  };

  const handleDeleteItem = async (id: string) => {
    setDeletingItemId(id);
    setError(null);
    try {
      await api.deleteMediaItem(token, id);
      setConfirmDeleteItemId(null);
      if (previewItem?.id === id) setPreviewItem(null);
      await loadOverview();
      showNotice('Media reference deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete media item.');
    } finally {
      setDeletingItemId(null);
    }
  };

  const openEditModal = (item: MediaItemWithUsage) => {
    setEditingItem(item);
    setEditName(item.name);
    setEditFolderId(item.folderId ?? '');
    setEditIsProduct(item.isProductImage);
    setEditProductUrl(item.productLinkUrl ?? '');
    setEditSku(item.sku ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editName.trim()) return;
    setEditBusy(true);
    setError(null);
    try {
      const { item: updated } = await api.updateMediaItem(token, editingItem.id, {
        name: editName.trim(),
        folderId: editFolderId || null,
        isProductImage: editIsProduct,
        productLinkUrl: editProductUrl.trim() || null,
        sku: editSku.trim() || null,
      });
      setItems((prev) => prev.map((i) => (i.id === editingItem.id ? { ...i, ...updated } : i)));
      setEditingItem(null);
      showNotice('Media details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setEditBusy(false);
    }
  };

  // Upload / Inspect Local Files
  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 20);
    setInspectBusy(true);
    setError(null);
    try {
      const drafts: PendingUploadDraft[] = [];
      for (const file of files) {
        const isVideo = file.type.startsWith('video/');
        const fileType: MediaFileType = isVideo ? 'video' : 'image';
        const [meta, fingerprint] = await Promise.all([
          isVideo
            ? readVideoMetadata(file)
            : readImageDimensions(file).then((d) => ({ ...d, durationSeconds: null })),
          computeSha256Hex(file),
        ]);
        drafts.push({
          localId: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          url: '',
          fileType,
          mimeType: file.type || null,
          sizeBytes: file.size,
          width: meta.width,
          height: meta.height,
          durationSeconds: meta.durationSeconds,
          fingerprint,
          isProductImage: false,
          productLinkUrl: '',
          sku: '',
        });
      }
      setUploadDrafts((prev) => [...prev, ...drafts].slice(0, 20));
    } finally {
      setInspectBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const openUploadModal = () => {
    setUploadOpen(true);
    setUploadFolderId(smartView.startsWith('folder:') ? smartView.slice('folder:'.length) : '');
    setError(null);
  };

  const handleSubmitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (uploadTab === 'inspect') {
      if (uploadDrafts.length === 0) {
        setError('Select at least one image or video file to inspect first.');
        return;
      }
      const missingUrl = uploadDrafts.find((d) => !d.url.trim());
      if (missingUrl) {
        setError(
          `Provide a public HTTPS hosted URL for "${missingUrl.name}". Media binaries are never stored in D1.`
        );
        return;
      }
      const invalidUrl = uploadDrafts.find((d) => !/^https:\/\//i.test(d.url.trim()));
      if (invalidUrl) {
        setError(`"${invalidUrl.name}" requires an https:// URL.`);
        return;
      }

      setUploadSaving(true);
      try {
        await api.addMediaItems(
          token,
          uploadDrafts.map((d) => ({
            name: d.name.trim(),
            url: d.url.trim(),
            fileType: d.fileType,
            mimeType: d.mimeType,
            sizeBytes: d.sizeBytes,
            width: d.width,
            height: d.height,
            durationSeconds: d.durationSeconds,
            fingerprint: d.fingerprint,
            folderId: uploadFolderId || null,
            isProductImage: d.isProductImage,
            productLinkUrl: d.productLinkUrl.trim() || null,
            sku: d.sku.trim() || null,
          })),
          verifyOnSave
        );
        const count = uploadDrafts.length;
        setUploadDrafts([]);
        setUploadOpen(false);
        await loadOverview();
        showNotice(`Added ${count} media reference${count > 1 ? 's' : ''} to library.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save media items.');
      } finally {
        setUploadSaving(false);
      }
      return;
    }

    // Bulk URL paste
    const rawLines = bulkUrlsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawLines.length === 0) {
      setError('Paste at least one public HTTPS media URL.');
      return;
    }
    if (rawLines.length > 20) {
      setError('You can add up to 20 URLs per batch.');
      return;
    }
    const nonHttps = rawLines.find((l) => !/^https:\/\//i.test(l));
    if (nonHttps) {
      setError(`Only https:// external URLs are allowed: ${nonHttps}`);
      return;
    }

    setUploadSaving(true);
    try {
      await api.addMediaItems(
        token,
        rawLines.map((url) => ({
          name: inferNameFromUrl(url),
          url,
          fileType: guessFileTypeFromUrl(url),
          folderId: uploadFolderId || null,
          isProductImage: bulkIsProduct,
          productLinkUrl: bulkIsProduct ? bulkProductUrl.trim() || null : null,
          sku: bulkIsProduct ? bulkSku.trim() || null : null,
        })),
        verifyOnSave
      );
      setBulkUrlsText('');
      setBulkProductUrl('');
      setBulkSku('');
      setBulkIsProduct(false);
      setUploadOpen(false);
      await loadOverview();
      showNotice(`Added ${rawLines.length} media URL${rawLines.length > 1 ? 's' : ''}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add media URLs.');
    } finally {
      setUploadSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Architecture Policy Banner */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <span className="font-semibold">Metadata & External Hosting Only:</span>{' '}
            D1 stores file metadata, SHA-256 duplicate fingerprints, post usage links, and public
            HTTPS URLs only. No R2, no KV, and no large video/image BLOBs are stored in D1. Host
            files on your CDN/external storage and attach their HTTPS links here.
          </div>
        </div>
        <button
          type="button"
          onClick={openUploadModal}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Media
        </button>
      </div>

      {/* Notices & Errors */}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-800 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Total Files
          </p>
          <p className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Images</p>
          <p className="text-2xl font-semibold text-blue-700 mt-1 tabular-nums">{stats.images}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Videos</p>
          <p className="text-2xl font-semibold text-purple-700 mt-1 tabular-nums">{stats.videos}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Favorites / Products
          </p>
          <p className="text-2xl font-semibold text-rose-600 mt-1 tabular-nums">
            {stats.favorites} <span className="text-slate-300 font-normal">/</span>{' '}
            <span className="text-emerald-700">{stats.products}</span>
          </p>
        </div>
      </div>

      {/* Main Split Layout: Folders Sidebar + Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Folders & Smart Views Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 space-y-4">
          <div className="space-y-1">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Library
            </p>
            {(
              [
                { id: 'all', label: 'All Media', count: stats.total, icon: ImageIcon },
                { id: 'uncategorized', label: 'Uncategorized', count: stats.uncategorized, icon: Folder },
                { id: 'favorites', label: 'Favorites', count: stats.favorites, icon: Heart },
                { id: 'products', label: 'Product Images', count: stats.products, icon: ShoppingBag },
                { id: 'duplicates', label: 'Duplicates', count: stats.duplicates, icon: Copy },
                { id: 'broken', label: 'Broken URLs', count: stats.broken, icon: AlertTriangle },
              ] as const
            ).map((entry) => {
              const Icon = entry.icon;
              const active = smartView === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSmartView(entry.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active
                          ? 'text-white'
                          : entry.id === 'broken' && entry.count > 0
                            ? 'text-red-500'
                            : entry.id === 'duplicates' && entry.count > 0
                              ? 'text-amber-500'
                              : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {entry.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Folders
              </p>
              <button
                type="button"
                onClick={() => setNewFolderOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                New
              </button>
            </div>

            {newFolderOpen && (
              <form onSubmit={handleCreateFolder} className="flex items-center gap-1.5 px-1 py-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder name..."
                  maxLength={60}
                  className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={folderBusy || !newFolderName.trim()}
                  className="px-2 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  Save
                </button>
              </form>
            )}

            {folders.length === 0 ? (
              <p className="px-2 py-2 text-[11px] text-slate-400">No folders created yet.</p>
            ) : (
              <div className="space-y-1">
                {folders.map((folder) => {
                  const active = smartView === `folder:${folder.id}`;
                  const isRenaming = renamingFolderId === folder.id;
                  const isConfirmingDel = confirmDeleteFolderId === folder.id;
                  return (
                    <div
                      key={folder.id}
                      className={`rounded-lg px-2 py-1.5 transition ${
                        active ? 'bg-blue-50 border border-blue-200' : 'hover:bg-slate-50 border border-transparent'
                      }`}
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={renamingFolderName}
                            onChange={(e) => setRenamingFolderName(e.target.value)}
                            maxLength={60}
                            className="flex-1 min-w-0 px-1.5 py-1 rounded border border-slate-300 text-xs focus:outline-none focus:border-blue-500"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={folderBusy}
                            onClick={() => handleRenameFolder(folder.id)}
                            className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                            title="Save name"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingFolderId(null)}
                            className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : isConfirmingDel ? (
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="text-red-700 font-medium truncate">Delete folder?</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={folderBusy}
                              onClick={() => handleDeleteFolder(folder.id)}
                              className="px-1.5 py-0.5 rounded bg-red-600 text-white font-medium cursor-pointer"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFolderId(null)}
                              className="px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-1.5 group">
                          <button
                            type="button"
                            onClick={() => setSmartView(`folder:${folder.id}`)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <Folder
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active ? 'text-blue-600' : 'text-slate-400'
                              }`}
                            />
                            <span
                              className={`text-xs truncate ${
                                active ? 'font-semibold text-blue-800' : 'text-slate-700'
                              }`}
                            >
                              {folder.name}
                            </span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] text-slate-400 tabular-nums group-hover:hidden">
                              {folderCounts.get(folder.id) ?? 0}
                            </span>
                            <div className="hidden group-hover:flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingFolderId(folder.id);
                                  setRenamingFolderName(folder.name);
                                  setConfirmDeleteFolderId(null);
                                }}
                                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                                title="Rename folder"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteFolderId(folder.id);
                                  setRenamingFolderId(null);
                                }}
                                className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                title="Delete folder"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Media Grid Column */}
        <section className="lg:col-span-9 space-y-4 min-w-0">
          {/* Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by file name, URL, SKU, folder, or post title..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none focus:border-blue-500"
              >
                <option value="recent">Recently Uploaded</option>
                <option value="name">Name (A-Z)</option>
                <option value="size">File Size (Largest)</option>
              </select>
              <button
                type="button"
                onClick={loadOverview}
                disabled={loading}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                title="Refresh library"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading media library...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-12 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">No media references found</p>
                <p className="text-xs text-slate-500 mt-1">
                  Inspect local files for dimensions, duration & duplicate hashes, or paste external
                  HTTPS media URLs.
                </p>
              </div>
              <button
                type="button"
                onClick={openUploadModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Add Media
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                const safeUrl = safeExternalHref(item.url);
                const safeProductUrl = item.productLinkUrl
                  ? safeExternalHref(item.productLinkUrl)
                  : null;
                const folderName = item.folderId ? folderMap.get(item.folderId) : null;
                const isDup = item.duplicateOfIds.length > 0;
                const isConfirmDel = confirmDeleteItemId === item.id;

                return (
                  <article
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 transition"
                  >
                    {/* Preview Surface */}
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="relative aspect-video bg-slate-100 overflow-hidden group cursor-pointer text-left"
                    >
                      {safeUrl && item.fileType === 'image' ? (
                        <img
                          src={safeUrl}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                        />
                      ) : safeUrl && item.fileType === 'video' ? (
                        <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center text-white gap-1.5">
                          <Film className="w-8 h-8 text-slate-300" />
                          <span className="text-[11px] text-slate-300">
                            {formatDuration(item.durationSeconds)}
                          </span>
                        </div>
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                          Preview Unavailable
                        </div>
                      )}

                      {/* Overlay Corner Status */}
                      <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-medium uppercase">
                          {item.fileType}
                        </span>
                        {item.isProductImage && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[10px] font-medium inline-flex items-center gap-0.5">
                            <ShoppingBag className="w-2.5 h-2.5" />
                            Product
                          </span>
                        )}
                      </div>
                      <div className="absolute top-2 right-2">
                        {item.urlStatus === 'ok' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[10px] font-medium">
                            OK
                          </span>
                        )}
                        {item.urlStatus === 'broken' && (
                          <span className="px-1.5 py-0.5 rounded bg-red-600/90 text-white text-[10px] font-medium">
                            Broken
                          </span>
                        )}
                        {item.urlStatus === 'unchecked' && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-700/80 text-slate-100 text-[10px] font-medium">
                            Unchecked
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Body */}
                    <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3
                            className="text-xs font-semibold text-slate-900 truncate"
                            title={item.name}
                          >
                            {item.name}
                          </h3>
                          <p className="text-[11px] text-slate-400 truncate">
                            {folderName ?? 'Uncategorized'} · {formatShortTime(item.createdAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={togglingFavId === item.id}
                          onClick={() => handleToggleFavorite(item)}
                          className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                            item.isFavorite
                              ? 'text-rose-500 bg-rose-50'
                              : 'text-slate-300 hover:text-rose-500 hover:bg-slate-50'
                          }`}
                          title={item.isFavorite ? 'Remove favorite' : 'Mark as favorite'}
                        >
                          <Heart className={`w-4 h-4 ${item.isFavorite ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      {/* Metadata grid */}
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-2 border border-slate-100">
                        <div>
                          <span className="text-slate-400">Size: </span>
                          <span className="font-medium tabular-nums">
                            {formatBytes(item.sizeBytes)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">
                            {item.fileType === 'video' ? 'Duration: ' : 'Dims: '}
                          </span>
                          <span className="font-medium tabular-nums">
                            {item.fileType === 'video'
                              ? formatDuration(item.durationSeconds)
                              : item.width && item.height
                                ? `${item.width}×${item.height}`
                                : 'Not Available'}
                          </span>
                        </div>
                        <div className="col-span-2 truncate">
                          <span className="text-slate-400">Type: </span>
                          <span>{item.mimeType || item.fileType}</span>
                        </div>
                        {item.sku && (
                          <div className="col-span-2 truncate">
                            <span className="text-slate-400">SKU: </span>
                            <span className="font-medium text-emerald-700">{item.sku}</span>
                          </div>
                        )}
                      </div>

                      {/* Badges: Duplicate, Used In Posts, Product Link */}
                      <div className="flex flex-wrap gap-1.5 items-center">
                        {isDup && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium">
                            <AlertTriangle className="w-3 h-3" />
                            Duplicate ({item.duplicateOfIds.length})
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedUsageId((prev) => (prev === item.id ? null : item.id))
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer ${
                            item.usedInPosts.length > 0
                              ? 'bg-blue-50 border-blue-200 text-blue-700'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          <Link2 className="w-3 h-3" />
                          Used in {item.usedInPosts.length} post
                          {item.usedInPosts.length === 1 ? '' : 's'}
                        </button>
                        {safeProductUrl && (
                          <a
                            href={safeProductUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-medium hover:bg-emerald-100"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            Product
                          </a>
                        )}
                      </div>

                      {expandedUsageId === item.id && (
                        <div className="rounded-lg bg-blue-50/70 border border-blue-100 px-2.5 py-2 space-y-1">
                          {item.usedInPosts.length === 0 ? (
                            <p className="text-[11px] text-slate-500">
                              Not attached to any post yet.
                            </p>
                          ) : (
                            item.usedInPosts.map((ref) => (
                              <div
                                key={ref.postId}
                                className="flex items-center justify-between gap-2 text-[11px]"
                              >
                                <span className="text-slate-800 truncate">{ref.title}</span>
                                <span className="text-[10px] uppercase text-blue-700 font-medium shrink-0">
                                  {ref.status}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                      {/* Footer Actions */}
                      <div className="mt-auto pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(item)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                            title="Copy external HTTPS URL"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedId === item.id ? 'Copied' : 'Copy'}
                          </button>
                          <button
                            type="button"
                            disabled={verifyingId === item.id}
                            onClick={() => handleVerifyUrl(item)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                            title="Check URL reachability"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${verifyingId === item.id ? 'animate-spin' : ''}`}
                            />
                            Verify
                          </button>
                        </div>

                        {isConfirmDel ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingItemId === item.id}
                              onClick={() => handleDeleteItem(item.id)}
                              className="px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteItemId(null)}
                              className="px-1.5 py-1 rounded-md border border-slate-200 text-[11px] text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                              title="Edit details"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteItemId(item.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              title="Delete media reference"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Add / Upload Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Add Media References</h2>
                <p className="text-[11px] text-slate-500">
                  Metadata is saved in D1; files stay on your external HTTPS hosting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitUpload} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Tabs */}
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <button
                  type="button"
                  onClick={() => setUploadTab('inspect')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    uploadTab === 'inspect'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Inspect Local Files + Attach URL
                </button>
                <button
                  type="button"
                  onClick={() => setUploadTab('bulk')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    uploadTab === 'bulk'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Bulk HTTPS URL Paste
                </button>
              </div>

              {/* Common Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Destination Folder
                  </label>
                  <select
                    value={uploadFolderId}
                    onChange={(e) => setUploadFolderId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Uncategorized</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifyOnSave}
                    onChange={(e) => setVerifyOnSave(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Verify external HTTPS URL reachability on save
                </label>
              </div>

              {uploadTab === 'inspect' ? (
                <div className="space-y-3">
                  <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center space-y-2 bg-slate-50/70">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      onChange={(e) => handleFilesSelected(e.target.files)}
                      className="hidden"
                    />
                    <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-700 font-medium">
                      Select one or more images/videos to inspect locally
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Reads file size, MIME type, image dimensions, video duration & SHA-256
                      duplicate hash in your browser. Files are never uploaded to D1.
                    </p>
                    <button
                      type="button"
                      disabled={inspectBusy}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {inspectBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5" />
                      )}
                      Choose Files
                    </button>
                  </div>

                  {uploadDrafts.length > 0 && (
                    <div className="space-y-3">
                      {uploadDrafts.map((draft, idx) => (
                        <div
                          key={draft.localId}
                          className="rounded-xl border border-slate-200 p-3 space-y-2.5 bg-white"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-[11px] text-slate-500 space-y-0.5 min-w-0">
                              <div className="font-semibold text-slate-800 truncate">
                                {idx + 1}. {draft.fileType.toUpperCase()} ·{' '}
                                {formatBytes(draft.sizeBytes)}
                                {draft.width && draft.height
                                  ? ` · ${draft.width}×${draft.height}`
                                  : ''}
                                {draft.durationSeconds !== null
                                  ? ` · ${formatDuration(draft.durationSeconds)}`
                                  : ''}
                              </div>
                              {draft.fingerprint && (
                                <div className="font-mono text-[10px] text-slate-400 truncate">
                                  SHA-256: {draft.fingerprint.slice(0, 24)}…
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setUploadDrafts((prev) =>
                                  prev.filter((d) => d.localId !== draft.localId)
                                )
                              }
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={draft.name}
                              onChange={(e) =>
                                setUploadDrafts((prev) =>
                                  prev.map((d) =>
                                    d.localId === draft.localId ? { ...d, name: e.target.value } : d
                                  )
                                )
                              }
                              placeholder="Display name"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                            <input
                              type="url"
                              value={draft.url}
                              onChange={(e) =>
                                setUploadDrafts((prev) =>
                                  prev.map((d) =>
                                    d.localId === draft.localId ? { ...d, url: e.target.value } : d
                                  )
                                )
                              }
                              placeholder="https://cdn.yourdomain.com/file.jpg"
                              required
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.isProductImage}
                                onChange={(e) =>
                                  setUploadDrafts((prev) =>
                                    prev.map((d) =>
                                      d.localId === draft.localId
                                        ? { ...d, isProductImage: e.target.checked }
                                        : d
                                    )
                                  )
                                }
                              />
                              Product Image
                            </label>
                            {draft.isProductImage && (
                              <>
                                <input
                                  type="text"
                                  value={draft.sku}
                                  onChange={(e) =>
                                    setUploadDrafts((prev) =>
                                      prev.map((d) =>
                                        d.localId === draft.localId
                                          ? { ...d, sku: e.target.value }
                                          : d
                                      )
                                    )
                                  }
                                  placeholder="SKU (optional)"
                                  className="px-2 py-1 rounded border border-slate-200 text-[11px] w-28"
                                />
                                <input
                                  type="url"
                                  value={draft.productLinkUrl}
                                  onChange={(e) =>
                                    setUploadDrafts((prev) =>
                                      prev.map((d) =>
                                        d.localId === draft.localId
                                          ? { ...d, productLinkUrl: e.target.value }
                                          : d
                                      )
                                    )
                                  }
                                  placeholder="https://shop.../product"
                                  className="px-2 py-1 rounded border border-slate-200 text-[11px] flex-1 min-w-[160px]"
                                />
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      External Public HTTPS URLs (one per line, max 20)
                    </label>
                    <textarea
                      value={bulkUrlsText}
                      onChange={(e) => setBulkUrlsText(e.target.value)}
                      rows={6}
                      placeholder={
                        'https://cdn.example.com/banner-1.jpg\nhttps://cdn.example.com/promo.mp4'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkIsProduct}
                        onChange={(e) => setBulkIsProduct(e.target.checked)}
                      />
                      Tag batch as Product Images
                    </label>
                    {bulkIsProduct && (
                      <>
                        <input
                          type="text"
                          value={bulkSku}
                          onChange={(e) => setBulkSku(e.target.value)}
                          placeholder="SKU (optional)"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs w-32"
                        />
                        <input
                          type="url"
                          value={bulkProductUrl}
                          onChange={(e) => setBulkProductUrl(e.target.value)}
                          placeholder="https://shop.../product"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs flex-1 min-w-[180px]"
                        />
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {uploadSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save to Library
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Edit Media Details</h2>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  File Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={140}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Folder</label>
                <select
                  value={editFolderId}
                  onChange={(e) => setEditFolderId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-blue-500"
                >
                  <option value="">Uncategorized</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editIsProduct}
                  onChange={(e) => setEditIsProduct(e.target.checked)}
                />
                Product Image Integration
              </label>
              {editIsProduct && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                    placeholder="Product SKU (optional)"
                    maxLength={80}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="url"
                    value={editProductUrl}
                    onChange={(e) => setEditProductUrl(e.target.value)}
                    placeholder="https://shop.yourdomain.com/product"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy || !editName.trim()}
                className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {editBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Lightbox */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-2xl overflow-hidden max-w-4xl w-full max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{previewItem.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{previewItem.url}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center p-4 max-h-[68vh] overflow-auto">
              {(() => {
                const href = safeExternalHref(previewItem.url);
                if (!href) {
                  return <p className="text-sm text-slate-400">Invalid media URL.</p>;
                }
                if (previewItem.fileType === 'video') {
                  return (
                    <video
                      src={href}
                      controls
                      className="max-h-[62vh] max-w-full rounded-lg"
                    />
                  );
                }
                return (
                  <img
                    src={href}
                    alt={previewItem.name}
                    className="max-h-[62vh] max-w-full object-contain rounded-lg"
                  />
                );
              })()}
            </div>
            <div className="px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              <div className="flex flex-wrap gap-3">
                <span>Size: {formatBytes(previewItem.sizeBytes)}</span>
                <span>Type: {previewItem.mimeType || previewItem.fileType}</span>
                {previewItem.width && previewItem.height && (
                  <span>
                    Dimensions: {previewItem.width}×{previewItem.height}
                  </span>
                )}
                {previewItem.durationSeconds !== null && (
                  <span>Duration: {formatDuration(previewItem.durationSeconds)}</span>
                )}
              </div>
              {safeExternalHref(previewItem.url) && (
                <a
                  href={safeExternalHref(previewItem.url)!}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium"
                >
                  Open Source
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

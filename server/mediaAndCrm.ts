import type {
  CrmCustomerCategory,
  CrmCustomerDetail,
  CrmCustomerRecord,
  CrmCustomerSummary,
  CrmOrderRecord,
  CrmOrderStatus,
  CrmPlatform,
  CustomPostRecord,
  MediaFileType,
  MediaItemRecord,
  MediaItemWithUsage,
  MediaUrlStatus,
  MediaUsageRef,
} from '../src/types.ts';
import { validatePublicHttpsUrl, validatePublicWebUrl } from './publishers.ts';
import type { DatabaseSchema } from './store.ts';

export const VALID_CRM_CATEGORIES: ReadonlySet<CrmCustomerCategory> = new Set([
  'new',
  'potential',
  'interested',
  'regular',
  'vip',
  'pending_order',
  'complaint',
]);

export const VALID_CRM_ORDER_STATUSES: ReadonlySet<CrmOrderStatus> = new Set([
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
]);

export const VALID_CRM_PLATFORMS: ReadonlySet<CrmPlatform> = new Set([
  'facebook',
  'instagram',
  'whatsapp',
  'telegram',
  'youtube',
  'tiktok',
  'linkedin',
  'x',
  'website',
]);

export async function probeMediaUrlReachability(url: string): Promise<MediaUrlStatus> {
  const parsed = validatePublicHttpsUrl(url);
  if (!parsed) return 'broken';
  try {
    const res = await fetch(parsed.toString(), {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(7_000),
    });
    if (res.ok) return 'ok';
    // Some CDNs block HEAD requests (405/403); retry a tiny GET byte range safely.
    if (res.status === 405 || res.status === 403) {
      const rangeRes = await fetch(parsed.toString(), {
        method: 'GET',
        headers: { Range: 'bytes=0-1' },
        redirect: 'follow',
        signal: AbortSignal.timeout(7_000),
      });
      return rangeRes.ok || rangeRes.status === 206 ? 'ok' : 'broken';
    }
    return 'broken';
  } catch {
    return 'broken';
  }
}

export function normalizeMediaUrlForDedupe(raw: string): string {
  try {
    const parsed = new URL(raw.trim());
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '').toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function enrichMediaItemsWithUsage(
  items: MediaItemRecord[],
  userCustomPosts: CustomPostRecord[]
): MediaItemWithUsage[] {
  // Build URL -> post usage references strictly from this user's own posts
  const usageByNormUrl = new Map<string, MediaUsageRef[]>();
  const addUsage = (rawUrl: string | undefined, post: CustomPostRecord) => {
    if (!rawUrl) return;
    const key = normalizeMediaUrlForDedupe(rawUrl);
    if (!key) return;
    const list = usageByNormUrl.get(key) ?? [];
    if (!list.some((ref) => ref.postId === post.id)) {
      list.push({
        postId: post.id,
        title: post.title || post.caption.slice(0, 48),
        status: post.status,
      });
    }
    usageByNormUrl.set(key, list);
  };

  for (const post of userCustomPosts) {
    addUsage(post.mediaUrl, post);
    addUsage(post.thumbnailUrl, post);
    for (const u of post.mediaUrls ?? []) addUsage(u, post);
    for (const list of Object.values(post.platformMediaUrls ?? {})) {
      for (const u of list ?? []) addUsage(u, post);
    }
  }

  // Build duplicate index within this user's own library (URL match or SHA-256 fingerprint match)
  const idsByUrl = new Map<string, string[]>();
  const idsByFp = new Map<string, string[]>();
  for (const item of items) {
    const norm = normalizeMediaUrlForDedupe(item.url);
    idsByUrl.set(norm, [...(idsByUrl.get(norm) ?? []), item.id]);
    if (item.fingerprint) {
      idsByFp.set(item.fingerprint, [...(idsByFp.get(item.fingerprint) ?? []), item.id]);
    }
  }

  return items.map((item) => {
    const norm = normalizeMediaUrlForDedupe(item.url);
    const dupSet = new Set<string>();
    for (const id of idsByUrl.get(norm) ?? []) {
      if (id !== item.id) dupSet.add(id);
    }
    if (item.fingerprint) {
      for (const id of idsByFp.get(item.fingerprint) ?? []) {
        if (id !== item.id) dupSet.add(id);
      }
    }
    return {
      ...item,
      usedInPosts: usageByNormUrl.get(norm) ?? [],
      duplicateOfIds: Array.from(dupSet),
    };
  });
}

export function validateMediaItemInput(raw: Record<string, unknown>):
  | {
      ok: true;
      name: string;
      url: string;
      fileType: MediaFileType;
      mimeType: string | null;
      sizeBytes: number | null;
      width: number | null;
      height: number | null;
      durationSeconds: number | null;
      fingerprint: string | null;
      folderId: string | null;
      isProductImage: boolean;
      productLinkUrl: string | null;
      sku: string | null;
    }
  | { ok: false; error: string } {
  const rawUrl = typeof raw.url === 'string' ? raw.url.trim() : '';
  const parsedUrl = validatePublicHttpsUrl(rawUrl);
  if (!parsedUrl) {
    return {
      ok: false,
      error: 'Provide a valid public HTTPS external media URL (R2/local BLOB/private links are not allowed).',
    };
  }
  const url = parsedUrl.toString();

  const fileType: MediaFileType =
    raw.fileType === 'video' || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url)
      ? 'video'
      : 'image';

  const fallbackName = parsedUrl.pathname.split('/').pop()?.slice(0, 120) || `media-${Date.now()}`;
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 140)
      : fallbackName;

  let productLinkUrl: string | null = null;
  if (typeof raw.productLinkUrl === 'string' && raw.productLinkUrl.trim()) {
    const parsedProd = validatePublicWebUrl(raw.productLinkUrl.trim());
    if (!parsedProd) {
      return { ok: false, error: 'Product link URL must be a valid public HTTP/HTTPS address.' };
    }
    productLinkUrl = parsedProd.toString();
  }

  const sizeBytes =
    typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) && raw.sizeBytes >= 0
      ? Math.round(raw.sizeBytes)
      : null;
  const width =
    typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
      ? Math.round(raw.width)
      : null;
  const height =
    typeof raw.height === 'number' && Number.isFinite(raw.height) && raw.height > 0
      ? Math.round(raw.height)
      : null;
  const durationSeconds =
    typeof raw.durationSeconds === 'number' &&
    Number.isFinite(raw.durationSeconds) &&
    raw.durationSeconds >= 0
      ? Math.round(raw.durationSeconds * 10) / 10
      : null;

  return {
    ok: true,
    name,
    url,
    fileType,
    mimeType:
      typeof raw.mimeType === 'string' && raw.mimeType.trim()
        ? raw.mimeType.trim().slice(0, 80)
        : null,
    sizeBytes,
    width,
    height,
    durationSeconds,
    fingerprint:
      typeof raw.fingerprint === 'string' && /^[a-f0-9]{16,128}$/i.test(raw.fingerprint.trim())
        ? raw.fingerprint.trim().toLowerCase()
        : null,
    folderId:
      typeof raw.folderId === 'string' && raw.folderId.trim()
        ? raw.folderId.trim().slice(0, 80)
        : null,
    isProductImage: Boolean(raw.isProductImage),
    productLinkUrl,
    sku:
      typeof raw.sku === 'string' && raw.sku.trim()
        ? raw.sku.trim().slice(0, 64)
        : null,
  };
}

export function buildCrmCustomerSummaries(
  customers: CrmCustomerRecord[],
  orders: CrmOrderRecord[]
): CrmCustomerSummary[] {
  const ordersByCust = new Map<string, CrmOrderRecord[]>();
  for (const o of orders) {
    const list = ordersByCust.get(o.customerId) ?? [];
    list.push(o);
    ordersByCust.set(o.customerId, list);
  }
  return customers.map((c) => {
    const list = (ordersByCust.get(c.id) ?? []).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    const totalPurchase = list
      .filter((o) => o.status !== 'cancelled' && o.status !== 'refunded')
      .reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
    return {
      ...c,
      orderCount: list.length,
      totalPurchase: Math.round(totalPurchase * 100) / 100,
      lastOrderStatus: list[0]?.status ?? null,
    };
  });
}

export function buildCrmCustomerDetail(
  db: DatabaseSchema,
  userId: string,
  customerId: string
): CrmCustomerDetail | null {
  const customer = (db.crmCustomers ?? []).find(
    (c) => c.id === customerId && c.userId === userId
  );
  if (!customer) return null;

  const orders = (db.crmOrders ?? [])
    .filter((o) => o.userId === userId && o.customerId === customerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const [summary] = buildCrmCustomerSummaries([customer], orders);

  // Match message history strictly by same platform + exact externalUserId (NO guessing/auto-merging across platforms!)
  const matchedConvIds = new Set<string>();
  if (customer.externalUserId) {
    for (const conv of db.inboxConversations ?? []) {
      if (
        conv.userId === userId &&
        conv.platform === customer.platform &&
        conv.externalUserId === customer.externalUserId
      ) {
        matchedConvIds.add(conv.id);
      }
    }
  }
  const messageHistory = (db.inboxMessages ?? [])
    .filter((m) => m.userId === userId && matchedConvIds.has(m.conversationId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60)
    .map((m) => ({
      id: m.id,
      direction: m.direction,
      text: m.text,
      platform: m.platform,
      createdAt: m.createdAt,
    }));

  // Match comment history strictly by same platform + exact normalized author name within this user's own comments
  const normName = customer.name.trim().toLowerCase();
  const commentHistory = (db.smmComments ?? [])
    .filter(
      (c) =>
        c.userId === userId &&
        c.platform === customer.platform &&
        c.authorName.trim().toLowerCase() === normName
    )
    .sort((a, b) => b.commentedAt.localeCompare(a.commentedAt))
    .slice(0, 40)
    .map((c) => ({
      id: c.id,
      text: c.text,
      postTitle: c.postTitle,
      platform: c.platform,
      replied: c.replied,
      commentedAt: c.commentedAt,
    }));

  return {
    customer: summary,
    orders,
    messageHistory,
    commentHistory,
  };
}

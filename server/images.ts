import type { FreeImageCandidate } from '../src/types.ts';
import { isCloudflareWorkerRuntime } from './env.ts';
import { resolveIntegrationKeyAsync } from './integrationKeys.ts';
import { validatePublicHttpsUrl } from './publishers.ts';

const USER_AGENT = 'PostPulse/1.0 (https://postpulse.online)';

function isSupportedImageExtension(urlStr: string): boolean {
  const lower = urlStr.split('?')[0].toLowerCase();
  if (lower.endsWith('.svg') || lower.endsWith('.tif') || lower.endsWith('.tiff') || lower.endsWith('.pdf')) {
    return false;
  }
  return true;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 5500
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function searchPexelsImages(query: string, limit: number): Promise<FreeImageCandidate[]> {
  const apiKey = await resolveIntegrationKeyAsync('PEXELS_API_KEY');
  if (!apiKey) return [];

  const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=${Math.min(
    10,
    limit
  )}&orientation=landscape`;

  const data = await fetchJsonWithTimeout<{
    photos?: Array<{
      alt?: string;
      photographer?: string;
      src?: { large2x?: string; large?: string; medium?: string };
    }>;
  }>(url, { Authorization: apiKey });

  if (!data?.photos) return [];
  const results: FreeImageCandidate[] = [];

  for (const photo of data.photos) {
    const rawUrl = photo.src?.large || photo.src?.large2x || photo.src?.medium || '';
    const valid = validatePublicHttpsUrl(rawUrl);
    if (!valid || !isSupportedImageExtension(valid.toString())) continue;
    results.push({
      url: valid.toString(),
      source: 'Pexels',
      license: 'Pexels License (Free Commercial Use)',
      title: (photo.alt || query).slice(0, 120),
      attribution: photo.photographer ? `Photo by ${photo.photographer} on Pexels` : 'Photo on Pexels',
    });
  }

  return results;
}

async function searchPixabayImages(query: string, limit: number): Promise<FreeImageCandidate[]> {
  const apiKey = await resolveIntegrationKeyAsync('PIXABAY_API_KEY');
  if (!apiKey) return [];

  const url = `https://pixabay.com/api/?key=${encodeURIComponent(
    apiKey
  )}&q=${encodeURIComponent(query)}&image_type=photo&safesearch=true&per_page=${Math.min(10, limit)}`;

  const data = await fetchJsonWithTimeout<{
    hits?: Array<{
      tags?: string;
      user?: string;
      webformatURL?: string;
      largeImageURL?: string;
    }>;
  }>(url);

  if (!data?.hits) return [];
  const results: FreeImageCandidate[] = [];

  for (const hit of data.hits) {
    const rawUrl = hit.largeImageURL || hit.webformatURL || '';
    const valid = validatePublicHttpsUrl(rawUrl);
    if (!valid || !isSupportedImageExtension(valid.toString())) continue;
    results.push({
      url: valid.toString(),
      source: 'Pixabay',
      license: 'Pixabay Content License (Free Use)',
      title: (hit.tags || query).slice(0, 120),
      attribution: hit.user ? `Image by ${hit.user} on Pixabay` : 'Image on Pixabay',
    });
  }

  return results;
}

async function searchOpenverseImages(query: string, limit: number): Promise<FreeImageCandidate[]> {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(
    query
  )}&license=cc0,pdm,by,by-sa&mature=false&page_size=${Math.min(12, limit * 2)}`;

  const data = await fetchJsonWithTimeout<{
    results?: Array<{
      url?: string;
      title?: string;
      creator?: string;
      license?: string;
      width?: number;
      height?: number;
    }>;
  }>(url);

  if (!data?.results) return [];
  const results: FreeImageCandidate[] = [];

  for (const item of data.results) {
    const rawUrl = item.url?.trim() || '';
    const valid = validatePublicHttpsUrl(rawUrl);
    if (!valid || !isSupportedImageExtension(valid.toString())) continue;
    if (typeof item.width === 'number' && item.width > 0 && item.width < 360) continue;

    const licenseLabel = (item.license || 'CC').toUpperCase();
    results.push({
      url: valid.toString(),
      source: 'Openverse',
      license: `${licenseLabel} (Free to Share)`,
      title: (item.title || query).slice(0, 120),
      attribution: item.creator
        ? `${item.creator} (${licenseLabel} via Openverse)`
        : `${licenseLabel} via Openverse`,
    });
  }

  return results;
}

function stripHtmlTags(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

async function searchWikimediaCommonsImages(
  query: string,
  limit: number
): Promise<FreeImageCandidate[]> {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=${Math.min(12, limit * 2)}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1280&format=json&origin=*`;

  const data = await fetchJsonWithTimeout<{
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            mime?: string;
            width?: number;
            height?: number;
            extmetadata?: {
              LicenseShortName?: { value?: string };
              Artist?: { value?: string };
            };
          }>;
        }
      >;
    };
  }>(url);

  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  const results: FreeImageCandidate[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = (info.mime || '').toLowerCase();
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) {
      continue;
    }
    if (typeof info.width === 'number' && info.width < 400) continue;

    const rawUrl = (info.thumburl || info.url || '').trim();
    const valid = validatePublicHttpsUrl(rawUrl);
    if (!valid || !isSupportedImageExtension(valid.toString())) continue;

    const cleanTitle = (page.title || query)
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_/g, ' ')
      .slice(0, 120);
    const license = stripHtmlTags(info.extmetadata?.LicenseShortName?.value) || 'CC / Public Domain';
    const artist = stripHtmlTags(info.extmetadata?.Artist?.value).slice(0, 80);

    results.push({
      url: valid.toString(),
      source: 'Wikimedia Commons',
      license,
      title: cleanTitle,
      attribution: artist ? `${artist} (${license})` : `Wikimedia Commons (${license})`,
    });
  }

  return results;
}

export async function searchCopyrightFreeImages(
  rawQuery: string,
  limit = 6
): Promise<FreeImageCandidate[]> {
  const cleanQuery = rawQuery
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);

  if (!cleanQuery) return [];

  // Query providers in parallel so search stays crisp and fast
  const [pexels, pixabay, openverse, wikimedia] = await Promise.all([
    searchPexelsImages(cleanQuery, limit),
    searchPixabayImages(cleanQuery, limit),
    searchOpenverseImages(cleanQuery, limit),
    searchWikimediaCommonsImages(cleanQuery, limit),
  ]);

  const combined = [...pexels, ...pixabay, ...openverse, ...wikimedia];
  const seenUrls = new Set<string>();
  const unique: FreeImageCandidate[] = [];

  for (const item of combined) {
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      unique.push(item);
      if (unique.length >= limit) break;
    }
  }

  return unique;
}

export async function findBestFreeImageForTopic(params: {
  imageSearchQuery?: string;
  topic: string;
  niche: string;
}): Promise<FreeImageCandidate | null> {
  const queries = Array.from(
    new Set(
      [
        params.imageSearchQuery?.trim(),
        params.topic.split(/\s+/).slice(0, 4).join(' ').trim() || params.niche.replace(/&/g, ' ').trim(),
      ]
        .filter((q): q is string => Boolean(q && q.length >= 2))
    )
  ).slice(0, 2);

  const cleanQueries = queries
    .map((q) =>
      q
        .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100)
    )
    .filter(Boolean);

  if (cleanQueries.length === 0) return null;

  const hasPexels = Boolean(await resolveIntegrationKeyAsync('PEXELS_API_KEY'));
  const hasPixabay = Boolean(await resolveIntegrationKeyAsync('PIXABAY_API_KEY'));

  if (isCloudflareWorkerRuntime()) {
    const primaryQ = cleanQueries[0];
    if (hasPexels) {
      const pexels = await searchPexelsImages(primaryQ, 3);
      if (pexels.length > 0) return pexels[0];
    }
    if (hasPixabay) {
      const pixabay = await searchPixabayImages(primaryQ, 3);
      if (pixabay.length > 0) return pixabay[0];
    }
    const wikimedia = await searchWikimediaCommonsImages(primaryQ, 3);
    if (wikimedia.length > 0) return wikimedia[0];

    const openverse = await searchOpenverseImages(primaryQ, 3);
    if (openverse.length > 0) return openverse[0];

    if (cleanQueries[1]) {
      const fallbackWikimedia = await searchWikimediaCommonsImages(cleanQueries[1], 3);
      if (fallbackWikimedia.length > 0) return fallbackWikimedia[0];
    }
    return null;
  }

  for (const cleanQ of cleanQueries) {
    // Try keyed stock providers first (1-2 fetches) before falling back to Openverse + Wikimedia (2 fetches)
    if (hasPexels || hasPixabay) {
      const keyedResults = await Promise.all([
        hasPexels ? searchPexelsImages(cleanQ, 3) : Promise.resolve([]),
        hasPixabay ? searchPixabayImages(cleanQ, 3) : Promise.resolve([]),
      ]);
      const mergedKeyed = [...keyedResults[0], ...keyedResults[1]];
      if (mergedKeyed.length > 0) return mergedKeyed[0];
    }

    const freeResults = await Promise.all([
      searchOpenverseImages(cleanQ, 3),
      searchWikimediaCommonsImages(cleanQ, 3),
    ]);
    const mergedFree = [...freeResults[0], ...freeResults[1]];
    if (mergedFree.length > 0) return mergedFree[0];
  }

  return null;
}

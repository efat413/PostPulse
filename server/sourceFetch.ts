import type { GroundingSource } from '../src/types.ts';
import { isCloudflareWorkerRuntime } from './env.ts';

export interface RssFeedItem {
  title: string;
  link: string;
  date: string;
  publishedAtMs?: number;
  summary: string;
  publisherName?: string;
  publisherHost?: string;
}

export interface ExtractedSourceContext {
  url: string;
  title: string;
  summary: string;
  feedType: 'article' | 'rss';
  relatedSources: GroundingSource[];
  rssItems?: RssFeedItem[];
}

export function normalizeTopicForDedupe(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]+/gu, ' ')
    .trim();
}

const MAX_REDIRECTS = 4;
const MAX_BODY_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b, c] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!ip) return true;
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('::ffff:')) {
    const mappedV4 = ip.slice('::ffff:'.length);
    if (mappedV4.includes('.')) {
      return isPrivateOrReservedIpv4(mappedV4);
    }
    return true;
  }
  const firstHextet = ip.split(':')[0] || '';
  if (firstHextet.startsWith('fc') || firstHextet.startsWith('fd')) return true; // Unique local fc00::/7
  if (/^fe[89ab]/i.test(firstHextet)) return true; // Link-local fe80::/10
  if (firstHextet.startsWith('ff')) return true; // Multicast ff00::/8
  if (ip.startsWith('2001:db8:')) return true; // Documentation
  return false;
}

function isIpLiteral(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return true;
  if (clean.includes(':')) return true;
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase().trim();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return true;
  }
  if (isIpLiteral(host)) {
    if (host.includes(':')) return isPrivateOrReservedIpv6(host);
    return isPrivateOrReservedIpv4(host);
  }
  // Reject bare single-label internal hostnames like http://metadata or http://redis
  if (!host.includes('.')) return true;
  return false;
}

export async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid article or RSS feed URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Source URL must start with http:// or https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Source URL must not include embedded credentials.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('Source URL cannot target custom ports.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Source URL must point to a public website or feed.');
  }

  if (!isCloudflareWorkerRuntime() && !isIpLiteral(parsed.hostname)) {
    try {
      const dns = await import('node:dns/promises');
      const records = await dns.lookup(parsed.hostname, { all: true });
      if (!records || records.length === 0) {
        throw new Error('Could not resolve the source domain name.');
      }
      for (const record of records) {
        const isPrivate =
          record.family === 6
            ? isPrivateOrReservedIpv6(record.address)
            : isPrivateOrReservedIpv4(record.address);
        if (isPrivate) {
          throw new Error('Source URL must point to a public website or feed.');
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Source URL')) {
        throw err;
      }
      throw new Error('Could not resolve or reach the source URL.');
    }
  }

  return parsed;
}

export async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const txt = await response.text();
    return txt.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        if (remaining <= 0) break;
        if (value.byteLength > remaining) {
          chunks.push(value.subarray(0, remaining));
          total += remaining;
          break;
        }
        chunks.push(value);
        total += value.byteLength;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : ' ';
    });
}

export function stripTagsToText(htmlOrXml: string): string {
  const withoutCdata = htmlOrXml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const withoutBlocks = withoutCdata
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<template[\s\S]*?<\/template>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const withBreaks = withoutBlocks
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|blockquote|article|section|br|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeHtmlEntities(withBreaks)
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractTagText(xml: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i').exec(xml);
  return match ? stripTagsToText(match[1]).trim() : '';
}

function extractRssSourceMetadata(block: string): {
  publisherName?: string;
  publisherHost?: string;
} {
  const sourceTagMatch = /<source\b([^>]*)>([\s\S]*?)<\/source>/i.exec(block);
  const newsSourceName = extractTagText(block, 'News:Source');
  const publisherName = (sourceTagMatch ? stripTagsToText(sourceTagMatch[2]).trim() : '') || newsSourceName || undefined;

  let publisherHost: string | undefined;
  if (sourceTagMatch?.[1]) {
    const urlAttrMatch = /\burl=["']([^"']+)["']/i.exec(sourceTagMatch[1]);
    if (urlAttrMatch?.[1]) {
      try {
        const parsed = new URL(decodeHtmlEntities(urlAttrMatch[1].trim()));
        if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !isBlockedHostname(parsed.hostname)) {
          publisherHost = parsed.hostname.replace(/^www\./, '').toLowerCase();
        }
      } catch {
        // Ignore malformed source url attribute
      }
    }
  }

  return { publisherName, publisherHost };
}

function extractAtomLink(entryXml: string): string {
  const altMatch = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(
    entryXml
  );
  if (altMatch?.[1]) return decodeHtmlEntities(altMatch[1].trim());
  const hrefMatch = /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(entryXml);
  if (hrefMatch?.[1]) return decodeHtmlEntities(hrefMatch[1].trim());
  return extractTagText(entryXml, 'link');
}

function isNewsAggregatorFeedUrl(feedUrl: string): boolean {
  try {
    const host = new URL(feedUrl).hostname.replace(/^www\./, '').toLowerCase();
    return (
      host === 'news.google.com' ||
      host === 'bing.com' ||
      host === 'feeds.feedburner.com'
    );
  } catch {
    return false;
  }
}

function unwrapCandidateItemUrl(rawLink: string, feedUrl: string): string {
  if (!rawLink) return '';
  try {
    const u = new URL(rawLink, feedUrl);
    if (
      u.hostname.replace(/^www\./, '').toLowerCase() === 'bing.com' &&
      u.pathname.toLowerCase().includes('/news/apiclick')
    ) {
      const targetUrl = u.searchParams.get('url');
      if (targetUrl) {
        const unwrapped = new URL(targetUrl);
        if ((unwrapped.protocol === 'http:' || unwrapped.protocol === 'https:') && !isBlockedHostname(unwrapped.hostname)) {
          return unwrapped.toString();
        }
      }
    }
    if ((u.protocol === 'http:' || u.protocol === 'https:') && !isBlockedHostname(u.hostname)) {
      return u.toString();
    }
  } catch {
    // Ignore malformed item URL
  }
  return '';
}

function formatRssItemSourceTitle(
  title: string,
  link: string,
  publisherName?: string,
  publisherHost?: string
): string {
  let baseTitle = title.slice(0, 120);
  try {
    const host = new URL(link).hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'news.google.com') {
      const attribution = [publisherHost, publisherName].filter(Boolean).join(' · ');
      if (attribution && !baseTitle.toLowerCase().includes((publisherHost || publisherName || '').toLowerCase())) {
        baseTitle = `${baseTitle.slice(0, 88)} (${attribution})`.slice(0, 140);
      }
    }
  } catch {
    // Ignore
  }
  return baseTitle;
}

function parseRssTimestampMs(rawDate: string): number | undefined {
  if (!rawDate) return undefined;
  const parsed = Date.parse(rawDate.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  // Guard against future clock-skew dates floating artificially ahead of real breaking stories
  const maxAllowed = Date.now() + 2 * 3600_000;
  return parsed > maxAllowed ? maxAllowed : parsed;
}

function formatRelativeAge(publishedAtMs?: number): string {
  if (!publishedAtMs) return '';
  const diffMs = Math.max(0, Date.now() - publishedAtMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function tryParseRssOrAtom(body: string, feedUrl: string): ExtractedSourceContext | null {
  const looksLikeFeed =
    /<rss\b/i.test(body) ||
    /<feed\b[^>]*xmlns=["'][^"']*Atom/i.test(body) ||
    (/<channel\b/i.test(body) && /<item\b/i.test(body)) ||
    (/<feed\b/i.test(body) && /<entry\b/i.test(body));

  if (!looksLikeFeed) return null;

  const isAtom = /<feed\b/i.test(body) && /<entry\b/i.test(body);
  const feedTitle = extractTagText(body.slice(0, 4000), 'title') || 'RSS Feed';

  const blockRegex = isAtom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi;
  const blocks = body.match(blockRegex) ?? [];
  if (blocks.length === 0) return null;

  const isAggregator = isNewsAggregatorFeedUrl(feedUrl);
  const parsedEntries: Array<{
    item: RssFeedItem;
    sourceTitle: string;
    originalIndex: number;
  }> = [];

  for (const [idx, block] of blocks.slice(0, 25).entries()) {
    const title = extractTagText(block, 'title') || 'Untitled Item';
    const rawLink = isAtom ? extractAtomLink(block) : extractTagText(block, 'link');
    const date =
      extractTagText(block, 'pubDate') ||
      extractTagText(block, 'published') ||
      extractTagText(block, 'updated') ||
      extractTagText(block, 'dc:date');
    const publishedAtMs = parseRssTimestampMs(date);
    const rawSummary =
      extractTagText(block, 'content:encoded') ||
      extractTagText(block, 'description') ||
      extractTagText(block, 'summary') ||
      extractTagText(block, 'content');
    const { publisherName, publisherHost } = extractRssSourceMetadata(block);
    const safeLink = unwrapCandidateItemUrl(rawLink, feedUrl);

    parsedEntries.push({
      item: {
        title: title.slice(0, 200),
        link: safeLink,
        date: date.slice(0, 80),
        publishedAtMs,
        summary: rawSummary.slice(0, 650),
        publisherName,
        publisherHost,
      },
      sourceTitle: safeLink
        ? formatRssItemSourceTitle(title, safeLink, publisherName, publisherHost)
        : title.slice(0, 140),
      originalIndex: idx,
    });
  }

  // Sort strictly newest-first so pinned/older feed entries never outrank newly published stories
  parsedEntries.sort((a, b) => {
    const ta = a.item.publishedAtMs ?? -1;
    const tb = b.item.publishedAtMs ?? -1;
    if (tb !== ta) return tb - ta;
    return a.originalIndex - b.originalIndex;
  });

  const parsedItems = parsedEntries.slice(0, 15).map((entry) => entry.item);
  const relatedSources: GroundingSource[] = isAggregator
    ? []
    : [{ title: feedTitle.slice(0, 120), uri: feedUrl }];

  for (const entry of parsedEntries) {
    if (entry.item.link && relatedSources.length < 8) {
      relatedSources.push({
        title: entry.sourceTitle,
        uri: entry.item.link,
      });
    }
  }

  const lines = parsedItems.slice(0, 5).map((item, idx) => {
    const ageLabel = formatRelativeAge(item.publishedAtMs);
    const metaParts = [item.publisherName, ageLabel, item.date, item.link]
      .filter(Boolean)
      .join(' · ');
    return `${idx + 1}. ${item.title}${metaParts ? ` (${metaParts})` : ''}\n${item.summary}`;
  });

  return {
    url: feedUrl,
    title: feedTitle.slice(0, 160),
    summary: `RSS/Atom Feed: ${feedTitle}\n\nMost Recently Published Stories (Newest First):\n${lines.join('\n\n')}`.slice(
      0,
      4800
    ),
    feedType: 'rss',
    relatedSources,
    rssItems: parsedItems,
  };
}

function extractMetaContent(html: string, nameOrProp: string): string {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const p1 = new RegExp(
    `<meta\\b[^>]*(?:name|property)=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    'i'
  ).exec(html);
  if (p1?.[1]) return decodeHtmlEntities(p1[1]).trim();
  const p2 = new RegExp(
    `<meta\\b[^>]*content=["']([^"']*)["'][^>]*(?:name|property)=["']${escaped}["'][^>]*>`,
    'i'
  ).exec(html);
  return p2?.[1] ? decodeHtmlEntities(p2[1]).trim() : '';
}

function parseHtmlArticle(html: string, pageUrl: string): ExtractedSourceContext {
  const ogTitle = extractMetaContent(html, 'og:title');
  const tagTitle = extractTagText(html, 'title');
  const title = (ogTitle || tagTitle || pageUrl).slice(0, 180);

  const metaDescription =
    extractMetaContent(html, 'description') || extractMetaContent(html, 'og:description');

  const articleMatch = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);

  const primaryHtml =
    (articleMatch?.[1] && articleMatch[1].length > 350 ? articleMatch[1] : null) ??
    (mainMatch?.[1] && mainMatch[1].length > 350 ? mainMatch[1] : null) ??
    bodyMatch?.[1] ??
    html;

  const cleanText = stripTagsToText(primaryHtml);
  const summaryParts = [
    `Source Title: ${title}`,
    metaDescription ? `Meta Summary: ${metaDescription}` : '',
    cleanText ? `Extracted Article Content:\n${cleanText}` : '',
  ].filter(Boolean);

  const summary = summaryParts.join('\n\n').slice(0, 4800);
  if (cleanText.length < 40 && !metaDescription) {
    throw new Error(
      'Could not extract readable text from that page. Please try a direct article or RSS feed URL.'
    );
  }

  return {
    url: pageUrl,
    title,
    summary,
    feedType: 'article',
    relatedSources: [{ title, uri: pageUrl }],
  };
}

export async function fetchSourceFromUrl(
  rawUrl: string,
  options?: { maxRedirects?: number }
): Promise<ExtractedSourceContext> {
  const maxRedirects =
    typeof options?.maxRedirects === 'number'
      ? Math.max(0, Math.min(MAX_REDIRECTS, options.maxRedirects))
      : MAX_REDIRECTS;
  let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();
  let response: Response | null = null;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PostPulse/1.0; +https://postpulse.online)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, text/plain;q=0.9',
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => {});
      if (!location) {
        throw new Error('Source URL returned an incomplete redirect.');
      }
      if (hop === maxRedirects) {
        throw new Error('Source URL redirected too many times.');
      }
      const nextParsed = new URL(location, currentUrl);
      currentUrl = (await assertSafePublicUrl(nextParsed.toString())).toString();
      continue;
    }

    response = res;
    break;
  }

  if (!response) {
    throw new Error('Unable to fetch the source URL.');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Source URL returned HTTP ${response.status}.`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (
    contentType &&
    !/(text\/html|text\/plain|text\/xml|application\/xml|application\/rss\+xml|application\/atom\+xml|application\/xhtml\+xml)/.test(
      contentType
    )
  ) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Source URL must point to a web article (HTML) or RSS/Atom XML feed.');
  }

  const rawText = await readTextWithLimit(response, MAX_BODY_BYTES);
  if (!rawText.trim()) {
    throw new Error('Source URL returned an empty response.');
  }

  const rssParsed = tryParseRssOrAtom(rawText, currentUrl);
  if (rssParsed) {
    return rssParsed;
  }

  return parseHtmlArticle(rawText, currentUrl);
}

const NICHE_TRUSTED_RSS_FEEDS: Record<string, string[]> = {
  'us & global breaking news': ['https://feeds.npr.org/1001/rss.xml', 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', 'https://feeds.bbci.co.uk/news/world/rss.xml'],
  'breaking news': ['https://feeds.npr.org/1001/rss.xml', 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', 'https://feeds.bbci.co.uk/news/world/rss.xml'],
  'us news & politics': ['https://rss.nytimes.com/services/xml/rss/nyt/US.xml', 'https://feeds.npr.org/1014/rss.xml', 'https://thehill.com/feed/'],
  'world & geopolitics': ['https://feeds.bbci.co.uk/news/world/rss.xml', 'https://feeds.npr.org/1004/rss.xml', 'https://www.aljazeera.com/xml/rss/all.xml'],
  'politics & policy': ['https://feeds.npr.org/1014/rss.xml', 'https://rss.nytimes.com/services/xml/rss/nyt/Politics.xml', 'https://thehill.com/feed/'],
  'tech & gadgets': ['https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml', 'https://www.theverge.com/rss/index.xml', 'https://feeds.npr.org/1019/rss.xml'],
  'ai & technology': ['https://techcrunch.com/category/artificial-intelligence/feed/', 'https://feeds.arstechnica.com/arstechnica/index', 'https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml'],
  'ai & software': ['https://techcrunch.com/category/artificial-intelligence/feed/', 'https://feeds.arstechnica.com/arstechnica/index'],
  cybersecurity: ['https://www.bleepingcomputer.com/feed/', 'https://feeds.feedburner.com/TheHackersNews', 'https://krebsonsecurity.com/feed/'],
  'global business & startups': ['https://rss.nytimes.com/services/xml/rss/nyt/Business.xml', 'https://techcrunch.com/feed/', 'https://feeds.npr.org/1006/rss.xml'],
  'business & startups': ['https://rss.nytimes.com/services/xml/rss/nyt/Business.xml', 'https://techcrunch.com/feed/', 'https://feeds.bbci.co.uk/news/business/rss.xml'],
  'us markets & economy': ['https://www.cnbc.com/id/10000664/device/rss/rss.html', 'https://www.cnbc.com/id/100003114/device/rss/rss.html', 'https://feeds.npr.org/1006/rss.xml'],
  'finance & markets': ['https://www.cnbc.com/id/10000664/device/rss/rss.html', 'https://www.cnbc.com/id/100003114/device/rss/rss.html', 'https://feeds.npr.org/1006/rss.xml'],
  'crypto & web3': ['https://www.coindesk.com/arc/outboundfeeds/rss/', 'https://cointelegraph.com/rss', 'https://decrypt.co/feed'],
  'us & global sports': ['https://www.cbssports.com/rss/headlines/', 'https://feeds.bbci.co.uk/sport/rss.xml', 'https://www.theguardian.com/sport/rss'],
  sports: ['https://www.cbssports.com/rss/headlines/', 'https://feeds.bbci.co.uk/sport/rss.xml', 'https://www.theguardian.com/sport/rss'],
  'health & wellness': ['https://rss.nytimes.com/services/xml/rss/nyt/Health.xml', 'https://feeds.bbci.co.uk/news/health/rss.xml', 'https://www.who.int/rss-feeds/news-english.xml'],
  'fitness & nutrition': ['https://www.theguardian.com/lifeandstyle/fitness/rss', 'https://www.sciencedaily.com/rss/health_medicine/nutrition.xml', 'https://www.sciencedaily.com/rss/health_medicine/fitness.xml'],
  'science & space': ['https://www.nasa.gov/rss/dyn/breaking_news.rss', 'https://rss.nytimes.com/services/xml/rss/nyt/Science.xml', 'https://www.space.com/feeds/all', 'https://feeds.npr.org/1007/rss.xml'],
  'climate & energy': ['https://www.theguardian.com/environment/climate-crisis/rss', 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml'],
  'hollywood & entertainment': ['https://variety.com/feed/', 'https://www.hollywoodreporter.com/feed/', 'https://feeds.npr.org/1008/rss.xml'],
  'entertainment & film': ['https://variety.com/feed/', 'https://www.hollywoodreporter.com/feed/', 'https://www.theguardian.com/film/rss'],
  'music & pop culture': ['https://billboard.com/feed/', 'https://feeds.npr.org/1008/rss.xml', 'https://variety.com/feed/'],
  'celebrity & pop culture': ['https://billboard.com/feed/', 'https://feeds.npr.org/1008/rss.xml', 'https://variety.com/feed/'],
  'gaming & esports': ['https://www.eurogamer.net/feed', 'https://www.polygon.com/rss/index.xml', 'https://www.gamespot.com/feeds/news/'],
  'automotive & evs': ['https://electrek.co/feed/', 'https://www.theverge.com/rss/index.xml'],
  'us real estate & housing': ['https://www.cnbc.com/id/10000115/device/rss/rss.html', 'https://rss.nytimes.com/services/xml/rss/nyt/RealEstate.xml'],
  'real estate & housing': ['https://www.cnbc.com/id/10000115/device/rss/rss.html', 'https://rss.nytimes.com/services/xml/rss/nyt/RealEstate.xml'],
  'travel & hospitality': ['https://rss.nytimes.com/services/xml/rss/nyt/Travel.xml', 'https://www.theguardian.com/travel/rss'],
  'food & culture': ['https://feeds.npr.org/1053/rss.xml', 'https://www.theguardian.com/food/rss'],
  'food & recipes': ['https://feeds.npr.org/1053/rss.xml', 'https://www.theguardian.com/food/rss'],
  'careers & education': ['https://feeds.npr.org/1013/rss.xml', 'https://www.theguardian.com/education/rss'],
  'education & careers': ['https://feeds.npr.org/1013/rss.xml', 'https://www.theguardian.com/education/rss'],
  'digital marketing & seo': ['https://www.searchenginejournal.com/feed/', 'https://feeds.feedburner.com/SearchEngineLand'],
  'e-commerce & retail': ['https://www.retaildive.com/feeds/news/', 'https://www.cnbc.com/id/10000116/device/rss/rss.html'],
};

const KEYWORD_TRUSTED_RSS_FEEDS: Array<{ pattern: RegExp; feeds: string[] }> = [
  { pattern: /\b(us|usa|america|american|washington|congress|white house|senate|federal)\b/i, feeds: ['https://feeds.npr.org/1001/rss.xml', 'https://rss.nytimes.com/services/xml/rss/nyt/US.xml', 'https://thehill.com/feed/'] },
  { pattern: /\b(nfl|nba|mlb|nhl|ncaa|ufc|super bowl)\b/i, feeds: ['https://www.cbssports.com/rss/headlines/', 'https://feeds.bbci.co.uk/sport/rss.xml'] },
  { pattern: /\b(cricket|ipl|icc)\b/i, feeds: ['https://www.espncricinfo.com/rss/content/story/feeds/0.xml', 'https://feeds.bbci.co.uk/sport/rss.xml'] },
  { pattern: /\b(football|soccer|premier league|champions league)\b/i, feeds: ['https://www.skysports.com/rss/12040', 'https://feeds.bbci.co.uk/sport/rss.xml'] },
  { pattern: /\b(crypto|bitcoin|ethereum|blockchain|web3|defi)\b/i, feeds: ['https://www.coindesk.com/arc/outboundfeeds/rss/', 'https://cointelegraph.com/rss'] },
  { pattern: /\b(ai|artificial intelligence|llm|software|developer|coding|programming)\b/i, feeds: ['https://techcrunch.com/category/artificial-intelligence/feed/', 'https://feeds.arstechnica.com/arstechnica/index'] },
  { pattern: /\b(cyber|security|hack|ransomware|malware|privacy)\b/i, feeds: ['https://www.bleepingcomputer.com/feed/', 'https://krebsonsecurity.com/feed/'] },
  { pattern: /\b(stock|market|wall street|nasdaq|s&p|fed|finance|invest|economy|banking|trading)\b/i, feeds: ['https://www.cnbc.com/id/10000664/device/rss/rss.html', 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml'] },
  { pattern: /\b(seo|marketing|ads|social media|content)\b/i, feeds: ['https://www.searchenginejournal.com/feed/', 'https://feeds.feedburner.com/SearchEngineLand'] },
  { pattern: /\b(ecommerce|e-commerce|retail|shopify|amazon)\b/i, feeds: ['https://www.retaildive.com/feeds/news/', 'https://www.cnbc.com/id/10000116/device/rss/rss.html'] },
  { pattern: /\b(health|medicine|medical|wellness|mental|fda|cdc)\b/i, feeds: ['https://rss.nytimes.com/services/xml/rss/nyt/Health.xml', 'https://feeds.bbci.co.uk/news/health/rss.xml', 'https://www.who.int/rss-feeds/news-english.xml'] },
  { pattern: /\b(fitness|nutrition|diet|workout|gym)\b/i, feeds: ['https://www.theguardian.com/lifeandstyle/fitness/rss', 'https://www.sciencedaily.com/rss/health_medicine/nutrition.xml'] },
  { pattern: /\b(space|nasa|science|physics|astronomy)\b/i, feeds: ['https://www.nasa.gov/rss/dyn/breaking_news.rss', 'https://rss.nytimes.com/services/xml/rss/nyt/Science.xml'] },
  { pattern: /\b(climate|energy|solar|environment|green)\b/i, feeds: ['https://www.theguardian.com/environment/climate-crisis/rss', 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml'] },
  { pattern: /\b(game|gaming|esports|playstation|xbox|nintendo)\b/i, feeds: ['https://www.eurogamer.net/feed', 'https://www.polygon.com/rss/index.xml'] },
  { pattern: /\b(movie|film|cinema|tv|hollywood|entertainment|oscars)\b/i, feeds: ['https://variety.com/feed/', 'https://www.hollywoodreporter.com/feed/'] },
  { pattern: /\b(music|celebrity|pop culture|grammy)\b/i, feeds: ['https://billboard.com/feed/', 'https://feeds.npr.org/1008/rss.xml'] },
  { pattern: /\b(ev|electric vehicle|car|auto|tesla)\b/i, feeds: ['https://electrek.co/feed/', 'https://www.theverge.com/rss/index.xml'] },
  { pattern: /\b(real estate|housing|property|mortgage)\b/i, feeds: ['https://www.cnbc.com/id/10000115/device/rss/rss.html', 'https://rss.nytimes.com/services/xml/rss/nyt/RealEstate.xml'] },
  { pattern: /\b(travel|tourism|airline|hotel)\b/i, feeds: ['https://rss.nytimes.com/services/xml/rss/nyt/Travel.xml', 'https://www.theguardian.com/travel/rss'] },
  { pattern: /\b(food|recipe|cooking|culinary|restaurant)\b/i, feeds: ['https://feeds.npr.org/1053/rss.xml', 'https://www.theguardian.com/food/rss'] },
  { pattern: /\b(education|university|school|career|job)\b/i, feeds: ['https://feeds.npr.org/1013/rss.xml', 'https://www.theguardian.com/education/rss'] },
];

function selectTrustedFeedsForNiche(niche: string, customTopic = ''): string[] {
  const normalized = niche.trim().toLowerCase();
  const combinedHint = `${niche} ${customTopic}`.trim();

  if (customTopic) {
    for (const rule of KEYWORD_TRUSTED_RSS_FEEDS) {
      if (rule.pattern.test(customTopic)) {
        return rule.feeds;
      }
    }
  }

  if (NICHE_TRUSTED_RSS_FEEDS[normalized]) {
    return NICHE_TRUSTED_RSS_FEEDS[normalized];
  }

  for (const rule of KEYWORD_TRUSTED_RSS_FEEDS) {
    if (rule.pattern.test(combinedHint)) {
      return rule.feeds;
    }
  }

  for (const [key, feeds] of Object.entries(NICHE_TRUSTED_RSS_FEEDS)) {
    const words = key.split(/[\s&]+/).filter((w) => w.length >= 3);
    if (words.some((w) => normalized.includes(w))) {
      return feeds;
    }
  }
  return ['https://feeds.npr.org/1001/rss.xml', 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', 'https://feeds.bbci.co.uk/news/world/rss.xml'];
}

function buildNewsSearchFeedUrls(query: string): string[] {
  const cleanQuery = query.replace(/[&/]+/g, ' ').replace(/\s+/g, ' ').trim();
  const encoded = encodeURIComponent(cleanQuery || 'US global breaking news');
  return [
    `https://www.bing.com/news/search?q=${encoded}&format=rss&mkt=en-US&setLang=en`,
    `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`,
  ];
}

function isTopicAlreadyCovered(title: string, normalizedRecent: string[]): boolean {
  const normTitle = normalizeTopicForDedupe(title);
  if (!normTitle) return false;
  return normalizedRecent.some(
    (prev) =>
      prev === normTitle ||
      (normTitle.length >= 12 && prev.includes(normTitle)) ||
      (prev.length >= 12 && normTitle.includes(prev))
  );
}

export async function fetchLiveNewsFallbackContext(params: {
  niche: string;
  topic?: string;
  avoidTopics?: string[];
  trustedOnly?: boolean;
  isBlockedSource?: (source: GroundingSource) => boolean;
  isTrustedSource?: (source: GroundingSource) => boolean;
}): Promise<ExtractedSourceContext | null> {
  const niche = params.niche.trim();
  const customTopic = params.topic?.trim() || '';
  const nicheFeeds = selectTrustedFeedsForNiche(niche, customTopic);
  const needsUsGlobalQualifier =
    !customTopic && !/\b(us|usa|american|world|global|hollywood)\b/i.test(niche);
  const searchQuery = customTopic
    ? `${customTopic} ${niche}`
    : needsUsGlobalQualifier
      ? `US global ${niche}`
      : niche;
  const searchFeeds = buildNewsSearchFeedUrls(searchQuery);

  // Prefer US & Global curated trusted RSS feeds + Google News US RSS
  const candidateFeeds = customTopic
    ? [
        searchFeeds[1],
        nicheFeeds[0],
        nicheFeeds[1],
        'https://feeds.npr.org/1001/rss.xml',
        searchFeeds[0],
      ].filter(Boolean)
    : [
        nicheFeeds[0],
        nicheFeeds[1],
        searchFeeds[1],
        'https://feeds.npr.org/1001/rss.xml',
        'https://feeds.bbci.co.uk/news/world/rss.xml',
      ].filter(Boolean);

  const inWorker = isCloudflareWorkerRuntime();
  const uniqueFeeds = Array.from(new Set(candidateFeeds)).slice(0, inWorker ? 3 : 4);
  const normalizedRecent = (params.avoidTopics ?? [])
    .map(normalizeTopicForDedupe)
    .filter((t) => t.length >= 6);

  const trustedItems: Array<{ item: RssFeedItem; source: GroundingSource; feedTitle: string }> = [];
  const generalItems: Array<{ item: RssFeedItem; source: GroundingSource; feedTitle: string }> = [];
  const seenLinks = new Set<string>();
  const seenTitles = new Set<string>();

  for (let feedIdx = 0; feedIdx < uniqueFeeds.length; feedIdx += 1) {
    const feedUrl = uniqueFeeds[feedIdx];
    try {
      const parsed = await fetchSourceFromUrl(
        feedUrl,
        inWorker ? { maxRedirects: 2 } : undefined
      );
      if (parsed.feedType !== 'rss' || !parsed.rssItems || parsed.rssItems.length === 0) {
        continue;
      }

      for (const item of parsed.rssItems) {
        if (!item.link || !item.title) continue;
        const normKey = normalizeTopicForDedupe(item.title);
        if (seenLinks.has(item.link) || (normKey && seenTitles.has(normKey))) continue;

        const sourceObj: GroundingSource = {
          title: formatRssItemSourceTitle(
            item.title,
            item.link,
            item.publisherName,
            item.publisherHost
          ),
          uri: item.link,
        };

        if (params.isBlockedSource?.(sourceObj)) continue;
        const passesTrusted =
          !params.isTrustedSource ||
          params.isTrustedSource(sourceObj) ||
          Boolean(
            item.publisherHost &&
              params.isTrustedSource({
                title: item.publisherName || item.publisherHost,
                uri: `https://${item.publisherHost}`,
              })
          );

        seenLinks.add(item.link);
        if (normKey) seenTitles.add(normKey);

        if (passesTrusted) {
          trustedItems.push({ item, source: sourceObj, feedTitle: parsed.title });
        } else if (!params.trustedOnly) {
          generalItems.push({ item, source: sourceObj, feedTitle: parsed.title });
        }
      }

      const nowMs = Date.now();
      const recentWindowMs = 18 * 3600_000;
      const freshTrusted = trustedItems.filter(
        (entry) => !isTopicAlreadyCovered(entry.item.title, normalizedRecent)
      );
      const hasBreakingFreshTrusted = freshTrusted.some(
        (entry) =>
          typeof entry.item.publishedAtMs === 'number' &&
          nowMs - entry.item.publishedAtMs <= recentWindowMs
      );
      if (inWorker ? hasBreakingFreshTrusted : freshTrusted.length >= 4 && feedIdx >= 1) {
        break;
      }
      if (inWorker && feedIdx >= 1 && trustedItems.length > 0) {
        break;
      }
      if (inWorker && !params.trustedOnly) {
        const freshGeneral = generalItems.filter(
          (entry) => !isTopicAlreadyCovered(entry.item.title, normalizedRecent)
        );
        if (freshGeneral.length >= 2 && feedIdx >= 1) {
          break;
        }
      }
    } catch {
      // Ignore individual feed errors and try next curated/search feed
    }
  }

  const collectedItems =
    trustedItems.length > 0 ? trustedItems : params.trustedOnly ? [] : generalItems;

  if (collectedItems.length === 0) {
    return null;
  }

  // Sort all collected stories strictly newest-first by publishedAtMs so the most recently uploaded story leads
  collectedItems.sort((a, b) => (b.item.publishedAtMs ?? -1) - (a.item.publishedAtMs ?? -1));

  const uncovered = collectedItems.filter(
    (entry) => !isTopicAlreadyCovered(entry.item.title, normalizedRecent)
  );
  const pool = uncovered.length > 0 ? uncovered : collectedItems;
  const maxFreshAgeMs = 72 * 3600_000;
  const nowSelectionMs = Date.now();
  const recentPool = pool.filter(
    (entry) =>
      typeof entry.item.publishedAtMs === 'number' &&
      nowSelectionMs - entry.item.publishedAtMs <= maxFreshAgeMs
  );
  const selected = (recentPool.length > 0 ? recentPool : pool).slice(0, 5);
  const lead = selected[0];

  // Best-effort full-article enrichment on the #1 direct story when RSS snippet is short
  let leadArticleExcerpt = '';
  const minSnippetLength = inWorker ? 80 : 480;
  try {
    const leadHost = new URL(lead.item.link).hostname.replace(/^www\./, '').toLowerCase();
    if (
      leadHost !== 'news.google.com' &&
      leadHost !== 'vertexaisearch.cloud.google.com' &&
      lead.item.summary.length < minSnippetLength
    ) {
      const fullLead = await fetchSourceFromUrl(
        lead.item.link,
        inWorker ? { maxRedirects: 1 } : undefined
      );
      if (fullLead.feedType === 'article' && fullLead.summary.length > lead.item.summary.length + 120) {
        leadArticleExcerpt = fullLead.summary.slice(0, 2200);
      }
    }
  } catch {
    // Non-fatal: RSS snippet + metadata already works cleanly
  }

  const lines = selected.map((entry, idx) => {
    const ageLabel = formatRelativeAge(entry.item.publishedAtMs);
    const metaParts = [entry.item.publisherName, ageLabel, entry.item.date, entry.item.link]
      .filter(Boolean)
      .join(' · ');
    return `${idx + 1}. ${entry.item.title}${metaParts ? ` (${metaParts})` : ''}\n${entry.item.summary}`;
  });

  const leadBlock = leadArticleExcerpt
    ? `\n\nPrimary Selected Story Full Excerpt (${lead.item.title}):\n${leadArticleExcerpt}`
    : '';

  return {
    url: lead.item.link,
    title: `Live Trusted News (${customTopic || niche})`,
    summary: `Most Recently Published Verified News for "${customTopic || niche}" (${
      uncovered.length > 0 ? 'Newest Uncovered Stories First' : 'Newest Available Stories'
    }):\n\n${lines.join('\n\n')}${leadBlock}`.slice(0, 4800),
    feedType: 'rss',
    relatedSources: selected.map((entry) => entry.source),
    rssItems: selected.map((entry) => entry.item),
  };
}


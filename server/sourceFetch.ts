import type { GroundingSource } from '../src/types.ts';
import { isCloudflareWorkerRuntime } from './env.ts';

export interface RssFeedItem {
  title: string;
  link: string;
  date: string;
  summary: string;
}

export interface ExtractedSourceContext {
  url: string;
  title: string;
  summary: string;
  feedType: 'article' | 'rss';
  relatedSources: GroundingSource[];
  rssItems?: RssFeedItem[];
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

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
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

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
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

function decodeHtmlEntities(input: string): string {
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

function stripTagsToText(htmlOrXml: string): string {
  const withoutBlocks = htmlOrXml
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
  const match = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i').exec(xml);
  return match ? stripTagsToText(match[1]).trim() : '';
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

  const parsedItems: RssFeedItem[] = [];
  const relatedSources: GroundingSource[] = [{ title: feedTitle.slice(0, 120), uri: feedUrl }];

  for (const block of blocks.slice(0, 10)) {
    const title = extractTagText(block, 'title') || 'Untitled Item';
    const rawLink = isAtom ? extractAtomLink(block) : extractTagText(block, 'link');
    const date =
      extractTagText(block, 'pubDate') ||
      extractTagText(block, 'published') ||
      extractTagText(block, 'updated');
    const rawSummary =
      extractTagText(block, 'content:encoded') ||
      extractTagText(block, 'description') ||
      extractTagText(block, 'summary') ||
      extractTagText(block, 'content');

    let safeLink = '';
    if (rawLink) {
      try {
        const u = new URL(rawLink, feedUrl);
        if ((u.protocol === 'http:' || u.protocol === 'https:') && !isBlockedHostname(u.hostname)) {
          safeLink = u.toString();
        }
      } catch {
        // Ignore malformed item URL
      }
    }

    if (safeLink && relatedSources.length < 6) {
      relatedSources.push({ title: title.slice(0, 120), uri: safeLink });
    }

    parsedItems.push({
      title: title.slice(0, 200),
      link: safeLink,
      date: date.slice(0, 80),
      summary: rawSummary.slice(0, 650),
    });
  }

  const lines = parsedItems.slice(0, 5).map((item, idx) => {
    const metaParts = [item.date, item.link].filter(Boolean).join(' · ');
    return `${idx + 1}. ${item.title}${metaParts ? ` (${metaParts})` : ''}\n${item.summary}`;
  });

  return {
    url: feedUrl,
    title: feedTitle.slice(0, 160),
    summary: `RSS/Atom Feed: ${feedTitle}\n\nLatest Feed Stories:\n${lines.join('\n\n')}`.slice(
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

export async function fetchSourceFromUrl(rawUrl: string): Promise<ExtractedSourceContext> {
  let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'PostPulseBot/1.0 (+https://postpulse.online)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, text/plain;q=0.9',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => {});
      if (!location) {
        throw new Error('Source URL returned an incomplete redirect.');
      }
      if (hop === MAX_REDIRECTS) {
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

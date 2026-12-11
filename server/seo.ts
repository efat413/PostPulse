import type { Request as ExpressRequest } from 'express';
import type { SiteConfig } from '../src/types.ts';
import { getEnv } from './env.ts';
import { decodeSiteIconForResponse } from './icon.ts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHttpUrl(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolveSiteOriginFromRequest(
  request: Request,
  siteConfig: SiteConfig
): {
  origin: string;
  canonicalUrl: string;
} {
  const configuredCanonical = normalizeHttpUrl(siteConfig.canonicalUrl);
  if (configuredCanonical) {
    const u = new URL(configuredCanonical);
    return {
      origin: u.origin,
      canonicalUrl: `${configuredCanonical}/`,
    };
  }

  const envAppUrl = normalizeHttpUrl(getEnv('APP_URL'));
  if (envAppUrl) {
    const u = new URL(envAppUrl);
    return {
      origin: u.origin,
      canonicalUrl: `${envAppUrl}/`,
    };
  }

  const url = new URL(request.url);
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : url.protocol.replace(':', '') || 'https';
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host') ||
    url.host ||
    'localhost:3000';
  const origin = `${proto}://${host}`;
  return {
    origin,
    canonicalUrl: `${origin}/`,
  };
}

export function resolveSiteOrigin(req: ExpressRequest, siteConfig: SiteConfig): {
  origin: string;
  canonicalUrl: string;
} {
  const configuredCanonical = normalizeHttpUrl(siteConfig.canonicalUrl);
  if (configuredCanonical) {
    const u = new URL(configuredCanonical);
    return {
      origin: u.origin,
      canonicalUrl: `${configuredCanonical}/`,
    };
  }

  const envAppUrl = normalizeHttpUrl(getEnv('APP_URL'));
  if (envAppUrl) {
    const u = new URL(envAppUrl);
    return {
      origin: u.origin,
      canonicalUrl: `${envAppUrl}/`,
    };
  }

  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol || 'http';
  const host = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  const origin = `${proto}://${host}`;
  return {
    origin,
    canonicalUrl: `${origin}/`,
  };
}

export function buildStructuredDataObject(
  siteConfig: SiteConfig,
  origin: string,
  canonicalUrl: string
): Record<string, unknown> {
  const brandName = (siteConfig.appName || 'PostPulse').trim();
  const seoTitle = (siteConfig.seoTitle || `${brandName} — AI Content Research & Auto-Publishing`).trim();
  const seoDescription = (siteConfig.seoDescription || siteConfig.heroSubtitle || '').trim();
  const ogImageUrl = `${origin}/og-image.jpg`;
  const iconUrl = `${origin}/api/site-icon`;

  const faqEntities = (siteConfig.faqItems ?? [])
    .filter((item) => item?.question?.trim() && item?.answer?.trim())
    .map((item) => ({
      '@type': 'Question',
      name: item.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer.trim(),
      },
    }));

  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: brandName,
      url: canonicalUrl,
      logo: {
        '@type': 'ImageObject',
        url: iconUrl,
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: brandName,
      alternateName: [`${brandName} AI`, `${brandName} Auto-Publisher`],
      url: canonicalUrl,
      description: seoDescription,
      inLanguage: 'en-US',
      publisher: {
        '@id': `${origin}/#organization`,
      },
    },
    {
      '@type': 'WebApplication',
      '@id': `${origin}/#webapp`,
      name: brandName,
      url: canonicalUrl,
      headline: seoTitle,
      description: seoDescription,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'AI Content Research & Social Media Automation',
      operatingSystem: 'All',
      browserRequirements: 'Requires JavaScript',
      image: ogImageUrl,
      screenshot: ogImageUrl,
      author: {
        '@id': `${origin}/#organization`,
      },
      featureList: [
        'Real-time Google Search Grounding with cited web sources',
        'Structured Gemini synthesis for SEO blog articles and social posts',
        'Multi-platform auto-publishing across Blogger, WordPress, Instagram, Facebook, X, LinkedIn, Bluesky, Threads, Mastodon, and Telegram',
        'Priority-ordered multi-account failover and Gemini key rotation',
        '24-hour daily cron automation scheduler backed by Cloudflare D1',
      ],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  ];

  if (faqEntities.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${origin}/#faq`,
      mainEntity: faqEntities,
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function renderDynamicSeoHead(
  siteConfig: SiteConfig,
  origin: string,
  canonicalUrl: string
): string {
  const brandName = (siteConfig.appName || 'PostPulse').trim();
  const title = (siteConfig.seoTitle || `${brandName} — AI Content Research & Auto-Publishing`).trim();
  const description = (
    siteConfig.seoDescription ||
    'Research live news with PostPulse, generate grounded SEO articles, and auto-publish across 10 blog and social platforms on autopilot.'
  ).trim();
  const keywords = (siteConfig.seoKeywords || '').trim();
  const ogImageUrl = `${origin}/og-image.jpg`;
  const robotsValue =
    siteConfig.robotsIndex === false
      ? 'noindex, nofollow'
      : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

  const structuredJson = JSON.stringify(
    buildStructuredDataObject(siteConfig, origin, canonicalUrl)
  ).replace(/</g, '\\u003c');
  const siteConfigJson = JSON.stringify(siteConfig).replace(/</g, '\\u003c');

  const lines: string[] = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    ...(keywords ? [`<meta name="keywords" content="${escapeHtml(keywords)}" />`] : []),
    `<meta name="author" content="${escapeHtml(brandName)}" />`,
    `<meta name="application-name" content="${escapeHtml(brandName)}" />`,
    `<meta name="robots" content="${escapeHtml(robotsValue)}" />`,
    `<meta name="googlebot" content="${escapeHtml(robotsValue)}" />`,
    `<meta name="theme-color" content="#0F172A" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    ...(siteConfig.googleSiteVerification?.trim()
      ? [
          `<meta name="google-site-verification" content="${escapeHtml(
            siteConfig.googleSiteVerification.trim()
          )}" />`,
        ]
      : []),
    ...(siteConfig.bingSiteVerification?.trim()
      ? [
          `<meta name="msvalidate.01" content="${escapeHtml(
            siteConfig.bingSiteVerification.trim()
          )}" />`,
        ]
      : []),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(brandName)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(title)}" />`,
    `<script id="app-jsonld" type="application/ld+json">${structuredJson}</script>`,
    `<script id="d1-site-config" type="application/json">${siteConfigJson}</script>`,
  ];

  return `<!-- SEO_META_START -->\n    ${lines.join('\n    ')}\n    <!-- SEO_META_END -->`;
}

export function injectSeoIntoHtml(
  html: string,
  siteConfig: SiteConfig,
  origin: string,
  canonicalUrl: string
): string {
  const seoBlock = renderDynamicSeoHead(siteConfig, origin, canonicalUrl);
  const markerRe = /<!-- SEO_META_START -->[\s\S]*?<!-- SEO_META_END -->/;
  if (markerRe.test(html)) {
    return html.replace(markerRe, seoBlock);
  }
  return html.replace('</head>', `    ${seoBlock}\n  </head>`);
}

export function buildRobotsTxt(origin: string, siteConfig: SiteConfig): string {
  if (siteConfig.robotsIndex === false) {
    return ['User-agent: *', 'Disallow: /'].join('\n') + '\n';
  }
  return (
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n') + '\n'
  );
}

export function buildSitemapXml(
  origin: string,
  canonicalUrl: string,
  siteConfig: SiteConfig
): string {
  const lastmod = (siteConfig.updatedAt || new Date().toISOString()).slice(0, 10);
  const title = (siteConfig.seoTitle || siteConfig.appName || 'PostPulse').trim();
  const ogImageUrl = `${origin}/og-image.jpg`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${escapeXml(canonicalUrl)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
    <image:image>
      <image:loc>${escapeXml(ogImageUrl)}</image:loc>
      <image:title>${escapeXml(title)}</image:title>
    </image:image>
  </url>
</urlset>
`;
}

export function buildWebManifest(siteConfig: SiteConfig): Record<string, unknown> {
  const brandName = (siteConfig.appName || 'PostPulse').trim();
  const description = (siteConfig.seoDescription || siteConfig.heroSubtitle || '').trim();
  const icon = decodeSiteIconForResponse(siteConfig.siteIconDataUrl);

  return {
    name: siteConfig.seoTitle || `${brandName} — AI Content Research & Auto-Publishing`,
    short_name: brandName,
    description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F6F8FB',
    theme_color: '#0F172A',
    icons: [
      {
        src: '/api/site-icon',
        sizes: icon.contentType === 'image/svg+xml' ? 'any' : '192x192',
        type: icon.contentType,
      },
      {
        src: '/og-image.jpg',
        sizes: '1200x630',
        type: 'image/jpeg',
      },
    ],
  };
}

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
  const iconInfo = decodeSiteIconForResponse(siteConfig.siteIconDataUrl);
  const usePngLogo = !iconInfo.isCustom || iconInfo.contentType === 'image/png';
  const iconUrl = usePngLogo ? `${origin}/favicon-192x192.png` : `${origin}/api/site-icon`;

  const safeSupportEmail = (siteConfig.supportEmail || '').trim();
  const safeSupportUrl = normalizeHttpUrl(siteConfig.supportUrl);
  let hostname = 'postpulse.online';
  try {
    hostname = new URL(canonicalUrl).hostname || 'postpulse.online';
  } catch {
    hostname = 'postpulse.online';
  }
  const spacedBrand = brandName === 'PostPulse' ? 'Post Pulse' : null;
  const altNames = Array.from(
    new Set(
      [
        brandName,
        `${brandName} Online`,
        `${brandName.toLowerCase()} online`,
        ...(spacedBrand ? [spacedBrand, `${spacedBrand} Online`, `${spacedBrand} AI`] : []),
        hostname,
        `${brandName} AI`,
        `${brandName} Auto-Publisher`,
      ].filter(Boolean)
    )
  );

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

  const organizationNode: Record<string, unknown> = {
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: brandName,
    alternateName: altNames,
    url: canonicalUrl,
    logo: {
      '@type': 'ImageObject',
      url: iconUrl,
      ...(usePngLogo ? { width: 192, height: 192 } : {}),
    },
  };

  if (safeSupportEmail || safeSupportUrl) {
    organizationNode.contactPoint = {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      ...(safeSupportEmail ? { email: safeSupportEmail } : {}),
      ...(safeSupportUrl ? { url: safeSupportUrl } : {}),
    };
  }

  const graph: Array<Record<string, unknown>> = [
    organizationNode,
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: brandName,
      alternateName: altNames,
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
      alternateName: altNames,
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
    {
      '@type': 'BreadcrumbList',
      '@id': `${origin}/#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: brandName,
          item: canonicalUrl,
        },
      ],
    },
  ];

  const howToSteps = (siteConfig.workflowSteps ?? [])
    .filter((step) => step?.title?.trim() && step?.description?.trim())
    .map((step, idx) => ({
      '@type': 'HowToStep',
      position: idx + 1,
      name: step.title.trim(),
      text: step.description.trim(),
    }));

  if (howToSteps.length > 0) {
    graph.push({
      '@type': 'HowTo',
      '@id': `${origin}/#howto`,
      name: siteConfig.workflowHeading || `How ${brandName} Works`,
      description: seoDescription,
      step: howToSteps,
    });
  }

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
  const iconInfo = decodeSiteIconForResponse(siteConfig.siteIconDataUrl);
  const usePngIcons = !iconInfo.isCustom || iconInfo.contentType === 'image/png';
  const iconVersion = siteConfig.updatedAt ? `?v=${encodeURIComponent(siteConfig.updatedAt)}` : '';
  const iconHref = `${origin}/api/site-icon${iconVersion}`;
  const icon48Href = `${origin}/favicon-48x48.png${iconVersion}`;
  const icon192Href = `${origin}/favicon-192x192.png${iconVersion}`;
  const appleIconHref = usePngIcons ? `${origin}/apple-touch-icon.png${iconVersion}` : iconHref;
  const shortcutIconHref = `${origin}/favicon.ico${iconVersion}`;
  const ogLogoHref = usePngIcons ? `${origin}/favicon-192x192.png` : `${origin}/api/site-icon`;
  let domainHost = 'postpulse.online';
  try {
    domainHost = new URL(canonicalUrl).hostname || 'postpulse.online';
  } catch {
    domainHost = 'postpulse.online';
  }
  const robotsValue =
    siteConfig.robotsIndex === false
      ? 'noindex, nofollow'
      : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

  const structuredJson = JSON.stringify(
    buildStructuredDataObject(siteConfig, origin, canonicalUrl)
  ).replace(/</g, '\\u003c');
  const siteConfigJson = JSON.stringify(siteConfig).replace(/</g, '\\u003c');

  const faviconLinks = usePngIcons
    ? [
        ...(!iconInfo.isCustom
          ? [
              `<link id="app-favicon" rel="icon" type="image/svg+xml" sizes="any" href="${escapeHtml(iconHref)}" />`,
              `<link rel="icon" type="image/png" sizes="48x48" href="${escapeHtml(icon48Href)}" />`,
            ]
          : [
              `<link id="app-favicon" rel="icon" type="image/png" sizes="48x48" href="${escapeHtml(icon48Href)}" />`,
            ]),
        `<link rel="icon" type="image/png" sizes="192x192" href="${escapeHtml(icon192Href)}" />`,
        `<link rel="shortcut icon" type="image/x-icon" href="${escapeHtml(shortcutIconHref)}" />`,
        `<link id="app-apple-icon" rel="apple-touch-icon" sizes="180x180" href="${escapeHtml(appleIconHref)}" />`,
      ]
    : [
        `<link id="app-favicon" rel="icon" type="${escapeHtml(iconInfo.contentType)}"${iconInfo.contentType === 'image/svg+xml' ? ' sizes="any"' : ''} href="${escapeHtml(iconHref)}" />`,
        `<link rel="shortcut icon" href="${escapeHtml(shortcutIconHref)}" />`,
        `<link id="app-apple-icon" rel="apple-touch-icon" href="${escapeHtml(appleIconHref)}" />`,
      ];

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
    ...faviconLinks,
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
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(title)}" />`,
    `<meta property="og:logo" content="${escapeHtml(ogLogoHref)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:domain" content="${escapeHtml(domainHost)}" />`,
    `<meta name="twitter:url" content="${escapeHtml(canonicalUrl)}" />`,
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
      'Allow: /api/site-icon',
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
  const iconInfo = decodeSiteIconForResponse(siteConfig.siteIconDataUrl);
  const usePngIcon = !iconInfo.isCustom || iconInfo.contentType === 'image/png';
  const siteIconUrl = usePngIcon ? `${origin}/favicon-192x192.png` : `${origin}/api/site-icon`;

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
    <image:image>
      <image:loc>${escapeXml(siteIconUrl)}</image:loc>
      <image:title>${escapeXml(`${siteConfig.appName || 'PostPulse'} Logo`)}</image:title>
    </image:image>
  </url>
  <url>
    <loc>${escapeXml(`${origin}/privacy`)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>
  <url>
    <loc>${escapeXml(`${origin}/terms`)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
  <url>
    <loc>${escapeXml(`${origin}/support`)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
</urlset>
`;
}

export function buildLlmsTxt(
  origin: string,
  canonicalUrl: string,
  siteConfig: SiteConfig
): string {
  const brandName = (siteConfig.appName || 'PostPulse').trim();
  const description = (
    siteConfig.seoDescription ||
    siteConfig.heroSubtitle ||
    'AI content research and multi-platform auto-publishing workspace.'
  ).trim();
  const faqLines = (siteConfig.faqItems ?? [])
    .filter((f) => f?.question?.trim() && f?.answer?.trim())
    .map((f) => `- **${f.question.trim()}**: ${f.answer.trim()}`)
    .join('\n');

  return [
    `# ${brandName}${brandName === 'PostPulse' ? ' (PostPulse Online · Post Pulse)' : ''}`,
    '',
    `> ${description}`,
    '',
    `- Official Website: ${canonicalUrl}`,
    `- Sitemap: ${origin}/sitemap.xml`,
    `- Privacy Policy: ${origin}/privacy`,
    `- Terms & Conditions: ${origin}/terms`,
    `- Support: ${origin}/support`,
    '',
    '## Core Capabilities',
    '- Real-time Google Search Grounding with cited web sources',
    '- Structured AI content synthesis for SEO blog articles and platform-tailored social posts',
    '- Direct publishing across Blogger, WordPress, Instagram, Facebook, X, LinkedIn, Bluesky, Threads, Mastodon, and Telegram',
    '- Multi-account priority failover and 24-hour automated daily scheduling',
    ...(faqLines ? ['', '## Frequently Asked Questions', faqLines] : []),
    '',
  ].join('\n');
}

export function renderPublicLegalHtmlPage(params: {
  page: 'privacy' | 'terms' | 'support';
  siteConfig: SiteConfig;
  origin: string;
}): string {
  const { page, siteConfig, origin } = params;
  const brandName = (siteConfig.appName || 'PostPulse').trim();
  const pageTitle =
    page === 'privacy'
      ? siteConfig.privacyPolicyLabel || 'Privacy Policy'
      : page === 'terms'
        ? siteConfig.termsLabel || 'Terms & Conditions'
        : siteConfig.supportLabel || 'Support';
  const rawBody =
    page === 'privacy'
      ? siteConfig.privacyPolicyContent
      : page === 'terms'
        ? siteConfig.termsContent
        : siteConfig.supportContent;

  const pagePath = page === 'privacy' ? '/privacy' : page === 'terms' ? '/terms' : '/support';
  const canonical = `${origin}${pagePath}`;
  const fullTitle = `${pageTitle} — ${brandName}`;
  const description = (
    siteConfig.seoDescription ||
    `${pageTitle} for ${brandName}, including Google OAuth and Blogger API data handling practices.`
  ).trim();

  const paragraphs = (rawBody || '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n');
      if (lines.length > 1 && /^\d+\.\s/.test(lines[0])) {
        const heading = escapeHtml(lines[0]);
        const rest = escapeHtml(lines.slice(1).join('\n')).replace(/\n/g, '<br />');
        return `<section class="section"><h2>${heading}</h2><p>${rest}</p></section>`;
      }
      return `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`;
    })
    .join('\n      ');

  const safeSupportEmail = (siteConfig.supportEmail || '').trim();
  const safeSupportUrl = normalizeHttpUrl(siteConfig.supportUrl);
  const supportBlock =
    page === 'support' || page === 'privacy'
      ? `<div class="meta-box">
          ${safeSupportEmail ? `<div><strong>Contact Email:</strong> <a href="mailto:${escapeHtml(safeSupportEmail)}">${escapeHtml(safeSupportEmail)}</a></div>` : ''}
          ${safeSupportUrl ? `<div><strong>Support Channel:</strong> <a href="${escapeHtml(safeSupportUrl)}" rel="noopener noreferrer" target="_blank">${escapeHtml(safeSupportUrl)}</a></div>` : ''}
          ${siteConfig.supportHours ? `<div><strong>Availability:</strong> ${escapeHtml(siteConfig.supportHours)}</div>` : ''}
        </div>`
      : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(fullTitle)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    ${siteConfig.googleSiteVerification?.trim() ? `<meta name="google-site-verification" content="${escapeHtml(siteConfig.googleSiteVerification.trim())}" />` : ''}
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png" />
    <link rel="icon" href="/api/site-icon" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <style>
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "DM Sans", sans-serif;
        background: #f6f8fb;
        color: #0f172a;
        line-height: 1.65;
      }
      header {
        background: #ffffff;
        border-bottom: 1px solid #e2e8f0;
      }
      .wrap {
        max-width: 820px;
        margin: 0 auto;
        padding: 0 20px;
      }
      .nav {
        height: 64px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        text-decoration: none;
        color: #0f172a;
        font-weight: 700;
        font-size: 20px;
        line-height: 1;
      }
      .brand img {
        width: 36px;
        height: 36px;
        border-radius: 8px;
        object-fit: contain;
        display: block;
      }
      .back {
        font-size: 13px;
        font-weight: 600;
        color: #2563eb;
        text-decoration: none;
      }
      .back:hover { text-decoration: underline; }
      main {
        padding: 36px 0 56px;
      }
      .card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 28px 32px;
      }
      h1 {
        margin: 0 0 6px;
        font-size: 28px;
        line-height: 1.25;
      }
      .subtitle {
        margin: 0 0 24px;
        font-size: 13px;
        color: #64748b;
      }
      .section {
        margin-top: 22px;
      }
      h2 {
        margin: 0 0 8px;
        font-size: 16px;
        color: #0f172a;
      }
      p {
        margin: 0 0 14px;
        font-size: 14px;
        color: #334155;
      }
      .meta-box {
        margin-top: 24px;
        padding: 14px 16px;
        border-radius: 12px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        font-size: 13px;
        color: #334155;
        display: grid;
        gap: 6px;
      }
      .meta-box a { color: #2563eb; }
      footer {
        border-top: 1px solid #e2e8f0;
        background: #ffffff;
        padding: 20px 0;
        font-size: 12px;
        color: #64748b;
      }
      .footer-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      .footer-links {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
      }
      .footer-links a {
        color: #475569;
        text-decoration: none;
      }
      .footer-links a:hover {
        color: #0f172a;
        text-decoration: underline;
      }
      @media (max-width: 600px) {
        .card { padding: 20px; }
        h1 { font-size: 22px; }
      }
    </style>
  </head>
  <body>
    <header>
      <div class="wrap nav">
        <a href="/" class="brand">
          <img src="/api/site-icon" alt="${escapeHtml(brandName)} logo" />
          <span>${escapeHtml(brandName)}</span>
        </a>
        <a href="/" class="back">&larr; Back to Home</a>
      </div>
    </header>
    <main>
      <div class="wrap">
        <article class="card">
          <h1>${escapeHtml(pageTitle)}</h1>
          <p class="subtitle">${escapeHtml(brandName)} · Public Policy &amp; Transparency Notice</p>
          ${paragraphs}
          ${supportBlock}
        </article>
      </div>
    </main>
    <footer>
      <div class="wrap footer-row">
        <span>${escapeHtml(siteConfig.copyrightText || `© 2026 ${brandName}. All rights reserved.`)}</span>
        <nav class="footer-links" aria-label="Legal and support links">
          <a href="/">Home</a>
          <a href="/privacy">${escapeHtml(siteConfig.privacyPolicyLabel || 'Privacy Policy')}</a>
          <a href="/terms">${escapeHtml(siteConfig.termsLabel || 'Terms & Conditions')}</a>
          <a href="/support">${escapeHtml(siteConfig.supportLabel || 'Support')}</a>
        </nav>
      </div>
    </footer>
  </body>
</html>`;
}

export function buildWebManifest(siteConfig: SiteConfig): Record<string, unknown> {
  const brandName = (siteConfig.appName || 'PostPulse').trim();
  const description = (siteConfig.seoDescription || siteConfig.heroSubtitle || '').trim();
  const icon = decodeSiteIconForResponse(siteConfig.siteIconDataUrl);
  const usePngIcons = !icon.isCustom || icon.contentType === 'image/png';

  const icons = usePngIcons
    ? [
        {
          src: '/favicon-48x48.png',
          sizes: '48x48',
          type: 'image/png',
        },
        {
          src: '/favicon-192x192.png',
          sizes: '192x192',
          type: 'image/png',
        },
        ...(!icon.isCustom
          ? [
              {
                src: '/api/site-icon',
                sizes: 'any',
                type: 'image/svg+xml',
              },
            ]
          : []),
        {
          src: '/og-image.jpg',
          sizes: '1200x630',
          type: 'image/jpeg',
        },
      ]
    : [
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
      ];

  return {
    name: siteConfig.seoTitle || `${brandName} — PostPulse Online | AI Content Research & Auto-Publishing`,
    short_name: brandName,
    description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F6F8FB',
    theme_color: '#0F172A',
    icons,
  };
}

import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { handleAppRequest, loadSiteConfigLive } from './server/router.ts';
import { startSchedulerCron } from './server/scheduler.ts';
import { injectSeoIntoHtml, resolveSiteOrigin } from './server/seo.ts';
import { createDefaultSiteConfig, initDb } from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function asyncHandler(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<void> | void
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function toWebRequest(req: express.Request): Request {
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : req.protocol || 'http';
  const host =
    req.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.get('host') ||
    `localhost:${PORT}`;
  const fullUrl = `${proto}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else if (typeof value === 'string') {
      headers.set(key, value);
    }
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const rawBody =
    hasBody && Buffer.isBuffer(req.body) && req.body.length > 0
      ? new Uint8Array(req.body)
      : undefined;

  return new Request(fullUrl, {
    method,
    headers,
    body: rawBody,
  });
}

async function sendWebResponse(res: express.Response, webRes: Response): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const arrayBuf = await webRes.arrayBuffer();
  if (arrayBuf.byteLength === 0) {
    res.end();
  } else {
    res.send(Buffer.from(arrayBuf));
  }
}

async function startServer() {
  await initDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', express.raw({ type: '*/*', limit: '1mb' }));

  const workerBridgeMiddleware = asyncHandler(async (req, res, next) => {
    const webRequest = toWebRequest(req);
    const webResponse = await handleAppRequest(webRequest);
    if (!webResponse) {
      next();
      return;
    }
    await sendWebResponse(res, webResponse);
  });

  app.use('/api', workerBridgeMiddleware);
  app.get(
    [
      '/auth/blogger/start',
      '/auth/blogger/start/',
      '/auth/callback',
      '/auth/callback/',
      '/privacy',
      '/privacy/',
      '/privacy-policy',
      '/privacy-policy/',
      '/terms',
      '/terms/',
      '/support',
      '/support/',
      '/robots.txt',
      '/sitemap.xml',
      '/site.webmanifest',
      '/llms.txt',
      '/favicon.ico',
      '/favicon-48x48.png',
      '/favicon-192x192.png',
      '/apple-touch-icon.png',
    ],
    workerBridgeMiddleware
  );

  startSchedulerCron();

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (req.path.startsWith('/api')) {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? ((err as { status: number }).status)
          : 500;
      if (status >= 500) {
        console.error(`API error on ${req.method} ${req.path}:`, err);
      }
      const message =
        status >= 500
          ? 'Something went wrong on our end. Please try again shortly.'
          : err instanceof Error && err.message
            ? err.message
            : 'Invalid request.';
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/', asyncHandler(async (req, res) => {
      const siteConfig = await loadSiteConfigLive().catch((err) => {
        console.error('Failed to load site config from D1 for HTML SSR:', err);
        return createDefaultSiteConfig();
      });
      const { origin, canonicalUrl } = resolveSiteOrigin(req, siteConfig);
      const rawHtml = await fs.readFile(path.resolve(process.cwd(), 'index.html'), 'utf8');
      const withSeo = injectSeoIntoHtml(rawHtml, siteConfig, origin, canonicalUrl);
      const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(transformed);
    }));

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexHtml = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
    app.use(express.static(distDir, { index: false }));
    app.get('*', asyncHandler(async (req, res) => {
      const siteConfig = await loadSiteConfigLive().catch((err) => {
        console.error('Failed to load site config from D1 for HTML SSR:', err);
        return createDefaultSiteConfig();
      });
      const { origin, canonicalUrl } = resolveSiteOrigin(req, siteConfig);
      const withSeo = injectSeoIntoHtml(distIndexHtml, siteConfig, origin, canonicalUrl);
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(withSeo);
    }));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PostPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

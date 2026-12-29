import { runDueCustomPosts } from './server/customPosts.ts';
import {
  setD1Binding,
  syncWorkerEnv,
  type D1DatabaseBinding,
} from './server/d1.ts';
import { setCloudflareWorkerRuntime } from './server/env.ts';
import { handleAppRequest, loadSiteConfigLive } from './server/router.ts';
import { runDueSchedules } from './server/scheduler.ts';
import { injectSeoIntoHtml, resolveSiteOriginFromRequest } from './server/seo.ts';
import { runWorkflowReminderSweep } from './server/smmExtended.ts';
import { createDefaultSiteConfig } from './server/store.ts';

interface AssetsFetcher {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

interface WorkerScheduledController {
  cron: string;
  scheduledTime: number;
  noRetry?(): void;
}

export interface WorkerEnv {
  DB?: D1DatabaseBinding;
  ASSETS?: AssetsFetcher;
  [key: string]: unknown;
}

function isLikelyD1Binding(value: unknown): value is D1DatabaseBinding {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  // Cloudflare Fetcher / RpcStub proxies (such as env.ASSETS) return a function Proxy
  // for every arbitrary property lookup. A genuine D1Database returns undefined here.
  if (typeof record.__postpulseRpcProbe__ === 'function') {
    return false;
  }
  return typeof record.prepare === 'function';
}

function detectAndBindEnvironment(env: WorkerEnv): void {
  setCloudflareWorkerRuntime(true);
  syncWorkerEnv(env);

  // Primary standard binding name: DB
  if (
    typeof env.DB === 'object' &&
    env.DB !== null &&
    typeof (env.DB as { prepare?: unknown }).prepare === 'function'
  ) {
    setD1Binding(env.DB, 'DB');
    return;
  }

  // Fallback for custom D1 binding names, explicitly excluding ASSETS & RPC stubs
  for (const [key, value] of Object.entries(env)) {
    if (key === 'ASSETS') continue;
    if (isLikelyD1Binding(value)) {
      setD1Binding(value, key);
      return;
    }
  }

  setD1Binding(null);
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<Response> {
    detectAndBindEnvironment(env);

    const apiOrSeoResponse = await handleAppRequest(request, {
      waitUntil: (promise) => ctx.waitUntil(promise),
    });
    if (apiOrSeoResponse) {
      return apiOrSeoResponse;
    }

    if (!env.ASSETS) {
      return new Response('Static assets binding (ASSETS) is not configured.', { status: 500 });
    }

    const url = new URL(request.url);
    let assetResponse = await env.ASSETS.fetch(request);

    if (
      assetResponse.status === 404 &&
      request.method.toUpperCase() === 'GET' &&
      !url.pathname.includes('.')
    ) {
      const indexUrl = new URL('/index.html', url.origin);
      assetResponse = await env.ASSETS.fetch(new Request(indexUrl.toString(), { method: 'GET' }));
    }

    const contentType = assetResponse.headers.get('content-type') || '';
    if (request.method.toUpperCase() === 'GET' && contentType.includes('text/html')) {
      const rawHtml = await assetResponse.text();
      const siteConfig = await loadSiteConfigLive().catch(() => createDefaultSiteConfig());
      const { origin, canonicalUrl } = resolveSiteOriginFromRequest(request, siteConfig);
      const withSeo = injectSeoIntoHtml(rawHtml, siteConfig, origin, canonicalUrl);

      return new Response(withSeo, {
        status: assetResponse.status,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    return assetResponse;
  },

  async scheduled(
    _controller: WorkerScheduledController,
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<void> {
    detectAndBindEnvironment(env);
    ctx.waitUntil(
      Promise.allSettled([
        runDueSchedules().catch((err) => {
          console.error('Cloudflare Worker cron runDueSchedules failed:', err);
        }),
        runDueCustomPosts().catch((err) => {
          console.error('Cloudflare Worker cron runDueCustomPosts failed:', err);
        }),
        runWorkflowReminderSweep().catch((err) => {
          console.error('Cloudflare Worker cron runWorkflowReminderSweep failed:', err);
        }),
      ])
    );
  },
};

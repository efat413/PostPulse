import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

function CopyBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted
    }
  }

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">{title}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-800 overflow-x-auto leading-relaxed bg-slate-950/2">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function AdminDeploySection() {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
        <h3 className="text-base font-semibold text-slate-900">
          Publishing via GitHub &amp; Cloudflare
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          Your frontend builds into <span className="font-mono">dist/</span> via{' '}
          <span className="font-mono">npm run build</span>, while the backend runs on Node.js
          Express (<span className="font-mono">server.ts</span>). Configure multiple Google Gemini
          API keys in Cloudflare Secrets so requests automatically fail over if any key hits quota.
        </p>
      </div>

      <CopyBlock
        title="01. Push Project to GitHub"
        code={`git init
git add .
git commit -m "Initial SaaS build"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main`}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h4 className="text-sm font-semibold text-slate-900">
          02. Connect GitHub to Cloudflare Pages
        </h4>
        <dl className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs border-t border-slate-200 pt-4">
          <div>
            <dt className="text-slate-500">Framework preset</dt>
            <dd className="mt-1 font-mono text-slate-900">Vite</dd>
          </div>
          <div>
            <dt className="text-slate-500">Build command</dt>
            <dd className="mt-1 font-mono text-slate-900">npm run build</dd>
          </div>
          <div>
            <dt className="text-slate-500">Build output</dt>
            <dd className="mt-1 font-mono text-slate-900">dist</dd>
          </div>
          <div>
            <dt className="text-slate-500">Node.js runtime</dt>
            <dd className="mt-1 font-mono text-slate-900">NODE_VERSION = 22</dd>
          </div>
        </dl>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">
          03. Cloudflare Secrets &amp; Multi-Key Failover Pool
        </h4>
        <p className="text-xs text-slate-600 leading-relaxed">
          Configure these environment secrets inside Cloudflare Settings → Variables and Secrets.
          Add <span className="font-mono">GEMINI_API_KEY</span> along with any number of backup keys (
          <span className="font-mono">GEMINI_API_KEY_2</span>,{' '}
          <span className="font-mono">GEMINI_API_KEY_3</span>, ...{' '}
          <span className="font-mono">GEMINI_API_KEY_N</span> or comma-separated{' '}
          <span className="font-mono">GEMINI_API_KEYS</span>).
        </p>
        <div className="grid sm:grid-cols-2 gap-2.5 pt-2 text-xs font-mono text-slate-800">
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            GEMINI_API_KEY (Primary Google AI key)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            GEMINI_API_KEY_2..N or GEMINI_API_KEYS (Failover pool)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            ADMIN_EMAIL &amp; ADMIN_PASSCODE (Admin role sign-in)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            ENCRYPTION_KEY (32+ char server secret)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            SESSION_SECRET (32+ char HMAC secret)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            CRON_SECRET (Bearer token for POST /api/cron/run)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg sm:col-span-2">
            PEXELS_API_KEY / PIXABAY_API_KEY (Optional free stock photos; Wikimedia &amp; Openverse run with zero key)
          </div>
        </div>
      </div>

      <CopyBlock
        title="Optional wrangler.jsonc template for Cloudflare Workers + Cron Triggers"
        code={`{
  "name": "dispatchpulse",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./dist"
  },
  "triggers": {
    "crons": ["*/15 * * * *"]
  }
}`}
      />
    </div>
  );
}

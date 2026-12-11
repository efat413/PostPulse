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
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white min-w-0">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700 break-words">{title}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-200 rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-slate-800 overflow-x-auto max-w-full leading-relaxed bg-slate-950/2">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function AdminDeploySection() {
  return (
    <div className="space-y-6 min-w-0">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-2.5">
        <h3 className="text-base font-semibold text-slate-900">
          Publishing via GitHub, Cloudflare Workers &amp; Cloudflare D1
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed break-words">
          The project includes a full-stack Cloudflare Worker entrypoint (
          <span className="font-mono">worker.ts</span>) and{' '}
          <span className="font-mono">wrangler.jsonc</span> with{' '}
          <span className="font-mono">nodejs_compat</span>, static assets from{' '}
          <span className="font-mono">dist/</span>, and Cron Triggers. Because{' '}
          <span className="font-mono">main</span> points to <span className="font-mono">worker.ts</span>,
          Cloudflare unlocks <strong className="text-slate-900">Variables &amp; Secrets</strong> and{' '}
          <strong className="text-slate-900">D1 Bindings</strong> automatically.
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

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h4 className="text-sm font-semibold text-slate-900">
          02. Connect GitHub to Cloudflare Workers Builds
        </h4>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs border-t border-slate-200 pt-4">
          <div className="min-w-0">
            <dt className="text-slate-500">Build command</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">npm run build</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Deploy command</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">npx wrangler deploy</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Worker entry</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">worker.ts</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Assets output</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">dist</dd>
          </div>
        </dl>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">
          03. Cloudflare D1 Binding, Secrets &amp; Failover Pool
        </h4>
        <p className="text-xs text-slate-600 leading-relaxed break-words">
          In your Cloudflare Worker → <strong className="text-slate-800">Settings → Bindings</strong>,
          add a <strong className="text-slate-800">D1 Database</strong> binding named{' '}
          <span className="font-mono font-semibold text-slate-900">DB</span> (or set the HTTP SQL API
          variables below), then add your API keys under{' '}
          <strong className="text-slate-800">Settings → Variables and Secrets</strong>.
        </p>
        <div className="grid sm:grid-cols-2 gap-2.5 pt-2 text-xs font-mono text-slate-800">
          <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg break-words">
            D1 Binding: DB (Recommended native Cloudflare Worker D1 binding)
          </div>
          <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg break-words">
            Or D1 HTTP API: CLOUDFLARE_ACCOUNT_ID · CLOUDFLARE_API_TOKEN · CLOUDFLARE_D1_DATABASE_NAME
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            ADMIN_EMAIL &amp; ADMIN_PASSCODE (Admin role sign-in)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            GEMINI_API_KEY (Primary Google AI key)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            GEMINI_API_KEY_2..N or GEMINI_API_KEYS (Failover pool)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            PIXABAY_API_KEY / PEXELS_API_KEY (Optional stock photo API keys)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            GOOGLE_CLIENT_ID &amp; GOOGLE_CLIENT_SECRET (Optional Blogger OAuth)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            ENCRYPTION_KEY (32+ char server secret)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            SESSION_SECRET (32+ char HMAC secret) &amp; CRON_SECRET
          </div>
        </div>
      </div>

      <CopyBlock
        title="Included wrangler.jsonc (with main Worker entrypoint &amp; Cron Triggers)"
        code={`{
  "name": "postpulse",
  "main": "worker.ts",
  "compatibility_date": "2025-05-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": true
  },
  "triggers": {
    "crons": ["*/5 * * * *"]
  }
}`}
      />
    </div>
  );
}

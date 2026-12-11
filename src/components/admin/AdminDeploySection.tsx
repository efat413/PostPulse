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
          Publishing via GitHub, Cloudflare &amp; Cloudflare D1
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed break-words">
          Your frontend builds into <span className="font-mono">dist/</span> via{' '}
          <span className="font-mono">npm run build</span>, while the backend persists all users,
          admin credentials, social connections, posts, schedules, logs, and site settings
          exclusively in <strong className="text-slate-900">Cloudflare D1</strong>. Add your D1
          database name and Cloudflare credentials in Environment Secrets to connect automatically.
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
          02. Connect GitHub to Cloudflare
        </h4>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs border-t border-slate-200 pt-4">
          <div className="min-w-0">
            <dt className="text-slate-500">Framework preset</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">Vite</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Build command</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">npm run build</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Build output</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">dist</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-slate-500">Node.js runtime</dt>
            <dd className="mt-1 font-mono text-slate-900 break-words">NODE_VERSION = 22</dd>
          </div>
        </dl>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3">
        <h4 className="text-sm font-semibold text-slate-900">
          03. Cloudflare D1 Secrets &amp; Multi-Key Failover Pool
        </h4>
        <p className="text-xs text-slate-600 leading-relaxed break-words">
          Configure these variables inside Cloudflare Settings → Variables and Secrets. Set{' '}
          <span className="font-mono break-all">CLOUDFLARE_D1_DATABASE_NAME</span> to your D1
          database name; the server resolves its UUID (or creates it if needed) and automatically
          creates all required SQL tables on startup.
        </p>
        <div className="grid sm:grid-cols-2 gap-2.5 pt-2 text-xs font-mono text-slate-800">
          <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg break-words">
            CLOUDFLARE_D1_DATABASE_NAME (Your Cloudflare D1 database name, e.g. postpulse-db)
          </div>
          <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-lg break-words">
            CLOUDFLARE_ACCOUNT_ID &amp; CLOUDFLARE_API_TOKEN (D1 Read/Write API token)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            CLOUDFLARE_D1_DATABASE_ID (Optional explicit D1 UUID override)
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
            ENCRYPTION_KEY (32+ char server secret)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg break-words">
            SESSION_SECRET (32+ char HMAC secret)
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg sm:col-span-2 break-words">
            CRON_SECRET · PEXELS_API_KEY / PIXABAY_API_KEY (Optional cron protection &amp; free stock photos)
          </div>
        </div>
      </div>

      <CopyBlock
        title="Optional wrangler.jsonc template with Cloudflare D1 Binding &amp; Cron Triggers"
        code={`{
  "name": "postpulse",
  "compatibility_date": "2026-12-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./dist"
  },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "<YOUR_CLOUDFLARE_D1_DATABASE_NAME>",
      "database_id": "<YOUR_CLOUDFLARE_D1_DATABASE_ID>"
    }
  ],
  "triggers": {
    "crons": ["*/15 * * * *"]
  }
}`}
      />
    </div>
  );
}

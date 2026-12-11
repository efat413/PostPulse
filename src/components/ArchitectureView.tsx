export function ArchitectureView() {
  const schemaRows = [
    {
      table: 'users',
      scope: 'id (usr_*), email (UNIQUE)',
      fields: 'email, display_name, role, approval_status, password_hash (scrypt), created_at',
    },
    {
      table: 'admin_credentials',
      scope: "id ('primary')",
      fields: 'email, password_hash (scrypt), updated_at',
    },
    {
      table: 'connections',
      scope: 'id (conn_*), user_id (FK)',
      fields:
        'platform, account_label, priority, enabled, encrypted_credentials_json (AES-256-GCM), masked_hint, metadata_json, updated_at',
    },
    {
      table: 'posts',
      scope: 'id, user_id (FK)',
      fields:
        'topic, niche, status, source_mode, sources_json, content_json (seoTitle, bloggerArticleText, instagramCaption, blueskyPost, facebookPost, xPost, linkedinPost, threadsPost), publish_results_json, created_at, updated_at',
    },
    {
      table: 'schedules',
      scope: 'id, user_id (FK)',
      fields:
        'name, niche, custom_keywords, custom_instruction, posts_per_day, target_platforms_json, publish_blog_first, auto_attach_free_image, active, next_run_at, recent_topics_json, total_runs',
    },
    {
      table: 'site_config',
      scope: "id ('default') singleton",
      fields:
        'config_json (appName, nav labels, hero copy, featureCards[], workflowSteps[], footerTagline, copyrightText, privacyPolicy, terms, siteIconDataUrl, niches[]), updated_at',
    },
    {
      table: 'logs',
      scope: 'id, user_id (FK)',
      fields:
        'type (research|publish|scheduler|failover|rate_limit), platform, status, message, http_status, rate_limit_remaining, created_at',
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl min-w-0">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          System Architecture &amp; Cloudflare D1 Persistence
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed break-words">
          Each authenticated user workspace is isolated behind server-signed bearer sessions,
          while external publishing credentials are encrypted at rest and persisted exclusively in{' '}
          <strong className="text-slate-900">Cloudflare D1</strong>. Gemini Search Grounding calls
          (with sequential environment key failover) and outbound dispatches across all 10
          social/blog APIs execute exclusively on the server.
        </p>

        <div className="grid md:grid-cols-3 gap-4 pt-2">
          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5 min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              1. Multi-Key Gemini Grounding
            </div>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              Stage 1 invokes <span className="font-mono">gemini-4-hydrogen</span> with{' '}
              <span className="font-mono">googleSearch</span> tools across configured secret slots
              (<span className="font-mono">GEMINI_API_KEY</span>,{' '}
              <span className="font-mono">GEMINI_API_KEY_2</span>...) and fails over sequentially
              if a key hits quota or rate limits.
            </p>
          </div>

          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5 min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              2. Multi-Account Failover Pool
            </div>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              Users can store multiple priority-ordered accounts per platform (Instagram, Blogger,
              Bluesky, Facebook, X, LinkedIn, Threads, Mastodon, Telegram, WordPress) protected at
              rest. When primary account #1 fails, dispatch automatically tries #2.
            </p>
          </div>

          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5 min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              3. Cloudflare D1 &amp; 24-Hour Cron
            </div>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              All member accounts, admin credentials, CMS copy, posts, schedules, and activity logs
              are stored in Cloudflare D1 via parameterized SQL queries, with a 60-second background
              scheduler evaluating due rules.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Cloudflare D1 Database Schema &amp; Tables
        </h3>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden text-xs">
          {schemaRows.map((row) => (
            <div key={row.table} className="p-3.5 space-y-1.5 bg-white">
              <div className="font-mono font-semibold text-slate-900">{row.table}</div>
              <div className="font-mono text-slate-500 break-words">{row.scope}</div>
              <div className="font-mono text-slate-700 break-words leading-relaxed">
                {row.fields}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-3 font-medium">Table</th>
                <th className="py-2.5 px-3 font-medium">Primary Key &amp; Scope</th>
                <th className="py-2.5 px-3 font-medium">Stored Columns</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              {schemaRows.map((row) => (
                <tr key={row.table}>
                  <td className="py-2.5 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {row.table}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{row.scope}</td>
                  <td className="py-2.5 px-3 font-mono break-words">{row.fields}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Core Backend API Endpoints</h3>
        <div className="grid sm:grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
            <div className="font-semibold text-slate-900 break-all">POST /api/generate</div>
            <div className="text-slate-600 mt-1 break-words">
              Runs multi-key Gemini Google Search Grounding + structured JSON synthesis for all
              platforms.
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
            <div className="font-semibold text-slate-900 break-all">POST /api/posts/:id/publish</div>
            <div className="text-slate-600 mt-1 break-words">
              Decrypts priority-ordered user accounts and dispatches across 10 networks with
              automatic failover.
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
            <div className="font-semibold text-slate-900 break-all">POST / PUT /api/connections</div>
            <div className="text-slate-600 mt-1 break-words">
              Adds or updates priority-ordered platform OAuth tokens or app passwords encrypted at
              rest in D1.
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg min-w-0">
            <div className="font-semibold text-slate-900 break-all">PUT /api/admin/site-config</div>
            <div className="text-slate-600 mt-1 break-words">
              Updates live frontend/backend text, navigation labels, feature cards, and niches in
              D1 (Admin auth).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

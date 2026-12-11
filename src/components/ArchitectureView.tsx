export function ArchitectureView() {
  return (
    <div className="space-y-6 max-w-5xl">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          System Architecture &amp; Multi-Account Failover Pipeline
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Each authenticated user workspace is isolated behind server-signed bearer sessions,
          while external publishing credentials are encrypted at rest on the server. Gemini
          Search Grounding calls (with sequential environment key failover) and outbound dispatches
          across all 10 social/blog APIs execute exclusively on the server.
        </p>

        <div className="grid md:grid-cols-3 gap-4 pt-2">
          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="text-xs font-semibold text-slate-900">
              1. Multi-Key Gemini Grounding
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Stage 1 invokes <span className="font-mono">gemini-4-hydrogen</span> with{' '}
              <span className="font-mono">googleSearch</span> tools across configured secret slots
              (<span className="font-mono">GEMINI_API_KEY</span>,{' '}
              <span className="font-mono">GEMINI_API_KEY_2</span>...) and fails over sequentially
              if a key hits quota or rate limits.
            </p>
          </div>

          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="text-xs font-semibold text-slate-900">
              2. Multi-Account Failover Pool
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Users can store multiple priority-ordered accounts per platform (Instagram, Blogger,
              Bluesky, Facebook, X, LinkedIn, Threads, Mastodon, Telegram, WordPress) protected at
              rest. When primary account #1 fails, dispatch automatically tries #2.
            </p>
          </div>

          <div className="p-4 border border-slate-200 rounded-lg space-y-1.5">
            <div className="text-xs font-semibold text-slate-900">
              3. Dynamic CMS &amp; 24-Hour Cron
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              A 60-second background scheduler evaluates due rules while avoiding recent topics.
              Administrators can customize frontend headings, navigation labels, and niches live
              from the Admin Backend Console.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Database Schema &amp; Collections</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-3 font-medium">Collection</th>
                <th className="py-2.5 px-3 font-medium">Primary Key &amp; Scope</th>
                <th className="py-2.5 px-3 font-medium">Stored Fields</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              <tr>
                <td className="py-2.5 px-3 font-mono font-medium text-slate-900">users</td>
                <td className="py-2.5 px-3 font-mono">id (usr_*)</td>
                <td className="py-2.5 px-3 font-mono">
                  email, displayName, passwordHash (scrypt), createdAt
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono font-medium text-slate-900">connections</td>
                <td className="py-2.5 px-3 font-mono">id (conn_*), userId</td>
                <td className="py-2.5 px-3 font-mono">
                  platform, accountLabel, priority, enabled, encryptedCredentials (iv, tag, ciphertext), maskedHint
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono font-medium text-slate-900">posts</td>
                <td className="py-2.5 px-3 font-mono">id, userId</td>
                <td className="py-2.5 px-3 font-mono">
                  topic, niche, status, sourceMode, sources[], content&#123;seoTitle,
                  bloggerArticleText, instagramCaption, blueskyPost, facebookPost, xPost, linkedinPost, threadsPost&#125;,
                  publishResults[]
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono font-medium text-slate-900">schedules</td>
                <td className="py-2.5 px-3 font-mono">id, userId</td>
                <td className="py-2.5 px-3 font-mono">
                  name, niche, customKeywords, postsPerDay, targetPlatforms[], active, nextRunAt,
                  recentTopics[]
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono font-medium text-slate-900">siteConfig</td>
                <td className="py-2.5 px-3 font-mono">singleton (Admin CMS)</td>
                <td className="py-2.5 px-3 font-mono">
                  appName, nav labels, hero copy, featureCards[], workflowSteps[], footerTagline, niches[]
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-mono font-medium text-slate-900">logs</td>
                <td className="py-2.5 px-3 font-mono">id, userId</td>
                <td className="py-2.5 px-3 font-mono">
                  type (research|publish|scheduler|failover|rate_limit), platform, status, message, httpStatus
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Core Backend API Endpoints</h3>
        <div className="grid sm:grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900">POST /api/generate</div>
            <div className="text-slate-600 mt-1">
              Runs multi-key Gemini Google Search Grounding + structured JSON synthesis for all platforms.
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900">POST /api/posts/:id/publish</div>
            <div className="text-slate-600 mt-1">
              Decrypts priority-ordered user accounts and dispatches across 10 networks with automatic failover.
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900">POST / PUT /api/connections</div>
            <div className="text-slate-600 mt-1">
              Adds or updates priority-ordered platform OAuth tokens or app passwords encrypted at rest.
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900">PUT /api/admin/site-config</div>
            <div className="text-slate-600 mt-1">
              Updates live frontend/backend text, navigation labels, feature cards, and niches (Admin auth).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

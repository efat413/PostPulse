import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

type BotTaskMode = 'research' | 'compose' | 'dispatch';

const MODE_LABELS: Record<BotTaskMode, { label: string; title: string; subtitle: string }> = {
  research: {
    label: 'Research',
    title: 'Autonomous AI Agent · Live Grounding',
    subtitle: 'Scanning web news sources and verifying live citations.',
  },
  compose: {
    label: 'Compose',
    title: 'Autonomous AI Agent · Multi-Format Drafting',
    subtitle: 'Writing SEO articles, social posts, threads, and visual prompts.',
  },
  dispatch: {
    label: 'Dispatch',
    title: 'Autonomous AI Agent · Auto-Publishing',
    subtitle: 'Routing approved posts across 10 connected channels.',
  },
};

export function HeroAutomationVisual() {
  const [mode, setMode] = useState<BotTaskMode>('compose');
  const prefersReducedMotion = useReducedMotion();
  const activeCopy = MODE_LABELS[mode];

  const glideDuration = mode === 'dispatch' ? 4.8 : mode === 'compose' ? 6.2 : 7.4;
  const armSpeed = mode === 'compose' ? 2.2 : mode === 'dispatch' ? 2.8 : 3.4;

  return (
    <div className="h-full rounded-2xl overflow-hidden border border-slate-800 bg-gradient-to-br from-[#080E1C] via-[#0F172A] to-[#132142] shadow-xl shadow-slate-900/15 flex flex-col justify-between min-w-0">
      {/* Futuristic Animated AI Bot Viewport */}
      <div className="relative flex-1 min-h-[240px] sm:min-h-[340px] flex items-center justify-center overflow-hidden">
        <svg
          viewBox="0 0 640 440"
          className="w-full h-auto max-h-[420px] select-none"
          role="img"
          aria-label="Futuristic animated AI robot assistant moving and working on a holographic publishing console"
        >
          <defs>
            <radialGradient id="botStudioGlow" cx="50%" cy="46%" r="52%">
              <stop offset="0%" stopColor="#2563EB" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#4F46E5" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="thrusterGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
              <stop offset="60%" stopColor="#2563EB" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="botBodyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="65%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
            <linearGradient id="botHeadGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E2E8F0" />
            </linearGradient>
            <linearGradient id="visorGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#020617" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
            <linearGradient id="holoGlassGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient id="deskBeamGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.1" />
              <stop offset="50%" stopColor="#60A5FA" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0.15" />
            </linearGradient>
          </defs>

          {/* Ambient Futuristic Glow */}
          <ellipse cx="320" cy="205" rx="250" ry="185" fill="url(#botStudioGlow)" />

          {/* Perspective Architectural Grid Floor */}
          <g stroke="#1E40AF" strokeOpacity="0.28" strokeWidth="1">
            <line x1="60" y1="392" x2="580" y2="392" />
            <line x1="110" y1="366" x2="530" y2="366" />
            <line x1="160" y1="342" x2="480" y2="342" />
            <line x1="205" y1="322" x2="435" y2="322" />
            <line x1="320" y1="322" x2="320" y2="425" />
            <line x1="255" y1="322" x2="165" y2="425" />
            <line x1="385" y1="322" x2="475" y2="425" />
            <line x1="205" y1="322" x2="70" y2="420" />
            <line x1="435" y1="322" x2="570" y2="420" />
          </g>

          {/* Left Holographic Research Panel */}
          <motion.g
            animate={prefersReducedMotion ? undefined : { y: [0, -7, 0] }}
            transition={{ repeat: Infinity, duration: 5.2, ease: 'easeInOut' }}
          >
            <rect
              x="44"
              y="98"
              width="138"
              height="108"
              rx="14"
              fill="url(#holoGlassGrad)"
              stroke="#38BDF8"
              strokeOpacity="0.38"
              strokeWidth="1.2"
            />
            <circle cx="62" cy="118" r="5" fill="#38BDF8" fillOpacity="0.85" />
            <rect x="74" y="114" width="68" height="7" rx="3.5" fill="#93C5FD" fillOpacity="0.65" />
            <motion.rect
              x="58"
              y="136"
              width="106"
              height="7"
              rx="3.5"
              fill="#E0F2FE"
              fillOpacity="0.7"
              animate={prefersReducedMotion ? undefined : { scaleX: [0.45, 1, 0.72, 1] }}
              transition={{ repeat: Infinity, duration: 3.2, ease: 'easeInOut' }}
            />
            <motion.rect
              x="58"
              y="152"
              width="86"
              height="7"
              rx="3.5"
              fill="#BAE6FD"
              fillOpacity="0.55"
              animate={prefersReducedMotion ? undefined : { scaleX: [0.8, 0.5, 0.95, 0.8] }}
              transition={{ repeat: Infinity, duration: 3.8, ease: 'easeInOut' }}
            />
            <motion.rect
              x="58"
              y="168"
              width="96"
              height="7"
              rx="3.5"
              fill="#2DD4BF"
              fillOpacity="0.6"
              animate={prefersReducedMotion ? undefined : { scaleX: [0.6, 1, 0.55, 0.6] }}
              transition={{ repeat: Infinity, duration: 2.9, ease: 'easeInOut' }}
            />
            <rect x="58" y="185" width="52" height="8" rx="4" fill="#38BDF8" fillOpacity="0.35" />
          </motion.g>

          {/* Right Holographic Multi-Channel Dispatch Panel (All 10 Channels) */}
          <motion.g
            animate={prefersReducedMotion ? undefined : { y: [0, 7, 0] }}
            transition={{ repeat: Infinity, duration: 5.6, ease: 'easeInOut' }}
          >
            <rect
              x="434"
              y="72"
              width="180"
              height="168"
              rx="14"
              fill="url(#holoGlassGrad)"
              stroke="#60A5FA"
              strokeOpacity="0.38"
              strokeWidth="1.2"
            />
            <text
              x="448"
              y="93"
              fill="#BAE6FD"
              fontSize="9.5"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
            >
              LIVE DISPATCH · 10
            </text>
            {[
              { col: 0, row: 0, label: 'Blogger', color: '#F59E0B', delay: 0 },
              { col: 1, row: 0, label: 'WordPress', color: '#38BDF8', delay: 0.2 },
              { col: 0, row: 1, label: 'Instagram', color: '#EC4899', delay: 0.4 },
              { col: 1, row: 1, label: 'Facebook', color: '#3B82F6', delay: 0.6 },
              { col: 0, row: 2, label: 'X', color: '#E2E8F0', delay: 0.8 },
              { col: 1, row: 2, label: 'LinkedIn', color: '#0EA5E9', delay: 1.0 },
              { col: 0, row: 3, label: 'Bluesky', color: '#60A5FA', delay: 1.2 },
              { col: 1, row: 3, label: 'Threads', color: '#A78BFA', delay: 1.4 },
              { col: 0, row: 4, label: 'Mastodon', color: '#818CF8', delay: 1.6 },
              { col: 1, row: 4, label: 'Telegram', color: '#2DD4BF', delay: 1.8 },
            ].map((item) => {
              const x = 445 + item.col * 82;
              const y = 104 + item.row * 25;
              return (
                <g key={item.label}>
                  <rect
                    x={x}
                    y={y}
                    width="76"
                    height="20"
                    rx="6"
                    fill="#0F172A"
                    fillOpacity="0.6"
                    stroke="#38BDF8"
                    strokeOpacity="0.22"
                  />
                  <motion.circle
                    cx={x + 10}
                    cy={y + 10}
                    r="2.7"
                    fill={item.color}
                    animate={prefersReducedMotion ? undefined : { opacity: [0.4, 1, 0.4] }}
                    transition={{ repeat: Infinity, duration: 2, delay: item.delay }}
                  />
                  <text
                    x={x + 18}
                    y={y + 13}
                    fill="#E2E8F0"
                    fontSize="8.5"
                    fontWeight="500"
                    fontFamily="ui-sans-serif, system-ui, sans-serif"
                  >
                    {item.label}
                  </text>
                </g>
              );
            })}
          </motion.g>

          {/* Animated Signal Arcs Between Panels & Bot */}
          <g fill="none" strokeWidth="1.6">
            <path d="M 182 150 C 225 148, 232 178, 268 188" stroke="#38BDF8" strokeOpacity="0.22" />
            <path d="M 372 188 C 402 180, 412 154, 434 154" stroke="#2DD4BF" strokeOpacity="0.22" />
            {!prefersReducedMotion && (
              <>
                <motion.path
                  d="M 182 150 C 225 148, 232 178, 268 188"
                  stroke="#38BDF8"
                  strokeDasharray="8 16"
                  animate={{ strokeDashoffset: [-48, 0] }}
                  transition={{ repeat: Infinity, duration: 2.2, ease: 'linear' }}
                />
                <motion.path
                  d="M 372 188 C 402 180, 412 154, 434 154"
                  stroke="#2DD4BF"
                  strokeDasharray="8 16"
                  animate={{ strokeDashoffset: [0, -48] }}
                  transition={{ repeat: Infinity, duration: 2.2, ease: 'linear' }}
                />
              </>
            )}
          </g>

          {/* Articulated Moving AI Robot */}
          <motion.g
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    x: [-26, 26, -26],
                    y: [0, -9, 0],
                  }
            }
            transition={{
              x: { repeat: Infinity, duration: glideDuration, ease: 'easeInOut' },
              y: { repeat: Infinity, duration: 3.1, ease: 'easeInOut' },
            }}
          >
            {/* Hover Shadow / Thruster Pool */}
            <motion.ellipse
              cx="320"
              cy="334"
              rx="48"
              ry="11"
              fill="url(#thrusterGlow)"
              animate={
                prefersReducedMotion
                  ? undefined
                  : { scaleX: [0.85, 1.12, 0.85], opacity: [0.6, 0.95, 0.6] }
              }
              transition={{ repeat: Infinity, duration: 3.1, ease: 'easeInOut' }}
            />

            {/* Lower Hover Thruster Pod */}
            <path d="M 294 276 L 346 276 L 336 300 L 304 300 Z" fill="#1E293B" stroke="#475569" />
            <ellipse cx="320" cy="302" rx="15" ry="5" fill="#38BDF8" fillOpacity="0.85" />

            {/* Left Articulated Arm (Shoulder -> Upper Arm -> Forearm -> Hand) */}
            <g transform="translate(262, 186)">
              <motion.g
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [-14, 18, -10, 14, -14] }
                }
                transition={{ repeat: Infinity, duration: armSpeed, ease: 'easeInOut' }}
              >
                {/* Shoulder joint */}
                <circle cx="0" cy="0" r="10" fill="#1E293B" stroke="#60A5FA" strokeWidth="1.5" />
                {/* Upper arm */}
                <rect x="-8" y="4" width="16" height="44" rx="8" fill="url(#botBodyGrad)" />
                {/* Elbow + Forearm */}
                <g transform="translate(0, 48)">
                  <motion.g
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : { rotate: [-28, -58, -22, -48, -28] }
                    }
                    transition={{
                      repeat: Infinity,
                      duration: armSpeed * 0.75,
                      ease: 'easeInOut',
                    }}
                  >
                    <circle cx="0" cy="0" r="7.5" fill="#334155" stroke="#38BDF8" strokeWidth="1.3" />
                    <rect x="-6.5" y="2" width="13" height="38" rx="6.5" fill="#E2E8F0" />
                    {/* Robotic Hand / Stylus */}
                    <circle cx="0" cy="43" r="8" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.5" />
                    <circle cx="0" cy="43" r="3.2" fill="#38BDF8" />
                  </motion.g>
                </g>
              </motion.g>
            </g>

            {/* Right Articulated Arm (Shoulder -> Upper Arm -> Forearm -> Hand) */}
            <g transform="translate(378, 186)">
              <motion.g
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [16, -24, 10, -18, 16] }
                }
                transition={{
                  repeat: Infinity,
                  duration: armSpeed * 1.05,
                  ease: 'easeInOut',
                }}
              >
                <circle cx="0" cy="0" r="10" fill="#1E293B" stroke="#2DD4BF" strokeWidth="1.5" />
                <rect x="-8" y="4" width="16" height="44" rx="8" fill="url(#botBodyGrad)" />
                <g transform="translate(0, 48)">
                  <motion.g
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : { rotate: [26, 62, 20, 52, 26] }
                    }
                    transition={{
                      repeat: Infinity,
                      duration: armSpeed * 0.7,
                      ease: 'easeInOut',
                    }}
                  >
                    <circle cx="0" cy="0" r="7.5" fill="#334155" stroke="#2DD4BF" strokeWidth="1.3" />
                    <rect x="-6.5" y="2" width="13" height="38" rx="6.5" fill="#E2E8F0" />
                    <circle cx="0" cy="43" r="8" fill="#1E293B" stroke="#2DD4BF" strokeWidth="1.5" />
                    <circle cx="0" cy="43" r="3.2" fill="#2DD4BF" />
                  </motion.g>
                </g>
              </motion.g>
            </g>

            {/* Robot Torso */}
            <rect
              x="268"
              y="174"
              width="104"
              height="104"
              rx="28"
              fill="url(#botBodyGrad)"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            {/* Chest Telemetry Core */}
            <rect x="288" y="196" width="64" height="44" rx="14" fill="#0F172A" stroke="#334155" />
            <motion.circle
              cx="320"
              cy="218"
              r="11"
              fill="#2563EB"
              animate={prefersReducedMotion ? undefined : { scale: [0.9, 1.12, 0.9] }}
              transition={{ repeat: Infinity, duration: 2.4, ease: 'easeInOut' }}
            />
            <circle cx="320" cy="218" r="5" fill="#38BDF8" />

            {/* Neck Joint */}
            <rect x="307" y="158" width="26" height="20" rx="6" fill="#334155" />

            {/* Articulated Head & Expressive Visor */}
            <g transform="translate(320, 120)">
              <motion.g
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotate: [-4, 4, -2, 3, -4] }
                }
                transition={{ repeat: Infinity, duration: 4.8, ease: 'easeInOut' }}
              >
                {/* Antenna */}
                <line x1="0" y1="-44" x2="0" y2="-62" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
                <motion.circle
                  cx="0"
                  cy="-66"
                  r="6"
                  fill="#38BDF8"
                  animate={prefersReducedMotion ? undefined : { opacity: [0.6, 1, 0.6], scale: [0.9, 1.18, 0.9] }}
                  transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
                />

                {/* Ear Sensors */}
                <rect x="-64" y="-14" width="12" height="28" rx="6" fill="#2563EB" />
                <rect x="52" y="-14" width="12" height="28" rx="6" fill="#2563EB" />

                {/* Head Shell */}
                <rect
                  x="-55"
                  y="-44"
                  width="110"
                  height="80"
                  rx="28"
                  fill="url(#botHeadGrad)"
                  stroke="#CBD5E1"
                  strokeWidth="1.5"
                />

                {/* Dark Obsidian Visor */}
                <rect x="-43" y="-26" width="86" height="46" rx="16" fill="url(#visorGrad)" />

                {/* Tracking & Blinking AI Eyes */}
                <motion.g
                  animate={prefersReducedMotion ? undefined : { x: [-5, 5, -5] }}
                  transition={{ repeat: Infinity, duration: 4.5, ease: 'easeInOut' }}
                >
                  <motion.rect
                    x="-27"
                    y="-12"
                    width="16"
                    height="18"
                    rx="7"
                    fill="#38BDF8"
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : { scaleY: [1, 1, 0.12, 1, 1] }
                    }
                    transition={{
                      repeat: Infinity,
                      duration: 4.2,
                      times: [0, 0.45, 0.5, 0.55, 1],
                    }}
                  />
                  <motion.rect
                    x="11"
                    y="-12"
                    width="16"
                    height="18"
                    rx="7"
                    fill="#38BDF8"
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : { scaleY: [1, 1, 0.12, 1, 1] }
                    }
                    transition={{
                      repeat: Infinity,
                      duration: 4.2,
                      times: [0, 0.45, 0.5, 0.55, 1],
                    }}
                  />
                </motion.g>
              </motion.g>
            </g>
          </motion.g>

          {/* Foreground Holographic Editorial Console Arc */}
          <g>
            <path
              d="M 162 292 Q 320 264 478 292 L 502 332 Q 320 306 138 332 Z"
              fill="#0F172A"
              fillOpacity="0.72"
              stroke="#38BDF8"
              strokeOpacity="0.4"
              strokeWidth="1.3"
            />
            <path
              d="M 185 304 Q 320 282 455 304"
              fill="none"
              stroke="url(#deskBeamGrad)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Animated Typing / Key Activity Dots on Holographic Console */}
            {[225, 260, 295, 345, 380, 415].map((cx, i) => (
              <motion.circle
                key={cx}
                cx={cx}
                cy={306 + (i % 2 === 0 ? 4 : -1)}
                r="3.2"
                fill={i % 2 === 0 ? '#38BDF8' : '#2DD4BF'}
                animate={prefersReducedMotion ? undefined : { opacity: [0.3, 1, 0.3] }}
                transition={{
                  repeat: Infinity,
                  duration: 1.4,
                  delay: i * 0.22,
                  ease: 'easeInOut',
                }}
              />
            ))}
          </g>
        </svg>
      </div>

      {/* Minimalist Interactive Control Strip */}
      <div className="px-4 sm:px-5 py-3.5 bg-slate-950/75 border-t border-slate-800/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-blue-300 break-words">{activeCopy.title}</div>
          <p className="text-xs text-slate-300 mt-0.5 leading-relaxed break-words">{activeCopy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg shrink-0 self-start sm:self-center">
          {(['research', 'compose', 'dispatch'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setMode(item)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === item
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {MODE_LABELS[item].label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

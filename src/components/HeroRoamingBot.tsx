import { motion, useReducedMotion } from 'motion/react';

export function HeroRoamingBot() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
    >
      <motion.div
        className="absolute top-0 bottom-0 w-11 sm:w-12"
        initial={{ left: '78%' }}
        animate={
          prefersReducedMotion
            ? { left: '78%' }
            : {
                left: ['78%', '8%', '66%', '14%', '84%', '30%', '78%'],
              }
        }
        transition={
          prefersReducedMotion
            ? undefined
            : {
                duration: 19,
                repeat: Infinity,
                ease: 'easeInOut',
              }
        }
      >
        <motion.div
          className="absolute left-0 w-11 h-11 sm:w-12 sm:h-12 opacity-60"
          initial={{ top: '8%' }}
          animate={
            prefersReducedMotion
              ? { top: '8%' }
              : {
                  top: ['8%', '76%', '18%', '80%', '40%', '12%', '70%', '8%'],
                }
          }
          transition={
            prefersReducedMotion
              ? undefined
              : {
                  duration: 29,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }
          }
        >
          <motion.div
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    y: [0, -5, 0, 4, 0],
                    rotate: [-6, 6, -4, 5, -6],
                  }
            }
            transition={
              prefersReducedMotion
                ? undefined
                : {
                    y: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
                    rotate: { duration: 7.3, repeat: Infinity, ease: 'easeInOut' },
                  }
            }
            className="w-full h-full"
          >
          <svg viewBox="0 0 64 64" className="w-full h-full drop-shadow-xs">
            <defs>
              <linearGradient id="miniBotShell" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#CBD5E1" />
              </linearGradient>
              <linearGradient id="miniBotVisor" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0F172A" />
                <stop offset="100%" stopColor="#1E293B" />
              </linearGradient>
              <radialGradient id="miniBotThruster" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Soft Hover Thruster Glow */}
            <ellipse cx="32" cy="56" rx="14" ry="4.5" fill="url(#miniBotThruster)" />

            {/* Antenna */}
            <line x1="32" y1="8" x2="32" y2="14" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
            <motion.circle
              cx="32"
              cy="6.5"
              r="3"
              fill="#3B82F6"
              animate={prefersReducedMotion ? undefined : { opacity: [0.5, 1, 0.5], scale: [0.9, 1.15, 0.9] }}
              transition={prefersReducedMotion ? undefined : { duration: 1.8, repeat: Infinity }}
            />

            {/* Side Ear Pods */}
            <rect x="11" y="21" width="5" height="10" rx="2.5" fill="#94A3B8" />
            <rect x="48" y="21" width="5" height="10" rx="2.5" fill="#94A3B8" />

            {/* Bot Head */}
            <rect
              x="15"
              y="14"
              width="34"
              height="24"
              rx="9"
              fill="url(#miniBotShell)"
              stroke="#94A3B8"
              strokeWidth="1.5"
            />

            {/* Visor Screen */}
            <rect x="19" y="18.5" width="26" height="15" rx="6" fill="url(#miniBotVisor)" />

            {/* Glowing AI Eyes */}
            <motion.circle
              cx="26.5"
              cy="26"
              r="2.6"
              fill="#38BDF8"
              animate={prefersReducedMotion ? undefined : { scaleY: [1, 1, 0.15, 1, 1] }}
              transition={prefersReducedMotion ? undefined : { duration: 4.2, repeat: Infinity, times: [0, 0.46, 0.5, 0.54, 1] }}
            />
            <motion.circle
              cx="37.5"
              cy="26"
              r="2.6"
              fill="#38BDF8"
              animate={prefersReducedMotion ? undefined : { scaleY: [1, 1, 0.15, 1, 1] }}
              transition={prefersReducedMotion ? undefined : { duration: 4.2, repeat: Infinity, times: [0, 0.46, 0.5, 0.54, 1] }}
            />

            {/* Compact Hover Torso */}
            <rect
              x="21"
              y="39.5"
              width="22"
              height="12"
              rx="6"
              fill="url(#miniBotShell)"
              stroke="#94A3B8"
              strokeWidth="1.4"
            />
            {/* Chest AI Core */}
            <circle cx="32" cy="45.5" r="2.5" fill="#3B82F6" />

            {/* Mini Floating Arms */}
            <rect x="14.5" y="41" width="4.5" height="8" rx="2.25" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1" />
            <rect x="45" y="41" width="4.5" height="8" rx="2.25" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="1" />
            </svg>
          </motion.div>
        </motion.div>
      </motion.div>
    </div>
  );
}

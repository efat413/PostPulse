import { useId } from 'react';
import {
  siBlogger,
  siBluesky,
  siFacebook,
  siInstagram,
  siMastodon,
  siTelegram,
  siThreads,
  siWordpress,
  siX,
} from 'simple-icons';
import type { PlatformId } from '../types';

const LINKEDIN_PATH =
  'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z';

const PLATFORM_ICON_DATA: Record<PlatformId, { path: string; color: string | null }> = {
  blogger: { path: siBlogger.path, color: `#${siBlogger.hex}` },
  bluesky: { path: siBluesky.path, color: `#${siBluesky.hex}` },
  facebook: { path: siFacebook.path, color: `#${siFacebook.hex}` },
  instagram: { path: siInstagram.path, color: null }, // rendered with gradient when colored
  x: { path: siX.path, color: null }, // uses currentColor so dark mode stays legible
  linkedin: { path: LINKEDIN_PATH, color: '#0A66C2' },
  threads: { path: siThreads.path, color: null }, // uses currentColor so dark mode stays legible
  mastodon: { path: siMastodon.path, color: `#${siMastodon.hex}` },
  telegram: { path: siTelegram.path, color: `#${siTelegram.hex}` },
  wordpress: { path: siWordpress.path, color: `#${siWordpress.hex}` },
};

export function PlatformIcon({
  platform,
  className = 'w-4 h-4',
  colored = false,
}: {
  platform: PlatformId;
  className?: string;
  colored?: boolean;
}) {
  const gradientId = useId();
  const icon = PLATFORM_ICON_DATA[platform] ?? PLATFORM_ICON_DATA.wordpress;

  if (colored && platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="50%" stopColor="#DD2A7B" />
            <stop offset="100%" stopColor="#8134AF" />
          </linearGradient>
        </defs>
        <path d={icon.path} fill={`url(#${gradientId})`} />
      </svg>
    );
  }

  const fill = colored && icon.color ? icon.color : 'currentColor';
  const neutralClass =
    colored && (platform === 'x' || platform === 'threads')
      ? `${className} text-slate-900 dark:text-slate-100`
      : className;

  return (
    <svg viewBox="0 0 24 24" className={neutralClass} aria-hidden="true">
      <path d={icon.path} fill={fill} />
    </svg>
  );
}

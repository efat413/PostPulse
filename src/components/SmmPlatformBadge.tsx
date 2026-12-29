import { siPinterest, siTiktok, siWhatsapp, siYoutube } from 'simple-icons';
import type { SmmPlatformId } from '../types';
import { PlatformIcon } from './PlatformIcon';

export const SMM_PLATFORM_BADGE_STYLE: Record<SmmPlatformId, string> = {
  facebook: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
  instagram: 'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/40 dark:text-pink-300 dark:border-pink-800/60',
  tiktok: 'bg-slate-100 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700',
  youtube: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60',
  whatsapp: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
  linkedin: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60',
  pinterest: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
  x: 'bg-slate-100 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700',
};

const EXTRA_SMM_ICON_DATA: Record<
  'whatsapp' | 'youtube' | 'pinterest' | 'tiktok',
  { path: string; color: string | null }
> = {
  whatsapp: { path: siWhatsapp.path, color: `#${siWhatsapp.hex}` },
  youtube: { path: siYoutube.path, color: `#${siYoutube.hex}` },
  pinterest: { path: siPinterest.path, color: `#${siPinterest.hex}` },
  tiktok: { path: siTiktok.path, color: null }, // uses currentColor for dark-mode legibility
};

export function SmmPlatformGlyph({
  platform,
  className = 'w-4 h-4',
  colored = false,
}: {
  platform: SmmPlatformId;
  className?: string;
  colored?: boolean;
}) {
  if (
    platform === 'facebook' ||
    platform === 'instagram' ||
    platform === 'linkedin' ||
    platform === 'x'
  ) {
    return <PlatformIcon platform={platform} className={className} colored={colored} />;
  }

  const icon = EXTRA_SMM_ICON_DATA[platform];
  const fill = colored && icon.color ? icon.color : 'currentColor';
  const neutralClass =
    colored && platform === 'tiktok'
      ? `${className} text-slate-900 dark:text-slate-100`
      : className;

  return (
    <svg viewBox="0 0 24 24" className={neutralClass} aria-hidden="true">
      <path d={icon.path} fill={fill} />
    </svg>
  );
}

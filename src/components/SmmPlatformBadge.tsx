import React from 'react';
import type { SmmPlatformId } from '../types';
import { PlatformIcon } from './PlatformIcon';

export const SMM_PLATFORM_BADGE_STYLE: Record<SmmPlatformId, string> = {
  facebook: 'bg-blue-50 text-blue-700 border-blue-200',
  instagram: 'bg-pink-50 text-pink-700 border-pink-200',
  tiktok: 'bg-slate-100 text-slate-900 border-slate-300',
  youtube: 'bg-red-50 text-red-700 border-red-200',
  whatsapp: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  linkedin: 'bg-sky-50 text-sky-700 border-sky-200',
  pinterest: 'bg-rose-50 text-rose-700 border-rose-200',
  x: 'bg-slate-100 text-slate-900 border-slate-300',
};

export function SmmPlatformGlyph({
  platform,
  className = 'w-4 h-4',
}: {
  platform: SmmPlatformId;
  className?: string;
}) {
  if (
    platform === 'facebook' ||
    platform === 'instagram' ||
    platform === 'linkedin' ||
    platform === 'x'
  ) {
    return <PlatformIcon platform={platform} className={className} />;
  }

  if (platform === 'whatsapp') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 21l4.8-1.2A8.8 8.8 0 1 0 12 3.2Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M9.4 8.7c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.4-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.8 4.4 3.8 2.2.8 2.6.7 3.1.6.5 0 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.5-.3l-1.5-.7c-.2-.1-.4-.1-.6.1-.2.3-.7.9-.9 1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.1-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5 0-.2 0-.4-.1-.5l-.7-1.6Z"
          fill="currentColor"
        />
      </svg>
    );
  }

  if (platform === 'youtube') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect
          x="2.5"
          y="5.5"
          width="19"
          height="13"
          rx="3.5"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path d="M10 9.25 15.2 12 10 14.75V9.25Z" fill="currentColor" />
      </svg>
    );
  }

  if (platform === 'pinterest') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M10.4 17.5 11.7 12m0 0c-.2-.8-.3-1.6.1-2.5.4-.8 1.2-1.3 2.1-1.2 1.1.1 1.8 1 1.6 2.2-.2 1.4-1.1 2.4-2.3 2.4-.7 0-1.3-.3-1.5-.9Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // tiktok
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M14 4v9.2a3.8 3.8 0 1 1-3-3.7v2.3a1.6 1.6 0 1 0 1 1.5V4h2c.4 1.9 1.9 3.4 3.8 3.8v2.1a6.4 6.4 0 0 1-3.8-1.4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

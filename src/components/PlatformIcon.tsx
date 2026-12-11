import type { PlatformId } from '../types';

export function PlatformIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: PlatformId;
  className?: string;
}) {
  if (platform === 'blogger') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M9 8h4.5a2.5 2.5 0 0 1 0 5H9V8Zm0 5h5.5a2.5 2.5 0 0 1 0 5H9v-5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (platform === 'instagram') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (platform === 'bluesky') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 10.8C9.8 6.9 6.2 4.3 4.1 5.2c-2 .9-1.5 4.8-.9 6.8.7 2.2 2.9 3 4.8 2.6-2.5.7-3.6 2.9-1.8 4.8 2.4 2.4 4.8-.6 5.8-2.9 1 2.3 3.4 5.3 5.8 2.9 1.8-1.9.7-4.1-1.8-4.8 1.9.4 4.1-.4 4.8-2.6.6-2 1.1-5.9-.9-6.8-2.1-.9-5.7 1.7-7.9 5.6Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (platform === 'facebook') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M14.5 21v-7h2.3l.4-2.8h-2.7V9.4c0-.8.3-1.4 1.5-1.4h1.3V5.5c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5v2.3H9.5V14h2.4v7"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (platform === 'x') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M4 4l6.8 8.9L4.3 20H6.6l5.3-5.8L16.4 20H20l-7.1-9.3L19.1 4h-2.3l-4.9 5.4L7.7 4H4Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (platform === 'linkedin') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M8 10.5v6M8 7.5v.1M12 16.5v-6m0 2c0-1.4 1-2.2 2.2-2.2s2 .8 2 2.3v3.9"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (platform === 'threads') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M16.5 11.2c-.3-2.6-2-4.2-4.6-4.2-2.9 0-4.9 2.2-4.9 5.2s2 5.2 5 5.2c2.1 0 3.7-1 4.4-2.6M13.8 11.5c0-1.5-.8-2.4-2.1-2.4-1.4 0-2.3 1-2.3 2.4 0 1.4.9 2.4 2.3 2.4 1.3 0 2.1-.9 2.1-2.4Zm0 0c.2 1.8 1.2 2.8 2.4 2.8 1.4 0 2.3-1.2 2.3-3.1 0-4.1-2.8-6.7-6.6-6.7-4.4 0-7.4 3.2-7.4 7.7s3 7.7 7.5 7.7c2.4 0 4.4-.8 5.8-2.2"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (platform === 'mastodon') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M19 10.2c0-3.6-2.4-5.2-6.1-5.2h-1.8C7.4 5 5 6.6 5 10.2v3.6c0 3.7 2.5 5.2 6.8 5.2 1.6 0 2.9-.2 3.8-.5v-1.9c-1 .3-2 .4-3.2.4-2 0-3-.6-3.1-2.1h6.6c2.2 0 3.1-1.3 3.1-3.7v-1Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M9 12.2v-2.4c0-.9.6-1.5 1.4-1.5s1.4.6 1.4 1.5v2.4m0-2.4c0-.9.6-1.5 1.4-1.5s1.4.6 1.4 1.5v2.4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (platform === 'telegram') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M20.5 4.5 3.5 11.2l5.6 2.1 2.1 5.7 3.1-3.3 4.5 3.3 1.7-14.5Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="m9.1 13.3 8.1-6.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="m6.5 9.5 3.2 8 2.3-5.8 2.3 5.8 3.2-8"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

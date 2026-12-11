import { useEffect, useState } from 'react';

export function BrandLogo({
  className = 'w-9 h-9',
  iconUrl,
  alt = 'Site icon',
}: {
  className?: string;
  iconUrl?: string | null;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  const trimmed = typeof iconUrl === 'string' ? iconUrl.trim() : '';
  const hasSafeCustomIcon =
    !failed &&
    trimmed.length > 0 &&
    (trimmed.startsWith('data:image/') || trimmed.startsWith('/') || trimmed.startsWith('https://'));

  if (hasSafeCustomIcon) {
    return (
      <img
        src={trimmed}
        alt={alt}
        onError={() => setFailed(true)}
        className={`aspect-square shrink-0 block object-contain rounded-lg ${className}`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={`aspect-square shrink-0 block ${className}`}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#0F172A" />
      <path
        d="M9 17.5h4l2.2-6 3.1 10 2.3-4H23"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.5" cy="10.5" r="2" fill="#3B82F6" />
    </svg>
  );
}

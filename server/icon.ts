export const DEFAULT_SITE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect x="2" y="2" width="28" height="28" rx="7" fill="#0F172A" />
  <path d="M9 17.5h4l2.2-6 3.1 10 2.3-4H23" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="23.5" cy="10.5" r="2" fill="#3B82F6" />
</svg>`;

const MAX_ICON_BYTES = 300 * 1024;
const MAX_ICON_DATA_URL_LENGTH = 450_000;

const DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i;

function isSafeSvgBuffer(buf: Buffer): boolean {
  const text = buf.toString('utf8');
  if (!/<svg[\s>]/i.test(text) || !/<\/svg>/i.test(text)) {
    return false;
  }
  const unsafePatterns = [
    /<\s*script\b/i,
    /<\s*foreignObject\b/i,
    /<\s*iframe\b/i,
    /<\s*embed\b/i,
    /<\s*object\b/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /vbscript\s*:/i,
    /data\s*:\s*text\/html/i,
    /(?:href|xlink:href)\s*=\s*["']\s*https?:/i,
  ];
  return !unsafePatterns.some((re) => re.test(text));
}

function matchesImageSignature(mime: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (mime === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'image/x-icon' || mime === 'image/vnd.microsoft.icon') {
    const isIcoHeader = buf[0] === 0x00 && buf[1] === 0x00 && (buf[2] === 0x01 || buf[2] === 0x02) && buf[3] === 0x00;
    const isPngInIco =
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47;
    return isIcoHeader || isPngInIco;
  }
  if (mime === 'image/svg+xml') {
    return isSafeSvgBuffer(buf);
  }
  return false;
}

export function validateSiteIconDataUrl(
  raw: unknown
): { ok: true; dataUrl: string } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { ok: true, dataUrl: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Site icon must be an image data URL string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, dataUrl: '' };
  }
  if (trimmed.length > MAX_ICON_DATA_URL_LENGTH) {
    return { ok: false, error: 'Site icon image is too large. Please upload an image under 300 KB.' };
  }

  const match = DATA_URL_RE.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: 'Unsupported icon format. Upload a PNG, JPG, WebP, ICO, or SVG file.',
    };
  }

  const rawMime = match[1].toLowerCase();
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const cleanBase64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0 || buffer.length > MAX_ICON_BYTES) {
    return { ok: false, error: 'Site icon file must be between 1 byte and 300 KB.' };
  }

  if (!matchesImageSignature(mime, buffer)) {
    return {
      ok: false,
      error: 'Uploaded file content does not match a valid, safe image format.',
    };
  }

  return {
    ok: true,
    dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
  };
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon':
      return 'ico';
    default:
      return 'svg';
  }
}

export function decodeSiteIconForResponse(siteIconDataUrl?: string | null): {
  buffer: Buffer;
  contentType: string;
  ext: string;
  isCustom: boolean;
} {
  if (siteIconDataUrl) {
    const validated = validateSiteIconDataUrl(siteIconDataUrl);
    if (validated.ok && validated.dataUrl) {
      const match = DATA_URL_RE.exec(validated.dataUrl);
      if (match) {
        const mime = match[1].toLowerCase();
        const buffer = Buffer.from(match[2], 'base64');
        return {
          buffer,
          contentType: mime,
          ext: extensionForMime(mime),
          isCustom: true,
        };
      }
    }
  }

  return {
    buffer: Buffer.from(DEFAULT_SITE_ICON_SVG, 'utf8'),
    contentType: 'image/svg+xml',
    ext: 'svg',
    isCustom: false,
  };
}

import zlib from 'node:zlib';

export const DEFAULT_SITE_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 32 32" fill="none">
  <rect x="2" y="2" width="28" height="28" rx="7" fill="#0F172A" />
  <path d="M9 17.5h4l2.2-6 3.1 10 2.3-4H23" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="23.5" cy="10.5" r="2" fill="#3B82F6" />
</svg>`;

const MAX_ICON_BYTES = 300 * 1024;
const MAX_ICON_DATA_URL_LENGTH = 450_000;

const DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|jpg|webp|x-icon|vnd\.microsoft\.icon|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i;

const cachedDefaultPngs = new Map<number, Buffer>();
let cachedDefaultIco: Buffer | null = null;

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = wx * vx + wy * vy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function signedDistRoundedRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number
): number {
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  const halfW = rw / 2 - radius;
  const halfH = rh / 2 - radius;
  const dx = Math.abs(px - cx) - halfW;
  const dy = Math.abs(py - cy) - halfH;
  const outDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inDist = Math.min(Math.max(dx, dy), 0);
  return outDist + inDist - radius;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Renders the default built-in PostPulse BrandLogo SVG into a crisp,
 * anti-aliased RGBA PNG buffer at the requested square pixel size.
 */
export function renderDefaultSiteIconPng(size: number): Buffer {
  const cached = cachedDefaultPngs.get(size);
  if (cached) return cached;

  const stride = 1 + size * 4;
  const raw = Buffer.alloc(stride * size);
  const scale = size / 32;
  const aa = 1 / scale;

  const pulseSegments: Array<[number, number, number, number]> = [
    [9, 17.5, 13, 17.5],
    [13, 17.5, 15.2, 11.5],
    [15.2, 11.5, 18.3, 21.5],
    [18.3, 21.5, 20.6, 17.5],
    [20.6, 17.5, 23, 17.5],
  ];

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // PNG filter type 0
    const sy = ((y + 0.5) / size) * 32;

    for (let x = 0; x < size; x += 1) {
      const sx = ((x + 0.5) / size) * 32;

      // 1. Rounded rect background (#0F172A)
      const rectDist = signedDistRoundedRect(sx, sy, 2, 2, 28, 28, 7);
      const bgAlpha = clamp01(0.5 - rectDist / aa);

      let r = 15;
      let g = 23;
      let b = 42;
      const a = bgAlpha;

      if (bgAlpha > 0) {
        // 2. White pulse polyline (stroke-width: 2.1 -> half-width 1.05)
        let minSegDist = Infinity;
        for (const [ax, ay, bx, by] of pulseSegments) {
          const d = distToSegment(sx, sy, ax, ay, bx, by);
          if (d < minSegDist) minSegDist = d;
        }
        const strokeAlpha = clamp01(0.5 - (minSegDist - 1.05) / aa);
        if (strokeAlpha > 0) {
          r = r + (255 - r) * strokeAlpha;
          g = g + (255 - g) * strokeAlpha;
          b = b + (255 - b) * strokeAlpha;
        }

        // 3. Blue accent dot (#3B82F6 at (23.5, 10.5), r=2)
        const dotDist = Math.hypot(sx - 23.5, sy - 10.5) - 2;
        const dotAlpha = clamp01(0.5 - dotDist / aa);
        if (dotAlpha > 0) {
          r = r + (59 - r) * dotAlpha;
          g = g + (130 - g) * dotAlpha;
          b = b + (246 - b) * dotAlpha;
        }
      }

      const pxOffset = rowOffset + 1 + x * 4;
      raw[pxOffset] = Math.round(r);
      raw[pxOffset + 1] = Math.round(g);
      raw[pxOffset + 2] = Math.round(b);
      raw[pxOffset + 3] = Math.round(a * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngBuffer = Buffer.concat([
    pngSignature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  cachedDefaultPngs.set(size, pngBuffer);
  return pngBuffer;
}

/**
 * Wraps a PNG buffer inside a standard Windows/Browser ICO container (image/x-icon).
 */
export function wrapPngAsIco(pngBuffer: Buffer, width = 48, height = 48): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = icon
  header.writeUInt16LE(1, 4); // count = 1

  const entry = Buffer.alloc(16);
  entry[0] = width >= 256 ? 0 : width;
  entry[1] = height >= 256 ? 0 : height;
  entry[2] = 0; // color palette
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(pngBuffer.length, 8);
  entry.writeUInt32LE(22, 12); // offset = 6 + 16

  return Buffer.concat([header, entry, pngBuffer]);
}

function getDefaultFaviconIco(): Buffer {
  if (!cachedDefaultIco) {
    cachedDefaultIco = wrapPngAsIco(renderDefaultSiteIconPng(48), 48, 48);
  }
  return cachedDefaultIco;
}

function readPngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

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
    const isIcoHeader =
      buf[0] === 0x00 && buf[1] === 0x00 && (buf[2] === 0x01 || buf[2] === 0x02) && buf[3] === 0x00;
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

export type SiteIconVariant = 'default' | 'ico' | 'png48' | 'png192' | 'apple180';

export function resolveSiteIconVariant(
  siteIconDataUrl: string | null | undefined,
  variant: SiteIconVariant
): {
  buffer: Buffer;
  contentType: string;
  ext: string;
  isCustom: boolean;
} {
  const base = decodeSiteIconForResponse(siteIconDataUrl);

  if (base.isCustom) {
    if (variant === 'ico') {
      if (base.contentType === 'image/png') {
        const dims = readPngDimensions(base.buffer);
        return {
          buffer: wrapPngAsIco(base.buffer, dims?.width ?? 48, dims?.height ?? 48),
          contentType: 'image/x-icon',
          ext: 'ico',
          isCustom: true,
        };
      }
      return base;
    }

    if (variant === 'png48' || variant === 'png192' || variant === 'apple180') {
      return base;
    }

    return base;
  }

  // Built-in default PostPulse icon: serve crisp PNG/ICO/SVG variants matching BrandLogo
  switch (variant) {
    case 'ico':
      return {
        buffer: getDefaultFaviconIco(),
        contentType: 'image/x-icon',
        ext: 'ico',
        isCustom: false,
      };
    case 'png48':
      return {
        buffer: renderDefaultSiteIconPng(48),
        contentType: 'image/png',
        ext: 'png',
        isCustom: false,
      };
    case 'png192':
      return {
        buffer: renderDefaultSiteIconPng(192),
        contentType: 'image/png',
        ext: 'png',
        isCustom: false,
      };
    case 'apple180':
      return {
        buffer: renderDefaultSiteIconPng(180),
        contentType: 'image/png',
        ext: 'png',
        isCustom: false,
      };
    default:
      return base;
  }
}

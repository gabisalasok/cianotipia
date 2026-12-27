export const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_IMAGE_SIDE = 16384;
export const MAX_IMAGE_PIXELS = 100_000_000;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function matchBytes(bytes, offset, seq) {
  if (bytes.length < offset + seq.length) return false;
  for (let i = 0; i < seq.length; i++) {
    if (bytes[offset + i] !== seq[i]) return false;
  }
  return true;
}

function readAscii(bytes, start, len) {
  if (bytes.length < start + len) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[start + i]);
  }
  return out;
}

/**
 * Inspects file magic bytes to verify genuine raster image formats and reject
 * active or scriptable formats (such as SVG, XML, or HTML) disguised as images.
 * @param {Uint8Array} bytes
 * @returns {{ ok: boolean, format?: string, signature?: string, reason?: string }}
 */
export function inspectImageHeader(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4) {
    return { ok: false, reason: 'Archivo vacío o demasiado pequeño.' };
  }

  // Reject text-based active formats (SVG, HTML, XML) even if renamed to .png/.jpg
  const headText = readAscii(bytes, 0, Math.min(256, bytes.length))
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script')
  ) {
    return {
      ok: false,
      reason: 'Formato activo bloqueado por seguridad (SVG/HTML/XML no permitido).',
    };
  }

  if (matchBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ok: true, format: 'PNG', signature: '89 50 4E 47' };
  }
  if (matchBytes(bytes, 0, [0xff, 0xd8, 0xff])) {
    return { ok: true, format: 'JPEG', signature: 'FF D8 FF' };
  }
  if (
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return { ok: true, format: 'WEBP', signature: 'RIFF WEBP' };
  }
  if (readAscii(bytes, 0, 6) === 'GIF87a' || readAscii(bytes, 0, 6) === 'GIF89a') {
    return { ok: true, format: 'GIF', signature: readAscii(bytes, 0, 6) };
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { ok: true, format: 'BMP', signature: '42 4D' };
  }
  if (readAscii(bytes, 4, 4) === 'ftyp') {
    const brand = readAscii(bytes, 8, 4);
    if (['avif', 'avis', 'heic', 'heix', 'hevc', 'mif1'].includes(brand)) {
      return { ok: true, format: brand.toUpperCase(), signature: `ftyp${brand}` };
    }
  }

  return {
    ok: false,
    reason: 'Firma binaria no reconocida como imagen raster segura (PNG, JPG, WEBP, GIF, BMP, AVIF).',
  };
}

/**
 * Validates file metadata constraints before reading full payload into memory.
 * @param {{ size?: number, type?: string }} file
 */
export function validateFileConstraints(file) {
  if (!file) {
    return { ok: false, reason: 'No se recibió ningún archivo.' };
  }
  if (typeof file.size === 'number') {
    if (file.size <= 0) {
      return { ok: false, reason: 'El archivo está vacío.' };
    }
    if (file.size > MAX_FILE_BYTES) {
      return { ok: false, reason: 'La imagen supera el límite seguro de 50 MB.' };
    }
  }
  if (file.type && file.type.toLowerCase() === 'image/svg+xml') {
    return { ok: false, reason: 'Los archivos SVG están bloqueados por seguridad.' };
  }
  return { ok: true };
}

/**
 * Guards against decompression/pixel-bomb images before allocating large canvases.
 * @param {number} width
 * @param {number} height
 */
export function validateDimensions(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { ok: false, reason: 'Dimensiones de imagen inválidas.' };
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    return {
      ok: false,
      reason: `Imagen demasiado grande (${width}×${height}). Máximo permitido: 16384 px por lado y 100 MP.`,
    };
  }
  return { ok: true };
}

/**
 * Sanitizes an arbitrary filename for safe local download across OSes.
 * @param {string} name
 */
export function sanitizeFilename(name) {
  const raw = String(name || '')
    .split(/[\\/]/)
    .pop() || '';
  const noExt = raw.replace(/\.[^.]+$/, '');
  const cleaned = noExt
    .replace(CONTROL_CHARS_RE, '')
    .replace(/[^\p{L}\p{N} _-]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  if (!cleaned || WINDOWS_RESERVED_RE.test(cleaned)) {
    return 'imagen';
  }
  return cleaned;
}

export function sanitizeHexColor(value, fallback = '#000000') {
  return typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
}

export function sanitizeRamp(value, fallback = ' .:-=+*#%@') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(CONTROL_CHARS_RE, '').slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Computes a lowercase hex SHA-256 digest using Web Crypto.
 * @param {Blob|ArrayBuffer|Uint8Array|string} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return '';
  let buffer;
  if (typeof input === 'string') {
    buffer = new TextEncoder().encode(input);
  } else if (input instanceof Uint8Array) {
    buffer = input;
  } else if (input instanceof ArrayBuffer) {
    buffer = new Uint8Array(input);
  } else if (input && typeof input.arrayBuffer === 'function') {
    buffer = new Uint8Array(await input.arrayBuffer());
  } else {
    return '';
  }
  const hash = await subtle.digest('SHA-256', buffer);
  const view = new Uint8Array(hash);
  let hex = '';
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

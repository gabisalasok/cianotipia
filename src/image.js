import { rngf } from './engine.js';
import {
  inspectImageHeader,
  validateDimensions,
  validateFileConstraints,
} from './security.js';

let nextSourceId = 1;

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function createSourceFromImage(img, name, sample, securityMeta = null) {
  const ow = img.naturalWidth || img.width;
  const oh = img.naturalHeight || img.height;
  const dimCheck = validateDimensions(ow, oh);
  if (!dimCheck.ok) {
    throw new Error(dimCheck.reason);
  }

  const k = Math.min(1, 2048 / Math.max(ow, oh));
  let c = mkCanvas(Math.max(1, Math.round(ow * k)), Math.max(1, Math.round(oh * k)));
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);

  const mips = [c];
  while (Math.min(c.width, c.height) >= 64) {
    const n = mkCanvas(Math.max(1, c.width >> 1), Math.max(1, c.height >> 1));
    const nx = n.getContext('2d');
    nx.imageSmoothingQuality = 'high';
    nx.drawImage(c, 0, 0, n.width, n.height);
    mips.push(n);
    c = n;
  }

  return {
    id: nextSourceId++,
    mips,
    ow,
    oh,
    name,
    sample,
    securityMeta,
  };
}

export function makeSampleCanvas() {
  const w = 1200;
  const h = 1500;
  const c = mkCanvas(w, h);
  const x = c.getContext('2d');
  const r = rngf(11);

  let g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#04050d');
  g.addColorStop(0.5, '#262b52');
  g.addColorStop(1, '#9097bd');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);

  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.6})`;
    const s = r() < 0.08 ? 2.6 : 1.3;
    x.fillRect(r() * w, r() * 760, s, s);
  }

  const cx = 600;
  const cy = 700;
  for (let i = 0; i < 56; i += 2) {
    x.beginPath();
    x.moveTo(cx, cy);
    x.arc(cx, cy, 2400, (i * Math.PI) / 28, ((i + 1) * Math.PI) / 28);
    x.closePath();
    x.fillStyle = 'rgba(235,238,255,.13)';
    x.fill();
  }

  g = x.createRadialGradient(cx, cy, 60, cx, cy, 520);
  g.addColorStop(0, 'rgba(255,255,255,.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);

  const ridge = (base, amp, col, ph) => {
    x.beginPath();
    x.moveTo(0, h);
    for (let i = 0; i <= w; i += 8) {
      const y =
        base +
        amp *
          (Math.sin(i * 0.006 + ph) +
            0.5 * Math.sin(i * 0.017 + ph * 2) +
            0.25 * Math.sin(i * 0.041 + ph * 3));
      x.lineTo(i, y);
    }
    x.lineTo(w, h);
    x.closePath();
    x.fillStyle = col;
    x.fill();
  };

  ridge(1010, 70, '#2a2f58', 1.2);
  ridge(1120, 60, '#14183a', 3.1);

  for (let k = 0; k < 15; k++) {
    const wd = 980 - k * 52;
    const y = 1500 - k * 26 - 26;
    x.fillStyle = '#0a0c22';
    x.fillRect(cx - wd / 2, y, wd, 26);
    x.fillStyle = 'rgba(205,210,240,.5)';
    x.fillRect(cx - wd / 2, y, wd, 5);
  }

  g = x.createRadialGradient(cx - 80, cy - 90, 18, cx, cy, 235);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, '#c9cdf0');
  g.addColorStop(0.8, '#4c5290');
  g.addColorStop(1, '#1a1d4a');
  x.beginPath();
  x.arc(cx, cy, 235, 0, 6.2832);
  x.fillStyle = g;
  x.fill();

  return c;
}

export async function verifyAndDecodeFile(file) {
  const precheck = validateFileConstraints(file);
  if (!precheck.ok) {
    throw new Error(precheck.reason);
  }

  const headerSlice = file.slice(0, 256);
  const headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
  const magic = inspectImageHeader(headerBytes);
  if (!magic.ok) {
    throw new Error(magic.reason);
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error('No se pudo leer la imagen. Prueba con JPG, PNG o WEBP.'));
      el.src = url;
    });
    return createSourceFromImage(img, file.name || 'imagen', false, magic);
  } finally {
    URL.revokeObjectURL(url);
  }
}

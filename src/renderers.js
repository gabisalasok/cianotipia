import { RAMPS, clamp } from './state.js';
import {
  asciiPlan,
  buildLut,
  ditherQ,
  ensurePoolCapacity,
  fitWH,
  hex2,
  lum,
  packRgba32,
  rngf,
} from './engine.js';

const pcv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
let pctx = null;
let noiseTile = null;

export function getRamp(S) {
  return S.ramp === 'custom' ? S.customRamp || ' #' : RAMPS[S.ramp];
}

export function fontStack(S) {
  return S.font === 'ui-monospace'
    ? 'ui-monospace,Menlo,Consolas,monospace'
    : `"${S.font}",ui-monospace,Menlo,Consolas,monospace`;
}

export function inkLighter(S) {
  return lum(hex2(S.li)) >= lum(hex2(S.sh));
}

function getNoiseTile() {
  if (noiseTile) return noiseTile;
  noiseTile = document.createElement('canvas');
  noiseTile.width = 256;
  noiseTile.height = 256;
  const x = noiseTile.getContext('2d');
  const im = x.createImageData(256, 256);
  const buf32 = new Uint32Array(im.data.buffer);
  const r = rngf(99);
  for (let i = 0; i < 65536; i++) {
    const v = (r() * 255) | 0;
    buf32[i] = packRgba32(v, v, v, 255);
  }
  x.putImageData(im, 0, 0);
  return noiseTile;
}

function paintDither(ctx, W, H, g, S) {
  const { cols, rows, M, R, G, B, pool } = g;
  const q = ditherQ(g.L, cols, rows, S, pool);
  pcv.width = cols;
  pcv.height = rows;
  if (!pctx) pctx = pcv.getContext('2d');
  const im = pctx.createImageData(cols, rows);
  const buf32 = new Uint32Array(im.data.buffer);
  const lut = pool.lut;
  const lut32 = pool.lut32;
  const mix = S.mix / 100;
  const n = cols * rows;

  if (mix === 0) {
    for (let i = 0; i < n; i++) {
      const v = M[i] ? q[i] : 0;
      buf32[i] = lut32[Math.round(v * 255)];
    }
  } else {
    for (let i = 0; i < n; i++) {
      if (!M[i]) {
        buf32[i] = lut32[0];
        continue;
      }
      const v = q[i];
      const k = Math.round(v * 255) * 3;
      let r = lut[k];
      let gg = lut[k + 1];
      let b = lut[k + 2];
      const m = mix * v;
      r += (R[i] - r) * m;
      gg += (G[i] - gg) * m;
      b += (B[i] - b) * m;
      buf32[i] = packRgba32(r | 0, gg | 0, b | 0, 255);
    }
  }

  pctx.putImageData(im, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pcv, 0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
}

function computeCellRgb(g, p, lut, liRgb, gradInk, mix) {
  let r;
  let gg;
  let b;
  if (gradInk) {
    const k = Math.round(g.L[p] * 255) * 3;
    r = lut[k];
    gg = lut[k + 1];
    b = lut[k + 2];
  } else {
    r = liRgb[0];
    gg = liRgb[1];
    b = liRgb[2];
  }
  if (mix > 0) {
    r += (g.R[p] - r) * mix;
    gg += (g.G[p] - gg) * mix;
    b += (g.B[p] - b) * mix;
  }
  const ri = r | 0;
  const gi = gg | 0;
  const bi = b | 0;
  return (ri << 16) | (gi << 8) | bi;
}

function paintAscii(ctx, W, H, g, S) {
  const { cols, rows, L, M, pool } = g;
  const ramp = [...getRamp(S)];
  const len = cols * rows;
  ensurePoolCapacity(pool, len);
  const idx = asciiPlan(L, M, len, ramp, inkLighter(S), pool.asciiIdx);
  const cw = W / cols;
  const ch = H / rows;
  const mix = S.mix / 100;
  const gradInk = S.gradInk;
  const uni = !gradInk && mix === 0;
  const liRgb = hex2(S.li);
  const lut = pool.lut;

  ctx.font = `${ch * 0.96}px ${fontStack(S)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let lastRgb = -1;
  if (uni) ctx.fillStyle = S.li;

  const yOffset = ch * 0.04;
  for (let j = 0; j < rows; j++) {
    const rowBase = j * cols;
    const py = (j + 0.5) * ch + yOffset;
    for (let i = 0; i < cols; i++) {
      const p = rowBase + i;
      const k = idx[p];
      if (k < 0) continue;
      const c = ramp[k];
      if (c === ' ') continue;
      if (!uni) {
        const rgb = computeCellRgb(g, p, lut, liRgb, gradInk, mix);
        if (rgb !== lastRgb) {
          lastRgb = rgb;
          ctx.fillStyle = `rgb(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255})`;
        }
      }
      ctx.fillText(c, (i + 0.5) * cw, py);
    }
  }
}

function addShape(ctx, shape, x, y, cs, d, gain, th) {
  if (shape === 'dot') {
    const r = cs * 0.56 * Math.sqrt(d) * gain;
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, 6.2831853);
    return;
  }
  let hw;
  let hh;
  let ang = th;
  if (shape === 'square') {
    hw = hh = cs * 0.54 * Math.sqrt(d) * gain;
  } else if (shape === 'diamond') {
    hw = hh = cs * 0.58 * Math.sqrt(d) * gain;
    ang = th + Math.PI / 4;
  } else {
    hw = cs * 0.52;
    hh = cs * 0.5 * d * gain;
  }
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const hwc = hw * c;
  const hws = hw * s;
  const hhc = hh * c;
  const hhs = hh * s;
  ctx.moveTo(x - hwc + hhs, y - hws - hhc);
  ctx.lineTo(x + hwc + hhs, y + hws - hhc);
  ctx.lineTo(x + hwc - hhs, y + hws + hhc);
  ctx.lineTo(x - hwc - hhs, y - hws + hhc);
  ctx.closePath();
}

function paintHalftone(ctx, W, H, g, S) {
  const { cols, rows, L, M, pool } = g;
  const cs = W / cols;
  const th = (S.rot * Math.PI) / 180;
  const co = Math.cos(th);
  const si = Math.sin(th);
  const lighter = inkLighter(S);
  const gain = S.gain / 100;
  const mix = S.mix / 100;
  const gradInk = S.gradInk;
  const uni = !gradInk && mix === 0;
  const liRgb = hex2(S.li);
  const lut = pool.lut;
  const cx = W * 0.5;
  const cy = H * 0.5;
  const nm = Math.ceil(Math.hypot(W, H) * 0.5 / cs) + 1;
  const wLimit = W + cs;
  const hLimit = H + cs;
  const colsOverW = cols / W;
  const rowsOverH = rows / H;

  let lastRgb = -1;
  if (uni) {
    ctx.fillStyle = S.li;
    ctx.beginPath();
  }

  for (let j = -nm; j <= nm; j++) {
    const ly = j * cs;
    const baseX = cx - ly * si;
    const baseY = cy + ly * co;
    for (let i = -nm; i <= nm; i++) {
      const lx = i * cs;
      const x = baseX + lx * co;
      const y = baseY + lx * si;
      if (x < -cs || y < -cs || x > wLimit || y > hLimit) continue;
      const gx = clamp((x * colsOverW) | 0, 0, cols - 1);
      const gy = clamp((y * rowsOverH) | 0, 0, rows - 1);
      const p = gy * cols + gx;
      if (!M[p]) continue;
      const d = lighter ? L[p] : 1 - L[p];
      if (d < 0.03) continue;

      if (!uni) {
        const rgb = computeCellRgb(g, p, lut, liRgb, gradInk, mix);
        if (rgb !== lastRgb) {
          if (lastRgb !== -1) ctx.fill();
          lastRgb = rgb;
          ctx.fillStyle = `rgb(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255})`;
          ctx.beginPath();
        }
      }
      addShape(ctx, S.shape, x, y, cs, d, gain, th);
    }
  }

  if (uni || lastRgb !== -1) {
    ctx.fill();
  }
}

function overlays(ctx, W, H, S) {
  if (S.scan > 0) {
    const p = Math.max(2, Math.round(W / 300));
    ctx.fillStyle = `rgba(0,0,0,${(S.scan / 100) * 0.5})`;
    ctx.beginPath();
    for (let y = 0; y < H; y += p * 2) {
      ctx.rect(0, y, W, p);
    }
    ctx.fill();
  }
  if (S.grain > 0) {
    const tile = getNoiseTile();
    const k = Math.max(1, W / 900);
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = (S.grain / 100) * 0.6;
    ctx.scale(k, k);
    ctx.fillStyle = ctx.createPattern(tile, 'repeat');
    ctx.fillRect(0, 0, W / k + 1, H / k + 1);
    ctx.restore();
  }
  if (S.vig > 0) {
    const gr = ctx.createRadialGradient(
      W / 2,
      H / 2,
      Math.min(W, H) * 0.3,
      W / 2,
      H / 2,
      Math.hypot(W, H) / 2
    );
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, `rgba(0,0,0,${(S.vig / 100) * 0.85})`);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
  }
}

export function renderFrame(cv, W, H, S, src, pipeline) {
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('canvas');

  const g = pipeline.sampleGrid(S, src, W, H);
  buildLut(S, g.pool.lut, g.pool.lut32);

  ctx.fillStyle = S.sh;
  ctx.fillRect(0, 0, W, H);

  if (S.mode === 'dither') paintDither(ctx, W, H, g, S);
  else if (S.mode === 'ascii') paintAscii(ctx, W, H, g, S);
  else paintHalftone(ctx, W, H, g, S);

  overlays(ctx, W, H, S);
}

export function paintOriginal(cv, W, H, S, src) {
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, W, H);
  const [w, h] = fitWH(S, src, W, H);
  const dw = w * W;
  const dh = h * H;
  let m = src.mips[0];
  for (const c of src.mips) {
    if (c.width >= dw) m = c;
  }
  x.imageSmoothingQuality = 'high';
  x.drawImage(m, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

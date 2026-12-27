import { ASPECT, clamp } from './state.js';

export function hex2(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function lum(c) {
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
}

export function rngf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBayerMatrix(n) {
  let m = [
    [0, 2],
    [3, 1],
  ];
  while (m.length < n) {
    const s = m.length;
    const o = [];
    for (let y = 0; y < s * 2; y++) {
      const row = [];
      for (let x = 0; x < s * 2; x++) {
        const v = m[y % s][x % s] * 4;
        const q = (y / s) | 0;
        const p = (x / s) | 0;
        row.push(v + (q === 0 ? (p === 0 ? 0 : 2) : p === 0 ? 3 : 1));
      }
      o.push(row);
    }
    m = o;
  }
  const flat = m.flat();
  const denom = n * n;
  const out = new Float32Array(flat.length);
  for (let i = 0; i < flat.length; i++) {
    out[i] = (flat[i] + 0.5) / denom;
  }
  return out;
}

export const B4_NORM = buildBayerMatrix(4);
export const B8_NORM = buildBayerMatrix(8);

export const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

export function packRgba32(r, g, b, a = 255) {
  if (IS_LITTLE_ENDIAN) {
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

export function frameDims(S, src) {
  let w;
  let h;
  if (S.sizeKey === 'orig') {
    w = src.ow;
    h = src.oh;
  } else if (S.sizeKey === 'custom') {
    w = S.cw;
    h = S.ch;
  } else {
    [w, h] = S.sizeKey.split('x').map(Number);
  }
  const k = Math.min(1, 8192 / Math.max(w, h));
  w = Math.round(w * k);
  h = Math.round(h * k);
  return [clamp(w, 16, 8192), clamp(h, 16, 8192)];
}

export function fitWH(S, src, fw, fh) {
  if (S.fit === 'stretch') return [1, 1];
  const Fa = fw / fh;
  const Sa = src.ow / src.oh;
  const cover = S.fit === 'cover';
  return (Sa > Fa) === cover ? [Sa / Fa, 1] : [1, Fa / Sa];
}

export function boxBlur(src, dst, tmp, w, h, r) {
  const n = w * h;
  if (r < 1) {
    dst.set(src.subarray(0, n));
    return dst;
  }
  const invD = 1 / (2 * r + 1);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    let s = 0;
    for (let x = -r; x <= r; x++) {
      const cx = x < 0 ? 0 : x >= w ? w - 1 : x;
      s += src[row + cx];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s * invD;
      const rx = x + r + 1;
      const lx = x - r;
      const addIdx = rx >= w ? w - 1 : rx;
      const subIdx = lx < 0 ? 0 : lx;
      s += src[row + addIdx] - src[row + subIdx];
    }
  }

  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) {
      const cy = y < 0 ? 0 : y >= h ? h - 1 : y;
      s += tmp[cy * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = s * invD;
      const ry = y + r + 1;
      const ly = y - r;
      const addRow = ry >= h ? h - 1 : ry;
      const subRow = ly < 0 ? 0 : ly;
      s += tmp[addRow * w + x] - tmp[subRow * w + x];
    }
  }

  return dst;
}

export function sobel(src, dst, w, h) {
  const n = w * h;
  dst.fill(0, 0, n);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const tl = src[i - w - 1];
      const tc = src[i - w];
      const tr = src[i - w + 1];
      const ml = src[i - 1];
      const mr = src[i + 1];
      const bl = src[i + w - 1];
      const bc = src[i + w];
      const br = src[i + w + 1];
      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.hypot(gx, gy) * 0.7;
      dst[i] = mag > 1 ? 1 : mag;
    }
  }
  return dst;
}

export function createBufferPool() {
  return {
    cap: 0,
    baseL: new Float32Array(0),
    adjL: new Float32Array(0),
    workA: new Float32Array(0),
    workB: new Float32Array(0),
    blurTmp: new Float32Array(0),
    edgeOut: new Float32Array(0),
    R: new Uint8Array(0),
    G: new Uint8Array(0),
    B: new Uint8Array(0),
    M: new Uint8Array(0),
    ditherQ: new Float32Array(0),
    ditherErr: new Float32Array(0),
    asciiIdx: new Int16Array(0),
    hist: new Uint32Array(256),
    lut: new Uint8ClampedArray(768),
    lut32: new Uint32Array(256),
  };
}

export function ensurePoolCapacity(pool, n) {
  if (n <= pool.cap) return;
  const nextCap = Math.max(n, Math.ceil(pool.cap * 1.5));
  pool.cap = nextCap;
  pool.baseL = new Float32Array(nextCap);
  pool.adjL = new Float32Array(nextCap);
  pool.workA = new Float32Array(nextCap);
  pool.workB = new Float32Array(nextCap);
  pool.blurTmp = new Float32Array(nextCap);
  pool.edgeOut = new Float32Array(nextCap);
  pool.R = new Uint8Array(nextCap);
  pool.G = new Uint8Array(nextCap);
  pool.B = new Uint8Array(nextCap);
  pool.M = new Uint8Array(nextCap);
  pool.ditherQ = new Float32Array(nextCap);
  pool.ditherErr = new Float32Array(nextCap);
  pool.asciiIdx = new Int16Array(nextCap);
}

export function adjustLuminance(baseL, M, outL, w, h, S, pool) {
  const n = w * h;
  ensurePoolCapacity(pool, n);
  let cur = baseL;

  if (S.auto) {
    const hist = pool.hist;
    hist.fill(0);
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      if (M[i]) {
        const bin = (cur[i] * 255) | 0;
        hist[bin < 0 ? 0 : bin > 255 ? 255 : bin]++;
        cnt++;
      }
    }
    if (cnt > 0) {
      let s = 0;
      let lo = 0;
      let hi = 255;
      const cut = cnt * 0.01;
      for (let i = 0; i < 256; i++) {
        s += hist[i];
        if (s >= cut) {
          lo = i;
          break;
        }
      }
      s = 0;
      for (let i = 255; i >= 0; i--) {
        s += hist[i];
        if (s >= cut) {
          hi = i;
          break;
        }
      }
      if (hi - lo > 5) {
        const l = lo / 255;
        const invSpan = 1 / (hi / 255 - l);
        const dst = pool.workA;
        for (let i = 0; i < n; i++) {
          dst[i] = (cur[i] - l) * invSpan;
        }
        cur = dst;
      }
    }
  }

  const bl = Math.round(S.blur);
  if (bl >= 1) {
    const dst = cur === pool.workA ? pool.workB : pool.workA;
    boxBlur(cur, dst, pool.blurTmp, w, h, bl);
    cur = dst;
  }

  if (S.sharp > 0) {
    const blurred = cur === pool.workA ? pool.workB : pool.workA;
    boxBlur(cur, blurred, pool.blurTmp, w, h, 1);
    const k = (S.sharp / 100) * 2.5;
    const dst = cur === pool.workA ? pool.workA : pool.workB;
    for (let i = 0; i < n; i++) {
      const v = cur[i];
      dst[i] = v + k * (v - blurred[i]);
    }
    cur = dst;
  }

  if (S.edge > 0) {
    const e = sobel(cur, pool.edgeOut, w, h);
    const k = (S.edge / 100) * 1.5;
    const dst = cur === pool.workA ? pool.workA : pool.workB;
    for (let i = 0; i < n; i++) {
      dst[i] = cur[i] + k * e[i];
    }
    cur = dst;
  }

  const bk = S.black / 100;
  const wh = Math.max(bk + 0.02, S.white / 100);
  const invRange = 1 / (wh - bk);
  const c = S.contrast >= 0 ? 1 + S.contrast / 50 : 1 + S.contrast / 110;
  const br = S.bright / 100;
  const gm = 1 / S.gamma;
  const na = S.noise / 100;
  const inv = S.invert;
  const rnd = na > 0 ? rngf(S.seed * 7919 + 1) : null;

  for (let i = 0; i < n; i++) {
    if (!M[i]) {
      outL[i] = 0;
      continue;
    }
    let v = (cur[i] - bk) * invRange + br;
    v = (v - 0.5) * c + 0.5;
    if (v <= 0) v = 0;
    else if (v >= 1) v = 1;
    else if (gm !== 1) v = Math.pow(v, gm);

    if (inv) v = 1 - v;
    if (rnd !== null) {
      v += (rnd() - 0.5) * na;
      if (v < 0) v = 0;
      else if (v > 1) v = 1;
    }
    outL[i] = v;
  }
}

export function buildLut(S, lutOut, lut32Out) {
  const a = hex2(S.sh);
  const b = hex2(S.li);
  const m = S.useMid ? hex2(S.mid) : null;
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let p;
    let q;
    let u;
    if (m) {
      if (t < 0.5) {
        p = a;
        q = m;
        u = t * 2;
      } else {
        p = m;
        q = b;
        u = (t - 0.5) * 2;
      }
    } else {
      p = a;
      q = b;
      u = t;
    }
    const r = (p[0] + (q[0] - p[0]) * u) | 0;
    const g = (p[1] + (q[1] - p[1]) * u) | 0;
    const bl = (p[2] + (q[2] - p[2]) * u) | 0;
    const o = i * 3;
    lutOut[o] = r;
    lutOut[o + 1] = g;
    lutOut[o + 2] = bl;
    if (lut32Out) {
      lut32Out[i] = packRgba32(r, g, bl, 255);
    }
  }
  return lutOut;
}

export function ditherQ(L, w, h, S, pool) {
  const n = w * h;
  ensurePoolCapacity(pool, n);
  const q = pool.ditherQ;
  const levels = S.levels;
  const k = levels - 1;
  const invK = 1 / k;
  const a = S.algo;

  if (a === 'fs' || a === 'atkinson') {
    const e = pool.ditherErr;
    e.set(L.subarray(0, n));
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const rev = a === 'fs' && (y & 1) !== 0;
      for (let xx = 0; xx < w; xx++) {
        const x = rev ? w - 1 - xx : xx;
        const i = row + x;
        const o = e[i];
        let nv = Math.round(o * k) * invK;
        if (nv < 0) nv = 0;
        else if (nv > 1) nv = 1;
        q[i] = nv;
        const er = o - nv;
        if (a === 'fs') {
          const d = rev ? -1 : 1;
          if (x + d >= 0 && x + d < w) e[i + d] += er * (7 / 16);
          if (y + 1 < h) {
            if (x - d >= 0 && x - d < w) e[i + w - d] += er * (3 / 16);
            e[i + w] += er * (5 / 16);
            if (x + d >= 0 && x + d < w) e[i + w + d] += er * (1 / 16);
          }
        } else {
          const f = er * 0.125;
          if (x + 1 < w) e[i + 1] += f;
          if (x + 2 < w) e[i + 2] += f;
          if (y + 1 < h) {
            if (x > 0) e[i + w - 1] += f;
            e[i + w] += f;
            if (x + 1 < w) e[i + w + 1] += f;
          }
          if (y + 2 < h) e[i + 2 * w] += f;
        }
      }
    }
    return q;
  }

  const rnd = a === 'noise' ? rngf(S.seed * 104729 + 3) : null;
  const tw = (Math.PI * 2) / S.screenP;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const b4Row = (y & 3) * 4;
    const b8Row = (y & 7) * 8;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      let t;
      if (a === 'bayer4') t = B4_NORM[b4Row + (x & 3)];
      else if (a === 'bayer8') t = B8_NORM[b8Row + (x & 7)];
      else if (a === 'dots') {
        const u = (x + y) * 0.7071;
        const v = (x - y) * 0.7071;
        t = 0.5 - 0.25 * (Math.cos(u * tw) + Math.cos(v * tw));
      } else if (rnd !== null) {
        t = rnd();
      } else {
        t = 0.5;
      }
      const val = L[i] * k;
      const fl = val | 0;
      const f = val - fl;
      const res = (fl + (f > t ? 1 : 0)) * invK;
      q[i] = res > 1 ? 1 : res;
    }
  }
  return q;
}

export function asciiPlan(L, M, len, rampChars, lighter, outIdx) {
  const n = rampChars.length;
  for (let i = 0; i < len; i++) {
    if (!M[i]) {
      outIdx[i] = -1;
      continue;
    }
    const v = lighter ? L[i] : 1 - L[i];
    const k = (v * n) | 0;
    outIdx[i] = k >= n ? n - 1 : k < 0 ? 0 : k;
  }
  return outIdx;
}

export function createPipeline() {
  const pool = createBufferPool();
  const gcv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let gctx = null;
  let gridKey = '';
  let adjKey = '';
  let cachedCols = 0;
  let cachedRows = 0;

  function sampleGrid(S, src, fw, fh) {
    const cols = S.cols[S.mode];
    const a = S.mode === 'ascii' ? ASPECT : 1;
    const rows = Math.max(1, Math.round((cols * fh) / fw / a));
    const nextGridKey = `${src.id}|${cols}x${rows}|${fw}x${fh}|${S.fit}`;

    if (nextGridKey !== gridKey) {
      const [w, h] = fitWH(S, src, fw, fh);
      const dw = w * cols;
      const dh = h * rows;
      const dx = (cols - dw) / 2;
      const dy = (rows - dh) / 2;
      let m = src.mips[0];
      for (const c of src.mips) {
        if (c.width >= dw * 2) m = c;
      }
      gcv.width = cols;
      gcv.height = rows;
      if (!gctx) {
        gctx = gcv.getContext('2d', { willReadFrequently: true });
      }
      gctx.clearRect(0, 0, cols, rows);
      gctx.imageSmoothingEnabled = true;
      gctx.imageSmoothingQuality = 'high';
      gctx.drawImage(m, dx, dy, dw, dh);

      const d = gctx.getImageData(0, 0, cols, rows).data;
      const n = cols * rows;
      ensurePoolCapacity(pool, n);
      const { baseL, R, G, B, M } = pool;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        const r = d[o];
        const g = d[o + 1];
        const b = d[o + 2];
        R[i] = r;
        G[i] = g;
        B[i] = b;
        M[i] = d[o + 3] > 127 ? 1 : 0;
        baseL[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      }
      cachedCols = cols;
      cachedRows = rows;
      gridKey = nextGridKey;
      adjKey = '';
    }

    const nextAdjKey = `${gridKey}|${S.bright}|${S.contrast}|${S.gamma}|${S.black}|${S.white}|${S.sharp}|${S.blur}|${S.edge}|${S.noise}|${S.invert ? 1 : 0}|${S.auto ? 1 : 0}|${S.seed}`;
    if (nextAdjKey !== adjKey) {
      adjustLuminance(pool.baseL, pool.M, pool.adjL, cachedCols, cachedRows, S, pool);
      adjKey = nextAdjKey;
    }

    return {
      cols: cachedCols,
      rows: cachedRows,
      L: pool.adjL,
      R: pool.R,
      G: pool.G,
      B: pool.B,
      M: pool.M,
      pool,
    };
  }

  return {
    pool,
    sampleGrid,
    resetCache() {
      gridKey = '';
      adjKey = '';
    },
  };
}

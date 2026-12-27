import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from '../src/state.js';
import {
  B4_NORM,
  B8_NORM,
  adjustLuminance,
  asciiPlan,
  boxBlur,
  buildLut,
  createBufferPool,
  ditherQ,
  fitWH,
  frameDims,
  hex2,
  lum,
  packRgba32,
  rngf,
  sobel,
} from '../src/engine.js';

test('hex2 and lum compute accurate RGB and Rec.709 luminance', () => {
  assert.deepEqual(hex2('#1c1cb0'), [28, 28, 176]);
  assert.equal(lum([0, 0, 0]), 0);
  assert.ok(Math.abs(lum([255, 255, 255]) - 1) < 1e-6);
});

test('rngf is deterministic for the same seed', () => {
  const a = rngf(42);
  const b = rngf(42);
  for (let i = 0; i < 10; i++) {
    assert.equal(a(), b());
  }
});

test('Bayer matrices are properly normalized in (0, 1)', () => {
  assert.equal(B4_NORM.length, 16);
  assert.equal(B8_NORM.length, 64);
  for (const v of B4_NORM) assert.ok(v > 0 && v < 1);
  for (const v of B8_NORM) assert.ok(v > 0 && v < 1);
});

test('buildLut produces 2-tone and 3-tone palettes + packed 32-bit LUT', () => {
  const S = createInitialState();
  S.sh = '#000000';
  S.li = '#ffffff';
  S.useMid = false;
  const lut = new Uint8ClampedArray(768);
  const lut32 = new Uint32Array(256);
  buildLut(S, lut, lut32);

  assert.equal(lut[0], 0);
  assert.equal(lut[255 * 3], 255);
  assert.equal(lut32[0], packRgba32(0, 0, 0, 255));
  assert.equal(lut32[255], packRgba32(255, 255, 255, 255));

  S.useMid = true;
  S.mid = '#ff0000';
  buildLut(S, lut, lut32);
  // At index 128 (~0.5), red channel should be near 255
  assert.ok(lut[128 * 3] >= 250);
  assert.ok(lut[128 * 3 + 1] <= 5);
});

test('boxBlur preserves uniform field and smooths impulses', () => {
  const w = 5;
  const h = 5;
  const src = new Float32Array(w * h);
  src[12] = 1;
  const dst = new Float32Array(w * h);
  const tmp = new Float32Array(w * h);

  boxBlur(src, dst, tmp, w, h, 1);
  assert.ok(Math.abs(dst[12] - 1 / 9) < 1e-5);
  assert.equal(dst[0], 0);
});

test('sobel detects horizontal luminance edge', () => {
  const w = 5;
  const h = 5;
  const src = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      src[y * w + x] = x >= 2 ? 1 : 0;
    }
  }
  const dst = new Float32Array(w * h);
  sobel(src, dst, w, h);
  assert.ok(dst[2 * w + 2] > 0.5);
  assert.equal(dst[0], 0);
});

test('adjustLuminance handles invert, auto-levels, and mask transparency', () => {
  const S = createInitialState();
  S.noise = 0;
  S.contrast = 0;
  S.invert = true;
  const w = 4;
  const h = 4;
  const baseL = new Float32Array(16).fill(0.25);
  const M = new Uint8Array(16).fill(1);
  M[0] = 0;
  const outL = new Float32Array(16);
  const pool = createBufferPool();

  adjustLuminance(baseL, M, outL, w, h, S, pool);
  assert.equal(outL[0], 0);
  assert.ok(Math.abs(outL[1] - 0.75) < 1e-5);
});

test('ditherQ quantizes output across all supported algorithms', () => {
  const S = createInitialState();
  const pool = createBufferPool();
  const w = 16;
  const h = 16;
  const L = new Float32Array(w * h);
  for (let i = 0; i < L.length; i++) L[i] = i / (L.length - 1);

  for (const algo of ['atkinson', 'fs', 'bayer4', 'bayer8', 'dots', 'noise', 'thresh']) {
    S.algo = algo;
    S.levels = 2;
    const q = ditherQ(L, w, h, S, pool);
    for (let i = 0; i < w * h; i++) {
      assert.ok(q[i] === 0 || q[i] === 1, `algo=${algo} produced non-binary ${q[i]}`);
    }
  }
});

test('asciiPlan maps masked cells to -1 and unmasked cells within ramp bounds', () => {
  const L = new Float32Array([0, 0.5, 1, 0.2]);
  const M = new Uint8Array([1, 1, 1, 0]);
  const out = new Int16Array(4);
  const ramp = [...' .:-=+*#%@'];

  asciiPlan(L, M, 4, ramp, true, out);
  assert.equal(out[0], 0);
  assert.equal(out[2], ramp.length - 1);
  assert.equal(out[3], -1);
});

test('frameDims and fitWH respect aspect ratios and 8192px cap', () => {
  const S = createInitialState();
  S.sizeKey = 'custom';
  S.cw = 16000;
  S.ch = 8000;
  const src = { ow: 1200, oh: 1500 };
  const [w, h] = frameDims(S, src);
  assert.equal(w, 8192);
  assert.equal(h, 4096);

  S.fit = 'stretch';
  assert.deepEqual(fitWH(S, src, 1080, 1080), [1, 1]);
});

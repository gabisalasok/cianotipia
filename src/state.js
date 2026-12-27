export const ASPECT = 1 / 0.6;

export const COLS = Object.freeze({
  dither: [60, 900, 10],
  ascii: [24, 240, 2],
  halftone: [16, 200, 2],
});

export const ADJ_DEFAULTS = Object.freeze({
  bright: 0,
  contrast: 15,
  gamma: 1,
  black: 0,
  white: 100,
  sharp: 0,
  blur: 0,
  edge: 0,
  noise: 8,
  invert: false,
  auto: false,
  scan: 0,
  grain: 0,
  vig: 0,
});

export const PRESETS = Object.freeze([
  ['Cianotipia', '#1c1cb0', '#c7c9d8', null],
  ['Azul Prusia', '#06264a', '#e8f1f6', '#1b6aa8'],
  ['Tinta sobre papel', '#efeadb', '#1a1a2e', null],
  ['Rosa riso', '#2a1a6e', '#ff6aa8', null],
  ['Fósforo', '#04140a', '#7dffa8', null],
  ['Ámbar', '#1a0d03', '#ffd08a', '#9a4a0f'],
  ['Sepia', '#2b1d14', '#e9d6b8', null],
  ['Monocromo', '#000000', '#ffffff', null],
]);

export const SIZES = Object.freeze([
  ['orig', 'Original'],
  ['1080x1080', 'Cuadrado · 1080 × 1080'],
  ['1080x1350', 'Retrato 4:5 · 1080 × 1350'],
  ['1080x1920', 'Vertical 9:16 · 1080 × 1920'],
  ['1920x1080', 'Horizontal 16:9 · 1920 × 1080'],
  ['1200x630', 'Social · 1200 × 630'],
  ['2048x2048', 'Cuadrado · 2048 × 2048'],
  ['2480x3508', 'A4 a 300 ppp · 2480 × 3508'],
  ['3840x2160', '4K · 3840 × 2160'],
  ['2160x3840', '4K vertical · 2160 × 3840'],
  ['custom', 'Personalizado'],
]);

export const RAMPS = Object.freeze({
  classic: ' .:-=+*#%@',
  detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  blocks: ' ░▒▓█',
  minimal: ' .oO@',
  symbols: ' ·:+×#',
});

export function createInitialState() {
  return {
    mode: 'dither',
    cols: { dither: 340, ascii: 110, halftone: 90 },
    algo: 'atkinson',
    levels: 2,
    screenP: 6,
    ramp: 'classic',
    customRamp: ' .:-=+*#%@',
    font: 'JetBrains Mono',
    shape: 'dot',
    gain: 100,
    rot: 45,
    sh: '#1c1cb0',
    mid: '#4a4ad8',
    useMid: false,
    li: '#c7c9d8',
    mix: 0,
    gradInk: false,
    seed: 7,
    sizeKey: 'orig',
    cw: 1080,
    ch: 1080,
    fit: 'cover',
    fmt: 'png',
    q: 92,
    ...ADJ_DEFAULTS,
  };
}

export function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

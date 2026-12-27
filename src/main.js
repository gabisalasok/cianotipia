import {
  ADJ_DEFAULTS,
  COLS,
  PRESETS,
  clamp,
  createInitialState,
} from './state.js';
import {
  asciiPlan,
  createPipeline,
  frameDims,
} from './engine.js';
import {
  createSourceFromImage,
  makeSampleCanvas,
  verifyAndDecodeFile,
} from './image.js';
import {
  getRamp,
  inkLighter,
  paintOriginal,
  renderFrame,
} from './renderers.js';
import {
  sanitizeFilename,
  sanitizeHexColor,
  sanitizeRamp,
  sha256Hex,
} from './security.js';
import { buildUI } from './ui.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const S = createInitialState();
buildUI($('#panes'));

const previewPipeline = createPipeline();
const exportPipeline = createPipeline();

let src = null;
let showOrig = false;
let raf = 0;
let sayT = 0;
let fbUrl = null;
const fontOk = new Set();

const cv = $('#cv');
const stage = $('#stage');

function say(m, err = false) {
  const s = $('#status');
  s.textContent = m;
  s.classList.toggle('err', !!err);
  clearTimeout(sayT);
  if (m) {
    sayT = setTimeout(() => {
      s.textContent = '';
    }, 9000);
  }
}

function updateSourceInfo() {
  if (!src) return;
  const label = src.sample ? 'Imagen de ejemplo' : src.name;
  $('#srcInfo').textContent = `${label} · ${src.ow} × ${src.oh} px`;
  const sec = src.securityMeta;
  $('#secDetail').textContent = sec
    ? `Firma ${sec.format} (${sec.signature}) verificada · 100% local · EXIF eliminado al exportar`
    : 'Generada localmente · Sin red · EXIF eliminado al exportar';
}

function setSource(nextSrc) {
  src = nextSrc;
  previewPipeline.resetCache();
  exportPipeline.resetCache();
  updateSourceInfo();
}

function dirty() {
  if (!raf) {
    raf = requestAnimationFrame(() => {
      raf = 0;
      renderPreview();
    });
  }
}

function updateInfo() {
  if (!src) return;
  const [W, H] = frameDims(S, src);
  const modeLabel = S.mode === 'dither' ? 'Tramado' : S.mode === 'ascii' ? 'ASCII' : 'Halftone';
  $('#info').textContent = `${modeLabel} · salida ${W} × ${H} px`;
  const mp = ((W * H) / 1e6).toFixed(1);
  $('#outSize').textContent = `${W} × ${H} px · ${mp} MP${
    W * H > 16.7e6 ? ' · en móviles se reducirá si el navegador no lo admite' : ''
  }`;
  const o = $('#c_sizeKey option[value="orig"]');
  if (o) o.textContent = `Original · ${Math.round(src.ow)} × ${Math.round(src.oh)}`;
}

function renderPreview() {
  if (!src) return;
  const [fw, fh] = frameDims(S, src);
  const fa = fw / fh;
  const aw = stage.clientWidth - 2;
  const ah = stage.clientHeight - 2;
  if (aw < 10 || ah < 10) return;

  const pw = Math.min(aw, ah * fa);
  const ph = pw / fa;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let bw = pw * dpr;
  let bh = ph * dpr;
  const k = Math.min(1, 1600 / Math.max(bw, bh));
  bw = Math.max(8, Math.round(bw * k));
  bh = Math.max(8, Math.round(bh * k));

  cv.style.width = `${pw}px`;
  cv.style.height = `${ph}px`;

  try {
    if (showOrig) paintOriginal(cv, bw, bh, S, src);
    else renderFrame(cv, bw, bh, S, src, previewPipeline);
  } catch {
    say('No se pudo dibujar la vista previa.', true);
  }
  updateInfo();
}

const fmtOut = (k, v) => (k === 'gamma' ? Number(v).toFixed(2) : v);

function sync() {
  $$('[data-k]').forEach((el) => {
    const k = el.dataset.k;
    const v = k === 'cols' ? S.cols[S.mode] : S[k];
    if (k === 'cols') {
      const [mn, mx, st] = COLS[S.mode];
      el.min = mn;
      el.max = mx;
      el.step = st;
    }
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;

    const o = $(`#o_${k}`);
    if (o) o.textContent = fmtOut(k, v) + (el.dataset.unit || '');
    const h = $(`#h_${k}`);
    if (h) h.textContent = String(v).toUpperCase();
  });

  $$('[data-seg]').forEach((s) =>
    $$('button', s).forEach((b) =>
      b.setAttribute('aria-pressed', String(S[s.dataset.seg] === b.dataset.v))
    )
  );
  $$('[data-modes]').forEach(
    (e) => (e.hidden = !e.dataset.modes.split(' ').includes(S.mode))
  );
  $$('[data-algo]').forEach((e) => (e.hidden = S.algo !== e.dataset.algo));
  $$('[data-ramp]').forEach((e) => (e.hidden = S.ramp !== e.dataset.ramp));
  $$('[data-fmt]').forEach(
    (e) => (e.hidden = !e.dataset.fmt.split(' ').includes(S.fmt))
  );
  $$('[data-size]').forEach((e) => (e.hidden = S.sizeKey !== e.dataset.size));
  $('#btnExport').textContent = `Exportar ${S.fmt.toUpperCase()}`;
}

function readEl(el) {
  if (el.type === 'range' || el.type === 'number') return Number(el.value);
  if (el.type === 'checkbox') return el.checked;
  return el.value;
}

function applyControlChange(k, rawVal, el) {
  let v = rawVal;
  if (k === 'cw' || k === 'ch') {
    v = clamp(Math.round(Number(v) || 16), 16, 8192);
  } else if (k === 'sh' || k === 'mid' || k === 'li') {
    v = sanitizeHexColor(v, S[k]);
  } else if (k === 'customRamp') {
    v = sanitizeRamp(v, S.customRamp);
  }

  if (k === 'cols') S.cols[S.mode] = v;
  else S[k] = v;

  if (k === 'font') loadFont();

  if (
    k === 'ramp' ||
    k === 'algo' ||
    k === 'fmt' ||
    k === 'sizeKey' ||
    el.type === 'checkbox' ||
    el.type === 'color'
  ) {
    sync();
  } else {
    const o = $(`#o_${k}`);
    if (o) o.textContent = fmtOut(k, v) + (el.dataset.unit || '');
    const h = $(`#h_${k}`);
    if (h) h.textContent = String(v).toUpperCase();
  }
  dirty();
}

$$('[data-k]').forEach((el) => {
  const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
  el.addEventListener(ev, () => {
    applyControlChange(el.dataset.k, readEl(el), el);
  });
});

$$('[data-seg]').forEach((s) =>
  s.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = s.dataset.seg;
    S[k] = b.dataset.v;
    sync();
    if (k === 'mode') loadFont();
    dirty();
  })
);

$('#presets').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  const p = PRESETS[Number(b.dataset.p)];
  if (!p) return;
  S.sh = p[1];
  S.li = p[2];
  if (p[3]) {
    S.mid = p[3];
    S.useMid = true;
  } else {
    S.useMid = false;
  }
  sync();
  dirty();
});

$('#btnSwap').addEventListener('click', () => {
  [S.sh, S.li] = [S.li, S.sh];
  sync();
  dirty();
});

$('#btnSeed').addEventListener('click', () => {
  S.seed++;
  dirty();
});

$('#btnReset').addEventListener('click', () => {
  Object.assign(S, ADJ_DEFAULTS);
  sync();
  dirty();
});

$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  $$('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === b)));
  $$('.pane').forEach((p) => (p.hidden = p.id !== `p_${b.dataset.tab}`));
});

async function loadFont() {
  if (S.mode !== 'ascii' || S.font === 'ui-monospace' || fontOk.has(S.font)) return;
  try {
    await document.fonts.load(`16px "${S.font}"`);
    await document.fonts.load(`16px "${S.font}"`, '░▒▓█·');
  } catch {
    // Graceful fallback to system monospace
  }
  fontOk.add(S.font);
  dirty();
}

async function handleFile(file) {
  if (!file) return;
  try {
    const decoded = await verifyAndDecodeFile(file);
    setSource(decoded);
    sync();
    dirty();
    say(`Imagen cargada · ${decoded.securityMeta.format} verificado`);
  } catch (err) {
    say(err?.message || 'No se pudo leer la imagen.', true);
  }
}

$('#file').addEventListener('change', (e) => {
  handleFile(e.target.files[0]);
  e.target.value = '';
});

$('#btnSample').addEventListener('click', () => {
  setSource(createSourceFromImage(makeSampleCanvas(), 'ejemplo', true));
  sync();
  dirty();
});

['dragenter', 'dragover'].forEach((t) =>
  window.addEventListener(t, (e) => {
    e.preventDefault();
    stage.classList.add('drag');
  })
);

['dragleave', 'drop'].forEach((t) =>
  window.addEventListener(t, (e) => {
    e.preventDefault();
    if (
      t === 'drop' ||
      e.target === document.documentElement ||
      !e.relatedTarget
    ) {
      stage.classList.remove('drag');
    }
  })
);

window.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (f) handleFile(f);
});

window.addEventListener('paste', (e) => {
  const it = [...(e.clipboardData?.items || [])].find((x) => x.kind === 'file');
  if (it) handleFile(it.getAsFile());
});

const bo = $('#btnOrig');
const holdOn = (e) => {
  e.preventDefault();
  showOrig = true;
  dirty();
};
const holdOff = () => {
  if (showOrig) {
    showOrig = false;
    dirty();
  }
};
bo.addEventListener('pointerdown', holdOn);
['pointerup', 'pointerleave', 'pointercancel'].forEach((t) =>
  bo.addEventListener(t, holdOff)
);
bo.addEventListener('contextmenu', (e) => e.preventDefault());
bo.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') holdOn(e);
});
bo.addEventListener('keyup', holdOff);

function showFallback(blob) {
  if (fbUrl) URL.revokeObjectURL(fbUrl);
  fbUrl = URL.createObjectURL(blob);
  const im = document.createElement('img');
  im.src = fbUrl;
  im.alt = 'Imagen exportada';
  const p = document.createElement('p');
  p.className = 'hint';
  p.textContent = 'Mantén pulsada la imagen para guardarla.';
  $('#fb').replaceChildren(im, p);
  const outTab = $$('.tab').find((t) => t.dataset.tab === 'out');
  if (outTab) outTab.click();
  $('#fb').scrollIntoView({ block: 'nearest' });
}

function triggerBrowserDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function saveFile(name, blob, showPreviewFallback) {
  try {
    const hash = await sha256Hex(blob);
    if (hash) {
      $('#outHash').textContent = `SHA-256: ${hash} · metadatos EXIF eliminados`;
    }
  } catch {
    // Ignore digest error on restricted contexts
  }

  try {
    triggerBrowserDownload(name, blob);
    say(`Listo · ${name}`);
    return true;
  } catch {
    if (showPreviewFallback) {
      showFallback(blob);
      say('Descarga automática bloqueada. Usa la imagen de abajo.', true);
    } else {
      say('No se pudo descargar el archivo en esta vista.', true);
    }
    return false;
  }
}

async function doExport() {
  const btns = [$('#btnExport'), $('#btnExport2')];
  btns.forEach((b) => (b.disabled = true));
  say('Preparando imagen…');

  try {
    await loadFont();
    const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[S.fmt];
    const [W0, H0] = frameDims(S, src);
    const mobile = /iP(hone|ad|od)|Android/i.test(navigator.userAgent);
    const maxPx = mobile ? 16.7e6 : 100e6;
    let s = W0 * H0 > maxPx ? Math.sqrt(maxPx / (W0 * H0)) : 1;
    let res = null;
    const exportCanvas = document.createElement('canvas');

    for (let t = 0; t < 5 && !res; t++, s *= 0.75) {
      const W = Math.round(W0 * s);
      const H = Math.round(H0 * s);
      try {
        renderFrame(exportCanvas, W, H, S, src, exportPipeline);
        const b = await new Promise((resolve) =>
          exportCanvas.toBlob(resolve, mime, S.q / 100)
        );
        if (b && b.size > 0) res = { b, W, H };
      } catch {
        // Retry with smaller scale
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (!res) throw new Error('fail');
    const ext =
      res.b.type === 'image/jpeg'
        ? 'jpg'
        : res.b.type === 'image/webp'
        ? 'webp'
        : 'png';
    const base = sanitizeFilename(src.sample ? 'ejemplo' : src.name);
    const filename = `${base}-cianotipia-${res.W}x${res.H}.${ext}`;
    const ok = await saveFile(filename, res.b, true);
    if (ok && (res.W !== W0 || res.H !== H0)) {
      say(`Listo · se redujo a ${res.W} × ${res.H} px por el límite del dispositivo.`);
    }
  } catch {
    say('No se pudo generar la imagen. Prueba con un tamaño menor.', true);
  } finally {
    btns.forEach((b) => (b.disabled = false));
  }
}

async function doTxt() {
  const [W, H] = frameDims(S, src);
  const g = exportPipeline.sampleGrid(S, src, W, H);
  const ramp = [...getRamp(S)];
  const idx = asciiPlan(
    g.L,
    g.M,
    g.cols * g.rows,
    ramp,
    inkLighter(S),
    new Int16Array(g.cols * g.rows)
  );
  const rows = [];
  for (let j = 0; j < g.rows; j++) {
    let r = '';
    for (let i = 0; i < g.cols; i++) {
      const k = idx[j * g.cols + i];
      r += k < 0 ? ' ' : ramp[k];
    }
    rows.push(r.replace(/\s+$/, ''));
  }
  const base = sanitizeFilename(src.sample ? 'ejemplo' : src.name);
  const blob = new Blob([rows.join('\n')], { type: 'text/plain;charset=utf-8' });
  await saveFile(`${base}-ascii-${g.cols}x${g.rows}.txt`, blob, false);
}

$('#btnExport').addEventListener('click', doExport);
$('#btnExport2').addEventListener('click', doExport);
$('#btnTxt').addEventListener('click', doTxt);

const sig = $('#sig');
const NEAR = 70;
const distTo = (e) => {
  const r = sig.getBoundingClientRect();
  const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
  const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
  return Math.hypot(dx, dy);
};

window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  sig.classList.toggle('near', distTo(e) < NEAR);
});
window.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  sig.classList.toggle('near', distTo(e) < NEAR);
});
sig.addEventListener('click', (e) => {
  if (!sig.classList.contains('near')) {
    e.preventDefault();
    sig.classList.add('near');
  }
});
sig.addEventListener('focus', () => sig.classList.add('near'));
sig.addEventListener('blur', () => sig.classList.remove('near'));
document.documentElement.addEventListener('pointerleave', () =>
  sig.classList.remove('near')
);

setSource(createSourceFromImage(makeSampleCanvas(), 'ejemplo', true));
sync();
new ResizeObserver(() => dirty()).observe(stage);
if (document.fonts) {
  document.fonts.ready.then(() => dirty());
}
dirty();

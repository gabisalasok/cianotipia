import { PRESETS, SIZES } from './state.js';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'className') node.className = v;
    else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v)) {
        node.dataset[dk] = dv;
      }
    } else if (v === true) {
      node.setAttribute(k, '');
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const ch of children) {
    if (ch !== null && ch !== undefined) {
      node.append(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    }
  }
  return node;
}

function rng(k, labelText, min, max, step, unit = '') {
  return el(
    'label',
    { className: 'row', for: `c_${k}` },
    el('span', {}, labelText),
    el('output', { id: `o_${k}` }),
    el('input', {
      type: 'range',
      id: `c_${k}`,
      min,
      max,
      step,
      dataset: { k, unit },
    })
  );
}

function chk(k, labelText) {
  return el(
    'label',
    { className: 'chk' },
    el('input', { type: 'checkbox', id: `c_${k}`, dataset: { k } }),
    el('span', {}, labelText)
  );
}

function seg(k, labelText, options) {
  return el(
    'div',
    { className: 'fld' },
    el('span', {}, labelText),
    el(
      'div',
      { className: 'seg', role: 'group', dataset: { seg: k } },
      ...options.map(([v, t]) =>
        el('button', { type: 'button', dataset: { v } }, t)
      )
    )
  );
}

function sel(k, labelText, options) {
  return el(
    'label',
    { className: 'fld', for: `c_${k}` },
    el('span', {}, labelText),
    el(
      'select',
      { className: 'field', id: `c_${k}`, dataset: { k } },
      ...options.map(([v, t]) => el('option', { value: v }, t))
    )
  );
}

function colr(k, labelText) {
  return el(
    'label',
    { className: 'col', for: `c_${k}` },
    el('span', {}, labelText),
    el('input', { type: 'color', id: `c_${k}`, dataset: { k } }),
    el('code', { id: `h_${k}` })
  );
}

export function buildUI(panesRoot) {
  const secBadge = el(
    'div',
    { className: 'sec-badge', id: 'secInfo' },
    el('strong', {}, 'Privacidad local:'),
    el('span', { id: 'secDetail' }, 'Sin red · Verificación binaria · EXIF eliminado al exportar')
  );

  const paneImg = el(
    'section',
    { className: 'pane', id: 'p_img', role: 'tabpanel' },
    el(
      'div',
      { className: 'group' },
      el(
        'div',
        { className: 'btns' },
        el(
          'label',
          { className: 'btn primary' },
          'Cargar imagen',
          el('input', {
            type: 'file',
            id: 'file',
            accept: 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif',
            hidden: true,
          })
        ),
        el('button', { className: 'btn', id: 'btnSample', type: 'button' }, 'Imagen de ejemplo')
      ),
      el('p', { className: 'small', id: 'srcInfo' }),
      secBadge
    )
  );

  const paneTex = el(
    'section',
    { className: 'pane', id: 'p_tex', role: 'tabpanel', hidden: true },
    el(
      'div',
      { className: 'group' },
      seg('mode', 'Modo', [
        ['dither', 'Tramado'],
        ['ascii', 'ASCII'],
        ['halftone', 'Halftone'],
      ]),
      el(
        'div',
        { className: 'group', dataset: { modes: 'dither' } },
        sel('algo', 'Algoritmo', [
          ['atkinson', 'Atkinson (contraste alto)'],
          ['fs', 'Floyd–Steinberg (suave)'],
          ['bayer4', 'Bayer 4×4'],
          ['bayer8', 'Bayer 8×8'],
          ['dots', 'Trama de puntos'],
          ['noise', 'Ruido aleatorio'],
          ['thresh', 'Umbral'],
        ]),
        rng('levels', 'Niveles de tono', 2, 6, 1),
        el(
          'div',
          { dataset: { algo: 'dots' } },
          rng('screenP', 'Tamaño de punto', 3, 14, 1, ' celdas')
        )
      ),
      el(
        'div',
        { className: 'group', dataset: { modes: 'ascii' } },
        sel('ramp', 'Rampa de caracteres', [
          ['classic', 'Clásico'],
          ['detailed', 'Detallado'],
          ['blocks', 'Bloques'],
          ['minimal', 'Mínimo'],
          ['symbols', 'Símbolos'],
          ['custom', 'Personalizada'],
        ]),
        el(
          'label',
          { className: 'fld', for: 'c_customRamp', dataset: { ramp: 'custom' } },
          el('span', {}, 'De menos a más denso'),
          el('input', {
            className: 'field',
            type: 'text',
            id: 'c_customRamp',
            maxlength: 80,
            autocomplete: 'off',
            spellcheck: 'false',
            dataset: { k: 'customRamp' },
          })
        ),
        sel('font', 'Tipografía', [
          ['JetBrains Mono', 'JetBrains Mono'],
          ['Space Mono', 'Space Mono'],
          ['IBM Plex Mono', 'IBM Plex Mono'],
          ['ui-monospace', 'Sistema'],
        ])
      ),
      el(
        'div',
        { className: 'group', dataset: { modes: 'halftone' } },
        seg('shape', 'Forma', [
          ['dot', 'Punto'],
          ['square', 'Cuadrado'],
          ['diamond', 'Rombo'],
          ['line', 'Línea'],
        ]),
        rng('gain', 'Tamaño de la marca', 40, 140, 1, '%'),
        rng('rot', 'Ángulo de la trama', 0, 90, 1, '°')
      ),
      rng('cols', 'Densidad (columnas)', 60, 900, 10)
    )
  );

  const presetsWrap = el('div', { className: 'presets', id: 'presets' });
  PRESETS.forEach((p, i) => {
    const swatch = el('i');
    swatch.style.background = `linear-gradient(90deg,${p[1]},${p[3] || p[1]},${p[2]})`;
    presetsWrap.append(
      el('button', { className: 'chip', type: 'button', dataset: { p: i } }, swatch, p[0])
    );
  });

  const paneCol = el(
    'section',
    { className: 'pane', id: 'p_col', role: 'tabpanel', hidden: true },
    el('div', { className: 'group' }, el('h3', {}, 'Paletas'), presetsWrap),
    el(
      'div',
      { className: 'group' },
      el('h3', {}, 'Colores'),
      el('div', { className: 'colors' }, colr('sh', 'Sombras'), colr('mid', 'Medios'), colr('li', 'Luces')),
      chk('useMid', 'Usar color de medios (tres tonos)'),
      el(
        'div',
        { className: 'btns' },
        el('button', { className: 'btn small', id: 'btnSwap', type: 'button' }, 'Intercambiar sombras y luces')
      ),
      rng('mix', 'Mezclar color original', 0, 100, 1, '%'),
      el(
        'div',
        { dataset: { modes: 'ascii halftone' } },
        chk('gradInk', 'Tinta con degradado de la paleta')
      )
    )
  );

  const paneAdj = el(
    'section',
    { className: 'pane', id: 'p_adj', role: 'tabpanel', hidden: true },
    el(
      'div',
      { className: 'group' },
      el('h3', {}, 'Tono'),
      rng('bright', 'Brillo', -100, 100, 1),
      rng('contrast', 'Contraste', -100, 100, 1),
      rng('gamma', 'Gamma', 0.4, 2.5, 0.05),
      rng('black', 'Punto negro', 0, 60, 1, '%'),
      rng('white', 'Punto blanco', 40, 100, 1, '%'),
      chk('auto', 'Autoniveles'),
      chk('invert', 'Invertir')
    ),
    el(
      'div',
      { className: 'group' },
      el('h3', {}, 'Detalle'),
      rng('blur', 'Desenfoque', 0, 6, 1, ' celdas'),
      rng('sharp', 'Nitidez', 0, 100, 1),
      rng('edge', 'Contorno', 0, 100, 1),
      rng('noise', 'Grano en el tono', 0, 100, 1),
      el(
        'div',
        { className: 'btns' },
        el('button', { className: 'btn small', id: 'btnSeed', type: 'button' }, 'Regenerar grano')
      )
    ),
    el(
      'div',
      { className: 'group' },
      el('h3', {}, 'Acabado'),
      rng('scan', 'Líneas de escaneo', 0, 100, 1),
      rng('grain', 'Grano de película', 0, 100, 1),
      rng('vig', 'Viñeta', 0, 100, 1),
      el(
        'div',
        { className: 'btns' },
        el('button', { className: 'btn small', id: 'btnReset', type: 'button' }, 'Restablecer ajustes')
      )
    )
  );

  const paneOut = el(
    'section',
    { className: 'pane', id: 'p_out', role: 'tabpanel', hidden: true },
    el(
      'div',
      { className: 'group' },
      el('h3', {}, 'Tamaño'),
      sel('sizeKey', 'Lienzo', SIZES),
      el(
        'div',
        { className: 'nums', dataset: { size: 'custom' } },
        el(
          'label',
          { className: 'fld', for: 'c_cw' },
          el('span', {}, 'Ancho (px)'),
          el('input', {
            className: 'field',
            type: 'number',
            id: 'c_cw',
            min: 16,
            max: 8192,
            inputmode: 'numeric',
            dataset: { k: 'cw' },
          })
        ),
        el(
          'label',
          { className: 'fld', for: 'c_ch' },
          el('span', {}, 'Alto (px)'),
          el('input', {
            className: 'field',
            type: 'number',
            id: 'c_ch',
            min: 16,
            max: 8192,
            inputmode: 'numeric',
            dataset: { k: 'ch' },
          })
        )
      ),
      seg('fit', 'Encaje de la imagen', [
        ['cover', 'Cubrir'],
        ['contain', 'Contener'],
        ['stretch', 'Estirar'],
      ]),
      el('p', { className: 'small', id: 'outSize' })
    ),
    el(
      'div',
      { className: 'group' },
      el('h3', {}, 'Archivo'),
      seg('fmt', 'Formato', [
        ['png', 'PNG'],
        ['jpg', 'JPG'],
        ['webp', 'WEBP'],
      ]),
      el('div', { dataset: { fmt: 'jpg webp' } }, rng('q', 'Calidad', 50, 100, 1, '%')),
      el(
        'div',
        { className: 'btns' },
        el('button', { className: 'btn primary', id: 'btnExport2', type: 'button' }, 'Exportar imagen'),
        el(
          'button',
          { className: 'btn', id: 'btnTxt', type: 'button', dataset: { modes: 'ascii' } },
          'Exportar texto (.txt)'
        )
      ),
      el('p', { className: 'sec-hash', id: 'outHash' }),
      el('div', { id: 'fb' })
    )
  );

  panesRoot.replaceChildren(paneImg, paneTex, paneCol, paneAdj, paneOut);
}

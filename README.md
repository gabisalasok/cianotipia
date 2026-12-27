# Cianotipia

Editor web local estilo banco de revelado nocturno para convertir imágenes en tramas de **cianotipia**, **dither (tramado)**, **arte ASCII** y **halftone (semitonos)**. Funciona **100% en el navegador**, sin servidores, sin telemetría y con controles de ciberseguridad integrados.

## Capacidades principales

- **Tres motores de trama**:
  - **Tramado (Dither)**: Atkinson, Floyd–Steinberg (serpentina), Bayer 4×4, Bayer 8×8, trama de puntos, ruido aleatorio y umbral, con 2 a 6 niveles de tono.
  - **ASCII**: rampas predefinidas (`Clásico`, `Detallado`, `Bloques`, `Mínimo`, `Símbolos`) o rampa personalizada, tipografías monoespaciadas y exportación directa a `.txt`.
  - **Halftone**: formas (`Punto`, `Cuadrado`, `Rombo`, `Línea`), tamaño de marca y ángulo de trama configurable.
- **Color y tono**: 8 paletas listas (Cianotipia, Azul Prusia, Tinta sobre papel, Rosa riso, Fósforo, Ámbar, Sepia, Monocromo), modo bitono o tritono, mezcla con color original, autoniveles, brillo, contraste, gamma, punto negro/blanco, desenfoque, nitidez, contorno Sobel, grano, líneas de escaneo y viñeta.
- **Comparación y exportación**: botón *Mantén: ver original*, arrastrar y soltar o pegar desde el portapapeles, tamaños estándar (cuadrado, 4:5, 9:16, 16:9, A4 300 ppp, 4K) o personalizado hasta 8192 px en **PNG**, **JPG** o **WEBP**.

## Optimizaciones aplicadas

- **Caché por etapas (`src/engine.js`)**: separa muestreo de rejilla (`Stage 1`), ajuste tonal/filtros (`Stage 2`) y pintado (`Stage 3`). Al cambiar paleta, ángulo o algoritmo no recalcula desenfoque ni Sobel ni vuelve a muestrear el canvas.
- **Pool de TypedArrays**: reutiliza buffers `Float32Array`, `Uint8Array`, `Int16Array` y `Uint32Array` entre fotogramas para evitar pausas de *Garbage Collection* al mover deslizadores.
- **Escritura directa de 32 bits en Tramado**: precalcula `lut32` empaquetado (`Uint32Array`) y escribe píxeles en `ImageData` en una sola operación por píxel.
- **Agrupación de rutas en Halftone y caché de `fillStyle` en ASCII**: reduce llamadas al contexto 2D por fotograma.
- **Cero dependencias externas en tiempo de ejecución**.

## Ciberseguridad y privacidad

- **CSP estricto (`connect-src 'none'`)**: garantiza a nivel de navegador que no existen peticiones de red salientes.
- **Validación por *magic bytes*** (`src/security.js`): verifica la cabecera binaria real de PNG, JPEG, WEBP, GIF, BMP y AVIF/HEIF y bloquea archivos activos (**SVG, XML, HTML**) disfrazados como imagen.
- **Límites anti-DoS (*pixel bomb*)**: rechaza archivos > 50 MB o imágenes > 16384 px por lado / 100 MP antes de crear mipmaps.
- **Eliminación automática de metadatos EXIF/GPS**: las imágenes exportadas se re-codifican desde un lienzo limpio.
- **Integridad SHA-256**: calcula y muestra la huella SHA-256 del archivo exportado con Web Crypto API.

## Uso local y pruebas

Como utiliza módulos ES nativos (`<script type="module">`), sírvelo con cualquier servidor HTTP estático:

```bash
# Opción 1 (Python)
python -m http.server 8080

# Opción 2 (Node)
npx serve .
```

Luego abre `http://localhost:8080` en tu navegador.

### Ejecutar pruebas automatizadas

Requiere Node.js >= 20 (sin `npm install`, cero dependencias):

```bash
npm test
```

## Estructura del repositorio

```text
├── index.html            # Documento principal con CSP estricta
├── styles/main.css       # Tema oscuro cianotipia y layout adaptable
├── src/
│   ├── main.js           # Controlador de eventos, UI sync y exportación
│   ├── state.js          # Estado inicial, presets, rampas y tamaños
│   ├── engine.js         # Pipeline cacheado, buffers pooled, Bayer, Sobel, LUT
│   ├── renderers.js      # Renderizadores optimizados (Dither, ASCII, Halftone)
│   ├── image.js          # Decodificación segura, pirámide mipmap y muestra
│   ├── security.js       # Magic bytes, límites, saneamiento y SHA-256
│   └── ui.js             # Construcción segura del DOM sin innerHTML
├── tests/
│   ├── engine.test.js    # Pruebas unitarias del motor gráfico
│   └── security.test.js  # Pruebas de seguridad y auditoría estática CSP
├── _headers              # Cabeceras de seguridad para Cloudflare Pages / Netlify
├── SECURITY.md           # Política y modelo de amenazas
└── LICENSE               # MIT
```

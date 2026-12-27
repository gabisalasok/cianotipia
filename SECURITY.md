# Política de Seguridad

## Arquitectura de privacidad (cero red)

**Cianotipia** procesa imágenes **100% en el navegador del usuario** mediante HTML5 Canvas 2D y Web Crypto API:

- **`connect-src 'none'` en CSP**: el navegador bloquea cualquier petición `fetch`, `XHR` o `WebSocket` desde la aplicación. Ninguna imagen sale de tu dispositivo.
- **Sin dependencias externas de ejecución**: cero paquetes npm en producción, eliminando vectores de ataques a la cadena de suministro (*supply-chain*).
- **Limpieza automática de metadatos (EXIF/GPS/IPTC)**: al renderizar sobre un lienzo limpio y re-codificar mediante `canvas.toBlob()`, toda la metadata privada original es descartada en la exportación.

## Controles implementados

1. **Verificación por firma binaria (*magic bytes*)** (`src/security.js`): inspecciona los primeros bytes reales del archivo antes de decodificarlo (PNG, JPEG, WEBP, GIF, BMP, AVIF/HEIF) y bloquea explícitamente formatos activos o con capacidad de script como **SVG, XML y HTML**, incluso si cambian su extensión.
2. **Protección contra bombas de descompresión / píxeles**: limita archivos a 50 MB y dimensiones a `16384 px` por lado / `100 MP` totales antes de reservar memoria de mipmaps o lienzos.
3. **Política de Seguridad de Contenidos (CSP) estricta**: `default-src 'none'`, `script-src 'self'`, sin scripts en línea, sin atributos `style=""`, sin `eval()`, sin `innerHTML` sobre entradas dinámicas.
4. **Saneamiento de nombres de archivo y entradas**: elimina secuencias de recorrido de directorios (`../`), caracteres de control y nombres reservados de Windows (`CON`, `PRN`, `NUL`, etc.) en la exportación.
5. **Huella SHA-256 verificable**: calcula el hash SHA-256 mediante `crypto.subtle.digest` de cada archivo exportado (imagen o `.txt`).

## Reporte de vulnerabilidades

Si encuentras un problema de seguridad, por favor abre un reporte privado (*Security Advisory*) en GitHub o contacta al mantenedor antes de divulgarlo públicamente.

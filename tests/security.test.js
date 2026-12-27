import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_FILE_BYTES,
  inspectImageHeader,
  sanitizeFilename,
  sanitizeHexColor,
  sanitizeRamp,
  sha256Hex,
  validateDimensions,
  validateFileConstraints,
} from '../src/security.js';

test('inspectImageHeader accepts valid PNG, JPEG, WEBP, GIF, BMP, AVIF signatures', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  assert.equal(inspectImageHeader(png).ok, true);
  assert.equal(inspectImageHeader(png).format, 'PNG');

  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  assert.equal(inspectImageHeader(jpg).ok, true);
  assert.equal(inspectImageHeader(jpg).format, 'JPEG');

  const webp = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  assert.equal(inspectImageHeader(webp).ok, true);
  assert.equal(inspectImageHeader(webp).format, 'WEBP');

  const gif = new TextEncoder().encode('GIF89a\x01\x00');
  assert.equal(inspectImageHeader(gif).ok, true);
  assert.equal(inspectImageHeader(gif).format, 'GIF');

  const bmp = new Uint8Array([0x42, 0x4d, 0x10, 0x00]);
  assert.equal(inspectImageHeader(bmp).ok, true);
  assert.equal(inspectImageHeader(bmp).format, 'BMP');

  const avif = new Uint8Array([
    0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
  ]);
  assert.equal(inspectImageHeader(avif).ok, true);
  assert.equal(inspectImageHeader(avif).format, 'AVIF');
});

test('inspectImageHeader rejects SVG, HTML, XML, and spoofed text payloads', () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.equal(inspectImageHeader(svg).ok, false);

  const xmlSvg = new TextEncoder().encode('  <?xml version="1.0"?><svg></svg>');
  assert.equal(inspectImageHeader(xmlSvg).ok, false);

  const html = new TextEncoder().encode('<!DOCTYPE html><html><script>alert(1)</script>');
  assert.equal(inspectImageHeader(html).ok, false);

  const randomGarbage = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01]); // ELF binary
  assert.equal(inspectImageHeader(randomGarbage).ok, false);
});

test('validateFileConstraints enforces size bounds and blocks SVG MIME', () => {
  assert.equal(validateFileConstraints({ size: 0, type: 'image/png' }).ok, false);
  assert.equal(validateFileConstraints({ size: MAX_FILE_BYTES + 1, type: 'image/png' }).ok, false);
  assert.equal(validateFileConstraints({ size: 1024, type: 'image/svg+xml' }).ok, false);
  assert.equal(validateFileConstraints({ size: 1024, type: 'image/png' }).ok, true);
});

test('validateDimensions blocks pixel bombs', () => {
  assert.equal(validateDimensions(1920, 1080).ok, true);
  assert.equal(validateDimensions(20000, 100).ok, false);
  assert.equal(validateDimensions(12000, 12000).ok, false); // 144 MP > 100 MP
  assert.equal(validateDimensions(0, 100).ok, false);
});

test('sanitizeFilename prevents path traversal and Windows reserved names', () => {
  assert.equal(sanitizeFilename('../../etc/passwd.png'), 'passwd');
  assert.equal(sanitizeFilename('C:\\fakepath\\CON.jpg'), 'imagen');
  assert.equal(sanitizeFilename('nul.webp'), 'imagen');
  assert.equal(sanitizeFilename('mi foto <script>.png'), 'mi foto script');
  assert.equal(sanitizeFilename('...'), 'imagen');
});

test('sanitizeHexColor and sanitizeRamp reject malformed inputs', () => {
  assert.equal(sanitizeHexColor('#1C1CB0', '#000000'), '#1c1cb0');
  assert.equal(sanitizeHexColor('javascript:alert(1)', '#000000'), '#000000');
  assert.equal(sanitizeRamp('abc\u0000\u0007def'), 'abcdef');
});

test('sha256Hex computes standard SHA-256 digest', async () => {
  const digest = await sha256Hex('cianotipia');
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test('static security audit: strict CSP, no eval/innerHTML/inline script or style attrs', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /script-src 'self'/);
  assert.doesNotMatch(html, /\bstyle="/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);

  const srcDir = path.join(root, 'src');
  for (const file of fs.readdirSync(srcDir)) {
    const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
    assert.doesNotMatch(code, /\beval\s*\(/, `${file} uses eval`);
    assert.doesNotMatch(code, /new\s+Function\b/, `${file} uses new Function`);
    assert.doesNotMatch(code, /\.innerHTML\s*=/, `${file} assigns innerHTML`);
  }
});

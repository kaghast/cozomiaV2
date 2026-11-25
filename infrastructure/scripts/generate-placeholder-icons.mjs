#!/usr/bin/env node
/**
 * Generates PROVISIONAL PWA icons (neutral ink tile with a letter) so the app is installable
 * before the official logo arrives. Replace apps/web/public/icons/* with brand-derived icons.
 * Run from the repo root: node infrastructure/scripts/generate-placeholder-icons.mjs
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const webDir = resolve(import.meta.dirname, '../../apps/web');
const sharp = createRequire(resolve(webDir, 'package.json'))('sharp');
const out = resolve(webDir, 'public/icons');
mkdirSync(out, { recursive: true });

const svg = (size, pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
  <rect width="100%" height="100%" fill="#16161a" ${pad ? '' : `rx="${size * 0.18}"`}/>
  <text x="50%" y="50%" dy="0.35em" text-anchor="middle" font-family="Georgia, serif"
    font-size="${size * (pad ? 0.42 : 0.56)}" fill="#fafaf7">C</text></svg>`;

for (const [name, size, pad] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['icon-maskable-512.png', 512, true], ['apple-touch-icon.png', 180, true]]) {
  await sharp(Buffer.from(svg(size, pad))).png().toFile(resolve(out, name));
}
console.warn(`Placeholder icons written to ${out}`);

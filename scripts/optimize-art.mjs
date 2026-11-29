/**
 * Turns the generated originals (art/raw/*.png) into the files the game ships
 * (public/art/*.webp): trimmed, resized, and with a vertical copy of every ship.
 *
 *   node scripts/optimize-art.mjs
 */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const root = join(import.meta.dirname, '..');
const raw = (name) => join(root, 'art/raw', `${name}.png`);
const out = join(root, 'public/art');
mkdirSync(join(out, 'ships'), { recursive: true });

const SHIPS = ['flagship', 'frigate', 'cutter', 'sub', 'dinghy'];
const MARKERS = ['explosion', 'splash', 'wreck'];
let total = 0;
const report = (file) => {
  const size = statSync(file).size;
  total += size;
  console.log(`${file.replace(`${root}/`, '')}  ${(size / 1024).toFixed(0)} kB`);
};

for (const id of SHIPS) {
  // Bow to the right when horizontal; rotated a quarter turn (bow down) when vertical.
  const trimmed = await sharp(raw(id)).trim().toBuffer();
  const horizontal = await sharp(trimmed).resize({ width: 720 }).toBuffer();
  const h = join(out, 'ships', `${id}-h.webp`);
  const v = join(out, 'ships', `${id}-v.webp`);
  await sharp(horizontal).webp({ quality: 86, alphaQuality: 90 }).toFile(h);
  await sharp(horizontal).rotate(90).webp({ quality: 86, alphaQuality: 90 }).toFile(v);
  report(h);
  report(v);
}

for (const name of MARKERS) {
  const file = join(out, `${name}.webp`);
  await sharp(raw(name)).trim().resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 84, alphaQuality: 90 }).toFile(file);
  report(file);
}

const water = join(out, 'water.webp');
await sharp(raw('water')).resize(900, 900).webp({ quality: 76 }).toFile(water);
report(water);

const cover = join(out, 'cover.webp');
await sharp(raw('cover')).resize(1050, 503).webp({ quality: 82 }).toFile(cover);
report(cover);

console.log(`Total: ${(total / 1024).toFixed(0)} kB`);

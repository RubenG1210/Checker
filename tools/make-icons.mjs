// Draws the Checker icons. No dependencies: a small PNG encoder and pixel maths.
// Run: node tools/make-icons.mjs

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function mix(a, b, t) {
  return Math.round(a + (b - a) * clamp01(t));
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const length = vx * vx + vy * vy;
  const t = length === 0 ? 0 : clamp01((wx * vx + wy * vy) / length);
  const dx = px - (ax + vx * t);
  const dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}

// Colour for a point in the range -1..1 on both axes.
// Flat colours keep the PNG small, which keeps the repo small.
function colourAt(x, y) {
  const bg = [11, 18, 32];
  const distance = Math.hypot(x, y);

  // The ring.
  const ringRadius = 0.62;
  const ringWidth = 0.085;
  if (Math.abs(distance - ringRadius) < ringWidth) {
    return [34, 197, 94];
  }

  // A check mark inside the ring.
  const thickness = 0.085;
  const d1 = segmentDistance(x, y, -0.24, 0.02, -0.06, 0.21);
  const d2 = segmentDistance(x, y, -0.06, 0.21, 0.28, -0.2);
  if (Math.min(d1, d2) < thickness) {
    return [248, 250, 252];
  }

  return bg;
}

function makePng(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const samples = 3;
  const half = size / 2;

  for (let y = 0; y < size; y += 1) {
    const row = y * stride;
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = ((x + (sx + 0.5) / samples) / half - 1);
          const py = ((y + (sy + 0.5) / samples) / half - 1);
          const colour = colourAt(px, py);
          r += colour[0];
          g += colour[1];
          b += colour[2];
        }
      }
      const count = samples * samples;
      const offset = row + 1 + x * 4;
      raw[offset] = Math.round(r / count);
      raw[offset + 1] = Math.round(g / count);
      raw[offset + 2] = Math.round(b / count);
      raw[offset + 3] = 255;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('icons', { recursive: true });
const targets = [
  ['icons/icon-192.png', 192],
  ['icons/icon-512.png', 512],
];

for (const [path, size] of targets) {
  writeFileSync(path, makePng(size));
  console.log(`wrote ${path} (${size}x${size})`);
}

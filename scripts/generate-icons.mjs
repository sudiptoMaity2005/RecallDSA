import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distanceToRoundedRect(px, py, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(px, x1 - r));
  const cy = Math.max(y0 + r, Math.min(py, y1 - r));
  return Math.hypot(px - cx, py - cy) - r;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

export function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = size * 0.06;
  const r = size * 0.22;
  const stroke = Math.max(1.1, size * 0.095);

  // Stylized RecallDSA geometric emblem: obsidian rounded tile, emerald ring + inner recall loop / R-bolt
  const segments = [
    // Left vertical stem of 'R'
    [0.31, 0.27, 0.31, 0.73],
    // Top bar
    [0.31, 0.27, 0.56, 0.27],
    // Right curve approximation
    [0.56, 0.27, 0.67, 0.34],
    [0.67, 0.34, 0.67, 0.45],
    [0.67, 0.45, 0.56, 0.51],
    // Middle bar
    [0.31, 0.51, 0.56, 0.51],
    // Diagonal leg
    [0.48, 0.51, 0.69, 0.73],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      const dRect = distanceToRoundedRect(px, py, pad, pad, size - pad, size - pad, r);
      if (dRect > 0.7) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      const bgAlpha = Math.max(0, Math.min(1, 0.7 - dRect));
      // Obsidian base (#111116) with subtle top-left sheen
      const t = (x + y) / (2 * size);
      let cr = Math.round(24 - t * 10);
      let cg = Math.round(24 - t * 9);
      let cb = Math.round(30 - t * 8);

      // Emerald inner border glow
      if (dRect > -Math.max(1.2, size * 0.06)) {
        cr = 16;
        cg = 185;
        cb = 129;
      }

      // Draw monogram segments
      let minDist = Infinity;
      for (const [ax, ay, bx, by] of segments) {
        const d = distanceToSegment(px, py, ax * size, ay * size, bx * size, by * size);
        if (d < minDist) minDist = d;
      }

      // Emerald dot accent (spaced repetition node)
      const dDot = Math.hypot(px - 0.71 * size, py - 0.28 * size) - Math.max(0.8, size * 0.065);

      const glyphCoverage = Math.max(0, Math.min(1, stroke - minDist + 0.5));
      const dotCoverage = Math.max(0, Math.min(1, 0.5 - dDot));

      if (glyphCoverage > 0) {
        cr = Math.round(cr * (1 - glyphCoverage) + 244 * glyphCoverage);
        cg = Math.round(cg * (1 - glyphCoverage) + 244 * glyphCoverage);
        cb = Math.round(cb * (1 - glyphCoverage) + 245 * glyphCoverage);
      }

      if (dotCoverage > 0) {
        cr = Math.round(cr * (1 - dotCoverage) + 16 * dotCoverage);
        cg = Math.round(cg * (1 - dotCoverage) + 185 * dotCoverage);
        cb = Math.round(cb * (1 - dotCoverage) + 129 * dotCoverage);
      }

      rgba[idx] = cr;
      rgba[idx + 1] = cg;
      rgba[idx + 2] = cb;
      rgba[idx + 3] = Math.round(255 * bgAlpha);
    }
  }

  return encodePng(size, size, rgba);
}

export function generateIconsToDir(outDir) {
  const iconsDir = path.join(outDir, 'icons');
  fs.mkdirSync(iconsDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    const png = renderIcon(size);
    fs.writeFileSync(path.join(iconsDir, `icon-${size}.png`), png);
  }
}

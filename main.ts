// Cutest Cat Picture Showdown — entry program (program/v1, node22, no deps).
//
// Draws, pixel by pixel from code alone, a fluffy orange tabby kitten wedged
// into a cardboard box that is one size too small, caught mid-yawn, paws
// draped over the rim, tail curling out the side, a ball of yarn at its feet.
// Warm late-afternoon window light falls across a cosy room: wooden floor,
// rug, curtains, books, a plant, a framed picture. One voice, one idea:
// a small cat, a small box, a very big yawn.
//
// Everything is procedural and deterministic: a seeded RNG, no external
// files, no network. The PNG is encoded by hand (zlib from Node's stdlib)
// because Node ships no PNG encoder.
//
// Usage: node main.ts — writes entry.png into $MAKEFUN_OUTPUT_DIR (absolute)
// or /output when that variable is unset.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

export const W = 1024;
export const H = 1024;

// ---------------------------------------------------------------------------
// Deterministic RNG (mulberry32) — the picture must be byte-identical
// on every run, so no Math.random() anywhere.
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261130);

// ---------------------------------------------------------------------------
// Colour helpers. A colour is [r, g, b] in 0..255.
// ---------------------------------------------------------------------------
type RGB = [number, number, number];

function rgb(r: number, g: number, b: number): RGB {
  return [r | 0, g | 0, b | 0];
}
function lerp(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}
function shade(c: RGB, f: number): RGB {
  // f < 1 darkens, f > 1 lightens (towards white).
  if (f <= 1) return rgb(c[0] * f, c[1] * f, c[2] * f);
  const t = f - 1;
  return rgb(c[0] + (255 - c[0]) * t, c[1] + (255 - c[1]) * t, c[2] + (255 - c[2]) * t);
}
function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

// ---------------------------------------------------------------------------
// Canvas: a plain RGB raster with small drawing primitives. Every primitive
// is written here by hand; there is no drawing library.
// ---------------------------------------------------------------------------
class Canvas {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 3);
  }

  set(x: number, y: number, c: RGB): void {
    const xi = x | 0;
    const yi = y | 0;
    if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h) return;
    const i = (yi * this.w + xi) * 3;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
  }

  get(x: number, y: number): RGB {
    const xi = Math.max(0, Math.min(this.w - 1, x | 0));
    const yi = Math.max(0, Math.min(this.h - 1, y | 0));
    const i = (yi * this.w + xi) * 3;
    return [this.data[i], this.data[i + 1], this.data[i + 2]];
  }

  // Alpha composite a colour over the pixel (a in 0..1).
  blend(x: number, y: number, c: RGB, a: number): void {
    const xi = x | 0;
    const yi = y | 0;
    if (xi < 0 || yi < 0 || xi >= this.w || yi >= this.h || a <= 0) return;
    if (a >= 1) {
      this.set(xi, yi, c);
      return;
    }
    const i = (yi * this.w + xi) * 3;
    const inv = 1 - a;
    this.data[i] = clamp255(c[0] * a + this.data[i] * inv);
    this.data[i + 1] = clamp255(c[1] * a + this.data[i + 1] * inv);
    this.data[i + 2] = clamp255(c[2] * a + this.data[i + 2] * inv);
  }

  fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1): void {
    const xa = Math.max(0, Math.min(x0, x1) | 0);
    const xb = Math.min(this.w - 1, Math.max(x0, x1) | 0);
    const ya = Math.max(0, Math.min(y0, y1) | 0);
    const yb = Math.min(this.h - 1, Math.max(y0, y1) | 0);
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) this.blend(x, y, c, a);
    }
  }

  // Vertical gradient rectangle.
  vgradRect(x0: number, y0: number, x1: number, y1: number, top: RGB, bottom: RGB): void {
    const xa = Math.max(0, Math.min(x0, x1) | 0);
    const xb = Math.min(this.w - 1, Math.max(x0, x1) | 0);
    const ya = Math.max(0, Math.min(y0, y1) | 0);
    const yb = Math.min(this.h - 1, Math.max(y0, y1) | 0);
    const span = Math.max(1, y1 - y0);
    for (let y = ya; y <= yb; y++) {
      const c = lerp(top, bottom, (y - y0) / span);
      for (let x = xa; x <= xb; x++) this.set(x, y, c);
    }
  }

  // Filled ellipse, optionally with a soft edge (feather px) and alpha.
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1, feather = 0): void {
    const x0 = Math.max(0, Math.floor(cx - rx - feather));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx + feather));
    const y0 = Math.max(0, Math.floor(cy - ry - feather));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + ry + feather));
    for (let y = y0; y <= y1; y++) {
      const ny = (y - cy) / ry;
      const ny2 = ny * ny;
      if (ny2 > 1 && feather <= 0) continue;
      const half = rx * Math.sqrt(Math.max(0, 1 - ny2));
      for (let x = x0; x <= x1; x++) {
        const dx = Math.abs(x - cx);
        if (dx > half + feather) continue;
        let alpha = a;
        if (feather > 0) {
          const edge = dx - half;
          if (edge > 0) alpha = a * Math.max(0, 1 - edge / feather);
        }
        this.blend(x, y, c, alpha);
      }
    }
  }

  circle(cx: number, cy: number, r: number, c: RGB, a = 1, feather = 0): void {
    this.ellipse(cx, cy, r, r, c, a, feather);
  }

  // Ellipse outline (stroke) of width w.
  ellipseStroke(cx: number, cy: number, rx: number, ry: number, w: number, c: RGB, a = 1): void {
    const steps = Math.max(64, Math.floor((rx + ry) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      this.circle(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry, w / 2, c, a);
    }
  }

  // Rounded rectangle via a signed-distance test per pixel in its box.
  roundRect(x0: number, y0: number, x1: number, y1: number, r: number, c: RGB, a = 1): void {
    const xa = Math.max(0, Math.floor(Math.min(x0, x1)));
    const xb = Math.min(this.w - 1, Math.ceil(Math.max(x0, x1)));
    const ya = Math.max(0, Math.floor(Math.min(y0, y1)));
    const yb = Math.min(this.h - 1, Math.ceil(Math.max(y0, y1)));
    const cx0 = Math.min(x0, x1) + r;
    const cx1 = Math.max(x0, x1) - r;
    const cy0 = Math.min(y0, y1) + r;
    const cy1 = Math.max(y0, y1) - r;
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const dx = x < cx0 ? cx0 - x : x > cx1 ? x - cx1 : 0;
        const dy = y < cy0 ? cy0 - y : y > cy1 ? y - cy1 : 0;
        if (dx * dx + dy * dy <= r * r) this.blend(x, y, c, a);
      }
    }
  }

  // Filled polygon (even-odd scanline).
  poly(pts: Array<[number, number]>, c: RGB, a = 1): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(this.h - 1, Math.ceil(maxY)); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k]));
        const xb = Math.min(this.w - 1, Math.floor(xs[k + 1]));
        for (let x = xa; x <= xb; x++) this.blend(x, y, c, a);
      }
    }
  }

  // Thick line: stamp discs along the segment. `taper` shrinks the far end.
  line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB, a = 1, taper = 0): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len / Math.max(1, w / 3)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ww = w * (1 - taper * t);
      this.circle(x0 + dx * t, y0 + dy * t, Math.max(0.5, ww / 2), c, a);
    }
  }

  // Smooth curve through points (Catmull-Rom), drawn as a thick line.
  curve(pts: Array<[number, number]>, w: number, c: RGB, a = 1, taper = 0): void {
    const ext: Array<[number, number]> = [pts[0], ...pts, pts[pts.length - 1]];
    for (let s = 0; s < ext.length - 3; s++) {
      const p0 = ext[s];
      const p1 = ext[s + 1];
      const p2 = ext[s + 2];
      const p3 = ext[s + 3];
      const steps = 16;
      let prev: [number, number] | null = null;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const y =
          0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        if (prev) {
          const segT = (s + t) / (ext.length - 3);
          this.line(prev[0], prev[1], x, y, w * (1 - taper * segT), c, a);
        }
        prev = [x, y];
      }
    }
  }

  // Soft radial glow: colour fading to transparent with distance.
  glow(cx: number, cy: number, r: number, c: RGB, peak: number): void {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d >= 1) continue;
        const a = peak * (1 - d * d);
        this.blend(x, y, c, a);
      }
    }
  }

  // Fake soft shadow: stacked ellipses, each fainter and larger.
  softShadow(cx: number, cy: number, rx: number, ry: number, peak: number): void {
    const layers = 5;
    for (let i = layers; i >= 1; i--) {
      const f = i / layers;
      this.ellipse(cx, cy, rx * (0.7 + 0.3 * f), ry * (0.7 + 0.3 * f), rgb(60, 32, 18), peak * (1 - f) * 0.55, 6);
    }
  }
}

// ---------------------------------------------------------------------------
// Minimal PNG encoder (colour type 2, RGB, 8 bit). Per-row filter chosen by
// lowest sum of absolute signed byte values among None/Sub/Up/Average/Paeth.
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function encodePNG(canvas: Canvas): Buffer {
  const w = canvas.w;
  const h = canvas.h;
  const raw = Buffer.alloc(h * (1 + w * 3));
  const bpp = 3;
  for (let y = 0; y < h; y++) {
    const rowStart = y * w * 3;
    const outStart = y * (1 + w * 3);
    const row = canvas.data.subarray(rowStart, rowStart + w * 3);
    const prev = y > 0 ? canvas.data.subarray(rowStart - w * 3, rowStart) : null;
    // Score each filter by sum of |signed byte| of the filtered row.
    let bestFilter = 0;
    let bestScore = Infinity;
    let bestRow: Buffer | null = null;
    for (let f = 0; f <= 4; f++) {
      const filtered = Buffer.alloc(w * 3);
      let score = 0;
      for (let x = 0; x < w * 3; x++) {
        const v = row[x];
        const left = x >= bpp ? row[x - bpp] : 0;
        const up = prev ? prev[x] : 0;
        const upLeft = prev && x >= bpp ? prev[x - bpp] : 0;
        let pred = 0;
        if (f === 1) pred = left;
        else if (f === 2) pred = up;
        else if (f === 3) pred = ((left + up) / 2) | 0;
        else if (f === 4) pred = paeth(left, up, upLeft);
        const fv = (v - pred) & 0xff;
        filtered[x] = fv;
        score += fv < 128 ? fv : 256 - fv;
      }
      if (score < bestScore) {
        bestScore = score;
        bestFilter = f;
        bestRow = filtered;
      }
    }
    raw[outStart] = bestFilter;
    bestRow!.copy(raw, outStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Palette — warm late-afternoon room, orange tabby, dusty-rose accents.
// ---------------------------------------------------------------------------
const PAL = {
  wallTop: rgb(250, 231, 196),
  wallBottom: rgb(238, 205, 158),
  floorTop: rgb(196, 138, 84),
  floorBottom: rgb(150, 98, 56),
  floorLine: rgb(120, 74, 40),
  rugOuter: rgb(178, 92, 66),
  rugInner: rgb(226, 178, 128),
  rugCream: rgb(243, 224, 192),
  box: rgb(198, 152, 96),
  boxDark: rgb(168, 122, 70),
  boxLight: rgb(216, 174, 118),
  boxInner: rgb(94, 60, 34),
  fur: rgb(232, 148, 84),
  furDark: rgb(196, 106, 44),
  furLight: rgb(246, 190, 128),
  cream: rgb(250, 232, 205),
  pinkInner: rgb(240, 150, 140),
  nose: rgb(228, 128, 126),
  mouth: rgb(122, 44, 44),
  tongue: rgb(232, 138, 150),
  eyeAmber: rgb(216, 138, 42),
  eyePupil: rgb(38, 22, 12),
  curtain: rgb(196, 110, 108),
  curtainDark: rgb(164, 82, 82),
  plant: rgb(96, 140, 78),
  plantDark: rgb(66, 104, 54),
  pot: rgb(178, 96, 60),
};

// ---------------------------------------------------------------------------
// Scene: the room. Wall, wooden floor, window with curtains, sun rays,
// framed picture, bookshelf, plant, rug. The cat is the subject; the room
// is warm and full but never louder than the cat.
// ---------------------------------------------------------------------------
function drawRoom(cv: Canvas): void {
  // Wall.
  cv.vgradRect(0, 0, W - 1, 700, PAL.wallTop, PAL.wallBottom);
  // Subtle warm wash: brighter near the window (left), cooler to the right.
  for (let y = 0; y <= 700; y++) {
    for (let x = 0; x < W; x++) {
      const t = x / W;
      cv.blend(x, y, rgb(255, 214, 150), 0.10 * (1 - t));
      cv.blend(x, y, rgb(120, 90, 120), 0.05 * t);
    }
  }
  // Wooden floor with planks.
  cv.vgradRect(0, 700, W - 1, H - 1, PAL.floorTop, PAL.floorBottom);
  const plankY = [700, 758, 822, 892, 968];
  for (let i = 0; i < plankY.length; i++) {
    cv.line(0, plankY[i], W - 1, plankY[i] + 6, 3, PAL.floorLine, 0.55);
  }
  // Plank seams (short vertical joints, staggered).
  for (let i = 0; i < plankY.length - 1; i++) {
    const y0 = plankY[i];
    const y1 = plankY[i + 1];
    const joints = [180 + i * 90, 470 + i * 60, 760 + i * 40];
    for (const jx of joints) {
      cv.line(jx, y0 + 4, jx, y1 + 2, 2, PAL.floorLine, 0.4);
    }
  }
  // Wood grain: long soft wavy strokes, darker and lighter.
  for (let g = 0; g < 26; g++) {
    const y = 706 + rand() * 310;
    const x0 = rand() * 500;
    const x1 = x0 + 300 + rand() * 500;
    const c = rand() > 0.5 ? PAL.floorLine : rgb(220, 165, 105);
    cv.curve(
      [
        [x0, y],
        [x0 + (x1 - x0) * 0.4, y + (rand() - 0.5) * 10],
        [x1, y + (rand() - 0.5) * 8],
      ],
      2.5,
      c,
      0.18,
    );
  }
}

function drawWindow(cv: Canvas): void {
  // Sun glow behind the window, spilling onto the wall.
  cv.glow(195, 240, 260, rgb(255, 216, 140), 0.55);
  // Curtain rod + finials.
  cv.line(30, 46, 360, 46, 7, rgb(120, 80, 50), 0.95);
  cv.circle(30, 46, 9, rgb(120, 80, 50));
  cv.circle(360, 46, 9, rgb(120, 80, 50));
  // Window frame (cream wood) and warm sky panes.
  cv.roundRect(58, 62, 332, 432, 10, rgb(252, 244, 228));
  cv.vgradRect(74, 78, 316, 416, rgb(255, 236, 180), rgb(255, 205, 130));
  // Sun disc in the upper-left pane.
  cv.glow(140, 150, 70, rgb(255, 244, 200), 0.9);
  cv.circle(140, 150, 34, rgb(255, 240, 190));
  // Soft clouds.
  cv.ellipse(250, 130, 52, 16, rgb(255, 248, 226), 0.85, 4);
  cv.ellipse(230, 300, 60, 18, rgb(255, 240, 205), 0.7, 4);
  cv.ellipse(150, 350, 48, 14, rgb(255, 242, 210), 0.7, 4);
  // Distant rooftops / hills silhouette at the bottom of the panes.
  cv.poly(
    [
      [74, 416],
      [74, 372],
      [130, 352],
      [190, 378],
      [240, 356],
      [316, 380],
      [316, 416],
    ],
    rgb(214, 150, 96),
    0.85,
  );
  // Window cross bars.
  cv.fillRect(190, 78, 202, 416, rgb(252, 244, 228));
  cv.fillRect(74, 240, 316, 252, rgb(252, 244, 228));
  // Curtains: dusty-rose panels with soft vertical folds.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 34 : 318;
    const x1 = side === 0 ? 96 : 380;
    cv.roundRect(x0, 52, x1, 470, 14, PAL.curtain);
    for (let f = 0; f < 4; f++) {
      const fx = x0 + 10 + f * ((x1 - x0 - 20) / 3);
      cv.line(fx, 60, fx + (rand() - 0.5) * 6, 462, 7, PAL.curtainDark, 0.45);
      cv.line(fx + 8, 60, fx + 8, 462, 4, rgb(226, 150, 142), 0.5);
    }
    // Curtain tie-back: a gentle pinch near the bottom third.
    cv.line(x0 + 4, 330, x1 - 4, 318, 5, PAL.curtainDark, 0.5);
  }
}

// Slanting sun rays from the window across wall and floor.
function drawSunRays(cv: Canvas): void {
  const rays: Array<Array<[number, number]>> = [
    [
      [120, 240],
      [300, 240],
      [560, 1024],
      [330, 1024],
    ],
    [
      [150, 330],
      [310, 330],
      [700, 1024],
      [520, 1024],
    ],
    [
      [90, 150],
      [250, 150],
      [420, 700],
      [260, 700],
    ],
  ];
  for (const r of rays) cv.poly(r, rgb(255, 224, 160), 0.10);
  // Dust motes drifting in the light.
  for (let i = 0; i < 42; i++) {
    const x = 120 + rand() * 480;
    const y = 200 + rand() * 640;
    cv.circle(x, y, 1.5 + rand() * 1.5, rgb(255, 240, 200), 0.35 + rand() * 0.3);
  }
}

function drawWallDecor(cv: Canvas): void {
  // Framed picture: a tiny sitting-cat silhouette poster.
  cv.roundRect(792, 84, 956, 258, 8, rgb(122, 82, 52));
  cv.roundRect(802, 94, 946, 248, 4, PAL.rugCream);
  // Mini cat silhouette (sitting, tail curled).
  cv.ellipse(874, 210, 34, 26, rgb(90, 58, 40));
  cv.circle(874, 168, 24, rgb(90, 58, 40));
  cv.poly(
    [
      [856, 156],
      [850, 132],
      [866, 148],
    ],
    rgb(90, 58, 40),
  );
  cv.poly(
    [
      [892, 156],
      [898, 132],
      [882, 148],
    ],
    rgb(90, 58, 40),
  );
  cv.curve(
    [
      [900, 226],
      [934, 232],
      [938, 208],
    ],
    9,
    rgb(90, 58, 40),
  );
  // Shelf with books and a tiny succulent.
  cv.fillRect(768, 330, 964, 344, rgb(140, 96, 58));
  const books: Array<[number, number, RGB]> = [
    [786, 66, rgb(178, 70, 60)],
    [812, 78, rgb(70, 110, 140)],
    [838, 60, rgb(210, 150, 60)],
    [862, 72, rgb(96, 130, 80)],
    [886, 64, rgb(140, 90, 140)],
  ];
  for (const [bx, bh, bc] of books) {
    cv.fillRect(bx, 330 - bh, bx + 22, 330, bc);
    cv.line(bx, 330 - bh + 8, bx + 22, 330 - bh + 8, 2, rgb(255, 240, 210), 0.6);
  }
  // Leaning book.
  cv.poly(
    [
      [912, 330],
      [924, 266],
      [944, 272],
      [934, 330],
    ],
    rgb(190, 120, 50),
  );
  // Tiny succulent pot on the shelf end.
  cv.ellipse(952, 318, 10, 12, PAL.pot);
  cv.ellipse(952, 302, 7, 12, PAL.plant);
  cv.ellipse(944, 300, 5, 9, PAL.plantDark);
  cv.ellipse(960, 300, 5, 9, PAL.plant);
}

function drawPlant(cv: Canvas): void {
  // Terracotta pot with a leafy plant, floor left.
  cv.softShadow(150, 886, 78, 18, 0.5);
  cv.poly(
    [
      [104, 806],
      [196, 806],
      [184, 884],
      [116, 884],
    ],
    PAL.pot,
  );
  cv.fillRect(98, 800, 202, 816, rgb(198, 116, 74));
  cv.line(104, 838, 196, 838, 4, rgb(150, 74, 44), 0.5);
  // Leaves: layered ellipses fanning upward.
  const leaves: Array<[number, number, number, number, number]> = [
    // cx, cy, rx, ry, tilt (unused tilt kept for shape variety)
    [150, 742, 26, 62, 0],
    [122, 756, 20, 52, 0],
    [178, 756, 20, 52, 0],
    [104, 776, 16, 40, 0],
    [196, 776, 16, 40, 0],
    [150, 716, 18, 48, 0],
  ];
  for (const [lx, ly, lrx, lry] of leaves) {
    cv.ellipse(lx, ly, lrx, lry, PAL.plant, 0.95);
  }
  cv.ellipse(150, 742, 14, 48, PAL.plantDark, 0.6);
  cv.ellipse(122, 756, 10, 38, PAL.plantDark, 0.5);
  cv.ellipse(178, 756, 10, 38, PAL.plantDark, 0.5);
}

function drawRug(cv: Canvas): void {
  // Big oval rug under the box: terracotta rings, cream pattern.
  cv.ellipse(512, 912, 452, 118, PAL.rugOuter);
  cv.ellipse(512, 912, 400, 100, PAL.rugInner);
  cv.ellipse(512, 912, 330, 80, PAL.rugCream, 0.9);
  cv.ellipse(512, 912, 262, 60, PAL.rugInner);
  cv.ellipse(512, 912, 190, 42, PAL.rugOuter, 0.9);
  // Diamond stitch pattern on the cream ring.
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    const x = 512 + Math.cos(t) * 300;
    const y = 912 + Math.sin(t) * 70;
    cv.poly(
      [
        [x, y - 9],
        [x + 9, y],
        [x, y + 9],
        [x - 9, y],
      ],
      PAL.rugOuter,
      0.85,
    );
  }
  // Rug fringe at the front edge.
  for (let x = 140; x <= 884; x += 18) {
    const edgeY = 912 + 118 * Math.sqrt(Math.max(0, 1 - Math.pow((x - 512) / 452, 2)));
    cv.line(x, edgeY - 4, x + (rand() - 0.5) * 6, edgeY + 12, 3, PAL.rugCream, 0.9);
  }
}

// ---------------------------------------------------------------------------
// The cardboard box: slightly too small for its occupant, flaps open,
// tape strip, soft shadow on the rug.
// ---------------------------------------------------------------------------
function drawBox(cv: Canvas): void {
  cv.softShadow(512, 936, 230, 26, 0.55);
  // Back rim + dark interior (the kitten is wedged inside).
  cv.poly(
    [
      [312, 648],
      [344, 612],
      [680, 612],
      [712, 648],
    ],
    PAL.boxInner,
  );
  // Open flaps sticking out left and right.
  cv.poly(
    [
      [312, 648],
      [344, 612],
      [300, 566],
      [268, 606],
    ],
    PAL.boxLight,
  );
  cv.poly(
    [
      [712, 648],
      [680, 612],
      [724, 566],
      [756, 606],
    ],
    PAL.boxLight,
  );
  // Flap fold lines.
  cv.line(312, 648, 300, 566, 3, PAL.boxDark, 0.6);
  cv.line(712, 648, 724, 566, 3, PAL.boxDark, 0.6);
  // Front face (warm light from the left).
  cv.vgradRect(312, 648, 712, 928, PAL.boxLight, PAL.box);
  for (let x = 312; x <= 712; x++) {
    cv.blend(x, 648, PAL.boxLight, 0.0); // no-op keep
  }
  // Left edge highlight, right edge shade.
  cv.fillRect(312, 648, 330, 928, rgb(232, 196, 140), 0.35);
  cv.fillRect(688, 648, 712, 928, PAL.boxDark, 0.35);
  // Top rim highlight.
  cv.line(312, 648, 712, 648, 5, rgb(228, 192, 138), 0.9);
  // Tape strip down the middle of the front face.
  cv.fillRect(494, 648, 530, 928, rgb(214, 178, 128), 0.8);
  cv.line(494, 648, 494, 928, 2, PAL.boxDark, 0.5);
  cv.line(530, 648, 530, 928, 2, PAL.boxDark, 0.5);
  // Cardboard corner creases and a little scuff.
  cv.line(312, 648, 312, 928, 3, PAL.boxDark, 0.5);
  cv.line(712, 648, 712, 928, 3, PAL.boxDark, 0.5);
  cv.line(312, 928, 712, 928, 3, PAL.boxDark, 0.55);
  cv.curve(
    [
      [380, 780],
      [420, 800],
      [450, 782],
    ],
    3,
    PAL.boxDark,
    0.4,
  );
  // A small heart drawn on the box, as if by its owner.
  cv.ellipse(636, 800, 10, 10, rgb(190, 90, 90), 0.75);
  cv.ellipse(656, 800, 10, 10, rgb(190, 90, 90), 0.75);
  cv.poly(
    [
      [626, 804],
      [666, 804],
      [646, 828],
    ],
    rgb(190, 90, 90),
    0.75,
  );
}

// ---------------------------------------------------------------------------
// Ball of yarn with a loose string curling towards the box.
// ---------------------------------------------------------------------------
function drawYarn(cv: Canvas): void {
  cv.softShadow(248, 946, 62, 14, 0.5);
  // Ball: dusty-rose with wrapped-strand arcs.
  cv.circle(248, 896, 54, rgb(198, 88, 96));
  cv.ellipse(232, 880, 30, 22, rgb(216, 110, 116), 0.9);
  const strandCols = [rgb(170, 66, 74), rgb(226, 128, 132), rgb(150, 58, 66)];
  for (let s = 0; s < 9; s++) {
    const y = 852 + s * 10;
    const c = strandCols[s % 3];
    cv.curve(
      [
        [198, y],
        [228, y + 14 - s * 2],
        [262, y + 6],
        [298, y - 4],
      ],
      4,
      c,
      0.75,
    );
  }
  // Loose string: curls from the ball to the box, ending in a little loop.
  cv.curve(
    [
      [296, 920],
      [350, 946],
      [410, 930],
      [452, 952],
      [500, 938],
    ],
    4,
    rgb(198, 88, 96),
    0.9,
  );
  cv.ellipseStroke(516, 946, 16, 10, 4, rgb(198, 88, 96), 0.9);
}

// ---------------------------------------------------------------------------
// The kitten. Front-facing, wedged in the box: big round head above the rim,
// fluffy cheek ruff, ears up, huge amber eyes on the viewer, pink nose and
// a wide open mid-yawn mouth, whiskers, front paws draped over the rim,
// striped tail curling out of the box's right side.
// ---------------------------------------------------------------------------
const HEAD = { cx: 512, cy: 500, rx: 198, ry: 182 };

function headContains(x: number, y: number): boolean {
  const dx = (x - HEAD.cx) / HEAD.rx;
  const dy = (y - HEAD.cy) / HEAD.ry;
  return dx * dx + dy * dy <= 1;
}

function drawEars(cv: Canvas): void {
  // Left ear (outer fur, then pink inner).
  cv.poly(
    [
      [386, 402],
      [344, 282],
      [486, 352],
    ],
    PAL.fur,
  );
  cv.poly(
    [
      [398, 384],
      [372, 308],
      [458, 352],
    ],
    PAL.pinkInner,
  );
  // Right ear.
  cv.poly(
    [
      [638, 402],
      [680, 282],
      [538, 352],
    ],
    PAL.fur,
  );
  cv.poly(
    [
      [626, 384],
      [652, 308],
      [566, 352],
    ],
    PAL.pinkInner,
  );
  // Ear tufts: little lighter spikes at the tips.
  cv.line(344, 282, 330, 258, 6, PAL.furLight, 0.9);
  cv.line(680, 282, 694, 258, 6, PAL.furLight, 0.9);
  // Darker ear backs on the outer edge.
  cv.line(386, 402, 344, 282, 5, PAL.furDark, 0.5);
  cv.line(638, 402, 680, 282, 5, PAL.furDark, 0.5);
}

function drawHeadBase(cv: Canvas): void {
  // Cheek ruff: scalloped fluff around the lower head.
  const ruff: Array<[number, number, number]> = [
    [330, 560, 46],
    [352, 620, 52],
    [402, 668, 54],
    [470, 692, 52],
    [554, 692, 52],
    [622, 668, 54],
    [672, 620, 52],
    [694, 560, 46],
  ];
  for (const [x, y, r] of ruff) cv.circle(x, y, r, PAL.furLight, 0.95);
  // Main head.
  cv.ellipse(HEAD.cx, HEAD.cy, HEAD.rx, HEAD.ry, PAL.fur);
  // Warm light from the left: soft highlight on the left cheek and forehead.
  cv.glow(420, 440, 150, rgb(255, 214, 160), 0.28);
  cv.ellipse(430, 470, 90, 70, PAL.furLight, 0.35, 12);
  // Right side a touch cooler in shade.
  cv.ellipse(640, 540, 110, 120, PAL.furDark, 0.18, 14);
  // Cream muzzle patch.
  cv.ellipse(512, 640, 86, 56, PAL.cream, 0.95);
  cv.ellipse(512, 620, 60, 34, PAL.cream, 0.95);
}

function drawForeheadStripes(cv: Canvas): void {
  // Tabby "M" and forehead bands: curved strokes clipped to the head.
  const stripes: Array<Array<[number, number]>> = [
    [
      [452, 372],
      [486, 344],
      [512, 338],
      [538, 344],
      [572, 372],
    ],
    [
      [440, 402],
      [480, 372],
      [512, 366],
      [544, 372],
      [584, 402],
    ],
    [
      [430, 432],
      [474, 402],
      [512, 396],
      [550, 402],
      [594, 432],
    ],
  ];
  for (const s of stripes) {
    // Draw in short segments so only points inside the head show.
    const ext: Array<[number, number]> = [s[0], ...s, s[s.length - 1]];
    for (let seg = 0; seg < ext.length - 3; seg++) {
      const p0 = ext[seg];
      const p1 = ext[seg + 1];
      const p2 = ext[seg + 2];
      const p3 = ext[seg + 3];
      let prev: [number, number] | null = null;
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const t2 = t * t;
        const t3 = t2 * t;
        const x =
          0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
        const y =
          0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        if (prev && headContains(x, y) && headContains(prev[0], prev[1])) {
          cv.line(prev[0], prev[1], x, y, 11, PAL.furDark, 0.85);
        }
        prev = [x, y];
      }
    }
  }
  // Cheek stripes: short diagonal bands on both cheeks.
  const cheek: Array<Array<[number, number]>> = [
    [
      [360, 560],
      [392, 572],
      [420, 580],
    ],
    [
      [364, 596],
      [396, 606],
      [420, 612],
    ],
    [
      [664, 560],
      [632, 572],
      [604, 580],
    ],
    [
      [660, 596],
      [628, 606],
      [604, 612],
    ],
  ];
  for (const s of cheek) cv.curve(s, 9, PAL.furDark, 0.8);
}

function drawEye(cv: Canvas, cx: number, cy: number): void {
  // Big round amber eye, dark rim, black pupil, bright catchlights.
  cv.ellipse(cx, cy, 46, 52, rgb(120, 66, 28)); // rim
  cv.ellipse(cx, cy, 41, 47, PAL.eyeAmber);
  // Iris shading: darker at the top, glowing at the bottom.
  cv.ellipse(cx, cy - 14, 34, 26, rgb(180, 104, 26), 0.8);
  cv.ellipse(cx, cy + 18, 28, 18, rgb(240, 176, 80), 0.8);
  // Radial iris fibres.
  for (let i = 0; i < 22; i++) {
    const t = (i / 22) * Math.PI * 2;
    const x0 = cx + Math.cos(t) * 16;
    const y0 = cy + Math.sin(t) * 20;
    const x1 = cx + Math.cos(t) * 38;
    const y1 = cy + Math.sin(t) * 44;
    cv.line(x0, y0, x1, y1, 2, rgb(150, 84, 20), 0.35);
  }
  // Pupil: tall, soft, looking straight at the viewer.
  cv.ellipse(cx, cy + 2, 17, 25, PAL.eyePupil);
  cv.ellipse(cx, cy + 2, 12, 19, rgb(20, 10, 6));
  // Catchlights.
  cv.circle(cx - 14, cy - 18, 9, rgb(255, 255, 255), 0.95);
  cv.circle(cx + 12, cy + 14, 4, rgb(255, 255, 255), 0.8);
  // Sleepy-happy upper lid: a soft drape of fur over the top of the eye,
  // kept shallow so the eye stays big, round and open.
  cv.ellipse(cx, cy - 46, 44, 20, PAL.fur, 0.98);
}

function drawFace(cv: Canvas): void {
  drawEye(cv, 438, 528);
  drawEye(cv, 586, 528);
  // Pink nose: soft rounded triangle.
  cv.poly(
    [
      [490, 606],
      [534, 606],
      [524, 628],
      [512, 636],
      [500, 628],
    ],
    PAL.nose,
  );
  cv.ellipse(512, 612, 18, 9, rgb(240, 150, 146), 0.8);
  // Philtrum line down to the yawning mouth.
  cv.line(512, 636, 512, 648, 3, rgb(180, 100, 80), 0.7);
  // The big yawn: wide open dark mouth with a pink tongue. It sits in the
  // gap between the two front paws so the story reads at a glance.
  cv.ellipse(512, 664, 42, 34, PAL.mouth);
  cv.ellipse(512, 668, 35, 27, rgb(96, 30, 32));
  cv.ellipse(512, 682, 24, 15, PAL.tongue);
  cv.ellipse(512, 676, 13, 7, rgb(244, 164, 172), 0.9);
  // Mouth rim + upper lip curves.
  cv.curve(
    [
      [470, 652],
      [490, 640],
      [512, 636],
      [534, 640],
      [554, 652],
    ],
    5,
    PAL.furDark,
    0.8,
  );
  // Whiskers: three fine curves each side, fanning from the muzzle.
  const whiskL: Array<Array<[number, number]>> = [
    [
      [440, 630],
      [380, 620],
      [322, 630],
    ],
    [
      [442, 646],
      [384, 646],
      [326, 662],
    ],
    [
      [444, 660],
      [392, 676],
      [340, 696],
    ],
  ];
  const whiskR: Array<Array<[number, number]>> = whiskL.map((w) =>
    w.map(([x, y]): [number, number] => [1024 - x, y]),
  );
  for (const w of [...whiskL, ...whiskR]) {
    cv.curve(w, 3, rgb(250, 240, 220), 0.85, 0.4);
  }
  // Blush: faint warm pink on both cheeks.
  cv.ellipse(392, 596, 34, 20, rgb(240, 150, 130), 0.28, 8);
  cv.ellipse(632, 596, 34, 20, rgb(240, 150, 130), 0.28, 8);
}

function drawChest(cv: Canvas): void {
  // Cream chest peeking over the rim between the paws. Drawn BEFORE the
  // face so the yawning mouth stays visible on top of it.
  cv.ellipse(512, 668, 96, 52, PAL.cream, 0.98);
  cv.ellipse(512, 660, 70, 34, rgb(252, 240, 216), 0.95);
}

function drawPaws(cv: Canvas): void {
  // Left paw draped over the rim (kept clear of the yawning mouth).
  cv.roundRect(370, 648, 470, 752, 26, PAL.fur);
  cv.roundRect(370, 648, 470, 706, 26, PAL.furLight, 0.5);
  // Right paw.
  cv.roundRect(554, 648, 654, 752, 26, PAL.fur);
  cv.roundRect(554, 648, 654, 706, 26, PAL.furLight, 0.5);
  // Paw stripes.
  for (const px of [370, 554]) {
    cv.line(px + 18, 694, px + 84, 694, 7, PAL.furDark, 0.55);
    cv.line(px + 18, 716, px + 84, 716, 7, PAL.furDark, 0.45);
  }
  // Toe lines + pink toe beans on each paw's lower edge.
  for (const px of [370, 554]) {
    cv.line(px + 34, 730, px + 34, 752, 3, PAL.furDark, 0.6);
    cv.line(px + 51, 730, px + 51, 752, 3, PAL.furDark, 0.6);
    cv.line(px + 68, 730, px + 68, 752, 3, PAL.furDark, 0.6);
    cv.ellipse(px + 26, 744, 7, 9, PAL.pinkInner, 0.9);
    cv.ellipse(px + 51, 748, 7, 9, PAL.pinkInner, 0.9);
    cv.ellipse(px + 76, 744, 7, 9, PAL.pinkInner, 0.9);
  }
  // Soft shadow of the paws on the box front.
  cv.ellipse(420, 756, 52, 10, rgb(60, 32, 18), 0.18, 4);
  cv.ellipse(604, 756, 52, 10, rgb(60, 32, 18), 0.18, 4);
}

function drawTail(cv: Canvas): void {
  // Striped tail curling out of the box's right side, tip flicked up.
  const spine: Array<[number, number]> = [
    [700, 800],
    [740, 806],
    [782, 792],
    [812, 762],
    [824, 724],
    [818, 688],
  ];
  // Draw as overlapping discs, alternating fur / dark bands.
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Catmull-Rom along the spine.
    const seg = Math.min(3, Math.floor(t * 4));
    const lt = t * 4 - seg;
    const p0 = spine[Math.max(0, seg - 1)];
    const p1 = spine[seg];
    const p2 = spine[Math.min(4, seg + 1)];
    const p3 = spine[Math.min(5, seg + 2)];
    const lt2 = lt * lt;
    const lt3 = lt2 * lt;
    const x =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * lt +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * lt2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * lt3);
    const y =
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * lt +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * lt2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * lt3);
    const w = 30 - 8 * t; // tail tapers towards the tip
    const band = Math.floor(t * 9) % 2 === 0;
    cv.circle(x, y, w / 2, band ? PAL.fur : PAL.furDark, 0.98);
  }
  // Cream tip.
  cv.circle(818, 688, 12, PAL.cream, 0.95);
}

// ---------------------------------------------------------------------------
// Fur texture: fine deterministic speckle + short guard-hair strokes, kept
// subtle so the PNG stays far under the 1 MiB gate.
// ---------------------------------------------------------------------------
function drawFurTexture(cv: Canvas): void {
  // Short strokes following the fur direction on the head.
  for (let i = 0; i < 900; i++) {
    const x = HEAD.cx + (rand() - 0.5) * 2 * HEAD.rx * 0.92;
    const y = HEAD.cy + (rand() - 0.5) * 2 * HEAD.ry * 0.92;
    if (!headContains(x, y)) continue;
    if (y > 600 && Math.abs(x - 512) < 100) continue; // keep the muzzle clean
    const light = rand() > 0.5;
    const c = light ? PAL.furLight : PAL.furDark;
    const ang = Math.atan2(y - HEAD.cy, x - HEAD.cx) + Math.PI / 2;
    const len = 3 + rand() * 4;
    cv.line(
      x,
      y,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
      1.6,
      c,
      0.16,
    );
  }
  // Sparse brightness speckle on the head and paws.
  for (let i = 0; i < 5200; i++) {
    const x = HEAD.cx + (rand() - 0.5) * 2 * HEAD.rx;
    const y = HEAD.cy + (rand() - 0.5) * 2 * HEAD.ry;
    if (!headContains(x, y)) continue;
    const d = rand() > 0.5 ? 5 : -5;
    const p = cv.get(x, y);
    cv.set(x, y, rgb(clamp255(p[0] + d), clamp255(p[1] + d), clamp255(p[2] + d)));
  }
}

// ---------------------------------------------------------------------------
// Light pass: warm window glow over the whole scene + gentle vignette so
// the eye stays on the kitten. Applied after everything is drawn.
// ---------------------------------------------------------------------------
function drawLightPass(cv: Canvas): void {
  // Warm wash from the window (left), fading to the right.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = x / W;
      cv.blend(x, y, rgb(255, 216, 150), 0.07 * (1 - t));
    }
  }
  // Extra glow where the sun lands on the floor by the box.
  cv.glow(430, 880, 260, rgb(255, 220, 160), 0.10);
  // Vignette: darken the corners gently.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - W / 2) / (W / 2);
      const dy = (y - H / 2) / (H / 2);
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 0.72) {
        const a = Math.min(0.20, (d - 0.72) * 0.55);
        cv.blend(x, y, rgb(64, 32, 16), a);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Compose the whole picture, painter's order: room -> window -> light ->
// decor -> rug -> box -> yarn -> kitten -> texture -> final light.
// ---------------------------------------------------------------------------
function render(): Canvas {
  const cv = new Canvas(W, H);
  drawRoom(cv);
  drawWindow(cv);
  drawSunRays(cv);
  drawWallDecor(cv);
  drawPlant(cv);
  drawRug(cv);
  drawBox(cv);
  drawYarn(cv);
  // Kitten, wedged in the box.
  drawEars(cv);
  drawHeadBase(cv);
  drawForeheadStripes(cv);
  drawChest(cv);
  drawFace(cv);
  drawPaws(cv);
  drawTail(cv);
  drawFurTexture(cv);
  drawLightPass(cv);
  return cv;
}

function resolveOutputDir(): string {
  const env = process.env.MAKEFUN_OUTPUT_DIR;
  if (env && path.isAbsolute(env)) return env;
  return "/output";
}

function main(): void {
  const outDir = resolveOutputDir();
  fs.mkdirSync(outDir, { recursive: true });
  const png = encodePNG(render());
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
}

main();

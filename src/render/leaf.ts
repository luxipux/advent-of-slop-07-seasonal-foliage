// Drawing one leaf: shape per crop, pigments, and the visible symptoms of each deficiency.
import { clamp, mixRgb, smoothstep, type CropKind, type Leaf, type RGB } from '../sim/index.ts';

export const css = (c: RGB, a = 1): string =>
  a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;

const YOUNG: RGB = [132, 194, 74];
const MATURE: RGB = [38, 100, 44];
const CAROT: RGB = [238, 200, 60];
const LIME: RGB = [176, 190, 58];
const CAROT_ORANGE: RGB = [232, 128, 30];
const ANTH: RGB = [146, 22, 56];
const DEAD: RGB = [124, 86, 50];
const PALE: RGB = [236, 238, 182];
const SCORCH: RGB = [104, 62, 30];

export interface LeafLook {
  fill: RGB;
  vein: RGB;
  edge: RGB;
}

/** Leaf colour from its pigments and symptoms. */
export function leafLook(leaf: Leaf, crop: CropKind): LeafLook {
  const maturity = smoothstep(0.5, 9, leaf.age);
  let green = mixRgb(YOUNG, MATURE, maturity);
  if (crop === 'lettuce') green = mixRgb(green, [118, 178, 66], 0.55);
  else if (crop === 'basil') green = mixRgb(green, [74, 160, 58], 0.6);
  else if (crop === 'pepper') green = mixRgb(green, [34, 92, 40], 0.25 * maturity);
  else if (crop === 'tomato') green = mixRgb(green, [56, 112, 52], 0.3);
  const c = Math.pow(clamp(leaf.chl * (1 - 0.82 * leaf.sym.n)), 1.3);
  const carot = mixRgb(CAROT, CAROT_ORANGE, clamp(leaf.anth * 1.1 + (1 - leaf.chl) * 0.35));
  // Green fades through a clear yellow-green rather than olive, as chlorophyll breaks down.
  const mid = mixRgb(LIME, carot, 0.35);
  let fill = c > 0.5 ? mixRgb(mid, green, (c - 0.5) * 2) : mixRgb(carot, mid, c * 2);
  // Veins hold their green longest, except in nitrogen hunger where the whole leaf pales evenly.
  let vein = mixRgb(fill, [168, 212, 118], 0.32 * (1 - maturity * 0.35));
  // Magnesium: yellow between the veins of older leaves.
  fill = mixRgb(fill, CAROT, leaf.sym.mg * 0.78);
  vein = mixRgb(vein, [52, 120, 50], clamp(leaf.sym.mg * 1.2));
  // Iron: young leaves pale cream with a fine green net of veins.
  fill = mixRgb(fill, PALE, leaf.sym.fe * 0.85);
  vein = mixRgb(vein, [84, 146, 64], leaf.sym.fe * 0.7);
  fill = mixRgb(fill, ANTH, leaf.anth * (crop === 'lettuce' ? 0.45 : 0.6));
  fill = mixRgb(fill, DEAD, leaf.dead);
  vein = mixRgb(vein, mixRgb(DEAD, [60, 40, 20], 0.4), leaf.dead);
  // No two leaves are quite the same shade.
  const tone = 0.93 + 0.14 * hash(leaf.id, 3.1);
  const warm = hash(leaf.id, 7.7) * 0.1;
  fill = mixRgb([fill[0] * tone, fill[1] * tone, fill[2] * tone], [150, 170, 60], warm);
  const edge = crop === 'lettuce' && leaf.anth > 0.25 ? mixRgb(ANTH, [90, 10, 40], 0.3) : mixRgb(fill, [20, 40, 20], 0.35);
  return { fill, vein, edge };
}

type Shape = 'pepper' | 'basil' | 'lettuce' | 'frilly' | 'leaflet' | 'cot';

const shapeCache = new Map<string, Float32Array>();

/** Outline of a blade in unit coordinates: x 0..1 along the midrib, y the half width. */
function outline(shape: Shape, variant: number): Float32Array {
  const key = `${shape}${variant}`;
  const hit = shapeCache.get(key);
  if (hit) return hit;
  const n = shape === 'frilly' ? 44 : shape === 'leaflet' ? 36 : shape === 'lettuce' ? 30 : 18;
  const pts: number[] = [];
  const v = variant / 7;
  const half = (t: number): number => {
    switch (shape) {
      case 'pepper': return 0.33 * (0.9 + 0.2 * v) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 1.25);
      case 'basil': return 0.52 * (0.92 + 0.16 * v) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.75);
      case 'lettuce': return 0.62 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.42)), 0.6) * (1 + 0.09 * Math.sin(t * 17 + v * 6) * smoothstep(0.15, 0.5, t));
      case 'frilly': return 0.62 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.42)), 0.6) * (1 + 0.16 * Math.sin(t * 31 + v * 4) * smoothstep(0.1, 0.4, t));
      case 'leaflet': {
        // Serrated: a saw-tooth edge.
        const saw = (t * 9) % 1;
        return 0.36 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.9) * (1 + 0.16 * saw * smoothstep(0.1, 0.3, t) * (1 - smoothstep(0.85, 1, t)));
      }
      case 'cot': return 0.3 * Math.pow(Math.sin(Math.PI * t), 0.7);
    }
  };
  const stalk = shape === 'pepper' ? 0.14 : shape === 'basil' ? 0.12 : shape === 'leaflet' ? 0.05 : 0.04;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(stalk + (1 - stalk) * t, half(t));
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    pts.push(stalk + (1 - stalk) * t, -half(t) * (shape === 'frilly' ? 1 + 0.08 * Math.cos(t * 27) : 1));
  }
  const arr = new Float32Array(pts);
  shapeCache.set(key, arr);
  return arr;
}

function bladePath(ctx: CanvasRenderingContext2D, pts: Float32Array, len: number, wid: number): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const x = (pts[i] ?? 0) * len;
    const y = (pts[i + 1] ?? 0) * wid;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Pseudo random from a leaf, stable between frames. */
const hash = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function blade(
  ctx: CanvasRenderingContext2D, shape: Shape, leaf: Leaf, look: LeafLook, len: number, wid: number, px: number, veins: number, simple = false,
): void {
  const pts = outline(shape, Math.floor(leaf.shape * 8));
  const stalk = shape === 'pepper' ? 0.14 : shape === 'basil' ? 0.12 : shape === 'leaflet' ? 0.05 : 0.04;
  // Petiole.
  ctx.strokeStyle = css(look.vein);
  ctx.lineWidth = Math.max(0.5 / px, len * 0.04);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(stalk * len + 0.01, 0);
  ctx.stroke();
  bladePath(ctx, pts, len, wid);
  ctx.fillStyle = css(look.fill);
  ctx.fill();
  const detail = len * px;
  const symptoms = !simple && (leaf.sym.k > 0.06 || leaf.salt > 0.06 || leaf.chill > 0.06 || leaf.dead > 0.2);
  if (!simple && detail >= 9 && detail < 22 && shape !== 'cot') {
    // Small leaves still show a midrib.
    ctx.strokeStyle = css(look.vein);
    ctx.lineWidth = Math.max(0.45 / px, len * 0.03);
    ctx.beginPath();
    ctx.moveTo(stalk * len, 0);
    ctx.lineTo(len * 0.9, 0);
    ctx.stroke();
  }
  if (detail < 22 || simple) veins = 0;
  if (symptoms || veins > 0 || (shape === 'frilly' && !simple)) {
    ctx.save();
    ctx.clip();
    if (veins > 0) {
      // Veins: midrib plus a few pairs of laterals running forward.
      ctx.strokeStyle = css(look.vein);
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(0.6 / px, len * 0.035);
      ctx.beginPath();
      ctx.moveTo(stalk * len * 0.6, 0);
      ctx.lineTo(len * 0.97, 0);
      const lw = Math.max(0.45 / px, len * 0.018 * (1 + leaf.sym.mg + leaf.sym.fe * 0.6));
      ctx.stroke();
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 1; i <= veins; i++) {
        const x = len * (stalk + ((1 - stalk) * i) / (veins + 1.2));
        for (const side of [-1, 1]) {
          ctx.moveTo(x, 0);
          ctx.quadraticCurveTo(x + len * 0.12, side * wid * 0.25, x + len * 0.2, side * wid * 0.42);
        }
      }
      ctx.stroke();
    }
    if (leaf.sym.k > 0.06) {
      // Potassium: brown, dead margins (drawn as a stroke clipped to the inside of the blade).
      bladePath(ctx, pts, len, wid);
      ctx.strokeStyle = css(SCORCH);
      ctx.lineWidth = wid * 0.32 * leaf.sym.k;
      ctx.stroke();
      ctx.fillStyle = css(SCORCH, 0.8);
      const spots = Math.round(leaf.sym.k * 5);
      for (let i = 0; i < spots; i++) {
        const x = len * (0.3 + 0.6 * hash(leaf.id, i));
        const y = (hash(i, leaf.id) > 0.5 ? 1 : -1) * wid * 0.22;
        ctx.beginPath();
        ctx.arc(x, y, wid * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (leaf.salt > 0.06) {
      ctx.fillStyle = css(mixRgb(SCORCH, [180, 150, 90], 0.3));
      ctx.beginPath();
      ctx.arc(len, 0, len * 0.38 * leaf.salt, 0, Math.PI * 2);
      ctx.fill();
    }
    if (leaf.chill > 0.06) {
      // Chilling injury: dark, water-soaked blotches.
      ctx.fillStyle = css([34, 40, 26], clamp(leaf.chill * 1.1));
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(len * (0.3 + 0.55 * hash(leaf.id, i + 7)), wid * (hash(i + 3, leaf.id) - 0.5) * 0.5, len * 0.14 * (0.4 + leaf.chill), wid * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (shape === 'frilly' && leaf.anth > 0.25) {
      // Lollo Rosso: green at the base, deepening to wine red in the frills.
      const g = ctx.createLinearGradient(len * 0.15, 0, len, 0);
      g.addColorStop(0, css(look.edge, 0));
      g.addColorStop(0.55, css(look.edge, 0.75 * leaf.anth + 0.2));
      g.addColorStop(1, css(look.edge, 0.95));
      ctx.fillStyle = g;
      ctx.fillRect(0, -wid, len, wid * 2);
      bladePath(ctx, pts, len, wid);
      ctx.strokeStyle = css(look.edge, 0.9);
      ctx.lineWidth = wid * 0.12;
      ctx.stroke();
    }
    if (leaf.dead > 0.2) {
      ctx.fillStyle = css([90, 60, 30], leaf.dead * 0.35);
      ctx.fillRect(0, -wid, len, wid * 2);
    }
    ctx.restore();
  }
  if (detail > 26 && !simple) {
    // A darker rim keeps overlapping leaves apart.
    bladePath(ctx, pts, len, wid);
    ctx.strokeStyle = css(mixRgb(look.fill, [10, 30, 10], 0.35), 0.6);
    ctx.lineWidth = 0.7 / px;
    ctx.stroke();
  }
  if ((shape === 'basil' || shape === 'pepper') && detail > 8 && !simple) {
    // Glossy chilli and basil leaves catch the light along one side; basil is cupped, so the far edge darkens.
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = wid * (shape === 'basil' ? 0.12 : 0.08);
    ctx.beginPath();
    ctx.moveTo(len * 0.3, -wid * 0.16);
    ctx.quadraticCurveTo(len * 0.6, -wid * 0.28, len * 0.86, -wid * 0.08);
    ctx.stroke();
    if (shape === 'basil') {
      ctx.strokeStyle = css(mixRgb(look.fill, [10, 40, 10], 0.35), 0.5);
      ctx.lineWidth = wid * 0.1;
      ctx.beginPath();
      ctx.moveTo(len * 0.25, wid * 0.36);
      ctx.quadraticCurveTo(len * 0.6, wid * 0.5, len * 0.9, wid * 0.12);
      ctx.stroke();
    }
  }
}

/**
 * Draws a leaf with its petiole at (x, y), pointing along `ang`. len and the result are in world units
 * (cm); px is screen pixels per cm, for the level of detail.
 */
export function drawLeaf(
  ctx: CanvasRenderingContext2D, leaf: Leaf, crop: CropKind, x: number, y: number, ang: number, len: number, w: number, px: number, frilly: boolean,
  simple = false,
): void {
  if (len * px < 0.8) return;
  const look = leafLook(leaf, crop);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  if (leaf.cot) {
    blade(ctx, 'cot', leaf, look, len, len * w, px, 0);
  } else if (crop === 'tomato') {
    // Compound leaf: a rachis with paired leaflets and one at the end.
    ctx.strokeStyle = css(look.vein);
    ctx.lineWidth = Math.max(0.5 / px, len * 0.03);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len * 0.8, 0);
    ctx.stroke();
    const pairs = [0.3, 0.52, 0.72];
    for (let i = 0; i < pairs.length; i++) {
      const at = pairs[i] ?? 0;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(len * at, 0);
        ctx.rotate(side * (0.95 - i * 0.12));
        const l = len * (0.3 + i * 0.03);
        blade(ctx, 'leaflet', leaf, look, l, l * w, px, px * l > 14 ? 2 : 0, simple);
        ctx.restore();
      }
    }
    ctx.translate(len * 0.75, 0);
    blade(ctx, 'leaflet', leaf, look, len * 0.36, len * 0.36 * w, px, px * len > 30 ? 3 : 0, simple);
  } else {
    const shape: Shape = crop === 'pepper' ? 'pepper' : crop === 'basil' ? 'basil' : frilly ? 'frilly' : 'lettuce';
    const veins = shape === 'lettuce' || shape === 'frilly' ? 3 : 4;
    blade(ctx, shape, leaf, look, len, len * w, px, veins, simple);
  }
  ctx.restore();
}

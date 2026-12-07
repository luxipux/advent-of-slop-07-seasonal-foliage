// The greenhouse: glazed walls with the season outside, brick knee wall, terracotta floor, potting
// bench, three vertical towers on a long reservoir, the NFT channel, LED bars, plumbing, fan, clock and
// the robot vacuum. World units are centimetres, y down.
import {
  BENCH, CHANNEL, clamp, KNEE_WALL_Y, ledColor, mixRgb, RESERVOIR, Rng, SHELF, SLOTS, smoothstep, TOWERS, WORLD,
  type Controls, type RGB, type Robot, type Season, type Solution,
} from '../sim/index.ts';
import { css } from './leaf.ts';

/** The riser runs from the pump up beside the dosing station to the manifold over the towers. */
export const RISER_X = 243;
const MANIFOLD_Y = 14;

// ---------------------------------------------------------------- outdoors

const SKY: Record<Season, [RGB, RGB]> = {
  spring: [[110, 176, 232], [214, 234, 244]],
  summer: [[60, 140, 228], [196, 226, 248]],
  autumn: [[132, 156, 184], [238, 206, 168]],
  winter: [[160, 176, 196], [226, 230, 238]],
};
const DAYLEN: Record<Season, number> = { spring: 13, summer: 16, autumn: 10.5, winter: 8 };

/** How bright it is outside, 0 (night) to 1 (day). */
export function outdoorLight(season: Season, hour: number): number {
  const half = DAYLEN[season] / 2;
  return smoothstep(12 - half - 0.8, 12 - half + 0.8, hour) * (1 - smoothstep(12 + half - 0.8, 12 + half + 0.8, hour));
}

interface Branch {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  tip: boolean;
}

function makeTree(seed: number, x: number, base: number, size: number): Branch[] {
  const out: Branch[] = [];
  const rng = new Rng(seed);
  const grow = (x0: number, y0: number, a: number, len: number, w: number, depth: number): void => {
    const x1 = x0 + Math.sin(a) * len;
    const y1 = y0 - Math.cos(a) * len;
    out.push({ x0, y0, x1, y1, w, tip: depth === 0 });
    if (depth === 0) return;
    const n = depth > 3 ? 2 : rng.int(2, 3);
    for (let i = 0; i < n; i++) grow(x1, y1, a + rng.range(-0.75, 0.75), len * rng.range(0.62, 0.8), w * 0.62, depth - 1);
  };
  grow(x, base, rng.range(-0.06, 0.06), size, size * 0.15, 5);
  return out;
}

const TREES: Branch[][] = [makeTree(77, 26, 132, 30), makeTree(12, 168, 126, 24), makeTree(5, 282, 130, 32)];

export function drawOutdoor(ctx: CanvasRenderingContext2D, season: Season, hour: number, time: number, x0: number, y0: number, x1: number): void {
  const y1 = KNEE_WALL_Y;
  const light = outdoorLight(season, hour);
  const [top, bottom] = SKY[season];
  const dusk = light > 0.02 && light < 0.98 ? 1 - Math.abs(light - 0.5) * 2 : 0;
  const sky = ctx.createLinearGradient(0, y0, 0, 112);
  sky.addColorStop(0, css(mixRgb([10, 14, 36], top, light)));
  sky.addColorStop(1, css(mixRgb(mixRgb([40, 44, 78], bottom, light), [250, 156, 92], dusk * 0.75)));
  ctx.fillStyle = sky;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  if (light < 0.5) {
    ctx.fillStyle = `rgba(255,252,236,${(0.85 * (1 - light * 2)).toFixed(2)})`;
    for (let i = 0; i < 60; i++) {
      const sx = x0 + ((i * 53.7) % (x1 - x0));
      const sy = y0 + ((i * 31.3) % Math.max(1, 95 - y0));
      ctx.fillRect(sx, sy, 0.5, 0.5);
    }
    ctx.beginPath();
    ctx.arc(126, 30, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sun, low in winter and high in summer.
    const high = season === 'summer' ? 10 : season === 'winter' ? 46 : 28;
    const sx = 20 + 200 * clamp((hour - 6) / 12);
    const g = ctx.createRadialGradient(sx, high, 1, sx, high, 26);
    g.addColorStop(0, 'rgba(255,250,224,0.95)');
    g.addColorStop(0.25, 'rgba(255,240,190,0.5)');
    g.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - 26, high - 26, 52, 52);
  }
  const dim = 0.22 + 0.78 * light;
  const shade = (c: RGB): string => css(mixRgb([14, 18, 36], c, dim));
  const hill: RGB = season === 'winter' ? [226, 232, 240] : season === 'autumn' ? [168, 146, 86] : season === 'summer' ? [86, 136, 68] : [128, 178, 92];
  ctx.fillStyle = shade(mixRgb(hill, top, 0.45));
  ctx.beginPath();
  ctx.moveTo(x0, 106);
  for (let x = x0; x <= x1 + 10; x += 10) ctx.lineTo(x, 100 + Math.sin(x * 0.021) * 6 + Math.sin(x * 0.057 + 1) * 3);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x0, y1);
  ctx.fill();
  const ground: RGB = season === 'winter' ? [240, 244, 250] : season === 'autumn' ? [178, 124, 62] : season === 'summer' ? [92, 146, 60] : [116, 172, 78];
  ctx.fillStyle = shade(ground);
  ctx.fillRect(x0, 114, x1 - x0, y1 - 114);
  ctx.lineCap = 'round';
  for (const tree of TREES) {
    ctx.strokeStyle = shade([74, 56, 44]);
    for (const b of tree) {
      ctx.lineWidth = b.w;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      ctx.lineTo(b.x1, b.y1);
      ctx.stroke();
    }
    if (season === 'winter') {
      ctx.strokeStyle = shade([252, 253, 255]);
      ctx.lineWidth = 0.8;
      for (const b of tree) {
        if (b.w < 0.8) continue;
        ctx.beginPath();
        ctx.moveTo(b.x0, b.y0 - b.w * 0.5);
        ctx.lineTo(b.x1, b.y1 - b.w * 0.5);
        ctx.stroke();
      }
      continue;
    }
    const cols: RGB[] =
      season === 'spring' ? [[150, 206, 96], [180, 224, 122], [248, 196, 216], [252, 222, 232]] :
      season === 'summer' ? [[44, 110, 46], [62, 132, 52], [34, 94, 40]] :
      [[232, 140, 40], [206, 70, 36], [242, 198, 60], [170, 58, 38]];
    const size = season === 'summer' ? 6 : season === 'spring' ? 4.4 : 4;
    let k = 0;
    for (const b of tree) {
      if (!b.tip) continue;
      for (let j = 0; j < (season === 'autumn' ? 1 : 2); j++) {
        const c = cols[(k++ * 7) % cols.length] ?? [80, 140, 60];
        ctx.fillStyle = shade(c);
        ctx.beginPath();
        ctx.arc(b.x1 + Math.sin(k * 2.1) * 2.4, b.y1 + Math.cos(k * 1.7) * 2.2, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Weather across the whole glass: blossom petals, drifting pollen, falling leaves, snow.
  const n = season === 'winter' ? 90 : season === 'summer' ? 14 : 26;
  const span = x1 - x0;
  for (let i = 0; i < n; i++) {
    const speed = season === 'winter' ? 8 : season === 'summer' ? 2 : 11;
    const fy = y0 + ((time * speed * (0.7 + (i % 5) * 0.12) + i * 41) % (y1 - y0));
    const drift = season === 'winter' ? 2 : season === 'summer' ? 1 : 6;
    const fx = x0 + ((((i * 37.7 + Math.sin(time * 0.8 + i) * 5 + time * drift) % span) + span) % span);
    ctx.fillStyle = shade(season === 'winter' ? [255, 255, 255] : season === 'spring' ? [250, 208, 224] : season === 'summer' ? [255, 246, 200] : i % 2 ? [226, 120, 34] : [196, 70, 34]);
    ctx.beginPath();
    const small = season === 'winter' || season === 'summer';
    ctx.ellipse(fx, fy, small ? 0.6 : 1.3, small ? 0.6 : 0.7, time * 2 + i, 0, Math.PI * 2);
    ctx.fill();
  }
  if (season === 'winter') {
    // Frost creeping up the panes.
    const g = ctx.createLinearGradient(0, y1 - 30, 0, y1);
    g.addColorStop(0, 'rgba(236,244,250,0)');
    g.addColorStop(1, 'rgba(236,244,250,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y1 - 30, x1 - x0, 30);
  }
}

// ---------------------------------------------------------------- static room (cached)

const TIMBER = '#e8e0cc';
const TIMBER_SHADE = '#c9bfa6';

/** Glazing bars, roof rafters and a little glare on the glass. Drawn over the outdoor view. */
export function drawGlazing(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number): void {
  const y1 = KNEE_WALL_Y;
  const first = Math.floor(x0 / 30) * 30;
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let x = first; x < x1; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x + 6, y1);
    ctx.lineTo(x + 14, y1);
    ctx.lineTo(x + 28, y0);
    ctx.lineTo(x + 20, y0);
    ctx.fill();
  }
  // Roof: the glazing slopes away above the eaves; rafters converge.
  if (y0 < 4) {
    ctx.strokeStyle = TIMBER_SHADE;
    ctx.lineWidth = 1.6;
    for (let x = first; x <= x1; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(150 + (x - 150) * 0.9, y0);
      ctx.stroke();
    }
  }
  const top = Math.min(y0, 4);
  ctx.fillStyle = TIMBER;
  for (let x = first; x <= x1; x += 30) ctx.fillRect(x - 1.1, top, 2.2, y1 - top);
  ctx.fillRect(x0, 2, x1 - x0, 3.4);
  ctx.fillRect(x0, 58, x1 - x0, 1.6);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let x = first; x <= x1; x += 30) ctx.fillRect(x + 0.6, 4, 0.5, y1 - 4);
}

export function drawWallAndFloor(ctx: CanvasRenderingContext2D, x0: number, x1: number, y1: number): void {
  // Brick knee wall with a timber sill.
  ctx.fillStyle = '#b4644a';
  ctx.fillRect(x0, KNEE_WALL_Y, x1 - x0, WORLD.floor - KNEE_WALL_Y);
  ctx.strokeStyle = 'rgba(232,206,186,0.55)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  let row = 0;
  for (let y = KNEE_WALL_Y + 6; y <= WORLD.floor; y += 6, row++) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    for (let x = Math.floor(x0 / 20) * 20 + (row % 2) * 10; x < x1; x += 20) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 6);
    }
  }
  ctx.stroke();
  for (let i = 0; i < 90; i++) {
    const r = (i * 7) % 11;
    const by = KNEE_WALL_Y + 6 * r;
    if (by + 6 > WORLD.floor) continue;
    const bx = Math.floor(x0 / 20) * 20 + ((i * 47) % Math.max(20, x1 - x0)) - ((i * 47) % 20) + (r % 2 ? 0 : 10);
    ctx.fillStyle = i % 2 ? 'rgba(90,40,20,0.13)' : 'rgba(255,220,190,0.1)';
    ctx.fillRect(bx + 0.3, by + 0.3, 19.4, 5.4);
  }
  ctx.fillStyle = '#9c7a52';
  ctx.fillRect(x0, KNEE_WALL_Y - 2, x1 - x0, 3.4);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x0, KNEE_WALL_Y + 1.4, x1 - x0, 1);
  // Terracotta tiles.
  const floor = ctx.createLinearGradient(0, WORLD.floor, 0, Math.max(y1, WORLD.floor + 1));
  floor.addColorStop(0, '#b9714d');
  floor.addColorStop(1, '#8f5238');
  ctx.fillStyle = floor;
  ctx.fillRect(x0, WORLD.floor, x1 - x0, y1 - WORLD.floor);
  ctx.strokeStyle = 'rgba(240,214,190,0.35)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  for (let y = WORLD.floor + 5; y < y1; y += 7) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
  }
  for (let x = Math.floor(x0 / 18) * 18; x < x1; x += 18) {
    ctx.moveTo(x, WORLD.floor);
    ctx.lineTo(150 + (x - 150) * 1.25, y1);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x0, WORLD.floor, x1 - x0, 0.8);
}

function pot(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = '#c8673f';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h);
  ctx.lineTo(x + w / 2, y - h);
  ctx.lineTo(x + w * 0.38, y);
  ctx.lineTo(x - w * 0.38, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d97a50';
  ctx.fillRect(x - w / 2 - 0.4, y - h - 0.2, w + 0.8, h * 0.22);
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(x + w * 0.1, y - h * 0.78, w * 0.3, h * 0.78);
}

function sprig(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.strokeStyle = '#5b7f3a';
  ctx.fillStyle = color;
  ctx.lineWidth = 0.35;
  for (let i = -2; i <= 2; i++) {
    const a = -Math.PI / 2 + i * 0.45;
    const ex = x + Math.cos(a) * size;
    const ey = y + Math.sin(a) * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(ex, ey, size * 0.32, size * 0.18, a, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Potting bench with its clutter, and the little shelf of pots on the glazing bars. */
export function drawBenchAndShelf(ctx: CanvasRenderingContext2D): void {
  const { x0, x1, y } = BENCH;
  ctx.fillStyle = '#8a6440';
  ctx.fillRect(x0 + 2, y, 2.4, WORLD.floor - y);
  ctx.fillRect(x1 - 4.4, y, 2.4, WORLD.floor - y);
  ctx.fillRect(x0 + 1, 186, x1 - x0 - 2, 2);
  // Under the bench: stacked pots and a sack of coir.
  pot(ctx, 9, 186, 8, 7);
  pot(ctx, 9, 181, 8, 7);
  ctx.fillStyle = '#c9b48a';
  ctx.beginPath();
  ctx.moveTo(18, WORLD.floor);
  ctx.quadraticCurveTo(17, 194, 21, 191);
  ctx.lineTo(31, 191);
  ctx.quadraticCurveTo(35, 194, 34, WORLD.floor);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7a5a3a';
  ctx.font = '600 2.6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('coir', 26, 200);
  // Bench top: seedling pots, a seed tray and a watering can.
  ctx.fillStyle = '#a77a4c';
  ctx.fillRect(x0, y, x1 - x0, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(x0, y + 3, x1 - x0, 0.6);
  pot(ctx, 7, y, 6, 5.5);
  sprig(ctx, 7, y - 5.5, 3, '#7fb24a');
  pot(ctx, 14, y, 5, 4.5);
  sprig(ctx, 14, y - 4.5, 2.4, '#8fbf56');
  ctx.fillStyle = '#3c3a36';
  ctx.fillRect(18, y - 2.2, 8, 2.2);
  for (let i = 0; i < 4; i++) sprig(ctx, 19 + i * 2, y - 2.2, 1, '#9ccf62');
  ctx.fillStyle = '#5f8c6e';
  ctx.fillRect(27, y - 7, 7, 7);
  ctx.strokeStyle = '#5f8c6e';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(27.5, y - 3);
  ctx.lineTo(23.5, y - 9);
  ctx.moveTo(28, y - 7);
  ctx.quadraticCurveTo(30.5, y - 11, 33.5, y - 7);
  ctx.stroke();
  // Trowel hanging on the leg.
  ctx.fillStyle = '#9aa3a0';
  ctx.beginPath();
  ctx.ellipse(x1 - 3.2, y + 14, 1.4, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6b4a2c';
  ctx.fillRect(x1 - 3.7, y + 5, 1, 6);

  // Shelf on brackets: succulents, a ball of twine, a pH test kit.
  ctx.fillStyle = '#a77a4c';
  ctx.fillRect(SHELF.x0, SHELF.y, SHELF.x1 - SHELF.x0, 2);
  ctx.fillStyle = '#7a5a3a';
  for (const bx of [120, 150, 180]) {
    ctx.beginPath();
    ctx.moveTo(bx - 1, SHELF.y + 2);
    ctx.lineTo(bx + 1, SHELF.y + 2);
    ctx.lineTo(bx + 1, SHELF.y + 7);
    ctx.fill();
  }
  pot(ctx, 106, SHELF.y, 5, 4);
  sprig(ctx, 106, SHELF.y - 4, 2.2, '#7fae8a');
  pot(ctx, 132, SHELF.y, 4, 3.5);
  sprig(ctx, 132, SHELF.y - 3.5, 1.8, '#9bbf7a');
  ctx.fillStyle = '#d9c48c';
  ctx.beginPath();
  ctx.arc(160, SHELF.y - 2, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(174, SHELF.y - 5.5, 3, 5.5);
  ctx.fillStyle = '#4a7ac0';
  ctx.fillRect(174, SHELF.y - 6.5, 3, 1.2);
}

// ---------------------------------------------------------------- moving and lit parts

export function drawClock(ctx: CanvasRenderingContext2D, hour: number): void {
  const cx = 30;
  const cy = 74;
  ctx.fillStyle = '#f6f2e6';
  ctx.strokeStyle = '#5a4630';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5a4630';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillRect(cx + Math.sin(a) * 5.2 - 0.25, cy - Math.cos(a) * 5.2 - 0.25, 0.5, 0.5);
  }
  const hand = (a: number, l: number, w: number): void => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(a) * l, cy - Math.cos(a) * l);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  hand(((hour % 12) / 12) * Math.PI * 2, 3.2, 0.9);
  hand((hour % 1) * Math.PI * 2, 4.8, 0.5);
}

export function drawFan(ctx: CanvasRenderingContext2D, time: number): void {
  const cx = 271;
  const cy = 40;
  ctx.strokeStyle = '#6b716e';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(cx, 4);
  ctx.lineTo(cx, cy - 6);
  ctx.stroke();
  ctx.fillStyle = '#e8ebe5';
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(70,80,80,0.55)';
  const a0 = time * 18;
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * 2.6, cy + Math.sin(a) * 2.6, 2.7, 1.4, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#8b928e';
  ctx.lineWidth = 0.3;
  for (let r = 2; r <= 6; r += 1.3) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Vertical LED bars stand between the towers, as in a vertical farm. */
export const LED_X: readonly number[] = [50, 110, 170, 230];
const LED_TOP = 20;
const LED_BOTTOM = 156;

export function drawLedBars(ctx: CanvasRenderingContext2D, c: Controls, on: boolean): void {
  for (const x of LED_X) {
    ctx.fillStyle = '#2f3533';
    ctx.fillRect(x - 1.3, LED_TOP, 2.6, LED_BOTTOM - LED_TOP);
    ctx.fillRect(x - 0.4, 4, 0.8, LED_TOP - 4);
    const n = 40;
    for (let i = 0; i < n; i++) {
      const f = (i * 0.618) % 1;
      const diode: RGB = f < c.white ? [255, 244, 226] : (f - c.white) / Math.max(0.001, 1 - c.white) < c.redBlue ? [255, 40, 70] : [80, 90, 255];
      ctx.fillStyle = on ? css(mixRgb(diode, [255, 255, 255], 0.35)) : css(mixRgb(diode, [50, 50, 50], 0.8));
      ctx.fillRect(x - 0.4, LED_TOP + 2 + i * ((LED_BOTTOM - LED_TOP - 4) / n), 0.8, 1.2);
    }
  }
}

/** Light from the bars, added after the room has been darkened. Warmer when it is dark outside. */
export function drawLedGlow(ctx: CanvasRenderingContext2D, c: Controls, warmth: number): void {
  const col = mixRgb(ledColor(c.redBlue, c.white), [255, 196, 140], warmth * 0.4);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const x of LED_X) {
    const g = ctx.createLinearGradient(x - 26, 0, x + 26, 0);
    g.addColorStop(0, css(col, 0));
    g.addColorStop(0.42, css(col, 0.06 * c.intensity));
    g.addColorStop(0.5, css(col, 0.2 * c.intensity));
    g.addColorStop(0.58, css(col, 0.06 * c.intensity));
    g.addColorStop(1, css(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - 26, LED_TOP - 4, 52, LED_BOTTOM - LED_TOP + 10);
    ctx.fillStyle = css(mixRgb(col, [255, 255, 255], 0.5), 0.8);
    ctx.fillRect(x - 0.5, LED_TOP + 1, 1, LED_BOTTOM - LED_TOP - 2);
  }
  ctx.restore();
}

/** A warm bulb over the potting bench, always on. */
export function drawBulb(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#3a3330';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(19, 4);
  ctx.lineTo(19, 102);
  ctx.stroke();
  ctx.fillStyle = '#2f4a3c';
  ctx.beginPath();
  ctx.moveTo(15, 106);
  ctx.lineTo(23, 106);
  ctx.lineTo(20.5, 101.5);
  ctx.lineTo(17.5, 101.5);
  ctx.fill();
  ctx.fillStyle = '#ffd99a';
  ctx.beginPath();
  ctx.arc(19, 107.2, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

export function drawBulbGlow(ctx: CanvasRenderingContext2D, strength: number): void {
  if (strength < 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(19, 110, 1, 19, 124, 46);
  g.addColorStop(0, `rgba(255,200,120,${(0.42 * strength).toFixed(3)})`);
  g.addColorStop(0.4, `rgba(255,170,90,${(0.14 * strength).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,160,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-30, 64, 98, 110);
  ctx.restore();
}

export function pipe(ctx: CanvasRenderingContext2D, pts: [number, number][], pump: boolean, time: number, dir = 1): void {
  const path = (): void => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path();
  ctx.strokeStyle = 'rgba(232,240,240,0.9)';
  ctx.lineWidth = 2.8;
  ctx.stroke();
  path();
  ctx.strokeStyle = pump ? 'rgba(64,140,196,0.8)' : 'rgba(120,150,160,0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (pump) {
    path();
    ctx.setLineDash([0.8, 4.2]);
    ctx.lineDashOffset = -time * 22 * dir;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function fall(ctx: CanvasRenderingContext2D, x: number, ya: number, yb: number, time: number): void {
  ctx.strokeStyle = 'rgba(96,170,220,0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = ya; y <= yb; y += 1.5) {
    const wob = Math.sin(y * 0.9 - time * 16) * 0.2;
    if (y === ya) ctx.moveTo(x + wob, y);
    else ctx.lineTo(x + wob, y);
  }
  ctx.stroke();
}

/** Riser from the pump, the manifold over the towers, and the feed and drain of the NFT channel. */
export function drawPlumbing(ctx: CanvasRenderingContext2D, pump: boolean, time: number): void {
  const first = TOWERS[0]?.x ?? 80;
  pipe(ctx, [[RISER_X, 198], [RISER_X, MANIFOLD_Y], [first, MANIFOLD_Y]], pump, time);
  for (const t of TOWERS) pipe(ctx, [[t.x, MANIFOLD_Y], [t.x, t.top - 1]], pump, time);
  pipe(ctx, [[RISER_X, 160], [CHANNEL.x1 - 2, 160], [CHANNEL.x1 - 2, CHANNEL.y + 1]], pump, time);
  ctx.fillStyle = '#c3c9c2';
  ctx.fillRect(CHANNEL.x0 - 1.5, CHANNEL.y + 2, 3, 6);
  if (pump) fall(ctx, CHANNEL.x0, CHANNEL.y + 8, RESERVOIR.y0 + 6, time);
  // Ball valve on the riser.
  ctx.fillStyle = '#b8322a';
  ctx.fillRect(RISER_X - 2.6, 148.6, 5.2, 1.4);
  ctx.fillStyle = '#5a5f5c';
  ctx.fillRect(RISER_X - 1.6, 149.6, 3.2, 2.4);
}

/** The three towers: round PVC columns with planting ports all round and water trickling down inside. */
export function drawTowers(ctx: CanvasRenderingContext2D, pump: boolean, time: number, season: Season): void {
  for (let ti = 0; ti < TOWERS.length; ti++) {
    const t = TOWERS[ti];
    if (!t) continue;
    const { x, top, bottom, r } = t;
    const body = ctx.createLinearGradient(x - r, 0, x + r, 0);
    body.addColorStop(0, '#c4cac3');
    body.addColorStop(0.35, '#fbfcf8');
    body.addColorStop(0.7, '#e9ece6');
    body.addColorStop(1, '#b2b8b1');
    ctx.fillStyle = body;
    ctx.fillRect(x - r, top, r * 2, bottom - top);
    ctx.fillStyle = '#dfe3dc';
    ctx.beginPath();
    ctx.ellipse(x, top, r + 0.6, 2, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(x - r - 0.6, top - 0.2, r * 2 + 1.2, 1.6);
    // Sight slot: water runs down the inside walls.
    ctx.fillStyle = 'rgba(40,70,80,0.32)';
    ctx.fillRect(x + 2.2, top + 4, 1.6, bottom - top - 8);
    if (pump) {
      ctx.fillStyle = 'rgba(150,212,242,0.95)';
      const span = bottom - top - 12;
      for (let i = 0; i < 10; i++) {
        const yy = top + 5 + ((((time * 40 + i * 15.3 + ti * 7) % span) + span) % span);
        ctx.fillRect(x + 2.6, yy, 0.8, 2.8);
      }
    }
    // Ports all round: side ports stick out, front ports are round. Empty ones hold a dark cap.
    const used = new Set(SLOTS.filter((s) => s.tower === ti).map((s) => `${s.side}:${s.y}`));
    for (let y = top + 12, k = 0; y < bottom - 8; y += 12, k++) {
      const side = k % 2 === 0 ? -1 : 1;
      if (!used.has(`${side}:${y}`) && !SLOTS.some((s) => s.tower === ti && s.side === side && Math.abs(s.y - y) < 9)) {
        port(ctx, x, y, side, r, false);
        herb(ctx, x + side * (r + 2.6), y - 1.4, side, y > 100 ? 'trailing' : 'mound', season, time, ti * 31 + y);
      }
      if (k % 2 === 1) {
        const fx = x + (k % 4 === 1 ? -2.2 : -1.2);
        ctx.fillStyle = '#d2d7cf';
        ctx.beginPath();
        ctx.ellipse(fx, y + 6, 2.2, 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c5f58';
        ctx.beginPath();
        ctx.ellipse(fx, y + 6.3, 1.4, 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const s of SLOTS) if (s.tower === ti) port(ctx, x, s.y, s.side, r, true);
    ctx.fillStyle = '#5d6a66';
    ctx.fillRect(x - r - 1.5, bottom - 2, r * 2 + 3, 2);
  }
}

const HERB_GREEN: Record<Season, RGB> = { spring: [136, 192, 88], summer: [72, 136, 58], autumn: [128, 124, 58], winter: [66, 98, 70] };

/**
 * Decorative herbs in the spare tower ports (thyme trailing from the lower ones, a little marjoram mound
 * higher up). Scenery only: not part of the simulation, but they follow the season.
 */
function herb(ctx: CanvasRenderingContext2D, x: number, y: number, side: number, kind: 'trailing' | 'mound', season: Season, time: number, seed: number): void {
  const rnd = (k: number): number => {
    const s = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const base = HERB_GREEN[season];
  const sparse = season === 'winter' ? 2 : 1;
  const stems = kind === 'trailing' ? 5 : 6;
  ctx.lineCap = 'round';
  for (let s = 0; s < stems; s++) {
    const len = (kind === 'trailing' ? 9.5 : 5) * (0.7 + 0.6 * rnd(s));
    const a0 = kind === 'trailing' ? side * (0.3 + 0.35 * s) : side * (-0.4 + 0.45 * s) - side * 0.2;
    const bendDown = kind === 'trailing' ? 1.4 + 0.6 * rnd(s + 9) : 0.2;
    const sway = Math.sin(time * 1.9 + seed + s) * 0.08;
    let px = x;
    let py = y;
    let a = -Math.PI / 2 + a0 + sway;
    const steps = 6;
    ctx.strokeStyle = css(mixRgb(base, [80, 70, 40], 0.35));
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(px, py);
    const pts: [number, number, number][] = [];
    for (let k = 0; k < steps; k++) {
      // Trailing stems arc outwards and then hang down under their own weight.
      a += side * (bendDown / steps);
      px += Math.cos(a) * (len / steps);
      py += Math.sin(a) * (len / steps);
      ctx.lineTo(px, py);
      pts.push([px, py, a]);
    }
    ctx.stroke();
    for (let k = 0; k < pts.length; k += sparse) {
      const [lx, ly, la] = pts[k] ?? [x, y, 0];
      const tone = 0.88 + 0.24 * rnd(s * 10 + k);
      const autumnTint = season === 'autumn' && rnd(k + s * 3) > 0.6;
      const c: RGB = autumnTint ? [176, 104, 48] : [base[0] * tone, base[1] * tone, base[2] * tone];
      ctx.fillStyle = css(c);
      const sz = kind === 'trailing' ? 0.65 : 0.95;
      for (const off of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(lx + Math.cos(la + off * 1.2) * sz, ly + Math.sin(la + off * 1.2) * sz, sz, sz * 0.6, la + off * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // A few tiny pink thyme flowers in summer.
    if (season === 'summer' && kind === 'trailing' && rnd(s + 40) > 0.5) {
      ctx.fillStyle = '#e4b6d8';
      ctx.beginPath();
      ctx.arc(px, py, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function port(ctx: CanvasRenderingContext2D, x: number, y: number, side: number, r: number, planted: boolean): void {
  const px = x + side * r;
  ctx.fillStyle = '#e5e8e2';
  ctx.beginPath();
  ctx.moveTo(px, y + 3.5);
  ctx.lineTo(px + side * 3.6, y - 0.6);
  ctx.lineTo(px + side * 1.6, y - 2.2);
  ctx.lineTo(px, y - 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = planted ? '#c9b48a' : '#6c6f68';
  ctx.beginPath();
  ctx.ellipse(px + side * 2.6, y - 1.4, 1.6, 0.8, side * -0.7, 0, Math.PI * 2);
  ctx.fill();
}

export function drawChannel(ctx: CanvasRenderingContext2D, pump: boolean, time: number): void {
  const { x0, x1, y, h } = CHANNEL;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#fbfcf8');
  g.addColorStop(1, '#cfd5cd');
  ctx.fillStyle = g;
  ctx.fillRect(x0, y, x1 - x0, h);
  ctx.fillStyle = '#bfc6be';
  ctx.fillRect(x0 - 1, y - 0.4, 1, h + 0.8);
  ctx.fillRect(x1, y - 0.4, 1, h + 0.8);
  ctx.fillStyle = pump ? 'rgba(70,150,200,0.55)' : 'rgba(150,150,140,0.4)';
  ctx.fillRect(x0, y + h - 2, x1 - x0, 1);
  if (pump) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const span = x1 - x0;
    for (let i = 0; i < 14; i++) {
      const xx = x1 - ((((i * 15 + time * 9) % span) + span) % span);
      ctx.fillRect(xx, y + h - 1.9, 2, 0.45);
    }
  }
  // Wooden trestles.
  ctx.fillStyle = '#8a6440';
  for (const sx of [x0 + 6, (x0 + x1) / 2, x1 - 6]) ctx.fillRect(sx - 1, y + h, 2, RESERVOIR.y0 - y - h);
  for (const s of SLOTS) {
    if (s.tower >= 0) continue;
    ctx.fillStyle = '#2b2b27';
    ctx.fillRect(s.x - 3, y - 0.8, 6, 1.2);
    ctx.fillStyle = '#c9b48a';
    ctx.fillRect(s.x - 1.6, y - 2, 3.2, 1.4);
  }
}

export function reservoirWave(x: number, time: number, pump: boolean): number {
  return RESERVOIR.y0 + 8 + Math.sin(x * 0.3 + time * 2.2) * (pump ? 0.35 : 0.1);
}

export function drawReservoir(ctx: CanvasRenderingContext2D, sol: Solution, pump: boolean, time: number, duckBob: number): void {
  const { x0, x1, y0, y1 } = RESERVOIR;
  const tint = mixRgb([120, 180, 210], [170, 150, 90], clamp(sol.ec / 4));
  ctx.fillStyle = 'rgba(40,60,70,0.28)';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = css(tint, 0.62);
  ctx.beginPath();
  ctx.moveTo(x0, y1);
  for (let x = x0; x <= x1; x += 3) ctx.lineTo(x, reservoirWave(x, time, pump));
  ctx.lineTo(x1, y1);
  ctx.closePath();
  ctx.fill();
  // Roots trail down into the tank under each tower.
  ctx.strokeStyle = 'rgba(238,232,206,0.55)';
  ctx.lineWidth = 0.35;
  for (const t of TOWERS) {
    for (let i = 0; i < 7; i++) {
      const rx = t.x - 4 + i * 1.3;
      ctx.beginPath();
      ctx.moveTo(rx, y0 + 1);
      ctx.quadraticCurveTo(rx + Math.sin(time * 0.7 + i) * 1.4, y0 + 10, rx + Math.sin(i * 2) * 2, y0 + 15 + (i % 3) * 3);
      ctx.stroke();
    }
  }
  // Air stone bubbles.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  const water = y0 + 8;
  for (let i = 0; i < 18; i++) {
    const period = 1.6 + (i % 5) * 0.23;
    const ph = ((time + i * 0.37) % period) / period;
    const bx = 116 + (i % 6) * 9 + Math.sin(i * 2.3 + time * 3 + ph * 6) * (1 + ph * 2.5);
    const by = y1 - 3 - ph * (y1 - 3 - water);
    ctx.beginPath();
    ctx.arc(bx, by, 0.35 + ph * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#4a5550';
  ctx.fillRect(114, y1 - 2.4, 50, 1.6);
  // The pump hums (and shivers a little) at the foot of the riser.
  const hum = pump ? Math.sin(time * 120) * 0.12 : 0;
  ctx.fillStyle = '#2d3532';
  ctx.fillRect(RISER_X - 6 + hum, y1 - 9, 12, 8);
  ctx.fillStyle = pump ? '#7be37b' : '#a33';
  ctx.fillRect(RISER_X + 3 + hum, y1 - 7.5, 1.2, 1.2);
  // Rubber duck, the official mascot of the reservoir, patrols between the towers.
  const dx = 160 + Math.sin(time * 0.25) * 62;
  const dy = reservoirWave(dx, time, pump) - 1 - duckBob * 1.5;
  const face = Math.cos(time * 0.25) >= 0 ? 1 : -1;
  ctx.fillStyle = '#f6d23a';
  ctx.beginPath();
  ctx.ellipse(dx, dy, 3.2, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(dx + 2.2 * face, dy - 2.2, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f08a24';
  ctx.beginPath();
  ctx.moveTo(dx + 3.6 * face, dy - 2.4);
  ctx.lineTo(dx + 5 * face, dy - 1.9);
  ctx.lineTo(dx + 3.6 * face, dy - 1.6);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.fillRect(dx + 2.6 * face - 0.25, dy - 2.9, 0.5, 0.5);
  // Tank: timber-clad ends, a clear front, a dark lid.
  ctx.strokeStyle = 'rgba(40,60,60,0.7)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = '#4b5753';
  ctx.fillRect(x0 - 1, y0 - 1.4, x1 - x0 + 2, 2);
  ctx.fillStyle = '#9b7148';
  ctx.fillRect(x0 - 2, y0, 4, y1 - y0);
  ctx.fillRect(x1 - 2, y0, 4, y1 - y0);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x0 + 4, y0 + 1, 1.2, y1 - y0 - 2);
}

export function drawRobot(ctx: CanvasRenderingContext2D, r: Robot, time: number): void {
  if (!r.active) return;
  const y = WORLD.floor - 2.2;
  ctx.fillStyle = '#e9ece6';
  ctx.beginPath();
  ctx.ellipse(r.x, y, 7.5, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a4440';
  ctx.fillRect(r.x - 7.5, y, 15, 2);
  ctx.fillStyle = '#2f3a35';
  ctx.beginPath();
  ctx.ellipse(r.x, y - 0.8, 3, 1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = Math.sin(time * 6) > 0 ? '#7be37b' : '#2f7a3f';
  ctx.fillRect(r.x + r.dir * 4.5 - 0.5, y - 1.3, 1, 0.8);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 0.3;
  const bx = r.x + r.dir * 6.5;
  for (let i = 0; i < 3; i++) {
    const a = time * 14 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(bx, y + 1.6);
    ctx.lineTo(bx + Math.cos(a) * 2.2, y + 1.6 + Math.sin(a) * 0.6);
    ctx.stroke();
  }
}

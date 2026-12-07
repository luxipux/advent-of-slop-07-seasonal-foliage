// Drawing a whole plant from its bush layout: stems, leaves, flowers, trusses and fruit.
import { clamp, mixRgb, RIPE, smoothstep, type Fruit, type Plant, type RGB } from '../sim/index.ts';
import type { BushFruitPos, BushLayout } from './bush.ts';
import { css, drawLeaf } from './leaf.ts';

const UNRIPE: RGB = [36, 98, 34];

export function fruitColor(p: Plant, f: Fruit): RGB {
  const c = p.cultivar;
  const unripe: RGB = c.crop === 'tomato' ? [96, 156, 60] : UNRIPE;
  // Full colour exactly when the fruit becomes pickable (RIPE), so what looks ripe can be harvested.
  const t = clamp(f.ripe / RIPE);
  return t < 0.5 ? mixRgb(unripe, c.midColor, t * 2) : mixRgb(c.midColor, c.fruitColor, (t - 0.5) * 2);
}

export function drawPlant(ctx: CanvasRenderingContext2D, p: Plant, lay: BushLayout, px: number, time: number): void {
  const kind = p.spec.kind;
  ctx.lineCap = 'round';
  for (let i = 0; i < lay.segs.length; i++) {
    const s = lay.segs[i];
    if (s === undefined) continue;
    // Chilli stems lignify near the base: thick, brown-green and sturdy.
    const woody = kind === 'pepper' ? smoothstep(0.9, 2.0, s.thick) : kind === 'tomato' ? 0.12 : 0;
    const base: RGB = kind === 'basil' ? [96, 150, 62] : kind === 'lettuce' ? [150, 190, 100] : [66, 118, 50];
    const col = mixRgb(mixRgb(base, [108, 96, 60], woody), [120, 100, 60], p.dormancy * 0.4);
    ctx.strokeStyle = css(col);
    ctx.lineWidth = Math.max(0.7 / px, s.thick);
    ctx.beginPath();
    ctx.moveTo(s.x0, s.y0);
    ctx.lineTo(s.x1, s.y1);
    ctx.stroke();
    if (kind === 'basil' && s.thick * px > 2.2) {
      // Basil has a square stem: a pale edge running down one face.
      ctx.strokeStyle = 'rgba(214,240,170,0.55)';
      ctx.lineWidth = s.thick * 0.25;
      ctx.beginPath();
      ctx.moveTo(s.x0 + s.thick * 0.22, s.y0);
      ctx.lineTo(s.x1 + s.thick * 0.22, s.y1);
      ctx.stroke();
    }
  }
  // Tomato trusses: a zig-zag stalk from the node through each fruit.
  if (kind === 'tomato') {
    const trusses = new Map<number, BushFruitPos[]>();
    for (const fp of lay.fruits) {
      if (fp.fruit.stage === 'spike') continue;
      const list = trusses.get(fp.fruit.seg) ?? [];
      list.push(fp);
      trusses.set(fp.fruit.seg, list);
    }
    ctx.strokeStyle = '#5f8f3e';
    ctx.lineWidth = Math.max(0.5 / px, 0.32);
    for (const list of trusses.values()) {
      list.sort((a, b) => a.fruit.off - b.fruit.off);
      const first = list[0];
      if (!first) continue;
      ctx.beginPath();
      ctx.moveTo(first.nx, first.ny);
      for (const fp of list) ctx.lineTo(fp.x, fp.y);
      ctx.stroke();
    }
  }
  const frilly = p.cultivar.id === 'lollo';
  for (const l of lay.leaves) drawLeaf(ctx, l.leaf, kind, l.x, l.y, l.ang, l.len, l.w, px, frilly);
  for (const fp of lay.fruits) drawFruit(ctx, p, fp.fruit, fp.x, fp.y, fp.ang, px);
}

function drawFruit(ctx: CanvasRenderingContext2D, p: Plant, f: Fruit, x: number, y: number, ang: number, px: number): void {
  const c = p.cultivar;
  ctx.save();
  ctx.translate(x, y);
  if (f.stage === 'spike') {
    ctx.rotate(ang);
    const lettuce = c.crop === 'lettuce';
    const len = lettuce ? 8 : 7 * clamp(0.3 + f.age / 4);
    ctx.strokeStyle = lettuce ? '#7a9a50' : '#6e8f4a';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    // Basil flowers in whorls up the spike; bolting lettuce has little yellow heads.
    for (let i = 1; i <= 6; i++) {
      const at = (len * i) / 6.4;
      const size = lettuce ? 0.75 : 0.5 + 0.25 * (1 - i / 6);
      for (const side of [-1, 0, 1]) {
        ctx.fillStyle = lettuce ? '#f2d84a' : side === 0 ? '#e9e2f0' : '#fbf8fc';
        ctx.beginPath();
        ctx.ellipse(at, side * 0.9, size, size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }
  if (f.stage === 'flower') {
    const open = clamp(f.age / 0.8);
    const r = (c.crop === 'tomato' ? 1.05 : 1.35) * open;
    if (r * px < 0.6) {
      ctx.restore();
      return;
    }
    // Small white chilli stars at the forks; yellow, swept-back tomato flowers.
    ctx.rotate(ang - Math.PI / 2 + f.tilt);
    ctx.fillStyle = c.crop === 'tomato' ? '#f3d23a' : '#fbfbf4';
    star(ctx, 0, 0, r, 5, 0.42);
    ctx.fillStyle = c.crop === 'tomato' ? '#d99a1e' : '#b8c46a';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const col = fruitColor(p, f);
  if (c.shape === 'cherry') {
    const r = 1.3 * (0.25 + 0.75 * f.size);
    ctx.fillStyle = css(col);
    ctx.beginPath();
    ctx.arc(0, r * 0.6, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, r * 0.25, r * 0.3, r * 0.2, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3c7a2c';
    star(ctx, 0, -r * 0.3, r * 0.55, 5, 0.35);
    ctx.restore();
    return;
  }
  ctx.rotate(ang - Math.PI / 2);
  // Chilli pods hang from the node: length along +y, a slight curve, a glossy streak.
  const L = c.fruitLen * 1.15 * (0.22 + 0.78 * f.size);
  const wRatio = c.shape === 'lantern' ? 0.95 : c.shape === 'bullet' ? 0.34 : c.id === 'lemondrop' ? 0.2 : 0.14;
  const W = L * wRatio;
  const bend = c.shape === 'lantern' ? 0 : L * (c.shape === 'long' ? 0.16 : 0.08) * (f.tilt >= 0 ? 1 : -1);
  ctx.fillStyle = css(col);
  ctx.beginPath();
  if (c.shape === 'lantern') {
    // Scotch bonnet: squat and crumpled, like a tam o'shanter.
    ctx.moveTo(-W * 0.3, 0.6);
    ctx.bezierCurveTo(-W * 0.9, 0.6, -W * 0.7, L * 0.9, -W * 0.25, L);
    ctx.quadraticCurveTo(0, L * 0.82, W * 0.25, L);
    ctx.bezierCurveTo(W * 0.7, L * 0.9, W * 0.9, 0.6, W * 0.3, 0.6);
  } else {
    ctx.moveTo(-W * 0.5, 0.6);
    ctx.bezierCurveTo(-W * 0.62, L * 0.45, -W * 0.3 + bend, L * 0.85, bend * 1.2, L + 0.6);
    ctx.bezierCurveTo(W * 0.3 + bend, L * 0.85, W * 0.62, L * 0.45, W * 0.5, 0.6);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = css(mixRgb(col, [0, 0, 0], 0.25), 0.6);
  ctx.lineWidth = Math.max(0.4 / px, W * 0.05);
  ctx.stroke();
  if (px * L > 5) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = Math.max(0.6 / px, W * 0.13);
    ctx.beginPath();
    ctx.moveTo(-W * 0.22, L * 0.14);
    ctx.quadraticCurveTo(-W * 0.26 + bend * 0.4, L * 0.45, -W * 0.08 + bend * 0.8, L * 0.72);
    ctx.stroke();
  }
  // Calyx and stalk.
  ctx.fillStyle = '#3f7a2e';
  ctx.beginPath();
  ctx.ellipse(0, 0.6, Math.max(W * 0.48, 0.65), 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4c7f34';
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(0, 0.4);
  ctx.quadraticCurveTo(0.4, -0.3, 0, -1);
  ctx.stroke();
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, inner: number): void {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * inner;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

// Drawing a whole plant: net pot, stems, leaves, flowers and fruit.
import { clamp, mixRgb, smoothstep, type Fruit, type Plant, type PlantLayout, type RGB } from '../sim/index.ts';
import { css, drawLeaf } from './leaf.ts';

const UNRIPE: RGB = [40, 104, 38];

export function fruitColor(p: Plant, f: Fruit): RGB {
  const c = p.cultivar;
  const unripe: RGB = c.crop === 'tomato' ? [96, 156, 60] : UNRIPE;
  return f.ripe < 0.5 ? mixRgb(unripe, c.midColor, f.ripe * 2) : mixRgb(c.midColor, c.fruitColor, (f.ripe - 0.5) * 2);
}

export function drawNetPot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#2b2b27';
  ctx.beginPath();
  ctx.moveTo(x - 3.2, y - 1.6);
  ctx.lineTo(x + 3.2, y - 1.6);
  ctx.lineTo(x + 2.6, y + 0.4);
  ctx.lineTo(x - 2.6, y + 0.4);
  ctx.closePath();
  ctx.fill();
  // Rockwool cube.
  ctx.fillStyle = '#c9b48a';
  ctx.fillRect(x - 1.8, y - 2.6, 3.6, 1.4);
}

export function drawPlant(ctx: CanvasRenderingContext2D, p: Plant, lay: PlantLayout, px: number, time: number): void {
  const kind = p.spec.kind;
  // Stems: green when young, woody brown-green when thick (chillies lignify).
  ctx.lineCap = 'round';
  for (let i = 0; i < lay.segs.length; i++) {
    const s = lay.segs[i];
    if (s === undefined) continue;
    const woody = kind === 'pepper' ? smoothstep(1.0, 2.2, s.thick) : kind === 'tomato' ? 0.15 : 0;
    const base: RGB = kind === 'basil' ? [92, 132, 60] : kind === 'lettuce' ? [150, 190, 100] : [70, 120, 52];
    const col = mixRgb(mixRgb(base, [112, 100, 62], woody), [120, 100, 60], p.dormancy * 0.4);
    ctx.strokeStyle = css(col);
    ctx.lineWidth = Math.max(0.7 / px, s.thick);
    ctx.beginPath();
    ctx.moveTo(s.x0, s.y0);
    ctx.lineTo(s.x1, s.y1);
    ctx.stroke();
  }
  const frilly = p.cultivar.id === 'lollo';
  for (const l of lay.leaves) {
    // Turned leaves are behind the stem in this simple 2.5D: draw them a touch darker first? Kept flat.
    drawLeaf(ctx, l.leaf, kind, l.x, l.y, l.ang, l.len, l.w, px, frilly);
  }
  for (const fp of lay.fruits) drawFruit(ctx, p, fp.fruit, fp.x, fp.y, fp.ang, px, time);
}

function drawFruit(ctx: CanvasRenderingContext2D, p: Plant, f: Fruit, x: number, y: number, ang: number, px: number, time: number): void {
  const c = p.cultivar;
  ctx.save();
  ctx.translate(x, y);
  if (f.stage === 'spike') {
    ctx.rotate(ang);
    const lettuce = c.crop === 'lettuce';
    const len = lettuce ? 7 : 6 * clamp(0.3 + f.age / 4);
    ctx.strokeStyle = lettuce ? '#7a9a50' : '#6e8f4a';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.fillStyle = lettuce ? '#f2d84a' : '#f4f1f6';
    for (let i = 1; i < 6; i++) {
      const at = (len * i) / 6;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(at, side * 0.8, lettuce ? 0.7 : 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }
  if (f.stage === 'flower') {
    const open = clamp(f.age / 0.8);
    const r = (c.crop === 'tomato' ? 1.0 : 1.15) * open;
    ctx.fillStyle = c.crop === 'tomato' ? '#f3d23a' : '#fbfbf2';
    // Nodding flower: five petals seen from the side and below.
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i - 2) * 0.55;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.55, r * 0.28, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.crop === 'tomato' ? '#d99a1e' : '#c8cc6a';
    ctx.beginPath();
    ctx.arc(0, r * 0.35, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const col = fruitColor(p, f);
  if (c.shape === 'cherry') {
    const r = 1.25 * (0.25 + 0.75 * f.size);
    ctx.fillStyle = css(col);
    ctx.beginPath();
    ctx.arc(0, r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(-r * 0.35, r * 0.6, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3c7a2c';
    star(ctx, 0, 0.1, r * 0.6, 5);
    ctx.restore();
    return;
  }
  ctx.rotate(ang - Math.PI / 2);
  // Pepper pods hang from the node: length along +y.
  const L = c.fruitLen * (0.22 + 0.78 * f.size);
  const wRatio = c.shape === 'lantern' ? 0.95 : c.shape === 'bullet' ? 0.36 : c.id === 'lemondrop' ? 0.2 : 0.15;
  const W = L * wRatio;
  const bend = c.shape === 'long' ? L * 0.12 * Math.sin(f.tilt * 4 + 1) : 0;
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
    ctx.bezierCurveTo(-W * 0.6, L * 0.5, -W * 0.3 + bend, L * 0.85, bend, L + 0.6);
    ctx.bezierCurveTo(W * 0.35 + bend, L * 0.85, W * 0.6, L * 0.5, W * 0.5, 0.6);
  }
  ctx.closePath();
  ctx.fill();
  if (px * L > 6) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = W * 0.14;
    ctx.beginPath();
    ctx.moveTo(-W * 0.2, L * 0.15);
    ctx.quadraticCurveTo(-W * 0.25 + bend * 0.5, L * 0.5, -W * 0.05 + bend * 0.8, L * 0.75);
    ctx.stroke();
  }
  // Calyx and stem.
  ctx.fillStyle = '#3f7a2e';
  ctx.beginPath();
  ctx.ellipse(0, 0.6, Math.max(W * 0.45, 0.6), 0.55, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4c7f34';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.moveTo(0, 0.4);
  ctx.lineTo(0, -0.8 + 0.2 * Math.sin(time));
  ctx.stroke();
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, n: number): void {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const rr = i % 2 === 0 ? r : r * 0.35;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

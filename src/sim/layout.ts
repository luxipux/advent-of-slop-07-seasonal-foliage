// Turns a plant's structure into positions in the world. Pure geometry, used by the renderer, the
// leaf picker and the simulation (to know where a dropped leaf starts its fall).
import { angleDiff, clamp, smoothstep } from './math.ts';
import type { Fruit, Leaf, Plant } from './plant.ts';

export interface SegPos {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  thick: number;
}

export interface LeafPos {
  leaf: Leaf;
  /** Where the petiole starts. */
  x: number;
  y: number;
  /** Direction of the leaf axis on the canvas, radians (0 = right, π/2 = down). */
  ang: number;
  len: number;
  /** Width scale (foreshortening). */
  w: number;
  /** Leaf centre, for picking. */
  cx: number;
  cy: number;
}

export interface FruitPos {
  fruit: Fruit;
  x: number;
  y: number;
  ang: number;
}

export interface PlantLayout {
  segs: SegPos[];
  leaves: LeafPos[];
  fruits: FruitPos[];
}

const DOWN = Math.PI / 2;

/**
 * sway: radians of bend at the top of the plant (air from the fans), 0 for a still layout.
 * baseAngle: the lean of the plant where it leaves its pot (tower ports point outwards).
 * leafScale: drawing scale for leaves. spread: how far branches splay out (drawing only).
 */
export function layoutPlant(p: Plant, baseX: number, baseY: number, sway = 0, baseAngle = 0, leafScale = 1, spread = 1): PlantLayout {
  const n = p.segs.length;
  const desc = new Array<number>(n).fill(0);
  for (let i = n - 1; i > 0; i--) {
    const parent = p.segs[i]?.parent ?? -1;
    if (parent >= 0) desc[parent] = (desc[parent] ?? 0) + (desc[i] ?? 0) + 1;
  }
  const kind = p.spec.kind;
  const thickBase = kind === 'pepper' ? 0.32 : kind === 'tomato' ? 0.3 : kind === 'lettuce' ? 0.35 : 0.22;
  const abs = new Array<number>(n).fill(0);
  const segs: SegPos[] = [];
  for (let i = 0; i < n; i++) {
    const s = p.segs[i];
    if (s === undefined) continue;
    const parent = s.parent >= 0 ? segs[s.parent] : undefined;
    // A leaning start bends back towards vertical over the first few segments (phototropism).
    const straighten = s.parent >= 0 && s.order === 0 ? -(abs[s.parent] ?? 0) * 0.22 : 0;
    const a = (s.parent >= 0 ? (abs[s.parent] ?? 0) : baseAngle) + s.bend * (s.order >= 1 ? spread : 1) + straighten + sway * (0.06 + 0.04 * s.order);
    abs[i] = a;
    const x0 = parent ? parent.x1 : baseX;
    const y0 = parent ? parent.y1 : baseY;
    segs.push({
      x0, y0,
      x1: x0 + Math.sin(a) * s.len,
      y1: y0 - Math.cos(a) * s.len,
      thick: thickBase + 0.2 * Math.sqrt((desc[i] ?? 0) + 1),
    });
  }

  const leaves: LeafPos[] = [];
  const total = p.leaves.length;
  // Rosette leaves (lettuce) fan out: the newest stands upright in the middle, the oldest lie flat outside.
  let rosette = 0;
  for (const l of p.leaves) if (kind === 'lettuce' && l.seg === 0 && !l.cot) rosette++;
  let r = 0;
  const droopAll = 0.55 * (1 - p.water) + 0.2 * p.dormancy;
  p.leaves.forEach((leaf, i) => {
    const sp = segs[leaf.seg];
    if (sp === undefined) return;
    const old = total > 1 ? 1 - i / (total - 1) : 0;
    let ang: number;
    let x = sp.x1;
    let y = sp.y1;
    if (kind === 'lettuce' && leaf.seg === 0 && !leaf.cot) {
      const outer = rosette > 1 ? 1 - r / (rosette - 1) : 0;
      r++;
      ang = -DOWN + leaf.side * (0.1 + 1.05 * outer + 0.12 * leaf.shape) + sway * 0.2;
      x = baseX + leaf.side * outer * 1.5;
      y = baseY - 0.5;
    } else {
      ang = (abs[leaf.seg] ?? 0) - DOWN + leaf.side * leaf.angle;
    }
    const droop = clamp(0.08 + 0.18 * smoothstep(0, 30, leaf.age) + 0.35 * leaf.dead + droopAll + 0.1 * old) * (kind === 'lettuce' ? 0.15 : 1);
    ang += angleDiff(ang, DOWN) * droop;
    const w = 1 - 0.45 * leaf.turn;
    const len = leaf.size * leafScale * (1 - 0.3 * leaf.turn);
    leaves.push({ leaf, x, y, ang, len, w, cx: x + Math.cos(ang) * len * 0.55, cy: y + Math.sin(ang) * len * 0.55 });
  });

  const fruits: FruitPos[] = [];
  for (const f of p.fruits) {
    const sp = segs[f.seg];
    if (sp === undefined) continue;
    if (f.stage === 'spike') {
      fruits.push({ fruit: f, x: sp.x1, y: sp.y1, ang: (abs[f.seg] ?? 0) - DOWN });
    } else if (kind === 'tomato') {
      const dx = f.side * (2.5 + f.off * 1.5);
      fruits.push({ fruit: f, x: sp.x1 + dx, y: sp.y1 + 1.5 + (f.off % 2) * 2 + f.off * 0.6, ang: DOWN + f.tilt });
    } else {
      fruits.push({ fruit: f, x: sp.x1 + f.side * 0.6, y: sp.y1 + 0.4, ang: DOWN + f.side * 0.25 + f.tilt * 0.6 });
    }
  }
  return { segs, leaves, fruits };
}

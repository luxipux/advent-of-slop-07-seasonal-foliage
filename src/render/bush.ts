// How a plant is drawn: the simulation's stems, leaves and fruit laid out as a compact bush. Each crop
// has its own habit; plants in tower ports leave the cup sideways and arch up towards the light. This is
// drawing only: the simulation keeps its own layout (src/sim/layout.ts) for where dropped leaves start.
import { angleDiff, clamp, smoothstep, type CropKind, type FruitPos, type LeafPos, type Plant, type SegPos } from '../sim/index.ts';

export interface BushFruitPos extends FruitPos {
  /** The node the fruit or truss hangs from. */
  nx: number;
  ny: number;
}

export interface BushLayout {
  segs: SegPos[];
  /** Absolute angle of each segment from vertical. */
  segAng: number[];
  leaves: LeafPos[];
  fruits: BushFruitPos[];
}

interface Habit {
  /** Scale of main-stem and branch segment lengths. */
  stem: number;
  branch: number;
  /** How far forks splay. */
  spread: number;
  /** How strongly the main stem turns back up after leaving a port. */
  straighten: number;
  leaf: number;
  /** Extra angle of leaves away from the stem. */
  leafOut: number;
  thick: number;
}

const HABIT: Record<CropKind, Habit> = {
  pepper: { stem: 0.5, branch: 0.7, spread: 1.75, straighten: 0.42, leaf: 1.3, leafOut: 1.1, thick: 1.55 },
  tomato: { stem: 0.72, branch: 0.8, spread: 1.5, straighten: 0.35, leaf: 1.25, leafOut: 1.05, thick: 1.25 },
  basil: { stem: 0.8, branch: 0.85, spread: 1.35, straighten: 0.5, leaf: 1.35, leafOut: 1, thick: 1.2 },
  lettuce: { stem: 1, branch: 1, spread: 1, straighten: 0, leaf: 1.32, leafOut: 1, thick: 1 },
};

const DOWN = Math.PI / 2;

/**
 * baseAngle: direction the plant leaves its pot (0 up; ±1 out of a tower port).
 * sway: bend from the circulation fan, radians; time drives the leaves' own flutter.
 */
export function bushLayout(p: Plant, baseX: number, baseY: number, baseAngle: number, sway: number, time: number): BushLayout {
  const kind = p.spec.kind;
  const h = HABIT[kind];
  const n = p.segs.length;
  const desc = new Array<number>(n).fill(0);
  for (let i = n - 1; i > 0; i--) {
    const parent = p.segs[i]?.parent ?? -1;
    if (parent >= 0) desc[parent] = (desc[parent] ?? 0) + (desc[i] ?? 0) + 1;
  }
  const depth = new Array<number>(n).fill(0);
  const abs = new Array<number>(n).fill(0);
  const segs: SegPos[] = [];
  for (let i = 0; i < n; i++) {
    const s = p.segs[i];
    if (s === undefined) continue;
    const parent = s.parent >= 0 ? segs[s.parent] : undefined;
    const pa = s.parent >= 0 ? (abs[s.parent] ?? 0) : baseAngle;
    depth[i] = s.parent >= 0 ? (depth[s.parent] ?? 0) + 1 : 0;
    let a = pa + s.bend * (s.order >= 1 ? h.spread : 1);
    // Out of the port, the main stem turns up to the light; branches that splay too far are held up too.
    if (s.order === 0) a -= a * h.straighten;
    else if (Math.abs(a) > 0.95) a -= (a - Math.sign(a) * 0.95) * 0.5;
    a += sway * (0.03 + 0.025 * (depth[i] ?? 0));
    abs[i] = a;
    const len = s.len * (s.order === 0 ? h.stem : h.branch);
    const x0 = parent ? parent.x1 : baseX;
    const y0 = parent ? parent.y1 : baseY;
    segs.push({ x0, y0, x1: x0 + Math.sin(a) * len, y1: y0 - Math.cos(a) * len, thick: (0.22 + 0.17 * Math.sqrt((desc[i] ?? 0) + 1)) * h.thick });
  }

  const leaves: LeafPos[] = [];
  const total = p.leaves.length;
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
      // A loose rosette: young leaves stand up in the middle, old ones splay outwards.
      const outer = rosette > 1 ? 1 - r / (rosette - 1) : 0;
      r++;
      ang = -DOWN + leaf.side * (0.18 + 1.12 * outer + 0.15 * leaf.shape) + sway * 0.25;
      x = baseX + leaf.side * outer * 2.2;
      y = baseY - 0.6;
    } else {
      ang = (abs[leaf.seg] ?? 0) - DOWN + leaf.side * leaf.angle * h.leafOut;
    }
    const droop = clamp(0.06 + 0.16 * smoothstep(0, 30, leaf.age) + 0.35 * leaf.dead + droopAll + 0.08 * old) * (kind === 'lettuce' ? 0.15 : 1);
    ang += angleDiff(ang, DOWN) * droop;
    // Each leaf flutters a little on its own in the fan's draught.
    ang += Math.sin(time * 2.6 + leaf.id * 1.37 + p.seed) * 0.05;
    const w = 1 - 0.45 * leaf.turn;
    const len = leaf.size * h.leaf * (1 - 0.3 * leaf.turn);
    leaves.push({ leaf, x, y, ang, len, w, cx: x + Math.cos(ang) * len * 0.55, cy: y + Math.sin(ang) * len * 0.55 });
  });

  const fruits: BushFruitPos[] = [];
  for (const f of p.fruits) {
    const sp = segs[f.seg];
    if (sp === undefined) continue;
    const nx = sp.x1;
    const ny = sp.y1;
    if (f.stage === 'spike') {
      fruits.push({ fruit: f, x: nx, y: ny, ang: (abs[f.seg] ?? 0) - DOWN, nx, ny });
    } else if (kind === 'tomato') {
      // A truss: a zig-zag stalk hanging out and down from the node, fruit along it.
      const d = DOWN - f.side * 0.7 + Math.sin(time * 1.3 + f.seg) * 0.04;
      const along = 1.8 + f.off * 1.45;
      const zig = (f.off % 2 ? 1 : -1) * 1.1;
      fruits.push({
        fruit: f,
        x: nx + Math.cos(d) * along - Math.sin(d) * zig,
        y: ny + Math.sin(d) * along + Math.cos(d) * zig,
        ang: DOWN + f.tilt * 0.4, nx, ny,
      });
    } else {
      fruits.push({ fruit: f, x: nx + f.side * 0.5, y: ny + 0.3, ang: DOWN + f.side * 0.22 + f.tilt * 0.5 + Math.sin(time * 1.7 + f.id) * 0.04, nx, ny });
    }
  }
  return { segs, segAng: abs, leaves, fruits };
}

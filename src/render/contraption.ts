// The dosing contraption: a gantry crane fetches the bottle, a marble rolls down two ramps onto a
// seesaw, the seesaw flips the bottle over a funnel, and the dose goes into the reservoir. Pure show:
// the dose itself is applied to the simulation through the onDose callback.
import { clamp, smoothstep, type Nutrient, type RGB } from '../sim/index.ts';
import { css } from './leaf.ts';

interface Bottle {
  n: Nutrient;
  label: string;
  x: number;
  liquid: RGB;
  level: number;
}

const SHELF_Y = 178;
const RAIL_Y = 88;
const PARK_X = 336;
const POUR_X = 330;
const LIFT_Y = 127;
const NECK_Y = SHELF_Y - 17;
const HOPPER: [number, number] = [302, 93];
const RAMP1: [number, number, number, number] = [300, 99, 262, 108];
const RAMP2: [number, number, number, number] = [262, 115, 292, 125];
const PIVOT: [number, number] = [310, 150];
const ARM = 18;

export type ContraptionSound = 'crane' | 'roll' | 'clack' | 'pour' | 'squeak';

/** Key times of one run, in seconds. */
const T = {
  trolleyOut: [0, 0.7], lower: [0.7, 1.2], lift: [1.2, 1.9], carry: [1.9, 2.7], drop: [2.7, 3.0],
  ramp1: [3.0, 3.8], fall1: [3.8, 4.0], ramp2: [4.0, 4.5], fall2: [4.5, 4.8], flip: [4.8, 5.3],
  pour: [5.3, 6.6], unflip: [6.6, 7.0], carryBack: [7.0, 7.7], lowerBack: [7.7, 8.2], hookUp: [8.2, 8.5], park: [8.5, 9.0],
} as const;
const DOSE_AT = 6.0;
const END = 9.0;

const seg = (t: number, [a, b]: readonly [number, number]): number => clamp((t - a) / (b - a));
const ease = (x: number): number => smoothstep(0, 1, x);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class Contraption {
  bottles: Bottle[] = [
    { n: 'n', label: 'N', x: 280, liquid: [150, 204, 232], level: 0.9 },
    { n: 'k', label: 'K', x: 292, liquid: [226, 176, 70], level: 0.9 },
    { n: 'mg', label: 'Mg', x: 304, liquid: [236, 236, 244], level: 0.9 },
    { n: 'fe', label: 'Fe', x: 316, liquid: [128, 40, 30], level: 0.9 },
  ];
  queue: Nutrient[] = [];
  active: { bottle: Bottle; t: number; dosed: boolean } | null = null;
  marbles = 0;
  duckBob = 0;
  onDose: (n: Nutrient) => void = () => {};
  onSound: (s: ContraptionSound) => void = () => {};
  private cues = new Set<string>();

  request(n: Nutrient): void {
    this.queue.push(n);
  }

  get pending(): number {
    return this.queue.length + (this.active ? 1 : 0);
  }

  update(dt: number): void {
    this.duckBob = Math.max(0, this.duckBob - dt * 1.5);
    if (!this.active) {
      const n = this.queue.shift();
      const bottle = this.bottles.find((b) => b.n === n);
      if (!bottle) return;
      this.active = { bottle, t: 0, dosed: false };
      this.cues.clear();
    }
    const a = this.active;
    a.t += dt;
    this.cue('crane', 0);
    this.cue('roll', T.ramp1[0]);
    this.cue('roll2', T.ramp2[0], 'roll');
    this.cue('clack', T.fall2[1]);
    this.cue('pour', T.pour[0]);
    if (!a.dosed && a.t >= DOSE_AT) {
      a.dosed = true;
      a.bottle.level = a.bottle.level < 0.25 ? 0.95 : a.bottle.level - 0.17;
      this.duckBob = 1;
      this.onSound('squeak');
      this.onDose(a.bottle.n);
    }
    if (a.t >= END) {
      this.marbles++;
      this.active = null;
    }
  }

  private cue(key: string, at: number, sound: ContraptionSound = key as ContraptionSound): void {
    if (this.active && this.active.t >= at && !this.cues.has(key)) {
      this.cues.add(key);
      this.onSound(sound);
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number): void {
    const a = this.active;
    const t = a ? a.t : 99;
    ctx.fillStyle = '#4a8fd6';
    for (let i = 0; i < Math.min(this.marbles, 24); i++) {
      ctx.beginPath();
      ctx.arc(259.4 + (i % 5) * 1.3, 177 - Math.floor(i / 5) * 1.3, 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Seesaw: rests with its right end down; the marble on the left end lifts the right end.
    const flip = ease(seg(t, T.flip)) * (1 - ease(seg(t, T.unflip)));
    const tilt = lerp(0.3, -0.25, flip);
    const lx = PIVOT[0] - Math.cos(tilt) * ARM;
    const ly = PIVOT[1] - Math.sin(tilt) * ARM;
    const rx = PIVOT[0] + Math.cos(tilt) * ARM;
    const ry = PIVOT[1] + Math.sin(tilt) * ARM;
    ctx.strokeStyle = '#7a5532';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.fillStyle = '#5a5f5c';
    ctx.beginPath();
    ctx.moveTo(PIVOT[0], PIVOT[1]);
    ctx.lineTo(PIVOT[0] - 2.4, PIVOT[1] + 4);
    ctx.lineTo(PIVOT[0] + 2.4, PIVOT[1] + 4);
    ctx.fill();

    // Trolley and bottle positions.
    let trolley = PARK_X;
    let hookY = RAIL_Y + 4;
    let carried = false;
    let bottleX = 0;
    let rot = 0;
    if (a) {
      const bx = a.bottle.x;
      trolley = lerp(PARK_X, bx, ease(seg(t, T.trolleyOut)));
      hookY = lerp(RAIL_Y + 4, NECK_Y, ease(seg(t, T.lower)));
      if (t >= T.lift[0]) {
        carried = true;
        hookY = lerp(NECK_Y, LIFT_Y, ease(seg(t, T.lift)));
      }
      if (t >= T.carry[0]) trolley = lerp(bx, POUR_X, ease(seg(t, T.carry)));
      rot = Math.PI * 0.85 * (ease(seg(t, [T.flip[0] + 0.1, T.flip[1]])) * (1 - ease(seg(t, T.unflip))));
      if (t >= T.carryBack[0]) trolley = lerp(POUR_X, bx, ease(seg(t, T.carryBack)));
      if (t >= T.lowerBack[0]) hookY = lerp(LIFT_Y, NECK_Y, ease(seg(t, T.lowerBack)));
      if (t >= T.hookUp[0]) {
        carried = false;
        hookY = lerp(NECK_Y, RAIL_Y + 4, ease(seg(t, T.hookUp)));
      }
      if (t >= T.park[0]) trolley = lerp(bx, PARK_X, ease(seg(t, T.park)));
      bottleX = trolley;
    }
    for (const b of this.bottles) {
      if (a && carried && b === a.bottle) continue;
      drawBottle(ctx, b, b.x, NECK_Y, 0);
    }
    if (a && carried) drawBottle(ctx, a.bottle, bottleX, hookY, rot);
    ctx.fillStyle = '#3e4542';
    ctx.fillRect(trolley - 2.5, RAIL_Y - 1.8, 5, 2.6);
    ctx.strokeStyle = '#2b2f2d';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(trolley, RAIL_Y);
    ctx.lineTo(trolley, hookY);
    ctx.stroke();
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(trolley, hookY + 0.6, 0.8, -Math.PI / 2, Math.PI);
    ctx.stroke();

    if (a && t >= T.pour[0] && t < T.pour[1]) {
      // The pour: a wobbling stream from the bottle mouth into the funnel.
      ctx.strokeStyle = css(a.bottle.liquid, 0.85);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let y = LIFT_Y + 1; y < 167; y += 2) {
        const wob = Math.sin(y * 0.8 - time * 18) * 0.25;
        if (y === LIFT_Y + 1) ctx.moveTo(POUR_X + wob, y);
        else ctx.lineTo(POUR_X + wob, y);
      }
      ctx.stroke();
    }

    // The marble.
    const m = this.marble(t, lx, ly);
    if (m) {
      ctx.fillStyle = '#4a8fd6';
      ctx.beginPath();
      ctx.arc(m[0], m[1] - 1, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(m[0] - 0.5, m[1] - 1.6, 0.4, 0.4);
    }
  }

  private marble(t: number, lx: number, ly: number): [number, number] | null {
    if (!this.active || t < T.drop[0] || t > T.unflip[1]) return null;
    const accel = (x: number): number => x * x;
    if (t < T.drop[1]) return [HOPPER[0] - 1, lerp(HOPPER[1], RAMP1[1], seg(t, T.drop))];
    if (t < T.ramp1[1]) {
      const k = accel(seg(t, T.ramp1));
      return [lerp(RAMP1[0], RAMP1[2], k), lerp(RAMP1[1], RAMP1[3], k)];
    }
    if (t < T.fall1[1]) return [RAMP1[2], lerp(RAMP1[3], RAMP2[1], seg(t, T.fall1))];
    if (t < T.ramp2[1]) {
      const k = accel(seg(t, T.ramp2));
      return [lerp(RAMP2[0], RAMP2[2], k), lerp(RAMP2[1], RAMP2[3], k)];
    }
    if (t < T.fall2[1]) return [lerp(RAMP2[2], lx + 1, seg(t, T.fall2)), lerp(RAMP2[3], ly, accel(seg(t, T.fall2)))];
    if (t < T.unflip[0]) return [lx + 1, ly];
    // Rolls off into the jar.
    const k = seg(t, T.unflip);
    return [lerp(lx, 262, k), lerp(ly, 176, k * k)];
  }
}

function drawBottle(ctx: CanvasRenderingContext2D, b: Bottle, x: number, neckY: number, rot: number): void {
  ctx.save();
  ctx.translate(x, neckY);
  ctx.rotate(rot);
  // Origin at the top of the neck; the body hangs below.
  ctx.fillStyle = 'rgba(235,240,240,0.75)';
  ctx.fillRect(-1.3, 0, 2.6, 3);
  ctx.beginPath();
  ctx.moveTo(-1.3, 3);
  ctx.lineTo(-4, 5.5);
  ctx.lineTo(-4, 17);
  ctx.lineTo(4, 17);
  ctx.lineTo(4, 5.5);
  ctx.lineTo(1.3, 3);
  ctx.closePath();
  ctx.fill();
  const top = 17 - 11.5 * b.level;
  ctx.fillStyle = css(b.liquid, 0.9);
  ctx.fillRect(-3.6, top, 7.2, 17 - top - 0.4);
  ctx.strokeStyle = 'rgba(60,70,70,0.6)';
  ctx.lineWidth = 0.3;
  ctx.stroke();
  ctx.fillStyle = '#3c4441';
  ctx.fillRect(-1.5, -0.8, 3, 1);
  // Masking-tape label, written in marker.
  ctx.fillStyle = '#efe2bd';
  ctx.fillRect(-3.6, 9, 7.2, 4);
  ctx.fillStyle = '#1f2a8a';
  ctx.font = 'bold 3.2px "Marker Felt", "Comic Sans MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.label, 0, 11.2);
  ctx.restore();
}

/** The parts of the contraption that never move: pegboard, shelf, funnel, rail, ramps, hopper, jar. */
export function drawPegboard(ctx: CanvasRenderingContext2D): void {
  // Pegboard.
  ctx.fillStyle = '#c7a878';
  ctx.fillRect(256, 84, 82, 96);
  ctx.fillStyle = 'rgba(70,50,30,0.35)';
  for (let x = 259; x < 338; x += 4) for (let y = 87; y < 178; y += 4) ctx.fillRect(x, y, 0.7, 0.7);
  // Shelf, funnel and drip tube.
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(274, SHELF_Y, 50, 1.6);
  ctx.fillStyle = '#9aa29e';
  ctx.beginPath();
  ctx.moveTo(POUR_X - 4, 163);
  ctx.lineTo(POUR_X + 4, 163);
  ctx.lineTo(POUR_X + 0.8, 170);
  ctx.lineTo(POUR_X - 0.8, 170);
  ctx.fill();
  ctx.fillRect(POUR_X - 0.5, 170, 1, 18);
  // Gantry rail.
  ctx.fillStyle = '#5b6360';
  ctx.fillRect(262, RAIL_Y - 1.2, 76, 1.4);
  // Ramps and hopper.
  ctx.strokeStyle = '#6d4c2e';
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  for (const r of [RAMP1, RAMP2]) {
    ctx.beginPath();
    ctx.moveTo(r[0], r[1]);
    ctx.lineTo(r[2], r[3]);
    ctx.stroke();
  }
  ctx.fillStyle = '#8c8f8c';
  ctx.beginPath();
  ctx.moveTo(HOPPER[0] - 3, HOPPER[1] - 4);
  ctx.lineTo(HOPPER[0] + 3, HOPPER[1] - 4);
  ctx.lineTo(HOPPER[0] + 1, HOPPER[1]);
  ctx.lineTo(HOPPER[0] - 1, HOPPER[1]);
  ctx.fill();
  // Marble jar.
  ctx.strokeStyle = 'rgba(80,90,90,0.8)';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(258, 170, 8, 8);
}

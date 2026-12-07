// Falling leaves with a little physics, the litter on the floor, and the robot vacuum that composts it.
// Stepped with its own fixed real-time step, so a leaf takes the same couple of seconds to fall at any
// time-lapse speed.
import type { CropKind } from './crops.ts';
import { SURFACES, WORLD } from './geometry.ts';
import type { Leaf } from './plant.ts';
import type { Rng } from './rng.ts';

export const PARTICLE_DT = 1 / 60;

export interface FallingLeaf {
  leaf: Leaf;
  crop: CropKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  baseRot: number;
  phase: number;
  freq: number;
  amp: number;
  resting: boolean;
  surface: number;
  restT: number;
  /** When resting: slides off with the fan's draught, or just withers away. */
  slides: boolean;
  alpha: number;
}

export interface Litter {
  leaf: Leaf;
  crop: CropKind;
  x: number;
  y: number;
  rot: number;
}

export interface Robot {
  active: boolean;
  x: number;
  dir: number;
  cooldown: number;
}

export interface Particles {
  falling: FallingLeaf[];
  litter: Litter[];
  robot: Robot;
  wind: number;
  t: number;
}

export const MAX_FALLING = 260;
export const MAX_LITTER = 240;
const GRAVITY = 320;
const DRAG = 6.5;

export const newParticles = (): Particles => ({ falling: [], litter: [], robot: { active: false, x: -30, dir: 1, cooldown: 0 }, wind: 0, t: 0 });

export function spawnLeaf(ps: Particles, leaf: Leaf, crop: CropKind, x: number, y: number, rot: number, rng: Rng): void {
  if (ps.falling.length >= MAX_FALLING) ps.falling.shift();
  ps.falling.push({
    leaf, crop, x, y, vx: rng.range(-6, 6), vy: 0, rot, baseRot: rot,
    phase: rng.range(0, Math.PI * 2), freq: rng.range(2.2, 4), amp: rng.range(12, 26),
    resting: false, surface: -1, restT: 0, slides: rng.chance(0.65), alpha: 1,
  });
}

/** Advances the particles by PARTICLE_DT. Returns how many leaves the robot composted. */
export function stepParticles(ps: Particles, rng: Rng): number {
  const dt = PARTICLE_DT;
  ps.t += dt;
  // The circulation fans give a gentle, wandering draught.
  ps.wind = 5 * Math.sin(ps.t * 0.31) + 3 * Math.sin(ps.t * 0.83 + 1.7);
  for (let i = ps.falling.length - 1; i >= 0; i--) {
    const f = ps.falling[i];
    if (f === undefined) continue;
    if (f.resting) {
      f.restT += dt;
      const surface = SURFACES[f.surface];
      if (surface === undefined) continue;
      if (f.slides && f.restT > 4) {
        // Pushed along the channel by the draught until it drops off the end.
        const dir = f.x < (surface.x0 + surface.x1) / 2 ? -1 : 1;
        f.x += dir * 22 * dt;
        f.rot += dir * 0.6 * dt;
        if (f.x < surface.x0 || f.x > surface.x1) {
          f.resting = false;
          f.vx = dir * 12;
          f.vy = 5;
        }
      } else if (!f.slides && f.restT > 7) {
        f.alpha -= dt / 2.5;
        if (f.alpha <= 0) ps.falling.splice(i, 1);
      }
      continue;
    }
    f.phase += f.freq * dt;
    const sway = Math.sin(f.phase);
    f.vx += (ps.wind + sway * f.amp - f.vx) * Math.min(1, 4 * dt);
    f.vy += GRAVITY * dt - f.vy * DRAG * dt;
    // A leaf falls slower while it glides sideways at the ends of its swing.
    const glide = 0.5 + 0.5 * Math.abs(Math.cos(f.phase));
    const prevY = f.y;
    f.x += f.vx * dt;
    f.y += f.vy * glide * dt;
    f.rot = f.baseRot + sway * 0.9;
    if (f.x < 2) f.vx = Math.abs(f.vx);
    if (f.x > WORLD.w - 2) f.vx = -Math.abs(f.vx);
    for (let s = 0; s < SURFACES.length; s++) {
      const surface = SURFACES[s];
      if (surface === undefined || s === f.surface) continue;
      if (prevY <= surface.y && f.y >= surface.y && f.x >= surface.x0 && f.x <= surface.x1) {
        f.y = surface.y;
        if (surface.floor) {
          if (ps.litter.length >= MAX_LITTER) ps.litter.shift();
          ps.litter.push({ leaf: f.leaf, crop: f.crop, x: f.x, y: surface.y - rng.range(0, 1.2), rot: rng.range(-0.5, 0.5) + (rng.chance(0.5) ? 0 : Math.PI) });
          ps.falling.splice(i, 1);
        } else {
          f.resting = true;
          f.surface = s;
          f.restT = 0;
          f.rot = rng.chance(0.5) ? rng.range(-0.25, 0.25) : Math.PI + rng.range(-0.25, 0.25);
        }
        break;
      }
    }
  }
  return stepRobot(ps, dt);
}

function stepRobot(ps: Particles, dt: number): number {
  const r = ps.robot;
  if (!r.active) {
    r.cooldown -= dt;
    if (r.cooldown <= 0 && ps.litter.length >= 45) {
      r.active = true;
      r.dir = r.x < 0 ? 1 : -1;
      r.x = r.dir > 0 ? -20 : WORLD.w + 20;
    }
    return 0;
  }
  r.x += r.dir * 32 * dt;
  let eaten = 0;
  for (let i = ps.litter.length - 1; i >= 0; i--) {
    const l = ps.litter[i];
    if (l !== undefined && Math.abs(l.x - r.x) < 8) {
      ps.litter.splice(i, 1);
      eaten++;
    }
  }
  if ((r.dir > 0 && r.x > WORLD.w + 20) || (r.dir < 0 && r.x < -20)) {
    r.active = false;
    r.cooldown = 25;
  }
  return eaten;
}

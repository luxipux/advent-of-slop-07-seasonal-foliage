// Draws a World onto a canvas. Reads the simulation, never changes it.
import {
  clamp, layoutPlant, ledColor, mixRgb, SLOTS, WORLD,
  type FallingLeaf, type Litter, type PlantLayout, type Season, type World,
} from '../sim/index.ts';
import type { DosingStation } from './dosing.ts';
import { css, drawLeaf } from './leaf.ts';
import { drawPlant } from './plants.ts';
import {
  drawBenchAndShelf, drawBulb, drawBulbGlow, drawChannel, drawClock, drawFan, drawGlazing, drawLedBars, drawLedGlow,
  drawOutdoor, drawPlumbing, drawReservoir, drawRobot, drawTowers, drawWallAndFloor, outdoorLight,
} from './scene.ts';

export interface LeafPick {
  slot: number;
  leafId: number;
}

export interface FrameState {
  /** Real seconds since start, for animation. */
  time: number;
  inspect: boolean;
  hover: LeafPick | null;
  selected: LeafPick | null;
  /** Time-lapse speed in greenhouse hours per second; fast speeds blur day and night together. */
  speedHours: number;
}

/** Leaves are drawn a little larger than the simulation's centimetres, so the plants read well. */
const LEAF_SCALE = 1.3;
/** On narrow screens the view may crop to this span (the bench on the left is the first to go). */
const NARROW = { x0: 40, x1: 300 } as const;

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private cw = 1;
  private ch = 1;
  private layouts: (PlantLayout | null)[] = [];
  private season: Season | null = null;
  private prevSeason: Season = 'spring';
  private fade = 1;
  private darkness = 0.2;
  private lit = 1;
  private static: HTMLCanvasElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    this.ctx = ctx;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cw = Math.max(1, r.width);
    this.ch = Math.max(1, r.height);
    this.canvas.width = Math.round(this.cw * this.dpr);
    this.canvas.height = Math.round(this.ch * this.dpr);
    // Fill the width with the greenhouse; narrow screens crop the bench rather than shrink the plants.
    const narrow = this.cw < 640;
    const span = narrow ? NARROW.x1 - NARROW.x0 : WORLD.w;
    const centre = narrow ? (NARROW.x0 + NARROW.x1) / 2 : WORLD.w / 2;
    this.scale = Math.min(this.cw / span, this.ch / WORLD.h);
    this.ox = this.cw / 2 - centre * this.scale;
    // The floor sits at the bottom; extra height goes to the glass roof.
    this.oy = this.ch - WORLD.h * this.scale;
    this.static = null;
  }

  private view(): [number, number, number, number] {
    return [-this.ox / this.scale, -this.oy / this.scale, (this.cw - this.ox) / this.scale, (this.ch - this.oy) / this.scale];
  }

  /** Glazing bars, brick, floor, bench and shelf: drawn once per size over the live outdoor view. */
  private staticLayer(): HTMLCanvasElement {
    if (this.static) return this.static;
    const layer = document.createElement('canvas');
    layer.width = this.canvas.width;
    layer.height = this.canvas.height;
    const ctx = layer.getContext('2d');
    if (ctx) {
      const px = this.scale * this.dpr;
      ctx.setTransform(px, 0, 0, px, this.ox * this.dpr, this.oy * this.dpr);
      const [x0, y0, x1, y1] = this.view();
      drawGlazing(ctx, x0, y0, x1);
      drawWallAndFloor(ctx, x0, x1, y1);
      drawBenchAndShelf(ctx);
      drawBulb(ctx);
    }
    this.static = layer;
    return layer;
  }

  toWorld(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [(clientX - r.left - this.ox) / this.scale, (clientY - r.top - this.oy) / this.scale];
  }

  pickLeaf(world: World, clientX: number, clientY: number): LeafPick | null {
    const [x, y] = this.toWorld(clientX, clientY);
    let best: LeafPick | null = null;
    let bestD = Infinity;
    const reach = 16 / this.scale;
    this.layouts.forEach((lay, slot) => {
      if (!lay || !world.plants[slot]) return;
      for (const l of lay.leaves) {
        const d = Math.hypot(l.cx - x, l.cy - y);
        const limit = Math.max(l.len * 0.6, reach);
        if (d < limit && d < bestD) {
          bestD = d;
          best = { slot, leafId: l.leaf.id };
        }
      }
    });
    return best;
  }

  draw(world: World, dosing: DosingStation, fs: FrameState, dt: number): void {
    const ctx = this.ctx;
    const px = this.scale * this.dpr;
    const time = fs.time;
    const c = world.controls;
    const env = world.env;
    if (this.season !== world.season) {
      this.prevSeason = this.season ?? world.season;
      this.season = world.season;
      this.fade = 0;
    }
    this.fade = Math.min(1, this.fade + dt / 2);
    const [vx0, vy0, vx1, vy1] = this.view();

    ctx.setTransform(px, 0, 0, px, this.ox * this.dpr, this.oy * this.dpr);
    // The season outside, through the glass.
    if (this.fade < 1 && this.prevSeason !== world.season) {
      drawOutdoor(ctx, this.prevSeason, world.hour, time, vx0, vy0, vx1);
      ctx.globalAlpha = this.fade;
    }
    drawOutdoor(ctx, world.season, world.hour, time, vx0, vy0, vx1);
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.staticLayer(), 0, 0);
    ctx.setTransform(px, 0, 0, px, this.ox * this.dpr, this.oy * this.dpr);

    drawClock(ctx, world.hour);
    drawFan(ctx, time);
    drawLedBars(ctx, c, env.lightOn || fs.speedHours >= 24);
    drawPlumbing(ctx, c.pump, time);
    drawTowers(ctx, c.pump, time);
    drawReservoir(ctx, world.solution, c.pump, time, dosing.duckBob);
    dosing.draw(ctx, time, world.solution, c.ecTarget, c.phTarget);

    // Tower plants first, then the channel in front with its lettuce and basil.
    this.layouts = [];
    const drawSlot = (i: number): void => {
      const slot = SLOTS[i];
      const p = world.plants[i];
      if (!slot || !p) {
        this.layouts[i] = null;
        return;
      }
      const sway = 0.05 * Math.sin(time * 1.6 + i * 1.3) + 0.025 * Math.sin(time * 3.3 + i);
      const bx = slot.x + slot.side * 2.2;
      const by = slot.tower >= 0 ? slot.y - 1.6 : slot.y - 2;
      const lay = layoutPlant(p, bx, by, sway, slot.lean, LEAF_SCALE, p.spec.kind === 'pepper' ? 1.6 : 1.25);
      this.layouts[i] = lay;
      drawPlant(ctx, p, lay, px, time);
    };
    SLOTS.forEach((s, i) => s.tower >= 0 && drawSlot(i));
    drawChannel(ctx, c.pump, time);
    SLOTS.forEach((s, i) => s.tower < 0 && drawSlot(i));

    for (const l of world.particles.litter) this.drawLitter(l, px);
    for (const f of world.particles.falling) this.drawFalling(f, px);
    drawRobot(ctx, world.particles.robot, time);

    // Lighting. In a greenhouse the daylight comes in too; the LEDs add their colour on top.
    const outdoor = outdoorLight(world.season, world.hour);
    const dayDark = (1 - c.intensity) * 0.22 * (1 - outdoor * 0.6);
    const nightDark = 0.66 - 0.5 * outdoor;
    // Above a day per second the eye sees the average: no strobing between day and night.
    const blur = clamp((fs.speedHours - 6) / 18);
    const frac = Math.min(1, c.photoperiod / 24);
    const lit = blur * frac + (1 - blur) * (env.lightOn ? 1 : 0);
    const target = lit * dayDark + (1 - lit) * nightDark;
    this.darkness += (target - this.darkness) * Math.min(1, dt * 4);
    this.lit += (lit - this.lit) * Math.min(1, dt * 4);
    if (this.lit > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = css(mixRgb(ledColor(c.redBlue, c.white), [255, 255, 255], 0.55), (0.2 + 0.2 * (1 - c.white)) * this.lit * (1 - outdoor * 0.5));
      ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
      ctx.restore();
    }
    // Night is a warm dark, not a cold blue one.
    ctx.fillStyle = `rgba(30,18,24,${this.darkness.toFixed(3)})`;
    ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    if (this.lit > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.lit;
      drawLedGlow(ctx, c, 1 - outdoor);
      ctx.restore();
    }
    drawBulbGlow(ctx, clamp((this.darkness - 0.08) * 2.2));
    dosing.drawLights(ctx, world.solution, c.ecTarget, c.phTarget);

    if (fs.inspect) {
      this.ring(fs.hover, 'rgba(255,255,255,0.9)', true);
      this.ring(fs.selected, '#ffd34d', false);
    }
  }

  private ring(pick: LeafPick | null, color: string, dashed: boolean): void {
    if (!pick) return;
    const l = this.layouts[pick.slot]?.leaves.find((x) => x.leaf.id === pick.leafId);
    if (!l) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 / this.scale;
    if (dashed) ctx.setLineDash([4 / this.scale, 3 / this.scale]);
    ctx.beginPath();
    ctx.arc(l.cx, l.cy, Math.max(l.len * 0.6, 7 / this.scale), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawFalling(f: FallingLeaf, px: number): void {
    const ctx = this.ctx;
    const len = f.leaf.size * LEAF_SCALE * (f.leaf.cot ? 1 : 0.9);
    const w = f.resting ? 0.4 : 0.55 + 0.45 * Math.abs(Math.cos(f.phase));
    ctx.save();
    ctx.globalAlpha = f.alpha;
    const y = f.resting ? f.y - len * 0.06 : f.y;
    drawLeaf(ctx, f.leaf, f.crop, f.x - Math.cos(f.rot) * len * 0.5, y - Math.sin(f.rot) * len * 0.5, f.rot, len, w, px, f.leaf.anth > 0.25, true);
    ctx.restore();
  }

  private drawLitter(l: Litter, px: number): void {
    const len = l.leaf.size * LEAF_SCALE * 0.9;
    drawLeaf(this.ctx, l.leaf, l.crop, l.x - Math.cos(l.rot) * len * 0.5, l.y - Math.sin(l.rot) * len * 0.5 - 0.3, l.rot, len, 0.35, px, l.leaf.anth > 0.25, true);
  }
}

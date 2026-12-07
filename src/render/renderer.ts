// Draws a World onto a canvas. Reads the simulation, never changes it.
import {
  ledColor, layoutPlant, mixRgb, SLOTS, WINDOW, WORLD,
  type FallingLeaf, type Litter, type PlantLayout, type Season, type World,
} from '../sim/index.ts';
import { drawPegboard, type Contraption } from './contraption.ts';
import { css, drawLeaf } from './leaf.ts';
import { drawNetPot, drawPlant } from './plants.ts';
import {
  drawChannels, drawClock, drawFan, drawLedBars, drawLedGlow, drawPlumbing, drawRack, drawReservoir, drawRobot, drawRoom,
  drawWindowFrame, drawWindowGlass, outdoorLight,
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
  private bg: HTMLCanvasElement | null = null;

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
    // Fit the room; on tall screens it sits low, with more ceiling above.
    this.scale = Math.min(this.cw / WORLD.w, this.ch / WORLD.h);
    this.ox = (this.cw - WORLD.w * this.scale) / 2;
    this.oy = Math.max(0, (this.ch - WORLD.h * this.scale) * 0.75);
    this.bg = null;
  }

  /** The parts of the room that never change, drawn once per size. */
  private background(): HTMLCanvasElement {
    if (this.bg) return this.bg;
    const bg = document.createElement('canvas');
    bg.width = this.canvas.width;
    bg.height = this.canvas.height;
    const ctx = bg.getContext('2d');
    if (ctx) {
      const px = this.scale * this.dpr;
      ctx.setTransform(px, 0, 0, px, this.ox * this.dpr, this.oy * this.dpr);
      drawRoom(ctx, -this.ox / this.scale, -this.oy / this.scale, (this.cw - this.ox) / this.scale, (this.ch - this.oy) / this.scale);
      drawRack(ctx);
      drawPegboard(ctx);
    }
    this.bg = bg;
    return bg;
  }

  toWorld(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [(clientX - r.left - this.ox) / this.scale, (clientY - r.top - this.oy) / this.scale];
  }

  /** Screen position (CSS pixels, relative to the canvas) of a world point. */
  toScreen(x: number, y: number): [number, number] {
    return [x * this.scale + this.ox, y * this.scale + this.oy];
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

  draw(world: World, contraption: Contraption, fs: FrameState, dt: number): void {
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

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background(), 0, 0);
    ctx.setTransform(px, 0, 0, px, this.ox * this.dpr, this.oy * this.dpr);
    const vx0 = -this.ox / this.scale;
    const vy0 = -this.oy / this.scale;
    const vx1 = (this.cw - this.ox) / this.scale;
    const vy1 = (this.ch - this.oy) / this.scale;

    drawClock(ctx, world.hour);
    drawFan(ctx, time);
    drawPlumbing(ctx, c.pump, time);
    drawChannels(ctx, c.pump, time);
    drawLedBars(ctx, c, env.lightOn || fs.speedHours >= 24);
    contraption.draw(ctx, time);
    drawReservoir(ctx, world.solution, c.pump, time, contraption.duckBob);

    this.layouts = [];
    world.plants.forEach((p, i) => {
      const slot = SLOTS[i];
      if (!slot) return;
      drawNetPot(ctx, slot.x, slot.y);
      if (!p) {
        this.layouts[i] = null;
        return;
      }
      const sway = 0.05 * Math.sin(time * 1.6 + i * 1.3) + 0.025 * Math.sin(time * 3.3 + i);
      const lay = layoutPlant(p, slot.x, slot.y - 2, sway);
      this.layouts[i] = lay;
      drawPlant(ctx, p, lay, px, time);
    });

    for (const l of world.particles.litter) this.drawLitter(l, px);
    for (const f of world.particles.falling) this.drawFalling(f, px);
    drawRobot(ctx, world.particles.robot, time);

    // Lighting: the LED colour tints the room, darkness when the lamps are off.
    const outdoor = outdoorLight(world.season, world.hour);
    const dayDark = (1 - c.intensity) * 0.38;
    const nightDark = 0.64 - 0.25 * outdoor;
    // Above a day per second the eye sees the average: no strobing between day and night.
    const blur = Math.min(1, Math.max(0, (fs.speedHours - 6) / 18));
    const frac = Math.min(1, c.photoperiod / 24);
    const lit = blur * frac + (1 - blur) * (env.lightOn ? 1 : 0);
    const target = lit * dayDark + (1 - lit) * nightDark;
    this.darkness += (target - this.darkness) * Math.min(1, dt * 4);
    this.lit += (lit - this.lit) * Math.min(1, dt * 4);
    if (this.lit > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = css(mixRgb(ledColor(c.redBlue, c.white), [255, 255, 255], 0.45), (0.35 + 0.2 * (1 - c.white)) * this.lit);
      ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
      ctx.restore();
    }
    ctx.fillStyle = `rgba(8,14,32,${this.darkness.toFixed(3)})`;
    ctx.beginPath();
    ctx.rect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    ctx.rect(WINDOW.x0, WINDOW.y0, WINDOW.x1 - WINDOW.x0, WINDOW.y1 - WINDOW.y0);
    ctx.fill('evenodd');
    if (this.lit > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.lit;
      drawLedGlow(ctx, c);
      ctx.restore();
    }
    drawWindowGlass(ctx, world.season, this.prevSeason, this.fade, world.hour, time);
    ctx.save();
    ctx.globalAlpha = 1 - this.darkness * 0.8;
    drawWindowFrame(ctx);
    ctx.restore();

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
    const len = f.leaf.size * (f.leaf.cot ? 1 : 0.9);
    const w = f.resting ? 0.4 : 0.55 + 0.45 * Math.abs(Math.cos(f.phase));
    ctx.save();
    ctx.globalAlpha = f.alpha;
    const y = f.resting ? f.y - len * 0.06 : f.y;
    drawLeaf(ctx, f.leaf, f.crop, f.x - Math.cos(f.rot) * len * 0.5, y - Math.sin(f.rot) * len * 0.5, f.rot, len, w, px, f.leaf.anth > 0.25, true);
    ctx.restore();
  }

  private drawLitter(l: Litter, px: number): void {
    const len = l.leaf.size * 0.9;
    drawLeaf(this.ctx, l.leaf, l.crop, l.x - Math.cos(l.rot) * len * 0.5, l.y - Math.sin(l.rot) * len * 0.5 - 0.3, l.rot, len, 0.35, px, l.leaf.anth > 0.25, true);
  }
}

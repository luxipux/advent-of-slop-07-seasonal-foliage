// The dosing station next to the reservoir: stock bottles on a shelf, six peristaltic pumps on a
// mounting board, tubes into the tank, an EC/pH probe in the water and a controller display. Pure
// show: a hand dose is applied to the simulation through onDose when its pump has finished running.
import { RESERVOIR, type Nutrient, type RGB, type Solution } from '../sim/index.ts';
import { css } from './leaf.ts';

export type PumpId = Nutrient | 'phDown' | 'phUp';
export type DosingSound = 'motor' | 'drip';

interface Pump {
  id: PumpId;
  label: string;
  liquid: RGB;
  x: number;
  y: number;
  bottleX: number;
  /** Rotor angle, radians. */
  angle: number;
  /** Seconds left in the current run. */
  running: number;
  queue: number;
  /** Where its tube enters the tank. */
  tipX: number;
}

const RUN = 2.6;
const SHELF_Y = 100;
const BOARD = { x0: 249, x1: 287, y0: 104, y1: 156 } as const;
const TIP_Y = RESERVOIR.y0 + 4;

const DEFS: [PumpId, string, RGB][] = [
  ['n', 'N', [150, 204, 232]],
  ['k', 'K', [226, 176, 70]],
  ['mg', 'Mg', [228, 228, 238]],
  ['fe', 'Fe', [128, 40, 30]],
  ['phDown', 'pH−', [222, 90, 74]],
  ['phUp', 'pH+', [96, 120, 214]],
];

export class DosingStation {
  readonly pumps: Pump[] = DEFS.map(([id, label, liquid], i) => ({
    id, label, liquid,
    x: 256 + (i % 3) * 12.5,
    y: 128 + Math.floor(i / 3) * 16,
    bottleX: 251.5 + i * 6.2,
    angle: i,
    running: 0,
    queue: 0,
    tipX: 251 + i * 1.6,
  }));
  doses = 0;
  duckBob = 0;
  onDose: (n: Nutrient) => void = () => {};
  onSound: (s: DosingSound) => void = () => {};
  private phPulse = 0;

  request(n: Nutrient): void {
    const p = this.pumps.find((x) => x.id === n);
    if (p) p.queue++;
  }

  /** Hand doses waiting or running. */
  get pending(): number {
    let n = 0;
    for (const p of this.pumps) if (p.id !== 'phDown' && p.id !== 'phUp') n += p.queue + (p.running > 0 ? 1 : 0);
    return n;
  }

  update(dt: number, sol: Solution, phTarget: number): void {
    this.duckBob = Math.max(0, this.duckBob - dt * 1.5);
    // The controller pulses pH-down while uptake pushes pH up, or pH-up after the set point is raised.
    this.phPulse = (this.phPulse + dt) % 4;
    const pulse = this.phPulse < 1.1;
    for (const p of this.pumps) {
      if (p.id === 'phDown' || p.id === 'phUp') {
        const need = p.id === 'phDown' ? sol.ph - phTarget > 0.015 : phTarget - sol.ph > 0.04;
        p.running = need && pulse ? 0.1 : 0;
      } else if (p.running <= 0 && p.queue > 0) {
        p.queue--;
        p.running = RUN;
        this.onSound('motor');
      } else if (p.running > 0) {
        p.running -= dt;
        if (p.running <= 0) {
          p.running = 0;
          this.doses++;
          this.duckBob = 0.6;
          this.onSound('drip');
          this.onDose(p.id as Nutrient);
        }
      }
      if (p.running > 0) p.angle += dt * 9;
    }
  }

  /** Things that glow by themselves, drawn after the room lighting: the controller screen and running pumps' lights. */
  drawLights(ctx: CanvasRenderingContext2D, sol: Solution, ecTarget: number, phTarget: number): void {
    ctx.fillStyle = '#0c1a12';
    ctx.fillRect(251.2, 108.2, 34.6, 9.6);
    ctx.fillStyle = '#7dffa8';
    ctx.font = 'bold 3.2px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`EC ${sol.ec.toFixed(2)} pH ${sol.ph.toFixed(2)}`, 252.2, 112.2);
    ctx.fillStyle = '#4fd68a';
    ctx.font = 'bold 2.6px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillText(this.status(sol, ecTarget, phTarget), 252.2, 116.4);
    for (const p of this.pumps) {
      if (p.running <= 0) continue;
      ctx.fillStyle = '#5dff8a';
      ctx.beginPath();
      ctx.arc(p.x + 3.9, p.y + 5.4, 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private status(sol: Solution, ecTarget: number, phTarget: number): string {
    const busy = this.pumps.find((p) => p.running > 0 && p.id !== 'phDown' && p.id !== 'phUp');
    if (busy) return `DOSING ${busy.label}`;
    const ph = this.pumps.find((p) => p.running > 0);
    if (ph) return ph.id === 'phDown' ? 'pH DOWN' : 'pH UP';
    return `SET ${ecTarget.toFixed(1)}/${phTarget.toFixed(1)}`;
  }

  draw(ctx: CanvasRenderingContext2D, time: number, sol: Solution, ecTarget: number, phTarget: number): void {
    // Two posts and a shelf for the stock bottles.
    ctx.fillStyle = '#8a6440';
    ctx.fillRect(BOARD.x0 - 1, SHELF_Y - 2, 2, RESERVOIR.y0 - SHELF_Y + 2);
    ctx.fillRect(BOARD.x1 - 1, SHELF_Y - 2, 2, RESERVOIR.y0 - SHELF_Y + 2);
    ctx.fillStyle = '#a77a4c';
    ctx.fillRect(BOARD.x0 - 2, SHELF_Y, BOARD.x1 - BOARD.x0 + 4, 2);
    for (const p of this.pumps) bottle(ctx, p.bottleX, SHELF_Y, p.liquid, p.label);
    // Mounting board.
    ctx.fillStyle = '#39403d';
    roundRect(ctx, BOARD.x0, BOARD.y0, BOARD.x1 - BOARD.x0, BOARD.y1 - BOARD.y0, 1.6);
    ctx.fill();
    ctx.fillStyle = '#6d7571';
    for (const [sx, sy] of [[BOARD.x0 + 1.5, BOARD.y0 + 1.5], [BOARD.x1 - 1.5, BOARD.y0 + 1.5], [BOARD.x0 + 1.5, BOARD.y1 - 1.5], [BOARD.x1 - 1.5, BOARD.y1 - 1.5]] as const) {
      ctx.beginPath();
      ctx.arc(sx, sy, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Controller display (its screen is drawn by drawLights, after the room lighting).
    ctx.fillStyle = '#1c2224';
    roundRect(ctx, 250, 107, 37, 12, 1);
    ctx.fill();

    // Tubes: bottle to pump inlet, pump outlet down through the lid into the tank.
    ctx.lineCap = 'round';
    for (const p of this.pumps) {
      ctx.strokeStyle = css(p.liquid, 0.55);
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.moveTo(p.bottleX, SHELF_Y - 12.5);
      ctx.bezierCurveTo(p.bottleX + 3, SHELF_Y - 17, p.x - 8, p.y - 9, p.x - 3.7, p.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x + 3.7, p.y);
      ctx.bezierCurveTo(p.x + 7, p.y + 12, p.tipX + 2, RESERVOIR.y0 - 14, p.tipX, RESERVOIR.y0 - 1);
      ctx.lineTo(p.tipX, TIP_Y);
      ctx.stroke();
    }
    // Lid grommet where the tubes go in.
    ctx.fillStyle = '#23292a';
    ctx.fillRect(249.5, RESERVOIR.y0 - 1.6, 11, 1.8);

    for (const p of this.pumps) pump(ctx, p);

    // Drops from the running pumps, and a coloured swirl where they land.
    for (const p of this.pumps) {
      if (p.running <= 0) continue;
      const water = RESERVOIR.y0 + 8;
      for (let i = 0; i < 3; i++) {
        const k = (time * 2.2 + i / 3 + p.x) % 1;
        ctx.fillStyle = css(p.liquid, 0.95);
        ctx.beginPath();
        ctx.ellipse(p.tipX, TIP_Y + 0.6 + k * (water - TIP_Y - 0.6), 0.45, 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = css(p.liquid, 0.35);
      ctx.beginPath();
      ctx.ellipse(p.tipX + 2, water + 3, 3 + Math.sin(time * 3) * 0.6, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // EC and pH probes hang in the tank on their cables.
    ctx.strokeStyle = '#1e2322';
    ctx.lineWidth = 0.5;
    for (const [px, i] of [[279, 0], [283.5, 1]] as const) {
      ctx.beginPath();
      ctx.moveTo(286, 114 + i);
      ctx.bezierCurveTo(291, 128, px + 4, 162, px, RESERVOIR.y0 - 4);
      ctx.stroke();
      ctx.fillStyle = i === 0 ? '#2e5c9a' : '#2d2d2d';
      ctx.fillRect(px - 0.9, RESERVOIR.y0 - 4, 1.8, 6);
      ctx.fillStyle = 'rgba(220,235,240,0.8)';
      ctx.fillRect(px - 0.7, RESERVOIR.y0 + 2, 1.4, 14);
      ctx.fillStyle = i === 0 ? '#c9d2d6' : '#e8eef0';
      ctx.beginPath();
      ctx.arc(px, RESERVOIR.y0 + 16, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bottle(ctx: CanvasRenderingContext2D, x: number, base: number, liquid: RGB, label: string): void {
  ctx.fillStyle = 'rgba(240,244,244,0.85)';
  roundRect(ctx, x - 2.5, base - 11, 5, 11, 0.8);
  ctx.fill();
  ctx.fillStyle = css(liquid, 0.92);
  ctx.fillRect(x - 2.1, base - 7.5, 4.2, 7.1);
  ctx.fillStyle = '#2d3432';
  ctx.fillRect(x - 1.3, base - 12.6, 2.6, 1.8);
  // Masking-tape label in marker.
  ctx.fillStyle = '#efe2bd';
  ctx.fillRect(x - 2.3, base - 6, 4.6, 2.6);
  ctx.fillStyle = '#1f2a8a';
  ctx.font = 'bold 2px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, base - 4.6);
}

function pump(ctx: CanvasRenderingContext2D, p: Pump): void {
  const { x, y } = p;
  // Body.
  ctx.fillStyle = '#e4e7e2';
  roundRect(ctx, x - 5.2, y - 5.2, 10.4, 12, 1.1);
  ctx.fill();
  // Clear head with the tube loop and three rollers.
  ctx.fillStyle = 'rgba(200,220,225,0.55)';
  ctx.beginPath();
  ctx.arc(x, y, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = css(p.liquid, 0.75);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(x, y, 2.9, Math.PI * 0.95, Math.PI * 2.05);
  ctx.stroke();
  ctx.fillStyle = '#9aa29e';
  ctx.beginPath();
  ctx.arc(x, y, 1, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = p.angle + (i * Math.PI * 2) / 3;
    ctx.strokeStyle = '#7d8682';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.2);
    ctx.stroke();
    ctx.fillStyle = '#f4f6f4';
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.2, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(60,70,70,0.6)';
  ctx.lineWidth = 0.3;
  ctx.beginPath();
  ctx.arc(x, y, 3.8, 0, Math.PI * 2);
  ctx.stroke();
  // Label and status light.
  ctx.fillStyle = '#2b3330';
  ctx.font = 'bold 2.1px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.label, x - 1, y + 5.4);
  ctx.fillStyle = p.running > 0 ? '#5dff8a' : '#38513f';
  ctx.beginPath();
  ctx.arc(x + 3.9, y + 5.4, 0.55, 0, Math.PI * 2);
  ctx.fill();
}

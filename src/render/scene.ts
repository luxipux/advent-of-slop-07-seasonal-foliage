// The room: wall, floor, window with the outdoor season, rack, NFT channels, LED bars, plumbing,
// reservoir, fan, clock and the robot vacuum. World units are centimetres, y down.
import {
  CHANNEL, clamp, ledColor, mixRgb, RESERVOIR, Rng, smoothstep, SLOT_X, TIERS, WINDOW, WORLD,
  type Controls, type RGB, type Robot, type Season, type Solution,
} from '../sim/index.ts';
import { css } from './leaf.ts';

export function drawRoom(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  // Back wall: ribbed twin-wall polycarbonate, as in a small greenhouse.
  const wall = ctx.createLinearGradient(0, y0, 0, WORLD.floor);
  wall.addColorStop(0, '#c9d3cb');
  wall.addColorStop(1, '#aebbb2');
  ctx.fillStyle = wall;
  ctx.fillRect(x0, y0, x1 - x0, WORLD.floor - y0);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let x = Math.floor(x0 / 6) * 6; x < x1; x += 6) {
    ctx.moveTo(x, y0);
    ctx.lineTo(x, WORLD.floor);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(60,80,70,0.12)';
  ctx.beginPath();
  for (let x = Math.floor(x0 / 6) * 6 + 3; x < x1; x += 6) {
    ctx.moveTo(x, y0);
    ctx.lineTo(x, WORLD.floor);
  }
  ctx.stroke();
  // Epoxy floor with a drain.
  const floor = ctx.createLinearGradient(0, WORLD.floor, 0, y1);
  floor.addColorStop(0, '#7d8a80');
  floor.addColorStop(1, '#5c665f');
  ctx.fillStyle = floor;
  ctx.fillRect(x0, WORLD.floor, x1 - x0, y1 - WORLD.floor);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x0, WORLD.floor, x1 - x0, 0.8);
}

const SKY: Record<Season, [RGB, RGB]> = {
  spring: [[118, 182, 232], [214, 234, 244]],
  summer: [[70, 146, 228], [190, 222, 246]],
  autumn: [[140, 160, 182], [234, 210, 176]],
  winter: [[164, 180, 198], [226, 230, 236]],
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

const tree: Branch[] = (() => {
  const out: Branch[] = [];
  const rng = new Rng(77);
  const grow = (x: number, y: number, a: number, len: number, w: number, depth: number): void => {
    const x1 = x + Math.sin(a) * len;
    const y1 = y - Math.cos(a) * len;
    out.push({ x0: x, y0: y, x1, y1, w, tip: depth === 0 });
    if (depth === 0) return;
    const n = depth > 2 ? 2 : rng.int(2, 3);
    for (let i = 0; i < n; i++) grow(x1, y1, a + rng.range(-0.7, 0.7), len * rng.range(0.62, 0.8), w * 0.62, depth - 1);
  };
  grow(38, 132, 0.04, 26, 3.4, 4);
  return out;
})();

function drawOutdoor(ctx: CanvasRenderingContext2D, season: Season, hour: number, time: number): void {
  const { x0, x1, y0, y1 } = WINDOW;
  const light = outdoorLight(season, hour);
  const [top, bottom] = SKY[season];
  const nightTop: RGB = [10, 16, 40];
  const nightBottom: RGB = [36, 46, 82];
  // Dusk and dawn: a warm band near the horizon.
  const dusk = light > 0.02 && light < 0.98 ? 1 - Math.abs(light - 0.5) * 2 : 0;
  const sky = ctx.createLinearGradient(0, y0, 0, y1);
  sky.addColorStop(0, css(mixRgb(nightTop, top, light)));
  sky.addColorStop(1, css(mixRgb(mixRgb(nightBottom, bottom, light), [246, 160, 96], dusk * 0.7)));
  ctx.fillStyle = sky;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  if (light < 0.5) {
    ctx.fillStyle = `rgba(255,255,240,${(0.8 * (1 - light * 2)).toFixed(2)})`;
    for (let i = 0; i < 18; i++) {
      const sx = x0 + ((i * 37.3) % (x1 - x0));
      const sy = y0 + ((i * 23.7) % 60);
      ctx.fillRect(sx, sy, 0.6, 0.6);
    }
    ctx.beginPath();
    ctx.arc(x0 + 44, y0 + 14, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255,248,214,0.9)';
    const sunX = x0 + 8 + (x1 - x0 - 16) * clamp((hour - 6) / 12);
    ctx.beginPath();
    ctx.arc(sunX, y0 + 14 + Math.abs(hour - 12) * 2, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const dim = 0.25 + 0.75 * light;
  const shade = (c: RGB): string => css(mixRgb([16, 22, 40], c, dim));
  // Hills and ground.
  const hill: RGB = season === 'winter' ? [228, 234, 240] : season === 'autumn' ? [150, 140, 80] : season === 'summer' ? [92, 140, 70] : [130, 176, 92];
  ctx.fillStyle = shade(mixRgb(hill, top, 0.35));
  ctx.beginPath();
  ctx.moveTo(x0, 112);
  ctx.quadraticCurveTo(x0 + 18, 100, x0 + 34, 110);
  ctx.quadraticCurveTo(x0 + 46, 104, x1, 108);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x0, y1);
  ctx.fill();
  const ground: RGB = season === 'winter' ? [240, 244, 248] : season === 'autumn' ? [170, 120, 60] : season === 'summer' ? [84, 136, 58] : [112, 168, 76];
  ctx.fillStyle = shade(ground);
  ctx.fillRect(x0, 126, x1 - x0, y1 - 126);
  // The tree.
  ctx.lineCap = 'round';
  ctx.strokeStyle = shade([70, 54, 42]);
  for (const b of tree) {
    ctx.lineWidth = b.w;
    ctx.beginPath();
    ctx.moveTo(b.x0, b.y0);
    ctx.lineTo(b.x1, b.y1);
    ctx.stroke();
  }
  if (season === 'winter') {
    ctx.strokeStyle = shade([250, 252, 255]);
    ctx.lineWidth = 0.7;
    for (const b of tree) {
      if (b.w < 0.6) continue;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0 - b.w * 0.5);
      ctx.lineTo(b.x1, b.y1 - b.w * 0.5);
      ctx.stroke();
    }
  } else {
    const cols: RGB[] =
      season === 'spring' ? [[150, 206, 96], [176, 222, 120], [246, 196, 214]] :
      season === 'summer' ? [[46, 112, 46], [62, 132, 52], [34, 96, 40]] :
      [[232, 140, 40], [206, 70, 36], [240, 196, 60], [168, 60, 40]];
    const size = season === 'autumn' ? 3.2 : season === 'spring' ? 3.4 : 4.6;
    let k = 0;
    for (const b of tree) {
      if (!b.tip) continue;
      for (let j = 0; j < (season === 'autumn' ? 2 : 3); j++) {
        const c = cols[(k++ * 7) % cols.length] ?? [80, 140, 60];
        ctx.fillStyle = shade(c);
        ctx.beginPath();
        ctx.arc(b.x1 + Math.sin(k * 2.1) * 2.4, b.y1 + Math.cos(k * 1.7) * 2.2, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Weather: blossom petals, falling leaves or snow.
  if (season !== 'summer') {
    const n = season === 'winter' ? 34 : 9;
    for (let i = 0; i < n; i++) {
      const speed = season === 'winter' ? 7 : 10;
      const fy = y0 + ((time * speed + i * 41) % (y1 - y0));
      const fx = x0 + ((i * 13.7 + Math.sin(time * 0.8 + i) * 4 + time * (season === 'winter' ? 1 : 4)) % (x1 - x0));
      ctx.fillStyle = shade(season === 'winter' ? [255, 255, 255] : season === 'spring' ? [250, 210, 226] : [224, 120, 36]);
      ctx.beginPath();
      ctx.ellipse(fx, fy, season === 'winter' ? 0.55 : 1.1, season === 'winter' ? 0.55 : 0.6, time * 2 + i, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (season === 'winter') {
    // Condensation on the inside of a cold pane.
    ctx.fillStyle = 'rgba(235,242,248,0.22)';
    ctx.fillRect(x0, y1 - 24, x1 - x0, 24);
  }
}

export function drawWindowGlass(ctx: CanvasRenderingContext2D, season: Season, prev: Season, fade: number, hour: number, time: number): void {
  const { x0, x1, y0, y1 } = WINDOW;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
  if (fade < 1 && prev !== season) {
    drawOutdoor(ctx, prev, hour, time);
    ctx.globalAlpha = fade;
  }
  drawOutdoor(ctx, season, hour, time);
  ctx.restore();
}

export function drawWindowFrame(ctx: CanvasRenderingContext2D): void {
  const { x0, x1, y0, y1 } = WINDOW;
  ctx.strokeStyle = '#eef0ea';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo((x0 + x1) / 2, y0);
  ctx.lineTo((x0 + x1) / 2, y1);
  ctx.moveTo(x0, y0 + (y1 - y0) * 0.42);
  ctx.lineTo(x1, y0 + (y1 - y0) * 0.42);
  ctx.stroke();
  ctx.fillStyle = '#e4e6df';
  ctx.fillRect(x0 - 3, y1 + 1, x1 - x0 + 6, 3);
}

export function drawClock(ctx: CanvasRenderingContext2D, hour: number): void {
  const cx = 36;
  const cy = 13;
  ctx.fillStyle = '#f6f4ec';
  ctx.strokeStyle = '#2d3a33';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.fillStyle = '#2d3a33';
    ctx.fillRect(cx + Math.sin(a) * 6.4 - 0.3, cy - Math.cos(a) * 6.4 - 0.3, 0.6, 0.6);
  }
  const hand = (a: number, l: number, w: number): void => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(a) * l, cy - Math.cos(a) * l);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  hand(((hour % 12) / 12) * Math.PI * 2, 4, 1);
  hand(((hour % 1) * 60 / 60) * Math.PI * 2, 6, 0.6);
}

export function drawRack(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#9aa3a0';
  for (const x of [76, 248]) ctx.fillRect(x - 1.2, 6, 2.4, WORLD.floor - 6);
  ctx.fillStyle = '#7d8683';
  for (const t of TIERS) ctx.fillRect(74, t.y + CHANNEL.h, 176, 1.6);
  // Feet.
  ctx.fillStyle = '#4c5250';
  for (const x of [76, 248]) ctx.fillRect(x - 3, WORLD.floor - 1.4, 6, 1.4);
}

export function drawChannels(ctx: CanvasRenderingContext2D, pump: boolean, time: number): void {
  for (const t of TIERS) {
    const g = ctx.createLinearGradient(0, t.y, 0, t.y + CHANNEL.h);
    g.addColorStop(0, '#fbfcf8');
    g.addColorStop(1, '#d4d9d2');
    ctx.fillStyle = g;
    ctx.fillRect(CHANNEL.x0, t.y, CHANNEL.x1 - CHANNEL.x0, CHANNEL.h);
    ctx.fillStyle = '#c3c9c2';
    ctx.fillRect(CHANNEL.x0 - 1.2, t.y - 0.4, 1.2, CHANNEL.h + 0.8);
    ctx.fillRect(CHANNEL.x1, t.y - 0.4, 1.2, CHANNEL.h + 0.8);
    // A thin film of nutrient solution shows through a sight strip.
    ctx.fillStyle = pump ? 'rgba(70,150,200,0.55)' : 'rgba(150,150,140,0.4)';
    ctx.fillRect(CHANNEL.x0, t.y + CHANNEL.h - 2.2, CHANNEL.x1 - CHANNEL.x0, 1.1);
    if (pump) {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 12; i++) {
        const x = CHANNEL.x0 + ((i * 14 + time * 9 * (TIERS.indexOf(t) % 2 === 0 ? -1 : 1)) % 164 + 164) % 164;
        ctx.fillRect(x, t.y + CHANNEL.h - 2.1, 2, 0.5);
      }
    }
    ctx.fillStyle = '#3f4a44';
    ctx.font = '2.4px sans-serif';
    for (const x of SLOT_X) ctx.fillRect(x - 3.4, t.y - 0.2, 6.8, 0.6);
  }
}

interface PipePath {
  pts: [number, number][];
  dir: number;
}

const PIPES: PipePath[] = [
  // Riser from the pump to the top channel.
  { pts: [[278, 214], [278, 188], [253, 188], [253, 92], [242, 92], [242, 98]], dir: 1 },
  // Return from the bottom channel back into the tank.
  { pts: [[78, 218], [258, 218], [264, 218]], dir: 1 },
];

/** Open falls of water between channels: top-left, middle-right, bottom-left. */
const FALLS: [number, number, number][] = [
  [78, TIERS[0]!.y + 4, TIERS[1]!.y + 1],
  [246.5, TIERS[1]!.y + 4, TIERS[2]!.y + 1],
  [78, TIERS[2]!.y + 4, 218],
];

export function drawPlumbing(ctx: CanvasRenderingContext2D, pump: boolean, time: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const p of PIPES) {
    const path = (): void => {
      ctx.beginPath();
      p.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    };
    path();
    ctx.strokeStyle = 'rgba(232,240,240,0.85)';
    ctx.lineWidth = 3.2;
    ctx.stroke();
    path();
    ctx.strokeStyle = pump ? 'rgba(64,140,196,0.75)' : 'rgba(120,150,160,0.5)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    if (pump) {
      // Bubbles and flecks carried along the clear tubing.
      path();
      ctx.setLineDash([0.8, 4.2]);
      ctx.lineDashOffset = -time * 22 * p.dir;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Outlets and the little falls between channels.
  for (const [x, ya, yb] of FALLS) {
    ctx.fillStyle = '#c3c9c2';
    ctx.fillRect(x - 2, ya - 1.5, 4, 2.4);
    if (!pump) continue;
    ctx.strokeStyle = 'rgba(96,170,220,0.7)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let y = ya; y <= yb; y += 2) {
      const wob = Math.sin(y * 0.9 - time * 16) * 0.25;
      if (y === ya) ctx.moveTo(x + wob, y);
      else ctx.lineTo(x + wob, y);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 3; i++) {
      const y = ya + (((time * 40 + i * 13) % (yb - ya)) + (yb - ya)) % (yb - ya);
      ctx.fillRect(x - 0.3, y, 0.6, 1.6);
    }
    // Splash where it lands.
    ctx.strokeStyle = 'rgba(200,230,250,0.7)';
    ctx.lineWidth = 0.4;
    const s = (time * 3) % 1;
    ctx.beginPath();
    ctx.ellipse(x, yb, 1 + s * 2.5, 0.4 + s * 0.6, 0, Math.PI, 0);
    ctx.stroke();
  }
}

export function drawLedBars(ctx: CanvasRenderingContext2D, c: Controls, on: boolean): void {
  const col = ledColor(c.redBlue, c.white);
  for (const t of TIERS) {
    if (t === TIERS[0]) {
      // Hanging from the ceiling on two chains.
      ctx.strokeStyle = '#6b716e';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([1, 0.6]);
      ctx.beginPath();
      ctx.moveTo(110, 0);
      ctx.lineTo(110, t.ledY);
      ctx.moveTo(214, 0);
      ctx.lineTo(214, t.ledY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#2f3533';
    ctx.fillRect(84, t.ledY - 1.2, 156, 2.6);
    // Diodes in the mix the sliders ask for: white, red and blue.
    const n = 52;
    for (let i = 0; i < n; i++) {
      const f = (i * 0.618) % 1;
      const diode: RGB = f < c.white ? [255, 244, 226] : (f - c.white) / Math.max(0.001, 1 - c.white) < c.redBlue ? [255, 40, 70] : [80, 90, 255];
      ctx.fillStyle = on ? css(mixRgb(diode, [255, 255, 255], 0.35)) : css(mixRgb(diode, [50, 50, 50], 0.8));
      ctx.fillRect(86 + i * 2.96, t.ledY + 0.9, 1.2, 0.6);
    }
    if (on) {
      ctx.fillStyle = css(col, 0.9);
      ctx.fillRect(84, t.ledY + 1.2, 156, 0.4);
    }
  }
}

export function drawLedGlow(ctx: CanvasRenderingContext2D, c: Controls): void {
  const col = ledColor(c.redBlue, c.white);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const t of TIERS) {
    const g = ctx.createLinearGradient(0, t.ledY, 0, t.y + 4);
    g.addColorStop(0, css(col, 0.26 * c.intensity));
    g.addColorStop(0.2, css(col, 0.07 * c.intensity));
    g.addColorStop(1, css(col, 0.015 * c.intensity));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(84, t.ledY + 1);
    ctx.lineTo(240, t.ledY + 1);
    ctx.lineTo(250, t.y + 4);
    ctx.lineTo(74, t.y + 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawReservoir(ctx: CanvasRenderingContext2D, sol: Solution, pump: boolean, time: number, duckBob: number): void {
  const { x0, x1, y0, y1 } = RESERVOIR;
  const water = y0 + 10;
  // Darker, more tea-coloured solution at higher EC.
  const tint = mixRgb([120, 180, 210], [170, 150, 90], clamp(sol.ec / 4));
  ctx.fillStyle = 'rgba(40,60,70,0.25)';
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = css(tint, 0.6);
  const wave = (x: number): number => water + Math.sin(x * 0.35 + time * 2.2) * (pump ? 0.35 : 0.1);
  ctx.beginPath();
  ctx.moveTo(x0, y1);
  for (let x = x0; x <= x1; x += 2) ctx.lineTo(x, wave(x));
  ctx.lineTo(x1, y1);
  ctx.closePath();
  ctx.fill();
  // Air stone bubbles.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 16; i++) {
    const period = 1.6 + (i % 5) * 0.23;
    const ph = ((time + i * 0.37) % period) / period;
    const bx = 306 + Math.sin(i * 2.3 + time * 3 + ph * 6) * (1 + ph * 3) + (i % 3) * 2;
    const by = y1 - 3 - ph * (y1 - 3 - water);
    ctx.beginPath();
    ctx.arc(bx, by, 0.35 + ph * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#4a5550';
  ctx.fillRect(300, y1 - 2.6, 14, 2);
  // The pump hums (and shivers a little).
  const hum = pump ? Math.sin(time * 120) * 0.12 : 0;
  ctx.fillStyle = '#2d3532';
  ctx.fillRect(272 + hum, y1 - 9, 12, 8);
  ctx.fillStyle = pump ? '#7be37b' : '#a33';
  ctx.fillRect(281 + hum, y1 - 7.5, 1.2, 1.2);
  // Rubber duck, the official mascot of the reservoir.
  const dx = 318 + Math.sin(time * 0.4) * 6;
  const dy = wave(dx) - 1 - duckBob * 1.5;
  ctx.fillStyle = '#f6d23a';
  ctx.beginPath();
  ctx.ellipse(dx, dy, 3.2, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(dx + 2.2, dy - 2.2, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f08a24';
  ctx.beginPath();
  ctx.moveTo(dx + 3.6, dy - 2.4);
  ctx.lineTo(dx + 5, dy - 1.9);
  ctx.lineTo(dx + 3.6, dy - 1.6);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.fillRect(dx + 2.6, dy - 2.9, 0.5, 0.5);
  // Tank walls and rim.
  ctx.strokeStyle = 'rgba(40,60,60,0.7)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = '#5d6a66';
  ctx.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, 1.6);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(x0 + 1.5, y0 + 1, 1.2, y1 - y0 - 2);
}

export function drawFan(ctx: CanvasRenderingContext2D, time: number): void {
  const cx = 76;
  const cy = 34;
  ctx.fillStyle = '#e2e5df';
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(70,80,80,0.55)';
  const a0 = time * 18;
  for (let i = 0; i < 3; i++) {
    const a = a0 + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3, 3.2, 1.6, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#8b928e';
  ctx.lineWidth = 0.35;
  for (let r = 2.5; r <= 7; r += 1.5) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#5a615e';
  ctx.beginPath();
  ctx.arc(cx, cy, 1.2, 0, Math.PI * 2);
  ctx.fill();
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
  // Spinning side brush.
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

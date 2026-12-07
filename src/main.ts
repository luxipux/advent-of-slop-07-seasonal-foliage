// Wires the simulation, the renderer and the UI together, and runs the fixed-timestep loop.
import './style.css';
import { Sound } from './audio.ts';
import { DosingStation } from './render/dosing.ts';
import { Renderer, type LeafPick } from './render/renderer.ts';
import { PARTICLE_DT, World, type SimEvent } from './sim/index.ts';
import { h, setText } from './ui/dom.ts';
import { Panel, SEASON_NAME, SPEEDS } from './ui/panel.ts';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

const params = new URLSearchParams(location.search);
const world = new World(Number(params.get('seed') ?? 7));
// The plants arrive four weeks old at dawn. Outside, the year carries on from late spring; inside, the
// greenhouse runs the grower's evergreen set points until the player changes them.
world.prewarm(28 - 2 / 24);
world.yearPhase = 0.12;
world.controls.autoYear = true;

const sound = new Sound();
const dosing = new DosingStation();
dosing.onDose = (n) => world.dose(n);
dosing.onSound = (s) => sound.dosing(s);

const canvas = h('canvas', { class: 'view', 'aria-label': 'The greenhouse. In the leaf doctor, click or tap a leaf to inspect it.' });
const hudDay = h('span', { class: 'hud-day' });
const hudTime = h('span', { class: 'hud-time' });
const hudSeason = h('span', { class: 'hud-season' });
const hudLight = h('span', { class: 'hud-light' });
const hudTemp = h('span', { class: 'hud-temp' });
const hudRipe = h('button', { class: 'hud-ripe', hidden: true, onclick: () => panel.setTab('harvest') });
const hud = h('div', { class: 'hud' }, h('div', { class: 'hud-clock' }, hudDay, hudTime), hudSeason, hudLight, hudTemp, hudRipe);
const toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
const stage = h('div', { class: 'stage' }, canvas, hud, toasts);

let inspect = false;
let hover: LeafPick | null = null;
const panel = new Panel(world, dosing, sound, (tab) => {
  inspect = tab === 'doctor';
  stage.classList.toggle('inspecting', inspect);
  if (!inspect) hover = null;
});
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
panel.setSpeed(reduced ? 0 : 1);

app.append(stage, panel.el);

const renderer = new Renderer(canvas);
// The HUD floats over the top of the canvas; the camera keeps the plants below it.
const measureHud = (): void => {
  const s = stage.getBoundingClientRect();
  const hb = hud.getBoundingClientRect();
  renderer.setInsetTop(Math.max(0, hb.bottom - s.top + 4));
};
const resize = (): void => {
  renderer.resize();
  measureHud();
};
new ResizeObserver(resize).observe(stage);
new ResizeObserver(measureHud).observe(hud);
resize();

canvas.addEventListener('pointermove', (e) => {
  if (!inspect || e.pointerType !== 'mouse') return;
  hover = renderer.pickLeaf(world, e.clientX, e.clientY);
  canvas.style.cursor = hover ? 'pointer' : 'crosshair';
});
canvas.addEventListener('pointerleave', () => {
  hover = null;
});
let lastPointer = 'mouse';
canvas.addEventListener('pointerdown', (e) => {
  lastPointer = e.pointerType;
});
canvas.addEventListener('click', (e) => {
  const pick = renderer.pickLeaf(world, e.clientX, e.clientY, lastPointer !== 'mouse');
  if (!pick) return;
  const switched = panel.tab !== 'doctor';
  if (switched) panel.setTab('doctor');
  panel.selectLeaf(pick);
  // In the stacked layout the doctor sits under the greenhouse: bring it into view.
  if (window.matchMedia('(max-width: 760px), (max-aspect-ratio: 6/5)').matches) document.getElementById('sec-doctor')?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
});

window.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON' || t.getAttribute('role') === 'slider')) return;
  if (e.key === ' ') {
    panel.togglePause();
    e.preventDefault();
  } else if (/^[1-4]$/.test(e.key)) {
    panel.setSpeed(Number(e.key) - 1);
  }
});

function toast(text: string, kind: string): void {
  const el = h('div', { class: `toast ${kind}` }, text);
  toasts.append(el);
  while (toasts.children.length > 4) toasts.firstElementChild?.remove();
  setTimeout(() => el.classList.add('gone'), 5200);
  setTimeout(() => el.remove(), 5800);
}

function handle(e: SimEvent): void {
  switch (e.type) {
    case 'achievement':
      toast(`🏆 ${e.title}: ${e.text}`, 'trophy');
      sound.chime();
      break;
    case 'incident':
      toast(`⚠️ ${e.text} Keep an eye on the leaves.`, 'incident');
      sound.alert();
      break;
    case 'season':
      toast(`Outside, it is ${SEASON_NAME[e.season].toLowerCase()} now. Inside, your set points hold.`, 'season');
      break;
    case 'message':
      toast(e.text, 'message');
      break;
  }
}

const pad = (n: number): string => String(n).padStart(2, '0');

function updateHud(): void {
  const c = world.controls;
  const hour = world.hour;
  setText(hudDay, `Day ${world.day}`);
  setText(hudTime, `${pad(Math.floor(hour))}:${pad(Math.floor((hour % 1) * 60))}`);
  setText(hudSeason, `${SEASON_NAME[world.season]} outside, ${Math.round(world.outdoorTemp)} °C`);
  const on = world.env.lightOn;
  const off = (6 + c.photoperiod) % 24;
  setText(hudLight, c.photoperiod >= 24 ? 'LEDs on all day' : c.photoperiod <= 0 ? 'LEDs off' : on ? `LEDs on until ${pad(Math.floor(off))}:${pad(Math.round((off % 1) * 60))}` : 'LEDs off until 06:00');
  setText(hudTemp, `Inside ${world.airTemp.toFixed(1)} °C`);
  const ripe = world.harvestableCount();
  hudRipe.hidden = ripe === 0;
  setText(hudRipe, `🧺 ${ripe} ripe`);
}

let last = performance.now();
let time = 0;
let simAcc = 0;
let partAcc = 0;

function frame(now: number): void {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  time += dt;
  if (!panel.paused) {
    // Fixed simulation steps (5 greenhouse minutes each), as many as the time-lapse speed asks for.
    simAcc += dt * (SPEEDS[panel.speed]?.hours ?? 6) * 12;
    let n = 0;
    while (simAcc >= 1 && n < 120) {
      world.step();
      simAcc -= 1;
      n++;
    }
    if (n >= 120) simAcc = 0;
    // Falling leaves keep real time, at any speed.
    partAcc += dt;
    let k = 0;
    while (partAcc >= PARTICLE_DT && k < 8) {
      world.stepParticles();
      partAcc -= PARTICLE_DT;
      k++;
    }
    if (k >= 8) partAcc = 0;
  }
  dosing.update(dt, world.solution, world.controls.phTarget);
  for (const e of world.drainEvents()) handle(e);
  sound.update(world.controls.pump);
  renderer.draw(world, dosing, { time, inspect, hover, selected: panel.selected, speedHours: panel.paused ? 0 : SPEEDS[panel.speed]?.hours ?? 6 }, dt);
  updateHud();
  panel.refresh();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy in the console: greenhouse.world.applyPreset('winter').
(window as unknown as { greenhouse: unknown }).greenhouse = { world, panel, dosing, renderer };

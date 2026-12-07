// The control panel: time, climate, nutrient solution, the leaf doctor, harvest and trophies.
import type { Sound } from '../audio.ts';
import type { DosingStation } from '../render/dosing.ts';
import { drawLeaf } from '../render/leaf.ts';
import type { LeafPick } from '../render/renderer.ts';
import {
  ACHIEVEMENTS, DIAGNOSIS_LABELS, ledColor, matchPreset, NUTRIENT_INFO, NUTRIENTS,
  type ClimateSettings, type GrowerPreset, type Diagnosis, type DiagnosisResult, type Nut4, type Nutrient, type Season, type World,
} from '../sim/index.ts';
import { h, s, setText } from './dom.ts';
import { Knob } from './knob.ts';

export type Tab = 'climate' | 'solution' | 'doctor' | 'harvest' | 'trophies';

export const SPEEDS = [
  { label: '1 h/s', title: 'One greenhouse hour per second', hours: 1 },
  { label: '6 h/s', title: 'Six greenhouse hours per second', hours: 6 },
  { label: '1 day/s', title: 'One greenhouse day per second', hours: 24 },
  { label: '3 days/s', title: 'Three greenhouse days per second', hours: 72 },
] as const;

type PresetChoice = GrowerPreset | 'manual';
const PRESET_LABEL: Record<PresetChoice, [string, string, string]> = {
  evergreen: ['🌿', 'Evergreen', 'The default: 16 h of light at 22–24 °C. Everything keeps growing, flowering and fruiting, whatever the weather outside.'],
  overwinter: ['🛌', 'Overwinter chillies', 'Cool, short, dim days, as on a winter windowsill. Chillies drop their leaves and rest; switch back and they wake up.'],
  manual: ['🎛️', 'Manual', 'Your own settings. Short, cool days bring autumn colours; long, warm ones bring fresh growth and fruit.'],
};
export const SEASON_NAME: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
const GUESSES: Diagnosis[] = ['n', 'mg', 'fe', 'k', 'salt', 'chill', 'autumn', 'healthy'];

interface Slider {
  input: HTMLInputElement;
  out: HTMLElement;
  key: keyof ClimateSettings;
  format: (v: number) => string;
}

export class Panel {
  readonly el: HTMLElement;
  tab: Tab = 'climate';
  speed = 1;
  paused = false;
  selected: LeafPick | null = null;
  private diagnosis: DiagnosisResult | null = null;
  private readonly world: World;
  private readonly dosing: DosingStation;
  private readonly sound: Sound;
  private readonly onTab: (t: Tab) => void;
  private readonly sections = new Map<Tab, HTMLElement>();
  private readonly tabButtons = new Map<Tab, HTMLButtonElement>();
  private readonly sliders: Slider[] = [];
  private readonly presetButtons = new Map<PresetChoice, HTMLButtonElement>();
  private presetNote!: HTMLElement;
  private readonly speedButtons: HTMLButtonElement[] = [];
  private playButton!: HTMLButtonElement;
  private soundButton!: HTMLButtonElement;
  private autoYear!: HTMLInputElement;
  private pump!: HTMLInputElement;
  private gremlin!: HTMLInputElement;
  private swatch!: HTMLElement;
  private pumpWarn!: HTMLElement;
  private ecKnob!: Knob;
  private phKnob!: Knob;
  private machineNote!: HTMLElement;
  private lab!: HTMLElement;
  private labButton!: HTMLButtonElement;
  private labSample: { at: number; ratio: Nut4 } | null = null;
  private doctorBody!: HTMLElement;
  private portrait!: HTMLCanvasElement;
  private leafFacts!: HTMLElement;
  private guessBox!: HTMLElement;
  private result!: HTMLElement;
  private score!: HTMLElement;
  private readyText!: HTMLElement;
  private harvestButton!: HTMLButtonElement;
  private totals!: HTMLElement;
  private scoville!: { fill: SVGRectElement; record: SVGLineElement; text: HTMLElement };
  private trophyList!: HTMLElement;
  private trophyCount!: HTMLElement;
  private renderedTrophies = -1;

  constructor(world: World, dosing: DosingStation, sound: Sound, onTab: (t: Tab) => void) {
    this.world = world;
    this.dosing = dosing;
    this.sound = sound;
    this.onTab = onTab;
    const tabs: [Tab, string][] = [['climate', 'Climate'], ['solution', 'Nutrients'], ['doctor', 'Leaf doctor'], ['harvest', 'Harvest'], ['trophies', 'Trophies']];
    const nav = h('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Greenhouse controls' });
    for (const [id, label] of tabs) {
      const b = h('button', { class: 'tab', role: 'tab', id: `tab-${id}`, 'aria-controls': `sec-${id}`, onclick: () => this.setTab(id) }, label);
      this.tabButtons.set(id, b);
      nav.append(b);
    }
    this.sections.set('climate', this.buildClimate());
    this.sections.set('solution', this.buildSolution());
    this.sections.set('doctor', this.buildDoctor());
    this.sections.set('harvest', this.buildHarvest());
    this.sections.set('trophies', this.buildTrophies());
    const body = h('div', { class: 'panel-body' });
    for (const [id, sec] of this.sections) {
      sec.id = `sec-${id}`;
      sec.setAttribute('role', 'tabpanel');
      sec.setAttribute('aria-labelledby', `tab-${id}`);
      body.append(sec);
    }
    this.el = h('aside', { class: 'panel' }, this.buildTransport(), nav, body);
    this.setTab('climate');
  }

  setTab(t: Tab): void {
    this.tab = t;
    for (const [id, b] of this.tabButtons) {
      b.setAttribute('aria-selected', String(id === t));
      b.tabIndex = id === t ? 0 : -1;
    }
    for (const [id, sec] of this.sections) sec.hidden = id !== t;
    this.onTab(t);
    this.refresh(true);
  }

  private buildTransport(): HTMLElement {
    this.playButton = h('button', { class: 'play', 'aria-label': 'Pause', onclick: () => this.togglePause() }, '❚❚');
    const speeds = h('div', { class: 'speeds', role: 'group', 'aria-label': 'Time-lapse speed' });
    SPEEDS.forEach((sp, i) => {
      const b = h('button', { title: sp.title, onclick: () => this.setSpeed(i) }, sp.label);
      this.speedButtons.push(b);
      speeds.append(b);
    });
    this.soundButton = h('button', { class: 'sound', 'aria-pressed': 'false', onclick: () => this.toggleSound() }, '🔇 Sound');
    this.setSpeed(this.speed);
    return h('div', { class: 'transport' }, this.playButton, speeds, this.soundButton);
  }

  togglePause(): void {
    this.paused = !this.paused;
    setText(this.playButton, this.paused ? '▶' : '❚❚');
    this.playButton.setAttribute('aria-label', this.paused ? 'Play' : 'Pause');
  }

  setSpeed(i: number): void {
    this.speed = i;
    this.speedButtons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    if (this.paused) this.togglePause();
  }

  private toggleSound(): void {
    const on = this.sound.toggle();
    setText(this.soundButton, on ? '🔊 Sound' : '🔇 Sound');
    this.soundButton.setAttribute('aria-pressed', String(on));
  }

  private buildClimate(): HTMLElement {
    const c = this.world.controls;
    const presets = h('div', { class: 'presets' });
    for (const choice of ['evergreen', 'overwinter', 'manual'] as const) {
      const [icon, label] = PRESET_LABEL[choice];
      const b = h('button', {
        class: 'preset',
        onclick: () => {
          if (choice === 'manual') this.sliders[0]?.input.focus();
          else this.world.applyGrowerPreset(choice);
          this.refresh(true);
        },
      }, h('span', { class: 'preset-icon', 'aria-hidden': 'true' }, icon), label);
      this.presetButtons.set(choice, b);
      presets.append(b);
    }
    this.presetNote = h('p', { class: 'note' });
    this.autoYear = h('input', { type: 'checkbox', onchange: () => { c.autoYear = this.autoYear.checked; } });
    const slider = (key: keyof ClimateSettings, label: string, min: number, max: number, step: number, format: (v: number) => string, cls = ''): HTMLElement => {
      const input = h('input', { type: 'range', min, max, step, class: cls, 'aria-label': label });
      const out = h('output', { class: 'value' });
      input.addEventListener('input', () => {
        c[key] = Number(input.value);
        this.refresh(true);
      });
      this.sliders.push({ input, out, key, format });
      return h('label', { class: 'slider' }, h('span', { class: 'slider-label' }, label, out), input);
    };
    this.swatch = h('span', { class: 'swatch', 'aria-hidden': 'true' });
    this.pump = h('input', { type: 'checkbox', checked: true, onchange: () => { c.pump = this.pump.checked; } });
    this.pumpWarn = h('p', { class: 'note warn', hidden: true }, 'No flow: the roots in the channels dry out within hours.');
    return h('section', { class: 'sec' },
      h('h2', {}, 'Climate inside'),
      h('p', { class: 'note' }, 'Outside, the year turns by itself. Inside, the greenhouse holds your set points. The plants answer over days, not seconds.'),
      presets,
      this.presetNote,
      h('label', { class: 'switch' }, this.autoYear, h('span', {}, 'Let the year turn outside (48 days)')),
      slider('photoperiod', 'Day length', 0, 24, 0.25, (v) => `${fmtHours(v)} light`),
      slider('temp', 'Temperature', 2, 36, 0.5, (v) => `${v.toFixed(1)} °C`),
      h('h3', {}, 'LED bars', this.swatch),
      slider('intensity', 'Power', 0, 1, 0.01, (v) => `${Math.round(v * 100)} %`),
      slider('redBlue', 'Blue to red', 0, 1, 0.01, (v) => `${Math.round(v * 100)} % red`, 'spectrum'),
      slider('white', 'White diodes', 0, 1, 0.01, (v) => `${Math.round(v * 100)} %`),
      h('p', { class: 'note' }, 'Red stretches stems and pushes flowering; blue keeps plants compact and, with cold, brings out red pigments.'),
      h('h3', {}, 'Water'),
      h('label', { class: 'switch' }, this.pump, h('span', {}, 'Pump running')),
      this.pumpWarn,
    );
  }

  private buildSolution(): HTMLElement {
    const c = this.world.controls;
    this.ecKnob = new Knob({
      label: 'EC', unit: 'mS/cm', min: 0.2, max: 4, step: 0.1, value: c.ecTarget, ticks: [1, 2, 3, 4],
      zones: [[0.2, 0.9, '#c4553d'], [0.9, 1.3, '#d9a93a'], [1.3, 2.5, '#4d9a50'], [2.5, 3.2, '#d9a93a'], [3.2, 4, '#c4553d']],
      format: (v) => v.toFixed(1), onInput: (v) => { c.ecTarget = v; },
    });
    this.phKnob = new Knob({
      label: 'pH', unit: '', min: 4, max: 8, step: 0.1, value: c.phTarget, ticks: [4, 5, 6, 7, 8],
      zones: [[4, 5, '#c4553d'], [5, 5.5, '#d9a93a'], [5.5, 6.4, '#4d9a50'], [6.4, 7, '#d9a93a'], [7, 8, '#c4553d']],
      format: (v) => v.toFixed(1), onInput: (v) => { c.phTarget = v; },
    });
    const doses = h('div', { class: 'doses' });
    for (const n of NUTRIENTS) {
      const info = NUTRIENT_INFO[n];
      doses.append(h('button', { class: `dose dose-${n}`, onclick: () => this.dose(n) },
        h('span', { class: 'dose-name' }, info.name), h('span', { class: 'dose-product' }, info.product)));
    }
    this.machineNote = h('p', { class: 'note' });
    this.labButton = h('button', { class: 'secondary', onclick: () => this.sendSample() }, 'Send a sample to the lab');
    this.lab = h('div', { class: 'lab' });
    this.gremlin = h('input', { type: 'checkbox', checked: c.incidents, onchange: () => { c.incidents = this.gremlin.checked; } });
    return h('section', { class: 'sec' },
      h('h2', {}, 'Nutrient solution'),
      h('p', { class: 'note' }, 'The dosing pumps hold these set points. Strength (EC) and acidity (pH) decide what the roots can take up.'),
      h('div', { class: 'knobs' }, this.ecKnob.el, this.phKnob.el),
      h('h3', {}, 'Dose by hand'),
      h('p', { class: 'note' }, 'Each dose runs one of the peristaltic pumps beside the reservoir. The controller handles pH by itself.'),
      doses,
      this.machineNote,
      h('div', { class: 'row' }, h('button', { class: 'secondary', onclick: () => this.world.changeReservoir() }, 'Change the reservoir'), this.labButton),
      this.lab,
      h('label', { class: 'switch' }, this.gremlin, h('span', {}, 'Greenhouse gremlin (random trouble)')),
    );
  }

  dose(n: Nutrient): void {
    this.dosing.request(n);
    this.refresh(true);
  }

  private sendSample(): void {
    this.labSample = { at: this.world.time, ratio: { ...this.world.solution.ratio } };
    this.refresh(true);
  }

  private buildDoctor(): HTMLElement {
    this.portrait = h('canvas', { class: 'portrait', width: 560, height: 300, 'aria-hidden': 'true' });
    this.leafFacts = h('div', { class: 'leaf-facts' });
    this.guessBox = h('div', { class: 'guesses' });
    for (const g of GUESSES) this.guessBox.append(h('button', { onclick: () => this.guess(g) }, DIAGNOSIS_LABELS[g]));
    this.result = h('div', { class: 'result', 'aria-live': 'polite' });
    this.doctorBody = h('div', { class: 'doctor-body' },
      h('figure', { class: 'specimen' }, this.portrait, h('figcaption', {}, 'Under white light, so the LEDs do not fool you')),
      this.leafFacts,
      h('h3', {}, 'What is wrong with it?'),
      this.guessBox,
      this.result,
    );
    this.score = h('p', { class: 'score' });
    return h('section', { class: 'sec' },
      h('h2', {}, 'Leaf doctor'),
      h('p', { class: 'note', id: 'doctor-hint' }, 'Tap any leaf in the greenhouse to look at it closely. Where it sits on the plant is half the diagnosis.'),
      this.doctorBody,
      this.score,
      h('details', { class: 'guide' },
        h('summary', {}, 'Field guide'),
        h('dl', {},
          h('dt', {}, 'Nitrogen'), h('dd', {}, 'Oldest leaves turn evenly pale yellow, veins too. Low EC usually shows as this first.'),
          h('dt', {}, 'Magnesium'), h('dd', {}, 'Older leaves yellow between green veins.'),
          h('dt', {}, 'Iron'), h('dd', {}, 'Newest leaves pale cream with fine green veins. Look at the pH first.'),
          h('dt', {}, 'Potassium'), h('dd', {}, 'Older leaves get brown, dry edges. Heavy fruiting uses a lot.'),
          h('dt', {}, 'Salt burn'), h('dd', {}, 'Burnt tips on younger leaves when EC is too high.'),
          h('dt', {}, 'Chilling'), h('dd', {}, 'Dark blotches after cold nights, basil first.'),
          h('dt', {}, 'Senescence'), h('dd', {}, 'Yellow, orange and red as days get short and cool. Not a disease.'),
        ),
      ),
    );
  }

  selectLeaf(pick: LeafPick | null): void {
    this.selected = pick;
    this.diagnosis = null;
    for (const b of this.guessBox.querySelectorAll('button')) b.disabled = false;
    this.result.replaceChildren();
    this.refresh(true);
  }

  private guess(g: Diagnosis): void {
    if (!this.selected || this.diagnosis) return;
    const r = this.world.diagnose(this.selected.slot, this.selected.leafId, g);
    this.diagnosis = r;
    for (const b of this.guessBox.querySelectorAll('button')) b.disabled = true;
    const dose = r.dose;
    const parts: (Node | null)[] = [
      h('p', { class: r.correct ? 'verdict right' : 'verdict wrong' }, r.correct ? `Right: ${DIAGNOSIS_LABELS[r.truth].toLowerCase()}.` : `Not quite. It is ${DIAGNOSIS_LABELS[r.truth].toLowerCase()}.`),
      h('p', {}, r.explanation),
      h('p', { class: 'fix' }, r.fix),
      dose ? h('button', { class: 'primary', onclick: () => { this.dose(dose); this.setTab('solution'); } }, `Dose ${NUTRIENT_INFO[dose].name.toLowerCase()} now`) : null,
      r.truth === 'fe' ? h('button', { class: 'secondary', onclick: () => this.setTab('solution') }, 'Check the pH') : null,
    ];
    this.result.replaceChildren(...parts.filter((x): x is Node => x !== null));
    if (r.correct) this.sound.chime();
    else this.sound.alert();
    this.refresh(true);
  }

  private buildHarvest(): HTMLElement {
    this.readyText = h('p', { class: 'ready' });
    this.harvestButton = h('button', { class: 'primary', onclick: () => this.harvest() }, 'Harvest everything ripe');
    this.totals = h('dl', { class: 'totals' });
    const svg = s('svg', { viewBox: '0 0 220 150', class: 'scoville-svg', role: 'img', 'aria-label': 'Scoville meter' });
    const bar = { x: 28, y: 12, w: 16, h: 120 };
    svg.append(s('rect', { x: bar.x, y: bar.y, width: bar.w, height: bar.h, rx: 8, class: 'sc-tube' }));
    const fill = s('rect', { x: bar.x + 3, y: bar.y + bar.h, width: bar.w - 6, height: 0, rx: 5, class: 'sc-fill' });
    svg.append(fill);
    svg.append(s('circle', { cx: bar.x + bar.w / 2, cy: bar.y + bar.h + 6, r: 10, class: 'sc-bulb' }));
    const record = s('line', { x1: bar.x - 4, x2: bar.x + bar.w + 4, y1: 0, y2: 0, class: 'sc-record' });
    svg.append(record);
    const refs: [number, string][] = [[100, 'Bell pepper'], [5000, 'Jalapeño'], [40000, 'Cayenne'], [200000, 'Scotch bonnet'], [1500000, 'Carolina Reaper']];
    for (const [v, name] of refs) {
      const y = scovilleY(v, bar.y, bar.h);
      svg.append(s('line', { x1: bar.x + bar.w + 2, x2: bar.x + bar.w + 10, y1: y, y2: y, class: 'sc-tick' }));
      const t = s('text', { x: bar.x + bar.w + 14, y: y + 4, class: 'sc-label' });
      t.textContent = `${name} ${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`;
      svg.append(t);
    }
    const text = h('p', { class: 'note' });
    this.scoville = { fill, record, text };
    return h('section', { class: 'sec' },
      h('h2', {}, 'Harvest'),
      this.readyText,
      this.harvestButton,
      this.totals,
      h('h3', {}, 'Scoville meter'),
      svg,
      text,
      h('p', { class: 'note' }, 'Capsaicin rises with mild stress: warm, bright days and a slightly thirsty or hungry plant make hotter pods.'),
    );
  }

  private harvest(): void {
    const r = this.world.harvest();
    const parts: string[] = [];
    if (r.peppers) parts.push(`${r.peppers} chill${r.peppers === 1 ? 'i' : 'ies'}`);
    if (r.tomatoes) parts.push(`${r.tomatoes} cherry tomato${r.tomatoes === 1 ? '' : 'es'}`);
    if (r.lettuce) parts.push(`${r.lettuce} lettuce`);
    if (r.basil) parts.push(`${r.basil} bunch${r.basil === 1 ? '' : 'es'} of basil`);
    this.world.events.push({ type: 'message', text: parts.length ? `🧺 Picked ${parts.join(', ')}.${r.hottestShu ? ` Hottest: ${r.hottestName}, ${r.hottestShu.toLocaleString('en')} SHU.` : ''}` : '🧺 Nothing is ripe yet.' });
    if (parts.length) this.sound.pluck();
    this.refresh(true);
  }

  private buildTrophies(): HTMLElement {
    this.trophyList = h('ul', { class: 'trophies' });
    this.trophyCount = h('p', { class: 'note' });
    return h('section', { class: 'sec' }, h('h2', {}, 'Trophies'), this.trophyCount, this.trophyList);
  }

  private lastRefresh = 0;

  /** Brings the panel in line with the simulation. Cheap when nothing changed. */
  refresh(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastRefresh < 120) return;
    this.lastRefresh = now;
    const w = this.world;
    const c = w.controls;
    if (this.tab === 'climate') {
      for (const sl of this.sliders) {
        const v = c[sl.key];
        if (document.activeElement !== sl.input && Number(sl.input.value) !== v) sl.input.value = String(v);
        setText(sl.out, sl.format(v));
      }
      this.autoYear.checked = c.autoYear;
      this.pump.checked = c.pump;
      this.pumpWarn.hidden = c.pump;
      this.swatch.style.background = `rgb(${ledColor(c.redBlue, c.white).map((x) => x | 0).join(',')})`;
      const active: PresetChoice = matchPreset(c) ?? 'manual';
      for (const [choice, b] of this.presetButtons) b.setAttribute('aria-pressed', String(choice === active));
      setText(this.presetNote, PRESET_LABEL[active][2]);
    } else if (this.tab === 'solution') {
      const sol = w.solution;
      this.ecKnob.set(c.ecTarget);
      this.phKnob.set(c.phTarget);
      this.ecKnob.setReading(`Meter ${sol.ec.toFixed(2)}`, sol.ec < 0.9 || sol.ec > 3.2);
      this.phKnob.setReading(`Meter ${sol.ph.toFixed(2)}`, sol.ph < 5.2 || sol.ph > 6.6);
      const pending = this.dosing.pending;
      setText(this.machineNote, pending ? `Pumping: ${pending} dose${pending > 1 ? 's' : ''} on the way.` : `Hand doses so far: ${this.dosing.doses}.`);
      this.gremlin.checked = c.incidents;
      this.renderLab();
    } else if (this.tab === 'doctor') {
      this.renderDoctor();
    } else if (this.tab === 'harvest') {
      const n = w.harvestableCount();
      setText(this.readyText, n ? `${n} ready to pick.` : 'Nothing ripe right now. Chillies turn from green to their final colour; lettuce is ready with a full head.');
      this.harvestButton.disabled = n === 0;
      const st = w.stats;
      const rows: [string, string][] = [
        ['Chillies', String(st.peppers)], ['Cherry tomatoes', String(st.tomatoes)], ['Lettuce heads', String(st.lettuce)], ['Basil bunches', String(st.basil)],
        ['Leaves fallen', String(st.fallen)], ['Composted by the robot', String(st.compost)],
      ];
      const key = rows.map((r) => r[1]).join('|');
      if (this.totals.dataset.key !== key) {
        this.totals.dataset.key = key;
        this.totals.replaceChildren(...rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
      }
      const y = st.lastShu ? scovilleY(st.lastShu, 12, 120) : 132;
      this.scoville.fill.setAttribute('y', String(y));
      this.scoville.fill.setAttribute('height', String(Math.max(0, 132 - y)));
      this.scoville.record.setAttribute('y1', String(st.maxShu ? scovilleY(st.maxShu, 12, 120) : -10));
      this.scoville.record.setAttribute('y2', String(st.maxShu ? scovilleY(st.maxShu, 12, 120) : -10));
      setText(this.scoville.text, st.lastShu ? `Last harvest's hottest pod: ${st.lastShu.toLocaleString('en')} SHU. Record: ${st.maxShu.toLocaleString('en')} SHU (${st.hottest}).` : 'Harvest ripe chillies to measure their heat.');
    } else if (this.tab === 'trophies') {
      if (this.renderedTrophies !== w.achievements.size) {
        this.renderedTrophies = w.achievements.size;
        setText(this.trophyCount, `${w.achievements.size} of ${ACHIEVEMENTS.length} unlocked.`);
        this.trophyList.replaceChildren(...ACHIEVEMENTS.map((a) => {
          const got = w.achievements.has(a.id);
          return h('li', { class: got ? 'got' : 'locked' }, h('strong', {}, got ? a.title : 'Locked'), h('span', {}, got ? a.text : hint(a.id)));
        }));
      }
    }
  }

  private renderLab(): void {
    const sample = this.labSample;
    if (!sample) {
      setText(this.lab, '');
      this.labButton.disabled = false;
      return;
    }
    const wait = sample.at + 2 - this.world.time;
    this.labButton.disabled = wait > 0;
    if (wait > 0) {
      setText(this.lab, `Sample sent on day ${Math.floor(sample.at) + 1}. Results in ${Math.ceil(wait * 24)} greenhouse hours.`);
      return;
    }
    const key = `${sample.at}`;
    if (this.lab.dataset.key === key) return;
    this.lab.dataset.key = key;
    this.lab.replaceChildren(
      h('p', { class: 'note' }, `Lab report for the sample of day ${Math.floor(sample.at) + 1}, relative to a balanced recipe:`),
      ...NUTRIENTS.map((n) => {
        const v = sample.ratio[n];
        return h('div', { class: 'lab-row' }, h('span', {}, NUTRIENT_INFO[n].name),
          h('span', { class: 'lab-bar' }, h('span', { style: `width:${Math.min(100, v * 50).toFixed(0)}%`, class: v < 0.6 ? 'low' : v > 1.5 ? 'high' : '' })),
          h('span', { class: 'lab-val' }, v < 0.6 ? 'low' : v > 1.5 ? 'high' : 'fine'));
      }),
    );
  }

  private renderDoctor(): void {
    const sel = this.selected;
    const plant = sel ? this.world.plants[sel.slot] : null;
    const index = plant && sel ? plant.leaves.findIndex((l) => l.id === sel.leafId) : -1;
    const leaf = plant && index >= 0 ? plant.leaves[index] : undefined;
    this.doctorBody.hidden = !sel;
    const st = this.world.stats;
    setText(this.score, st.diagCorrect + st.diagWrong ? `Diagnoses: ${st.diagCorrect} right, ${st.diagWrong} wrong.` : '');
    if (!sel || !plant) return;
    if (!leaf) {
      setText(this.leafFacts, 'That leaf has fallen off. Pick another one.');
      for (const b of this.guessBox.querySelectorAll('button')) b.disabled = true;
      return;
    }
    const old = plant.leaves.length > 1 ? 1 - index / (plant.leaves.length - 1) : 0;
    const where = leaf.cot ? 'a seed leaf at the very bottom' : old > 0.66 ? 'an older leaf, low on the plant' : old < 0.33 ? 'one of the newest leaves, at the top' : 'a leaf from the middle of the plant';
    setText(this.leafFacts, `${plant.cultivar.name}: ${where}, ${Math.max(1, Math.round(leaf.age))} days old.`);
    const ctx = this.portrait.getContext('2d');
    if (!ctx) return;
    const W = this.portrait.width;
    const H = this.portrait.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#f7f6f0';
    ctx.fillRect(0, 0, W, H);
    const len = leaf.size;
    const px = Math.min((W * 0.82) / len, (H * 1.1) / len);
    ctx.setTransform(px, 0, 0, px, W * 0.09, H / 2);
    drawLeaf(ctx, leaf, plant.spec.kind, 0, 0, 0, len, 1, px, plant.cultivar.id === 'lollo');
  }
}

function hint(id: string): string {
  const hints: Record<string, string> = {
    'first-harvest': 'Pick something.', 'pepper-50': 'Lots of chillies.', dragon: 'Grow a really hot one.', 'leaf-peeper': 'Watch the leaves fall.',
    doctor: 'Diagnose correctly, five times.', quack: 'Diagnose badly.', vivaldi: 'Let a whole year pass outside.', overwinter: 'Put a chilli to sleep, then wake it.',
    'midnight-sun': 'Never switch the lights off.', salad: 'Lettuce, lots of it.', pesto: 'Basil, lots of it.', goldberg: 'Dose by hand, often.',
    'dead-sea': 'Way too much salt.', leafba: 'Let the robot do its job.',
  };
  return hints[id] ?? '';
}

function fmtHours(v: number): string {
  const hh = Math.floor(v);
  const mm = Math.round((v - hh) * 60);
  return mm ? `${hh} h ${mm} min` : `${hh} h`;
}

/** Log scale from 100 to 2,000,000 SHU. */
function scovilleY(v: number, y0: number, hgt: number): number {
  const t = (Math.log10(Math.max(100, v)) - 2) / (Math.log10(2e6) - 2);
  return y0 + hgt * (1 - Math.min(1, t));
}

// The whole greenhouse. Advanced in fixed steps of SIM_STEP_MINUTES of greenhouse time; no DOM, no
// wall clock, all randomness from seeded generators, so it runs the same in a browser and in a test.
import {
  autoYearClimate, classifySeason, isLightOn, PRESETS, spectrum, YEAR_DAYS,
  type Controls, type Env, type Season,
} from './climate.ts';
import { SLOT_CULTIVARS } from './crops.ts';
import { SLOTS } from './geometry.ts';
import { layoutPlant } from './layout.ts';
import { approach } from './math.ts';
import { availability, NUTRIENTS, nut4, type Nutrient, type Solution } from './nutrients.ts';
import { newParticles, spawnLeaf, stepParticles, type Particles } from './particles.ts';
import { createPlant, isHarvestable, leafCause, snapshotLeaf, stepPlant, type Diagnosis, type Plant, type PlantOut } from './plant.ts';
import { Rng } from './rng.ts';

export const SIM_STEP_MINUTES = 5;
export const STEP_DAYS = SIM_STEP_MINUTES / 1440;

export interface Stats {
  peppers: number;
  tomatoes: number;
  lettuce: number;
  basil: number;
  maxShu: number;
  lastShu: number;
  hottest: string;
  fallen: number;
  compost: number;
  diagCorrect: number;
  diagWrong: number;
  doses: number;
  seasonsSeen: Season[];
  midnightHours: number;
  maxEc: number;
  overwintered: number;
}

export type SimEvent =
  | { type: 'achievement'; id: string; title: string; text: string }
  | { type: 'incident'; text: string }
  | { type: 'season'; season: Season }
  | { type: 'message'; text: string };

export interface HarvestResult {
  peppers: number;
  tomatoes: number;
  lettuce: number;
  basil: number;
  hottestShu: number;
  hottestName: string;
}

export interface DiagnosisResult {
  correct: boolean;
  truth: Diagnosis;
  explanation: string;
  fix: string;
  dose: Nutrient | null;
}

interface Achievement {
  id: string;
  title: string;
  text: string;
  test: (w: World) => boolean;
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-harvest', title: 'First harvest', text: 'Picked something edible.', test: (w) => w.stats.peppers + w.stats.tomatoes + w.stats.lettuce + w.stats.basil > 0 },
  { id: 'pepper-50', title: 'Pepper hoarder', text: '50 chillies harvested.', test: (w) => w.stats.peppers >= 50 },
  { id: 'dragon', title: "Dragon's breath", text: 'A chilli above 150,000 SHU.', test: (w) => w.stats.maxShu >= 150000 },
  { id: 'leaf-peeper', title: 'Leaf peeper', text: '200 leaves have fallen.', test: (w) => w.stats.fallen >= 200 },
  { id: 'doctor', title: 'Plant doctor', text: '5 correct diagnoses.', test: (w) => w.stats.diagCorrect >= 5 },
  { id: 'quack', title: 'Quack', text: '3 wrong diagnoses. The basil wants a second opinion.', test: (w) => w.stats.diagWrong >= 3 },
  { id: 'vivaldi', title: 'Vivaldi', text: 'All four seasons under one roof.', test: (w) => w.stats.seasonsSeen.length >= 4 },
  { id: 'overwinter', title: 'Overwintered', text: 'A chilli went dormant and woke up again.', test: (w) => w.stats.overwintered > 0 },
  { id: 'midnight-sun', title: 'Midnight sun', text: '72 hours of light without a night.', test: (w) => w.stats.midnightHours >= 72 },
  { id: 'salad', title: 'Salad days', text: '10 heads of lettuce.', test: (w) => w.stats.lettuce >= 10 },
  { id: 'pesto', title: 'Pesto pending', text: '10 bunches of basil.', test: (w) => w.stats.basil >= 10 },
  { id: 'goldberg', title: 'Steady hand', text: '10 hand doses through the peristaltic pumps.', test: (w) => w.stats.doses >= 10 },
  { id: 'dead-sea', title: 'Dead Sea', text: 'EC above 3.5 mS/cm. Everything floats.', test: (w) => w.stats.maxEc > 3.5 },
  { id: 'leafba', title: 'Leafba', text: 'The robot vacuum composted 100 leaves.', test: (w) => w.stats.compost >= 100 },
];

const INCIDENT_TEXTS = [
  'The greenhouse gremlin was seen near the nutrient shelf…',
  'Something small with sticky fingers visited the reservoir overnight.',
  'A bottle on the dosing rack is suspiciously light.',
  'The night shift reports “weird noises near the A/B tanks”.',
  'Someone left the reservoir lid open. Or was it the gremlin?',
];

const FIX: Record<Diagnosis, { explanation: string; fix: string; dose: Nutrient | null }> = {
  n: { explanation: 'Nitrogen is mobile: the plant strips it from its oldest leaves, which turn evenly pale yellow from the bottom up.', fix: 'Dose nitrogen (calcium nitrate), or raise EC if the whole solution is too weak.', dose: 'n' },
  mg: { explanation: 'Magnesium is mobile and sits in the middle of chlorophyll: older leaves yellow between the veins while the veins stay green. Too much potassium can block it.', fix: 'Dose magnesium (Epsom salt) and keep pH above 5.8.', dose: 'mg' },
  fe: { explanation: 'Iron cannot move out of old leaves, so the youngest leaves come out pale with fine green veins. Above pH 6.5 iron locks out even when it is there.', fix: 'Bring pH down to 5.5–6.2 and dose iron chelate.', dose: 'fe' },
  k: { explanation: 'Potassium is mobile: older leaves get brown, scorched edges. Dead tissue stays brown; new leaves come out fine once K is back.', fix: 'Dose potassium (potassium sulfate). Heavy fruiting eats K.', dose: 'k' },
  salt: { explanation: 'The solution is too strong: water is pulled out of the roots and leaf tips burn.', fix: 'Lower the EC set point (the doser dilutes with fresh water).', dose: null },
  chill: { explanation: 'Cold damage: dark, water-soaked patches. Basil hates anything below 10 °C.', fix: 'Raise the temperature.', dose: null },
  autumn: { explanation: 'No deficiency: short, cool days (or old age) make the leaf break down chlorophyll, showing the yellow carotenoids and red anthocyanins.', fix: 'Nothing to fix. Longer, warmer days bring fresh leaves back.', dose: null },
  healthy: { explanation: 'Even green, firm and flat. Nothing wrong with this leaf.', fix: 'Carry on.', dose: null },
};

export const DIAGNOSIS_LABELS: Record<Diagnosis, string> = {
  n: 'Nitrogen deficiency',
  mg: 'Magnesium deficiency',
  fe: 'Iron deficiency',
  k: 'Potassium deficiency',
  salt: 'Salt burn (EC too high)',
  chill: 'Chilling injury',
  autumn: 'Seasonal senescence',
  healthy: 'Healthy',
};

export class World {
  readonly rng: Rng;
  /** Separate generator for the particles, so frame timing never changes how the plants grow. */
  readonly prng: Rng;
  controls: Controls;
  time = 8 / 24;
  steps = 0;
  yearPhase = PRESETS.spring.phase;
  airTemp: number;
  solution: Solution;
  plants: (Plant | null)[];
  sowTimers: number[];
  pFast: number;
  tFast: number;
  tSlow: number;
  pSlow: number;
  season: Season = 'spring';
  private seasonCandidate: Season = 'spring';
  private seasonSince = 0;
  stats: Stats;
  achievements = new Set<string>();
  events: SimEvent[] = [];
  particles: Particles = newParticles();
  incidentTimer: number;
  nextPlantId = 1;
  env: Env;

  constructor(seed = 7) {
    this.rng = new Rng(seed);
    this.prng = new Rng(seed * 7919 + 13);
    const spring = PRESETS.spring;
    this.controls = {
      photoperiod: spring.photoperiod, temp: spring.temp, intensity: spring.intensity, redBlue: spring.redBlue, white: spring.white,
      ecTarget: 1.8, phTarget: 5.9, pump: true, autoYear: false, incidents: true,
    };
    this.airTemp = spring.temp;
    this.pFast = this.pSlow = spring.photoperiod;
    this.tFast = this.tSlow = spring.temp;
    this.solution = { ec: 1.8, ph: 5.9, ratio: nut4(1) };
    this.plants = SLOTS.map((slot) => this.sow(slot.index));
    this.sowTimers = SLOTS.map(() => 0);
    this.incidentTimer = this.rng.range(6, 9);
    this.stats = {
      peppers: 0, tomatoes: 0, lettuce: 0, basil: 0, maxShu: 0, lastShu: 0, hottest: '', fallen: 0, compost: 0,
      diagCorrect: 0, diagWrong: 0, doses: 0, seasonsSeen: ['spring'], midnightHours: 0, maxEc: 0, overwintered: 0,
    };
    this.env = this.makeEnv();
  }

  /** Grows the plants for some days before the player arrives, then clears the counters. */
  prewarm(days: number): void {
    const incidents = this.controls.incidents;
    this.controls.incidents = false;
    const n = Math.round(days / STEP_DAYS);
    for (let i = 0; i < n; i++) this.step();
    this.controls.incidents = incidents;
    this.particles = newParticles();
    this.stats.fallen = 0;
    this.stats.overwintered = 0;
    this.stats.maxEc = 0;
    this.stats.seasonsSeen = [this.season];
    this.events = [];
  }

  get day(): number {
    return Math.floor(this.time) + 1;
  }

  get hour(): number {
    return (this.time % 1) * 24;
  }

  private sow(slot: number): Plant {
    const s = SLOTS[slot];
    const cultivar = SLOT_CULTIVARS[slot];
    if (s === undefined || cultivar === undefined) throw new Error(`No slot ${slot}`);
    return createPlant(cultivar, slot, s.maxHeight, this.nextPlantId++, this.rng);
  }

  private makeEnv(): Env {
    const c = this.controls;
    const hour = this.hour;
    const lightOn = isLightOn(hour, c.photoperiod);
    const { redness, blueness } = spectrum(c.redBlue, c.white);
    return {
      dtDays: STEP_DAYS, hour, lightOn, ppfd: lightOn ? c.intensity : 0, temp: this.airTemp, photoperiod: c.photoperiod,
      redness, blueness, dayFraction: c.photoperiod / 24, dli: (c.intensity * c.photoperiod) / 16,
    };
  }

  /** One fixed simulation step of SIM_STEP_MINUTES. */
  step(): void {
    const dt = STEP_DAYS;
    const c = this.controls;
    this.time += dt;
    this.steps++;
    if (c.autoYear) {
      this.yearPhase = (this.yearPhase + dt / YEAR_DAYS) % 1;
      Object.assign(c, autoYearClimate(this.yearPhase));
    }
    const env = this.makeEnv();
    // Heating and cooling chase the set point; the lamps warm the room a little while they are on.
    this.airTemp = approach(this.airTemp, c.temp + (env.lightOn ? 1.5 : -1.5), dt, 0.08);
    env.temp = this.airTemp;
    this.env = env;

    this.updateSolution(dt);
    this.updateSeason(dt);
    if (c.photoperiod >= 24) this.stats.midnightHours += dt * 24;
    else this.stats.midnightHours = 0;
    this.stats.maxEc = Math.max(this.stats.maxEc, this.solution.ec);

    const out: PlantOut = { dropped: 0, fruitSet: 0, overwintered: false };
    for (let i = 0; i < this.plants.length; i++) {
      const p = this.plants[i];
      if (p === null || p === undefined) {
        const timer = (this.sowTimers[i] ?? 0) - dt;
        this.sowTimers[i] = timer;
        if (timer <= 0) this.plants[i] = this.sow(i);
        continue;
      }
      out.dropped = 0;
      stepPlant(p, env, availability(this.solution, p.spec.ecOpt), this.solution.ec, c.pump, this.rng, out);
      if (out.dropped > 0) this.dropLeaves(p);
      if (out.overwintered) {
        out.overwintered = false;
        this.stats.overwintered++;
        this.events.push({ type: 'message', text: `🌱 ${p.cultivar.name} broke dormancy: fresh leaves after the winter.` });
      }
      if (p.dead) {
        this.plants[i] = null;
        this.sowTimers[i] = 2;
        this.events.push({ type: 'message', text: `🥀 The ${p.cultivar.name} gave up. A new seed goes in.` });
      }
    }

    if (c.incidents) {
      this.incidentTimer -= dt;
      if (this.incidentTimer <= 0) this.incident();
    }
    if (this.steps % 12 === 0) this.checkAchievements();
  }

  private updateSolution(dt: number): void {
    const sol = this.solution;
    const c = this.controls;
    let growth = 0;
    let fruiting = 0;
    for (const p of this.plants) {
      if (!p) continue;
      growth += p.growth;
      for (const f of p.fruits) if (f.stage === 'fruit' && f.size < 1) fruiting++;
    }
    sol.ec = Math.max(0, approach(sol.ec, c.ecTarget, dt, 0.25) + (this.rng.next() - 0.5) * 0.004);
    // Nitrate uptake pushes pH up; the pH controller pulls it back to the set point.
    sol.ph = approach(sol.ph + 0.03 * growth * dt, c.phTarget, dt, 0.2) + (this.rng.next() - 0.5) * 0.004;
    const use: Record<Nutrient, number> = {
      n: growth * 0.0012,
      k: growth * 0.0008 + fruiting * 0.0003,
      mg: growth * 0.0005,
      fe: growth * 0.0005,
    };
    for (const n of NUTRIENTS) {
      // Top-ups with balanced mix slowly pull every ratio back to 1; uptake pulls each one down.
      sol.ratio[n] = Math.max(0, approach(sol.ratio[n], 1, dt, 25) - use[n] * sol.ratio[n] * dt);
    }
  }

  private updateSeason(dt: number): void {
    const c = this.controls;
    this.pFast = approach(this.pFast, c.photoperiod, dt, 1);
    this.pSlow = approach(this.pSlow, c.photoperiod, dt, 6);
    this.tFast = approach(this.tFast, c.temp, dt, 1);
    this.tSlow = approach(this.tSlow, c.temp, dt, 6);
    const trend = (this.tFast - this.tSlow) / 5 + ((this.pFast - this.pSlow) / 5) * 1.5;
    const s = classifySeason(this.pFast, this.tFast, trend);
    if (s !== this.seasonCandidate) {
      this.seasonCandidate = s;
      this.seasonSince = 0;
    } else if (s !== this.season) {
      this.seasonSince += dt;
      if (this.seasonSince > 0.6) {
        this.season = s;
        if (!this.stats.seasonsSeen.includes(s)) this.stats.seasonsSeen.push(s);
        this.events.push({ type: 'season', season: s });
      }
    }
  }

  private dropLeaves(p: Plant): void {
    const slot = SLOTS[p.slot];
    if (slot === undefined) return;
    const lay = layoutPlant(p, slot.x, slot.y, 0, slot.lean);
    for (const lp of lay.leaves) {
      if (!lp.leaf.falling) continue;
      spawnLeaf(this.particles, snapshotLeaf(lp.leaf), p.spec.kind, lp.cx, lp.cy, lp.ang, this.rng);
      this.stats.fallen++;
    }
    p.leaves = p.leaves.filter((l) => !l.falling);
  }

  private incident(): void {
    const n = this.rng.pick(NUTRIENTS);
    this.solution.ratio[n] = Math.min(this.solution.ratio[n], this.rng.range(0.04, 0.12));
    this.incidentTimer = this.rng.range(11, 17);
    this.events.push({ type: 'incident', text: this.rng.pick(INCIDENT_TEXTS) });
  }

  private checkAchievements(): void {
    for (const a of ACHIEVEMENTS) {
      if (!this.achievements.has(a.id) && a.test(this)) {
        this.achievements.add(a.id);
        this.events.push({ type: 'achievement', id: a.id, title: a.title, text: a.text });
      }
    }
  }

  /** One fixed step of the falling-leaf physics (PARTICLE_DT of real time). */
  stepParticles(): void {
    const eaten = stepParticles(this.particles, this.prng);
    if (eaten > 0) {
      this.stats.compost += eaten;
      if (!this.achievements.has('leafba') && this.stats.compost >= 100) this.checkAchievements();
    }
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  applyPreset(season: Season): void {
    const p = PRESETS[season];
    Object.assign(this.controls, { photoperiod: p.photoperiod, temp: p.temp, intensity: p.intensity, redBlue: p.redBlue, white: p.white, autoYear: false });
    this.yearPhase = p.phase;
  }

  dose(n: Nutrient): void {
    this.solution.ratio[n] = Math.min(2.2, this.solution.ratio[n] + 0.75);
    this.stats.doses++;
    this.checkAchievements();
  }

  changeReservoir(): void {
    this.solution.ratio = nut4(1);
    this.events.push({ type: 'message', text: '🚰 Fresh reservoir: balanced nutrients again.' });
  }

  harvest(): HarvestResult {
    const r: HarvestResult = { peppers: 0, tomatoes: 0, lettuce: 0, basil: 0, hottestShu: 0, hottestName: '' };
    for (let i = 0; i < this.plants.length; i++) {
      const p = this.plants[i];
      if (!p || !isHarvestable(p)) continue;
      switch (p.spec.kind) {
        case 'pepper':
        case 'tomato':
          p.fruits = p.fruits.filter((f) => {
            if (f.stage !== 'fruit' || f.ripe < 1) return true;
            if (p.spec.kind === 'tomato') r.tomatoes++;
            else {
              r.peppers++;
              if (f.shu > r.hottestShu) {
                r.hottestShu = f.shu;
                r.hottestName = p.cultivar.name;
              }
            }
            return false;
          });
          break;
        case 'lettuce':
          r.lettuce++;
          this.plants[i] = null;
          this.sowTimers[i] = 1;
          break;
        case 'basil': {
          r.basil++;
          p.pickedAt = p.age;
          // Pick the tops: the youngest grown leaves and any flower spikes go; side shoots follow.
          const grown = p.leaves.filter((l) => l.size > l.targetSize * 0.6);
          const take = new Set(grown.slice(-6).map((l) => l.id));
          p.leaves = p.leaves.filter((l) => !take.has(l.id));
          p.fruits = p.fruits.filter((f) => f.stage !== 'spike');
          for (const s of p.segs) if (s.order <= 1 && s.height < p.maxHeight * 0.7 && this.rng.chance(0.25)) s.tip = true;
          break;
        }
      }
    }
    this.stats.peppers += r.peppers;
    this.stats.tomatoes += r.tomatoes;
    this.stats.lettuce += r.lettuce;
    this.stats.basil += r.basil;
    if (r.peppers > 0) {
      this.stats.lastShu = r.hottestShu;
      if (r.hottestShu > this.stats.maxShu) {
        this.stats.maxShu = r.hottestShu;
        this.stats.hottest = r.hottestName;
      }
    }
    this.checkAchievements();
    return r;
  }

  diagnose(slot: number, leafId: number, guess: Diagnosis): DiagnosisResult {
    const p = this.plants[slot];
    const leaf = p?.leaves.find((l) => l.id === leafId);
    const truth = leaf ? leafCause(leaf) : 'healthy';
    const correct = truth === guess;
    if (correct) this.stats.diagCorrect++;
    else this.stats.diagWrong++;
    this.checkAchievements();
    return { correct, truth, ...FIX[truth] };
  }

  /** A short reading of what the solution is doing, for the UI. */
  readings(): { ec: number; ph: number; ratio: Record<Nutrient, number> } {
    return { ec: this.solution.ec, ph: this.solution.ph, ratio: { ...this.solution.ratio } };
  }

  harvestableCount(): number {
    let n = 0;
    for (const p of this.plants) {
      if (!p || !isHarvestable(p)) continue;
      if (p.spec.kind === 'pepper' || p.spec.kind === 'tomato') n += p.fruits.filter((f) => f.stage === 'fruit' && f.ripe >= 1).length;
      else n++;
    }
    return n;
  }
}


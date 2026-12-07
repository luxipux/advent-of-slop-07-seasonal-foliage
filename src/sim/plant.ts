// One plant: a little procedural structure (stem segments, leaves, flowers, fruit) and its physiology.
import { CROPS, CULTIVARS, type Cultivar, type CropSpec } from './crops.ts';
import type { Env } from './climate.ts';
import { approach, clamp, smoothstep } from './math.ts';
import { deficiency, NUTRIENTS, nut4, type Nut4 } from './nutrients.ts';
import type { Rng } from './rng.ts';

export interface Seg {
  parent: number;
  /** Angle relative to the parent segment, radians. */
  bend: number;
  /** Angle from vertical when the segment was made (for the height budget). */
  abs: number;
  len: number;
  targetLen: number;
  /** Still a growing tip. */
  tip: boolean;
  /** Branch order: 0 main stem, 1 first fork, … */
  order: number;
  branchNodes: number;
  height: number;
}

export interface Leaf {
  id: number;
  seg: number;
  side: number;
  /** Angle away from the stem, radians. */
  angle: number;
  /** 0 = flat in view; up to 1 = turned towards the viewer (foreshortened). */
  turn: number;
  size: number;
  targetSize: number;
  age: number;
  /** Chlorophyll, 0 to 1. Seasonal and age yellowing. */
  chl: number;
  /** Anthocyanin, 0 to 1: red and purple tints. */
  anth: number;
  /** Deficiency symptoms on this leaf, 0 to 1. */
  sym: Nut4;
  salt: number;
  chill: number;
  dead: number;
  /** Random number for drawing variety. */
  shape: number;
  cot: boolean;
  falling: boolean;
}

export type FruitStage = 'flower' | 'fruit' | 'spike';

export interface Fruit {
  id: number;
  seg: number;
  side: number;
  stage: FruitStage;
  age: number;
  size: number;
  ripe: number;
  /** Stress the fruit has seen while growing (drives capsaicin). */
  heat: number;
  shu: number;
  tilt: number;
  /** Position within a tomato truss. */
  off: number;
}

export interface Plant {
  id: number;
  slot: number;
  cultivar: Cultivar;
  spec: CropSpec;
  age: number;
  carbon: number;
  nodes: number;
  crownAt: number;
  segs: Seg[];
  leaves: Leaf[];
  fruits: Fruit[];
  /** Nutrient status of the tissue, about 0 to 1.15. */
  status: Nut4;
  water: number;
  dormancy: number;
  wasDormant: boolean;
  autumn: number;
  salt: number;
  stress: number;
  bolt: number;
  maxHeight: number;
  nextId: number;
  /** Instantaneous growth rate, 0 to about 1. */
  growth: number;
  /** Plant age at the last pick (basil). */
  pickedAt: number;
  dead: boolean;
  seed: number;
}

export interface PlantOut {
  dropped: number;
  fruitSet: number;
  overwintered: boolean;
}

export const tempFactor = (s: CropSpec, t: number): number => {
  if (t <= s.tMin || t >= s.tMax) return 0;
  return t < s.tOpt ? Math.pow((t - s.tMin) / (s.tOpt - s.tMin), 0.8) : (s.tMax - t) / (s.tMax - s.tOpt);
};

/**
 * A fruit counts as ripe, and can be picked, once it has its full colour. Past this point it only
 * goes on maturing on the plant.
 */
export const RIPE = 0.8;
export const isRipe = (f: Fruit): boolean => f.stage === 'fruit' && f.ripe >= RIPE;

/** Pepper and tomato flowers only set fruit in a band of temperatures. */
export const fruitSetFactor = (t: number): number => smoothstep(12.5, 17, t) * (1 - smoothstep(30, 35, t));

export function createPlant(cultivarId: string, slot: number, maxHeight: number, id: number, rng: Rng): Plant {
  const cultivar = CULTIVARS[cultivarId];
  if (cultivar === undefined) throw new Error(`Unknown cultivar ${cultivarId}`);
  const spec = CROPS[cultivar.crop];
  const rootLen = spec.kind === 'lettuce' ? 0.6 : spec.internode * 0.8;
  const p: Plant = {
    id, slot, cultivar, spec,
    age: 0, carbon: 0, nodes: 0, crownAt: rng.int(6, 8),
    segs: [{ parent: -1, bend: 0, abs: 0, len: 0.3, targetLen: rootLen, tip: true, order: 0, branchNodes: 0, height: rootLen }],
    leaves: [], fruits: [],
    status: nut4(1), water: 1, dormancy: 0, wasDormant: false, autumn: 0, salt: 0, stress: 0, bolt: 0,
    maxHeight, nextId: 1, growth: 0, pickedAt: 0, dead: false, seed: rng.int(0, 1e9),
  };
  for (const side of [-1, 1]) {
    const leaf = makeLeaf(p, 0, side, 1.25, 0, spec.kind === 'lettuce' ? 0.22 : 0.2, 0.5, 1, rng);
    leaf.cot = spec.kind !== 'lettuce';
    p.leaves.push(leaf);
  }
  return p;
}

function makeLeaf(p: Plant, seg: number, side: number, angle: number, turn: number, sizeScale: number, dli: number, blueness: number, rng: Rng): Leaf {
  // Shade leaves grow bigger and thinner; blue light makes them smaller and thicker.
  const shade = 1 + 0.22 * (1 - clamp(dli)) - 0.14 * blueness;
  return {
    id: p.nextId++, seg, side, angle, turn,
    size: 0.4, targetSize: p.spec.leafSize * sizeScale * shade * rng.range(0.86, 1.12),
    age: 0, chl: 0.92, anth: p.cultivar.leafAnth * 0.4, sym: nut4(0), salt: 0, chill: 0, dead: 0,
    shape: rng.next(), cot: false, falling: false,
  };
}

function addLeaf(p: Plant, seg: number, side: number, angle: number, sizeScale: number, env: Env, rng: Rng, turn = 0): void {
  p.leaves.push(makeLeaf(p, seg, side, angle, turn, sizeScale, env.dli, env.blueness, rng));
}

function addFlower(p: Plant, seg: number, side: number, rng: Rng, off = 0, stage: FruitStage = 'flower'): void {
  p.fruits.push({ id: p.nextId++, seg, side, stage, age: 0, size: 0, ripe: 0, heat: p.stress, shu: 0, tilt: rng.range(-0.35, 0.35), off });
}

/** Adds a stem segment if it still fits under the light. Returns its index or -1. */
function newSeg(p: Plant, parent: number, bend: number, lenScale: number, env: Env, rng: Rng, order: number, branchNodes: number): number {
  const par = p.segs[parent];
  if (par === undefined) return -1;
  const abs = par.abs + bend;
  // Red light and dim light stretch the stems (shade avoidance); blue keeps them compact.
  const stretch = 1 + 0.4 * env.redness - 0.3 * env.blueness + 0.45 * (1 - clamp(env.dli));
  const targetLen = p.spec.internode * lenScale * stretch * rng.range(0.85, 1.15);
  const height = par.height + targetLen * Math.cos(abs);
  if (height > p.maxHeight) return -1;
  p.segs.push({ parent, bend, abs, len: 0.2, targetLen, tip: true, order, branchNodes, height });
  return p.segs.length - 1;
}

function pickTip(p: Plant): number {
  let best = -1;
  let bestH = Infinity;
  p.segs.forEach((s, i) => {
    if (s.tip && s.height < bestH) {
      bestH = s.height;
      best = i;
    }
  });
  return best;
}

/** An axillary bud breaks: a new leaf somewhere on the upper part of the plant. */
function releaf(p: Plant, env: Env, rng: Rng): boolean {
  if (p.leaves.length >= p.spec.maxLeaves || p.segs.length < 3 || p.spec.kind === 'lettuce') return false;
  const i = rng.int(Math.floor(p.segs.length / 3), p.segs.length - 1);
  const seg = p.segs[i];
  if (seg === undefined) return false;
  const side = rng.chance(0.5) ? 1 : -1;
  if (p.spec.kind === 'basil') {
    addLeaf(p, i, -1, 0.95, 0.7, env, rng);
    addLeaf(p, i, 1, 0.95, 0.7, env, rng);
  } else {
    addLeaf(p, i, side, rng.range(0.8, 1.3), 0.78, env, rng);
  }
  if (p.spec.kind === 'pepper' && seg.order >= 1 && p.dormancy < 0.3 && rng.chance(0.4)) addFlower(p, i, -side, rng);
  return true;
}

function addNode(p: Plant, env: Env, rng: Rng): boolean {
  const s = p.spec;
  switch (s.kind) {
    case 'pepper': {
      // After a winter the bare plant flushes many buds at once from its stored reserves.
      if (p.leaves.length < p.segs.length * 0.6 && p.segs.length > 12) {
        let made = false;
        for (let i = 0; i < 4; i++) made = releaf(p, env, rng) || made;
        return made;
      }
      const tip = pickTip(p);
      const t = p.segs[tip];
      if (t === undefined || p.segs.length >= s.maxSegs - 1) return releaf(p, env, rng);
      p.nodes++;
      const repro = p.dormancy < 0.3;
      // Chillies fork at the "crown" and keep forking in twos, a flower in every fork.
      const fork = (t.order === 0 && p.nodes >= p.crownAt) || (t.order >= 1 && t.branchNodes >= 1 + t.order && t.order < 4);
      if (fork) {
        const three = t.order === 0 && rng.chance(0.35);
        const bends = three ? [-0.55, 0, 0.55] : t.order === 0 ? [-0.45, 0.45] : [-0.34, 0.34];
        for (const b of bends) {
          const c = newSeg(p, tip, b + rng.range(-0.08, 0.08), t.order === 0 ? 0.95 : 0.85, env, rng, t.order + 1, 0);
          if (c >= 0) addLeaf(p, c, b < 0 ? -1 : 1, rng.range(0.9, 1.25), 0.88, env, rng);
        }
        if (repro) addFlower(p, tip, rng.chance(0.5) ? 1 : -1, rng);
        t.tip = false;
        return true;
      }
      const side = p.nodes % 2 === 0 ? 1 : -1;
      const lean = t.order === 0 ? rng.range(-0.07, 0.07) : -Math.sign(t.abs) * 0.07 + rng.range(-0.1, 0.1);
      const c = newSeg(p, tip, lean, t.order === 0 ? 1 : 0.8, env, rng, t.order, t.branchNodes + 1);
      t.tip = false;
      if (c < 0) return true; // reached the LED bar: the grower pinches the tip
      addLeaf(p, c, side, rng.range(0.85, 1.25), t.order === 0 ? 1 : 0.86, env, rng);
      // Chilli nodes often carry a second, smaller leaf.
      if (t.order >= 1 && rng.chance(0.6)) addLeaf(p, c, -side, rng.range(0.7, 1.1), 0.7, env, rng);
      if (t.order >= 1 && repro && rng.chance(0.55)) addFlower(p, c, -side, rng);
      return true;
    }
    case 'tomato': {
      const tip = pickTip(p);
      const t = p.segs[tip];
      if (t === undefined || p.segs.length >= s.maxSegs) return releaf(p, env, rng);
      p.nodes++;
      const side = p.nodes % 2 === 0 ? 1 : -1;
      const c = newSeg(p, tip, rng.range(-0.1, 0.1) - Math.sign(t.abs) * 0.05, t.order === 0 ? 1 : 0.85, env, rng, t.order, t.branchNodes + 1);
      t.tip = false;
      if (c < 0) return true;
      addLeaf(p, c, side, rng.range(0.85, 1.1), t.order === 0 ? 1 : 0.8, env, rng);
      const n = t.branchNodes + 1;
      if (t.order === 0 && n === 3) {
        // One side shoot, as a dwarf determinate tomato makes.
        newSeg(p, c, -side * 0.6, 0.9, env, rng, 1, 0);
      }
      const truss = t.order === 0 ? n >= 5 && (n - 5) % 3 === 0 : n >= 3 && n % 2 === 1;
      if (truss && p.dormancy < 0.3) {
        const count = rng.int(4, 6);
        for (let i = 0; i < count; i++) addFlower(p, c, -side, rng, i);
      }
      // Determinate: the main stem ends in a truss.
      const last = p.segs[c];
      if (last !== undefined && ((t.order === 0 && n >= 11) || (t.order >= 1 && n >= 6))) last.tip = false;
      return true;
    }
    case 'basil': {
      const tip = pickTip(p);
      const t = p.segs[tip];
      if (t === undefined || p.segs.length >= s.maxSegs) return releaf(p, env, rng);
      p.nodes++;
      // Long days make basil bolt into a white flower spike.
      if (env.photoperiod >= 13.5 && p.age > 26 && t.branchNodes >= 3 && rng.chance(0.3)) {
        addFlower(p, tip, 1, rng, 0, 'spike');
        t.tip = false;
        return true;
      }
      if (t.order === 0 && t.branchNodes >= 5) {
        for (const b of [-0.5, 0.5]) {
          const c = newSeg(p, tip, b, 0.9, env, rng, 1, 0);
          if (c >= 0) addLeaf(p, c, b < 0 ? -1 : 1, 0.95, 0.85, env, rng);
        }
        t.tip = false;
        return true;
      }
      const c = newSeg(p, tip, rng.range(-0.08, 0.08) - Math.sign(t.abs) * 0.06, 1, env, rng, t.order, t.branchNodes + 1);
      t.tip = false;
      if (c < 0 || (t.order >= 1 && t.branchNodes >= 6)) return true;
      // Opposite, decussate leaves: every other pair faces the viewer.
      const turn = p.nodes % 2 === 0 ? 0 : 0.65;
      addLeaf(p, c, -1, 0.95, 1, env, rng, turn);
      addLeaf(p, c, 1, 0.95, 1, env, rng, turn);
      return true;
    }
    case 'lettuce': {
      if (p.bolt > 0.35) {
        // Bolting: the head stretches into a flowering stalk.
        const tip = pickTip(p);
        const t = p.segs[tip];
        if (t === undefined) return false;
        const c = newSeg(p, tip, rng.range(-0.1, 0.1), 2.2, env, rng, 0, t.branchNodes + 1);
        t.tip = false;
        if (c < 0 || p.segs.length >= s.maxSegs) {
          if (!p.fruits.some((f) => f.stage === 'spike')) addFlower(p, c < 0 ? tip : c, 1, rng, 0, 'spike');
          const last = p.segs[c];
          if (last !== undefined) last.tip = false;
          return c >= 0;
        }
        addLeaf(p, c, p.nodes++ % 2 === 0 ? 1 : -1, 0.7, 0.35, env, rng);
        return true;
      }
      if (p.leaves.length >= s.maxLeaves) return false;
      const k = p.nodes++;
      addLeaf(p, 0, k % 2 === 0 ? 1 : -1, 0, 0.3 + 0.7 * smoothstep(0, 9, k), env, rng);
      return true;
    }
  }
}

/** Advances one plant by env.dtDays. */
export function stepPlant(p: Plant, env: Env, avail: Nut4, ec: number, pump: boolean, rng: Rng, out: PlantOut): void {
  const dt = env.dtDays;
  const s = p.spec;
  const T = env.temp;
  p.age += dt;

  // NFT roots sit in a thin film: without the pump they dry within hours.
  p.water = pump ? approach(p.water, 1, dt, 0.04) : Math.max(0, p.water - dt / 0.45);
  const waterStress = 1 - p.water;

  const slow = 1 + 2 * p.dormancy;
  for (const n of NUTRIENTS) p.status[n] = approach(p.status[n], Math.min(avail[n], 1.15), dt, 2.2 * slow);
  const def: Nut4 = { n: deficiency(p.status.n), k: deficiency(p.status.k), mg: deficiency(p.status.mg), fe: deficiency(p.status.fe) };
  p.salt = approach(p.salt, clamp((ec - s.ecMax) / 1.2), dt, 1.2);

  const tf = tempFactor(s, T);

  // Chillies are perennials: cold, short, dim days send them into dormancy, as when overwintered indoors.
  if (s.perennial) {
    const target = clamp((15.5 - T) / 5) * (0.55 + 0.45 * clamp((11.5 - env.photoperiod) / 4));
    p.dormancy = approach(p.dormancy, target, dt, target > p.dormancy ? 3 : 2.5);
    if (p.dormancy > 0.65) p.wasDormant = true;
    if (p.wasDormant && p.dormancy < 0.1 && p.growth > 0.2) {
      p.wasDormant = false;
      out.overwintered = true;
    }
  }
  const autumnDrive = (0.5 * clamp((12.5 - env.photoperiod) / 3.5) + 0.5 * clamp((17 - T) / 7)) * s.autumnSens;
  p.autumn = approach(p.autumn, autumnDrive, dt, 3);

  // Lettuce bolts in long, hot days.
  if (s.kind === 'lettuce' && env.photoperiod >= 14 && T >= 23 && p.age > 20) p.bolt += dt * 0.12;

  const light = env.lightOn ? Math.pow(env.ppfd, 0.75) : 0;
  const nutFactor = 1 - 0.75 * Math.max(def.n, def.k * 0.6, def.mg * 0.5, def.fe * 0.6);
  const growth = light * tf * nutFactor * (1 - waterStress) * (1 - 0.95 * p.dormancy) * (1 - 0.6 * p.salt);
  p.growth = growth;
  p.carbon = Math.min(p.carbon + growth * dt, 3);
  const stressNow = clamp(waterStress * 0.8 + clamp((T - 28) / 8) * 0.8 + clamp(env.dli) * 0.25 + def.n * 0.3 + p.salt * 0.4);
  p.stress = approach(p.stress, stressNow, dt, 4);

  for (let guard = 0; guard < 3 && p.carbon > s.nodeCost; guard++) {
    if (!addNode(p, env, rng)) break;
    p.carbon -= s.nodeCost;
  }

  for (const seg of p.segs) {
    if (seg.len < seg.targetLen) seg.len = Math.min(seg.targetLen, seg.len + (seg.targetLen - seg.len) * clamp((0.04 + 0.9 * growth) * dt * 1.6));
  }

  // Leaves.
  const count = p.leaves.length;
  const cold = clamp((15 - T) / 8);
  const leafAnth = p.cultivar.leafAnth;
  for (let i = 0; i < count; i++) {
    const leaf = p.leaves[i];
    if (leaf === undefined) continue;
    const old = count > 1 ? 1 - i / (count - 1) : 0; // 1 for the oldest leaf
    leaf.age += dt;
    if (leaf.size < leaf.targetSize) leaf.size += (leaf.targetSize - leaf.size) * clamp((0.03 + 0.6 * growth) * dt * 1.4);

    const lifeFade = smoothstep(s.leafLife * 0.8, s.leafLife * 1.3, leaf.age) + (leaf.cot ? smoothstep(14, 24, leaf.age) : 0);
    const chlTarget = clamp(1 - p.autumn * (0.55 + 0.8 * old) - p.dormancy * 0.6 * (0.4 + old) - lifeFade);
    leaf.chl = approach(leaf.chl, chlTarget, dt, chlTarget < leaf.chl ? 2.4 : 7);
    // Cold plus light makes anthocyanin (red and purple), more so under blue light.
    const anthTarget = clamp(leafAnth * (0.55 + 0.45 * clamp(env.dli)) + (cold * 0.55 * (0.4 + 0.6 * env.blueness) * (0.3 + 0.7 * clamp(env.dli)) + p.autumn * 0.6 * old * old) * s.autumnSens);
    leaf.anth = approach(leaf.anth, anthTarget, dt, 4);

    // Mobile nutrients (N, Mg, K) are moved out of old leaves first; iron is immobile, so the youngest leaves show it.
    const mobileW = smoothstep(0.3, 0.95, old);
    const youngW = 1 - smoothstep(0.05, 0.5, old);
    const act = 1 - 0.7 * p.dormancy;
    leaf.sym.n = symptom(leaf.sym.n, def.n * mobileW * 1.2, dt, act, 0.2);
    leaf.sym.mg = symptom(leaf.sym.mg, def.mg * mobileW, dt, act, 0.16);
    leaf.sym.fe = symptom(leaf.sym.fe, def.fe * youngW * 1.1, dt, act, 0.26);
    // Potassium scorch is dead tissue: it never greens up again.
    leaf.sym.k = symptom(leaf.sym.k, def.k * mobileW * 0.85, dt, act, 0);
    leaf.salt = symptom(leaf.salt, p.salt * (1 - smoothstep(0.4, 1, old)), dt, act, 0);
    if (T < s.chillTemp) leaf.chill = Math.min(1, leaf.chill + clamp((s.chillTemp - T) / 4) * 0.7 * (0.5 + 0.5 * (1 - old)) * dt);

    const deadDrive =
      (leaf.sym.n > 0.92 ? 0.3 : 0) + (leaf.sym.k > 0.8 ? 0.25 : 0) + (leaf.chill > 0.6 ? 0.7 : 0) +
      (leaf.salt > 0.85 ? 0.25 : 0) + (p.water < 0.12 ? 0.8 : 0) + (leaf.chl < 0.06 ? 0.25 : 0);
    leaf.dead = Math.min(1, leaf.dead + deadDrive * dt);

    let drop = 0;
    if (leaf.chl < 0.35) drop += (0.35 - leaf.chl) * 1.6;
    drop += p.dormancy * p.dormancy * 0.6 * (0.3 + old);
    if (leaf.dead > 0.6) drop += 0.6;
    if (leaf.sym.n > 0.85) drop += 0.25;
    if (s.kind === 'lettuce' && leaf.dead < 0.5) drop *= 0.08;
    if (drop > 0 && rng.next() < drop * dt) {
      leaf.falling = true;
      out.dropped++;
    }
  }

  // Flowers and fruit.
  let load = 0;
  for (const f of p.fruits) if (f.stage === 'fruit') load++;
  for (let i = p.fruits.length - 1; i >= 0; i--) {
    const f = p.fruits[i];
    if (f === undefined) continue;
    f.age += dt;
    if (f.stage === 'flower') {
      if (f.age > 2.5) {
        const setP = fruitSetFactor(T) * (1 - waterStress) * nutFactor * clamp(1 - (load - 10) / 6) * (0.45 + 0.55 * clamp(env.dli)) * (1 - p.dormancy);
        if (rng.next() < setP) {
          f.stage = 'fruit';
          f.age = 0;
          f.heat = p.stress;
          load++;
          out.fruitSet++;
        } else {
          p.fruits.splice(i, 1);
        }
      }
    } else if (f.stage === 'fruit') {
      if (f.size < 1) {
        const g = (0.012 + 0.24 * growth) * dt;
        f.size = Math.min(1, f.size + g * (1.08 - f.size) * 1.5);
        p.carbon = Math.max(0, p.carbon - g * 0.12);
      }
      f.heat = approach(f.heat, p.stress, dt, 5);
      if (f.size > 0.8 && f.ripe < 1) f.ripe = Math.min(1, f.ripe + 0.085 * (0.3 + 0.7 * tf) * dt);
      if (f.ripe >= RIPE && f.shu === 0 && p.cultivar.shu > 0) {
        // Heat is fixed as the pod colours up. Mild stress, warmth and strong light push capsaicin up.
        f.shu = Math.round(p.cultivar.shu * (0.7 + 0.9 * f.heat) * rng.range(0.9, 1.1));
      }
    }
  }

  if (!s.perennial && p.age > 12 && p.leaves.every((l) => l.falling || l.dead > 0.9)) p.dead = true;
}

function symptom(v: number, drive: number, dt: number, act: number, recovery: number): number {
  if (drive > 0.02) return Math.min(1, v + drive * 0.5 * act * dt);
  // Strongly yellowed tissue does not green up again; milder chlorosis does, slowly.
  if (v > 0 && v < 0.85) return Math.max(0, v - recovery * dt);
  return v;
}

export type Diagnosis = 'n' | 'mg' | 'fe' | 'k' | 'salt' | 'chill' | 'autumn' | 'healthy';

/** The real cause behind how a leaf looks: the answer of the diagnosis game. */
export function leafCause(leaf: Leaf): Diagnosis {
  const candidates: [Diagnosis, number][] = [
    ['n', leaf.sym.n],
    ['mg', leaf.sym.mg],
    ['fe', leaf.sym.fe],
    ['k', leaf.sym.k],
    ['salt', leaf.salt],
    ['chill', leaf.chill * 1.2],
    ['autumn', (1 - leaf.chl) * 0.85],
  ];
  let best: Diagnosis = 'healthy';
  let value = 0.22;
  for (const [d, v] of candidates) {
    if (v > value) {
      value = v;
      best = d;
    }
  }
  return best;
}

/** Ready to pick: lettuce with a full head, basil with plenty of leaves. */
export function isHarvestable(p: Plant): boolean {
  if (p.spec.kind === 'lettuce') return (p.leaves.length >= 14 && p.age > 18) || p.bolt > 0.35;
  if (p.spec.kind === 'basil') return p.age - p.pickedAt > 6 && p.leaves.filter((l) => l.size > l.targetSize * 0.7).length >= 12;
  return p.fruits.some(isRipe);
}

export function snapshotLeaf(leaf: Leaf): Leaf {
  return { ...leaf, sym: { ...leaf.sym } };
}

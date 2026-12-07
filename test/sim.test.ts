// Headless tests of the simulation: `pnpm test` (Node's own test runner, types stripped by Node).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leafCause, newParticles, Rng, spawnLeaf, stepParticles, STEP_DAYS, SURFACES, World, type Plant } from '../src/sim/index.ts';

const days = (w: World, d: number): void => {
  const n = Math.round(d / STEP_DAYS);
  for (let i = 0; i < n; i++) w.step();
};

const world = (seed = 11): World => {
  const w = new World(seed);
  w.controls.incidents = false;
  w.prewarm(24);
  return w;
};

const peppers = (w: World): Plant[] => w.plants.filter((p): p is Plant => p !== null && p.spec.kind === 'pepper');

const fingerprint = (w: World): string =>
  JSON.stringify({ plants: w.plants, sol: w.solution, t: w.time, falling: w.particles.falling.length });

test('same seed and inputs give the same greenhouse', () => {
  const run = (seed: number): string => {
    const w = new World(seed);
    w.prewarm(5);
    w.applyPreset('summer');
    for (let i = 0; i < 2000; i++) {
      w.step();
      if (i % 3 === 0) w.stepParticles();
    }
    return fingerprint(w);
  };
  assert.equal(run(3), run(3));
  assert.notEqual(run(3), run(4));
});

test('particle steps never change how the plants grow', () => {
  const a = world(5);
  const b = world(5);
  for (let i = 0; i < 1500; i++) {
    a.step();
    b.step();
    for (let k = 0; k < (i % 7); k++) b.stepParticles();
  }
  assert.equal(JSON.stringify(a.plants), JSON.stringify(b.plants));
});

test('summer: chillies flower, set fruit, ripen and are hot', () => {
  const w = world();
  w.applyPreset('summer');
  days(w, 25);
  const ripe = peppers(w).flatMap((p) => p.fruits.filter((f) => f.stage === 'fruit' && f.ripe >= 1));
  assert.ok(ripe.length >= 4, `ripe chillies: ${ripe.length}`);
  const h = w.harvest();
  assert.ok(h.peppers >= 4);
  assert.ok(h.hottestShu > 30000, `hottest ${h.hottestShu}`);
  assert.equal(w.stats.peppers, h.peppers);
});

test('autumn colours, winter leaf drop and dormancy, spring regrowth', () => {
  const w = world();
  w.applyPreset('summer');
  days(w, 6);
  const leavesSummer = peppers(w).reduce((s, p) => s + p.leaves.length, 0);
  w.applyPreset('autumn');
  days(w, 6);
  const chl = peppers(w).flatMap((p) => p.leaves.map((l) => l.chl));
  const yellow = chl.filter((c) => c < 0.7).length / chl.length;
  assert.ok(yellow > 0.3, `share of yellowing pepper leaves in autumn: ${yellow.toFixed(2)}`);
  w.applyPreset('winter');
  days(w, 12);
  for (const p of peppers(w)) assert.ok(p.dormancy > 0.6, `dormancy ${p.dormancy}`);
  const leavesWinter = peppers(w).reduce((s, p) => s + p.leaves.length, 0);
  assert.ok(leavesWinter < leavesSummer * 0.3, `leaves ${leavesSummer} -> ${leavesWinter}`);
  assert.ok(w.stats.fallen > 50);
  w.applyPreset('summer');
  days(w, 12);
  assert.ok(w.stats.overwintered >= 1);
  const leavesSpring = peppers(w).reduce((s, p) => s + p.leaves.length, 0);
  assert.ok(leavesSpring > leavesWinter * 2, `regrowth ${leavesWinter} -> ${leavesSpring}`);
});

test('high pH locks out iron: young leaves go pale, and recover after the fix', () => {
  const w = world();
  w.applyPreset('summer');
  w.controls.phTarget = 7.5;
  days(w, 9);
  for (const p of peppers(w)) {
    const young = p.leaves.at(-1);
    const old = p.leaves[0];
    assert.ok(young && old);
    assert.ok(young.sym.fe > old.sym.fe, 'iron shows on the young leaves');
  }
  const p0 = peppers(w)[0];
  const youngest = p0?.leaves.at(-2);
  assert.ok(youngest);
  assert.equal(leafCause(youngest), 'fe');
  assert.equal(w.diagnose(p0!.slot, youngest.id, 'fe').correct, true);
  assert.equal(w.stats.diagCorrect, 1);
  w.controls.phTarget = 5.8;
  w.dose('fe');
  days(w, 10);
  for (const p of peppers(w)) {
    assert.ok(p.status.fe > 0.85, `iron status ${p.status.fe}`);
    const fresh = p.leaves.filter((l) => l.age < 3);
    for (const l of fresh) assert.ok(l.sym.fe < 0.1, 'new leaves come out green');
  }
});

test('missing magnesium shows between the veins of old leaves first', () => {
  const w = world();
  w.applyPreset('summer');
  for (let d = 0; d < 9; d++) {
    w.solution.ratio.mg = 0;
    days(w, 1);
  }
  for (const p of peppers(w)) {
    const old = p.leaves[0];
    const young = p.leaves.at(-1);
    assert.ok(old && young);
    assert.ok(old.sym.mg > 0.3 && old.sym.mg > young.sym.mg, `old ${old.sym.mg} young ${young.sym.mg}`);
  }
  const old = peppers(w)[0]?.leaves[0];
  assert.ok(old);
  assert.equal(leafCause(old), 'mg');
  assert.equal(w.diagnose(peppers(w)[0]!.slot, old.id, 'k').correct, false);
});

test('a weak solution (low EC) starves the old leaves of nitrogen', () => {
  const w = world();
  w.applyPreset('summer');
  w.controls.ecTarget = 0.8;
  days(w, 10);
  const causes = peppers(w).map((p) => leafCause(p.leaves.find((l) => !l.cot)!));
  assert.ok(causes.filter((c) => c === 'n').length >= 3, causes.join(','));
});

test('too much EC burns leaves; cold damages basil', () => {
  const w = world();
  w.controls.ecTarget = 4.2;
  days(w, 8);
  const burnt = w.plants.flatMap((p) => p?.leaves ?? []).filter((l) => leafCause(l) === 'salt');
  assert.ok(burnt.length > 5, `salt-burnt leaves ${burnt.length}`);
  const c = new World(2);
  c.controls.incidents = false;
  c.prewarm(20);
  c.controls.temp = 5;
  days(c, 2);
  const basil = c.plants.filter((p) => p?.spec.kind === 'basil').flatMap((p) => p?.leaves ?? []);
  assert.ok(basil.some((l) => leafCause(l) === 'chill'));
});

test('falling leaves flutter down and come to rest', () => {
  const w = world();
  const leaf = w.plants[0]!.leaves[0]!;
  const ps = newParticles();
  const rng = new Rng(1);
  spawnLeaf(ps, leaf, 'pepper', 160, 40, 0, rng);
  let maxSwing = 0;
  for (let i = 0; i < 60 * 3; i++) {
    stepParticles(ps, rng);
    const f = ps.falling[0];
    if (f && !f.resting) maxSwing = Math.max(maxSwing, Math.abs(f.vx));
  }
  const f = ps.falling[0];
  assert.ok(f, 'still there');
  assert.ok(f.resting, 'landed');
  assert.equal(f.y, SURFACES[0]?.y, 'on the top channel');
  assert.ok(maxSwing > 5, 'swings from side to side');
  for (let i = 0; i < 60 * 30; i++) stepParticles(ps, rng);
  assert.ok(ps.falling.length === 0 && ps.litter.length <= 1);
});

test('the gremlin strikes now and then', () => {
  const w = new World(9);
  w.prewarm(2);
  w.controls.incidents = true;
  days(w, 20);
  assert.ok(w.drainEvents().some((e) => e.type === 'incident'));
});

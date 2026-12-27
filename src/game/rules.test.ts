import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS } from './catalog';
import {
  applyBalancerChemical,
  applySurfaceCleanDelta,
  computeCleanPower,
  computeCleanStats,
  createDefaultSave,
  createInitialPoolSnapshot,
  getAchievementProgress,
  getRepairCost,
  getUpgradeCost,
  getXpProgress,
  sanitizeRoomCode,
  seedFromRoomCode,
  stepWaterSimulation,
} from './rules';

test('sanitizeRoomCode cleans invalid characters and uppercases', () => {
  assert.equal(sanitizeRoomCode('havuz 42!!'), 'HAVUZ42');
  assert.equal(sanitizeRoomCode(''), 'HAVUZ-101');
  assert.equal(sanitizeRoomCode('abc-999'), 'ABC-999');
});

test('room codes produce a stable seed for shared multiplayer maps', () => {
  assert.equal(seedFromRoomCode('RST-AB12'), seedFromRoomCode('RST-AB12'));
  assert.notEqual(seedFromRoomCode('RST-AB12'), seedFromRoomCode('RST-CD34'));
  const a = createInitialPoolSnapshot('RST-AB12', 'backyard', seedFromRoomCode('RST-AB12'));
  const b = createInitialPoolSnapshot('RST-AB12', 'backyard', seedFromRoomCode('RST-AB12'));
  assert.deepEqual(a.debris.map((item) => [item.x, item.z]), b.debris.map((item) => [item.x, item.z]));
});

test('createInitialPoolSnapshot builds deterministic dirty pool state', () => {
  const a = createInitialPoolSnapshot('HAVUZ-1', 'backyard', 12345);
  const b = createInitialPoolSnapshot('HAVUZ-1', 'backyard', 12345);
  assert.equal(a.floorDirt.length, a.gridW * a.gridH);
  assert.deepEqual(a.floorDirt, b.floorDirt);
  assert.ok(a.debris.length > 0);
  assert.ok(a.lostItems.length > 0);
  const stats = computeCleanStats(a);
  assert.ok(stats.surfacePct < 55, 'initial pool must start visibly dirty');
  assert.equal(stats.readyToFinish, false);
});

test('computeCleanPower rewards matching tool/chemical and foam softening', () => {
  const algaeBrush = computeCleanPower({
    toolId: 'brush',
    toolLevel: 1,
    durability: 100,
    dirtType: 'algae',
    chemicalId: 'none',
    hasChemicalStock: false,
    foamLevel: 0,
    prestige: 0,
  });
  const algaeWithFoam = computeCleanPower({
    toolId: 'brush',
    toolLevel: 1,
    durability: 100,
    dirtType: 'algae',
    chemicalId: 'none',
    hasChemicalStock: false,
    foamLevel: 1,
    prestige: 0,
  });
  assert.ok(algaeWithFoam > algaeBrush * 1.5, 'active foam should boost cleaning speed');

  const oilRightChem = computeCleanPower({
    toolId: 'chemical',
    toolLevel: 1,
    durability: 100,
    dirtType: 'oil',
    chemicalId: 'degreaser',
    hasChemicalStock: true,
    foamLevel: 0,
    prestige: 0,
  });
  const oilWrongChem = computeCleanPower({
    toolId: 'chemical',
    toolLevel: 1,
    durability: 100,
    dirtType: 'oil',
    chemicalId: 'descaler',
    hasChemicalStock: true,
    foamLevel: 0,
    prestige: 0,
  });
  assert.ok(oilRightChem > oilWrongChem * 2.5, 'matching chemical should dramatically outperform wrong chemical');
});

test('applySurfaceCleanDelta reduces dirt and becomes idempotent when clean', () => {
  const dirt = [1, 1, 1, 1];
  const types = [0, 0, 0, 0];
  const foam = [0, 0, 0, 0];

  const first = applySurfaceCleanDelta(
    dirt,
    types,
    foam,
    2,
    2,
    0.5,
    0.5,
    1.5,
    0.8,
    'clean',
    'pressure',
    2,
    100,
    'none',
    false,
    0,
  );
  assert.ok(first.cleanedDelta > 0);
  assert.ok(dirt.every((v) => v === 0));

  const second = applySurfaceCleanDelta(
    dirt,
    types,
    foam,
    2,
    2,
    0.5,
    0.5,
    1.5,
    0.8,
    'clean',
    'pressure',
    2,
    100,
    'none',
    false,
    0,
  );
  assert.equal(second.cleanedDelta, 0);
  assert.equal(second.changed.length, 0);
});

test('water drain, refill, and pH balancer transition properly', () => {
  const pool = createInitialPoolSnapshot('T-1', 'backyard', 77);
  pool.water.draining = true;
  const drained = stepWaterSimulation(pool.water, 100, 100, 15);
  assert.equal(drained.level, 0);
  assert.equal(drained.draining, false);

  const balanced = applyBalancerChemical(drained);
  assert.ok(Math.abs(balanced.ph - 7.4) < Math.abs(drained.ph - 7.4));

  const fillingState = { ...balanced, filling: true, filterHealth: 100, pumpHealth: 100 };
  const refilled = stepWaterSimulation(fillingState, 100, 100, 15);
  assert.equal(refilled.level, 1);
  assert.ok(refilled.turbidity < 0.35);
});

test('upgrade and repair costs scale cleanly', () => {
  assert.ok(getUpgradeCost('pressure', 2) > getUpgradeCost('pressure', 1));
  assert.equal(getRepairCost(100, 'brush'), 0);
  assert.ok(getRepairCost(40, 'pressure') > getRepairCost(40, 'brush'));
});

test('getXpProgress and getAchievementProgress compute accurate progression', () => {
  const start = getXpProgress(0);
  assert.equal(start.level, 1);
  assert.equal(start.pct, 0);

  const mid = getXpProgress(90);
  assert.equal(mid.level, 1);
  assert.equal(mid.pct, 50);

  const lvl2 = getXpProgress(180);
  assert.equal(lvl2.level, 2);

  const save = createDefaultSave();
  const ach = ACHIEVEMENTS[0];
  assert.equal(getAchievementProgress(ach, save).complete, false);
  save.totalDebrisCollected = ach.target;
  const done = getAchievementProgress(ach, save);
  assert.equal(done.complete, true);
  assert.equal(done.claimed, false);
});

test('tools enforce distinct physical reach and default appearance is initialized', async () => {
  const { TOOLS, TOOL_ORDER, MAPS } = await import('./catalog');
  for (const id of TOOL_ORDER) {
    assert.ok(TOOLS[id].maxReach >= 2.0 && TOOLS[id].maxReach <= 6.5, `${id} reach should be realistic`);
  }
  assert.ok(TOOLS.sponge.maxReach < TOOLS.pressure.maxReach, 'sponge must require closer reach than pressure washer');
  assert.ok(MAPS.backyard.width >= 18 && MAPS.backyard.length >= 26, 'backyard map should be expanded');
  assert.ok(MAPS.hotel.width >= 26 && MAPS.olympic.length >= 46, 'hotel & olympic maps should be expanded');

  const save = createDefaultSave();
  assert.ok(save.appearance?.shirtColor);
  assert.ok(save.appearance?.skinColor);
  assert.equal(typeof save.appearance?.glasses, 'boolean');
});

test('all debris items float on the surface with generous wall clearance and high density', async () => {
  const { MAPS, MAP_ORDER } = await import('./catalog');
  assert.ok(MAPS.backyard.debrisCount >= 180);
  for (const mapId of MAP_ORDER) {
    const map = MAPS[mapId];
    const snap = createInitialPoolSnapshot('T-WALL', mapId, 999);
    const maxX = map.width * 0.5 - 1.4;
    const maxZ = map.length * 0.5 - 1.4;
    assert.equal(snap.debris.length, map.debrisCount);
    for (const d of snap.debris) {
      assert.equal(d.floating, true, `${mapId} debris ${d.id} must float on water surface`);
      assert.ok(Math.abs(d.x) <= maxX, `${mapId} debris x=${d.x} too close to wall (max ${maxX})`);
      assert.ok(Math.abs(d.z) <= maxZ, `${mapId} debris z=${d.z} too close to wall (max ${maxZ})`);
    }
  }
});

test('non-pool sites (car, camper, house_facade) compute readyToFinish without water requirement', async () => {
  const { MAPS, STORY_CONTRACTS } = await import('./catalog');
  const { isPlasticDebris } = await import('./rules');

  assert.equal(MAPS.car.jobKind, 'car');
  assert.equal(MAPS.camper.jobKind, 'camper');
  assert.equal(MAPS.house_facade.jobKind, 'house_facade');
  assert.ok(STORY_CONTRACTS.length >= 4);

  const carSnap = createInitialPoolSnapshot('CAR-1', 'car', 42);
  carSnap.floorDirt.fill(0);
  carSnap.wallDirt.fill(0);
  for (const d of carSnap.debris) d.collected = true;
  carSnap.water.level = 0;
  carSnap.water.ph = 6.1;
  const st = computeCleanStats(carSnap);
  assert.equal(st.surfacePct, 100);
  assert.equal(st.readyToFinish, true);

  assert.equal(isPlasticDebris('bottle'), true);
  assert.equal(isPlasticDebris('bag'), true);
  assert.equal(isPlasticDebris('leaf'), false);
  assert.equal(isPlasticDebris('twig'), false);
});

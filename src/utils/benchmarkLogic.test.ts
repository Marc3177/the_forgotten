import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMasterP00SpecificationMarkdown,
  calculateEmfLevel,
  CORRIDOR_ANOMALIES,
  type CreatureSimState,
  determineVerdict,
  evaluateEngineBenchmark,
  getZoneLabelAt,
  isPointWalkable,
  resolveCorridorMovement,
  stepCreaturePerception,
} from './benchmarkLogic.ts';
import { INITIAL_BENCHMARK_MEASUREMENTS, type EngineId, type EngineMeasurement } from '../data/projectData.ts';

test('engine benchmark stays pending until all three engines are verified on Moto G62 5G', () => {
  const verdict = determineVerdict(INITIAL_BENCHMARK_MEASUREMENTS);
  assert.equal(verdict.status, 'pending_verification');
  assert.equal(verdict.winnerId, null);
  assert.equal(verdict.evaluations.length, 3);
});

test('engine benchmark picks highest-scoring passing engine once all builds are verified', () => {
  const verified: Record<EngineId, EngineMeasurement> = {
    unity: { ...INITIAL_BENCHMARK_MEASUREMENTS.unity, verifiedOnDevice: true },
    unreal: { ...INITIAL_BENCHMARK_MEASUREMENTS.unreal, verifiedOnDevice: true },
    godot: { ...INITIAL_BENCHMARK_MEASUREMENTS.godot, verifiedOnDevice: true },
  };
  const verdict = determineVerdict(verified);
  assert.equal(verdict.status, 'verified_winner');
  assert.ok(verdict.winnerId === 'unity' || verdict.winnerId === 'godot');
  const unrealEval = evaluateEngineBenchmark(verified.unreal);
  assert.equal(unrealEval.allGatesPassed, false);
});

test('corridor layout keeps 30m corridor and all three room doorways walkable while blocking walls', () => {
  // Spawn point at corridor entrance is walkable
  assert.equal(isPointWalkable(0, -1.5), true);
  // Far end near exit double doors is walkable
  assert.equal(isPointWalkable(0, -29.0), true);
  // Doorways into Room 101, Room 102, Room 103 are open
  assert.equal(isPointWalkable(-2.0, -7.2), true);
  assert.equal(isPointWalkable(-4.0, -7.2), true);
  assert.equal(isPointWalkable(2.0, -15.2), true);
  assert.equal(isPointWalkable(4.0, -15.2), true);
  assert.equal(isPointWalkable(-2.0, -23.2), true);
  assert.equal(isPointWalkable(-4.0, -23.2), true);

  // Solid corridor wall outside doorway is blocked
  assert.equal(isPointWalkable(-2.0, -3.0), false);
  assert.equal(isPointWalkable(2.0, -10.0), false);

  // Wall sliding preserves valid axis movement
  const slid = resolveCorridorMovement(-1.4, -3.0, -2.5, -3.6);
  assert.equal(slid.x, -1.4);
  assert.equal(slid.z, -3.6);

  // Zone labeling matches rooms
  assert.match(getZoneLabelAt(-4.2, -7.2), /Room 101/);
  assert.match(getZoneLabelAt(4.2, -15.2), /Room 102/);
  assert.match(getZoneLabelAt(-4.2, -23.2), /Room 103/);
});

test('EMF detector spikes to level 5 near unscanned anomalies and drops after scan', () => {
  const target = CORRIDOR_ANOMALIES[0];
  const nearBefore = calculateEmfLevel(target.x + 0.5, target.z, 0, -28, new Set());
  assert.equal(nearBefore.level, 5);
  assert.equal(nearBefore.nearestUnscannedId, target.id);

  const nearAfter = calculateEmfLevel(
    target.x + 0.5,
    target.z,
    0,
    -28,
    new Set([target.id]),
  );
  assert.ok(nearAfter.level < 4);
});

test('creature perception escalates to hunt under flashlight + sprint and decays when hiding', () => {
  let creature: CreatureSimState = {
    x: 0,
    z: -14,
    patrolDir: -1,
    mode: 'patrol',
    alertness: 0.1,
    targetX: 0,
    targetZ: -14,
  };

  for (let i = 0; i < 20; i++) {
    creature = stepCreaturePerception(creature, 0, -10, true, true, false, 0.1);
  }
  assert.equal(creature.mode, 'hunt');
  assert.ok(creature.alertness >= 0.72);

  // Player ducks into Room 101, turns flashlight off, and crouches
  for (let i = 0; i < 30; i++) {
    creature = stepCreaturePerception(creature, -4.5, -7.2, false, false, true, 0.1);
  }
  assert.equal(creature.mode, 'patrol');
});

test('master P00 specification markdown includes all mandatory sections and engines', () => {
  const md = buildMasterP00SpecificationMarkdown(INITIAL_BENCHMARK_MEASUREMENTS);
  assert.match(md, /THE_FORGOTTEN — P00 Engine Evaluation Specification/);
  assert.match(md, /Moto G62 5G/);
  assert.match(md, /Unity 6 LTS/);
  assert.match(md, /Unreal Engine 5/);
  assert.match(md, /Godot 4/);
  assert.match(md, /30-Metre Abandoned Hospital Corridor/);
});

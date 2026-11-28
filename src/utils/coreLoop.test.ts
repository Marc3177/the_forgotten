import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_P05_AI_CONFIG } from '../data/p05AiData.ts';
import { BREAKER_SWITCH_NODES } from '../data/p06MissionData.ts';
import {
  DIFFICULTIES,
  canReadEvidence,
  getDifficulty,
  newRunSeed,
  planObjectives,
  relativeBearing,
  requiredToolFor,
  sanityEffects,
  type RunProgress,
} from './coreLoop.ts';
import {
  createInitialDownedTeammate,
  generateSeededContractClues,
  stepDownedRescue,
  stepToolBatteries,
} from './p06Logic.ts';
import { INITIAL_P06_MISSION_CONFIG } from '../data/p06MissionData.ts';
import { evaluateSensoryPerception, stepP05CreatureAi } from './p05Logic.ts';
import type { CreatureSimState } from './benchmarkLogic.ts';

test('difficulties get strictly harsher', () => {
  const [s, n, b] = DIFFICULTIES;
  assert.ok(s.creatureSpeedMult < n.creatureSpeedMult && n.creatureSpeedMult < b.creatureSpeedMult);
  assert.ok(s.batteryCells > n.batteryCells && n.batteryCells > b.batteryCells);
  assert.ok(s.bleedoutSec > n.bleedoutSec && n.bleedoutSec > b.bleedoutSec);
  assert.equal(getDifficulty('nope').id, 'standard');
  assert.equal(getDifficulty('blackout').id, 'blackout');
});

test('evidence needs the matching tool', () => {
  assert.equal(requiredToolFor('Thermal Cold Spot'), 'thermal');
  assert.equal(requiredToolFor('Spectral Residue'), 'nvg');
  assert.ok(canReadEvidence('EMF-5', 'standard'));
  assert.ok(canReadEvidence('EMF-5', 'thermal'));
  assert.ok(canReadEvidence('Thermal Cold Spot', 'thermal'));
  assert.ok(!canReadEvidence('Thermal Cold Spot', 'nvg'));
  assert.ok(!canReadEvidence('Spectral Residue', 'standard'));
});

test('low sanity makes the entity hear more, and broken sanity draws it in', () => {
  assert.deepEqual(sanityEffects(80), { hearingMult: 1, alertnessPerSec: 0 });
  const shaky = sanityEffects(10);
  assert.ok(shaky.hearingMult > 1.3 && shaky.alertnessPerSec === 0);
  assert.ok(sanityEffects(0).alertnessPerSec > 0);
});

test('per-run seeds change the clue layout', () => {
  const layouts = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const clues = generateSeededContractClues(newRunSeed('ASYLUM-4091', i * 7919));
    layouts.add(clues.map((c) => `${c.x},${c.z},${c.evidenceType}`).join('|'));
  }
  assert.ok(layouts.size >= 5, `only ${layouts.size} distinct layouts`);
});

function progress(overrides: Partial<RunProgress> = {}): RunProgress {
  return {
    playerX: 0,
    playerZ: -1.5,
    clues: generateSeededContractClues('TEST'),
    scannedIds: new Set(),
    breakers: BREAKER_SWITCH_NODES,
    flippedBreakers: new Set(),
    rescue: { active: true, rescued: false, lost: false, x: 3.35, z: -14.85, callsign: 'BRAVO-2', bleedoutRemainingSec: 80 },
    exitZ: -28.6,
    ...overrides,
  };
}

test('objectives point to the nearest unfinished task, then the exit', () => {
  const start = planObjectives(progress());
  assert.equal(start.items.find((i) => i.id === 'exit')?.label, 'Exit sealed');
  // From the start, Room 101 (nearest) is the target.
  assert.ok(start.target && start.target.z > -10, JSON.stringify(start.target));

  const clues = generateSeededContractClues('TEST');
  const done = planObjectives(
    progress({
      scannedIds: new Set(clues.map((c) => c.id)),
      flippedBreakers: new Set(BREAKER_SWITCH_NODES.map((b) => b.id)),
      rescue: { ...progress().rescue, rescued: true },
    }),
  );
  assert.equal(done.target?.id, 'exit');
  assert.equal(done.items.find((i) => i.id === 'exit')?.label, 'Reach the exit');
});

test('a teammate about to bleed out takes priority', () => {
  const urgent = planObjectives(progress({ rescue: { ...progress().rescue, bleedoutRemainingSec: 20 } }));
  assert.equal(urgent.target?.id, 'rescue');
});

test('relative bearing: ahead is 0, right is positive, behind is ±π', () => {
  // Yaw 0 looks down -Z.
  assert.ok(Math.abs(relativeBearing(0, 0, 0, 0, -5)) < 1e-9);
  assert.ok(Math.abs(relativeBearing(0, 0, 0, 5, 0) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(Math.abs(relativeBearing(0, 0, 0, 0, 5)) - Math.PI) < 1e-9);
  // Turned left 90° (yaw +π/2), a target at -X is now straight ahead.
  assert.ok(Math.abs(relativeBearing(0, 0, Math.PI / 2, -5, 0)) < 1e-9);
});

test('view cone: the creature cannot see a player standing behind it', () => {
  const opts = { activity: 'walk' as const, flashlightOn: false, isHiding: false, holdingBreath: false, gaspTriggered: false };
  const cone = { facingX: 0, facingZ: -1, halfAngleRad: Math.PI / 3 };
  // Creature at z -10 facing -Z; player 6 m behind it at z -4, same corridor line.
  const behind = evaluateSensoryPerception(0, -10, 0, -4, opts, INITIAL_P05_AI_CONFIG, cone);
  const ahead = evaluateSensoryPerception(0, -10, 0, -16, opts, INITIAL_P05_AI_CONFIG, cone);
  assert.equal(behind.sightChannel, 0);
  assert.ok(ahead.sightChannel > 0);
  // Without a cone (legacy behaviour) it sees all round.
  assert.ok(evaluateSensoryPerception(0, -10, 0, -4, opts, INITIAL_P05_AI_CONFIG).sightChannel > 0);
});

test('difficulty speed and sanity drift reach the creature AI', () => {
  const base: CreatureSimState = { x: 0, z: -15, patrolDir: -1, mode: 'patrol', alertness: 0, targetX: 0, targetZ: -15 };
  const opts = { activity: 'idle' as const, flashlightOn: false, isHiding: true, holdingBreath: false, gaspTriggered: false };
  const slow = stepP05CreatureAi(base, 0, -2, opts, INITIAL_P05_AI_CONFIG, 1);
  const fast = stepP05CreatureAi(base, 0, -2, opts, INITIAL_P05_AI_CONFIG, 1, { speedMult: 1.5 });
  assert.ok(Math.abs(fast.creature.z - base.z) > Math.abs(slow.creature.z - base.z));

  // Broken sanity: standing still and quiet out of sight, it still closes in…
  const quiet = { ...opts, isHiding: false };
  let s = base;
  for (let i = 0; i < 10; i++) {
    s = stepP05CreatureAi(s, 0, -2, quiet, INITIAL_P05_AI_CONFIG, 1, { extraAlertnessPerSec: 0.12 }).creature;
  }
  assert.notEqual(s.mode, 'patrol');

  // …unless the player hides and holds their breath.
  const sheltered = { ...opts, isHiding: true, holdingBreath: true };
  let h = base;
  for (let i = 0; i < 10; i++) {
    h = stepP05CreatureAi(h, 0, -2, sheltered, INITIAL_P05_AI_CONFIG, 1, { extraAlertnessPerSec: 0.12 }).creature;
  }
  assert.equal(h.mode, 'patrol');
});

test('timers and batteries really change at 60 FPS (no per-frame rounding freeze)', () => {
  let downed = { ...createInitialDownedTeammate(INITIAL_P06_MISSION_CONFIG), bleedoutRemainingSec: 90 };
  let batteries = { flashlight: 50, nvg: 50, thermal: 50, emf: 100 };
  for (let i = 0; i < 600; i++) {
    downed = stepDownedRescue(downed, 20, false, INITIAL_P06_MISSION_CONFIG, 1 / 60);
    batteries = stepToolBatteries(batteries, { flashlightOn: false, visionMode: 'standard' }, INITIAL_P06_MISSION_CONFIG, 1 / 60);
  }
  // 10 s of real time at 60 FPS.
  assert.ok(Math.abs(downed.bleedoutRemainingSec - 80) < 0.01, `bleedout ${downed.bleedoutRemainingSec}`);
  assert.ok(batteries.flashlight > 50.5, `flashlight recharge ${batteries.flashlight}`);
  assert.ok(batteries.nvg > 52, `nvg recharge ${batteries.nvg}`);
});

test('the rescue line stays on the checklist after the teammate is saved or lost', () => {
  let saved = createInitialDownedTeammate(INITIAL_P06_MISSION_CONFIG);
  for (let i = 0; i < 400 && !saved.rescued; i++) {
    saved = stepDownedRescue(saved, 0.5, true, INITIAL_P06_MISSION_CONFIG, 1 / 60);
  }
  assert.ok(saved.rescued && !saved.active, 'step function marks a rescued teammate inactive');
  const afterSave = planObjectives(progress({ rescue: saved }));
  const line = afterSave.items.find((i) => i.id === 'rescue');
  assert.ok(line?.done && line.label.includes('stabilised'), JSON.stringify(line));
  assert.notEqual(afterSave.target?.id, 'rescue');

  const lost = { ...saved, rescued: false, lost: true };
  const afterLoss = planObjectives(progress({ rescue: lost }));
  assert.ok(afterLoss.items.find((i) => i.id === 'rescue')?.failed);
});

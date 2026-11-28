import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_P05_AI_CONFIG, type StealthBreathState } from '../data/p05AiData.ts';
import type { CreatureSimState } from './benchmarkLogic.ts';
import {
  createParanormalEvent,
  evaluateSensoryPerception,
  hasCorridorLineOfSight,
  stepP05CreatureAi,
  stepStealthBreath,
  validateP05AiConfig,
} from './p05Logic.ts';

test('hasCorridorLineOfSight blocks vision across solid hospital room partitions (no wallhack)', () => {
  // Open corridor sightline along centerline is clear
  assert.equal(hasCorridorLineOfSight(0, -14, 0, -5), true);
  // Entity in corridor at z=-14 cannot see through concrete wall into Room 101 at (-4.8, -8.5)
  assert.equal(hasCorridorLineOfSight(0, -14, -4.8, -8.5), false);
});

test('evaluateSensoryPerception isolates light/sight behind walls and rewards locker breath-hold', () => {
  // Open corridor sprint + flashlight produces high stimulus
  const loud = evaluateSensoryPerception(
    0,
    -12,
    0,
    -6,
    {
      activity: 'sprint',
      flashlightOn: true,
      isHiding: false,
      holdingBreath: false,
      gaspTriggered: false,
    },
    INITIAL_P05_AI_CONFIG,
  );
  assert.equal(loud.wallOccluded, false);
  assert.equal(loud.hasLineOfSight, true);
  assert.ok(loud.combinedStimulus > 0.7);

  // Hidden inside Ward 101 locker holding breath drops all sensory channels to 0
  const hidden = evaluateSensoryPerception(
    0,
    -9,
    -5.45,
    -8.95,
    {
      activity: 'idle',
      flashlightOn: false,
      isHiding: true,
      holdingBreath: true,
      gaspTriggered: false,
    },
    INITIAL_P05_AI_CONFIG,
  );
  assert.equal(hidden.wallOccluded, true);
  assert.equal(hidden.hasLineOfSight, false);
  assert.equal(hidden.lightChannel, 0);
  assert.equal(hidden.soundChannel, 0);
  assert.equal(hidden.combinedStimulus, 0);
});

test('stepStealthBreath depletes oxygen while holding breath and triggers involuntary 74 dB gasp', () => {
  let state: StealthBreathState = {
    isHiding: true,
    spotId: 'hide-101-locker',
    holdingBreath: true,
    breathReservePct: 20,
    gaspTriggered: false,
    heartbeatBpm: 90,
  };
  // Advance 2.5s (at 8.5s max, drains ~29.4% -> hits 0 and gasps)
  state = stepStealthBreath(state, 3.0, INITIAL_P05_AI_CONFIG, 2.5);
  assert.equal(state.breathReservePct, 0);
  assert.equal(state.gaspTriggered, true);
  assert.equal(state.holdingBreath, false);
  assert.ok(state.heartbeatBpm > 100);
});

test('stepP05CreatureAi decays hunt state cleanly when player hides silently in locker', () => {
  let creature: CreatureSimState = {
    x: 0,
    z: -10,
    patrolDir: -1,
    mode: 'hunt',
    alertness: 0.85,
    targetX: 0,
    targetZ: -7.2,
  };
  for (let i = 0; i < 16; i++) {
    const res = stepP05CreatureAi(
      creature,
      -5.45,
      -8.95,
      {
        activity: 'idle',
        flashlightOn: false,
        isHiding: true,
        holdingBreath: true,
        gaspTriggered: false,
      },
      INITIAL_P05_AI_CONFIG,
      0.15,
    );
    creature = res.creature;
  }
  assert.equal(creature.mode, 'patrol');
  assert.ok(creature.alertness < 0.25);
});

test('validateP05AiConfig and createParanormalEvent enforce all 6 gates and event payloads', () => {
  const good = validateP05AiConfig(INITIAL_P05_AI_CONFIG);
  assert.equal(good.ready, true);
  assert.equal(good.passedCount, 6);

  const bad = validateP05AiConfig({
    ...INITIAL_P05_AI_CONFIG,
    enforceLineOfSightWalls: false,
    wallSoundAttenuationDb: 4,
  });
  assert.equal(bad.ready, false);

  const breaker = createParanormalEvent('breaker_trip', -12, 0);
  assert.equal(breaker.activeType, 'breaker_trip');
  const slam = createParanormalEvent('door_slam', -12, 1);
  assert.equal(slam.targetDoorId, 'door-102');
});

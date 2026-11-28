import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_P06_MISSION_CONFIG } from '../data/p06MissionData.ts';
import {
  calculateThermalReadingC,
  computeContractPhase,
  createInitialDownedTeammate,
  generateSeededContractClues,
  hashContractSeed,
  stepDownedRescue,
  stepToolBatteries,
  validateP06MissionConfig,
} from './p06Logic.ts';

test('generateSeededContractClues produces deterministic 3-room layout with guaranteed Thermal Cold Spot', () => {
  const runA = generateSeededContractClues('ASYLUM-4091');
  const runB = generateSeededContractClues('asylum-4091');
  assert.deepEqual(runA, runB);
  assert.equal(runA.length, 3);
  assert.equal(new Set(runA.map((c) => c.roomId)).size, 3);
  const coldSpot = runA.find((c) => c.evidenceType === 'Thermal Cold Spot');
  assert.ok(coldSpot);
  assert.ok(coldSpot.baseTempC < 4.0);
  assert.notEqual(hashContractSeed('ASYLUM-4091'), hashContractSeed('BLACKWOOD-7712'));
});

test('calculateThermalReadingC plunges below 4C near seeded cold spot and stays ambient afar', () => {
  const clues = generateSeededContractClues('ASYLUM-4091');
  const coldSpot = clues.find((c) => c.evidenceType === 'Thermal Cold Spot')!;

  const near = calculateThermalReadingC(coldSpot.x, coldSpot.z, clues, 0, -28);
  assert.equal(near.isColdSpot, true);
  assert.ok(near.tempC <= 4.0);

  const far = calculateThermalReadingC(0, -1.5, clues, 0, -28);
  assert.equal(far.isColdSpot, false);
  assert.ok(far.tempC > 14.0);
});

test('stepToolBatteries drains active NVG/Thermal/Flashlight and caps cleanly at 0%', () => {
  let bat = { flashlight: 100, nvg: 10, thermal: 100, emf: 100 };
  bat = stepToolBatteries(
    bat,
    { flashlightOn: true, visionMode: 'nvg' },
    INITIAL_P06_MISSION_CONFIG,
    4.0,
  );
  assert.equal(bat.nvg, 0);
  assert.ok(bat.flashlight < 100);
  assert.equal(bat.emf, 100);
});

test('stepDownedRescue stabilizes teammate on hold and bleeds out if ignored', () => {
  let mate = createInitialDownedTeammate(INITIAL_P06_MISSION_CONFIG);
  assert.equal(mate.active, true);

  // Hold rescue within 1.2m for 4 seconds (> 3.5s hold requirement)
  mate = stepDownedRescue(mate, 1.2, true, INITIAL_P06_MISSION_CONFIG, 4.0);
  assert.equal(mate.rescued, true);
  assert.equal(mate.rescueProgressPct, 100);
  assert.equal(mate.active, false);

  // Separate bleedout test
  let ignored = createInitialDownedTeammate({
    ...INITIAL_P06_MISSION_CONFIG,
    bleedoutWindowSec: 10,
  });
  ignored = stepDownedRescue(ignored, 12.0, false, INITIAL_P06_MISSION_CONFIG, 12.0);
  assert.equal(ignored.lost, true);
  assert.equal(ignored.bleedoutRemainingSec, 0);
});

test('computeContractPhase and validateP06MissionConfig enforce full end-to-end extraction gates', () => {
  assert.equal(
    computeContractPhase({
      cluesFound: 2,
      clueTarget: 3,
      breakersFlipped: 0,
      requireBreaker: true,
      playerZ: -12,
      playerAlive: true,
    }),
    'investigate',
  );
  assert.equal(
    computeContractPhase({
      cluesFound: 3,
      clueTarget: 3,
      breakersFlipped: 1,
      requireBreaker: true,
      playerZ: -28.5,
      playerAlive: true,
    }),
    'restore_power',
  );
  assert.equal(
    computeContractPhase({
      cluesFound: 3,
      clueTarget: 3,
      breakersFlipped: 2,
      requireBreaker: true,
      playerZ: -20,
      playerAlive: true,
    }),
    'extraction',
  );
  assert.equal(
    computeContractPhase({
      cluesFound: 3,
      clueTarget: 3,
      breakersFlipped: 2,
      requireBreaker: true,
      playerZ: -28.4,
      playerAlive: true,
    }),
    'extracted',
  );

  const report = validateP06MissionConfig(INITIAL_P06_MISSION_CONFIG);
  assert.equal(report.ready, true);
  assert.equal(report.passedCount, 6);
});

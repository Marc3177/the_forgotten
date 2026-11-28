import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INITIAL_P02_AUDIO,
  INITIAL_P02_LIGHTING,
  P02_SIGN_OFF_ITEMS,
} from '../data/p02VisualSliceData.ts';
import {
  estimateP02FrameBudget,
  evaluateP02SignOff,
  generateP02LightingProfileCode,
  kelvinToHexColor,
} from './p02Logic.ts';

test('kelvinToHexColor maps warm tungsten and cool LED temperatures accurately', () => {
  const warm = kelvinToHexColor(2900);
  const cool = kelvinToHexColor(6000);

  const warmR = (warm >> 16) & 0xff;
  const warmB = warm & 0xff;
  const coolR = (cool >> 16) & 0xff;
  const coolB = cool & 0xff;

  assert.ok(warmR > warmB + 80, '2900K warm tungsten should have far more red than blue');
  assert.ok(coolB > warmB + 80, '6000K cool LED should have substantially higher blue channel');
  assert.ok(coolR >= 240, '6000K should remain balanced white-blue');
});

test('estimateP02FrameBudget validates Moto G62 5G Medium budget and flags Ultra cost increase', () => {
  const mediumBudget = estimateP02FrameBudget(INITIAL_P02_LIGHTING, 1024, 0.8);
  assert.equal(mediumBudget.meets30FpsTarget, true);
  assert.equal(mediumBudget.contrastGrade, 'Cinematic Horror');

  const heavyBudget = estimateP02FrameBudget(
    { ...INITIAL_P02_LIGHTING, exposure: 1.52, ambientGiIntensity: 0.82 },
    2048,
    1.0,
  );
  assert.ok(heavyBudget.estimatedGpuMs > mediumBudget.estimatedGpuMs);
  assert.equal(heavyBudget.contrastGrade, 'High Exposure');
});

test('evaluateP02SignOff requires all 6 visual gates and a passing 30 FPS budget for P03 readiness', () => {
  const partial = evaluateP02SignOff({ 'gi-seams': true, 'pso-warmup': true }, true);
  assert.equal(partial.passedCount, 2);
  assert.equal(partial.readyForP03, false);

  const allChecked: Record<string, boolean> = {};
  for (const item of P02_SIGN_OFF_ITEMS) {
    allChecked[item.id] = true;
  }

  const ready = evaluateP02SignOff(allChecked, true);
  assert.equal(ready.passedCount, P02_SIGN_OFF_ITEMS.length);
  assert.equal(ready.percent, 100);
  assert.equal(ready.readyForP03, true);

  const failedBudget = evaluateP02SignOff(allChecked, false);
  assert.equal(failedBudget.readyForP03, false);
});

test('generateP02LightingProfileCode outputs matching C# constants', () => {
  const code = generateP02LightingProfileCode(
    { ...INITIAL_P02_LIGHTING, flashlightColorTempK: 5200, flashlightConeDeg: 34 },
    { ...INITIAL_P02_AUDIO, distantDripsEnabled: false },
  );
  assert.ok(code.includes('FlashlightColorTempK = 5200;'));
  assert.ok(code.includes('FlashlightConeDegrees = 34f;'));
  assert.ok(code.includes('DistantWardDrips = false;'));
});

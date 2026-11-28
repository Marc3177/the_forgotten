import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DynamicResolution,
  defaultTierFor,
  maxPixelRatio,
  shadowMapSizeFor,
  targetFrameMsFor,
} from './mobilePerf.ts';

const phone = { isTouch: true, devicePixelRatio: 2.625 };
const desktop = { isTouch: false, devicePixelRatio: 2 };

test('phones cap pixel ratio at 1.5, desktops at 2, software GL at 1', () => {
  assert.equal(maxPixelRatio(phone, false), 1.5);
  assert.equal(maxPixelRatio(desktop, false), 2);
  assert.equal(maxPixelRatio({ isTouch: true, devicePixelRatio: 1 }, false), 1);
  assert.equal(maxPixelRatio(phone, true), 1);
});

test('phones use at most 512px flashlight shadows and never start above medium', () => {
  assert.equal(shadowMapSizeFor(2048, phone), 512);
  assert.equal(shadowMapSizeFor(1024, desktop), 1024);
  assert.equal(defaultTierFor(phone, 'ultra'), 'medium');
  assert.equal(defaultTierFor(phone, 'low'), 'low');
  assert.equal(defaultTierFor(desktop, 'ultra'), 'ultra');
});

test('dynamic resolution drops toward the frame budget when over it', () => {
  const dr = new DynamicResolution({ targetMs: targetFrameMsFor('medium'), maxScale: 1 });
  // 50 ms frames against a 33 ms budget: area must shrink by ~2/3.
  const next = dr.update(50, 10_000);
  assert.ok(next !== null && next < 0.85 && next >= 0.5, `got ${next}`);
  // No second change until the GPU has settled.
  assert.equal(dr.update(50, 10_500), null);
});

test('dynamic resolution never goes below its floor', () => {
  const dr = new DynamicResolution({ targetMs: 33, maxScale: 1, minScale: 0.5 });
  let t = 0;
  for (let i = 0; i < 20; i++) dr.update(200, (t += 2000));
  assert.equal(dr.current, 0.5);
});

test('dynamic resolution recovers slowly with sustained headroom', () => {
  const dr = new DynamicResolution({ targetMs: 33, maxScale: 1 });
  dr.update(60, 0);
  const dropped = dr.current;
  assert.equal(dr.update(16.7, 2000), null); // headroom starts
  assert.equal(dr.update(16.7, 4000), null); // not yet 3 s
  const raised = dr.update(16.7, 5100);
  assert.equal(raised, Math.round((dropped + 0.05) * 100) / 100);
});

test('frames inside the budget hold the current scale', () => {
  const dr = new DynamicResolution({ targetMs: 33, maxScale: 0.8 });
  for (let t = 0; t < 20_000; t += 1000) assert.equal(dr.update(31, t), null);
  assert.equal(dr.current, 0.8);
});

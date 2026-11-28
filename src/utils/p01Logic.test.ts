import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyThumbstickDeadzone,
  buildMasterP01SpecificationMarkdown,
  generateGraphicsTierCode,
  validateApkPipelineConfig,
} from './p01Logic.ts';
import {
  INITIAL_P01_CONTROLS,
  INITIAL_P01_PIPELINE,
  INITIAL_P01_RENDER,
} from '../data/p01FoundationData.ts';

test('radial thumbstick deadzone zeroes drift inside threshold and ramps smoothly to 1.0', () => {
  const inside = applyThumbstickDeadzone(0.08, 0.06, 0.14, 1.5);
  assert.equal(inside.x, 0);
  assert.equal(inside.y, 0);
  assert.equal(inside.magnitude, 0);

  const mid = applyThumbstickDeadzone(0.57, 0, 0.14, 1.0);
  assert.ok(mid.x > 0.45 && mid.x < 0.55);
  assert.equal(mid.y, 0);

  const edge = applyThumbstickDeadzone(1.5, 0, 0.14, 1.5);
  assert.equal(edge.x, 1);
  assert.equal(edge.magnitude, 1);
});

test('APK build validator passes default ARM64 IL2CPP config and flags invalid package or targetSdk', () => {
  const okResult = validateApkPipelineConfig(INITIAL_P01_PIPELINE);
  assert.equal(okResult.ready, true);
  assert.equal(okResult.passedCount, okResult.totalCount);

  const badResult = validateApkPipelineConfig({
    ...INITIAL_P01_PIPELINE,
    applicationId: 'BadPkg',
    targetSdk: 30,
    arm64Enabled: false,
  });
  assert.equal(badResult.ready, false);
  assert.equal(badResult.checks.find((c) => c.id === 'pkg-id')?.passed, false);
  assert.equal(badResult.checks.find((c) => c.id === 'sdk-window')?.passed, false);
  assert.equal(badResult.checks.find((c) => c.id === 'arm64-il2cpp')?.passed, false);
});

test('URP graphics tier code generator reflects live render scale and shadow resolution', () => {
  const code = generateGraphicsTierCode({
    ...INITIAL_P01_RENDER,
    activeTier: 'high',
    renderScale: 0.9,
    shadowResolution: 2048,
    targetFps: 60,
  });
  assert.match(code, /TierName = "HIGH"/);
  assert.match(code, /RenderScale = 0\.90f/);
  assert.match(code, /MainFlashlightShadowResolution = 2048/);
  assert.match(code, /TargetFrameRate = 60/);
});

test('master P01 specification markdown outputs control, render, and APK pipeline parameters', () => {
  const md = buildMasterP01SpecificationMarkdown(
    INITIAL_P01_CONTROLS,
    INITIAL_P01_RENDER,
    INITIAL_P01_PIPELINE,
  );
  assert.match(md, /THE_FORGOTTEN — P01 Project Foundation Specification/);
  assert.match(md, /com\.theforgotten\.horror/);
  assert.match(md, /ASTC 6x6/);
  assert.match(md, /READY FOR AUTOMATED APK PIPELINE/);
});

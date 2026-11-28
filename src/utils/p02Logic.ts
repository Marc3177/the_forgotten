import type {
  P02AudioMixConfig,
  P02LightingConfig,
} from '../data/p02VisualSliceData.ts';
import { P02_SIGN_OFF_ITEMS } from '../data/p02VisualSliceData.ts';

export interface P02FrameBudgetEstimate {
  estimatedGpuMs: number;
  estimatedFps: number;
  estimatedVramMb: number;
  meets30FpsTarget: boolean;
  meets45FpsTarget: boolean;
  contrastGrade: 'Cinematic Horror' | 'High Exposure' | 'Crushed Blacks';
  contrastRatio: number;
}

export interface P02SignOffSummary {
  passedCount: number;
  totalCount: number;
  percent: number;
  readyForP03: boolean;
}

/**
 * Converts physical blackbody color temperature in Kelvin (2500K..7000K)
 * to an sRGB 24-bit integer hex color for Three.js SpotLight.color and UI swatches.
 */
export function kelvinToHexColor(kelvin: number): number {
  const k = Math.max(2500, Math.min(7000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (k <= 66) {
    r = 255;
    g = Math.max(0, Math.min(255, 99.4708025861 * Math.log(k) - 161.1195681661));
    if (k <= 19) {
      b = 0;
    } else {
      b = Math.max(0, Math.min(255, 138.5177312231 * Math.log(k - 10) - 305.0447927307));
    }
  } else {
    r = Math.max(0, Math.min(255, 329.698727446 * Math.pow(k - 60, -0.1332047592)));
    g = Math.max(0, Math.min(255, 288.1221695283 * Math.pow(k - 60, -0.0755148492)));
    b = 255;
  }

  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

export function hexNumberToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Deterministic Moto G62 5G (Snapdragon 695 / Adreno 619) frame-time & contrast estimator
 * for the P02 Visual Vertical Slice.
 */
export function estimateP02FrameBudget(
  lighting: P02LightingConfig,
  shadowResolution: 512 | 1024 | 2048,
  renderScale: number,
): P02FrameBudgetEstimate {
  const safeScale = Math.max(0.55, Math.min(1.0, renderScale));
  const pixelFactor = (safeScale / 0.8) * (safeScale / 0.8);

  const baseGbufferMs = 11.4 * pixelFactor;
  const shadowCostMs =
    shadowResolution === 2048 ? 5.2 : shadowResolution === 1024 ? 2.5 : 1.1;
  const probeCostMs = 0.7 + lighting.reflectionIntensity * 1.1;
  const fogAndDustMs = 0.65 + lighting.dustDensity * 0.85 + lighting.fogDensity * 5.0;

  const estimatedGpuMs = Number(
    (baseGbufferMs + shadowCostMs + probeCostMs + fogAndDustMs).toFixed(1),
  );
  const estimatedFps = Math.min(60, Math.max(15, Math.round(1000 / Math.max(estimatedGpuMs, 16.6))));

  const shadowVram = shadowResolution === 2048 ? 32 : shadowResolution === 1024 ? 12 : 4;
  const estimatedVramMb = Math.round(218 + shadowVram + safeScale * 48);

  // Horror contrast ratio balances flashlight punch against indirect ambient GI & exposure
  const keyLum = (lighting.flashlightLumens / 22) * lighting.exposure;
  const fillLum = Math.max(0.12, lighting.ambientGiIntensity * lighting.exposure);
  const contrastRatio = Number((keyLum / fillLum).toFixed(2));

  let contrastGrade: P02FrameBudgetEstimate['contrastGrade'] = 'Cinematic Horror';
  if (lighting.exposure > 1.42 || lighting.ambientGiIntensity > 0.72) {
    contrastGrade = 'High Exposure';
  } else if (lighting.exposure < 0.94 && lighting.ambientGiIntensity < 0.25) {
    contrastGrade = 'Crushed Blacks';
  }

  return {
    estimatedGpuMs,
    estimatedFps,
    estimatedVramMb,
    meets30FpsTarget: estimatedGpuMs <= 33.3,
    meets45FpsTarget: estimatedGpuMs <= 22.2,
    contrastGrade,
    contrastRatio,
  };
}

export function evaluateP02SignOff(
  checks: Record<string, boolean>,
  budgetMeets30Fps: boolean,
): P02SignOffSummary {
  const totalCount = P02_SIGN_OFF_ITEMS.length;
  let passedCount = 0;

  for (const item of P02_SIGN_OFF_ITEMS) {
    if (checks[item.id]) {
      passedCount += 1;
    }
  }

  const percent = Math.round((passedCount / totalCount) * 100);
  return {
    passedCount,
    totalCount,
    percent,
    readyForP03: passedCount === totalCount && budgetMeets30Fps,
  };
}

export function generateP02LightingProfileCode(
  lighting: P02LightingConfig,
  audio: P02AudioMixConfig,
): string {
  const hexCss = hexNumberToCss(kelvinToHexColor(lighting.flashlightColorTempK));
  return `// Auto-generated from The Forgotten P02 Visual Vertical Slice Workbench
using UnityEngine;

namespace TheForgotten.VisualSlice
{
    public static class VerticalSliceLightingProfile
    {
        public const string LookPreset = "${lighting.presetId}";
        public const float AcesExposure = ${lighting.exposure.toFixed(2)}f;
        public const float BakedIndirectGi = ${lighting.ambientGiIntensity.toFixed(2)}f;
        public const float ReflectionProbeStrength = ${lighting.reflectionIntensity.toFixed(2)}f;
        public const float ExponentialFogDensity = ${lighting.fogDensity.toFixed(3)}f;

        // Handheld Dynamic SpotLight Rig
        public const float FlashlightLumens = ${lighting.flashlightLumens.toFixed(1)}f;
        public const float FlashlightConeDegrees = ${lighting.flashlightConeDeg.toFixed(0)}f;
        public const int FlashlightColorTempK = ${Math.round(lighting.flashlightColorTempK)}; // ${hexCss}
        public const float FlickerInstability = ${lighting.flickerSeverity.toFixed(2)}f;
        public const float DustMoteOpacity = ${lighting.dustDensity.toFixed(2)}f;

        // Spatial Hospital Audio Mix
        public const float MasterMixGain = ${audio.masterVolume.toFixed(2)}f;
        public const float RoomDroneGain = ${audio.roomDroneGain.toFixed(2)}f;
        public const float BallastBuzzGain = ${audio.ballastHumGain.toFixed(2)}f;
        public const float TileFootstepReverb = ${audio.footstepReverbTail.toFixed(2)}f;
        public const bool DistantWardDrips = ${audio.distantDripsEnabled ? 'true' : 'false'};
    }
}`;
}

export function buildMasterP02SignOffMarkdown(
  lighting: P02LightingConfig,
  audio: P02AudioMixConfig,
  checks: Record<string, boolean>,
  shadowResolution: 512 | 1024 | 2048,
  renderScale: number,
): string {
  const budget = estimateP02FrameBudget(lighting, shadowResolution, renderScale);
  const signOff = evaluateP02SignOff(checks, budget.meets30FpsTarget);
  const hexCss = hexNumberToCss(kelvinToHexColor(lighting.flashlightColorTempK));

  const gateLines = P02_SIGN_OFF_ITEMS.map(
    (item) => `- [${checks[item.id] ? 'x' : ' '}] **${item.title}** (${item.category}) — ${item.criterion}`,
  ).join('\n');

  return `# THE FORGOTTEN — Phase P02 Visual Vertical Slice Sign-Off

## 1. Visual Bar & Moto G62 5G Frame Budget
- **Look Preset**: ${lighting.presetId}
- **Estimated GPU Frame Time (Adreno 619)**: ${budget.estimatedGpuMs} ms (~${budget.estimatedFps} FPS)
- **Estimated Scene VRAM**: ${budget.estimatedVramMb} MB (${shadowResolution}px shadow map, ${Math.round(renderScale * 100)}% scale)
- **Horror Contrast Grade**: ${budget.contrastGrade} (${budget.contrastRatio}:1 key-to-GI ratio)
- **Exit Gate Readiness**: ${signOff.passedCount}/${signOff.totalCount} (${signOff.readyForP03 ? 'READY FOR P03' : 'IN REVIEW'})

## 2. Calibrated PBR Lighting & Flashlight Rig
- **ACES Filmic Exposure**: ${lighting.exposure.toFixed(2)}
- **Baked Indirect GI Fill**: ${lighting.ambientGiIntensity.toFixed(2)}
- **Reflection Probe Intensity**: ${lighting.reflectionIntensity.toFixed(2)}
- **Exponential Fog Density**: ${lighting.fogDensity.toFixed(3)}
- **Flashlight Rig**: ${lighting.flashlightLumens} lm · ${lighting.flashlightConeDeg}° cone · ${lighting.flashlightColorTempK}K (${hexCss})
- **Fluorescent Flicker Severity**: ${Math.round(lighting.flickerSeverity * 100)}%
- **Drifting Dust Motes**: ${Math.round(lighting.dustDensity * 100)}%

## 3. Spatial Hospital Audio Mix
- **Master Volume**: ${Math.round(audio.masterVolume * 100)}%
- **46Hz Architectural Drone**: ${Math.round(audio.roomDroneGain * 100)}%
- **120Hz Fluorescent Ballast Hum**: ${Math.round(audio.ballastHumGain * 100)}%
- **Tile Footstep Reverb Tail**: ${Math.round(audio.footstepReverbTail * 100)}%
- **Creature Heartbeat Dread**: ${Math.round(audio.heartbeatGain * 100)}%
- **Distant Pipe Drips & Ward Creaks**: ${audio.distantDripsEnabled ? 'Enabled' : 'Disabled'}

## 4. P02 Visual Sign-Off Gates
${gateLines}
`;
}

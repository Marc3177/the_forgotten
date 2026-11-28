import type {
  P01ApkPipelineConfig,
  P01ControlSettings,
  P01RenderSettings,
} from '../data/p01FoundationData.ts';
import { clamp } from './benchmarkLogic.ts';

export interface ThumbstickOutput {
  x: number;
  y: number;
  magnitude: number;
}

export interface PipelineCheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

/**
 * Radial scaled deadzone with configurable response curve for dual-thumb Android landscape controls.
 * Prevents thumb drift inside the deadzone while preserving full 0..1 dynamic range outside it.
 */
export function applyThumbstickDeadzone(
  rawX: number,
  rawY: number,
  deadzone: number,
  curveExponent = 1.4,
): ThumbstickOutput {
  const dz = clamp(deadzone, 0, 0.5);
  const rawMag = Math.hypot(rawX, rawY);
  if (rawMag <= dz || rawMag === 0) {
    return { x: 0, y: 0, magnitude: 0 };
  }

  const clampedMag = Math.min(1, rawMag);
  const normalized = (clampedMag - dz) / (1 - dz);
  const curved = Math.pow(clamp(normalized, 0, 1), Math.max(1, curveExponent));
  const nx = rawX / rawMag;
  const ny = rawY / rawMag;

  return {
    x: Number((nx * curved).toFixed(4)),
    y: Number((ny * curved).toFixed(4)),
    magnitude: Number(curved.toFixed(4)),
  };
}

export function validateApkPipelineConfig(config: P01ApkPipelineConfig): {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: PipelineCheckResult[];
} {
  const pkgValid = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/.test(config.applicationId.trim());
  const checks: PipelineCheckResult[] = [
    {
      id: 'pkg-id',
      label: 'Reverse-DNS Android Application ID',
      passed: pkgValid,
      detail: pkgValid
        ? `${config.applicationId} matches Play Store namespace rules.`
        : 'Must use at least 3 lowercase dot-separated segments (e.g. com.theforgotten.horror).',
    },
    {
      id: 'sdk-window',
      label: 'Android SDK Target & Minimum Levels',
      passed: config.minSdk >= 26 && config.targetSdk >= 34 && config.targetSdk >= config.minSdk,
      detail: `minSdk ${config.minSdk} / targetSdk ${config.targetSdk} (Google Play requires targetSdk >= 34).`,
    },
    {
      id: 'arm64-il2cpp',
      label: '64-bit ARM64 + IL2CPP Native Compilation',
      passed: config.arm64Enabled && config.il2cppEnabled,
      detail:
        config.arm64Enabled && config.il2cppEnabled
          ? 'ARM64 native binary enabled for Play Store 64-bit compliance and thermal efficiency.'
          : 'Enable both ARM64 and IL2CPP before generating release builds.',
    },
    {
      id: 'landscape-lock',
      label: 'Landscape-Only Manifest Orientation',
      passed: config.landscapeLocked,
      detail: config.landscapeLocked
        ? 'Portrait rotations disabled; Landscape Left/Right locked for dual-thumb HUD.'
        : 'Lock orientation to landscape to avoid layout reflow during gameplay.',
    },
    {
      id: 'shader-strip',
      label: 'URP Shader Variant Stripping',
      passed: config.stripShaderVariants,
      detail: config.stripShaderVariants
        ? 'Unused lightmap/fog variants stripped to shrink APK and avoid frame-time hitches.'
        : 'Unstripped shaders inflate APK size and cause first-frame compilation stutters.',
    },
    {
      id: 'keystore',
      label: 'CI Signing Keystore Secret Ready',
      passed: config.keystoreConfigured,
      detail: config.keystoreConfigured
        ? 'Release keystore injected via GitHub Actions encrypted secrets (zero committed keys).'
        : 'Configure ANDROID_KEYSTORE_B64 and alias passwords in CI secrets.',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    ready: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
  };
}

export function generateGraphicsTierCode(render: P01RenderSettings): string {
  return `// Auto-generated from P01 Rendering Configurator (${render.activeTier.toUpperCase()} tier)
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace TheForgotten.Rendering
{
    public static class ActiveAndroidRenderProfile
    {
        public const string TierName = "${render.activeTier.toUpperCase()}";
        public const float RenderScale = ${render.renderScale.toFixed(2)}f;
        public const int MainFlashlightShadowResolution = ${render.shadowResolution};
        public const float ShadowDistanceMeters = ${render.shadowDistanceMeters.toFixed(1)}f;
        public const int TargetFrameRate = ${render.targetFps};
        public const int MsaaSampleCount = ${render.msaaSamples};
        public const int GlobalTextureMipmapLimit = ${render.textureMipLimit};
        public const string TextureCompression = "${render.astcBlockSize}";
        public const string GraphicsApiPolicy = "${render.graphicsApi}";

        public static void Apply(UniversalRenderPipelineAsset urp)
        {
            Application.targetFrameRate = TargetFrameRate;
            QualitySettings.vSyncCount = 0;
            QualitySettings.globalTextureMipmapLimit = GlobalTextureMipmapLimit;
            urp.renderScale = RenderScale;
            urp.shadowDistance = ShadowDistanceMeters;
            urp.msaaSampleCount = MsaaSampleCount == 0 ? 1 : MsaaSampleCount;
        }
    }
}`;
}

export function buildMasterP01SpecificationMarkdown(
  controls: P01ControlSettings,
  render: P01RenderSettings,
  pipeline: P01ApkPipelineConfig,
): string {
  const checkSummary = validateApkPipelineConfig(pipeline);
  return `# THE_FORGOTTEN — P01 Project Foundation Specification

## 1. Phase P01 Scope
Establish the production Git + Git LFS monorepo, Android landscape dual-thumb touch ergonomics with safe-area cutouts, configurable URP mobile rendering presets, and reproducible automated ARM64 APK builds in CI.

## 2. Android Landscape Control Profile
- **Radial Thumbstick Deadzone**: ${(controls.deadzone * 100).toFixed(0)}%
- **Movement Curve Exponent**: ${controls.moveCurveExponent.toFixed(2)}
- **Right-Thumb Look Sensitivity**: ${controls.lookSensitivity.toFixed(2)}x (${controls.invertLookY ? 'Inverted Y' : 'Standard Y'})
- **Display Safe-Area Horizontal Inset**: ${controls.safeAreaInsetPx} px
- **Action Button Scale**: ${(controls.buttonScale * 100).toFixed(0)}%

## 3. Active Mobile Rendering Configuration (${render.activeTier.toUpperCase()})
- **Render Scale**: ${(render.renderScale * 100).toFixed(0)}%
- **Flashlight Shadow Map**: ${render.shadowResolution}px PCF (${render.shadowDistanceMeters}m max distance)
- **Target Frame Rate**: ${render.targetFps} FPS (vSyncCount = 0)
- **MSAA**: ${render.msaaSamples === 0 ? 'Disabled (Recommended for Adreno 619)' : `${render.msaaSamples}x`}
- **Global Texture Mipmap Limit**: ${render.textureMipLimit} (${render.astcBlockSize})
- **Graphics API Policy**: ${render.graphicsApi}

## 4. Automated Android APK Build Gate (${checkSummary.passedCount}/${checkSummary.totalCount} Ready)
- **Application ID**: \`${pipeline.applicationId}\`
- **Version**: ${pipeline.versionName} (versionCode ${pipeline.versionCode})
- **SDK Levels**: minSdk ${pipeline.minSdk} / targetSdk ${pipeline.targetSdk}
- **Binary Target**: ${pipeline.arm64Enabled ? 'ARM64' : 'Missing ARM64'} · ${pipeline.il2cppEnabled ? 'IL2CPP' : 'Mono'}
- **Orientation**: ${pipeline.landscapeLocked ? 'Landscape Locked' : 'Unlocked'}
- **Status**: ${checkSummary.ready ? 'READY FOR AUTOMATED APK PIPELINE' : 'ACTION REQUIRED BEFORE BUILD'}
`;
}

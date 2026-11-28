import type { QualityTierId } from './projectData.ts';

export interface P01ControlSettings {
  deadzone: number; // 0.05 - 0.35
  lookSensitivity: number; // 0.5 - 2.5
  moveCurveExponent: number; // 1.0 - 2.2
  safeAreaInsetPx: number; // 12 - 48
  buttonScale: number; // 0.85 - 1.25
  invertLookY: boolean;
  autoTouchIn3D: boolean;
  devicePreviewId: 'moto-g62' | 'pixel-7a' | 'galaxy-s23' | 'tablet-16-9';
}

export interface P01RenderSettings {
  activeTier: QualityTierId;
  renderScale: number; // 0.5 - 1.0
  shadowResolution: 512 | 1024 | 2048;
  shadowDistanceMeters: number; // 10 - 30
  targetFps: 30 | 45 | 60;
  msaaSamples: 0 | 2 | 4;
  textureMipLimit: 0 | 1 | 2;
  graphicsApi: 'Vulkan + GLES3.2 Fallback' | 'GLES 3.2 Only' | 'Vulkan Strict';
  astcBlockSize: 'ASTC 4x4' | 'ASTC 6x6' | 'ASTC 8x8';
}

export interface P01ApkPipelineConfig {
  applicationId: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  arm64Enabled: boolean;
  il2cppEnabled: boolean;
  landscapeLocked: boolean;
  stripShaderVariants: boolean;
  keystoreConfigured: boolean;
}

export interface DeviceSafeAreaPreset {
  id: P01ControlSettings['devicePreviewId'];
  name: string;
  aspectLabel: string;
  resolution: string;
  cutoutType: string;
  recommendedInsetPx: number;
}

export interface RepoNode {
  path: string;
  role: string;
  lfsTracked: boolean;
}

export interface P01CodeArtifact {
  id: 'workflow' | 'build-script' | 'gitattributes' | 'input-contract';
  filename: string;
  language: string;
  summary: string;
  content: string;
}

export const INITIAL_P01_CONTROLS: P01ControlSettings = {
  deadzone: 0.14,
  lookSensitivity: 1.15,
  moveCurveExponent: 1.45,
  safeAreaInsetPx: 28,
  buttonScale: 1.0,
  invertLookY: false,
  autoTouchIn3D: false,
  devicePreviewId: 'moto-g62',
};

export const INITIAL_P01_RENDER: P01RenderSettings = {
  activeTier: 'medium',
  renderScale: 0.8,
  shadowResolution: 1024,
  shadowDistanceMeters: 22,
  targetFps: 45,
  msaaSamples: 0,
  textureMipLimit: 1,
  graphicsApi: 'Vulkan + GLES3.2 Fallback',
  astcBlockSize: 'ASTC 6x6',
};

export const INITIAL_P01_PIPELINE: P01ApkPipelineConfig = {
  applicationId: 'com.theforgotten.horror',
  versionName: '0.1.0-p01',
  versionCode: 101,
  minSdk: 28,
  targetSdk: 35,
  arm64Enabled: true,
  il2cppEnabled: true,
  landscapeLocked: true,
  stripShaderVariants: true,
  keystoreConfigured: true,
};

export const DEVICE_SAFE_AREA_PRESETS: DeviceSafeAreaPreset[] = [
  {
    id: 'moto-g62',
    name: 'Moto G62 5G (Reference)',
    aspectLabel: '20:9',
    resolution: '2400 × 1080',
    cutoutType: 'Center punch-hole (left edge in landscape)',
    recommendedInsetPx: 28,
  },
  {
    id: 'pixel-7a',
    name: 'Pixel 7a',
    aspectLabel: '20:9',
    resolution: '2400 × 1080',
    cutoutType: 'Center punch-hole + rounded corners',
    recommendedInsetPx: 26,
  },
  {
    id: 'galaxy-s23',
    name: 'Galaxy S23',
    aspectLabel: '19.5:9',
    resolution: '2340 × 1080',
    cutoutType: 'Compact punch-hole + gesture bar',
    recommendedInsetPx: 24,
  },
  {
    id: 'tablet-16-9',
    name: 'Android Landscape Tablet',
    aspectLabel: '16:9',
    resolution: '1920 × 1080',
    cutoutType: 'Uniform bezel, zero camera cutout',
    recommendedInsetPx: 16,
  },
];

export const REPO_BLUEPRINT: RepoNode[] = [
  {
    path: 'client-unity/',
    role: 'Unity 6 LTS URP Android client project (Scenes, Prefabs, Addressables, URP Renderer Assets)',
    lfsTracked: false,
  },
  {
    path: 'client-unity/Assets/_Project/Input/',
    role: 'Landscape dual-thumbstick controller, safe-area HUD fitter, and New Input System bindings',
    lfsTracked: false,
  },
  {
    path: 'client-unity/Assets/_Project/Rendering/',
    role: 'Low/Medium/High/Ultra URP PipelineAssets, shader variant stripper, and dynamic resolution scaler',
    lfsTracked: false,
  },
  {
    path: 'client-unity/Assets/_Project/Art/Environments/',
    role: 'Modular hospital corridor kits, ASTC PBR textures, baked lightmaps, and Blender source files',
    lfsTracked: true,
  },
  {
    path: 'shared-contracts/',
    role: 'Shared C# DTOs, match settlement schemas, equipment enums, and input validation rules',
    lfsTracked: false,
  },
  {
    path: 'dedicated-server/',
    role: 'Headless Linux Unity Dedicated Server build target & Netcode for GameObjects match authority',
    lfsTracked: false,
  },
  {
    path: 'backend-api/',
    role: 'ASP.NET Core Identity, PostgreSQL migrations (16 tables), Redis matchmaking, and LiveKit token issuer',
    lfsTracked: false,
  },
  {
    path: 'infra-docker/',
    role: 'Docker Compose Ubuntu host definitions, Nginx TLS reverse proxy, Prometheus & Grafana configs',
    lfsTracked: false,
  },
  {
    path: '.github/workflows/build-android.yml',
    role: 'Automated ARM64 IL2CPP APK/AAB build, unit tests, and artifact signing pipeline',
    lfsTracked: false,
  },
];

export const P01_CODE_ARTIFACTS: P01CodeArtifact[] = [
  {
    id: 'workflow',
    filename: '.github/workflows/build-android.yml',
    language: 'yaml',
    summary: 'Automated CI workflow compiling signed ARM64 IL2CPP Android builds on every tag or main push.',
    content: `name: Android ARM64 Automated APK Build

on:
  push:
    branches: [ main ]
    tags: [ 'v*' ]
  workflow_dispatch:
    inputs:
      build_profile:
        description: 'Build profile (debug | release-aab)'
        default: 'debug'

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository with Git LFS
        uses: actions/checkout@v4
        with:
          lfs: true

      - name: Cache Unity Library
        uses: actions/cache@v4
        with:
          path: client-unity/Library
          key: Library-Android-\${{ hashFiles('client-unity/Packages/manifest.json') }}

      - name: Run C# EditMode Unit Tests
        uses: game-ci/unity-test-runner@v4
        with:
          projectPath: client-unity
          testMode: editmode

      - name: Build Android ARM64 IL2CPP APK
        uses: game-ci/unity-builder@v4
        env:
          UNITY_LICENSE: \${{ secrets.UNITY_LICENSE }}
        with:
          projectPath: client-unity
          targetPlatform: Android
          buildMethod: TheForgotten.Editor.AndroidBuildPipeline.BuildFromCli
          androidExportType: androidPackage
          androidKeystoreName: release.keystore
          androidKeystoreBase64: \${{ secrets.ANDROID_KEYSTORE_B64 }}
          androidKeystorePass: \${{ secrets.ANDROID_KEYSTORE_PASS }}
          androidKeyaliasName: \${{ secrets.ANDROID_KEYALIAS_NAME }}
          androidKeyaliasPass: \${{ secrets.ANDROID_KEYALIAS_PASS }}

      - name: Upload Signed APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: the-forgotten-android-arm64-\${{ github.sha }}
          path: build/Android/*.apk`,
  },
  {
    id: 'build-script',
    filename: 'client-unity/Assets/Editor/AndroidBuildPipeline.cs',
    language: 'csharp',
    summary: 'Deterministic Unity Editor build entrypoint enforcing Landscape orientation, ARM64, IL2CPP, and ASTC.',
    content: `using System;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace TheForgotten.Editor
{
    public static class AndroidBuildPipeline
    {
        public static void BuildFromCli()
        {
            PlayerSettings.companyName = "TheForgottenStudio";
            PlayerSettings.productName = "The Forgotten";
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.theforgotten.horror");

            // Lock Android to Landscape Left / Right only
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;

            // Enforce ARM64 + IL2CPP + Vulkan with GLES3 fallback
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel28;
            PlayerSettings.Android.targetSdkVersion = (AndroidSdkVersions)35;
            EditorUserBuildSettings.androidBuildSubtarget = MobileTextureSubtarget.ASTC;

            var options = new BuildPlayerOptions
            {
                scenes = new[] { "Assets/_Project/Scenes/P00_HospitalCorridor.unity" },
                locationPathName = "build/Android/TheForgotten_P01_ARM64.apk",
                target = BuildTarget.Android,
                options = BuildOptions.CompressWithLz4HC
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            if (report.summary.result != BuildResult.Succeeded)
                throw new Exception($"Android build failed: {report.summary.result}");

            Debug.Log($"APK built successfully: {report.summary.totalSize / (1024f * 1024f):F1} MB");
        }
    }
}`,
  },
  {
    id: 'gitattributes',
    filename: '.gitattributes',
    language: 'text',
    summary: 'Git LFS tracking rules keeping binary 3D art, textures, and spatial audio out of Git object history.',
    content: `# Normalize line endings for C#, shaders, and configs
* text=auto
*.cs text eol=lf
*.shader text eol=lf
*.hlsl text eol=lf
*.json text eol=lf
*.yml text eol=lf

# Track binary 3D, texture, and audio assets via Git LFS
*.fbx filter=lfs diff=lfs merge=lfs -text
*.glb filter=lfs diff=lfs merge=lfs -text
*.blend filter=lfs diff=lfs merge=lfs -text
*.png filter=lfs diff=lfs merge=lfs -text
*.tga filter=lfs diff=lfs merge=lfs -text
*.exr filter=lfs diff=lfs merge=lfs -text
*.psd filter=lfs diff=lfs merge=lfs -text
*.wav filter=lfs diff=lfs merge=lfs -text
*.ogg filter=lfs diff=lfs merge=lfs -text
*.lighting filter=lfs diff=lfs merge=lfs -text`,
  },
  {
    id: 'input-contract',
    filename: 'shared-contracts/LandscapeInputFrame.cs',
    language: 'csharp',
    summary: 'Shared C# client-to-server input frame struct ensuring clean separation of rendering and match authority.',
    content: `using System;

namespace TheForgotten.Contracts
{
    [Flags]
    public enum ActionFlags : ushort
    {
        None       = 0,
        Sprint     = 1 << 0,
        Crouch     = 1 << 1,
        Flashlight = 1 << 2,
        Interact   = 1 << 3,
        PushToTalk = 1 << 4,
        EquipEmf   = 1 << 5
    }

    public struct LandscapeInputFrame
    {
        public uint Tick;
        public float MoveX;        // Radial-deadzoned [-1, 1]
        public float MoveY;        // Radial-deadzoned [-1, 1]
        public float YawDegrees;   // Clamped camera yaw
        public float PitchDegrees; // Clamped [-78, 78]
        public ActionFlags Actions;
    }
}`,
  },
];

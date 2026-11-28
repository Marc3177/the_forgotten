export type P02LookPresetId =
  | 'clinical-dread'
  | 'moonlit-blackout'
  | 'emergency-amber'
  | 'custom';

export interface P02LightingConfig {
  presetId: P02LookPresetId;
  exposure: number; // 0.85 .. 1.60
  ambientGiIntensity: number; // 0.15 .. 0.90
  reflectionIntensity: number; // 0.05 .. 0.75
  fogDensity: number; // 0.03 .. 0.12
  flashlightLumens: number; // 10 .. 34
  flashlightConeDeg: number; // 28 .. 58
  flashlightColorTempK: number; // 2700 .. 6500
  flickerSeverity: number; // 0.0 .. 1.0
  dustDensity: number; // 0.0 .. 1.0
}

export interface P02AudioMixConfig {
  masterVolume: number; // 0.1 .. 0.8
  roomDroneGain: number; // 0.0 .. 1.0
  ballastHumGain: number; // 0.0 .. 1.0
  footstepReverbTail: number; // 0.1 .. 1.0
  heartbeatGain: number; // 0.2 .. 1.0
  distantDripsEnabled: boolean;
}

export interface P02LookPreset {
  id: Exclude<P02LookPresetId, 'custom'>;
  name: string;
  summary: string;
  config: Omit<P02LightingConfig, 'presetId'>;
}

export interface P02MaterialSpec {
  material: string;
  albedoRange: string;
  roughness: string;
  metalness: string;
  compression: string;
  vramKb: number;
  notes: string;
}

export interface P02SignOffItem {
  id: string;
  title: string;
  criterion: string;
  category: 'Lighting' | 'Materials' | 'Audio' | 'Performance';
}

export interface P02CodeArtifact {
  id: 'lighting' | 'flashlight' | 'audio' | 'warmup';
  filename: string;
  language: string;
  summary: string;
  content: string;
}

export const P02_LOOK_PRESETS: P02LookPreset[] = [
  {
    id: 'clinical-dread',
    name: 'Clinical Dread',
    summary:
      'Calibrated warm 3600K tungsten flashlight slicing through cool moonlit slate GI and flickering green-white hospital fluorescents.',
    config: {
      exposure: 1.18,
      ambientGiIntensity: 0.48,
      reflectionIntensity: 0.36,
      fogDensity: 0.068,
      flashlightLumens: 22,
      flashlightConeDeg: 39,
      flashlightColorTempK: 3600,
      flickerSeverity: 0.78,
      dustDensity: 0.72,
    },
  },
  {
    id: 'moonlit-blackout',
    name: 'Moonlit Blackout',
    summary:
      'Near-total corridor power failure. Deep shadow pools, crisp 5200K tactical LED beam, elevated fog extinction, and heavy puddle speculars.',
    config: {
      exposure: 1.06,
      ambientGiIntensity: 0.26,
      reflectionIntensity: 0.52,
      fogDensity: 0.086,
      flashlightLumens: 26,
      flashlightConeDeg: 34,
      flashlightColorTempK: 5200,
      flickerSeverity: 0.94,
      dustDensity: 0.85,
    },
  },
  {
    id: 'emergency-amber',
    name: 'Emergency Amber',
    summary:
      'Low-voltage backup generator tone with warm 2900K sodium/tungsten bounce, softer fog, and readable silhouettes down the full 30m wing.',
    config: {
      exposure: 1.26,
      ambientGiIntensity: 0.62,
      reflectionIntensity: 0.30,
      fogDensity: 0.056,
      flashlightLumens: 19,
      flashlightConeDeg: 44,
      flashlightColorTempK: 2900,
      flickerSeverity: 0.52,
      dustDensity: 0.58,
    },
  },
];

export const INITIAL_P02_LIGHTING: P02LightingConfig = {
  presetId: 'clinical-dread',
  ...P02_LOOK_PRESETS[0].config,
};

export const INITIAL_P02_AUDIO: P02AudioMixConfig = {
  masterVolume: 0.42,
  roomDroneGain: 0.68,
  ballastHumGain: 0.62,
  footstepReverbTail: 0.74,
  heartbeatGain: 0.80,
  distantDripsEnabled: true,
};

export const P02_MATERIAL_BUDGET: P02MaterialSpec[] = [
  {
    material: 'Peeling Ochre Plaster (Walls)',
    albedoRange: '48–162 sRGB',
    roughness: '0.82–0.94',
    metalness: '0.00',
    compression: 'ASTC 6x6 (1K)',
    vramKb: 460,
    notes: 'Shared modular 3m wall atlas + procedural plaster crack normal/bump.',
  },
  {
    material: 'Grime Linoleum & Wet Puddles',
    albedoRange: '34–118 sRGB',
    roughness: '0.10–0.68',
    metalness: '0.06–0.22',
    compression: 'ASTC 6x6 (1K)',
    vramKb: 512,
    notes: 'Roughness mask drops to 0.10 inside moisture puddles to catch flashlight & moonlight.',
  },
  {
    material: 'Brushed Surgical Steel (Beds/Gurneys)',
    albedoRange: '130–195 sRGB',
    roughness: '0.32–0.50',
    metalness: '0.78',
    compression: 'ASTC 6x6 (512p)',
    vramKb: 168,
    notes: 'Samples local corridor Reflection Probe for clean rim glints in dark wards.',
  },
  {
    material: 'Weathered Oak Door Frames & Desks',
    albedoRange: '42–112 sRGB',
    roughness: '0.72–0.86',
    metalness: '0.04',
    compression: 'ASTC 6x6 (512p)',
    vramKb: 168,
    notes: 'Baked UV2 lightmap padding >= 4px prevents dark bleed on door jambs.',
  },
  {
    material: 'Stained Ward Linen & Pillows',
    albedoRange: '66–142 sRGB',
    roughness: '0.92–0.98',
    metalness: '0.00',
    compression: 'ASTC 8x8 (512p)',
    vramKb: 96,
    notes: 'Zero specular hot spots; relies on baked ambient occlusion under bed rails.',
  },
  {
    material: 'Barred Night Window Glass',
    albedoRange: '24–58 sRGB',
    roughness: '0.20–0.28',
    metalness: '0.25',
    compression: 'Shader + 256p',
    vramKb: 48,
    notes: 'Cool #4F78A8 exterior moonlight rim balances warm interior flashlight.',
  },
];

export const P02_SIGN_OFF_ITEMS: P02SignOffItem[] = [
  {
    id: 'gi-seams',
    title: 'Baked Indirect GI & Lightmap Seams',
    criterion:
      'Directional 512px lightmaps show zero UV2 bleeding or light leaks along corridor baseboards and Rooms 101–103.',
    category: 'Lighting',
  },
  {
    id: 'reflection-probes',
    title: 'Reflection Probes & Wet Floor Specular',
    criterion:
      'Box-projected reflection probes produce subtle realistic glints across steel gurneys and damp linoleum puddles.',
    category: 'Materials',
  },
  {
    id: 'flashlight-shadows',
    title: 'Dynamic Flashlight Shadow Bias & Falloff',
    criterion:
      'Single 1024px PCF SpotLight casts crisp bed/door shadows with zero shadow acne or peter-panning across 22m.',
    category: 'Lighting',
  },
  {
    id: 'spatial-acoustics',
    title: 'Spatial Hospital Audio & Footstep Reverb',
    criterion:
      'Fluorescent ballast buzz syncs with fixture flicker; footsteps carry tile echo; distant pipe drips cue tension.',
    category: 'Audio',
  },
  {
    id: 'pso-warmup',
    title: 'Zero Shader-Compilation Hitches',
    criterion:
      'GraphicsStateCollection / ShaderVariantCollection warmed during loading screen with 0ms mid-corridor stalls.',
    category: 'Performance',
  },
  {
    id: 'moto-g62-budget',
    title: 'Moto G62 5G Visual-to-Frame Sign-Off',
    criterion:
      'Sustained 30–45 FPS at Medium (80% render scale) with <= 12°C thermal rise after 30 minutes.',
    category: 'Performance',
  },
];

export const P02_CODE_ARTIFACTS: P02CodeArtifact[] = [
  {
    id: 'lighting',
    filename: 'client-unity/Assets/Scripts/VisualSlice/LightingAndProbeSetup.cs',
    language: 'csharp',
    summary: 'Applies calibrated URP lighting, baked reflection probes, and ACES color grading.',
    content: `using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace TheForgotten.VisualSlice
{
    public sealed class LightingAndProbeSetup : MonoBehaviour
    {
        [SerializeField] private Volume postProcessVolume;
        [SerializeField] private ReflectionProbe[] corridorProbes;
        [SerializeField] private float environmentIntensity = 0.48f;
        [SerializeField] private float reflectionStrength = 0.36f;
        [SerializeField] private float exponentialFogDensity = 0.068f;

        private void OnEnable()
        {
            RenderSettings.ambientIntensity = environmentIntensity;
            RenderSettings.reflectionIntensity = reflectionStrength;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = exponentialFogDensity;
            RenderSettings.fogColor = new Color(0.028f, 0.035f, 0.043f);

            foreach (var probe in corridorProbes)
            {
                if (probe == null) continue;
                probe.mode = ReflectionProbeMode.Baked;
                probe.boxProjection = true;
                probe.intensity = reflectionStrength * 2.2f;
            }

            if (postProcessVolume != null &&
                postProcessVolume.profile.TryGet(out Tonemapping tonemapping))
            {
                tonemapping.mode.Override(TonemappingMode.ACES);
            }
        }
    }
}`,
  },
  {
    id: 'flashlight',
    filename: 'client-unity/Assets/Scripts/VisualSlice/HorrorFlashlightRig.cs',
    language: 'csharp',
    summary: 'Damped handheld SpotLight with Kelvin tint, shadow budget, and proximity dread flutter.',
    content: `using UnityEngine;

namespace TheForgotten.VisualSlice
{
    [RequireComponent(typeof(Light))]
    public sealed class HorrorFlashlightRig : MonoBehaviour
    {
        [SerializeField] private Transform cameraPivot;
        [SerializeField] private float lagSpeed = 14f;
        [SerializeField] private float baseIntensity = 22f;
        [SerializeField] private float spotAngleDeg = 39f;
        [SerializeField] private float colorTemperatureK = 3600f;

        private Light _spot;
        private bool _isOn = true;

        private void Awake()
        {
            _spot = GetComponent<Light>();
            _spot.type = LightType.Spot;
            _spot.useColorTemperature = true;
            _spot.colorTemperature = colorTemperatureK;
            _spot.spotAngle = spotAngleDeg;
            _spot.innerSpotAngle = spotAngleDeg * 0.55f;
            _spot.shadows = LightShadows.Soft;
            _spot.shadowBias = 0.04f;
            _spot.shadowNormalBias = 0.35f;
        }

        public void TickRig(float deltaTime, float creatureDistanceMeters)
        {
            if (cameraPivot != null)
            {
                transform.position = cameraPivot.TransformPoint(new Vector3(0.16f, -0.14f, 0.05f));
                transform.rotation = Quaternion.Slerp(
                    transform.rotation,
                    cameraPivot.rotation,
                    1f - Mathf.Exp(-lagSpeed * deltaTime));
            }

            if (!_isOn)
            {
                _spot.intensity = 0f;
                return;
            }

            // Subtle paranormal electromagnetic flutter when entity closes within 8m
            float dread = Mathf.Clamp01((8.0f - creatureDistanceMeters) / 6.5f);
            float flutter = dread > 0.01f
                ? 1f - dread * 0.42f * Mathf.PerlinNoise(Time.time * 28f, 0.37f)
                : 1f;
            _spot.intensity = baseIntensity * flutter;
        }

        public void Toggle() => _isOn = !_isOn;
    }
}`,
  },
  {
    id: 'audio',
    filename: 'client-unity/Assets/Scripts/VisualSlice/SpatialHospitalAudioZone.cs',
    language: 'csharp',
    summary: 'Spatialized corridor acoustics: ballast hum sync, tile reverb, and distant ward drips.',
    content: `using UnityEngine;

namespace TheForgotten.VisualSlice
{
    public sealed class SpatialHospitalAudioZone : MonoBehaviour
    {
        [SerializeField] private AudioReverbZone corridorReverb;
        [SerializeField] private AudioSource ballastHumSource;
        [SerializeField] private AudioSource footstepSource;
        [SerializeField] private AudioClip[] tileFootsteps;
        [SerializeField] private float reverbDecaySeconds = 1.45f;

        private void Start()
        {
            if (corridorReverb != null)
            {
                corridorReverb.reverbPreset = AudioReverbPreset.User;
                corridorReverb.decayTime = reverbDecaySeconds;
                corridorReverb.reflections = -750;
                corridorReverb.reverb = 220;
            }
        }

        public void SyncBallastFlicker(float normalizedFlickerFactor)
        {
            if (ballastHumSource == null) return;
            ballastHumSource.volume = Mathf.Lerp(0.16f, 0.04f, normalizedFlickerFactor);
            ballastHumSource.pitch = Mathf.Lerp(0.94f, 1.02f, normalizedFlickerFactor);
        }

        public void PlayTileFootstep(bool sprinting)
        {
            if (footstepSource == null || tileFootsteps.Length == 0) return;
            var clip = tileFootsteps[Random.Range(0, tileFootsteps.Length)];
            footstepSource.pitch = Random.Range(0.92f, 1.08f);
            footstepSource.PlayOneShot(clip, sprinting ? 0.85f : 0.48f);
        }
    }
}`,
  },
  {
    id: 'warmup',
    filename: 'client-unity/Assets/Scripts/VisualSlice/ShaderWarmupPreloader.cs',
    language: 'csharp',
    summary: 'Eliminates mid-corridor Vulkan/GLES3 shader compilation hitches before play starts.',
    content: `using System.Collections;
using UnityEngine;

namespace TheForgotten.VisualSlice
{
    public sealed class ShaderWarmupPreloader : MonoBehaviour
    {
        [SerializeField] private ShaderVariantCollection corridorVariants;
        [SerializeField] private int variantsPerFrame = 16;

        public bool IsWarmedUp { get; private set; }

        private IEnumerator Start()
        {
            if (corridorVariants == null || corridorVariants.isWarmedUp)
            {
                IsWarmedUp = true;
                yield break;
            }

            // Incremental warmup prevents Android ANR watchdog timeout on Moto G62 5G
            while (!corridorVariants.WarmUpProgressively(variantsPerFrame))
            {
                yield return null;
            }

            IsWarmedUp = true;
        }
    }
}`,
  },
];

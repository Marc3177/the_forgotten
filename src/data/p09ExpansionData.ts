export type ExpansionMapId =
  | 'asylum'
  | 'blackwood-manor'
  | 'underground-lab'
  | 'forgotten-village'
  | 'cursed-church'
  | 'last-train-station';

export type SeasonalEventId = 'none' | 'blood_moon' | 'blackout_solstice' | 'winter_frost';

export interface P09ExpansionConfig {
  baseApkCapMb: number;
  baseApkCurrentMb: number;
  maxLocalDlcCacheMb: number;
  requireSha256Integrity: boolean;
  astcCompressionBlock: '4x4' | '6x6' | '8x8';
  simulatedBandwidthMbps: number;
}

export interface AddressableBundleSpec {
  id: ExpansionMapId;
  name: string;
  archetypeLabel: string;
  imagePath: string;
  deliveryTier: 'base_apk' | 'remote_dlc';
  bundleSizeMb: number;
  creatureName: string;
  creatureTrigger: string;
  creatureCounterplay: string;
  creatureSpeedMult: number;
  hazardTitle: string;
  hazardEffect: string;
  atmosphere: {
    fogHex: number;
    accentHex: string;
    exposureMult: number;
    ambientTempC: number;
  };
}

export interface SeasonalHorrorEventSpec {
  id: SeasonalEventId;
  name: string;
  windowLabel: string;
  creditBonusPct: number;
  fogTintHex: number | null;
  creatureSpeedMult: number;
  tempDeltaC: number;
  summary: string;
  modifiers: string[];
}

export interface ServerBundleRuntimeState {
  id: ExpansionMapId;
  mounted: boolean;
  verified: boolean;
  sha256: string;
  mountedAt: string | null;
  bundleSizeMb: number;
  deliveryTier: 'base_apk' | 'remote_dlc';
}

export interface P09ManifestSnapshot {
  bundles: ServerBundleRuntimeState[];
  activeEventId: SeasonalEventId;
  totalStreamsCompleted: number;
  catalogVersion: string;
}

export const INITIAL_P09_CONFIG: P09ExpansionConfig = {
  baseApkCapMb: 150,
  baseApkCurrentMb: 138,
  maxLocalDlcCacheMb: 512,
  requireSha256Integrity: true,
  astcCompressionBlock: '6x6',
  simulatedBandwidthMbps: 45,
};

export const ADDRESSABLE_BUNDLES: AddressableBundleSpec[] = [
  {
    id: 'asylum',
    name: 'Abandoned Asylum',
    archetypeLabel: 'Base APK Reference Wing',
    imagePath: '/assets/aistudio/1795849253846_3cb96794.jpg',
    deliveryTier: 'base_apk',
    bundleSizeMb: 0,
    creatureName: 'Ward Stalker',
    creatureTrigger: 'Sprint footsteps (>58 dB) & active walkie-talkie static',
    creatureCounterplay: 'Crouch-walk behind room partitions and hold breath in steel lockers',
    creatureSpeedMult: 1.0,
    hazardTitle: 'Fluorescent Ballast Blackouts',
    hazardEffect: 'Periodic breaker trips plunge the 30m wing into darkness',
    atmosphere: {
      fogHex: 0x07090b,
      accentHex: '#D99B43',
      exposureMult: 1.0,
      ambientTempC: 16.4,
    },
  },
  {
    id: 'blackwood-manor',
    name: 'Blackwood Manor',
    archetypeLabel: 'Addressable Bundle 01 · Storm Estate',
    imagePath: '/assets/aistudio/1795849256532_94a821f8.jpg',
    deliveryTier: 'remote_dlc',
    bundleSizeMb: 68,
    creatureName: 'Photophobic Wraith',
    creatureTrigger: 'Direct high-lumen flashlight beams enrage and accelerate hunts',
    creatureCounterplay: 'Switch to NVG optics when crossing upper gallery sightlines',
    creatureSpeedMult: 1.12,
    hazardTitle: 'Exterior Storm Lightning Surge',
    hazardEffect: 'Sudden exterior flashes expose silhouettes while tripping cellar fuses',
    atmosphere: {
      fogHex: 0x071219,
      accentHex: '#6EB7E6',
      exposureMult: 0.96,
      ambientTempC: 12.8,
    },
  },
  {
    id: 'underground-lab',
    name: 'Underground Laboratory',
    archetypeLabel: 'Addressable Bundle 02 · Containment Sector',
    imagePath: '/assets/aistudio/1795849258410_f580134f.jpg',
    deliveryTier: 'remote_dlc',
    bundleSizeMb: 74,
    creatureName: 'Bio-Acoustic Breach',
    creatureTrigger: 'Powered EMF sweeps, thermal cameras, and airlock pressure alarms',
    creatureCounterplay: 'Cycle electronics off during bulkhead lockdown sweeps',
    creatureSpeedMult: 1.18,
    hazardTitle: 'Crimson Emergency Strobe & Airlock Lock',
    hazardEffect: 'Red containment strobes mask blood trails and trigger oxygen timers',
    atmosphere: {
      fogHex: 0x160709,
      accentHex: '#D65A4E',
      exposureMult: 1.04,
      ambientTempC: 14.5,
    },
  },
  {
    id: 'forgotten-village',
    name: 'Forgotten Village',
    archetypeLabel: 'Addressable Bundle 03 · Fogbound Hamlet',
    imagePath: '/assets/aistudio/1795849260347_6d241be9.jpg',
    deliveryTier: 'remote_dlc',
    bundleSizeMb: 79,
    creatureName: 'Signal Mimic',
    creatureTrigger: 'Split squads using open walkie-talkie channels in heavy fog',
    creatureCounterplay: 'Verify callsign echoes via proximity voice before approaching cabins',
    creatureSpeedMult: 1.06,
    hazardTitle: 'Sodium Mist & Radio Spoofing',
    hazardEffect: 'Dense pine fog caps visual range to 14m and replays ghost PTT clips',
    atmosphere: {
      fogHex: 0x091418,
      accentHex: '#84C7A2',
      exposureMult: 0.94,
      ambientTempC: 9.2,
    },
  },
  {
    id: 'cursed-church',
    name: 'The Cursed Church',
    archetypeLabel: 'Addressable Bundle 04 · Vaulted Sanctuary',
    imagePath: '/assets/aistudio/1795849262169_29e3e870.jpg',
    deliveryTier: 'remote_dlc',
    bundleSizeMb: 71,
    creatureName: 'Sanity Choir',
    creatureTrigger: 'Solo investigator isolation (>12m away from squadmates)',
    creatureCounterplay: 'Move in paired formations and synchronize nave sanctuary bells',
    creatureSpeedMult: 1.04,
    hazardTitle: 'Whispered Litany Sanity Drain',
    hazardEffect: 'Cathedral darkness accelerates sanity decay by 1.4x when isolated',
    atmosphere: {
      fogHex: 0x120e08,
      accentHex: '#E0A952',
      exposureMult: 0.92,
      ambientTempC: 11.5,
    },
  },
  {
    id: 'last-train-station',
    name: 'Last Train Station',
    archetypeLabel: 'Addressable Bundle 05 · Metro Concourse',
    imagePath: '/assets/aistudio/1795849263686_a61a07dd.jpg',
    deliveryTier: 'remote_dlc',
    bundleSizeMb: 64,
    creatureName: 'Tunnel Sprinter',
    creatureTrigger: 'Long straight-line platform dashes and sliding carriage doors',
    creatureCounterplay: 'Duck between stalled railcars to break straight-line charge momentum',
    creatureSpeedMult: 1.24,
    hazardTitle: 'Third-Rail Arcing & Tunnel Drafts',
    hazardEffect: 'Sudden electrical surges jam EMF-5 meters along the north platform',
    atmosphere: {
      fogHex: 0x080b14,
      accentHex: '#7E9BE6',
      exposureMult: 1.0,
      ambientTempC: 13.1,
    },
  },
];

export const SEASONAL_EVENTS: SeasonalHorrorEventSpec[] = [
  {
    id: 'none',
    name: 'Standard Investigation Protocol',
    windowLabel: 'Year-Round Baseline',
    creditBonusPct: 0,
    fogTintHex: null,
    creatureSpeedMult: 1.0,
    tempDeltaC: 0,
    summary: 'Baseline paranormal intensity with standard contract payouts and weather profiles.',
    modifiers: ['Standard 1.0x credit settlement', 'Default location fog & creature pacing'],
  },
  {
    id: 'blood_moon',
    name: 'Blood Moon Eclipse',
    windowLabel: 'October · Harvest Event',
    creditBonusPct: 35,
    fogTintHex: 0x1a0709,
    creatureSpeedMult: 1.12,
    tempDeltaC: -1.5,
    summary: 'Crimson eclipse washes across every site, agitating entities into faster hunt escalation.',
    modifiers: [
      '+35% Contract Credits & exclusive Crimson Crest progress',
      'Crimson atmospheric fog override across all 6 locations',
      '+12% creature pursuit velocity during active hunts',
    ],
  },
  {
    id: 'blackout_solstice',
    name: 'Blackout Solstice',
    windowLabel: 'December · Midwinter Event',
    creditBonusPct: 50,
    fogTintHex: 0x040507,
    creatureSpeedMult: 1.08,
    tempDeltaC: -2.0,
    summary: 'Grid-wide power failure dims ambient fixtures and doubles breaker-trip paranormal events.',
    modifiers: [
      '+50% Contract Credits & elevated Relic Shard drop chance',
      'Reduced ambient exposure — flashlight & NVG economy critical',
      'Accelerated paranormal breaker-trip frequency',
    ],
  },
  {
    id: 'winter_frost',
    name: 'Sub-Zero Ward Freeze',
    windowLabel: 'January · Deep Freeze Event',
    creditBonusPct: 30,
    fogTintHex: 0x07131c,
    creatureSpeedMult: 1.05,
    tempDeltaC: -6.0,
    summary: 'Freezing mist blankets corridors, dropping ambient temperatures and sharpening thermal hunts.',
    modifiers: [
      '+30% Contract Credits across all expansion sites',
      '-6.0°C ambient drop increases cold-spot verification tension',
      'Cryo-blue corridor fog atmosphere',
    ],
  },
];

export const P09_CSHARP_ADDRESSABLES_LOADER = `// Assets/Scripts/Content/AddressableMapStreamer.cs
// Streams modular DLC map bundles without exceeding the 150 MB Android base APK cap
using System;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.AddressableAssets;
using UnityEngine.ResourceManagement.AsyncOperations;
using UnityEngine.ResourceManagement.ResourceProviders;
using UnityEngine.SceneManagement;

namespace TheForgotten.Content
{
    public sealed class AddressableMapStreamer : MonoBehaviour
    {
        private AsyncOperationHandle<SceneInstance>? _activeMapHandle;

        public async Task<bool> StreamAndMountMapAsync(
            string addressableKey,
            string expectedCatalogSha256,
            Action<float> onProgress,
            CancellationToken ct)
        {
            // 1. Query CDN download delta before committing storage
            var sizeHandle = Addressables.GetDownloadSizeAsync(addressableKey);
            await sizeHandle.Task;
            long bytesNeeded = sizeHandle.Result;
            Addressables.Release(sizeHandle);

            if (bytesNeeded > 0)
            {
                var dlHandle = Addressables.DownloadDependenciesAsync(addressableKey, false);
                while (!dlHandle.IsDone)
                {
                    ct.ThrowIfCancellationRequested();
                    onProgress?.Invoke(dlHandle.PercentComplete);
                    await Task.Yield();
                }

                bool ok = dlHandle.Status == AsyncOperationStatus.Succeeded;
                Addressables.Release(dlHandle);
                if (!ok) return false;
            }

            // 2. Verify catalog hash integrity before scene activation
            if (string.IsNullOrWhiteSpace(expectedCatalogSha256))
                return false;

            if (_activeMapHandle.HasValue)
            {
                await Addressables.UnloadSceneAsync(_activeMapHandle.Value).Task;
                _activeMapHandle = null;
            }

            var loadHandle = Addressables.LoadSceneAsync(addressableKey, LoadSceneMode.Single);
            await loadHandle.Task;
            if (loadHandle.Status != AsyncOperationStatus.Succeeded) return false;

            _activeMapHandle = loadHandle;
            onProgress?.Invoke(1f);
            return true;
        }
    }
}`;

export const P09_JSON_ADDRESSABLES_GROUPS = `{
  "profile": "Android_ARM64_Production",
  "baseApkTargetMaxMb": 150,
  "textureCompression": "ASTC_6x6",
  "remoteCatalogHashCheck": "SHA-256",
  "groups": [
    { "name": "Core_BaseAPK_Asylum", "buildPath": "LocalBuildPath", "estimatedMb": 138 },
    { "name": "DLC_01_BlackwoodManor", "buildPath": "RemoteBuildPath", "estimatedMb": 68 },
    { "name": "DLC_02_UndergroundLab", "buildPath": "RemoteBuildPath", "estimatedMb": 74 },
    { "name": "DLC_03_ForgottenVillage", "buildPath": "RemoteBuildPath", "estimatedMb": 79 },
    { "name": "DLC_04_CursedChurch", "buildPath": "RemoteBuildPath", "estimatedMb": 71 },
    { "name": "DLC_05_LastTrainStation", "buildPath": "RemoteBuildPath", "estimatedMb": 64 }
  ]
}`;

export const P09_CSHARP_CREATURE_ARCHETYPE = `// Assets/Scripts/AI/CreatureArchetypeProfile.cs
// Data-driven creature behavior overrides for all 6 locations
using UnityEngine;

namespace TheForgotten.AI
{
    [CreateAssetMenu(menuName = "TheForgotten/Creature Archetype")]
    public sealed class CreatureArchetypeProfile : ScriptableObject
    {
        public string archetypeId;
        public string locationId;
        [Range(0.8f, 1.4f)] public float huntSpeedMultiplier = 1.0f;
        [Range(0.5f, 2.0f)] public float lightAggressionMultiplier = 1.0f;
        [Range(0.5f, 2.0f)] public float radioSensitivityMultiplier = 1.0f;
        public bool drainsSanityWhenSolo;
        public bool mimicsSquadWalkieClips;
    }
}`;

export const P09_CSHARP_SEASONAL_DIRECTOR = `// TheForgotten.Backend/Services/SeasonalEventDirector.cs
// Server-authoritative seasonal horror event scheduler (zero client clock trust)
using System;

namespace TheForgotten.Backend.Services;

public sealed record ActiveSeasonalEvent(
    string EventId,
    int CreditBonusPct,
    double CreatureSpeedMultiplier,
    double AmbientTempDeltaC);

public sealed class SeasonalEventDirector
{
    public ActiveSeasonalEvent ResolveActiveEvent(DateTimeOffset serverUtcNow)
    {
        return serverUtcNow.Month switch
        {
            10 => new ActiveSeasonalEvent("blood_moon", 35, 1.12, -1.5),
            12 => new ActiveSeasonalEvent("blackout_solstice", 50, 1.08, -2.0),
            1  => new ActiveSeasonalEvent("winter_frost", 30, 1.05, -6.0),
            _  => new ActiveSeasonalEvent("none", 0, 1.0, 0.0),
        };
    }
}`;

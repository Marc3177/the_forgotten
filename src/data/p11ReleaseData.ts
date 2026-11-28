export type PlayTrackId =
  | 'internal'
  | 'closed_beta'
  | 'production_staged_20'
  | 'production_100';

export type PlayComplianceId =
  | 'aab_64bit_arm64'
  | 'target_sdk_api35'
  | 'age_rating_pegi16'
  | 'data_safety_voice'
  | 'zero_p2w_monetization'
  | 'store_listing_assets';

export type IncidentScenarioId =
  | 'launch_traffic_surge'
  | 'voice_sfu_degradation'
  | 'postgres_failover'
  | 'client_crash_regression';

export type BetaDifficultyPresetId = 'accessible' | 'balanced_launch' | 'hardcore_horror';

export interface P11ReleaseConfig {
  difficultyPreset: BetaDifficultyPresetId;
  huntSpeedScale: number;
  sanityDrainScale: number;
  flashlightBatteryScale: number;
  autoscaleMinNodes: number;
  autoscaleMaxNodes: number;
  simulatedLaunchPlayers: number;
  targetD1RetentionPct: number;
  targetD7RetentionPct: number;
}

export interface ClosedBetaWaveSpec {
  id: string;
  waveName: string;
  testers: number;
  devicesSummary: string;
  d1RetentionPct: number;
  d7RetentionPct: number;
  extractionRatePct: number;
  avgSessionMin: number;
  crashFreePct: number;
  keyFinding: string;
}

export interface PlayComplianceCheckSpec {
  id: PlayComplianceId;
  title: string;
  category: 'Binary' | 'Policy' | 'Privacy' | 'Storefront';
  requirement: string;
  evidenceNote: string;
}

export interface IncidentPlaybookSpec {
  id: IncidentScenarioId;
  title: string;
  severity: 'SEV-1' | 'SEV-2';
  triggerAlert: string;
  targetRtoSec: number;
  runbookSteps: string[];
}

export interface RegionalClusterPool {
  region: string;
  activeNodes: number;
  maxNodes: number;
  concurrentPlayers: number;
  activeMatches: number;
  utilizationPct: number;
  p99LatencyMs: number;
  healthy: boolean;
}

export interface IncidentDrillRecord {
  id: string;
  scenarioId: IncidentScenarioId;
  title: string;
  severity: 'SEV-1' | 'SEV-2';
  measuredRtoSec: number;
  stepsCompleted: number;
  outcomeSummary: string;
  executedAtIso: string;
}

export interface P11ReleaseSnapshot {
  appVersionName: string;
  versionCode: number;
  aabFileName: string;
  aabSizeMb: number;
  aabSha256: string;
  activeTrack: PlayTrackId;
  rolloutPercentage: number;
  complianceVerified: Record<PlayComplianceId, boolean>;
  currentConcurrentPlayers: number;
  totalActiveNodes: number;
  clusterPools: RegionalClusterPool[];
  autoscaleVerified: boolean;
  incidentDrillVerified: boolean;
  incidentHistory: IncidentDrillRecord[];
  launchedAtIso: string | null;
}

export const INITIAL_P11_CONFIG: P11ReleaseConfig = {
  difficultyPreset: 'balanced_launch',
  huntSpeedScale: 1.0,
  sanityDrainScale: 1.0,
  flashlightBatteryScale: 1.0,
  autoscaleMinNodes: 4,
  autoscaleMaxNodes: 20,
  simulatedLaunchPlayers: 1600,
  targetD1RetentionPct: 42,
  targetD7RetentionPct: 18,
};

export const CLOSED_BETA_WAVES: ClosedBetaWaveSpec[] = [
  {
    id: 'wave-1',
    waveName: 'Wave 1 · Internal QA & Friends',
    testers: 48,
    devicesSummary: 'Moto G62 5G, Pixel 7a, Galaxy A54',
    d1RetentionPct: 54.2,
    d7RetentionPct: 29.1,
    extractionRatePct: 46.5,
    avgSessionMin: 34,
    crashFreePct: 99.42,
    keyFinding: 'Hunt speed in narrow Asylum wards slightly punitive for first-time solo players; tuned stamina recovery +10%.',
  },
  {
    id: 'wave-2',
    waveName: 'Wave 2 · Mid-Range Android Field Beta',
    testers: 320,
    devicesSummary: '68% Snapdragon 695 / Helio G85 · 4G & Wi-Fi',
    d1RetentionPct: 48.6,
    d7RetentionPct: 24.4,
    extractionRatePct: 58.2,
    avgSessionMin: 39,
    crashFreePct: 99.69,
    keyFinding: 'Spatial voice occlusion & walkie static feedback praised; reduced default shader warm-up stall to < 1.2s.',
  },
  {
    id: 'wave-3',
    waveName: 'Wave 3 · Pre-Launch Closed Beta Cohort',
    testers: 1850,
    devicesSummary: 'Global 3-region matchmaking (AP / EU / US)',
    d1RetentionPct: 47.4,
    d7RetentionPct: 22.8,
    extractionRatePct: 61.0,
    avgSessionMin: 42,
    crashFreePct: 99.81,
    keyFinding: '4-player co-op extraction pacing hit target tension curve; Addressables Blackwood Manor DLC streamed cleanly over 4G.',
  },
];

export const PLAY_COMPLIANCE_SPECS: PlayComplianceCheckSpec[] = [
  {
    id: 'aab_64bit_arm64',
    title: 'Signed ARM64 App Bundle (.aab) <= 150 MB',
    category: 'Binary',
    requirement: 'Play App Signing key enrolled, ARM64-v8a IL2CPP symbols uploaded, base install pack 138 MB.',
    evidenceNote: 'the-forgotten-v1.0.0-arm64.aab verified via bundletool + SHA-256 digest',
  },
  {
    id: 'target_sdk_api35',
    title: 'Android 15 (API 35) & 16 KB Page-Size Alignment',
    category: 'Binary',
    requirement: 'targetSdkVersion 35, Vulkan/GLES 3.2 manifest declarations, 16 KB ELF native library alignment.',
    evidenceNote: 'Verified on Android 15 emulator & Moto G62 5G reference handset',
  },
  {
    id: 'age_rating_pegi16',
    title: 'IARC Age Rating (PEGI 16 / ESRB M-Horror)',
    category: 'Policy',
    requirement: 'Psychological horror, fear intensity, and online voice interaction disclosures certified.',
    evidenceNote: 'IARC certificate #TF-2026-8841 attached to Play Console questionnaire',
  },
  {
    id: 'data_safety_voice',
    title: 'Play Data Safety & Ephemeral Voice Disclosure',
    category: 'Privacy',
    requirement: 'Declares TLS transit encryption, zero voice audio persistence, and web account deletion route.',
    evidenceNote: 'LiveKit SFU processes audio in-RAM only; PostgreSQL deletion API tested',
  },
  {
    id: 'zero_p2w_monetization',
    title: 'Optional Cosmetics Only (Zero Pay-To-Win Audit)',
    category: 'Policy',
    requirement: 'All Google Play Billing SKUs map exclusively to visual casings, uniforms, and badges.',
    evidenceNote: 'Verified against P08 Cosmetics table isolation & gameplayStatDelta = None',
  },
  {
    id: 'store_listing_assets',
    title: 'Storefront Graphic Kit & Landscape Screenshots',
    category: 'Storefront',
    requirement: '1024×500 feature graphic, 6 landscape location screenshots, 512px adaptive icon, privacy URL.',
    evidenceNote: 'All 6 horror locations captured at 1080p landscape without debug telemetry',
  },
];

export const PLAY_TRACK_OPTIONS: {
  id: PlayTrackId;
  label: string;
  rolloutPct: number;
  summary: string;
}[] = [
  {
    id: 'internal',
    label: 'Internal Test Track',
    rolloutPct: 0,
    summary: 'QA & developer sign-off build (up to 100 testers).',
  },
  {
    id: 'closed_beta',
    label: 'Closed Beta Track',
    rolloutPct: 5,
    summary: '1,850 opt-in investigators across AP, EU, and US regions.',
  },
  {
    id: 'production_staged_20',
    label: 'Production · 20% Staged Rollout',
    rolloutPct: 20,
    summary: 'Controlled public Google Play launch while watching Crashlytics & P99.',
  },
  {
    id: 'production_100',
    label: 'Production · 100% Global Launch',
    rolloutPct: 100,
    summary: 'Full worldwide Android availability with active autoscaling & on-call pager.',
  },
];

export const INCIDENT_PLAYBOOKS: IncidentPlaybookSpec[] = [
  {
    id: 'launch_traffic_surge',
    title: 'Launch-Day Player Surge (4x Concurrent Spike)',
    severity: 'SEV-2',
    triggerAlert: 'ActiveMatchesUtilization > 80% for 2m across ap-south-1 / eu-central-1',
    targetRtoSec: 45,
    runbookSteps: [
      'Autoscaler spawns warm headless Linux dedicated server containers up to regional maxNodes.',
      'Nginx & Redis Matchmaker rebalance overflow lobbies to lowest-RTT healthy region.',
      'Confirm P99 API latency stays < 120ms and 30Hz tick stays <= 22ms.',
    ],
  },
  {
    id: 'voice_sfu_degradation',
    title: 'LiveKit Voice SFU Packet Loss Spike',
    severity: 'SEV-2',
    triggerAlert: 'WebRTC voice jitter > 85ms or mouth-to-ear latency > 180ms',
    targetRtoSec: 60,
    runbookSteps: [
      'Isolate degraded SFU edge node without interrupting 30Hz UDP game simulation.',
      'Shift new squad voice tokens to standby SFU pool and drop Opus bitrate 24 -> 16 kbps.',
      'Notify clients gracefully via walkie-static cue while re-establishing ICE transport.',
    ],
  },
  {
    id: 'postgres_failover',
    title: 'Primary PostgreSQL High-Availability Failover',
    severity: 'SEV-1',
    triggerAlert: 'Primary DB heartbeat timeout > 10s or replication lag > 5s',
    targetRtoSec: 35,
    runbookSteps: [
      'Promote synchronous warm standby PostgreSQL replica and flip PgBouncer connection string.',
      'Dedicated game servers buffer match settlement payloads with idempotency keys during failover.',
      'Replay buffered WalletLedger settlements with zero duplicate XP or credit grants.',
    ],
  },
  {
    id: 'client_crash_regression',
    title: 'Android Crash-Free Rate Drop Below 99.5%',
    severity: 'SEV-1',
    triggerAlert: 'CrashFreeSessionRateBelowSLO (< 99.5% over 15m rolling window)',
    targetRtoSec: 90,
    runbookSteps: [
      'Halt Google Play staged rollout immediately via Play Developer API.',
      'Trigger P10 zero-downtime server rollback if caused by backend schema/manifest mismatch.',
      'Push hotfix Addressables catalog override or patched AAB build to Internal -> Production.',
    ],
  },
];

export const P11_FASTLANE_PLAY_LANE = `# play_release_lane.rb — Fastlane Automated Google Play AAB Staged Rollout
default_platform(:android)

platform :android do
  desc "Upload signed ARM64 AAB + IL2CPP native debug symbols to Google Play"
  lane :promote_staged_release do |options|
    rollout = (options[:rollout] || "0.20").to_f

    upload_to_play_store(
      track: "production",
      release_status: "inProgress",
      rollout: rollout.to_s,
      aab: "Builds/Android/the-forgotten-v1.0.0-arm64.aab",
      mapping_paths: ["Builds/Android/symbols-arm64.zip"],
      skip_upload_metadata: false,
      skip_upload_images: false,
      skip_upload_screenshots: false,
      validate_only: false
    )
  end
end
`;

export const P11_PLAY_DATA_SAFETY_JSON = `{
  "packageName": "com.theforgotten.horror",
  "targetSdkVersion": 35,
  "minSdkVersion": 26,
  "supportedAbis": ["arm64-v8a"],
  "iarcAgeRating": {
    "pegi": "PEGI 16",
    "esrb": "Teen / Mature Horror Advisory",
    "interactiveElements": ["Users Interact (Voice/Squad)", "Optional Cosmetic Purchases"]
  },
  "dataSafety": {
    "encryptedInTransit": true,
    "accountDeletionEndpoint": "https://api.theforgotten.game/account/delete",
    "voiceAudioPersistedOnServer": false,
    "thirdPartyAdSdks": [],
    "payToWinMechanics": false
  }
}
`;

export const P11_CLUSTER_AUTOSCALER_YAML = `# cluster_autoscaler.yaml — Dedicated Horror Match Server Horizontal Autoscaler
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: the-forgotten-dedicated-server
  namespace: production-matches
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: unity-linux-dedicated-server
  minReplicas: 4
  maxReplicas: 20
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 15
      policies:
        - type: Percent
          value: 100
          periodSeconds: 30
    scaleDown:
      stabilizationWindowSeconds: 300 # Respects 180s SIGTERM graceful match drain
      policies:
        - type: Pods
          value: 2
          periodSeconds: 120
  metrics:
    - type: Pods
      pods:
        metric:
          name: active_coop_matches_utilization_pct
        target:
          type: AverageValue
          averageValue: "70"
`;

export const P11_INCIDENT_RUNBOOK_MD = `# The Forgotten — Production LiveOps Incident Runbook (v1.0)

## On-Call Escalation Thresholds
- **SEV-1 (Page Immediately):** Crash-free session rate < 99.5%, PostgreSQL primary unreachable, or auth token validation errors > 1%.
- **SEV-2 (15-Min Response):** P99 API latency > 120ms, LiveKit voice latency > 180ms, or 30Hz dedicated server tick > 22ms.

## Standard Mitigation Sequence
1. **Verify Telemetry:** Check Grafana P10/P11 Launch Dashboard (crash-free rate, active squads, regional node CPU, Redis queue depth).
2. **Contain Blast Radius:** Halt Google Play staged rollout (if client regression) or drain affected Linux dedicated node via \`POST /api/p10/nodes/drain\` (0 dropped contracts).
3. **Preserve Player Integrity:** Never force-kill active match containers; allow 180s SIGTERM drain and rely on idempotent \`WalletLedger\` settlement retries.
4. **Post-Incident Audit:** Record root cause, RTO, and follow-up test case in \`AuditLogs\` within 24 hours.
`;

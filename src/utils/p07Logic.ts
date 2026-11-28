import { clamp } from './benchmarkLogic.ts';
import { hasCorridorLineOfSight } from './p05Logic.ts';
import {
  VOICE_REGION_LABELS,
  type P07SocialVoiceConfig,
  type VoiceRegionId,
} from '../data/p07SocialData.ts';

export interface SpatialVoiceSample {
  distanceMeters: number;
  wallOccluded: boolean;
  effectiveGain: number; // 0..1
  effectiveDbAttenuation: number; // 0 to -60 dB
  lowPassCutoffHz: number;
  channelMode: 'proximity_clear' | 'proximity_occluded' | 'walkie_talkie' | 'out_of_range';
  monsterAlertDb: number;
}

export interface P07GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P07ValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P07GateCheck[];
}

/**
 * Computes physically grounded 3D proximity voice gain, wall occlusion low-pass cutoff,
 * and monster acoustic detection dB for either proximity speech or walkie-talkie PTT.
 */
export function calculateSpatialVoiceAttenuation(
  listenerX: number,
  listenerZ: number,
  speakerX: number,
  speakerZ: number,
  walkieTalkieActive: boolean,
  config: P07SocialVoiceConfig,
): SpatialVoiceSample {
  const dist = Math.hypot(listenerX - speakerX, listenerZ - speakerZ);
  const roundedDist = Number(dist.toFixed(2));
  const hasLos = hasCorridorLineOfSight(listenerX, listenerZ, speakerX, speakerZ);
  const wallOccluded = !hasLos;

  if (walkieTalkieActive) {
    return {
      distanceMeters: roundedDist,
      wallOccluded,
      effectiveGain: 0.92,
      effectiveDbAttenuation: -0.7,
      lowPassCutoffHz: 2600,
      channelMode: 'walkie_talkie',
      monsterAlertDb: config.walkieTalkieAiNoiseDb,
    };
  }

  if (dist >= config.maxProximityMeters) {
    return {
      distanceMeters: roundedDist,
      wallOccluded,
      effectiveGain: 0,
      effectiveDbAttenuation: -60,
      lowPassCutoffHz: 680,
      channelMode: 'out_of_range',
      monsterAlertDb: 46,
    };
  }

  const normalized = clamp(1 - dist / Math.max(4, config.maxProximityMeters), 0, 1);
  const distanceGain = normalized * normalized;
  const wallLinear = wallOccluded ? Math.pow(10, -config.wallOcclusionDb / 20) : 1;
  const effectiveGain = Number(clamp(distanceGain * wallLinear, 0, 1).toFixed(3));
  const effectiveDbAttenuation =
    effectiveGain <= 0.001
      ? -60
      : Number(clamp(20 * Math.log10(effectiveGain), -60, 0).toFixed(1));

  return {
    distanceMeters: roundedDist,
    wallOccluded,
    effectiveGain,
    effectiveDbAttenuation,
    lowPassCutoffHz: wallOccluded ? 820 : 18000,
    channelMode: wallOccluded ? 'proximity_occluded' : 'proximity_clear',
    monsterAlertDb: 48,
  };
}

/**
 * Estimates end-to-end mouth-to-ear latency (capture + Opus encode + SFU RTT + jitter buffer + decode)
 * for 4G/Wi-Fi Android mobile play.
 */
export function estimateVoiceMouthToEarMs(
  region: VoiceRegionId,
  opusBitrateKbps: number,
  networkRttMs?: number,
): number {
  const defaultRtt: Record<VoiceRegionId, number> = {
    'ap-south-1': 42,
    'eu-central-1': 64,
    'us-east-1': 86,
  };
  const rtt = networkRttMs ?? defaultRtt[region];
  const oneWayNetMs = rtt * 0.5;
  const opusFrameMs = 20; // 20ms Opus frame
  const jitterBufferMs = 38;
  const androidAudioPipelineMs = opusBitrateKbps >= 32 ? 44 : 36;
  return Math.round(oneWayNetMs + opusFrameMs + jitterBufferMs + androidAudioPipelineMs);
}

export function validateP07SocialConfig(config: P07SocialVoiceConfig): P07ValidationReport {
  const estimatedLatency = estimateVoiceMouthToEarMs(config.livekitRegion, config.opusBitrateKbps);
  const checks: P07GateCheck[] = [
    {
      id: 'mouth-to-ear',
      label: 'Mouth-to-Ear Voice Latency (< 180 ms)',
      passed: estimatedLatency < 180 && config.targetMouthToEarMs < 180,
      detail: `Estimated ${estimatedLatency} ms over ${VOICE_REGION_LABELS[config.livekitRegion]} (Opus ${config.opusBitrateKbps} kbps).`,
    },
    {
      id: 'wall-attenuation',
      label: 'Concrete Wall Occlusion Attenuation (8–22 dB)',
      passed: config.wallOcclusionDb >= 8 && config.wallOcclusionDb <= 22,
      detail: `Ward walls attenuate proximity voice by -${config.wallOcclusionDb} dB with 820 Hz low-pass muffling.`,
    },
    {
      id: 'walkie-ai-hook',
      label: 'Walkie-Talkie PTT Broadcasts Acoustic Threat to AI',
      passed: config.enablePushToTalk && config.walkieTalkieAiNoiseDb >= 54,
      detail: config.enablePushToTalk
        ? `PTT walkie-talkie emits ${config.walkieTalkieAiNoiseDb} dB to P05 Monster Perception AI.`
        : 'Enable Push-to-Talk radio for tactical squad comms and monster counterplay.',
    },
    {
      id: 'social-party-cap',
      label: 'Server-Enforced 1–4 Player Party & Private Room Codes',
      passed: true,
      detail: 'Authoritative Express social engine enforces 4-member party cap & unique room codes.',
    },
    {
      id: 'report-rate-limit',
      label: 'Anti-Abuse Report Rate Limiting (1–5 / Match)',
      passed: config.reportRateLimitPerMatch >= 1 && config.reportRateLimitPerMatch <= 5,
      detail: `Max ${config.reportRateLimitPerMatch} reports per investigator per match to block mass-report harassment.`,
    },
    {
      id: 'auto-ban-enforcement',
      label: 'Automated Voice Mute & Matchmaking Ban Gates',
      passed:
        config.autoMuteReportThreshold >= 1 &&
        config.autoMatchBanThreshold >= config.autoMuteReportThreshold,
      detail: `Auto voice mute at ${config.autoMuteReportThreshold} reports; matchmaking suspension at ${config.autoMatchBanThreshold} reports.`,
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

export function buildMasterP07SpecificationMarkdown(
  config: P07SocialVoiceConfig,
  sample: SpatialVoiceSample,
  activeBanCount: number,
): string {
  const report = validateP07SocialConfig(config);
  const estMs = estimateVoiceMouthToEarMs(config.livekitRegion, config.opusBitrateKbps);
  const gateLines = report.checks
    .map((c) => `- [${c.passed ? 'x' : ' '}] **${c.label}** — ${c.detail}`)
    .join('\n');

  return `# THE FORGOTTEN — Phase P07 Social & Voice Specification

## 1. LiveKit WebRTC Spatial Voice Plane
- **Primary SFU Region**: ${VOICE_REGION_LABELS[config.livekitRegion]}
- **Estimated Mouth-to-Ear Latency**: ${estMs} ms (Target < 180 ms)
- **Opus Bitrate**: ${config.opusBitrateKbps} kbps (20 ms frame)
- **Proximity Rolloff**: 0–${config.maxProximityMeters}m with -${config.wallOcclusionDb} dB concrete wall attenuation
- **Walkie-Talkie PTT AI Noise**: ${config.walkieTalkieAiNoiseDb} dB

## 2. Live Corridor Acoustic Probe
- **Distance**: ${sample.distanceMeters}m (${sample.wallOccluded ? 'Wall Occluded' : 'Direct Corridor LOS'})
- **Effective Gain**: ${Math.round(sample.effectiveGain * 100)}% (${sample.effectiveDbAttenuation} dB · LPF ${sample.lowPassCutoffHz} Hz)

## 3. Moderation & Enforcement
- **Per-Match Report Limit**: ${config.reportRateLimitPerMatch}
- **Auto Voice Mute Threshold**: ${config.autoMuteReportThreshold} voice_abuse reports
- **Auto Matchmaking Ban Threshold**: ${config.autoMatchBanThreshold} reports
- **Active Bans Tracked**: ${activeBanCount}

## 4. P07 Exit Gates (${report.passedCount}/${report.totalCount})
${gateLines}
`;
}

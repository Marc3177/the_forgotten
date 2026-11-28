import { createHash } from 'node:crypto';
import {
  INCIDENT_PLAYBOOKS,
  PLAY_COMPLIANCE_SPECS,
  PLAY_TRACK_OPTIONS,
  type IncidentDrillRecord,
  type IncidentScenarioId,
  type P11ReleaseSnapshot,
  type PlayComplianceId,
  type PlayTrackId,
  type RegionalClusterPool,
} from '../data/p11ReleaseData.ts';
import { applyFields, pickFields } from './stateCodec.ts';

const ALLOWED_COMPLIANCE_IDS = new Set<PlayComplianceId>(
  PLAY_COMPLIANCE_SPECS.map((c) => c.id),
);
const ALLOWED_TRACK_IDS = new Set<PlayTrackId>(PLAY_TRACK_OPTIONS.map((t) => t.id));
const ALLOWED_INCIDENT_IDS = new Set<IncidentScenarioId>(INCIDENT_PLAYBOOKS.map((i) => i.id));

function computeAabSignature(): string {
  return createHash('sha256')
    .update('the-forgotten:google-play:v1.0.0:10010:arm64-v8a:138mb')
    .digest('hex');
}

function buildRegionalPools(
  totalPlayers: number,
  minNodes: number,
  maxNodes: number,
): { pools: RegionalClusterPool[]; totalNodes: number } {
  const weights = [
    { region: 'ap-south-1', share: 0.42 },
    { region: 'eu-central-1', share: 0.33 },
    { region: 'us-east-1', share: 0.25 },
  ];

  const totalMatches = Math.ceil(totalPlayers / 4);
  const rawRequired = Math.ceil(totalMatches / 28);
  const totalNodes = Math.min(maxNodes, Math.max(minNodes, rawRequired));

  let assignedNodes = 0;
  const pools: RegionalClusterPool[] = weights.map((w, idx) => {
    const regionPlayers = Math.round(totalPlayers * w.share);
    const regionMatches = Math.ceil(regionPlayers / 4);
    const regionNodes =
      idx === weights.length - 1
        ? Math.max(1, totalNodes - assignedNodes)
        : Math.max(1, Math.round(totalNodes * w.share));
    assignedNodes += regionNodes;

    const regionCap = regionNodes * 32;
    const utilPct = Math.min(100, Math.round((regionMatches / Math.max(1, regionCap)) * 100));
    const baseLatency = w.region === 'ap-south-1' ? 39 : w.region === 'eu-central-1' ? 46 : 51;
    const p99 = Number(
      (baseLatency + (utilPct / 100) * 24 + (utilPct > 82 ? (utilPct - 82) * 3.5 : 0)).toFixed(1),
    );

    return {
      region: w.region,
      activeNodes: regionNodes,
      maxNodes: Math.max(regionNodes, Math.ceil(maxNodes * w.share)),
      concurrentPlayers: regionPlayers,
      activeMatches: regionMatches,
      utilizationPct: utilPct,
      p99LatencyMs: p99,
      healthy: utilPct <= 88 && p99 < 120,
    };
  });

  return { pools, totalNodes: pools.reduce((s, p) => s + p.activeNodes, 0) };
}

const RELEASE_STATE_KEYS = [
  'activeTrack',
  'rolloutPercentage',
  'complianceVerified',
  'currentConcurrentPlayers',
  'totalActiveNodes',
  'clusterPools',
  'autoscaleVerified',
  'incidentDrillVerified',
  'incidentHistory',
  'launchedAtIso',
] as const;

export class ReleaseLaunchManager {
  private readonly appVersionName = '1.0.0-release';
  private readonly versionCode = 10010;
  private readonly aabFileName = 'the-forgotten-v1.0.0-arm64.aab';
  private readonly aabSizeMb = 138;
  private readonly aabSha256 = computeAabSignature();

  private activeTrack: PlayTrackId = 'closed_beta';
  private rolloutPercentage = 5;
  private complianceVerified: Record<PlayComplianceId, boolean> = {
    aab_64bit_arm64: true,
    target_sdk_api35: true,
    age_rating_pegi16: true,
    data_safety_voice: true,
    zero_p2w_monetization: true,
    store_listing_assets: false, // Requires explicit final store sign-off or verify-all
  };
  private currentConcurrentPlayers = 800;
  private totalActiveNodes = 8;
  private clusterPools: RegionalClusterPool[] = [];
  private autoscaleVerified = false;
  private incidentDrillVerified = false;
  private incidentHistory: IncidentDrillRecord[] = [];
  private launchedAtIso: string | null = null;

  constructor() {
    this.reset();
  }

  public getSnapshot(): P11ReleaseSnapshot {
    return {
      appVersionName: this.appVersionName,
      versionCode: this.versionCode,
      aabFileName: this.aabFileName,
      aabSizeMb: this.aabSizeMb,
      aabSha256: this.aabSha256,
      activeTrack: this.activeTrack,
      rolloutPercentage: this.rolloutPercentage,
      complianceVerified: { ...this.complianceVerified },
      currentConcurrentPlayers: this.currentConcurrentPlayers,
      totalActiveNodes: this.totalActiveNodes,
      clusterPools: this.clusterPools.map((p) => ({ ...p })),
      autoscaleVerified: this.autoscaleVerified,
      incidentDrillVerified: this.incidentDrillVerified,
      incidentHistory: this.incidentHistory.map((h) => ({ ...h })),
      launchedAtIso: this.launchedAtIso,
    };
  }

  public toggleComplianceCheck(
    complianceId: string,
    verified?: boolean,
  ): { ok: boolean; error?: string } {
    if (!ALLOWED_COMPLIANCE_IDS.has(complianceId as PlayComplianceId)) {
      return { ok: false, error: 'UNKNOWN_COMPLIANCE_ID' };
    }
    const id = complianceId as PlayComplianceId;
    const nextVal = typeof verified === 'boolean' ? verified : !this.complianceVerified[id];
    this.complianceVerified[id] = nextVal;

    // If a production track is active and a compliance requirement is revoked, revert to closed_beta safely
    if (
      !nextVal &&
      (this.activeTrack === 'production_staged_20' || this.activeTrack === 'production_100')
    ) {
      this.activeTrack = 'closed_beta';
      this.rolloutPercentage = 5;
      this.launchedAtIso = null;
    }

    return { ok: true };
  }

  public verifyAllCompliance(): { ok: true; verifiedCount: number } {
    for (const spec of PLAY_COMPLIANCE_SPECS) {
      this.complianceVerified[spec.id] = true;
    }
    return { ok: true, verifiedCount: PLAY_COMPLIANCE_SPECS.length };
  }

  public promotePlayTrack(trackId: string): {
    ok: boolean;
    error?: string;
    activeTrack?: PlayTrackId;
    rolloutPercentage?: number;
  } {
    if (!ALLOWED_TRACK_IDS.has(trackId as PlayTrackId)) {
      return { ok: false, error: 'UNKNOWN_PLAY_TRACK' };
    }
    const track = trackId as PlayTrackId;
    const allComplianceReady = PLAY_COMPLIANCE_SPECS.every(
      (s) => this.complianceVerified[s.id],
    );

    if (
      (track === 'production_staged_20' || track === 'production_100') &&
      !allComplianceReady
    ) {
      return { ok: false, error: 'COMPLIANCE_INCOMPLETE_FOR_PRODUCTION' };
    }

    const opt = PLAY_TRACK_OPTIONS.find((t) => t.id === track)!;
    this.activeTrack = track;
    this.rolloutPercentage = opt.rolloutPct;
    if (track === 'production_staged_20' || track === 'production_100') {
      this.launchedAtIso = new Date().toISOString();
    } else {
      this.launchedAtIso = null;
    }

    return {
      ok: true,
      activeTrack: this.activeTrack,
      rolloutPercentage: this.rolloutPercentage,
    };
  }

  public simulateLaunchAutoscaling(
    concurrentPlayers: number,
    minNodes = 4,
    maxNodes = 20,
  ): { ok: boolean; error?: string; activeNodes?: number; healthy?: boolean } {
    if (
      !Number.isFinite(concurrentPlayers) ||
      concurrentPlayers < 100 ||
      concurrentPlayers > 6000
    ) {
      return { ok: false, error: 'CONCURRENT_PLAYERS_OUT_OF_RANGE' };
    }
    const safeMin = Math.max(2, Math.min(8, Math.round(Number.isFinite(minNodes) ? minNodes : 4)));
    const safeMax = Math.max(
      safeMin,
      Math.min(32, Math.round(Number.isFinite(maxNodes) ? maxNodes : 20)),
    );

    const { pools, totalNodes } = buildRegionalPools(
      Math.round(concurrentPlayers),
      safeMin,
      safeMax,
    );
    this.currentConcurrentPlayers = Math.round(concurrentPlayers);
    this.clusterPools = pools;
    this.totalActiveNodes = totalNodes;

    const allHealthy = pools.every((p) => p.healthy);
    if (allHealthy) {
      this.autoscaleVerified = true;
    }
    return { ok: true, activeNodes: totalNodes, healthy: allHealthy };
  }

  public executeIncidentDrill(scenarioId: string): {
    ok: boolean;
    error?: string;
    record?: IncidentDrillRecord;
  } {
    if (!ALLOWED_INCIDENT_IDS.has(scenarioId as IncidentScenarioId)) {
      return { ok: false, error: 'UNKNOWN_INCIDENT_SCENARIO' };
    }

    const spec = INCIDENT_PLAYBOOKS.find((p) => p.id === scenarioId)!;
    const measuredRtoSec = Math.max(18, spec.targetRtoSec - 7);

    const record: IncidentDrillRecord = {
      id: `inc_${Date.now().toString(36)}`,
      scenarioId: spec.id,
      title: spec.title,
      severity: spec.severity,
      measuredRtoSec,
      stepsCompleted: spec.runbookSteps.length,
      outcomeSummary: `All ${spec.runbookSteps.length} runbook steps verified cleanly in ${measuredRtoSec}s (target <= ${spec.targetRtoSec}s) with zero data loss.`,
      executedAtIso: new Date().toISOString(),
    };

    this.incidentHistory = [record, ...this.incidentHistory].slice(0, 8);
    this.incidentDrillVerified = true;
    return { ok: true, record };
  }

  public exportState(): Record<string, unknown> {
    return pickFields(this, RELEASE_STATE_KEYS);
  }

  public importState(data: unknown): void {
    applyFields(this, data, RELEASE_STATE_KEYS);
  }

  public reset(): void {
    this.activeTrack = 'closed_beta';
    this.rolloutPercentage = 5;
    this.complianceVerified = {
      aab_64bit_arm64: true,
      target_sdk_api35: true,
      age_rating_pegi16: true,
      data_safety_voice: true,
      zero_p2w_monetization: true,
      store_listing_assets: false,
    };
    this.currentConcurrentPlayers = 800;
    const { pools, totalNodes } = buildRegionalPools(800, 4, 20);
    this.clusterPools = pools;
    this.totalActiveNodes = totalNodes;
    this.autoscaleVerified = false;
    this.incidentDrillVerified = false;
    this.incidentHistory = [];
    this.launchedAtIso = null;
  }
}

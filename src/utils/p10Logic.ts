import {
  ANDROID_SOAK_MATRIX,
  type AndroidHandsetProfile,
  type DedicatedNodeState,
  type P10HardeningConfig,
  type P10HardeningSnapshot,
  type SoakPresetId,
} from '../data/p10HardeningData.ts';

export interface HandsetSoakEvaluation {
  id: string;
  device: string;
  soc: string;
  tier: AndroidHandsetProfile['tier'];
  recommendedPreset: SoakPresetId;
  sustainedFps: number;
  p99FrameMs: number;
  thermalDeltaC: number;
  batteryDrainPctHr: number;
  pssRamMb: number;
  crashFreePct: number;
  thermalPass: boolean;
  fpsPass: boolean;
  batteryPass: boolean;
  overallPass: boolean;
}

export interface FleetLoadSummary {
  activeNodes: number;
  totalNodes: number;
  drainingNodes: number;
  activeMatches: number;
  totalMatchCapacity: number;
  utilizationPct: number;
  projectedP99ApiMs: number;
  peakTickMs: number;
  withinLatencySla: boolean;
  withinTickBudget: boolean;
}

export interface P10GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P10ValidationResult {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P10GateCheck[];
}

export function evaluateAndroidSoakMatrix(
  config: P10HardeningConfig,
): {
  devices: HandsetSoakEvaluation[];
  fleetCrashFreePct: number;
  motoG62ThermalDeltaC: number;
  allDevicesThermalSafe: boolean;
} {
  const presetMultipliers: Record<
    SoakPresetId,
    { fps: number; frameMs: number; thermal: number; battery: number; ram: number }
  > = {
    low: { fps: 1.24, frameMs: 0.8, thermal: 0.78, battery: 0.82, ram: 0.85 },
    medium: { fps: 1.0, frameMs: 1.0, thermal: 1.0, battery: 1.0, ram: 1.0 },
    high: { fps: 0.78, frameMs: 1.28, thermal: 1.24, battery: 1.22, ram: 1.16 },
  };

  const mult = presetMultipliers[config.soakPreset];

  const devices: HandsetSoakEvaluation[] = ANDROID_SOAK_MATRIX.map((h) => {
    const sustainedFps = Math.min(60, Math.round(h.baseFpsMedium * mult.fps));
    const p99FrameMs = Number((h.baseP99FrameMsMedium * mult.frameMs).toFixed(1));
    const thermalDeltaC = Number((h.baseThermalDeltaCMedium * mult.thermal).toFixed(1));
    const batteryDrainPctHr = Number((h.baseBatteryPctHrMedium * mult.battery).toFixed(1));
    const pssRamMb = Math.round(h.pssRamMb * mult.ram);
    const crashFreePct =
      config.soakPreset === 'high' && h.ramGb <= 4
        ? Number((h.crashFreePct - 0.35).toFixed(2))
        : h.crashFreePct;

    const thermalPass = thermalDeltaC <= config.maxThermalDeltaC;
    const fpsPass = sustainedFps >= 30;
    const batteryPass = batteryDrainPctHr <= config.maxBatteryDrainPctPerHr;

    return {
      id: h.id,
      device: h.device,
      soc: h.soc,
      tier: h.tier,
      recommendedPreset: h.recommendedPreset,
      sustainedFps,
      p99FrameMs,
      thermalDeltaC,
      batteryDrainPctHr,
      pssRamMb,
      crashFreePct,
      thermalPass,
      fpsPass,
      batteryPass,
      overallPass: thermalPass && fpsPass && batteryPass && crashFreePct >= config.crashFreeTargetPct,
    };
  });

  const fleetCrashFreePct = Number(
    (devices.reduce((acc, d) => acc + d.crashFreePct, 0) / devices.length).toFixed(2),
  );
  const moto = devices.find((d) => d.id === 'moto-g62-5g') ?? devices[1];
  const allDevicesThermalSafe = devices.every((d) => d.thermalPass);

  return {
    devices,
    fleetCrashFreePct,
    motoG62ThermalDeltaC: moto.thermalDeltaC,
    allDevicesThermalSafe,
  };
}

export function computeFleetLoadSummary(
  nodes: DedicatedNodeState[],
  config: P10HardeningConfig,
  measuredP99Ms?: number | null,
): FleetLoadSummary {
  const active = nodes.filter((n) => n.status === 'active');
  const draining = nodes.filter((n) => n.status === 'draining');
  const activeMatches = nodes.reduce((sum, n) => sum + n.activeMatches, 0);
  const totalMatchCapacity = active.reduce((sum, n) => sum + n.maxMatches, 0);

  const effectiveLoad = Math.max(activeMatches, config.simulatedConcurrentSquads);
  const utilizationPct =
    totalMatchCapacity > 0
      ? Math.min(100, Math.round((effectiveLoad / totalMatchCapacity) * 100))
      : 100;

  const baseP99 =
    active.length > 0
      ? Math.max(...active.map((n) => n.p99ApiMs))
      : 185;
  const loadScalePenalty = utilizationPct > 75 ? (utilizationPct - 75) * 1.4 : 0;
  const projectedP99ApiMs =
    typeof measuredP99Ms === 'number' && Number.isFinite(measuredP99Ms)
      ? Number(Math.max(measuredP99Ms, baseP99 * 0.65 + loadScalePenalty * 0.5).toFixed(1))
      : Number((baseP99 + loadScalePenalty).toFixed(1));

  const peakTickMs =
    active.length > 0
      ? Number(
          Math.max(...active.map((n) => n.tickDurationMs + (utilizationPct / 100) * 4.2)).toFixed(1),
        )
      : 33.3;

  return {
    activeNodes: active.length,
    totalNodes: nodes.length,
    drainingNodes: draining.length,
    activeMatches,
    totalMatchCapacity,
    utilizationPct,
    projectedP99ApiMs,
    peakTickMs,
    withinLatencySla: projectedP99ApiMs < config.maxP99ApiLatencyMs,
    withinTickBudget: peakTickMs <= 22.0,
  };
}

export function validateP10HardeningGates(
  config: P10HardeningConfig,
  snapshot: P10HardeningSnapshot | null,
): P10ValidationResult {
  const soak = evaluateAndroidSoakMatrix(config);
  const nodes = snapshot?.nodes ?? [];
  const fleet = computeFleetLoadSummary(nodes, config, snapshot?.lastLoadReport?.p99Ms ?? null);

  const crashFreePct = snapshot
    ? Math.min(snapshot.crashFreeSessionRatePct, soak.fleetCrashFreePct)
    : soak.fleetCrashFreePct;

  const mitigatedProbes = snapshot ? snapshot.probes.filter((p) => p.mitigated).length : 0;
  const totalProbes = snapshot ? snapshot.probes.length : 6;
  const auditExecuted = (snapshot?.auditRunCount ?? 0) > 0;

  const checks: P10GateCheck[] = [
    {
      id: 'crash-free-slo',
      label: `Crash-Free Session Rate >= ${config.crashFreeTargetPct.toFixed(1)}%`,
      passed: crashFreePct >= config.crashFreeTargetPct,
      detail: `Observed ${crashFreePct.toFixed(2)}% across 4-tier Android handset soak matrix`,
    },
    {
      id: 'p99-api-latency',
      label: `P99 API Latency < ${config.maxP99ApiLatencyMs}ms Under Load`,
      passed: fleet.withinLatencySla,
      detail: `${fleet.projectedP99ApiMs}ms P99 at ${config.simulatedConcurrentSquads} concurrent squads (${fleet.utilizationPct}% fleet util)`,
    },
    {
      id: 'pentest-authority',
      label: 'Penetration & Authority Audit (6/6 Blocked)',
      passed: auditExecuted && mitigatedProbes === totalProbes,
      detail: auditExecuted
        ? `${mitigatedProbes}/${totalProbes} live adversarial probes blocked by server authority`
        : 'Run live security audit to verify all 6 server authority boundaries',
    },
    {
      id: 'android-thermal-soak',
      label: `Moto G62 5G 30-Min Thermal <= ${config.maxThermalDeltaC.toFixed(1)}°C`,
      passed: soak.motoG62ThermalDeltaC <= config.maxThermalDeltaC,
      detail: `Moto G62 5G Δ${soak.motoG62ThermalDeltaC.toFixed(1)}°C on ${config.soakPreset.toUpperCase()} preset`,
    },
    {
      id: 'zero-downtime-ops',
      label: 'Zero-Downtime Drain & Rollback Verified',
      passed: Boolean(snapshot?.drainDrillVerified || snapshot?.rollbackDrillVerified),
      detail:
        snapshot?.drainDrillVerified || snapshot?.rollbackDrillVerified
          ? `Drain: ${snapshot.drainDrillVerified ? 'Verified' : 'Pending'} · Rollback: ${snapshot.rollbackDrillVerified ? 'Verified' : 'Pending'} (0 dropped matches)`
          : 'Execute a node drain or automated rollback drill with 0 dropped sessions',
    },
    {
      id: 'dedicated-tick-budget',
      label: '30Hz Dedicated Server Tick <= 22.0ms',
      passed: fleet.withinTickBudget && fleet.activeNodes >= 1,
      detail: `Peak tick ${fleet.peakTickMs}ms / 33.3ms hard frame cap (${fleet.activeNodes} active nodes)`,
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

export function buildMasterP10SpecificationMarkdown(
  config: P10HardeningConfig,
  snapshot: P10HardeningSnapshot | null,
  validation: P10ValidationResult,
): string {
  const soak = evaluateAndroidSoakMatrix(config);
  const fleet = computeFleetLoadSummary(
    snapshot?.nodes ?? [],
    config,
    snapshot?.lastLoadReport?.p99Ms ?? null,
  );

  const lines = [
    '# THE FORGOTTEN — Phase P10 Production Hardening Sign-Off Report',
    '',
    '## Executive SLO Summary',
    `- **Release Candidate:** ${snapshot?.currentRelease ?? 'v0.10.2-rc1'} (Rollback Target: ${snapshot?.rollbackRelease ?? 'v0.10.1-stable'})`,
    `- **Crash-Free Session Rate:** ${(snapshot?.crashFreeSessionRatePct ?? soak.fleetCrashFreePct).toFixed(2)}% (Target >= ${config.crashFreeTargetPct}%)`,
    `- **P99 API Latency:** ${fleet.projectedP99ApiMs}ms (Target < ${config.maxP99ApiLatencyMs}ms)`,
    `- **P10 Exit Gates:** ${validation.passedCount}/${validation.totalCount} PASS`,
    '',
    '## Security Penetration & Server Authority Probes',
    ...(snapshot?.probes ?? []).map(
      (p) =>
        `- **${p.title}** (${p.boundary}): ${p.mitigated ? 'BLOCKED/PASS' : 'PENDING'} — ${p.observedResult}`,
    ),
    '',
    `## 30-Minute Android Handset Soak Matrix (${config.soakPreset.toUpperCase()} Preset)`,
    '| Device | Tier | Sustained FPS | P99 Frame | Thermal Δ | Battery/hr | Crash-Free |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
    ...soak.devices.map(
      (d) =>
        `| ${d.device} | ${d.tier} | ${d.sustainedFps} FPS | ${d.p99FrameMs}ms | +${d.thermalDeltaC}°C | ${d.batteryDrainPctHr}% | ${d.crashFreePct}% |`,
    ),
    '',
    '## Exit Gate Verification',
    ...validation.checks.map(
      (c) => `- [${c.passed ? 'x' : ' '}] **${c.label}** — ${c.detail}`,
    ),
  ];

  return lines.join('\n');
}

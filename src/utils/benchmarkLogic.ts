import {
  ENGINE_BENCHMARK_SPECS,
  type EngineId,
  type EngineMeasurement,
  P00_BENCHMARK_REQUIREMENTS,
  QUALITY_TIERS,
} from '../data/projectData.ts';

export interface AcceptanceGateResult {
  gate: string;
  target: string;
  actual: string;
  passed: boolean;
}

export interface EngineEvaluationSummary {
  engineId: EngineId;
  verifiedOnDevice: boolean;
  compositeScore: number; // 0-100
  allGatesPassed: boolean;
  gates: AcceptanceGateResult[];
  recommendationLabel: string;
}

export interface ScoringWeights {
  performance: number; // Sustained FPS + frame time stability
  thermalAndMemory: number; // Thermal delta + RAM + APK footprint
  visualQuality: number;
  devVelocity: number;
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  performance: 0.35,
  thermalAndMemory: 0.30,
  visualQuality: 0.20,
  devVelocity: 0.15,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function evaluateEngineBenchmark(
  m: EngineMeasurement,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): EngineEvaluationSummary {
  const gates: AcceptanceGateResult[] = [
    {
      gate: 'Sustained 30-min FPS (Medium)',
      target: '>= 30 FPS',
      actual: `${m.sustainedFps30m.toFixed(0)} FPS`,
      passed: m.sustainedFps30m >= 30,
    },
    {
      gate: '99th Percentile Frame Time',
      target: '<= 33.3 ms',
      actual: `${m.p99FrameTimeMs.toFixed(1)} ms`,
      passed: m.p99FrameTimeMs <= 33.3,
    },
    {
      gate: 'Peak Resident RAM (PSS)',
      target: '<= 1800 MB',
      actual: `${m.peakRamMb.toFixed(0)} MB`,
      passed: m.peakRamMb <= 1800,
    },
    {
      gate: '30-min Battery Thermal Rise',
      target: '<= 12.0 °C',
      actual: `+${m.thermalDeltaC.toFixed(1)} °C`,
      passed: m.thermalDeltaC <= 12.0,
    },
    {
      gate: 'Base Android APK Footprint',
      target: '<= 250 MB',
      actual: `${m.apkSizeMb.toFixed(0)} MB`,
      passed: m.apkSizeMb <= 250,
    },
  ];

  const allGatesPassed = gates.every((g) => g.passed);

  // Normalized 0..100 subscores
  const fpsScore = clamp(((m.sustainedFps30m - 15) / (60 - 15)) * 100, 0, 100);
  const frameTimeScore = clamp(((50 - m.p99FrameTimeMs) / (50 - 16.6)) * 100, 0, 100);
  const perfSub = fpsScore * 0.6 + frameTimeScore * 0.4;

  const ramScore = clamp(((2400 - m.peakRamMb) / (2400 - 600)) * 100, 0, 100);
  const thermalScore = clamp(((16 - m.thermalDeltaC) / (16 - 4)) * 100, 0, 100);
  const apkScore = clamp(((350 - m.apkSizeMb) / (350 - 50)) * 100, 0, 100);
  const thermalMemSub = ramScore * 0.4 + thermalScore * 0.4 + apkScore * 0.2;

  const visualSub = clamp(m.visualQualityScore * 10, 0, 100);
  const velocitySub = clamp(m.devVelocityScore * 10, 0, 100);

  const weightTotal =
    weights.performance + weights.thermalAndMemory + weights.visualQuality + weights.devVelocity || 1;

  const compositeScore = Math.round(
    (perfSub * weights.performance +
      thermalMemSub * weights.thermalAndMemory +
      visualSub * weights.visualQuality +
      velocitySub * weights.devVelocity) /
      weightTotal,
  );

  let recommendationLabel = 'Estimate Only — Pending Device Run';
  if (m.verifiedOnDevice && allGatesPassed) {
    recommendationLabel = 'Verified Pass — Eligible for Selection';
  } else if (m.verifiedOnDevice && !allGatesPassed) {
    recommendationLabel = 'Failed Moto G62 5G Gate';
  } else if (!allGatesPassed) {
    recommendationLabel = 'Projected Gate Risk';
  }

  return {
    engineId: m.engineId,
    verifiedOnDevice: m.verifiedOnDevice,
    compositeScore,
    allGatesPassed,
    gates,
    recommendationLabel,
  };
}

export function determineVerdict(
  measurements: Record<EngineId, EngineMeasurement>,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): {
  status: 'pending_verification' | 'verified_winner' | 'no_passing_engine';
  winnerId: EngineId | null;
  evaluations: EngineEvaluationSummary[];
  summary: string;
} {
  const ids: EngineId[] = ['unity', 'unreal', 'godot'];
  const evaluations = ids
    .map((id) => evaluateEngineBenchmark(measurements[id], weights))
    .sort((a, b) => b.compositeScore - a.compositeScore);

  const allVerified = evaluations.every((e) => e.verifiedOnDevice);
  if (!allVerified) {
    return {
      status: 'pending_verification',
      winnerId: null,
      evaluations,
      summary:
        'No final engine winner declared yet. Mark all three shortlisted engines as verified on Moto G62 5G after completing the 30-minute benchmark soak.',
    };
  }

  const passing = evaluations.filter((e) => e.allGatesPassed);
  if (passing.length === 0) {
    return {
      status: 'no_passing_engine',
      winnerId: null,
      evaluations,
      summary:
        'None of the tested builds passed all Moto G62 5G acceptance gates. Reduce draw calls, texture resolution, or dynamic shadow resolution and re-run P00.',
    };
  }

  const best = passing[0];
  const engineName = ENGINE_BENCHMARK_SPECS.find((e) => e.id === best.engineId)?.name ?? best.engineId;
  return {
    status: 'verified_winner',
    winnerId: best.engineId,
    evaluations,
    summary: `${engineName} passed all Moto G62 5G P00 acceptance gates with the highest composite benchmark score (${best.compositeScore}/100).`,
  };
}

// ============================================================================
// 3D 30-METRE ABANDONED HOSPITAL CORRIDOR PURE SIMULATION LOGIC
// ============================================================================

export interface RectZone {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Walkable bounding rectangles for the 30m hospital corridor + 3 doorways + 3 furnished rooms.
 * Corridor runs from z = 0 (Entrance) to z = -30 (Exit Double Doors), width 3.8m (x in [-1.9, 1.9]).
 */
export const CORRIDOR_WALKABLE_ZONES: RectZone[] = [
  // Main 30-metre corridor (inset slightly for player radius)
  { id: 'corridor', label: 'Main Corridor (30m)', minX: -1.52, maxX: 1.52, minZ: -29.3, maxZ: -0.6 },
  // Doorway 101 (Left wall, z = -7.2)
  { id: 'door-101', label: 'Ward 101 Threshold', minX: -2.25, maxX: -1.45, minZ: -7.85, maxZ: -6.55 },
  // Room 101 — Examination Ward (Left side)
  { id: 'room-101', label: 'Room 101 · Examination Ward', minX: -6.0, maxX: -2.2, minZ: -9.6, maxZ: -4.9 },
  // Doorway 102 (Right wall, z = -15.2)
  { id: 'door-102', label: 'Records 102 Threshold', minX: 1.45, maxX: 2.25, minZ: -15.85, maxZ: -14.55 },
  // Room 102 — Records & Observation Office (Right side)
  { id: 'room-102', label: 'Room 102 · Records Office', minX: 2.2, maxX: 6.0, minZ: -17.6, maxZ: -12.9 },
  // Doorway 103 (Left wall, z = -23.2)
  { id: 'door-103', label: 'Isolation 103 Threshold', minX: -2.25, maxX: -1.45, minZ: -23.85, maxZ: -22.55 },
  // Room 103 — Isolation & Morgue Prep (Left side)
  { id: 'room-103', label: 'Room 103 · Isolation Prep', minX: -6.0, maxX: -2.2, minZ: -25.6, maxZ: -20.9 },
];

export interface AnomalyNode {
  id: string;
  roomId: string;
  label: string;
  x: number;
  y: number;
  z: number;
}

export const CORRIDOR_ANOMALIES: AnomalyNode[] = [
  { id: 'anom-101', roomId: 'room-101', label: 'Ward 101 · Heart Monitor Spike', x: -4.7, y: 1.05, z: -6.2 },
  { id: 'anom-102', roomId: 'room-102', label: 'Office 102 · Cold-Spot Tape Deck', x: 4.5, y: 0.92, z: -15.1 },
  { id: 'anom-103', roomId: 'room-103', label: 'Isolation 103 · Patient Ledger', x: -4.6, y: 0.98, z: -24.1 },
];

export function isPointWalkable(x: number, z: number): boolean {
  for (let i = 0; i < CORRIDOR_WALKABLE_ZONES.length; i++) {
    const zone = CORRIDOR_WALKABLE_ZONES[i];
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return true;
    }
  }
  return false;
}

export function resolveCorridorMovement(
  curX: number,
  curZ: number,
  nextX: number,
  nextZ: number,
): { x: number; z: number } {
  if (isPointWalkable(nextX, nextZ)) {
    return { x: nextX, z: nextZ };
  }
  // Axis-separated sliding so walls feel smooth and never snag
  if (isPointWalkable(nextX, curZ)) {
    return { x: nextX, z: curZ };
  }
  if (isPointWalkable(curX, nextZ)) {
    return { x: curX, z: nextZ };
  }
  return { x: curX, z: curZ };
}

export function getZoneLabelAt(x: number, z: number): string {
  for (let i = CORRIDOR_WALKABLE_ZONES.length - 1; i >= 0; i--) {
    const zone = CORRIDOR_WALKABLE_ZONES[i];
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return zone.label;
    }
  }
  return 'Main Corridor (30m)';
}

export function calculateEmfLevel(
  playerX: number,
  playerZ: number,
  creatureX: number,
  creatureZ: number,
  scannedIds: ReadonlySet<string>,
  anomalies: ReadonlyArray<{ id: string; x: number; z: number }> = CORRIDOR_ANOMALIES,
): { level: 1 | 2 | 3 | 4 | 5; nearestUnscannedId: string | null; nearestUnscannedDist: number } {
  let closestDist = Math.hypot(playerX - creatureX, playerZ - creatureZ);
  let nearestUnscannedId: string | null = null;
  let nearestUnscannedDist = Infinity;

  for (const anom of anomalies) {
    if (scannedIds.has(anom.id)) continue;
    const d = Math.hypot(playerX - anom.x, playerZ - anom.z);
    if (d < nearestUnscannedDist) {
      nearestUnscannedDist = d;
      nearestUnscannedId = anom.id;
    }
    if (d < closestDist) {
      closestDist = d;
    }
  }

  let level: 1 | 2 | 3 | 4 | 5 = 1;
  if (closestDist < 2.2) level = 5;
  else if (closestDist < 4.5) level = 4;
  else if (closestDist < 7.5) level = 3;
  else if (closestDist < 11.5) level = 2;

  return { level, nearestUnscannedId, nearestUnscannedDist };
}

export type CreatureMode = 'patrol' | 'investigate' | 'hunt';

export interface CreatureSimState {
  x: number;
  z: number;
  patrolDir: 1 | -1;
  mode: CreatureMode;
  alertness: number; // 0..1
  targetX: number;
  targetZ: number;
}

export function stepCreaturePerception(
  state: CreatureSimState,
  playerX: number,
  playerZ: number,
  flashlightOn: boolean,
  isSprinting: boolean,
  isCrouching: boolean,
  dt: number,
): CreatureSimState {
  const dist = Math.hypot(playerX - state.x, playerZ - state.z);
  const inCorridor = Math.abs(playerX) < 1.85;

  // Sensory stimulus: flashlight cone + sprint footsteps + close proximity
  let stimulus = 0;
  if (dist < 13 && flashlightOn && inCorridor) stimulus += 0.42;
  if (dist < 10 && isSprinting) stimulus += 0.55;
  if (dist < 4.8 && !isCrouching) stimulus += 0.65;
  if (dist < 2.6) stimulus += 0.9;

  // If player hides deep inside a room with flashlight off & crouching, alertness decays faster
  const hiddenInRoom = !inCorridor && !flashlightOn && isCrouching;
  const decay = hiddenInRoom ? 0.48 : 0.22;

  const nextAlertness = clamp(
    state.alertness + (stimulus > 0 ? stimulus * dt : -decay * dt),
    0,
    1,
  );

  let mode: CreatureMode = 'patrol';
  if (nextAlertness >= 0.72) mode = 'hunt';
  else if (nextAlertness >= 0.3) mode = 'investigate';

  let x = state.x;
  let z = state.z;
  let patrolDir = state.patrolDir;
  let targetX = state.targetX;
  let targetZ = state.targetZ;

  if (mode === 'patrol') {
    const speed = 1.35;
    // Stay centered along main corridor while patrolling
    x += (0 - x) * Math.min(1, dt * 2.5);
    z += patrolDir * speed * dt;
    if (z > -8.5) {
      z = -8.5;
      patrolDir = -1;
    } else if (z < -27.5) {
      z = -27.5;
      patrolDir = 1;
    }
    targetX = 0;
    targetZ = z;
  } else {
    targetX = inCorridor ? playerX : clamp(playerX, -1.35, 1.35);
    targetZ = clamp(playerZ, -28.5, -2.5);
    const speed = mode === 'hunt' ? 2.85 : 1.95;
    const dx = targetX - x;
    const dz = targetZ - z;
    const len = Math.hypot(dx, dz) || 1;
    if (len > 0.25) {
      const stepX = x + (dx / len) * speed * dt;
      const stepZ = z + (dz / len) * speed * dt;
      const resolved = resolveCorridorMovement(x, z, stepX, stepZ);
      x = resolved.x;
      z = resolved.z;
    }
  }

  return { x, z, patrolDir, mode, alertness: nextAlertness, targetX, targetZ };
}

export function buildMasterP00SpecificationMarkdown(
  measurements: Record<EngineId, EngineMeasurement>,
): string {
  const verdict = determineVerdict(measurements);
  const tierTable = QUALITY_TIERS.map(
    (t) =>
      `| ${t.label} | ${t.targetFps} | ${t.textureQuality} | ${t.renderScaleLabel} | ${t.shadows} | ${t.fog} | ${t.reflections} |`,
  ).join('\n');

  const reqBullets = P00_BENCHMARK_REQUIREMENTS.map(
    (r, idx) => `${idx + 1}. **${r.title}**: ${r.spec}`,
  ).join('\n');

  const engineBriefs = ENGINE_BENCHMARK_SPECS.map((eng) => {
    const m = measurements[eng.id];
    const evalRes = evaluateEngineBenchmark(m);
    return [
      `### ${eng.name} (${eng.pipeline})`,
      `- **Language**: ${eng.language}`,
      `- **Status**: ${evalRes.recommendationLabel} (${evalRes.compositeScore}/100)`,
      `- **Checklist**:`,
      ...eng.buildChecklist.map((c) => `  - [ ] ${c}`),
      `- **Scene Implementation**:`,
      ...eng.sceneSetupInstructions.map((s) => `  - ${s}`),
    ].join('\n');
  }).join('\n\n');

  return `# THE_FORGOTTEN — P00 Engine Evaluation Specification

## 1. Executive Mandate
**Project**: THE FORGOTTEN (1–4 Player Online Co-Op Psychological Survival Horror)
**Target Platform**: Android (ARM64, Landscape-Locked)
**Reference Device**: Motorola Moto G62 5G (Snapdragon 695 5G, Adreno 619)
**Governance Rule**: No game engine shall be declared the production winner until all three shortlisted engines (Unity 6 LTS + URP, Unreal Engine 5 Mobile, Godot 4 Forward Mobile) execute an identical 30-minute sustained benchmark on the Moto G62 5G reference handset.

**Current Evaluation Status**: ${verdict.summary}

## 2. Canonical P00 Test Environment (Must Be Identical Across Engines)
${reqBullets}

## 3. Target Android Graphics Profiles (Engineering Targets)
| Setting | Target FPS | Texture Quality | Render Scale | Shadows | Fog | Reflections |
| --- | --- | --- | --- | --- | --- | --- |
${tierTable}

## 4. Mandatory P00 Acceptance Gates (30-Minute Sustained Soak on Moto G62 5G)
- **Sustained FPS (Medium Profile)**: >= 30 FPS averaged over minutes 20–30
- **Frame-Time Consistency (p99)**: <= 33.3 ms (zero shader-compile stutters)
- **Peak Resident Memory (PSS)**: <= 1800 MB
- **Thermal Stability**: <= +12.0 °C battery temperature rise after 30 minutes
- **Base APK Footprint**: <= 250 MB (ARM64 release build)

## 5. Master Engine Implementation Instructions
${engineBriefs}

## 6. Authoritative Multiplayer & Persistence Baseline (P03–P04 Preview)
- Dedicated Linux match servers own monster perception, player health/sanity, randomized clues, hiding occupancy, and match outcome settlement.
- Android clients render the 3D scene and submit validated movement/interaction inputs over UDP.
- Players never connect directly to PostgreSQL; ASP.NET Core handles Identity, Redis matchmaking, and idempotent WalletLedger transactions.
- Voice chat runs on an isolated LiveKit / WebRTC media plane so voice packet load never stalls the simulation tick.
`;
}

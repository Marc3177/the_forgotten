import { clamp } from './benchmarkLogic.ts';
import {
  BREAKER_SWITCH_NODES,
  DOWNED_TEAMMATE_SPAWN,
  type ContractPhaseId,
  type DownedTeammateState,
  type P06MissionConfig,
  type SeededClueNode,
  type ToolBatteryState,
} from '../data/p06MissionData.ts';

export interface P06GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P06ValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P06GateCheck[];
}

export interface ThermalReadingResult {
  tempC: number;
  isColdSpot: boolean;
  nearestColdDist: number;
}

/** Deterministic 32-bit FNV-1a hash so contract seeds reproduce identically across server & clients */
export function hashContractSeed(seed: string): number {
  const normalized = (seed.trim() || 'ASYLUM-4091').toUpperCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const ROOM_101_SLOTS = [
  { x: -4.2, y: 1.02, z: -7.5, title: 'Ward 101 Patient Intake Chart' },
  { x: -5.1, y: 0.96, z: -6.1, title: 'Ward 101 Medicine Cabinet Trace' },
  { x: -3.5, y: 1.08, z: -8.6, title: 'Ward 101 IV Drip Condensation' },
];

const ROOM_102_SLOTS = [
  { x: 4.15, y: 1.02, z: -15.2, title: 'Records 102 Encrypted Tape Reel' },
  { x: 5.05, y: 1.04, z: -13.9, title: 'Records 102 Archive Drawer Seal' },
  { x: 4.55, y: 0.98, z: -16.6, title: 'Records 102 Typewriter Residue' },
];

const ROOM_103_SLOTS = [
  { x: -4.1, y: 1.06, z: -23.3, title: 'Isolation 103 Gurney Frost Ring' },
  { x: -3.3, y: 1.0, z: -24.7, title: 'Isolation 103 Restraint Tag' },
  { x: -5.1, y: 1.04, z: -22.2, title: 'Isolation 103 Specimen Vial' },
];

const EVIDENCE_ROTATIONS: [
  'EMF-5' | 'Thermal Cold Spot' | 'Spectral Residue',
  'EMF-5' | 'Thermal Cold Spot' | 'Spectral Residue',
  'EMF-5' | 'Thermal Cold Spot' | 'Spectral Residue',
][] = [
  ['EMF-5', 'Spectral Residue', 'Thermal Cold Spot'],
  ['Thermal Cold Spot', 'EMF-5', 'Spectral Residue'],
  ['Spectral Residue', 'Thermal Cold Spot', 'EMF-5'],
];

/**
 * Generates 3 deterministic seeded clues distributed across Rooms 101, 102, and 103.
 * Guarantees exactly one Thermal Cold Spot (< 2°C), one EMF-5 spike, and one Spectral Residue.
 */
export function generateSeededContractClues(seed: string): SeededClueNode[] {
  const h = hashContractSeed(seed);
  const s101 = ROOM_101_SLOTS[h % ROOM_101_SLOTS.length];
  const s102 = ROOM_102_SLOTS[(h >>> 3) % ROOM_102_SLOTS.length];
  const s103 = ROOM_103_SLOTS[(h >>> 6) % ROOM_103_SLOTS.length];
  const evidenceOrder = EVIDENCE_ROTATIONS[(h >>> 9) % EVIDENCE_ROTATIONS.length];

  const makeTemp = (ev: 'EMF-5' | 'Thermal Cold Spot' | 'Spectral Residue', salt: number) =>
    ev === 'Thermal Cold Spot'
      ? Number((-2.4 + ((h + salt) % 34) * 0.1).toFixed(1))
      : Number((12.8 + ((h + salt) % 26) * 0.1).toFixed(1));

  return [
    {
      id: 'anom-101',
      roomId: 'room-101',
      roomLabel: 'Room 101 · Exam Ward',
      title: s101.title,
      evidenceType: evidenceOrder[0],
      x: s101.x,
      y: s101.y,
      z: s101.z,
      baseTempC: makeTemp(evidenceOrder[0], 11),
    },
    {
      id: 'anom-102',
      roomId: 'room-102',
      roomLabel: 'Room 102 · Records Office',
      title: s102.title,
      evidenceType: evidenceOrder[1],
      x: s102.x,
      y: s102.y,
      z: s102.z,
      baseTempC: makeTemp(evidenceOrder[1], 23),
    },
    {
      id: 'anom-103',
      roomId: 'room-103',
      roomLabel: 'Room 103 · Isolation Prep',
      title: s103.title,
      evidenceType: evidenceOrder[2],
      x: s103.x,
      y: s103.y,
      z: s103.z,
      baseTempC: makeTemp(evidenceOrder[2], 37),
    },
  ];
}

export function createInitialDownedTeammate(config: P06MissionConfig): DownedTeammateState {
  return {
    active: config.enableDownedRescue,
    callsign: DOWNED_TEAMMATE_SPAWN.callsign,
    x: DOWNED_TEAMMATE_SPAWN.x,
    z: DOWNED_TEAMMATE_SPAWN.z,
    bleedoutRemainingSec: config.bleedoutWindowSec,
    rescueProgressPct: 0,
    rescued: false,
    lost: false,
  };
}

export function calculateThermalReadingC(
  px: number,
  pz: number,
  clues: SeededClueNode[],
  creatureX: number,
  creatureZ: number,
): ThermalReadingResult {
  const ambientC = 16.4;
  let coldestC = ambientC;
  let nearestColdDist = 999;

  for (const clue of clues) {
    const d = Math.hypot(px - clue.x, pz - clue.z);
    if (clue.evidenceType === 'Thermal Cold Spot') {
      nearestColdDist = Math.min(nearestColdDist, d);
      if (d < 5.5) {
        const blend = clamp(1 - d / 5.5, 0, 1);
        const localTemp = ambientC + (clue.baseTempC - ambientC) * blend;
        coldestC = Math.min(coldestC, localTemp);
      }
    }
  }

  // Haunting creature radiates an eerie frost chill within 6m
  const creatureDist = Math.hypot(px - creatureX, pz - creatureZ);
  if (creatureDist < 6.0) {
    const chill = clamp(1 - creatureDist / 6.0, 0, 1) * 14.2;
    coldestC = Math.min(coldestC, ambientC - chill);
  }

  const rounded = Number(coldestC.toFixed(1));
  return {
    tempC: rounded,
    isColdSpot: rounded <= 4.0,
    nearestColdDist: Number(nearestColdDist.toFixed(2)),
  };
}

export function stepToolBatteries(
  current: ToolBatteryState,
  active: { flashlightOn: boolean; visionMode: 'standard' | 'nvg' | 'thermal' },
  config: P06MissionConfig,
  dt: number,
): ToolBatteryState {
  const diffMul =
    config.difficulty === 'insanity'
      ? 1.35
      : config.difficulty === 'nightmare'
        ? 1.15
        : 1.0;

  const nextFlashlight = active.flashlightOn
    ? clamp(current.flashlight - config.flashlightDrainPctPerSec * diffMul * dt, 0, 100)
    : clamp(current.flashlight + 0.15 * dt, 0, 100);

  const nextNvg =
    active.visionMode === 'nvg'
      ? clamp(current.nvg - config.nvgDrainPctPerSec * diffMul * dt, 0, 100)
      : clamp(current.nvg + 0.4 * dt, 0, 100);

  const nextThermal =
    active.visionMode === 'thermal'
      ? clamp(current.thermal - config.thermalDrainPctPerSec * diffMul * dt, 0, 100)
      : clamp(current.thermal + 0.35 * dt, 0, 100);

  return {
    // Keep full precision: per-frame changes at 60 FPS are far below 0.01 and
    // rounding here would freeze drain and recharge. Round only for display.
    flashlight: nextFlashlight,
    nvg: nextNvg,
    thermal: nextThermal,
    emf: 100,
  };
}

export function stepDownedRescue(
  state: DownedTeammateState,
  playerDist: number,
  holdingRescue: boolean,
  config: P06MissionConfig,
  dt: number,
): DownedTeammateState {
  if (!state.active || state.rescued || state.lost) return state;

  if (holdingRescue && playerDist <= 2.4) {
    const rate = 100 / Math.max(1.5, config.rescueHoldSec);
    const nextProgress = clamp(state.rescueProgressPct + rate * dt, 0, 100);
    if (nextProgress >= 100) {
      return {
        ...state,
        rescueProgressPct: 100,
        rescued: true,
        active: false,
      };
    }
    return {
      ...state,
      rescueProgressPct: nextProgress,
    };
  }

  const nextBleedout = Math.max(0, state.bleedoutRemainingSec - dt);
  if (nextBleedout <= 0) {
    return {
      ...state,
      bleedoutRemainingSec: 0,
      rescueProgressPct: 0,
      lost: true,
      active: false,
    };
  }

  return {
    ...state,
    // No rounding: at 60 FPS each frame removes ~0.016 s, which toFixed(1) would undo.
    bleedoutRemainingSec: nextBleedout,
    rescueProgressPct: Math.max(0, state.rescueProgressPct - dt * 12),
  };
}

export function findNearestUnflippedBreaker(
  px: number,
  pz: number,
  flippedIds: ReadonlySet<string>,
  maxDist = 2.4,
) {
  for (const node of BREAKER_SWITCH_NODES) {
    if (flippedIds.has(node.id)) continue;
    if (Math.hypot(px - node.x, pz - node.z) < maxDist) {
      return node;
    }
  }
  return null;
}

export function computeContractPhase(params: {
  cluesFound: number;
  clueTarget: number;
  breakersFlipped: number;
  requireBreaker: boolean;
  playerZ: number;
  playerAlive: boolean;
}): ContractPhaseId {
  if (!params.playerAlive) return 'wiped';
  if (params.cluesFound < params.clueTarget) return 'investigate';
  if (params.requireBreaker && params.breakersFlipped < BREAKER_SWITCH_NODES.length) {
    return 'restore_power';
  }
  if (params.playerZ <= -28.1) return 'extracted';
  return 'extraction';
}

export function validateP06MissionConfig(config: P06MissionConfig): P06ValidationReport {
  const clues = generateSeededContractClues(config.contractSeed);
  const distinctRooms = new Set(clues.map((c) => c.roomId)).size;
  const hasColdSpot = clues.some((c) => c.evidenceType === 'Thermal Cold Spot' && c.baseTempC < 4);

  const checks: P06GateCheck[] = [
    {
      id: 'seeded-clues',
      label: 'Deterministic Seeded Clue Distribution (3 Rooms)',
      passed: config.contractSeed.trim().length >= 4 && distinctRooms === 3,
      detail: `Seed ${config.contractSeed.trim() || 'INVALID'} spawns 3 distinct room clues across Wards 101–103.`,
    },
    {
      id: 'complete-toolkit',
      label: '4-Tool Investigator Kit & Battery Economy',
      passed:
        config.flashlightDrainPctPerSec > 0 &&
        config.nvgDrainPctPerSec >= 1.5 &&
        config.thermalDrainPctPerSec >= 1.5,
      detail: `Flashlight ${config.flashlightDrainPctPerSec}%/s · Thermal ${config.thermalDrainPctPerSec}%/s · NVG ${config.nvgDrainPctPerSec}%/s + EMF-5.`,
    },
    {
      id: 'thermal-cold-spot',
      label: 'Thermal Cold-Spot Evidence (< 4.0°C Threshold)',
      passed: config.requireThermalColdSpot && hasColdSpot,
      detail: hasColdSpot
        ? 'Active cold-spot anomaly drops ambient room temperature below 4.0°C.'
        : 'Enable thermal cold-spot confirmation for complete equipment synergy.',
    },
    {
      id: 'dual-breaker-puzzle',
      label: 'Co-op Dual-Switch Power Restoration Gate',
      passed: config.requireBreakerRestore,
      detail: config.requireBreakerRestore
        ? 'Both Room 101 Aux Relay & Exit Main Breaker required to unlock extraction doors.'
        : 'Breaker puzzle bypassed — enable for full co-op objective loop.',
    },
    {
      id: 'downed-rescue',
      label: 'Downed Teammate Stabilization & Bleedout Loop',
      passed:
        config.enableDownedRescue &&
        config.rescueHoldSec >= 2.5 &&
        config.rescueHoldSec <= 6.0 &&
        config.bleedoutWindowSec >= 35,
      detail: `${config.rescueHoldSec}s stabilization hold within ${config.bleedoutWindowSec}s bleedout window.`,
    },
    {
      id: 'extraction-loop',
      label: 'End-to-End Briefing -> Investigation -> Extraction Loop',
      passed: config.clueTargetCount >= 3 && config.requireBreakerRestore,
      detail: `Log ${config.clueTargetCount} clues, restore dual breakers, stabilize squad, and extract at z = -30m.`,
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

export function buildMasterP06SpecificationMarkdown(
  config: P06MissionConfig,
  clues: SeededClueNode[],
  contractVerified: boolean,
): string {
  const report = validateP06MissionConfig(config);
  const clueLines = clues
    .map(
      (c) =>
        `- **${c.roomLabel}**: ${c.title} (${c.evidenceType}, ${c.baseTempC}°C) at (${c.x}m, ${c.z}m)`,
    )
    .join('\n');
  const gateLines = report.checks
    .map((c) => `- [${c.passed ? 'x' : ' '}] **${c.label}** — ${c.detail}`)
    .join('\n');

  return `# THE FORGOTTEN — Phase P06 Mission Gameplay Specification

## 1. Contract Configuration
- **Contract Seed**: ${config.contractSeed} (Hash: 0x${hashContractSeed(config.contractSeed).toString(16)})
- **Difficulty**: ${config.difficulty}
- **End-to-End Drill Verified**: ${contractVerified ? 'Yes' : 'Pending'}

## 2. Seeded Investigation Clues
${clueLines}

## 3. Co-op Objectives & Toolkit Economy
- **Breaker Switches**: ${BREAKER_SWITCH_NODES.map((b) => `${b.label} (${b.x}m, ${b.z}m)`).join(' + ')}
- **Downed Squad Rescue**: ${DOWNED_TEAMMATE_SPAWN.callsign} in ${DOWNED_TEAMMATE_SPAWN.roomLabel} (${config.rescueHoldSec}s hold / ${config.bleedoutWindowSec}s bleedout)
- **Battery Drain**: Flashlight ${config.flashlightDrainPctPerSec}%/s, Thermal ${config.thermalDrainPctPerSec}%/s, NVG ${config.nvgDrainPctPerSec}%/s

## 4. P06 Acceptance Gates (${report.passedCount}/${report.totalCount})
${gateLines}
`;
}

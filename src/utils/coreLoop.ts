import type { EvidenceType, SeededClueNode } from '../data/p06MissionData.ts';

/**
 * Core gameplay rules for a corridor run: difficulty, how evidence is
 * collected, limited battery cells, what low sanity does, and which objective
 * the player should head for next. Pure functions so they can be unit tested
 * apart from the 3D view.
 */

export type DifficultyId = 'standard' | 'nightmare' | 'blackout';

export interface DifficultyRules {
  id: DifficultyId;
  label: string;
  blurb: string;
  /** Creature patrol/investigate/hunt speed multiplier. */
  creatureSpeedMult: number;
  /** Multiplies the creature's hearing radius. */
  hearingMult: number;
  /** Multiplies sight and flashlight-detection range. */
  sightMult: number;
  /** Half-angle of the creature's forward view cone (radians). */
  viewConeHalfAngleRad: number;
  sanityDrainMult: number;
  batteryDrainMult: number;
  /** Spare battery cells; each fully recharges one tool. */
  batteryCells: number;
  /** Seconds before the downed teammate bleeds out. */
  bleedoutSec: number;
}

export const DIFFICULTIES: readonly DifficultyRules[] = [
  {
    id: 'standard',
    label: 'Standard',
    blurb: 'Learn the ward. 3 spare battery cells.',
    creatureSpeedMult: 1,
    hearingMult: 1,
    sightMult: 1,
    viewConeHalfAngleRad: (55 * Math.PI) / 180,
    sanityDrainMult: 1,
    batteryDrainMult: 1,
    batteryCells: 3,
    bleedoutSec: 90,
  },
  {
    id: 'nightmare',
    label: 'Nightmare',
    blurb: 'It hears more and moves faster. 2 cells.',
    creatureSpeedMult: 1.12,
    hearingMult: 1.2,
    sightMult: 1.15,
    viewConeHalfAngleRad: (65 * Math.PI) / 180,
    sanityDrainMult: 1.25,
    batteryDrainMult: 1.15,
    batteryCells: 2,
    bleedoutSec: 70,
  },
  {
    id: 'blackout',
    label: 'Blackout',
    blurb: 'Relentless. 1 cell. Every sound counts.',
    creatureSpeedMult: 1.22,
    hearingMult: 1.35,
    sightMult: 1.3,
    viewConeHalfAngleRad: (75 * Math.PI) / 180,
    sanityDrainMult: 1.5,
    batteryDrainMult: 1.35,
    batteryCells: 1,
    bleedoutSec: 55,
  },
];

export function getDifficulty(id: string | null | undefined): DifficultyRules {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[0];
}

// ---------------------------------------------------------------------------
// Evidence: each clue needs the right tool to read it.
// ---------------------------------------------------------------------------

export type ScanTool = 'emf' | 'thermal' | 'nvg';
export type VisionMode = 'standard' | 'nvg' | 'thermal';

export const SCAN_DURATION_SEC = 1.6;

export function requiredToolFor(evidence: EvidenceType): ScanTool {
  if (evidence === 'Thermal Cold Spot') return 'thermal';
  if (evidence === 'Spectral Residue') return 'nvg';
  return 'emf';
}

export function toolLabel(tool: ScanTool): string {
  return tool === 'thermal' ? 'Thermal' : tool === 'nvg' ? 'Night Vision' : 'EMF reader';
}

/** EMF works in any vision mode; thermal and spectral evidence need their goggles on. */
export function canReadEvidence(evidence: EvidenceType, vision: VisionMode): boolean {
  const tool = requiredToolFor(evidence);
  if (tool === 'emf') return true;
  return tool === vision;
}

// ---------------------------------------------------------------------------
// Sanity: the lower it gets, the easier the entity finds you.
// ---------------------------------------------------------------------------

export const SANITY_WARNING_THRESHOLD = 35;

export function sanityEffects(sanity: number): { hearingMult: number; alertnessPerSec: number } {
  if (sanity >= SANITY_WARNING_THRESHOLD) return { hearingMult: 1, alertnessPerSec: 0 };
  if (sanity > 0) {
    const t = (SANITY_WARNING_THRESHOLD - sanity) / SANITY_WARNING_THRESHOLD;
    return { hearingMult: 1 + t * 0.5, alertnessPerSec: 0 };
  }
  // Fully broken: it is drawn to you wherever you are.
  return { hearingMult: 1.5, alertnessPerSec: 0.12 };
}

// ---------------------------------------------------------------------------
// Objectives and guidance
// ---------------------------------------------------------------------------

export interface RunProgress {
  playerX: number;
  playerZ: number;
  clues: readonly SeededClueNode[];
  scannedIds: ReadonlySet<string>;
  breakers: readonly { id: string; label: string; x: number; z: number }[];
  flippedBreakers: ReadonlySet<string>;
  rescue: {
    active: boolean;
    rescued: boolean;
    lost: boolean;
    x: number;
    z: number;
    callsign: string;
    bleedoutRemainingSec: number;
  };
  exitZ: number;
}

export interface ObjectiveItem {
  id: string;
  label: string;
  done: boolean;
  optional?: boolean;
  failed?: boolean;
}

export interface ObjectiveTarget {
  id: string;
  label: string;
  x: number;
  z: number;
}

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);

export function planObjectives(p: RunProgress): { items: ObjectiveItem[]; target: ObjectiveTarget | null } {
  const cluesLeft = p.clues.filter((c) => !p.scannedIds.has(c.id));
  const breakersLeft = p.breakers.filter((b) => !p.flippedBreakers.has(b.id));

  const items: ObjectiveItem[] = [
    {
      id: 'evidence',
      label: `Gather evidence ${p.clues.length - cluesLeft.length}/${p.clues.length}`,
      done: cluesLeft.length === 0,
    },
    {
      id: 'power',
      label: `Restore power ${p.breakers.length - breakersLeft.length}/${p.breakers.length}`,
      done: breakersLeft.length === 0,
    },
  ];
  // The game flags a teammate inactive once rescued or lost, so keep showing the
  // outcome rather than dropping the line.
  if (p.rescue.active || p.rescue.rescued || p.rescue.lost) {
    items.push({
      id: 'rescue',
      label: p.rescue.rescued
        ? `${p.rescue.callsign} stabilised`
        : p.rescue.lost
          ? `${p.rescue.callsign} lost`
          : `Save ${p.rescue.callsign} · ${Math.ceil(p.rescue.bleedoutRemainingSec)}s`,
      done: p.rescue.rescued,
      failed: p.rescue.lost,
      optional: true,
    });
  }
  const ready = cluesLeft.length === 0 && breakersLeft.length === 0;
  items.push({ id: 'exit', label: ready ? 'Reach the exit' : 'Exit sealed', done: false });

  // Guidance: a dying teammate is the most urgent thing nearby, then the
  // nearest unfinished task, then the exit.
  let target: ObjectiveTarget | null = null;
  const rescueOpen = p.rescue.active && !p.rescue.rescued && !p.rescue.lost;
  if (rescueOpen && p.rescue.bleedoutRemainingSec <= 30) {
    target = { id: 'rescue', label: p.rescue.callsign, x: p.rescue.x, z: p.rescue.z };
  } else {
    const candidates: ObjectiveTarget[] = [
      ...cluesLeft.map((c) => ({ id: c.id, label: c.roomLabel, x: c.x, z: c.z })),
      ...breakersLeft.map((b) => ({ id: b.id, label: b.label, x: b.x, z: b.z })),
      ...(rescueOpen ? [{ id: 'rescue', label: p.rescue.callsign, x: p.rescue.x, z: p.rescue.z }] : []),
    ];
    if (candidates.length > 0) {
      target = candidates.reduce((best, c) =>
        dist(p.playerX, p.playerZ, c.x, c.z) < dist(p.playerX, p.playerZ, best.x, best.z) ? c : best,
      );
    } else {
      target = { id: 'exit', label: 'Exit', x: 0, z: p.exitZ };
    }
  }
  return { items, target };
}

/**
 * Bearing from the camera's facing to a target, in radians: 0 = straight
 * ahead, positive = to the right. The camera looks down -Z at yaw 0 and
 * yaw increases counter-clockwise (turning left).
 */
export function relativeBearing(
  playerX: number,
  playerZ: number,
  yaw: number,
  targetX: number,
  targetZ: number,
): number {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const forwardX = -Math.sin(yaw);
  const forwardZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  return Math.atan2(dx * rightX + dz * rightZ, dx * forwardX + dz * forwardZ);
}

/** A fresh layout seed per run so clue rooms and evidence types change each time. */
export function newRunSeed(baseSeed: string, nonce: number = Date.now()): string {
  return `${baseSeed}-${nonce.toString(36)}`;
}

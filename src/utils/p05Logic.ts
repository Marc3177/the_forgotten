import {
  clamp,
  isPointWalkable,
  resolveCorridorMovement,
  type CreatureMode,
  type CreatureSimState,
} from './benchmarkLogic.ts';
import {
  CORRIDOR_HIDING_SPOTS,
  type HidingSpotSpec,
  type InvestigatorActivity,
  type P05AiConfig,
  type ParanormalEventState,
  type ParanormalEventType,
  type SensoryStimulusBreakdown,
  type StealthBreathState,
} from '../data/p05AiData.ts';

export interface P05GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P05ValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P05GateCheck[];
}

export interface P05CreatureStepResult {
  creature: CreatureSimState;
  stimulus: SensoryStimulusBreakdown;
  navRecovered: boolean;
}

export function getActivityDecibels(
  activity: InvestigatorActivity,
  isHiding: boolean,
  holdingBreath: boolean,
  gaspTriggered: boolean,
): number {
  if (gaspTriggered) return 74;
  if (isHiding) return holdingBreath ? 8 : 24;
  switch (activity) {
    case 'sprint':
      return 82;
    case 'radio_tx':
      return 70;
    case 'walk':
      return 54;
    case 'crouch_walk':
      return 34;
    case 'idle':
    default:
      return 22;
  }
}

/**
 * Geometric line-of-sight raymarch against the canonical 30m hospital corridor & side rooms.
 * Guarantees zero wallhack unfairness: any ray crossing a concrete partition wall returns false.
 */
export function hasCorridorLineOfSight(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): boolean {
  const dist = Math.hypot(toX - fromX, toZ - fromZ);
  if (dist < 0.25) return true;
  const steps = Math.max(6, Math.ceil(dist / 0.35));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = fromX + (toX - fromX) * t;
    const sz = fromZ + (toZ - fromZ) * t;
    if (!isPointWalkable(sx, sz)) {
      return false;
    }
  }
  return true;
}

/** True when vector (vx, vz) lies within halfAngleRad of the facing direction. */
export function isWithinCone(
  facingX: number,
  facingZ: number,
  vx: number,
  vz: number,
  halfAngleRad: number,
): boolean {
  const fLen = Math.hypot(facingX, facingZ);
  const vLen = Math.hypot(vx, vz);
  if (fLen < 1e-6 || vLen < 1e-6) return true;
  const cos = (facingX * vx + facingZ * vz) / (fLen * vLen);
  return cos >= Math.cos(halfAngleRad);
}

/** Where the creature is looking: along its patrol, or toward what it is chasing. */
export function creatureFacing(state: CreatureSimState): { x: number; z: number } {
  if (state.mode !== 'patrol') {
    const dx = state.targetX - state.x;
    const dz = state.targetZ - state.z;
    if (Math.hypot(dx, dz) > 0.2) return { x: dx, z: dz };
  }
  return { x: 0, z: state.patrolDir };
}

export interface CreatureTuning {
  /** Multiplies patrol, investigate and hunt speeds (difficulty). */
  speedMult?: number;
  /** Half-angle of the forward sight cone; omit for all-round vision. */
  viewConeHalfAngleRad?: number;
  /** Extra alertness per second toward the player (e.g. when sanity collapses). */
  extraAlertnessPerSec?: number;
}

export function evaluateSensoryPerception(
  creatureX: number,
  creatureZ: number,
  playerX: number,
  playerZ: number,
  options: {
    activity: InvestigatorActivity;
    flashlightOn: boolean;
    isHiding: boolean;
    holdingBreath: boolean;
    gaspTriggered: boolean;
  },
  config: P05AiConfig,
  sightCone?: { facingX: number; facingZ: number; halfAngleRad: number },
): SensoryStimulusBreakdown {
  const distanceMeters = Math.hypot(playerX - creatureX, playerZ - creatureZ);
  const clearRay = hasCorridorLineOfSight(creatureX, creatureZ, playerX, playerZ);
  const wallOccluded = config.enforceLineOfSightWalls ? !clearRay : false;
  const hasLineOfSight =
    !wallOccluded && !options.isHiding && distanceMeters <= config.visionRangeMeters;

  const soundEmissionDb = getActivityDecibels(
    options.activity,
    options.isHiding,
    options.holdingBreath,
    options.gaspTriggered,
  );

  // Realistic inverse-distance drop + concrete room partition loss
  const wallLoss = wallOccluded ? config.wallSoundAttenuationDb : 0;
  const hideLoss = options.isHiding && !options.gaspTriggered ? 8 : 0;
  const perceivedSoundDb = Math.max(
    0,
    Number((soundEmissionDb - wallLoss - hideLoss - distanceMeters * 2.1).toFixed(1)),
  );

  const soundChannel =
    distanceMeters <= config.hearingRadiusMeters
      ? clamp((perceivedSoundDb - 24) / 48, 0, 1)
      : 0;

  // Flashlight spill: completely blocked when hiding inside locker/bed or behind solid partition
  const lightChannel =
    options.flashlightOn &&
    !options.isHiding &&
    !wallOccluded &&
    distanceMeters <= config.flashlightDetectMeters
      ? clamp((1 - distanceMeters / config.flashlightDetectMeters) * 0.92, 0, 1)
      : 0;

  // Direct visual contact: crouch reduces silhouette signature slightly at long range
  const crouchMul = options.activity === 'crouch_walk' || options.activity === 'idle' ? 0.78 : 1.0;
  // Optional forward view cone: the creature cannot see a player behind it,
  // except at arm's length where it would sense them anyway.
  const inSightCone =
    !sightCone ||
    distanceMeters <= 2.5 ||
    isWithinCone(
      sightCone.facingX,
      sightCone.facingZ,
      playerX - creatureX,
      playerZ - creatureZ,
      sightCone.halfAngleRad,
    );
  const sightChannel = hasLineOfSight && inSightCone
    ? clamp((1 - distanceMeters / config.visionRangeMeters) * crouchMul, 0, 1)
    : 0;

  const combinedStimulus = Number(
    clamp(
      Math.max(soundChannel, lightChannel * 0.95, sightChannel) +
        (soundChannel > 0.25 && sightChannel > 0.25 ? 0.2 : 0),
      0,
      1.35,
    ).toFixed(3),
  );

  let dominantTrigger: SensoryStimulusBreakdown['dominantTrigger'] = 'none';
  if (options.gaspTriggered && soundChannel > 0.1) {
    dominantTrigger = 'gasp';
  } else if (combinedStimulus > 0.05) {
    if (sightChannel >= soundChannel && sightChannel >= lightChannel) {
      dominantTrigger = 'sight';
    } else if (lightChannel >= soundChannel) {
      dominantTrigger = 'light';
    } else {
      dominantTrigger = 'sound';
    }
  }

  return {
    distanceMeters: Number(distanceMeters.toFixed(2)),
    soundEmissionDb,
    perceivedSoundDb,
    wallOccluded,
    hasLineOfSight,
    soundChannel: Number(soundChannel.toFixed(3)),
    lightChannel: Number(lightChannel.toFixed(3)),
    sightChannel: Number(sightChannel.toFixed(3)),
    combinedStimulus,
    dominantTrigger,
  };
}

export function stepStealthBreath(
  state: StealthBreathState,
  creatureDist: number,
  config: P05AiConfig,
  dt: number,
): StealthBreathState {
  const proximityTension = clamp(1 - creatureDist / 12, 0, 1);
  const targetBpm = Math.round(
    68 + proximityTension * (state.isHiding ? 88 : 74) + (state.holdingBreath ? 12 : 0),
  );
  const heartbeatBpm = Math.round(
    state.heartbeatBpm + (targetBpm - state.heartbeatBpm) * Math.min(1, dt * 4.5),
  );

  if (!state.isHiding) {
    return {
      ...state,
      holdingBreath: false,
      gaspTriggered: false,
      breathReservePct: clamp(state.breathReservePct + dt * 34, 0, 100),
      heartbeatBpm,
    };
  }

  if (state.holdingBreath) {
    const drainPerSec = 100 / Math.max(3, config.breathHoldMaxSec);
    const nextReserve = state.breathReservePct - drainPerSec * dt;
    if (nextReserve <= 0) {
      return {
        ...state,
        holdingBreath: false,
        breathReservePct: 0,
        gaspTriggered: true,
        heartbeatBpm: Math.min(165, heartbeatBpm + 18),
      };
    }
    return {
      ...state,
      breathReservePct: Number(nextReserve.toFixed(1)),
      gaspTriggered: false,
      heartbeatBpm,
    };
  }

  return {
    ...state,
    breathReservePct: Number(clamp(state.breathReservePct + dt * 26, 0, 100).toFixed(1)),
    gaspTriggered: false,
    heartbeatBpm,
  };
}

export function stepP05CreatureAi(
  state: CreatureSimState,
  playerX: number,
  playerZ: number,
  options: {
    activity: InvestigatorActivity;
    flashlightOn: boolean;
    isHiding: boolean;
    holdingBreath: boolean;
    gaspTriggered: boolean;
  },
  config: P05AiConfig,
  dt: number,
  tuning: CreatureTuning = {},
): P05CreatureStepResult {
  const speedMult = tuning.speedMult ?? 1;
  const facing = creatureFacing(state);
  const stimulus = evaluateSensoryPerception(
    state.x,
    state.z,
    playerX,
    playerZ,
    options,
    config,
    tuning.viewConeHalfAngleRad !== undefined
      ? { facingX: facing.x, facingZ: facing.z, halfAngleRad: tuning.viewConeHalfAngleRad }
      : undefined,
  );

  const decay = options.isHiding
    ? options.holdingBreath
      ? 0.52
      : 0.36
    : stimulus.wallOccluded
      ? 0.32
      : 0.2;

  // Sanity drift keeps it from calming down; only hiding with breath held breaks the pull.
  const shelteredFromDrift = options.isHiding && options.holdingBreath;
  const drift = shelteredFromDrift ? 0 : (tuning.extraAlertnessPerSec ?? 0) * dt;
  const calmDown = drift > 0 ? 0 : decay * dt;
  const nextAlertness = clamp(
    state.alertness +
      (stimulus.combinedStimulus > 0.08 ? stimulus.combinedStimulus * dt : -calmDown) +
      drift,
    0,
    1,
  );

  let mode: CreatureMode = 'patrol';
  if (nextAlertness >= config.huntThreshold) mode = 'hunt';
  else if (nextAlertness >= config.investigateThreshold) mode = 'investigate';

  let x = state.x;
  let z = state.z;
  let patrolDir = state.patrolDir;
  let targetX = state.targetX;
  let targetZ = state.targetZ;
  let navRecovered = false;

  if (mode === 'patrol') {
    const speed = 1.4 * speedMult;
    x += (0 - x) * Math.min(1, dt * 2.5);
    z += patrolDir * speed * dt;
    if (z > -6.8) {
      z = -6.8;
      patrolDir = -1;
    } else if (z < -27.5) {
      z = -27.5;
      patrolDir = 1;
    }
    targetX = 0;
    targetZ = z;
  } else {
    // Only update last-known target when a real sensory stimulus is detected (no omniscient wallhack tracking).
    // A collapsing mind also draws it toward the player (sanity drift).
    if (stimulus.combinedStimulus > 0.12 || drift > 0) {
      targetX = Math.abs(playerX) < 1.85 ? playerX : clamp(playerX, -1.35, 1.35);
      targetZ = clamp(playerZ, -28.5, -2.2);
    }
    const speed = (mode === 'hunt' ? 2.9 : 2.0) * speedMult;
    const dx = targetX - x;
    const dz = targetZ - z;
    const len = Math.hypot(dx, dz) || 1;
    if (len > 0.25) {
      const stepX = x + (dx / len) * speed * dt;
      const stepZ = z + (dz / len) * speed * dt;
      const resolved = resolveCorridorMovement(x, z, stepX, stepZ);
      const moved = Math.hypot(resolved.x - x, resolved.z - z);
      if (moved < 0.005 && config.serverAuthoritativeNavRecovery) {
        // Anti-stall recovery: gently nudge back toward corridor centerline
        x += (0 - x) * Math.min(1, dt * 4);
        navRecovered = true;
      } else {
        x = resolved.x;
        z = resolved.z;
      }
    }
  }

  return {
    creature: { x, z, patrolDir, mode, alertness: nextAlertness, targetX, targetZ },
    stimulus,
    navRecovered,
  };
}

export function findNearestHidingSpot(
  px: number,
  pz: number,
  maxDist = 2.1,
): HidingSpotSpec | null {
  let best: HidingSpotSpec | null = null;
  let bestDist = maxDist;
  for (const spot of CORRIDOR_HIDING_SPOTS) {
    const d = Math.hypot(px - spot.x, pz - spot.z);
    if (d < bestDist) {
      bestDist = d;
      best = spot;
    }
  }
  return best;
}

export function createParanormalEvent(
  kind: ParanormalEventType,
  playerZ: number,
  doorIdx = 0,
): ParanormalEventState {
  const doors: ('door-101' | 'door-102' | 'door-103')[] = [
    'door-101',
    'door-102',
    'door-103',
  ];
  if (kind === 'breaker_trip') {
    return {
      activeType: 'breaker_trip',
      durationSec: 7.5,
      remainingSec: 7.5,
      label: 'Breaker Tripped · Corridor Blackout',
    };
  }
  if (kind === 'door_slam') {
    const targetDoorId = doors[Math.abs(doorIdx) % doors.length];
    return {
      activeType: 'door_slam',
      durationSec: 3.5,
      remainingSec: 3.5,
      label: `Paranormal Door Slam · ${targetDoorId.toUpperCase()}`,
      targetDoorId,
    };
  }
  const shadowZ = clamp(playerZ - 9.5, -27.5, -6.5);
  return {
    activeType: 'shadow_silhouette',
    durationSec: 4.8,
    remainingSec: 4.8,
    label: 'Shadow Silhouette Manifestation',
    shadowX: 0,
    shadowZ,
  };
}

export function validateP05AiConfig(cfg: P05AiConfig): P05ValidationReport {
  const checks: P05GateCheck[] = [
    {
      id: 'no-wallhack-los',
      label: 'Zero-Wallhack Geometric Line-of-Sight Occlusion',
      passed: cfg.enforceLineOfSightWalls,
      detail: cfg.enforceLineOfSightWalls
        ? 'Concrete hospital partitions strictly block creature vision and flashlight cone detection.'
        : 'Wall occlusion disabled — monster would unfairly see players through solid walls.',
    },
    {
      id: 'wall-sound-loss',
      label: 'Concrete Wall Acoustic Attenuation (>= 12 dB)',
      passed: cfg.wallSoundAttenuationDb >= 12 && cfg.hearingRadiusMeters >= 10,
      detail: `${cfg.wallSoundAttenuationDb} dB partition loss across ${cfg.hearingRadiusMeters}m hearing radius.`,
    },
    {
      id: 'hysteresis-thresholds',
      label: 'Investigate -> Hunt Hysteresis Separation (>= 0.25)',
      passed: cfg.huntThreshold - cfg.investigateThreshold >= 0.25,
      detail: `Investigate at ${Math.round(cfg.investigateThreshold * 100)}%, Hunt at ${Math.round(cfg.huntThreshold * 100)}% alertness.`,
    },
    {
      id: 'stealth-breath-window',
      label: 'Locker & Bed Breath-Hold Counterplay (6–12s)',
      passed: cfg.breathHoldMaxSec >= 6 && cfg.breathHoldMaxSec <= 12,
      detail: `${cfg.breathHoldMaxSec}s breath reserve drops noise to 8 dB before involuntary panic gasp.`,
    },
    {
      id: 'event-director-pacing',
      label: 'Paranormal Event Director Pacing (>= 15s Cooldown)',
      passed: cfg.paranormalCooldownSec >= 15,
      detail: `Breaker trips, door slams, and silhouettes spaced >= ${cfg.paranormalCooldownSec}s apart to avoid fatigue.`,
    },
    {
      id: 'navmesh-anti-stall',
      label: 'Server-Authoritative NavMesh Anti-Stall Recovery',
      passed: cfg.serverAuthoritativeNavRecovery,
      detail: cfg.serverAuthoritativeNavRecovery
        ? 'Automatic centerline recovery prevents doorway snags during high-speed hunts.'
        : 'Enable navmesh stall recovery to prevent corner-snag exploits.',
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

export function buildMasterP05SpecificationMarkdown(
  cfg: P05AiConfig,
  antiWallhackVerified: boolean,
): string {
  const report = validateP05AiConfig(cfg);
  const checkLines = report.checks
    .map((c) => `- [${c.passed ? 'x' : ' '}] **${c.label}** — ${c.detail}`)
    .join('\n');

  return `# THE FORGOTTEN — Phase P05 Intelligent Horror AI Specification

## 1. Three-Channel Server-Authoritative Perception Graph
- **Sound Channel**: ${cfg.hearingRadiusMeters}m hearing radius with ${cfg.wallSoundAttenuationDb} dB concrete partition attenuation
- **Light Cone Channel**: ${cfg.flashlightDetectMeters}m beam detection (strictly occluded by walls and lockers)
- **Visual Line-of-Sight**: ${cfg.visionRangeMeters}m geometric raymarch (${cfg.enforceLineOfSightWalls ? 'Zero-wallhack enforced' : 'Unoccluded'})
- **Behavior Hysteresis**: Patrol -> Investigate (${Math.round(cfg.investigateThreshold * 100)}%) -> Hunt (${Math.round(cfg.huntThreshold * 100)}%)

## 2. Stealth Hiding & Paranormal Event Director
- **Hiding Spots**: ${CORRIDOR_HIDING_SPOTS.map((s) => s.label).join(', ')}
- **Breath-Hold Counterplay**: ${cfg.breathHoldMaxSec}s quiet window (8 dB) with 74 dB involuntary gasp on depletion
- **Randomized Events**: Breaker Trip blackout, Paranormal Door Slam, Shadow Silhouette (cooldown ${cfg.paranormalCooldownSec}s)
- **No-Wallhack Audit Verified**: ${antiWallhackVerified ? 'Yes' : 'Pending'}

## 3. P05 Acceptance Gates (${report.passedCount}/${report.totalCount})
${checkLines}
`;
}

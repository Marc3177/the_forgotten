import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Eye,
  Flashlight,
  Gamepad2,
  HeartPulse,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Thermometer,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { QUALITY_TIERS, type QualityTierId } from '../data/projectData';
import {
  INITIAL_P01_CONTROLS,
  INITIAL_P01_RENDER,
  type P01ControlSettings,
  type P01RenderSettings,
} from '../data/p01FoundationData';
import {
  INITIAL_P02_AUDIO,
  INITIAL_P02_LIGHTING,
  type P02AudioMixConfig,
  type P02LightingConfig,
} from '../data/p02VisualSliceData';
import type {
  MatchRoomSnapshot,
  SharedItemSlot,
} from '../data/p04MultiplayerData';
import {
  CORRIDOR_HIDING_SPOTS,
  INITIAL_P05_AI_CONFIG,
  type InvestigatorActivity,
  type P05AiConfig,
  type ParanormalEventState,
  type ParanormalEventType,
  type StealthBreathState,
} from '../data/p05AiData';
import { getMatchWebSocketUrl, squadWsPool } from '../utils/p04SquadPool';
import { applyThumbstickDeadzone } from '../utils/p01Logic';
import {
  calculateEmfLevel,
  clamp,
  CORRIDOR_ANOMALIES,
  type CreatureMode,
  type CreatureSimState,
  getZoneLabelAt,
  resolveCorridorMovement,
} from '../utils/benchmarkLogic';
import {
  createParanormalEvent,
  findNearestHidingSpot,
  stepP05CreatureAi,
  stepStealthBreath,
} from '../utils/p05Logic';
import {
  BREAKER_SWITCH_NODES,
  INITIAL_P06_MISSION_CONFIG,
  type ContractPhaseId,
  type DownedTeammateState,
  type P06MissionConfig,
  type SeededClueNode,
  type ToolBatteryState,
} from '../data/p06MissionData';
import {
  calculateThermalReadingC,
  computeContractPhase,
  createInitialDownedTeammate,
  findNearestUnflippedBreaker,
  generateSeededContractClues,
  stepDownedRescue,
  stepToolBatteries,
} from '../utils/p06Logic';
import {
  INITIAL_P07_SOCIAL_CONFIG,
  type P07SocialVoiceConfig,
} from '../data/p07SocialData';
import {
  ADDRESSABLE_BUNDLES,
  SEASONAL_EVENTS,
  type ExpansionMapId,
  type SeasonalEventId,
} from '../data/p09ExpansionData';
import { calculateSpatialVoiceAttenuation } from '../utils/p07Logic';
import { buildHospitalCorridorScene, type HospitalSceneBundle } from '../three/hospitalScene';
import {
  DynamicResolution,
  defaultTierFor,
  detectDeviceProfile,
  maxPixelRatio,
  shadowMapSizeFor,
  targetFrameMsFor,
  type DeviceProfile,
} from '../utils/mobilePerf';
import {
  SANITY_WARNING_THRESHOLD,
  SCAN_DURATION_SEC,
  canReadEvidence,
  getDifficulty,
  newRunSeed,
  planObjectives,
  relativeBearing,
  requiredToolFor,
  sanityEffects,
  toolLabel,
  DIFFICULTIES,
  type DifficultyId,
  type ObjectiveItem,
  type ScanTool,
} from '../utils/coreLoop';
import { HorrorAudioEngine } from '../audio/horrorAudio';

type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
type VisionMode = 'standard' | 'nvg' | 'thermal';

interface HudSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  depthMeters: number;
  zoneLabel: string;
  sanity: number;
  stamina: number;
  emfLevel: 1 | 2 | 3 | 4 | 5;
  scannedCount: number;
  canScanLabel: string | null;
  nearHidingLabel: string | null;
  isHiding: boolean;
  hidingLabel: string | null;
  holdingBreath: boolean;
  breathReservePct: number;
  heartbeatBpm: number;
  noiseDb: number;
  hasLineOfSight: boolean;
  wallOccluded: boolean;
  activeEventLabel: string | null;
  activeEventType: ParanormalEventType | null;
  creatureMode: CreatureMode;
  creatureDist: number;
  flashlightOn: boolean;
  isCrouching: boolean;
  elapsedSec: number;
  // P06 Mission Gameplay telemetry
  contractPhase: ContractPhaseId;
  breakersFlipped: number;
  breakersTotal: number;
  nearBreakerLabel: string | null;
  thermalTempC: number;
  isColdSpot: boolean;
  batteryFlashlight: number;
  batteryNvg: number;
  batteryThermal: number;
  downedActive: boolean;
  downedCallsign: string;
  downedBleedoutSec: number;
  downedRescuePct: number;
  downedRescued: boolean;
  downedLost: boolean;
  nearDownedRescue: boolean;
  extractionBanner: string | null;
  // P07 Spatial Voice & Walkie-Talkie telemetry
  walkieTransmitting: boolean;
  voiceLinkLabel: string;
  voiceChannelMode: 'proximity_clear' | 'proximity_occluded' | 'walkie_talkie' | 'out_of_range';
  // Core loop guidance (all primitives so HUD diffing stays shallow)
  /** 0–100 while a scan is running, else null. */
  scanProgressPct: number | null;
  /** Tool the nearby evidence needs, shown when the wrong one is active. */
  scanNeedsTool: string | null;
  batteryCells: number;
  sanityWarning: boolean;
  /** JSON of ObjectiveItem[]; a string so equality checks stay cheap. */
  objectivesJson: string;
  /** Degrees from straight ahead to the next objective (+ = right), or null. */
  targetBearingDeg: number | null;
  targetLabel: string | null;
  targetDistM: number | null;
}

interface CorridorBenchmarkViewProps {
  autostart: boolean;
  onExitToSpec: () => void;
  p01Controls?: P01ControlSettings;
  p01Render?: P01RenderSettings;
  p02Lighting?: P02LightingConfig;
  p02Audio?: P02AudioMixConfig;
  p05AiConfig?: P05AiConfig;
  p06MissionConfig?: P06MissionConfig;
  p07SocialConfig?: P07SocialVoiceConfig;
  p08Loadout?: { flashlightSkinId: string; flashlightTier: 1 | 2 | 3 };
  p09Expansion?: { mapId: ExpansionMapId; eventId: SeasonalEventId };
  initialTouchEnabled?: boolean;
  coopRoomCode?: string | null;
  coopCallsign?: string;
}

/** HUD fields are all primitives, so a shallow comparison detects real changes. */
function isSameHudSnapshot(a: HudSnapshot, b: HudSnapshot): boolean {
  for (const key of Object.keys(b) as (keyof HudSnapshot)[]) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

const INITIAL_HUD: HudSnapshot = {
  fps: 60,
  frameMs: 16.6,
  drawCalls: 0,
  triangles: 0,
  depthMeters: 1.5,
  zoneLabel: 'Main Corridor (30m)',
  sanity: 100,
  stamina: 100,
  emfLevel: 1,
  scannedCount: 0,
  canScanLabel: null,
  nearHidingLabel: null,
  isHiding: false,
  hidingLabel: null,
  holdingBreath: false,
  breathReservePct: 100,
  heartbeatBpm: 72,
  noiseDb: 22,
  hasLineOfSight: false,
  wallOccluded: false,
  activeEventLabel: null,
  activeEventType: null,
  creatureMode: 'patrol',
  creatureDist: 20,
  flashlightOn: true,
  isCrouching: false,
  elapsedSec: 0,
  contractPhase: 'investigate',
  breakersFlipped: 0,
  breakersTotal: BREAKER_SWITCH_NODES.length,
  nearBreakerLabel: null,
  thermalTempC: 16.4,
  isColdSpot: false,
  batteryFlashlight: 100,
  batteryNvg: 100,
  batteryThermal: 100,
  downedActive: true,
  downedCallsign: 'BRAVO-2',
  downedBleedoutSec: INITIAL_P06_MISSION_CONFIG.bleedoutWindowSec,
  downedRescuePct: 0,
  downedRescued: false,
  downedLost: false,
  nearDownedRescue: false,
  extractionBanner: null,
  walkieTransmitting: false,
  voiceLinkLabel: `PROX · WALL -${INITIAL_P07_SOCIAL_CONFIG.wallOcclusionDb} dB`,
  voiceChannelMode: 'proximity_occluded',
  scanProgressPct: null,
  scanNeedsTool: null,
  batteryCells: 3,
  sanityWarning: false,
  objectivesJson: '[]',
  targetBearingDeg: null,
  targetLabel: null,
  targetDistM: null,
};

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const CorridorBenchmarkView: React.FC<CorridorBenchmarkViewProps> = ({
  autostart,
  onExitToSpec,
  p01Controls = INITIAL_P01_CONTROLS,
  p01Render = INITIAL_P01_RENDER,
  p02Lighting = INITIAL_P02_LIGHTING,
  p02Audio = INITIAL_P02_AUDIO,
  p05AiConfig = INITIAL_P05_AI_CONFIG,
  p06MissionConfig = INITIAL_P06_MISSION_CONFIG,
  p07SocialConfig = INITIAL_P07_SOCIAL_CONFIG,
  p08Loadout = { flashlightSkinId: 'casing_gunmetal', flashlightTier: 1 },
  p09Expansion = { mapId: 'asylum', eventId: 'none' },
  initialTouchEnabled = false,
  coopRoomCode = null,
  coopCallsign = 'ALPHA-1',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [deviceProfile] = useState<DeviceProfile>(detectDeviceProfile);
  const dynamicResRef = useRef<DynamicResolution | null>(null);
  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [qualityTier, setQualityTier] = useState<QualityTierId>(() =>
    defaultTierFor(deviceProfile, p01Render.activeTier),
  );
  const [visionMode, setVisionMode] = useState<VisionMode>('standard');
  const [muted, setMuted] = useState(false);
  // Phones start with the settings dock tucked away so it cannot cover the thumb controls.
  const [dockCollapsed, setDockCollapsed] = useState(deviceProfile.isTouch);
  // Phones get the on-screen controls automatically; there is no keyboard to fall back on.
  const [showTouchPad, setShowTouchPad] = useState(
    initialTouchEnabled || p01Controls.autoTouchIn3D || deviceProfile.isTouch,
  );
  // The stick knob moves via direct DOM updates: a React state update per
  // pointermove would re-render this whole view 60–120 times a second.
  const stickKnobRef = useRef<HTMLDivElement | null>(null);
  const setStickKnob = useCallback((pos: { x: number; y: number }) => {
    const el = stickKnobRef.current;
    if (el) el.style.transform = `translate(${pos.x * 38}px, ${pos.y * 38}px)`;
  }, []);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>({
    ...INITIAL_HUD,
    downedActive: p06MissionConfig.enableDownedRescue,
    downedBleedoutSec: p06MissionConfig.bleedoutWindowSec,
  });
  // Mirrors what is on screen so the frame loop can skip no-op HUD updates.
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const objectives = useMemo<ObjectiveItem[]>(() => {
    try {
      return JSON.parse(hud.objectivesJson) as ObjectiveItem[];
    } catch {
      return [];
    }
  }, [hud.objectivesJson]);
  const [coopHud, setCoopHud] = useState<{
    connected: boolean;
    squadCount: number;
    rttMs: number;
    openDoors: number;
  }>({ connected: false, squadCount: 1, rttMs: 0, openDoors: 2 });
  const [endSnapshot, setEndSnapshot] = useState<{
    timeSec: number;
    scanned: number;
    sanity: number;
    depthMeters: number;
    contractSeed: string;
    breakersFlipped: number;
    rescueStatus: string;
    settledXp?: number;
    settledCredits?: number;
  } | null>(null);
  const runSettlementKeyRef = useRef<string>(`run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

  const coopWsRef = useRef<WebSocket | null>(null);
  const coopLocalIdRef = useRef<string>(`fp3d_${Math.random().toString(36).slice(2, 8)}`);
  const coopSnapshotRef = useRef<MatchRoomSnapshot | null>(null);
  const coopSeqRef = useRef<number>(0);
  const coopRttRef = useRef<number>(0);

  // Mutable simulation state stored in refs so React HUD updates never tear down WebGL
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const p01ControlsRef = useRef<P01ControlSettings>(p01Controls);
  p01ControlsRef.current = p01Controls;

  const p01RenderRef = useRef<P01RenderSettings>(p01Render);
  p01RenderRef.current = p01Render;

  const p02LightingRef = useRef<P02LightingConfig>(p02Lighting);
  p02LightingRef.current = p02Lighting;

  const p02AudioRef = useRef<P02AudioMixConfig>(p02Audio);
  p02AudioRef.current = p02Audio;

  const p05AiConfigRef = useRef<P05AiConfig>(p05AiConfig);
  p05AiConfigRef.current = p05AiConfig;

  const p06ConfigRef = useRef<P06MissionConfig>(p06MissionConfig);
  p06ConfigRef.current = p06MissionConfig;

  const p07ConfigRef = useRef<P07SocialVoiceConfig>(p07SocialConfig);
  p07ConfigRef.current = p07SocialConfig;

  const p08LoadoutRef = useRef(p08Loadout);
  p08LoadoutRef.current = p08Loadout;

  const p09ExpansionRef = useRef(p09Expansion);
  p09ExpansionRef.current = p09Expansion;

  const qualityRef = useRef<QualityTierId>(qualityTier);
  qualityRef.current = qualityTier;

  const visionRef = useRef<VisionMode>(visionMode);
  visionRef.current = visionMode;

  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;

  const audioRef = useRef<HorrorAudioEngine | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const touchMoveRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchTurnRef = useRef<number>(0);
  const touchSprintRef = useRef<boolean>(false);
  const uiHoldBreathRef = useRef<boolean>(false);
  const uiHoldRescueRef = useRef<boolean>(false);
  const walkieToggleRef = useRef<boolean>(false);
  // Difficulty chosen on the title screen; the P06 "insanity" tier maps to Blackout.
  const [difficultyId, setDifficultyId] = useState<DifficultyId>(() =>
    p06MissionConfig.difficulty === 'insanity'
      ? 'blackout'
      : getDifficulty(p06MissionConfig.difficulty).id,
  );
  const difficultyRef = useRef<DifficultyId>(difficultyId);
  difficultyRef.current = difficultyId;

  const simRef = useRef({
    px: 0,
    py: 1.62,
    pz: -1.5,
    yaw: 0, // facing -Z down the 30-metre corridor
    pitch: -0.02,
    walkDist: 0,
    stepAccum: 0,
    sanity: 100,
    stamina: 100,
    flashlightOn: true,
    isCrouching: false,
    scannedIds: new Set<string>(),
    seededClues: generateSeededContractClues(p06MissionConfig.contractSeed) as SeededClueNode[],
    flippedBreakers: new Set<string>(),
    batteries: {
      flashlight: 100,
      nvg: 100,
      thermal: 100,
      emf: 100,
    } as ToolBatteryState,
    downedTeammate: createInitialDownedTeammate(p06MissionConfig) as DownedTeammateState,
    extractionUnlocked: false,
    extractionBannerUntilSec: 0,
    thermalTempC: 16.4,
    isColdSpot: false,
    contractPhase: 'investigate' as ContractPhaseId,
    elapsedSec: 0,
    trauma: 0,
    stealth: {
      isHiding: false,
      spotId: null,
      holdingBreath: false,
      breathReservePct: 100,
      gaspTriggered: false,
      heartbeatBpm: 72,
    } as StealthBreathState,
    preHidePos: null as { x: number; z: number; yaw: number } | null,
    paranormalEvent: null as ParanormalEventState | null,
    nextEventAtSec: p05AiConfig.paranormalCooldownSec,
    eventCounter: 0,
    lastNoiseDb: 22,
    lastHasLos: false,
    lastWallOccluded: false,
    creature: {
      x: 0,
      z: -21.5,
      patrolDir: -1 as 1 | -1,
      mode: 'patrol' as CreatureMode,
      alertness: 0,
      targetX: 0,
      targetZ: -21.5,
    } as CreatureSimState,
    batteryCells: getDifficulty(difficultyId).batteryCells,
    scan: null as { id: string; progress: number } | null,
    scanBlocked: null as { tool: ScanTool; untilSec: number } | null,
  });

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneBundleRef = useRef<HospitalSceneBundle | null>(null);
  const isSoftwareGlRef = useRef<boolean>(false);

  const resetRunState = useCallback(() => {
    const cfg = p06ConfigRef.current;
    const difficulty = getDifficulty(difficultyRef.current);
    // A fresh seed every run, so clue rooms, spots and evidence types change.
    const seededClues = generateSeededContractClues(newRunSeed(cfg.contractSeed));
    const downedTeammate = {
      ...createInitialDownedTeammate(cfg),
      bleedoutRemainingSec: difficulty.bleedoutSec,
    };
    const flippedBreakers = new Set<string>();
    simRef.current = {
      px: 0,
      py: 1.62,
      pz: -1.5,
      yaw: 0,
      pitch: -0.02,
      walkDist: 0,
      stepAccum: 0,
      sanity: 100,
      stamina: 100,
      flashlightOn: true,
      isCrouching: false,
      scannedIds: new Set<string>(),
      seededClues,
      flippedBreakers,
      batteries: {
        flashlight: 100,
        nvg: 100,
        thermal: 100,
        emf: 100,
      },
      downedTeammate,
      extractionUnlocked: false,
      extractionBannerUntilSec: 0,
      thermalTempC: 16.4,
      isColdSpot: false,
      contractPhase: 'investigate',
      elapsedSec: 0,
      trauma: 0,
      stealth: {
        isHiding: false,
        spotId: null,
        holdingBreath: false,
        breathReservePct: 100,
        gaspTriggered: false,
        heartbeatBpm: 72,
      },
      preHidePos: null,
      paranormalEvent: null,
      nextEventAtSec: p05AiConfigRef.current.paranormalCooldownSec,
      eventCounter: 0,
      lastNoiseDb: 22,
      lastHasLos: false,
      lastWallOccluded: false,
      creature: {
        x: 0,
        z: -21.5,
        patrolDir: -1,
        mode: 'patrol',
        alertness: 0,
        targetX: 0,
        targetZ: -21.5,
      },
      batteryCells: difficulty.batteryCells,
      scan: null,
      scanBlocked: null,
    };
    keysRef.current.clear();
    touchMoveRef.current = { x: 0, y: 0 };
    touchTurnRef.current = 0;
    touchSprintRef.current = false;
    uiHoldBreathRef.current = false;
    uiHoldRescueRef.current = false;
    walkieToggleRef.current = false;
    setVisionMode('standard');
    sceneBundleRef.current?.applyParanormalAtmosphere(false, {
      active: false,
      x: 0,
      z: -14,
      opacity: 0,
    });
    sceneBundleRef.current?.applyP06MissionState({
      clues: seededClues,
      flippedBreakers,
      extractionUnlocked: false,
      downedTeammate,
    });
    setEndSnapshot(null);
    runSettlementKeyRef.current = `run_${cfg.contractSeed}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setHud({
      ...INITIAL_HUD,
      downedActive: downedTeammate.active,
      downedBleedoutSec: downedTeammate.bleedoutRemainingSec,
    });
  }, []);

  const startBenchmark = useCallback(() => {
    // On phones, the browser's address bar eats a third of a landscape screen.
    // Starting a run is a user gesture, so it may enter fullscreen and lock
    // landscape. Both are best-effort; unsupported browsers just keep playing.
    if (deviceProfile.isTouch && !document.fullscreenElement) {
      const root = document.documentElement;
      root
        .requestFullscreen?.({ navigationUI: 'hide' })
        .then(() =>
          (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })
            .lock?.('landscape')
            .catch(() => undefined),
        )
        .catch(() => undefined);
    }
    resetRunState();
    audioRef.current?.start();
    document.body.dataset.state = 'playing';
    setPhase('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [resetRunState, deviceProfile]);

  const togglePause = useCallback(() => {
    setPhase((prev) => {
      if (prev === 'playing') {
        document.exitPointerLock?.();
        keysRef.current.clear();
        document.body.dataset.state = 'paused';
        return 'paused';
      }
      if (prev === 'paused') {
        keysRef.current.clear();
        document.body.dataset.state = 'playing';
        return 'playing';
      }
      return prev;
    });
  }, []);

  const toggleFlashlight = useCallback(() => {
    if (!simRef.current.flashlightOn && simRef.current.batteries.flashlight <= 1) {
      return;
    }
    simRef.current.flashlightOn = !simRef.current.flashlightOn;
    audioRef.current?.playFlashlightClick();
    setHud((prev) => ({ ...prev, flashlightOn: simRef.current.flashlightOn }));
  }, []);

  const toggleVisionTool = useCallback((tool: 'nvg' | 'thermal') => {
    setVisionMode((v) => {
      if (v === tool) return 'standard';
      return simRef.current.batteries[tool] > 1 ? tool : 'standard';
    });
  }, []);

  const rechargeSupplyCells = useCallback(() => {
    // Spare cells are limited per run (by difficulty); each one refills every tool.
    if (simRef.current.batteryCells <= 0) return;
    simRef.current.batteryCells -= 1;
    simRef.current.batteries = {
      flashlight: 100,
      nvg: 100,
      thermal: 100,
      emf: 100,
    };
    audioRef.current?.playFlashlightClick();
    setHud((prev) => ({
      ...prev,
      batteryFlashlight: 100,
      batteryNvg: 100,
      batteryThermal: 100,
      batteryCells: simRef.current.batteryCells,
    }));
  }, []);

  /** Called by the frame loop when a scan has been held long enough. */
  const completeEvidenceScan = useCallback((clueId: string) => {
    const s = simRef.current;
    s.scan = null;
    if (s.scannedIds.has(clueId)) return;
    s.scannedIds.add(clueId);
    audioRef.current?.playScanConfirm();
    if (coopWsRef.current && coopWsRef.current.readyState === WebSocket.OPEN) {
      coopWsRef.current.send(JSON.stringify({ type: 'anomaly:scan', anomalyId: clueId }));
    }
    setHud((prev) => ({
      ...prev,
      scannedCount: s.scannedIds.size,
      canScanLabel: null,
      scanProgressPct: null,
    }));
  }, []);

  const broadcastWalkieState = useCallback((transmitting: boolean) => {
    audioRef.current?.playWalkieSquelch(transmitting);
    const ws = coopWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'voice:ptt',
          transmitting,
          channel: 'walkie',
        }),
      );
    }
    const cfg = p07ConfigRef.current;
    setHud((prev) => ({
      ...prev,
      walkieTransmitting: transmitting,
      voiceChannelMode: transmitting ? 'walkie_talkie' : prev.voiceChannelMode,
      voiceLinkLabel: transmitting
        ? `CH-04 TX · ${cfg.walkieTalkieAiNoiseDb} dB`
        : `PROX · WALL -${cfg.wallOcclusionDb} dB`,
    }));
  }, []);

  const toggleWalkiePtt = useCallback(() => {
    const next = !walkieToggleRef.current;
    walkieToggleRef.current = next;
    broadcastWalkieState(next);
  }, [broadcastWalkieState]);

  const triggerParanormalEventNow = useCallback((explicitKind?: ParanormalEventType) => {
    const s = simRef.current;
    const sequence: ParanormalEventType[] = [
      'breaker_trip',
      'door_slam',
      'shadow_silhouette',
    ];
    const kind = explicitKind ?? sequence[s.eventCounter % sequence.length];
    s.eventCounter += 1;
    const ev = createParanormalEvent(kind, s.pz, s.eventCounter);
    s.paranormalEvent = ev;
    s.nextEventAtSec = s.elapsedSec + Math.max(12, p05AiConfigRef.current.paranormalCooldownSec);

    if (kind === 'breaker_trip') {
      audioRef.current?.playBreakerTrip();
    } else if (kind === 'door_slam') {
      audioRef.current?.playDoorSlam();
      if (
        ev.targetDoorId &&
        coopWsRef.current &&
        coopWsRef.current.readyState === WebSocket.OPEN
      ) {
        coopWsRef.current.send(
          JSON.stringify({ type: 'door:toggle', doorId: ev.targetDoorId }),
        );
      }
    } else {
      audioRef.current?.playApparitionWhisper();
    }

    setHud((prev) => ({
      ...prev,
      activeEventLabel: ev.label,
      activeEventType: ev.activeType,
    }));
  }, []);

  const triggerEvidenceScan = useCallback(() => {
    // Interactions only count during a live run (not on pause or end screens).
    if (phaseRef.current !== 'playing') return;
    const s = simRef.current;

    // 1. If currently hiding inside a locker or under-bed shelter, E exits cleanly
    if (s.stealth.isHiding) {
      const spot = CORRIDOR_HIDING_SPOTS.find((h) => h.id === s.stealth.spotId);
      const exitPos = s.preHidePos ?? {
        x: spot?.entryX ?? s.px,
        z: spot?.entryZ ?? s.pz,
        yaw: s.yaw,
      };
      s.px = exitPos.x;
      s.pz = exitPos.z;
      s.yaw = exitPos.yaw;
      s.stealth = {
        ...s.stealth,
        isHiding: false,
        spotId: null,
        holdingBreath: false,
        gaspTriggered: false,
      };
      uiHoldBreathRef.current = false;
      audioRef.current?.playLockerCreak();
      setHud((prev) => ({
        ...prev,
        isHiding: false,
        hidingLabel: null,
        holdingBreath: false,
      }));
      return;
    }

    // 2. Flip nearby unflipped co-op power breaker switch
    const nearBreaker = findNearestUnflippedBreaker(s.px, s.pz, s.flippedBreakers, 2.4);
    if (nearBreaker) {
      s.flippedBreakers.add(nearBreaker.id);
      audioRef.current?.playBreakerSwitchOn();
      setHud((prev) => ({
        ...prev,
        breakersFlipped: s.flippedBreakers.size,
        nearBreakerLabel: null,
      }));
      return;
    }

    // 3. Scan nearby seeded paranormal clue if in range
    const emf = calculateEmfLevel(
      s.px,
      s.pz,
      s.creature.x,
      s.creature.z,
      s.scannedIds,
      s.seededClues,
    );
    if (emf.nearestUnscannedId && emf.nearestUnscannedDist < 2.6) {
      const clue = s.seededClues.find((c) => c.id === emf.nearestUnscannedId);
      if (!clue) return;
      // Evidence only reads with the right tool; tell the player which one.
      if (!canReadEvidence(clue.evidenceType, visionRef.current)) {
        s.scanBlocked = { tool: requiredToolFor(clue.evidenceType), untilSec: s.elapsedSec + 3 };
        audioRef.current?.playFlashlightClick();
        return;
      }
      // Start a scan; the frame loop completes it if the player stays close.
      if (!s.scan || s.scan.id !== clue.id) {
        s.scan = { id: clue.id, progress: 0 };
        s.scanBlocked = null;
      }
      return;
    }

    // 4. Otherwise enter nearest stealth hiding spot (steel locker / under-bed shelter)
    const hideSpot = findNearestHidingSpot(s.px, s.pz, 2.2);
    if (hideSpot) {
      s.preHidePos = { x: s.px, z: s.pz, yaw: s.yaw };
      s.px = hideSpot.x;
      s.pz = hideSpot.z;
      s.yaw = hideSpot.lookYaw;
      s.pitch = hideSpot.kind === 'bed' ? 0.04 : -0.02;
      s.flashlightOn = false;
      s.stealth = {
        ...s.stealth,
        isHiding: true,
        spotId: hideSpot.id,
        holdingBreath: false,
        gaspTriggered: false,
      };
      audioRef.current?.playLockerCreak();
      setHud((prev) => ({
        ...prev,
        isHiding: true,
        hidingLabel: hideSpot.label,
        flashlightOn: false,
        nearHidingLabel: null,
      }));
    }
  }, []);

  const qualityTierRef = useRef<QualityTierId>(qualityTier);

  /** Render resolution = device cap × tier scale × adaptive scale. */
  const applyRenderScale = useCallback(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const tier = QUALITY_TIERS.find((t) => t.id === qualityTierRef.current) ?? QUALITY_TIERS[1];
    const adaptive = dynamicResRef.current?.current ?? 1;
    const ratio = maxPixelRatio(deviceProfile, isSoftwareGlRef.current) * tier.renderScale * adaptive;
    renderer.setPixelRatio(Math.max(0.5, Number(ratio.toFixed(3))));
  }, [deviceProfile]);

  const applyQualityPreset = useCallback(
    (tierId: QualityTierId) => {
      setQualityTier(tierId);
      qualityTierRef.current = tierId;
      const tier = QUALITY_TIERS.find((t) => t.id === tierId) ?? QUALITY_TIERS[1];
      // A manual tier choice resets adaptive scaling to that tier's full resolution.
      if (!dynamicResRef.current) {
        dynamicResRef.current = new DynamicResolution({ targetMs: targetFrameMsFor(tierId) });
      } else {
        dynamicResRef.current.reset(1, targetFrameMsFor(tierId));
      }
      applyRenderScale();
      const bundle = sceneBundleRef.current;
      if (bundle) {
        if (bundle.scene.fog instanceof THREE.FogExp2) {
          bundle.scene.fog.density = tier.fogDensity;
        }
        if (!isSoftwareGlRef.current) {
          bundle.flashlight.castShadow = tierId !== 'low';
          bundle.setFlashlightShadowSize(shadowMapSizeFor(tier.shadowMapSize, deviceProfile));
        }
        // Decorative window fill lights are the first thing to go on weaker budgets.
        const reduced = tierId === 'low' || (deviceProfile.isTouch && tierId === 'medium');
        bundle.setLightBudget(reduced ? 'reduced' : 'full');
      }
    },
    [applyRenderScale, deviceProfile],
  );

  // Development-only test hook for scripted end-to-end runs. `import.meta.env.DEV`
  // is false in production builds, so Vite strips this block entirely.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __forgottenTest?: unknown };
    w.__forgottenTest = {
      sim: () => simRef.current,
      phase: () => phaseRef.current,
      teleport: (x: number, z: number, yaw = simRef.current.yaw) => {
        Object.assign(simRef.current, { px: x, pz: z, yaw });
      },
      /** Parks the creature at the corridor end farthest from the player so a scripted run is not interrupted. */
      calmCreature: () => {
        const farZ = simRef.current.pz < -15 ? -6.8 : -27.5;
        Object.assign(simRef.current.creature, {
          x: 0,
          z: farZ,
          targetX: 0,
          targetZ: farZ,
          mode: 'patrol',
          alertness: 0,
          patrolDir: farZ < -15 ? -1 : 1,
        });
      },
      use: () => triggerEvidenceScan(),
      holdUse: (held: boolean) => {
        uiHoldRescueRef.current = held;
      },
      vision: (tool: 'nvg' | 'thermal') => toggleVisionTool(tool),
      cell: () => rechargeSupplyCells(),
    };
    return () => {
      delete w.__forgottenTest;
    };
  }, [triggerEvidenceScan, toggleVisionTool, rechargeSupplyCells]);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    if (phase === 'victory' || phase === 'defeat') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = phase;
    }
  }, [phase]);

  // Keep audio mute synced
  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  // Live P04 WebSocket co-op session sync when launched from P04 Co-op room
  useEffect(() => {
    if (!coopRoomCode) return;
    let disposed = false;
    const ws = new WebSocket(getMatchWebSocketUrl());
    coopWsRef.current = ws;

    const pingId = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping', clientTimeMs: performance.now() }));
      }
    }, 1500);

    ws.addEventListener('open', () => {
      if (disposed) return;
      ws.send(
        JSON.stringify({
          type: 'join',
          roomCode: coopRoomCode,
          playerId: coopLocalIdRef.current,
          callsign: coopCallsign,
        }),
      );
      ws.send(JSON.stringify({ type: 'ping', clientTimeMs: performance.now() }));
      setCoopHud((prev) => ({ ...prev, connected: true }));
    });

    ws.addEventListener('message', (ev) => {
      if (disposed) return;
      let msg: { type: string; snapshot?: MatchRoomSnapshot; clientTimeMs?: number };
      try {
        msg = JSON.parse(String(ev.data)) as {
          type: string;
          snapshot?: MatchRoomSnapshot;
          clientTimeMs?: number;
        };
      } catch {
        return;
      }

      if (msg.type === 'pong' && typeof msg.clientTimeMs === 'number') {
        coopRttRef.current = Math.max(1, Math.round(performance.now() - msg.clientTimeMs));
        return;
      }

      if (msg.snapshot) {
        coopSnapshotRef.current = msg.snapshot;
        for (const anomId of msg.snapshot.scannedAnomalies) {
          simRef.current.scannedIds.add(anomId);
        }
        const squadCount = msg.snapshot.players.filter((p) => p.status === 'connected').length;
        const openDoors = msg.snapshot.doors.filter((d) => d.isOpen).length;
        setCoopHud({
          connected: true,
          squadCount,
          rttMs: coopRttRef.current,
          openDoors,
        });
      }
    });

    ws.addEventListener('close', () => {
      if (!disposed) {
        setCoopHud((prev) => ({ ...prev, connected: false }));
      }
    });

    return () => {
      disposed = true;
      window.clearInterval(pingId);
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'leave' }));
        }
        ws.close(1000, 'Exited 3D co-op view');
      } catch {
        // ignore
      }
      if (coopWsRef.current === ws) {
        coopWsRef.current = null;
      }
    };
  }, [coopRoomCode, coopCallsign]);

  // Keyboard & pointer listeners on window
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const code = e.code;

      if (phaseRef.current === 'title' && (code === 'Enter' || code === 'Space')) {
        e.preventDefault();
        startBenchmark();
        return;
      }

      if (code === 'Escape' || code === 'KeyP') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (code === 'KeyH') {
        setDockCollapsed((c) => !c);
        return;
      }
      if (code === 'KeyM') {
        setMuted((m) => !m);
        return;
      }
      if (code === 'KeyR' && phaseRef.current !== 'title') {
        startBenchmark();
        return;
      }

      if (phaseRef.current !== 'playing') return;

      if (code === 'KeyB' && !e.repeat) {
        rechargeSupplyCells();
        return;
      }
      if (code === 'KeyF' && !e.repeat) {
        if (!simRef.current.stealth.isHiding) {
          toggleFlashlight();
        }
        return;
      }
      if (code === 'KeyE' && !e.repeat) {
        triggerEvidenceScan();
        // Keep KeyE tracked in keysRef so holding E stabilizes downed teammate BRAVO-2
        keysRef.current.add(code);
        return;
      }
      if (code === 'KeyG' && !e.repeat) {
        triggerParanormalEventNow();
        return;
      }
      if (code === 'KeyV' && !e.repeat) {
        if (!walkieToggleRef.current && !keysRef.current.has('KeyV')) {
          broadcastWalkieState(true);
        }
        keysRef.current.add(code);
        return;
      }
      if (code === 'KeyC' && !e.repeat && !simRef.current.stealth.isHiding) {
        simRef.current.isCrouching = !simRef.current.isCrouching;
        return;
      }
      if (code === 'Space' && simRef.current.stealth.isHiding) {
        e.preventDefault();
      }
      if (code === 'KeyN' && !e.repeat) {
        toggleVisionTool('nvg');
        return;
      }
      if (code === 'KeyT' && !e.repeat) {
        toggleVisionTool('thermal');
        return;
      }
      if (code === 'Digit1') applyQualityPreset('low');
      if (code === 'Digit2') applyQualityPreset('medium');
      if (code === 'Digit3') applyQualityPreset('high');
      if (code === 'Digit4') applyQualityPreset('ultra');

      keysRef.current.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyV' && keysRef.current.has('KeyV')) {
        keysRef.current.delete('KeyV');
        if (!walkieToggleRef.current) {
          broadcastWalkieState(false);
        }
        return;
      }
      keysRef.current.delete(e.code);
    };

    const clearHeld = () => {
      const wasHoldingV = keysRef.current.has('KeyV');
      keysRef.current.clear();
      touchMoveRef.current = { x: 0, y: 0 };
      touchTurnRef.current = 0;
      touchSprintRef.current = false;
      uiHoldBreathRef.current = false;
      uiHoldRescueRef.current = false;
      if (wasHoldingV && !walkieToggleRef.current) {
        broadcastWalkieState(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
    document.addEventListener('visibilitychange', clearHeld);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
      document.removeEventListener('visibilitychange', clearHeld);
    };
  }, [
    applyQualityPreset,
    toggleVisionTool,
    broadcastWalkieState,
    rechargeSupplyCells,
    startBenchmark,
    toggleFlashlight,
    togglePause,
    triggerEvidenceScan,
    triggerParanormalEventNow,
  ]);

  // Mount Three.js WebGLRenderer & 30m Hospital Corridor ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    isSoftwareGlRef.current = isSoftwareGl;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        // At phone pixel densities MSAA buys little visually but costs fill rate.
        antialias: !isSoftwareGl && !deviceProfile.isTouch,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL2 context could not be initialized in this browser.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 0.72 : maxPixelRatio(deviceProfile, false) * 0.8);
    renderer.shadowMap.enabled = !isSoftwareGl;
    // Soft PCF takes many more shadow-map samples per pixel; plain PCF is far cheaper on phones.
    renderer.shadowMap.type = deviceProfile.isTouch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    // Stop the browser from scrolling or pinch-zooming when a thumb drags to look around.
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.dataset.testid = 'corridor-webgl-canvas';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const camera = new THREE.PerspectiveCamera(
      68,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      65,
    );
    camera.rotation.order = 'YXZ';

    const bundle = buildHospitalCorridorScene(renderer, isSoftwareGl, {
      isTouch: deviceProfile.isTouch,
    });
    bundle.applyP02Lighting(p02LightingRef.current);
    bundle.applyP06MissionState({
      clues: simRef.current.seededClues,
      flippedBreakers: simRef.current.flippedBreakers,
      extractionUnlocked: simRef.current.extractionUnlocked,
      downedTeammate: simRef.current.downedTeammate,
    });
    sceneBundleRef.current = bundle;
    // Apply the starting tier's resolution, shadows and light budget before the first frame.
    applyQualityPreset(qualityTierRef.current);

    const audio = new HorrorAudioEngine();
    audio.applyMix(p02AudioRef.current);
    audioRef.current = audio;

    if (!isSoftwareGl) {
      renderer.compile(bundle.scene, camera);
    }

    // Drag-to-look & optional pointer lock on canvas. Only the pointer that
    // started the drag steers the camera, so on phones the left thumb on the
    // joystick never mixes into the right thumb's look swipe.
    let dragging = false;
    let dragPointerId: number | null = null;
    let lastMouseX = 0;
    let lastMouseY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (phaseRef.current !== 'playing') return;
      if (dragging) return;
      dragging = true;
      dragPointerId = e.pointerId;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      if (e.pointerType !== 'mouse') {
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // Pointer already gone (very fast tap); dragging still works without capture.
        }
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (dragging && e.pointerId !== dragPointerId) return;
      if (phaseRef.current !== 'playing') return;
      const sens = p01ControlsRef.current.lookSensitivity;
      const ySign = p01ControlsRef.current.invertLookY ? 1 : -1;
      if (document.pointerLockElement === renderer.domElement) {
        simRef.current.yaw -= e.movementX * 0.0022 * sens;
        simRef.current.pitch = clamp(
          simRef.current.pitch + e.movementY * 0.002 * sens * ySign,
          -0.78,
          0.78,
        );
      } else if (dragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        simRef.current.yaw -= dx * 0.0042 * sens;
        simRef.current.pitch = clamp(
          simRef.current.pitch + dy * 0.0032 * sens * ySign,
          -0.78,
          0.78,
        );
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== null && e.pointerId !== dragPointerId) return;
      dragging = false;
      dragPointerId = null;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Reload or restart benchmark to recover.');
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Loop pacing: GPU uses requestAnimationFrame, Software WebGL uses afterDraw(tick)
    let frameId = 0;
    let disposed = false;
    let lastTimeMs = performance.now();
    let fpsAccumFrames = 0;
    let fpsAccumMs = 0;
    let currentFps = 60;
    let currentFrameMs = 16.6;
    let lastHudPushMs = 0;
    let lastCoopSendMs = 0;
    let tourElapsed = 0;
    // Each HUD push re-renders this whole view; phones get 4 Hz instead of 8 Hz,
    // and unchanged snapshots are skipped entirely.
    const hudIntervalMs = deviceProfile.isTouch ? 250 : 125;
    const backgroundColor = new THREE.Color(0x07090b);
    bundle.scene.background = backgroundColor;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const startedWaitMs = performance.now();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && performance.now() - startedWaitMs < 250) {
          frameId = window.setTimeout(poll, 16);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 16);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const rawDt = (nowMs - lastTimeMs) / 1000;
      lastTimeMs = nowMs;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      fpsAccumFrames += 1;
      fpsAccumMs += rawDt * 1000;
      if (fpsAccumMs >= 400) {
        currentFps = Math.round((fpsAccumFrames / fpsAccumMs) * 1000);
        currentFrameMs = Number((fpsAccumMs / fpsAccumFrames).toFixed(1));
        fpsAccumFrames = 0;
        fpsAccumMs = 0;
        // Adaptive resolution. Skip hidden tabs and stalls (tab switches, GC
        // pauses), which would otherwise read as a slow GPU.
        if (!isSoftwareGl && !document.hidden && currentFrameMs < 250) {
          const changed = dynamicResRef.current?.update(currentFrameMs, nowMs);
          if (changed != null) applyRenderScale();
        }
      }

      const s = simRef.current;
      const curPhase = phaseRef.current;

      // Update tone mapping / lighting tint for Night Vision & Thermal optical modes
      // (mutates one Color instead of allocating a new one every frame).
      const activeP02 = p02LightingRef.current;
      if (visionRef.current === 'nvg') {
        renderer.toneMappingExposure = 1.85;
        backgroundColor.setHex(0x06140c);
        if (bundle.scene.fog instanceof THREE.FogExp2) bundle.scene.fog.color.setHex(0x06140c);
      } else if (visionRef.current === 'thermal') {
        renderer.toneMappingExposure = 1.45;
        backgroundColor.setHex(0x090b1a);
        if (bundle.scene.fog instanceof THREE.FogExp2) bundle.scene.fog.color.setHex(0x090b1a);
      } else {
        const expMap =
          ADDRESSABLE_BUNDLES.find((b) => b.id === p09ExpansionRef.current.mapId) ??
          ADDRESSABLE_BUNDLES[0];
        const expEv =
          SEASONAL_EVENTS.find((e) => e.id === p09ExpansionRef.current.eventId) ??
          SEASONAL_EVENTS[0];
        const fogHex = expEv.fogTintHex ?? expMap.atmosphere.fogHex;
        const blackoutScale = expEv.id === 'blackout_solstice' ? 0.78 : 1.0;
        renderer.toneMappingExposure =
          activeP02.exposure * expMap.atmosphere.exposureMult * blackoutScale;
        backgroundColor.setHex(fogHex);
        if (bundle.scene.fog instanceof THREE.FogExp2) bundle.scene.fog.color.setHex(fogHex);
      }

      if (curPhase === 'title') {
        tourElapsed += dt;
        // Live World Camera Tour gliding down the dimly lit 30m hospital corridor
        const tourZ = -2.2 - ((Math.sin(tourElapsed * 0.22 - Math.PI / 2) + 1) * 0.5) * 14.0;
        const tourX = Math.sin(tourElapsed * 0.35) * 0.35;
        camera.position.set(tourX, 1.62 + Math.sin(tourElapsed * 0.8) * 0.03, tourZ);
        camera.lookAt(Math.sin(tourElapsed * 0.25) * 0.4, 1.45, tourZ - 10);

        bundle.flashlight.intensity = activeP02.flashlightLumens * 0.78;
        bundle.flashlightBeam.visible = false;
        bundle.flashlight.position.copy(camera.position);
        _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
        _targetPos.copy(camera.position).addScaledVector(_fwd, 10);
        bundle.flashlightTarget.position.copy(_targetPos);
        bundle.flashlightBeam.position.copy(camera.position).addScaledVector(_fwd, 0.2);
        bundle.flashlightBeam.quaternion.copy(camera.quaternion);

        bundle.updateAtmosphere(
          tourElapsed,
          'patrol',
          true,
          Math.sin(tourElapsed * 0.4) * 0.25,
          -22.5 + Math.cos(tourElapsed * 0.25) * 3.5,
          tourX,
          tourZ,
          s.scannedIds,
        );
      } else if (curPhase === 'playing') {
        s.elapsedSec += dt;
        const keys = keysRef.current;

        // Turning via Q/E or Left/Right arrow keys + touch button
        let turnInput = touchTurnRef.current;
        if (keys.has('KeyQ') || keys.has('ArrowLeft')) turnInput += 1;
        if (keys.has('KeyE') === false && keys.has('ArrowRight')) turnInput -= 1;
        s.yaw += turnInput * 1.95 * dt;

        const hideSpot = s.stealth.isHiding
          ? CORRIDOR_HIDING_SPOTS.find((h) => h.id === s.stealth.spotId) ?? null
          : null;
        if (hideSpot) {
          // Constrain peek arc inside steel locker or under-bed shelter
          s.yaw = clamp(s.yaw, hideSpot.lookYaw - 0.42, hideSpot.lookYaw + 0.42);
        }

        // Forward/Strafe movement via WASD / ArrowUp / ArrowDown + virtual touch pad
        let moveFwd = -touchMoveRef.current.y;
        let moveRight = touchMoveRef.current.x;
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveFwd += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveFwd -= 1;
        if (keys.has('KeyD')) moveRight += 1;
        if (keys.has('KeyA')) moveRight -= 1;

        const wantsSprint =
          !s.stealth.isHiding &&
          (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprintRef.current) &&
          moveFwd > 0.1 &&
          !s.isCrouching;
        const isSprinting = wantsSprint && s.stamina > 8;
        if (isSprinting) {
          s.stamina = clamp(s.stamina - 22 * dt, 0, 100);
        } else {
          s.stamina = clamp(s.stamina + 14 * dt, 0, 100);
        }

        const speed = s.isCrouching ? 1.55 : isSprinting ? 4.25 : 2.65;
        const inputLen = s.stealth.isHiding ? 0 : Math.hypot(moveFwd, moveRight);
        let movedDist = 0;

        if (inputLen > 0.01) {
          const nf = moveFwd / inputLen;
          const nr = moveRight / inputLen;
          const sinY = Math.sin(s.yaw);
          const cosY = Math.cos(s.yaw);
          // Forward vector for yaw=0 is (0, 0, -1)
          const dx = (-sinY * nf + cosY * nr) * speed * dt;
          const dz = (-cosY * nf - sinY * nr) * speed * dt;

          const resolved = resolveCorridorMovement(s.px, s.pz, s.px + dx, s.pz + dz);
          movedDist = Math.hypot(resolved.x - s.px, resolved.z - s.pz);
          s.px = resolved.x;
          s.pz = resolved.z;
          s.walkDist += movedDist;
          s.stepAccum += movedDist;
          if (s.stepAccum >= (isSprinting ? 1.65 : 1.35)) {
            s.stepAccum = 0;
            audio.playFootstep(isSprinting);
          }
        }

        // Smooth crouch / hiding eye height & distance-synced head bob
        const targetEyeY = hideSpot
          ? hideSpot.kind === 'bed'
            ? 0.62
            : 1.44
          : s.isCrouching
            ? 1.08
            : 1.62;
        s.py = THREE.MathUtils.damp(s.py, targetEyeY, 9, dt);
        const bobAmp = movedDist > 0.001 ? (isSprinting ? 0.055 : 0.032) : 0.005;
        const bobY = s.stealth.isHiding ? 0 : Math.sin(s.walkDist * 4.4) * bobAmp;
        const bobX = s.stealth.isHiding ? 0 : Math.cos(s.walkDist * 2.2) * bobAmp * 0.5;

        // P05 Stealth Breath-Hold & Heartbeat Tension Loop
        const preDist = Math.hypot(s.px - s.creature.x, s.pz - s.creature.z);
        const wantsHoldBreath =
          s.stealth.isHiding && (keys.has('Space') || uiHoldBreathRef.current);
        const nextStealth = stepStealthBreath(
          { ...s.stealth, holdingBreath: wantsHoldBreath },
          preDist,
          p05AiConfigRef.current,
          dt,
        );
        if (nextStealth.gaspTriggered && !s.stealth.gaspTriggered) {
          audio.playBreathGasp();
          s.trauma = Math.min(0.65, s.trauma + 0.35);
          uiHoldBreathRef.current = false;
        }
        s.stealth = nextStealth;

        // P05 3-Channel Server-Authoritative Perception AI (Zero Wallhack LOS)
        const activity: InvestigatorActivity = isSprinting
          ? 'sprint'
          : movedDist > 0.001
            ? s.isCrouching
              ? 'crouch_walk'
              : 'walk'
            : 'idle';

        const prevCx = s.creature.x;
        const prevCz = s.creature.z;
        // Difficulty scales the entity's senses and speed; low sanity sharpens
        // its hearing and, once broken, draws it toward the player.
        const difficulty = getDifficulty(difficultyRef.current);
        const mind = sanityEffects(s.sanity);
        const baseAi = p05AiConfigRef.current;
        const aiStep = stepP05CreatureAi(
          s.creature,
          s.px,
          s.pz,
          {
            activity,
            flashlightOn: s.flashlightOn,
            isHiding: s.stealth.isHiding,
            holdingBreath: s.stealth.holdingBreath,
            gaspTriggered: s.stealth.gaspTriggered,
          },
          {
            ...baseAi,
            hearingRadiusMeters: baseAi.hearingRadiusMeters * difficulty.hearingMult * mind.hearingMult,
            visionRangeMeters: baseAi.visionRangeMeters * difficulty.sightMult,
            flashlightDetectMeters: baseAi.flashlightDetectMeters * difficulty.sightMult,
          },
          dt,
          {
            speedMult: difficulty.creatureSpeedMult,
            viewConeHalfAngleRad: difficulty.viewConeHalfAngleRad,
            extraAlertnessPerSec: mind.alertnessPerSec,
          },
        );
        s.creature = aiStep.creature;
        s.lastNoiseDb = aiStep.stimulus.soundEmissionDb;
        s.lastHasLos = aiStep.stimulus.hasLineOfSight;
        s.lastWallOccluded = aiStep.stimulus.wallOccluded;

        const creatureDist = Math.hypot(s.px - s.creature.x, s.pz - s.creature.z);
        const creatureMoved = Math.hypot(s.creature.x - prevCx, s.creature.z - prevCz) > 0.002;

        // P07 Spatial Proximity Voice & Walkie-Talkie PTT Acoustic Coupling to P05 AI
        const p07Cfg = p07ConfigRef.current;
        const walkieOn = walkieToggleRef.current || keys.has('KeyV');
        const remotePeer = coopSnapshotRef.current?.players.find(
          (p) => p.playerId !== coopLocalIdRef.current && p.status === 'connected',
        );
        const voicePeerX = remotePeer ? remotePeer.x : s.downedTeammate.x;
        const voicePeerZ = remotePeer ? remotePeer.z : s.downedTeammate.z;
        const voiceSample = calculateSpatialVoiceAttenuation(
          s.px,
          s.pz,
          voicePeerX,
          voicePeerZ,
          walkieOn,
          p07Cfg,
        );
        if (walkieOn) {
          s.lastNoiseDb = Math.max(s.lastNoiseDb, voiceSample.monsterAlertDb);
          if (creatureDist <= p05AiConfigRef.current.hearingRadiusMeters) {
            s.creature.alertness = clamp(s.creature.alertness + 0.35 * dt, 0, 1);
            if (s.creature.mode !== 'hunt') {
              s.creature.targetX = s.px;
              s.creature.targetZ = s.pz;
            }
          }
        }

        // P05 Paranormal Event Director (Breaker Blackout, Door Slam, Shadow Silhouette)
        if (s.paranormalEvent) {
          s.paranormalEvent = {
            ...s.paranormalEvent,
            remainingSec: s.paranormalEvent.remainingSec - dt,
          };
          if (s.paranormalEvent.remainingSec <= 0) {
            s.paranormalEvent = null;
          }
        } else if (s.elapsedSec >= s.nextEventAtSec) {
          const seq: ParanormalEventType[] = [
            'breaker_trip',
            'door_slam',
            'shadow_silhouette',
          ];
          const autoKind = seq[s.eventCounter % seq.length];
          s.eventCounter += 1;
          s.paranormalEvent = createParanormalEvent(autoKind, s.pz, s.eventCounter);
          s.nextEventAtSec =
            s.elapsedSec + Math.max(15, p05AiConfigRef.current.paranormalCooldownSec);
          if (autoKind === 'breaker_trip') audio.playBreakerTrip();
          else if (autoKind === 'door_slam') audio.playDoorSlam();
          else audio.playApparitionWhisper();
        }

        const ev = s.paranormalEvent;
        const breakerBlackout = ev?.activeType === 'breaker_trip';
        const shadowOpacity =
          ev?.activeType === 'shadow_silhouette'
            ? clamp(Math.sin((ev.remainingSec / ev.durationSec) * Math.PI) * 0.92, 0, 0.92)
            : 0;
        bundle.applyParanormalAtmosphere(breakerBlackout, {
          active: ev?.activeType === 'shadow_silhouette',
          x: ev?.shadowX ?? 0,
          z: ev?.shadowZ ?? -14,
          opacity: shadowOpacity,
        });

        // Sanity drain in darkness or proximity to hunting creature
        let sanityDelta = 0;
        if (!s.flashlightOn && visionRef.current === 'standard') sanityDelta -= 1.8;
        if (breakerBlackout) sanityDelta -= 0.9;
        if (creatureDist < 7.5 && !s.stealth.isHiding) sanityDelta -= (7.5 - creatureDist) * 1.45;
        else if (s.flashlightOn) sanityDelta += 0.9;
        // Harder difficulties drain the mind faster (recovery is unchanged).
        if (sanityDelta < 0) sanityDelta *= difficulty.sanityDrainMult;
        s.sanity = clamp(s.sanity + sanityDelta * dt, 0, 100);

        // Trauma shake when creature hunts close
        if (s.creature.mode === 'hunt' && creatureDist < 6) {
          s.trauma = Math.min(0.65, s.trauma + dt * 0.45);
        } else {
          s.trauma = Math.max(0, s.trauma - dt * 1.2);
        }
        const shake = s.trauma * s.trauma * 0.035;
        const shakeX = (Math.random() - 0.5) * shake;
        const shakeY = (Math.random() - 0.5) * shake;

        // Apply camera transform
        camera.position.set(s.px + bobX, s.py + bobY, s.pz);
        camera.rotation.set(s.pitch + shakeY, s.yaw + shakeX, 0, 'YXZ');

        // Position player flashlight slightly below-right of eye for realistic cast angle
        _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
        _right.crossVectors(_fwd, _up).normalize();
        bundle.flashlight.position
          .copy(camera.position)
          .addScaledVector(_right, 0.16)
          .addScaledVector(_up, -0.14);
        _targetPos.copy(camera.position).addScaledVector(_fwd, 12);
        bundle.flashlightTarget.position.copy(_targetPos);

        // P02 calibrated lumens + paranormal electromagnetic flutter when entity closes within 8m
        const dread = clamp((8.0 - creatureDist) / 6.5, 0, 1);
        const dreadFlutter =
          dread > 0.02
            ? 1 - dread * 0.38 * Math.abs(Math.sin(s.elapsedSec * 29) * Math.cos(s.elapsedSec * 11))
            : 1;
        const baseLumens = activeP02.flashlightLumens;
        const lightIntensity =
          s.flashlightOn && !s.stealth.isHiding
            ? (visionRef.current === 'nvg' ? baseLumens * 0.42 : baseLumens) * dreadFlutter
            : 0;
        bundle.flashlight.intensity = lightIntensity;
        bundle.flashlightBeam.visible = false;
        bundle.flashlightBeam.position.copy(bundle.flashlight.position).addScaledVector(_fwd, 0.12);
        bundle.flashlightBeam.quaternion.copy(camera.quaternion);

        const flickerFactor = bundle.updateAtmosphere(
          s.elapsedSec,
          s.creature.mode,
          creatureMoved,
          s.creature.x,
          s.creature.z,
          s.px,
          s.pz,
          s.scannedIds,
        );

        // P06 Investigator Toolkit Battery Economy (scaled by gameplay-earned P08 equipment tier)
        const p06Cfg = p06ConfigRef.current;
        const flashEff =
          p08LoadoutRef.current.flashlightTier === 3
            ? 0.66
            : p08LoadoutRef.current.flashlightTier === 2
              ? 0.82
              : 1.0;
        // The run's chosen difficulty sets battery drain (instead of the P06 dashboard value).
        const effectiveP06Cfg: P06MissionConfig = {
          ...p06Cfg,
          difficulty: 'standard',
          flashlightDrainPctPerSec:
            p06Cfg.flashlightDrainPctPerSec * flashEff * difficulty.batteryDrainMult,
          nvgDrainPctPerSec: p06Cfg.nvgDrainPctPerSec * difficulty.batteryDrainMult,
          thermalDrainPctPerSec: p06Cfg.thermalDrainPctPerSec * difficulty.batteryDrainMult,
        };
        const nextBatteries = stepToolBatteries(
          s.batteries,
          { flashlightOn: s.flashlightOn && !s.stealth.isHiding, visionMode: visionRef.current },
          effectiveP06Cfg,
          dt,
        );
        s.batteries = nextBatteries;
        if (s.flashlightOn && nextBatteries.flashlight <= 0.1) {
          s.flashlightOn = false;
        }
        if (visionRef.current === 'nvg' && nextBatteries.nvg <= 0.1) {
          visionRef.current = 'standard';
          setVisionMode('standard');
        } else if (visionRef.current === 'thermal' && nextBatteries.thermal <= 0.1) {
          visionRef.current = 'standard';
          setVisionMode('standard');
        }

        // P06 Downed Teammate Rescue Stabilization (BRAVO-2 in Room 102)
        const downedDist = Math.hypot(
          s.px - s.downedTeammate.x,
          s.pz - s.downedTeammate.z,
        );
        const holdingRescue =
          !s.stealth.isHiding &&
          s.downedTeammate.active &&
          downedDist <= 2.4 &&
          (keys.has('KeyE') || uiHoldRescueRef.current);
        const wasRescued = s.downedTeammate.rescued;
        s.downedTeammate = stepDownedRescue(
          s.downedTeammate,
          downedDist,
          holdingRescue,
          p06Cfg,
          dt,
        );
        if (s.downedTeammate.rescued && !wasRescued) {
          audio.playRescueRevive();
          uiHoldRescueRef.current = false;
        }

        // Evidence scans take time: stay close with the right tool on, or it cancels.
        if (s.scan) {
          const clue = s.seededClues.find((c) => c.id === s.scan?.id);
          const inRange =
            clue && Math.hypot(s.px - clue.x, s.pz - clue.z) < 2.6 && !s.stealth.isHiding;
          if (!clue || !inRange || !canReadEvidence(clue.evidenceType, visionRef.current)) {
            s.scan = null;
          } else {
            s.scan.progress += dt / SCAN_DURATION_SEC;
            if (s.scan.progress >= 1) completeEvidenceScan(clue.id);
          }
        }
        if (s.scanBlocked && s.elapsedSec > s.scanBlocked.untilSec) s.scanBlocked = null;

        // P06 Cold-Spot Thermal Imager & Contract Phase Machine (with P09 seasonal temp offset)
        const expEventForTemp =
          SEASONAL_EVENTS.find((e) => e.id === p09ExpansionRef.current.eventId) ??
          SEASONAL_EVENTS[0];
        const thermal = calculateThermalReadingC(
          s.px,
          s.pz,
          s.seededClues,
          s.creature.x,
          s.creature.z,
        );
        s.thermalTempC = Number((thermal.tempC + expEventForTemp.tempDeltaC).toFixed(1));
        s.isColdSpot = thermal.isColdSpot || s.thermalTempC <= 4.0;

        const nextPhase = computeContractPhase({
          cluesFound: s.scannedIds.size,
          clueTarget: p06Cfg.clueTargetCount,
          breakersFlipped: s.flippedBreakers.size,
          requireBreaker: p06Cfg.requireBreakerRestore,
          playerZ: s.pz,
          playerAlive: true,
        });
        s.contractPhase = nextPhase;

        const nowUnlocked = nextPhase === 'extraction' || nextPhase === 'extracted';
        if (nowUnlocked && !s.extractionUnlocked) {
          s.extractionUnlocked = true;
          s.extractionBannerUntilSec = s.elapsedSec + 7.5;
          audio.playExtractionUnlock();
        }

        // Sync 3D anomaly beacons, breaker switch levers, exit sign LED, and BRAVO-2 posture
        bundle.applyP06MissionState({
          clues: s.seededClues,
          flippedBreakers: s.flippedBreakers,
          extractionUnlocked: s.extractionUnlocked,
          downedTeammate: s.downedTeammate,
        });

        const emf = calculateEmfLevel(
          s.px,
          s.pz,
          s.creature.x,
          s.creature.z,
          s.scannedIds,
          s.seededClues,
        );
        audio.updateAmbience(flickerFactor, creatureDist, emf.level, nowMs);

        // Win condition: Contract extracted (all seeded clues + dual breakers if required + Exit Double Doors)
        if (nextPhase === 'extracted') {
          const rescueStatus = !p06Cfg.enableDownedRescue
            ? 'Solo Contract'
            : s.downedTeammate.rescued
              ? 'BRAVO-2 Rescued'
              : s.downedTeammate.lost
                ? 'BRAVO-2 Lost'
                : 'Left Behind';
          const settlementKey = runSettlementKeyRef.current;
          setEndSnapshot({
            timeSec: Math.round(s.elapsedSec),
            scanned: s.scannedIds.size,
            sanity: Math.round(s.sanity),
            depthMeters: 30,
            contractSeed: p06Cfg.contractSeed,
            breakersFlipped: s.flippedBreakers.size,
            rescueStatus,
          });
          void fetch('/api/p08/settle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              matchId: coopRoomCode || p06Cfg.contractSeed,
              idempotencyKey: settlementKey,
              outcome: 'extracted',
              cluesFound: s.scannedIds.size,
              breakersFlipped: s.flippedBreakers.size,
              teammateRescued: s.downedTeammate.rescued,
              difficulty: difficultyRef.current,
            }),
          })
            .then((r) => r.json())
            .then((d: { xpAwarded?: number; creditsAwarded?: number }) => {
              setEndSnapshot((prev) =>
                prev
                  ? { ...prev, settledXp: d.xpAwarded ?? 0, settledCredits: d.creditsAwarded ?? 0 }
                  : prev,
              );
            })
            .catch(() => {});
          document.exitPointerLock?.();
          setPhase('victory');
        } else if (
          creatureDist < 1.15 &&
          s.elapsedSec > 5 &&
          (!s.stealth.isHiding || s.stealth.gaspTriggered)
        ) {
          const rescueStatus = !p06Cfg.enableDownedRescue
            ? 'Solo Contract'
            : s.downedTeammate.rescued
              ? 'BRAVO-2 Rescued'
              : s.downedTeammate.lost
                ? 'BRAVO-2 Lost'
                : 'Unstabilized';
          const settlementKey = runSettlementKeyRef.current;
          // Defeat condition (protected while silently hidden in locker/under-bed)
          setEndSnapshot({
            timeSec: Math.round(s.elapsedSec),
            scanned: s.scannedIds.size,
            sanity: Math.round(s.sanity),
            depthMeters: Math.round(Math.abs(s.pz)),
            contractSeed: p06Cfg.contractSeed,
            breakersFlipped: s.flippedBreakers.size,
            rescueStatus,
          });
          void fetch('/api/p08/settle', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              matchId: coopRoomCode || p06Cfg.contractSeed,
              idempotencyKey: settlementKey,
              outcome: 'wiped',
              cluesFound: s.scannedIds.size,
              breakersFlipped: s.flippedBreakers.size,
              teammateRescued: s.downedTeammate.rescued,
              difficulty: difficultyRef.current,
            }),
          })
            .then((r) => r.json())
            .then((d: { xpAwarded?: number; creditsAwarded?: number }) => {
              setEndSnapshot((prev) =>
                prev
                  ? { ...prev, settledXp: d.xpAwarded ?? 0, settledCredits: d.creditsAwarded ?? 0 }
                  : prev,
              );
            })
            .catch(() => {});
          document.exitPointerLock?.();
          setPhase('defeat');
        }

        // Throttled HUD snapshot update (<= 8Hz)
        if (nowMs - lastHudPushMs >= hudIntervalMs) {
          lastHudPushMs = nowMs;
          const nearBreakerNode = !s.stealth.isHiding
            ? findNearestUnflippedBreaker(s.px, s.pz, s.flippedBreakers, 2.4)
            : null;
          // Prompt priority: breaker > dying teammate > evidence > hiding spot.
          const nearDownedRescue =
            !s.stealth.isHiding &&
            !nearBreakerNode &&
            s.downedTeammate.active &&
            !s.downedTeammate.rescued &&
            !s.downedTeammate.lost &&
            downedDist <= 2.4;
          const nearestClue =
            !s.stealth.isHiding &&
            !nearBreakerNode &&
            !nearDownedRescue &&
            emf.nearestUnscannedId &&
            emf.nearestUnscannedDist < 2.6
              ? s.seededClues.find((c) => c.id === emf.nearestUnscannedId) ?? null
              : null;
          const nearestAnom = nearestClue
            ? `${nearestClue.title} (${nearestClue.evidenceType})`
            : null;
          const neededTool =
            nearestClue && !canReadEvidence(nearestClue.evidenceType, visionRef.current)
              ? toolLabel(requiredToolFor(nearestClue.evidenceType))
              : s.scanBlocked
                ? toolLabel(s.scanBlocked.tool)
                : null;
          const plan = planObjectives({
            playerX: s.px,
            playerZ: s.pz,
            clues: s.seededClues,
            scannedIds: s.scannedIds,
            breakers: BREAKER_SWITCH_NODES,
            flippedBreakers: s.flippedBreakers,
            rescue: s.downedTeammate,
            exitZ: -28.6,
          });
          const target = plan.target;
          const targetBearingDeg = target
            ? Math.round((relativeBearing(s.px, s.pz, s.yaw, target.x, target.z) * 180) / Math.PI / 5) * 5
            : null;
          const nearHide =
            !s.stealth.isHiding && !nearBreakerNode && !nearestAnom && !nearDownedRescue
              ? findNearestHidingSpot(s.px, s.pz, 2.2)?.label ?? null
              : null;

          const nextHud: HudSnapshot = {
            fps: currentFps,
            frameMs: currentFrameMs,
            drawCalls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            depthMeters: Number(clamp(Math.abs(s.pz), 0, 30).toFixed(1)),
            zoneLabel: getZoneLabelAt(s.px, s.pz),
            sanity: Math.round(s.sanity),
            stamina: Math.round(s.stamina),
            emfLevel: emf.level,
            scannedCount: s.scannedIds.size,
            canScanLabel: nearestAnom,
            nearHidingLabel: nearHide,
            isHiding: s.stealth.isHiding,
            hidingLabel: hideSpot?.label ?? null,
            holdingBreath: s.stealth.holdingBreath,
            breathReservePct: Math.round(s.stealth.breathReservePct),
            heartbeatBpm: s.stealth.heartbeatBpm,
            noiseDb: Math.round(s.lastNoiseDb),
            hasLineOfSight: s.lastHasLos,
            wallOccluded: s.lastWallOccluded,
            activeEventLabel: s.paranormalEvent?.label ?? null,
            activeEventType: s.paranormalEvent?.activeType ?? null,
            creatureMode: s.creature.mode,
            creatureDist: Number(creatureDist.toFixed(1)),
            flashlightOn: s.flashlightOn,
            isCrouching: s.isCrouching,
            elapsedSec: Math.floor(s.elapsedSec),
            contractPhase: s.contractPhase,
            breakersFlipped: s.flippedBreakers.size,
            breakersTotal: BREAKER_SWITCH_NODES.length,
            nearBreakerLabel: nearBreakerNode?.label ?? null,
            thermalTempC: s.thermalTempC,
            isColdSpot: s.isColdSpot,
            batteryFlashlight: Math.round(s.batteries.flashlight),
            batteryNvg: Math.round(s.batteries.nvg),
            batteryThermal: Math.round(s.batteries.thermal),
            downedActive: s.downedTeammate.active,
            downedCallsign: s.downedTeammate.callsign,
            downedBleedoutSec: Math.ceil(s.downedTeammate.bleedoutRemainingSec),
            downedRescuePct: Math.round(s.downedTeammate.rescueProgressPct),
            downedRescued: s.downedTeammate.rescued,
            downedLost: s.downedTeammate.lost,
            nearDownedRescue,
            extractionBanner:
              s.extractionUnlocked && s.elapsedSec < s.extractionBannerUntilSec
                ? 'Extraction Doors Unlocked · Proceed to Exit'
                : null,
            walkieTransmitting: walkieOn,
            voiceChannelMode: voiceSample.channelMode,
            voiceLinkLabel:
              voiceSample.channelMode === 'walkie_talkie'
                ? `CH-04 TX · ${voiceSample.monsterAlertDb} dB`
                : voiceSample.channelMode === 'proximity_occluded'
                  ? `PROX · WALL -${p07Cfg.wallOcclusionDb} dB`
                  : voiceSample.channelMode === 'proximity_clear'
                    ? `PROX · CLEAR (${voiceSample.distanceMeters.toFixed(0)}m)`
                    : 'PROX · OUT OF RANGE',
            scanProgressPct: s.scan ? Math.min(100, Math.round(s.scan.progress * 100)) : null,
            scanNeedsTool: neededTool,
            batteryCells: s.batteryCells,
            sanityWarning: s.sanity < SANITY_WARNING_THRESHOLD,
            objectivesJson: JSON.stringify(plan.items),
            targetBearingDeg,
            targetLabel: target?.label ?? null,
            targetDistM: target ? Math.round(Math.hypot(target.x - s.px, target.z - s.pz)) : null,
          };
          if (!isSameHudSnapshot(hudRef.current, nextHud)) {
            setHud(nextHud);
          }
        }
        // Stream local transform to P04 authoritative WebSocket server (~15Hz)
        const ws = coopWsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN && nowMs - lastCoopSendMs >= 66) {
          lastCoopSendMs = nowMs;
          coopSeqRef.current += 1;
          const slot: SharedItemSlot =
            visionRef.current === 'nvg'
              ? 'nvg'
              : visionRef.current === 'thermal'
                ? 'thermal'
                : 'flashlight';
          ws.send(
            JSON.stringify({
              type: 'input:move',
              seq: coopSeqRef.current,
              x: Number(s.px.toFixed(3)),
              y: Number(s.py.toFixed(3)),
              z: Number(s.pz.toFixed(3)),
              yaw: Number(s.yaw.toFixed(3)),
              pitch: Number(s.pitch.toFixed(3)),
              flashlightOn: s.flashlightOn,
              isCrouching: s.isCrouching,
              itemSlot: slot,
              rttMs: coopRttRef.current,
            }),
          );
        }
      }

      // Replicate remote co-op investigators & shared corridor doors from authoritative room snapshot
      const coopSnap = coopSnapshotRef.current;
      if (coopSnap) {
        bundle.syncRemotePlayers(coopSnap.players, coopLocalIdRef.current, dt);
        bundle.syncDoors(coopSnap.doors, dt);
      }

      renderer.render(bundle.scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      audio.dispose();
      bundle.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneBundleRef.current = null;
    };
  }, []);

  const activeTier = QUALITY_TIERS.find((t) => t.id === qualityTier) ?? QUALITY_TIERS[1];

  return (
    <div
      className="relative w-full h-screen overflow-hidden bg-[#07090B] select-none"
      data-testid="corridor-benchmark-shell"
    >
      {/* Isolated WebGL Canvas Mount (No React children inside) */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        style={
          visionMode === 'nvg'
            ? { filter: 'sepia(1) hue-rotate(78deg) saturate(2.1) contrast(1.18)' }
            : visionMode === 'thermal'
              ? { filter: 'contrast(1.4) saturate(1.9) hue-rotate(205deg)' }
              : undefined
        }
      />

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#090A0C] p-6">
          <div className="max-w-md border border-[#2A2E37] bg-[#121418] p-6 text-center">
            <h2 className="font-display text-2xl font-semibold text-[#F2EFE9]">
              3D Renderer Unavailable
            </h2>
            <p className="mt-2 text-sm text-[#9DA3AE]">{webglError}</p>
            <button
              type="button"
              onClick={onExitToSpec}
              className="mt-5 px-4 py-2 text-sm font-medium bg-[#D99B43] text-[#090A0C] hover:bg-[#E4AC59] transition-colors"
            >
              Return to P00 Specification
            </button>
          </div>
        </div>
      )}

      {/* Subtle Vignette & Critical Fear Border (Zero backdrop-filter over WebGL) */}
      <div
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          background:
            hud.creatureMode === 'hunt' && phase === 'playing'
              ? 'radial-gradient(circle at center, rgba(0,0,0,0) 48%, rgba(128,22,18,0.48) 100%)'
              : 'radial-gradient(circle at center, rgba(0,0,0,0) 58%, rgba(4,6,8,0.68) 100%)',
        }}
      />

      {/* ==================================================================== */}
      {/* TITLE / TOUR OVERLAY (Start-Screen Stage: Live 30m Corridor Flyover) */}
      {/* ==================================================================== */}
      {phase === 'title' && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
          <div className="flex items-center justify-between pointer-events-auto">
            <button
              type="button"
              onClick={onExitToSpec}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#D6D3CD] bg-[#0B0D10]/85 border border-[#292E36] hover:border-[#D99B43] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to P00 Specification
            </button>
            <span className="font-mono text-xs text-[#9AA1AC] tabular-nums">
              30m Corridor · 3 Furnished Rooms · Reference Scene
            </span>
          </div>

          <div className="max-w-xl pointer-events-auto">
            {/* Custom Inline SVG Architectural Crest Lockup */}
            <svg
              viewBox="0 0 360 92"
              className="w-72 md:w-96 h-auto mb-3"
              role="img"
              aria-label="The Forgotten P00 Corridor"
            >
              <line x1="0" y1="10" x2="54" y2="10" stroke="#D99B43" strokeWidth="2" />
              <text
                x="64"
                y="14"
                fill="#A8AEB8"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
                letterSpacing="2.4"
              >
                P02 VISUAL VERTICAL SLICE
              </text>
              <text
                x="0"
                y="62"
                fill="#F5F3EE"
                fontSize="54"
                fontWeight="700"
                fontFamily="Barlow Condensed, sans-serif"
                letterSpacing="3"
              >
                THE FORGOTTEN
              </text>
              <line x1="0" y1="78" x2="340" y2="78" stroke="#2B303A" strokeWidth="1" />
            </svg>

            <p className="text-sm text-[#C4C7CE] max-w-md leading-relaxed short:text-xs short:leading-snug">
              Record evidence in Rooms 101–103 — each needs the right tool (EMF, Thermal or Night
              Vision). Restore both breakers to unseal the exit. BRAVO-2 is bleeding out in 102.
              The thing in the corridor hunts by sound, light and sight.
            </p>

            {/* Difficulty */}
            <div className="mt-4 short:mt-2" role="radiogroup" aria-label="Difficulty">
              <div className="flex flex-wrap gap-1.5">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={difficultyId === d.id}
                    onClick={() => setDifficultyId(d.id)}
                    className={`px-3 py-1.5 text-xs font-medium border cursor-pointer whitespace-nowrap ${
                      difficultyId === d.id
                        ? 'bg-[#2A2418] border-[#D99B43] text-[#F2D399]'
                        : 'bg-[#12151B]/90 border-[#2C313B] text-[#C4C8D0] hover:border-[#555E6E]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-[#9AA1AC] font-mono">{getDifficulty(difficultyId).blurb}</p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 short:mt-3">
              <button
                type="button"
                data-start="true"
                onClick={startBenchmark}
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Contract
              </button>
              <button
                type="button"
                onClick={onExitToSpec}
                className="px-4 py-3 text-sm font-medium text-[#D6D3CD] bg-[#12151B]/90 border border-[#2C313B] hover:border-[#555E6E] transition-colors whitespace-nowrap cursor-pointer"
              >
                View P00 Spec
              </button>
            </div>
          </div>

          <div className="text-xs text-[#9AA1AC] font-mono short:hidden">
            {deviceProfile.isTouch
              ? 'Left stick move · Drag to look · Use: scan, flip, hide (hold to stabilise) · NVG / Therm read evidence'
              : 'WASD move · Drag or Q / ← → look · E use (hold to stabilise) · F light · N night vision · T thermal · B cell · C crouch · Shift sprint · Esc pause'}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PLAYING HUD (Minimal Perimeter Clusters + Collapsible Bottom Dock)   */}
      {/* ==================================================================== */}
      {phase === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-20">
          {/* Louvered Steel Locker / Shelter Overlay when Stealth Hiding (Zero backdrop-filter) */}
          {hud.isHiding && (
            <div
              className="pointer-events-none fixed inset-0 z-10"
              style={{
                background:
                  'repeating-linear-gradient(180deg, rgba(4,6,8,0.88) 0px, rgba(4,6,8,0.88) 16px, rgba(4,6,8,0.08) 16px, rgba(4,6,8,0.08) 46px)',
              }}
              data-testid="stealth-hiding-overlay"
            />
          )}

          {/* Subtle Top-Center Extraction Unlock or Paranormal Event Banner */}
          {hud.extractionBanner ? (
            <div
              className="fixed top-4 left-1/2 -translate-x-1/2 z-30 bg-[#0B1710]/94 border border-[#6AB882] px-4 py-2 flex items-center gap-2 font-mono text-xs text-[#D5F4DF] whitespace-nowrap"
              data-testid="extraction-unlock-banner"
            >
              <Zap className="w-3.5 h-3.5 text-[#6AB882]" />
              <span>{hud.extractionBanner}</span>
            </div>
          ) : (
            hud.activeEventLabel && (
              <div
                className="fixed top-4 left-1/2 -translate-x-1/2 z-30 bg-[#0B0D10]/92 border border-[#D99B43] px-4 py-2 flex items-center gap-2 font-mono text-xs text-[#F5EFE4] whitespace-nowrap"
                data-testid="paranormal-event-banner"
              >
                <Zap className="w-3.5 h-3.5 text-[#D99B43]" />
                <span>{hud.activeEventLabel}</span>
              </div>
            )
          )}

          {/* Landscape-only game: browsers that refuse the orientation lock get a rotate prompt. */}
          {deviceProfile.isTouch && (
            <div
              className="pointer-events-auto fixed inset-0 z-50 hidden portrait:flex flex-col items-center justify-center gap-3 bg-[#090A0C]/96 text-center px-8"
              data-testid="rotate-prompt"
            >
              <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
                <rect x="18" y="6" width="20" height="36" rx="3" fill="none" stroke="#D99B43" strokeWidth="2" />
                <path d="M10 46 A20 20 0 0 0 46 46" fill="none" stroke="#8E95A1" strokeWidth="2" />
                <path d="M46 46 l-5 -1 l3 -4" fill="none" stroke="#8E95A1" strokeWidth="2" />
              </svg>
              <p className="font-display text-xl text-[#F0EDE6]">Turn your phone sideways</p>
              <p className="text-xs text-[#9AA1AC] font-mono">The Forgotten plays in landscape.</p>
            </div>
          )}

          {/* Direction marker to the next objective */}
          {hud.targetBearingDeg !== null && hud.targetLabel && !hud.isHiding && (
            <div
              className="fixed top-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#0B0D10]/80 border border-[#2A303C] px-2.5 py-1 font-mono text-[11px] text-[#E6E4DF] whitespace-nowrap short:top-[3.5rem]"
              data-testid="objective-direction"
              aria-label={`Next: ${hud.targetLabel}, ${hud.targetDistM} metres`}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                aria-hidden="true"
                style={{ transform: `rotate(${hud.targetBearingDeg}deg)` }}
              >
                <path d="M7 1 L12 12 L7 9.2 L2 12 Z" fill="#D99B43" />
              </svg>
              <span>{hud.targetLabel}</span>
              <span className="text-[#9AA1AC] tabular-nums">{hud.targetDistM} m</span>
            </div>
          )}

          {/* Objective checklist */}
          {objectives.length > 0 && (
            <div
              className="fixed top-16 right-4 z-20 bg-[#0B0D10]/82 border border-[#242830] px-3 py-2 min-w-[190px] font-mono text-[11px] origin-top-right short:top-[3.75rem] short:right-2 short:scale-[0.85]"
              data-testid="objective-list"
            >
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#8E95A1] mb-1">
                Contract · {getDifficulty(difficultyId).label}
              </div>
              <ul className="space-y-0.5">
                {objectives.map((o) => (
                  <li
                    key={o.id}
                    className={`flex items-center gap-1.5 ${
                      o.done
                        ? 'text-[#6AB882]'
                        : o.failed
                          ? 'text-[#D65A4E] line-through'
                          : o.id === 'exit' && o.label === 'Exit sealed'
                            ? 'text-[#7C838F]'
                            : 'text-[#E6E4DF]'
                    }`}
                  >
                    <span aria-hidden="true">{o.done ? '✓' : o.failed ? '✕' : '○'}</span>
                    <span>{o.label}</span>
                    {o.optional && !o.done && !o.failed && (
                      <span className="text-[#8E95A1]">· optional</span>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-1 pt-1 border-t border-[#1D2129] text-[#9AA1AC]">
                Cells {hud.batteryCells}
                {hud.sanityWarning && (
                  <span className="block text-[#D65A4E]">Your mind is slipping — it can hear you</span>
                )}
              </div>
            </div>
          )}

          {/* Center Subtle Reticle + Contextual Breaker / Rescue / Clue / Stealth Prompt */}
          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-20">
            {!hud.isHiding && (
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <circle
                  cx="10"
                  cy="10"
                  r="2"
                  fill={
                    hud.nearBreakerLabel ||
                    hud.canScanLabel ||
                    hud.nearDownedRescue ||
                    hud.nearHidingLabel
                      ? '#D99B43'
                      : 'rgba(230,228,223,0.65)'
                  }
                />
                {(hud.nearBreakerLabel ||
                  hud.canScanLabel ||
                  hud.nearDownedRescue ||
                  hud.nearHidingLabel) && (
                  <circle cx="10" cy="10" r="8" fill="none" stroke="#D99B43" strokeWidth="1.2" />
                )}
              </svg>
            )}
            {hud.nearBreakerLabel && (
              <button
                type="button"
                onClick={triggerEvidenceScan}
                className="pointer-events-auto mt-3 px-3 py-1.5 text-xs font-medium bg-[#0B0D10]/92 border border-[#D99B43] text-[#F5EFE4] whitespace-nowrap cursor-pointer"
              >
                {deviceProfile.isTouch ? 'Tap Use' : 'Press E'} · Flip {hud.nearBreakerLabel}
              </button>
            )}
            {!hud.nearBreakerLabel && hud.scanProgressPct !== null && (
              <div className="mt-3 bg-[#0B0D10]/94 border border-[#D99B43] px-3.5 py-2 min-w-[230px]">
                <div className="flex items-center justify-between text-xs font-mono text-[#F2D399] tabular-nums">
                  <span>Recording evidence… stay close</span>
                  <span>{hud.scanProgressPct}%</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full bg-[#1C2027]">
                  <div className="h-full bg-[#D99B43]" style={{ width: `${hud.scanProgressPct}%` }} />
                </div>
              </div>
            )}
            {!hud.nearBreakerLabel && hud.scanProgressPct === null && hud.canScanLabel && hud.scanNeedsTool && (
              <div className="mt-3 px-3 py-1.5 text-xs font-medium bg-[#0B0D10]/92 border border-[#8C7CE0] text-[#E2DCFF] whitespace-nowrap">
                {hud.canScanLabel} · needs {hud.scanNeedsTool} (
                {hud.scanNeedsTool === 'Thermal'
                  ? deviceProfile.isTouch ? 'tap Therm' : 'press T'
                  : deviceProfile.isTouch ? 'tap NVG' : 'press N'}
                )
              </div>
            )}
            {!hud.nearBreakerLabel && hud.scanProgressPct === null && hud.canScanLabel && !hud.scanNeedsTool && (
              <button
                type="button"
                onClick={triggerEvidenceScan}
                className="pointer-events-auto mt-3 px-3 py-1.5 text-xs font-medium bg-[#0B0D10]/90 border border-[#D99B43] text-[#F5EFE4] whitespace-nowrap cursor-pointer"
              >
                {deviceProfile.isTouch ? 'Tap Use' : 'Press E'} to scan · {hud.canScanLabel}
              </button>
            )}
            {!hud.nearBreakerLabel && !hud.canScanLabel && hud.nearDownedRescue && (
              <div className="pointer-events-auto mt-3 bg-[#0B0D10]/94 border border-[#6AB882] px-3.5 py-2 min-w-[230px]">
                <button
                  type="button"
                  onPointerDown={() => (uiHoldRescueRef.current = true)}
                  onPointerUp={() => (uiHoldRescueRef.current = false)}
                  onPointerLeave={() => (uiHoldRescueRef.current = false)}
                  className="w-full text-xs font-mono text-[#D5F4DF] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <HeartPulse className="w-3.5 h-3.5 text-[#6AB882]" />
                    {deviceProfile.isTouch ? 'Hold Use' : 'Hold E'} · Stabilize {hud.downedCallsign}
                  </span>
                  <span className="tabular-nums">{hud.downedRescuePct}%</span>
                </button>
                <div className="mt-1.5 h-1.5 w-full bg-[#1C2027]">
                  <div
                    className="h-full bg-[#6AB882] transition-all duration-75"
                    style={{ width: `${hud.downedRescuePct}%` }}
                  />
                </div>
              </div>
            )}
            {!hud.nearBreakerLabel &&
              !hud.canScanLabel &&
              !hud.nearDownedRescue &&
              hud.nearHidingLabel && (
                <button
                  type="button"
                  onClick={triggerEvidenceScan}
                  className="pointer-events-auto mt-3 px-3 py-1.5 text-xs font-medium bg-[#0B0D10]/90 border border-[#6AB882] text-[#E6F4EB] whitespace-nowrap cursor-pointer"
                >
                  {deviceProfile.isTouch ? 'Tap Use' : 'Press E'} to hide · {hud.nearHidingLabel}
                </button>
              )}
          </div>

          {/* Stealth Hiding Breath-Hold & Exit Shelter Panel */}
          {hud.isHiding && (
            <div className="pointer-events-auto fixed bottom-24 left-1/2 -translate-x-1/2 z-30 bg-[#0B0D10]/94 border border-[#2C3340] px-4 py-3 min-w-[300px]">
              <div className="flex items-center justify-between gap-4 font-mono text-[11px]">
                <span className="text-[#F0EDE6]">{hud.hidingLabel ?? 'Stealth Shelter'}</span>
                <span className="text-[#D99B43] tabular-nums">{hud.heartbeatBpm} BPM</span>
              </div>
              <div className="mt-2">
                <div className="flex justify-between text-[11px] font-mono text-[#9AA1AC] tabular-nums">
                  <span>{hud.holdingBreath ? 'Holding Breath (8 dB)' : 'Breath Reserve'}</span>
                  <span className={hud.breathReservePct < 25 ? 'text-[#D65A4E]' : 'text-[#E6E4DF]'}>
                    {hud.breathReservePct}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-[#1C2027]">
                  <div
                    className="h-full transition-all duration-100"
                    style={{
                      width: `${hud.breathReservePct}%`,
                      backgroundColor: hud.breathReservePct < 25 ? '#D65A4E' : '#6AB882',
                    }}
                  />
                </div>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onPointerDown={() => (uiHoldBreathRef.current = true)}
                  onPointerUp={() => (uiHoldBreathRef.current = false)}
                  onPointerLeave={() => (uiHoldBreathRef.current = false)}
                  className={`flex-1 px-3 py-1.5 text-xs font-mono border cursor-pointer ${
                    hud.holdingBreath
                      ? 'bg-[#122219] border-[#6AB882] text-[#A2DEB4]'
                      : 'bg-[#151921] border-[#2C3340] text-[#E6E4DF]'
                  }`}
                >
                  Hold Breath [Space]
                </button>
                <button
                  type="button"
                  onClick={triggerEvidenceScan}
                  className="px-3 py-1.5 text-xs font-mono bg-[#181C24] border border-[#D99B43] text-[#F2D399] cursor-pointer"
                >
                  Exit [E]
                </button>
              </div>
            </div>
          )}

          {/* Top-Left Diegetic Investigator Vitals & EMF Meter */}
          <div className="fixed top-4 left-4 z-20 bg-[#0B0D10]/85 border border-[#242830] px-4 py-3 min-w-[244px] origin-top-left short:top-2 short:left-2 short:scale-[0.82]">
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-display text-lg font-semibold tracking-wide text-[#F0EDE6]">
                {hud.zoneLabel}
              </span>
              <span className="font-mono text-xs text-[#D99B43] tabular-nums">
                {hud.scannedCount}/3 Clues
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-[#9AA1AC]">
                  <span>Sanity</span>
                  <span className="font-mono tabular-nums text-[#E6E4DF]">{hud.sanity}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-[#1C2027]">
                  <div
                    className="h-full transition-transform origin-left duration-150"
                    style={{
                      width: `${hud.sanity}%`,
                      backgroundColor: hud.sanity < 35 ? '#B9382C' : '#D99B43',
                    }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-[#9AA1AC]">
                  <span>Stamina</span>
                  <span className="font-mono tabular-nums text-[#E6E4DF]">{hud.stamina}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-[#1C2027]">
                  <div
                    className="h-full bg-[#7E8C9E]"
                    style={{ width: `${hud.stamina}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 5-Stage EMF LED Bar */}
            <div className="mt-2.5 flex items-center justify-between gap-3 pt-2 border-t border-[#1D2129]">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9AA1AC]">
                <Radio className="w-3 h-3 text-[#D99B43]" />
                EMF
              </span>
              <div className="flex items-center gap-1" aria-label={`EMF Level ${hud.emfLevel}`}>
                {[1, 2, 3, 4, 5].map((lv) => {
                  const active = lv <= hud.emfLevel;
                  const fill =
                    lv >= 5 ? '#C43227' : lv >= 4 ? '#D97B30' : lv >= 3 ? '#D99B43' : '#5F8F6B';
                  return (
                    <span
                      key={lv}
                      className="block w-4 h-2"
                      style={{ backgroundColor: active ? fill : '#1E222A' }}
                    />
                  );
                })}
              </div>
              <span className="font-mono text-[11px] text-[#D6D3CD] tabular-nums">
                {hud.creatureMode === 'hunt'
                  ? 'HUNTING'
                  : hud.creatureMode === 'investigate'
                    ? 'ALERT'
                    : 'PATROL'}
              </span>
            </div>

            {/* P05 Acoustic Decibel & Zero-Wallhack LOS Status */}
            <div className="mt-2 pt-2 border-t border-[#1D2129] flex short:hidden items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
              <span className="text-[#9AA1AC]">
                Noise <strong className="text-[#E6E4DF]">{hud.noiseDb} dB</strong>
              </span>
              <span
                className={
                  hud.isHiding
                    ? 'text-[#6AB882]'
                    : hud.hasLineOfSight
                      ? 'text-[#D65A4E]'
                      : hud.wallOccluded
                        ? 'text-[#6AB882]'
                        : 'text-[#9AA1AC]'
                }
              >
                {hud.isHiding
                  ? 'HIDDEN'
                  : hud.hasLineOfSight
                    ? 'IN LOS'
                    : hud.wallOccluded
                      ? 'WALL OCCLUDED'
                      : `${hud.heartbeatBpm} BPM`}
              </span>
            </div>

            {/* P06 Contract Objectives, Thermal Cold-Spot & Downed Squad Status */}
            <div
              className="mt-2 pt-2 border-t border-[#1D2129] space-y-1 font-mono text-[11px] tabular-nums"
              data-testid="p06-mission-hud"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9AA1AC]">
                  Breakers{' '}
                  <strong
                    className={
                      hud.breakersFlipped >= hud.breakersTotal
                        ? 'text-[#6AB882]'
                        : 'text-[#D99B43]'
                    }
                  >
                    {hud.breakersFlipped}/{hud.breakersTotal}
                  </strong>
                </span>
                <span
                  className={
                    hud.isColdSpot
                      ? 'text-[#6EB7E6]'
                      : visionMode === 'thermal'
                        ? 'text-[#ADC6F2]'
                        : 'text-[#9AA1AC]'
                  }
                  data-testid="p06-thermal-readout"
                >
                  {hud.thermalTempC.toFixed(1)}°C{hud.isColdSpot ? ' COLD' : ''}
                </span>
              </div>
              {p06MissionConfig.enableDownedRescue && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[#9AA1AC]">
                    <HeartPulse className="w-3 h-3 text-[#D65A4E]" />
                    {hud.downedCallsign}
                  </span>
                  <span
                    className={
                      hud.downedRescued
                        ? 'text-[#6AB882]'
                        : hud.downedLost
                          ? 'text-[#D65A4E]'
                          : 'text-[#D99B43]'
                    }
                  >
                    {hud.downedRescued
                      ? 'STABILIZED'
                      : hud.downedLost
                        ? 'LOST'
                        : `DOWN · ${hud.downedBleedoutSec}s`}
                  </span>
                </div>
              )}
            </div>

            {/* P07 Spatial Voice & Walkie-Talkie Link */}
            <div
              className="mt-2 pt-2 border-t border-[#1D2129] flex short:hidden items-center justify-between gap-2 font-mono text-[11px] tabular-nums"
              data-testid="p07-voice-hud"
            >
              <span className="inline-flex items-center gap-1 text-[#9AA1AC]">
                <Mic
                  className={`w-3 h-3 ${
                    hud.walkieTransmitting ? 'text-[#D99B43]' : 'text-[#6EB7E6]'
                  }`}
                />
                Voice
              </span>
              <span
                className={
                  hud.voiceChannelMode === 'walkie_talkie'
                    ? 'text-[#D99B43]'
                    : hud.voiceChannelMode === 'proximity_occluded'
                      ? 'text-[#6EB7E6]'
                      : hud.voiceChannelMode === 'proximity_clear'
                        ? 'text-[#6AB882]'
                        : 'text-[#8E95A1]'
                }
              >
                {hud.voiceLinkLabel}
              </span>
            </div>

            {/* P09 Active Expansion Map & Seasonal Event Indicator */}
            {(p09Expansion.mapId !== 'asylum' || p09Expansion.eventId !== 'none') && (
              <div
                className="mt-2 pt-2 border-t border-[#1D2129] flex items-center justify-between gap-2 font-mono text-[11px]"
                data-testid="p09-site-hud"
              >
                <span className="text-[#D99B43] truncate">
                  {ADDRESSABLE_BUNDLES.find((b) => b.id === p09Expansion.mapId)?.name ??
                    'Abandoned Asylum'}
                </span>
                <span className="text-[#6EB7E6] shrink-0">
                  {p09Expansion.eventId === 'none'
                    ? 'DLC MOUNTED'
                    : (
                        SEASONAL_EVENTS.find((e) => e.id === p09Expansion.eventId)?.name ??
                        'Event'
                      ).split(' ')[0].toUpperCase()}
                </span>
              </div>
            )}

            {/* Live P04 Co-op Room Authority Indicator */}
            {coopRoomCode && (
              <div
                className="mt-2 pt-2 border-t border-[#1D2129] flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums"
                data-testid="corridor-coop-hud"
              >
                <span className="inline-flex items-center gap-1.5 text-[#6AB882]">
                  <Users className="w-3 h-3" />
                  {coopRoomCode} · {coopHud.squadCount}/4
                </span>
                <span className="text-[#9AA1AC]">
                  {coopHud.connected ? `${coopHud.rttMs} ms` : 'Syncing'}
                </span>
              </div>
            )}
          </div>

          {/* Top-Right Compact Utility Buttons */}
          <div className="pointer-events-auto fixed top-4 right-4 flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setMuted((m) => !m);
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute [M]"
              className="w-10 h-10 flex items-center justify-center bg-[#0B0D10]/85 border border-[#242830] text-[#D6D3CD] hover:border-[#D99B43] transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                togglePause();
              }}
              aria-label="Pause simulation"
              title="Pause [P / Esc]"
              className="w-10 h-10 flex items-center justify-center bg-[#0B0D10]/85 border border-[#242830] text-[#D6D3CD] hover:border-[#D99B43] transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                startBenchmark();
              }}
              aria-label="Restart benchmark"
              title="Restart [R]"
              className="w-10 h-10 flex items-center justify-center bg-[#0B0D10]/85 border border-[#242830] text-[#D6D3CD] hover:border-[#D99B43] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onExitToSpec();
              }}
              className="h-10 px-3 flex items-center gap-1.5 text-xs font-medium bg-[#0B0D10]/85 border border-[#242830] text-[#D6D3CD] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Spec
            </button>
          </div>

          {/* P01 Android Landscape Dual-Thumb Analog Touch Controls */}
          {showTouchPad && (
            <div
              className={`pointer-events-auto fixed flex items-end justify-between ${dockCollapsed ? 'bottom-12' : 'bottom-24'}`}
              style={{
                left: `${p01Controls.safeAreaInsetPx}px`,
                right: `${p01Controls.safeAreaInsetPx}px`,
              }}
              data-testid="p01-android-touch-hud"
            >
              {/* Radial-deadzoned Virtual Analog Joystick */}
              <div
                role="application"
                aria-label="Virtual analog movement stick"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
                  const ry = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
                  const dz = applyThumbstickDeadzone(
                    rx,
                    ry,
                    p01Controls.deadzone,
                    p01Controls.moveCurveExponent,
                  );
                  touchMoveRef.current = { x: dz.x, y: dz.y };
                  setStickKnob({ x: clamp(rx, -1, 1), y: clamp(ry, -1, 1) });
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
                  const ry = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
                  const dz = applyThumbstickDeadzone(
                    rx,
                    ry,
                    p01Controls.deadzone,
                    p01Controls.moveCurveExponent,
                  );
                  touchMoveRef.current = { x: dz.x, y: dz.y };
                  setStickKnob({ x: clamp(rx, -1, 1), y: clamp(ry, -1, 1) });
                }}
                onPointerUp={() => {
                  touchMoveRef.current = { x: 0, y: 0 };
                  setStickKnob({ x: 0, y: 0 });
                }}
                onPointerCancel={() => {
                  touchMoveRef.current = { x: 0, y: 0 };
                  setStickKnob({ x: 0, y: 0 });
                }}
                className="relative w-28 h-28 rounded-full bg-[#0B0D10]/80 border border-[#3C4454] flex items-center justify-center touch-none cursor-grab"
              >
                <div
                  className="rounded-full border border-[#D99B43]/55 pointer-events-none"
                  style={{
                    width: `${Math.round(p01Controls.deadzone * 100)}%`,
                    height: `${Math.round(p01Controls.deadzone * 100)}%`,
                  }}
                />
                <div
                  ref={stickKnobRef}
                  className="absolute w-9 h-9 rounded-full bg-[#D99B43] border-2 border-[#090A0C] pointer-events-none"
                />
              </div>

              {/* Right-Side Tactile Look & Action Cluster */}
              <div
                className="flex items-end gap-2 origin-bottom-right"
                style={{ transform: `scale(${p01Controls.buttonScale})` }}
              >
                <div className="flex items-center gap-1.5 bg-[#0B0D10]/82 border border-[#2A303C] p-1.5">
                  <button
                    type="button"
                    onPointerDown={() => (touchTurnRef.current = 1)}
                    onPointerUp={() => (touchTurnRef.current = 0)}
                    onPointerLeave={() => (touchTurnRef.current = 0)}
                    className="w-12 h-11 bg-[#181C23] border border-[#2E3440] text-xs font-mono text-[#E6E4DF] cursor-pointer"
                    aria-label="Look left"
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => (touchTurnRef.current = -1)}
                    onPointerUp={() => (touchTurnRef.current = 0)}
                    onPointerLeave={() => (touchTurnRef.current = 0)}
                    className="w-12 h-11 bg-[#181C23] border border-[#2E3440] text-xs font-mono text-[#E6E4DF] cursor-pointer"
                    aria-label="Look right"
                  >
                    Right
                  </button>
                </div>
                {/* Tools and movement */}
                <div className="grid grid-cols-3 gap-1.5 bg-[#0B0D10]/82 border border-[#2A303C] p-1.5">
                  <button
                    type="button"
                    onClick={toggleFlashlight}
                    aria-pressed={hud.flashlightOn}
                    className={`w-12 h-11 border text-[11px] font-mono cursor-pointer ${
                      hud.flashlightOn
                        ? 'bg-[#2A2418] border-[#D99B43] text-[#F2D399]'
                        : 'bg-[#181C23] border-[#2E3440] text-[#E6E4DF]'
                    }`}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleVisionTool('nvg')}
                    aria-pressed={visionMode === 'nvg'}
                    className={`w-12 h-11 border text-[11px] font-mono cursor-pointer ${
                      visionMode === 'nvg'
                        ? 'bg-[#16261B] border-[#6AB882] text-[#BFF0CC]'
                        : 'bg-[#181C23] border-[#2E3440] text-[#E6E4DF]'
                    }`}
                  >
                    NVG
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleVisionTool('thermal')}
                    aria-pressed={visionMode === 'thermal'}
                    className={`w-12 h-11 border text-[11px] font-mono cursor-pointer ${
                      visionMode === 'thermal'
                        ? 'bg-[#1C1830] border-[#8C7CE0] text-[#D6CEFF]'
                        : 'bg-[#181C23] border-[#2E3440] text-[#E6E4DF]'
                    }`}
                  >
                    Therm
                  </button>
                  <button
                    type="button"
                    onClick={rechargeSupplyCells}
                    disabled={hud.batteryCells <= 0}
                    className="w-12 h-11 bg-[#181C23] border border-[#2E3440] text-[11px] font-mono text-[#E6E4DF] cursor-pointer disabled:opacity-40"
                    aria-label={`Use spare battery cell, ${hud.batteryCells} left`}
                  >
                    Cell {hud.batteryCells}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      simRef.current.isCrouching = !simRef.current.isCrouching;
                    }}
                    className="w-12 h-11 bg-[#181C23] border border-[#2E3440] text-[11px] font-mono text-[#C4C8D0] cursor-pointer"
                  >
                    {hud.isCrouching ? 'Stand' : 'Crouch'}
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => (touchSprintRef.current = true)}
                    onPointerUp={() => (touchSprintRef.current = false)}
                    onPointerLeave={() => (touchSprintRef.current = false)}
                    onPointerCancel={() => (touchSprintRef.current = false)}
                    className="w-12 h-11 bg-[#181C23] border border-[#2E3440] text-[11px] font-mono text-[#E6E4DF] cursor-pointer active:bg-[#2A2418]"
                    aria-label="Sprint (hold)"
                  >
                    Sprint
                  </button>
                </div>
                {/* Primary action: tap to scan / flip / hide / exit, hold to stabilise a teammate */}
                <button
                  type="button"
                  onPointerDown={() => {
                    triggerEvidenceScan();
                    uiHoldRescueRef.current = true;
                  }}
                  onPointerUp={() => (uiHoldRescueRef.current = false)}
                  onPointerLeave={() => (uiHoldRescueRef.current = false)}
                  onPointerCancel={() => (uiHoldRescueRef.current = false)}
                  className="w-[4.5rem] h-[4.5rem] rounded-full bg-[#2A2418] border-2 border-[#D99B43] text-sm font-mono font-semibold text-[#F2D399] cursor-pointer active:bg-[#3A311F] shrink-0"
                  aria-label="Use: scan, flip, hide or exit; hold to stabilise a teammate"
                >
                  Use
                </button>
              </div>
            </div>
          )}

          {/* Unified Collapsible Bottom Control & Benchmark Telemetry Dock */}
          <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 w-[min(1340px,97vw)] flex flex-col items-center">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                setDockCollapsed((c) => !c);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-mono text-[#B3B8C2] bg-[#0B0D10]/90 border border-b-0 border-[#262B34] hover:text-[#F2EFE9] cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Show Benchmark Controls [H]
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Hide Controls [H]
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="w-full bg-[#0B0D10]/92 border border-[#262B34] px-3 py-2 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
                {/* Quality Presets */}
                <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Android quality presets">
                  {QUALITY_TIERS.map((tier) => (
                    <button
                      key={tier.id}
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        applyQualityPreset(tier.id);
                      }}
                      className={`px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        qualityTier === tier.id
                          ? 'bg-[#D99B43] text-[#090A0C]'
                          : 'bg-[#15181F] text-[#B3B8C2] hover:text-[#F2EFE9]'
                      }`}
                    >
                      {tier.label}
                    </button>
                  ))}
                </div>

                {/* Equipment, Optics & Battery Supply Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      toggleFlashlight();
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border whitespace-nowrap cursor-pointer tabular-nums ${
                      hud.flashlightOn
                        ? 'border-[#D99B43] bg-[#221A10] text-[#F2D399]'
                        : 'border-[#272C36] bg-[#14171E] text-[#9AA1AC]'
                    }`}
                  >
                    <Flashlight
                      className="w-3.5 h-3.5"
                      style={{
                        color:
                          p08Loadout.flashlightSkinId === 'casing_hazmat'
                            ? '#6AB882'
                            : p08Loadout.flashlightSkinId === 'casing_brass'
                              ? '#D99B43'
                              : undefined,
                      }}
                    />
                    Light [F] {hud.batteryFlashlight}%
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setVisionMode((v) =>
                        v === 'nvg' ? 'standard' : simRef.current.batteries.nvg > 1 ? 'nvg' : 'standard',
                      );
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border whitespace-nowrap cursor-pointer tabular-nums ${
                      visionMode === 'nvg'
                        ? 'border-[#5F9E72] bg-[#102016] text-[#A8DFB8]'
                        : 'border-[#272C36] bg-[#14171E] text-[#9AA1AC]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    NVG [N] {hud.batteryNvg}%
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="toggle-thermal-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setVisionMode((v) =>
                        v === 'thermal'
                          ? 'standard'
                          : simRef.current.batteries.thermal > 1
                            ? 'thermal'
                            : 'standard',
                      );
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border whitespace-nowrap cursor-pointer tabular-nums ${
                      visionMode === 'thermal'
                        ? 'border-[#557BC4] bg-[#11192A] text-[#ADC6F2]'
                        : 'border-[#272C36] bg-[#14171E] text-[#9AA1AC]'
                    }`}
                  >
                    <Thermometer className="w-3.5 h-3.5" />
                    Thermal [T] {hud.batteryThermal}%
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="recharge-cell-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      rechargeSupplyCells();
                    }}
                    title="Swap fresh supply cells [B]"
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border border-[#272C36] bg-[#14171E] text-[#9AA1AC] hover:border-[#6AB882] hover:text-[#D5F4DF] whitespace-nowrap cursor-pointer"
                  >
                    <BatteryCharging className="w-3.5 h-3.5" />
                    Cell [B]
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setShowTouchPad((t) => !t);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border whitespace-nowrap cursor-pointer ${
                      showTouchPad
                        ? 'border-[#D99B43] bg-[#221A10] text-[#F2D399]'
                        : 'border-[#272C36] bg-[#14171E] text-[#9AA1AC]'
                    }`}
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    Touch
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="trigger-paranormal-event-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      triggerParanormalEventNow();
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border whitespace-nowrap cursor-pointer ${
                      hud.activeEventLabel
                        ? 'border-[#D99B43] bg-[#221A10] text-[#F2D399]'
                        : 'border-[#272C36] bg-[#14171E] text-[#9AA1AC] hover:text-[#F2EFE9]'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    Event [G]
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="toggle-ptt-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      toggleWalkiePtt();
                    }}
                    title="Toggle Walkie-Talkie Push-To-Talk [V]"
                    className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border whitespace-nowrap cursor-pointer ${
                      hud.walkieTransmitting
                        ? 'border-[#D99B43] bg-[#221A10] text-[#F2D399]'
                        : 'border-[#272C36] bg-[#14171E] text-[#9AA1AC] hover:text-[#F2EFE9]'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    PTT [V]
                  </button>
                  {coopRoomCode && (
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={coopHud.squadCount >= 4}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        squadWsPool.spawnSquadmate(coopRoomCode);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border border-[#386B49] bg-[#111E17] text-[#A2DEB4] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      + Squad ({coopHud.squadCount}/4)
                    </button>
                  )}
                </div>

                {/* Live Benchmark Telemetry Readout */}
                <div
                  className="flex items-center gap-2 font-mono text-[11px] text-[#B3B8C2] tabular-nums whitespace-nowrap shrink-0"
                  data-testid="corridor-telemetry"
                >
                  <span>
                    <strong className="text-[#F0EDE6]">{hud.fps}</strong> FPS
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{hud.frameMs} ms</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTier.renderScaleLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{hud.depthMeters}m / 30m</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* PAUSE MODAL                                                          */}
      {/* ==================================================================== */}
      {phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060709]/80 p-6">
          <div className="w-full max-w-md bg-[#111419] border border-[#2B303A] p-7">
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              Benchmark Paused
            </h2>
            <p className="mt-1.5 text-sm text-[#9DA3AE]">
              Corridor depth {hud.depthMeters}m of 30m · {hud.scannedCount} of 3 anomalies logged.
            </p>
            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#222730] py-4 font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-[#8E95A1]">Sanity</div>
                <div className="text-lg text-[#F0EDE6]">{hud.sanity}%</div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A1]">Preset</div>
                <div className="text-lg text-[#D99B43]">{activeTier.label}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A1]">Elapsed</div>
                <div className="text-lg text-[#F0EDE6]">{hud.elapsedSec}s</div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="flex-1 px-4 py-2.5 text-sm font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={startBenchmark}
                className="px-4 py-2.5 text-sm font-medium bg-[#1A1E26] border border-[#2E3440] text-[#E6E4DF] hover:border-[#555E6E] transition-colors cursor-pointer"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={onExitToSpec}
                className="px-4 py-2.5 text-sm font-medium bg-[#1A1E26] border border-[#2E3440] text-[#B3B8C2] hover:text-[#F0EDE6] transition-colors cursor-pointer"
              >
                Exit to Spec
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VICTORY / DEFEAT OUTCOME MODAL                                       */}
      {/* ==================================================================== */}
      {(phase === 'victory' || phase === 'defeat') && endSnapshot && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060709]/85 p-6">
          <div className="w-full max-w-md bg-[#111419] border border-[#2B303A] p-7">
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              {phase === 'victory' ? 'Ward Extraction Complete' : 'Investigator Lost'}
            </h2>
            <p className="mt-1.5 text-sm text-[#9DA3AE]">
              {phase === 'victory'
                ? `Contract ${endSnapshot.contractSeed} verified: all seeded clues logged, power restored, and the corridor extraction doors cleared.`
                : `Contract ${endSnapshot.contractSeed} wiped before extraction. Extinguish your flashlight, hold breath inside lockers, or stabilize downed teammates when hunted.`}
            </p>
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-[#222730] py-4 font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-[#8E95A1]">Clues</div>
                <div className="text-lg text-[#D99B43]">{endSnapshot.scanned}/3</div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A1]">Breakers</div>
                <div className="text-lg text-[#6AB882]">
                  {endSnapshot.breakersFlipped}/{BREAKER_SWITCH_NODES.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A1]">Rescue</div>
                <div className="text-xs pt-1 text-[#E6E4DF]">{endSnapshot.rescueStatus}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A1]">Time</div>
                <div className="text-lg text-[#F0EDE6]">{endSnapshot.timeSec}s</div>
              </div>
            </div>
            {typeof endSnapshot.settledCredits === 'number' && (
              <div
                className="mt-3 px-3 py-2 bg-[#0F1B14] border border-[#2C5B3D] flex items-center justify-between font-mono text-xs text-[#CBEBD5] tabular-nums"
                data-testid="p08-run-settlement"
              >
                <span>WalletLedger Settled</span>
                <span>
                  +{endSnapshot.settledCredits} Cr · +{endSnapshot.settledXp ?? 0} XP
                </span>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={startBenchmark}
                className="flex-1 px-4 py-2.5 text-sm font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors cursor-pointer"
              >
                {phase === 'victory' ? 'Run Again' : 'Try Again'}
              </button>
              <button
                type="button"
                onClick={onExitToSpec}
                className="px-4 py-2.5 text-sm font-medium bg-[#1A1E26] border border-[#2E3440] text-[#E6E4DF] hover:border-[#555E6E] transition-colors cursor-pointer"
              >
                Return to P00 Spec
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

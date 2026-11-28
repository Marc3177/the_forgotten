import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Ear,
  Eye,
  EyeOff,
  Flashlight,
  Ghost,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  CORRIDOR_HIDING_SPOTS,
  P05_CSHARP_EVENT_DIRECTOR,
  P05_CSHARP_NAVMESH_AGENT,
  P05_CSHARP_PERCEPTION_GRAPH,
  P05_CSHARP_STEALTH_HIDING,
  type InvestigatorActivity,
  type P05AiConfig,
  type ParanormalEventType,
} from '../data/p05AiData';
import {
  buildMasterP05SpecificationMarkdown,
  createParanormalEvent,
  evaluateSensoryPerception,
  stepP05CreatureAi,
  validateP05AiConfig,
} from '../utils/p05Logic';
import type { CreatureSimState } from '../utils/benchmarkLogic';
import { HorrorAudioEngine } from '../audio/horrorAudio';

interface P05AiViewProps {
  config: P05AiConfig;
  onUpdateConfig: (patch: Partial<P05AiConfig>) => void;
  onResetP05: () => void;
  onTestAiIn3D: () => void;
}

type ScenarioPresetId = 'corridor' | 'room101' | 'locker101' | 'bed103';
type ArtifactTabId = 'perception' | 'hiding' | 'director' | 'navmesh';

interface ScenarioPreset {
  id: ScenarioPresetId;
  label: string;
  x: number;
  z: number;
  isHiding: boolean;
}

const SCENARIO_PRESETS: ScenarioPreset[] = [
  { id: 'corridor', label: 'Corridor Open (-6m)', x: 0, z: -6.0, isHiding: false },
  { id: 'room101', label: 'Room 101 Open', x: -4.4, z: -8.2, isHiding: false },
  { id: 'locker101', label: 'Ward 101 Locker', x: -5.45, z: -8.95, isHiding: true },
  { id: 'bed103', label: 'Isolation 103 Under-Bed', x: -5.25, z: -21.75, isHiding: true },
];

const ACTIVITY_OPTIONS: { id: InvestigatorActivity; label: string; db: string }[] = [
  { id: 'idle', label: 'Idle', db: '22 dB' },
  { id: 'crouch_walk', label: 'Crouch', db: '34 dB' },
  { id: 'walk', label: 'Walk', db: '54 dB' },
  { id: 'sprint', label: 'Sprint', db: '82 dB' },
  { id: 'radio_tx', label: 'Walkie-Talkie', db: '70 dB' },
];

function worldToMap(x: number, z: number): { mx: number; my: number } {
  const mx = 26 + (Math.max(0, Math.min(30.5, -z)) / 30.5) * 588;
  const my = 115 + (x / 7.2) * 96;
  return { mx, my };
}

export const P05AiView: React.FC<P05AiViewProps> = ({
  config,
  onUpdateConfig,
  onResetP05,
  onTestAiIn3D,
}) => {
  const [presetId, setPresetId] = useState<ScenarioPresetId>('corridor');
  const [activity, setActivity] = useState<InvestigatorActivity>('sprint');
  const [flashlightOn, setFlashlightOn] = useState<boolean>(true);
  const [holdingBreath, setHoldingBreath] = useState<boolean>(false);
  const [gaspTriggered, setGaspTriggered] = useState<boolean>(false);
  const [entityZ, setEntityZ] = useState<number>(-12.5);
  const [auditVerified, setAuditVerified] = useState<boolean>(false);
  const [auditSummary, setAuditSummary] = useState<string | null>(null);
  const [eventLog, setEventLog] = useState<{ id: number; label: string; detail: string }[]>([]);
  const [artifactTab, setArtifactTab] = useState<ArtifactTabId>('perception');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const audioRef = useRef<HorrorAudioEngine | null>(null);
  const eventSeqRef = useRef<number>(1);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new HorrorAudioEngine();
    }
    audioRef.current.start();
    return audioRef.current;
  }, []);

  const preset =
    SCENARIO_PRESETS.find((p) => p.id === presetId) ?? SCENARIO_PRESETS[0];

  const stimulus = useMemo(
    () =>
      evaluateSensoryPerception(
        0,
        entityZ,
        preset.x,
        preset.z,
        {
          activity,
          flashlightOn: preset.isHiding ? false : flashlightOn,
          isHiding: preset.isHiding,
          holdingBreath: preset.isHiding && holdingBreath,
          gaspTriggered,
        },
        config,
      ),
    [activity, config, entityZ, flashlightOn, gaspTriggered, holdingBreath, preset],
  );

  // Project steady-state behavior from current stimulus
  const projectedMode = useMemo(() => {
    if (stimulus.combinedStimulus >= config.huntThreshold) return 'hunt';
    if (stimulus.combinedStimulus >= config.investigateThreshold) return 'investigate';
    return 'patrol';
  }, [config.huntThreshold, config.investigateThreshold, stimulus.combinedStimulus]);

  const validation = useMemo(() => validateP05AiConfig(config), [config]);

  const handleRunAntiWallhackAudit = useCallback(() => {
    // 1. Open corridor sprint + flashlight -> must escalate to hunt
    const open = evaluateSensoryPerception(
      0,
      -12,
      0,
      -6,
      {
        activity: 'sprint',
        flashlightOn: true,
        isHiding: false,
        holdingBreath: false,
        gaspTriggered: false,
      },
      config,
    );

    // 2. Closed-wall Room 101 dark crouch -> must block LOS and flashlight
    const behindWall = evaluateSensoryPerception(
      0,
      -12,
      -4.4,
      -8.2,
      {
        activity: 'crouch_walk',
        flashlightOn: false,
        isHiding: false,
        holdingBreath: false,
        gaspTriggered: false,
      },
      config,
    );

    // 3. Ward 101 Locker + hold breath during active Hunt -> must decay cleanly back to Patrol
    let creature: CreatureSimState = {
      x: 0,
      z: -9.5,
      patrolDir: -1,
      mode: 'hunt',
      alertness: 0.85,
      targetX: 0,
      targetZ: -7.2,
    };
    for (let i = 0; i < 18; i++) {
      creature = stepP05CreatureAi(
        creature,
        -5.45,
        -8.95,
        {
          activity: 'idle',
          flashlightOn: false,
          isHiding: true,
          holdingBreath: true,
          gaspTriggered: false,
        },
        config,
        0.15,
      ).creature;
    }

    const passed =
      open.hasLineOfSight &&
      open.combinedStimulus >= config.huntThreshold &&
      behindWall.wallOccluded &&
      !behindWall.hasLineOfSight &&
      behindWall.lightChannel === 0 &&
      creature.mode === 'patrol';

    setAuditVerified(passed);
    setPresetId('locker101');
    setHoldingBreath(true);
    setFlashlightOn(false);
    setGaspTriggered(false);
    setEntityZ(-9.5);
    setAuditSummary(
      passed
        ? 'All 3 fairness proofs passed: open corridor sprint triggered Hunt, concrete wall occluded Room 101 LOS (0%), and Locker 101 breath-hold decayed Hunt cleanly back to Patrol.'
        : 'Audit flagged unfairness: enable Geometric Line-of-Sight Wall Occlusion and keep wall attenuation >= 12 dB.',
    );
  }, [config]);

  const handleAuditionEvent = useCallback(
    (kind: ParanormalEventType) => {
      const audio = ensureAudio();
      const ev = createParanormalEvent(kind, preset.z, eventSeqRef.current);
      if (kind === 'breaker_trip') {
        audio.playBreakerTrip();
      } else if (kind === 'door_slam') {
        audio.playDoorSlam();
      } else {
        audio.playApparitionWhisper();
      }
      const id = eventSeqRef.current++;
      const detail =
        kind === 'breaker_trip'
          ? 'All overhead corridor fluorescents dropped to 2% output for 7.5s.'
          : kind === 'door_slam'
            ? `${ev.targetDoorId?.toUpperCase()} slammed shut with 76 dB spatial shockwave.`
            : `Shadow silhouette materialized at Z = ${ev.shadowZ?.toFixed(1)}m for 4.8s.`;
      setEventLog((prev) => [{ id, label: ev.label, detail }, ...prev].slice(0, 5));
    },
    [ensureAudio, preset.z],
  );

  const activeArtifact = useMemo(() => {
    switch (artifactTab) {
      case 'perception':
        return {
          filename: 'SensoryPerceptionGraph.cs',
          content: P05_CSHARP_PERCEPTION_GRAPH,
        };
      case 'hiding':
        return {
          filename: 'StealthHidingController.cs',
          content: P05_CSHARP_STEALTH_HIDING,
        };
      case 'director':
        return {
          filename: 'ParanormalEventDirector.cs',
          content: P05_CSHARP_EVENT_DIRECTOR,
        };
      case 'navmesh':
        return {
          filename: 'CreatureNavMeshAgent.cs',
          content: P05_CSHARP_NAVMESH_AGENT,
        };
    }
  }, [artifactTab]);

  const handleCopy = useCallback((id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  }, []);

  const handleDownloadText = useCallback((filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleExportMasterSpec = useCallback(() => {
    const md = buildMasterP05SpecificationMarkdown(config, auditVerified);
    handleDownloadText('the-forgotten-p05-horror-ai-spec.md', md);
  }, [auditVerified, config, handleDownloadText]);

  const entityPt = worldToMap(0, entityZ);
  const playerPt = worldToMap(preset.x, preset.z);
  const hearingRadiusPx = (config.hearingRadiusMeters / 30.5) * 588;

  return (
    <div className="py-8 md:py-10 space-y-12" data-testid="p05-ai-view">
      {/* Header Band */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212A] pb-7">
        <div className="max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.18em] text-[#D99B43]">
            Phase P05 · Intelligent Horror AI
          </div>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold tracking-[0.02em] text-[#F5F3EE] leading-[1.05]">
            Sensory Monster Perception &amp; Stealth Counterplay
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#A7ADB8] leading-relaxed">
            Server-authoritative 3-channel creature perception reacting strictly to acoustic decibels, dynamic flashlight cones, and wall-occluded line of sight — paired with locker/bed hiding breath-hold loops and randomized paranormal events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onTestAiIn3D}
            data-testid="p05-launch-3d-btn"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Test Horror AI in 3D
          </button>
          <button
            type="button"
            onClick={handleExportMasterSpec}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#101318] border border-[#262C37] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P05 Spec
          </button>
          <button
            type="button"
            onClick={onResetP05}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#101318] border border-[#262C37] text-[#9DA3AE] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </section>

      {/* 4-Tile Live AI Readiness Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Projected AI State</span>
            <Activity className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className={`mt-2 font-mono text-xl font-semibold uppercase ${
              projectedMode === 'hunt'
                ? 'text-[#D65A4E]'
                : projectedMode === 'investigate'
                  ? 'text-[#D99B43]'
                  : 'text-[#6AB882]'
            }`}
            data-testid="p05-ai-state"
          >
            {projectedMode}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1] tabular-nums">
            Stimulus {Math.round(stimulus.combinedStimulus * 100)}% · Trigger: {stimulus.dominantTrigger}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Active Acoustic / Sight</span>
            <Ear className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-[#F5F3EE] tabular-nums">
            {stimulus.perceivedSoundDb} dB
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1] tabular-nums">
            LOS: {stimulus.hasLineOfSight ? 'Clear' : 'Wall / Locker Blocked'} · {stimulus.distanceMeters}m
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Zero-Wallhack Fairness</span>
            {stimulus.wallOccluded ? (
              <EyeOff className="w-4 h-4 text-[#6AB882]" />
            ) : (
              <Eye className="w-4 h-4 text-[#D99B43]" />
            )}
          </div>
          <div
            className={`mt-2 font-mono text-xl font-semibold ${
              auditVerified ? 'text-[#6AB882]' : 'text-[#F5F3EE]'
            }`}
            data-testid="p05-wallhack-status"
          >
            {auditVerified ? 'Verified Pass' : 'Ready to Audit'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1]">
            Wall loss: -{config.wallSoundAttenuationDb} dB · 3 Hiding Spots
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P05 Exit Gate</span>
            <ShieldCheck
              className={`w-4 h-4 ${validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'}`}
            />
          </div>
          <div
            className={`mt-2 font-mono text-xl font-semibold tabular-nums ${
              validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1]">
            Breath hold {config.breathHoldMaxSec}s · Cooldown {config.paranormalCooldownSec}s
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 01: INTERACTIVE SENSORY PERCEPTION & NO-WALLHACK SANDBOX     */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1A1E27] pb-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">01</span>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] tracking-wide">
              3-Channel Sensory Perception &amp; Anti-Wallhack Sandbox
            </h2>
          </div>
          <button
            type="button"
            onClick={handleRunAntiWallhackAudit}
            data-testid="p05-run-audit-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Run 3-Scenario No-Wallhack Audit
          </button>
        </div>

        {auditSummary && (
          <div
            className={`p-3.5 border text-xs font-mono ${
              auditVerified
                ? 'bg-[#0F1B14] border-[#2E5B3E] text-[#A9DFBA]'
                : 'bg-[#211312] border-[#66302B] text-[#E8A59E]'
            }`}
            data-testid="p05-audit-result"
          >
            {auditSummary}
          </div>
        )}

        {/* Controls Bar */}
        <div className="bg-[#101318] border border-[#1E232D] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[#8E95A1] mr-1">Position:</span>
              {SCENARIO_PRESETS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setPresetId(sc.id);
                    if (sc.isHiding) {
                      setFlashlightOn(false);
                      setActivity('idle');
                    } else {
                      setHoldingBreath(false);
                    }
                  }}
                  className={`px-2.5 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                    presetId === sc.id
                      ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                      : 'bg-[#0B0D11] border-[#252B36] text-[#B3B8C2] hover:text-[#F5F3EE]'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={preset.isHiding}
                onClick={() => setFlashlightOn((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border cursor-pointer disabled:opacity-45 ${
                  flashlightOn && !preset.isHiding
                    ? 'border-[#D99B43] bg-[#221A10] text-[#F2D399]'
                    : 'border-[#272D38] bg-[#0B0D11] text-[#9DA3AE]'
                }`}
              >
                <Flashlight className="w-3.5 h-3.5" />
                Light: {flashlightOn && !preset.isHiding ? 'ON' : 'OFF'}
              </button>

              <button
                type="button"
                disabled={!preset.isHiding}
                onClick={() => {
                  setGaspTriggered(false);
                  setHoldingBreath((v) => !v);
                }}
                className={`px-3 py-1.5 text-xs font-mono border cursor-pointer disabled:opacity-40 ${
                  holdingBreath && preset.isHiding
                    ? 'border-[#6AB882] bg-[#112016] text-[#A2DEB4]'
                    : 'border-[#272D38] bg-[#0B0D11] text-[#9DA3AE]'
                }`}
              >
                Hold Breath: {holdingBreath && preset.isHiding ? '8 dB' : 'OFF'}
              </button>

              <button
                type="button"
                onClick={() => {
                  ensureAudio().playBreathGasp();
                  setGaspTriggered((v) => !v);
                }}
                className={`px-3 py-1.5 text-xs font-mono border cursor-pointer ${
                  gaspTriggered
                    ? 'border-[#D65A4E] bg-[#241210] text-[#F0A49D]'
                    : 'border-[#272D38] bg-[#0B0D11] text-[#9DA3AE]'
                }`}
              >
                Panic Gasp (74 dB)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#1B202A]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[#8E95A1] mr-1">Activity:</span>
              {ACTIVITY_OPTIONS.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  disabled={preset.isHiding}
                  onClick={() => {
                    setGaspTriggered(false);
                    setActivity(act.id);
                  }}
                  className={`px-2.5 py-1 text-xs font-mono border transition-colors cursor-pointer disabled:opacity-40 ${
                    activity === act.id && !preset.isHiding
                      ? 'bg-[#1D232E] border-[#D99B43] text-[#F5F3EE]'
                      : 'bg-[#0B0D11] border-[#222833] text-[#9DA3AE] hover:text-[#E6E4DF]'
                  }`}
                >
                  {act.label} ({act.db})
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 min-w-[230px]">
              <span className="text-xs text-[#9DA3AE] whitespace-nowrap">
                Entity Z: <strong className="font-mono text-[#F5F3EE]">{entityZ.toFixed(1)}m</strong>
              </span>
              <input
                type="range"
                min={-27.5}
                max={-4.5}
                step={0.5}
                value={entityZ}
                onChange={(e) => setEntityZ(Number(e.target.value))}
                aria-label="Entity corridor position"
                className="w-36 accent-[#D65A4E] cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* SVG Perception Raycast Map + Stimulus Bars */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 cols: Geometric Raycast Floorplan */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F5F3EE]">
                Geometric Line-of-Sight &amp; Hearing Radius Floorplan
              </h3>
              <span className="font-mono text-[11px] text-[#8E95A1]">
                {stimulus.wallOccluded ? 'Ray Blocked by Wall' : 'Direct Corridor Sightline'}
              </span>
            </div>

            <div className="bg-[#080A0D] border border-[#1B2029] p-2 overflow-hidden">
              <svg
                viewBox="0 0 640 230"
                className="w-full h-auto block"
                role="img"
                aria-label="P05 sensory perception and line-of-sight floorplan"
                data-testid="p05-perception-map"
              >
                {/* Rooms 101, 102, 103 */}
                {(() => {
                  const r101tl = worldToMap(-6.4, -4.6);
                  const r101br = worldToMap(-1.9, -9.8);
                  const r102tl = worldToMap(1.9, -12.6);
                  const r102br = worldToMap(6.4, -17.8);
                  const r103tl = worldToMap(-6.4, -20.6);
                  const r103br = worldToMap(-1.9, -25.8);
                  const corTl = worldToMap(-1.9, 0);
                  const corBr = worldToMap(1.9, -30);
                  return (
                    <>
                      <rect
                        x={r101tl.mx}
                        y={r101tl.my}
                        width={r101br.mx - r101tl.mx}
                        height={r101br.my - r101tl.my}
                        fill="#10141B"
                        stroke="#2E3647"
                        strokeWidth="1.2"
                      />
                      <rect
                        x={r102tl.mx}
                        y={r102tl.my}
                        width={r102br.mx - r102tl.mx}
                        height={r102br.my - r102tl.my}
                        fill="#10141B"
                        stroke="#2E3647"
                        strokeWidth="1.2"
                      />
                      <rect
                        x={r103tl.mx}
                        y={r103tl.my}
                        width={r103br.mx - r103tl.mx}
                        height={r103br.my - r103tl.my}
                        fill="#10141B"
                        stroke="#2E3647"
                        strokeWidth="1.2"
                      />
                      <rect
                        x={corTl.mx}
                        y={corTl.my}
                        width={corBr.mx - corTl.mx}
                        height={corBr.my - corTl.my}
                        fill="#141822"
                        stroke="#3F485A"
                        strokeWidth="1.4"
                      />
                    </>
                  );
                })()}

                {/* Hearing Radius Ring */}
                <circle
                  cx={entityPt.mx}
                  cy={entityPt.my}
                  r={Math.min(180, hearingRadiusPx * 0.45)}
                  fill="rgba(214, 90, 78, 0.06)"
                  stroke="rgba(214, 90, 78, 0.35)"
                  strokeDasharray="4 4"
                />

                {/* Physical Hiding Spots (Lockers & Under-Bed) */}
                {CORRIDOR_HIDING_SPOTS.map((spot) => {
                  const spt = worldToMap(spot.x, spot.z);
                  return (
                    <g key={spot.id}>
                      <rect
                        x={spt.mx - 6}
                        y={spt.my - 6}
                        width={12}
                        height={12}
                        fill="#18271E"
                        stroke="#6AB882"
                        strokeWidth="1.2"
                      />
                      <text
                        x={spt.mx}
                        y={spt.my - 10}
                        textAnchor="middle"
                        fill="#84C899"
                        fontSize="8"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {spot.kind === 'locker' ? 'LOCKER' : 'BED'}
                      </text>
                    </g>
                  );
                })}

                {/* Geometric Line-of-Sight Ray */}
                <line
                  x1={entityPt.mx}
                  y1={entityPt.my}
                  x2={playerPt.mx}
                  y2={playerPt.my}
                  stroke={stimulus.hasLineOfSight ? '#D99B43' : '#647084'}
                  strokeWidth={stimulus.hasLineOfSight ? '2' : '1.4'}
                  strokeDasharray={stimulus.hasLineOfSight ? undefined : '5 4'}
                />

                {/* Entity Marker */}
                <circle cx={entityPt.mx} cy={entityPt.my} r={7} fill="#D65A4E" />
                <text
                  x={entityPt.mx}
                  y={entityPt.my - 12}
                  textAnchor="middle"
                  fill="#F0A49D"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ENTITY
                </text>

                {/* Investigator Marker */}
                <circle
                  cx={playerPt.mx}
                  cy={playerPt.my}
                  r={6}
                  fill={preset.isHiding ? '#6AB882' : '#D99B43'}
                  stroke="#090A0C"
                  strokeWidth="1.5"
                />
                <text
                  x={playerPt.mx}
                  y={playerPt.my + 16}
                  textAnchor="middle"
                  fill="#F5F3EE"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {preset.isHiding ? 'HIDDEN' : 'PLAYER'}
                </text>
              </svg>
            </div>

            {/* Paranormal Event Director Live Audition */}
            <div className="pt-3 border-t border-[#1C212A] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#B3B8C2] inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#D99B43]" />
                  Paranormal Event Director · Live Procedural Foley Audition
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAuditionEvent('breaker_trip')}
                    data-testid="p05-event-breaker"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-[#141820] border border-[#2B3342] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-[#D99B43]" />
                    Breaker Trip
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAuditionEvent('door_slam')}
                    data-testid="p05-event-door"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-[#141820] border border-[#2B3342] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D99B43]" />
                    Door Slam
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAuditionEvent('shadow_silhouette')}
                    data-testid="p05-event-shadow"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-[#141820] border border-[#2B3342] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                  >
                    <Ghost className="w-3.5 h-3.5 text-[#D99B43]" />
                    Shadow Silhouette
                  </button>
                </div>
              </div>

              {eventLog.length > 0 && (
                <div className="space-y-1.5">
                  {eventLog.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-1.5 bg-[#0B0E12] border-l-2 border-[#D99B43] text-xs flex flex-wrap justify-between gap-2"
                    >
                      <span className="font-mono text-[#F2D399]">{item.label}</span>
                      <span className="text-[#9DA3AE]">{item.detail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right 5 cols: Live 3-Channel Stimulus Meter Stack */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1E232D] p-5 flex flex-col justify-between space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[#F5F3EE]">
                Real-Time Stimulus Breakdown
              </h3>
              <p className="mt-1 text-xs text-[#8E95A1]">
                Server computes all three stimulus channels every tick before transitioning Patrol → Investigate → Hunt.
              </p>

              <div className="mt-5 space-y-4 font-mono">
                {/* Sound Channel */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#C8CCD4]">1. Acoustic Sound Channel</span>
                    <span className="text-[#D99B43] tabular-nums">
                      {stimulus.perceivedSoundDb} dB ({Math.round(stimulus.soundChannel * 100)}%)
                    </span>
                  </div>
                  <div className="h-2 bg-[#1A1F28]">
                    <div
                      className="h-full bg-[#D99B43] transition-all duration-150"
                      style={{ width: `${Math.round(stimulus.soundChannel * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-[#7E8591]">
                    Emitted {stimulus.soundEmissionDb} dB
                    {stimulus.wallOccluded ? ` · -${config.wallSoundAttenuationDb} dB wall loss` : ' · Open air'}
                  </div>
                </div>

                {/* Light Cone Channel */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#C8CCD4]">2. Flashlight Cone Channel</span>
                    <span className="text-[#E6C080] tabular-nums">
                      {Math.round(stimulus.lightChannel * 100)}%
                    </span>
                  </div>
                  <div className="h-2 bg-[#1A1F28]">
                    <div
                      className="h-full bg-[#E6C080] transition-all duration-150"
                      style={{ width: `${Math.round(stimulus.lightChannel * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-[#7E8591]">
                    {preset.isHiding
                      ? 'Sealed inside hiding shelter (0% leak)'
                      : stimulus.wallOccluded
                        ? 'Blocked by concrete room wall'
                        : flashlightOn
                          ? `Beam exposed within ${config.flashlightDetectMeters}m`
                          : 'Flashlight extinguished'}
                  </div>
                </div>

                {/* Visual LOS Channel */}
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[#C8CCD4]">3. Visual Line-of-Sight</span>
                    <span className="text-[#D65A4E] tabular-nums">
                      {Math.round(stimulus.sightChannel * 100)}%
                    </span>
                  </div>
                  <div className="h-2 bg-[#1A1F28]">
                    <div
                      className="h-full bg-[#D65A4E] transition-all duration-150"
                      style={{ width: `${Math.round(stimulus.sightChannel * 100)}%` }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-[#7E8591]">
                    {stimulus.hasLineOfSight
                      ? `Unobstructed visual lock at ${stimulus.distanceMeters}m`
                      : 'Zero wallhack: sightline blocked'}
                  </div>
                </div>
              </div>
            </div>

            {/* Combined Threshold Gauge */}
            <div className="pt-4 border-t border-[#1C212A]">
              <div className="flex justify-between items-baseline text-xs font-mono mb-2">
                <span className="text-[#E6E4DF]">Combined Stimulus vs Thresholds</span>
                <span className="text-[#F5F3EE] tabular-nums">
                  {Math.round(stimulus.combinedStimulus * 100)}%
                </span>
              </div>
              <div className="relative h-3 bg-[#1A1F28]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.min(100, Math.round(stimulus.combinedStimulus * 100))}%`,
                    backgroundColor:
                      projectedMode === 'hunt'
                        ? '#D65A4E'
                        : projectedMode === 'investigate'
                          ? '#D99B43'
                          : '#6AB882',
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#F5F3EE]/70"
                  style={{ left: `${Math.round(config.investigateThreshold * 100)}%` }}
                  title="Investigate threshold"
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[#D65A4E]"
                  style={{ left: `${Math.round(config.huntThreshold * 100)}%` }}
                  title="Hunt threshold"
                />
              </div>
              <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#8E95A1]">
                <span>PATROL</span>
                <span>INVESTIGATE ({Math.round(config.investigateThreshold * 100)}%)</span>
                <span>HUNT ({Math.round(config.huntThreshold * 100)}%)</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 02: PERCEPTION TUNING & 6-GATE EXIT VALIDATOR                */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1A1E27] pb-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">02</span>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] tracking-wide">
              Sensory Tuning, Stealth Tension &amp; Exit-Gate Validator
            </h2>
          </div>
          <p className="text-xs text-[#8E95A1]">
            Live settings carry directly into the playable 3D Hospital Corridor AI
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Hearing Radius</span>
                  <span className="font-mono text-[#D99B43]">{config.hearingRadiusMeters}m</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={24}
                  step={1}
                  value={config.hearingRadiusMeters}
                  onChange={(e) => onUpdateConfig({ hearingRadiusMeters: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Wall Sound Loss</span>
                  <span className="font-mono text-[#D99B43]">-{config.wallSoundAttenuationDb} dB</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={30}
                  step={2}
                  value={config.wallSoundAttenuationDb}
                  onChange={(e) =>
                    onUpdateConfig({ wallSoundAttenuationDb: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Flashlight Detect Range</span>
                  <span className="font-mono text-[#F5F3EE]">{config.flashlightDetectMeters}m</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={22}
                  step={0.5}
                  value={config.flashlightDetectMeters}
                  onChange={(e) =>
                    onUpdateConfig({ flashlightDetectMeters: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Breath-Hold Reserve</span>
                  <span className="font-mono text-[#F5F3EE]">{config.breathHoldMaxSec}s</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={14}
                  step={0.5}
                  value={config.breathHoldMaxSec}
                  onChange={(e) => onUpdateConfig({ breathHoldMaxSec: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Hunt Threshold</span>
                  <span className="font-mono text-[#D65A4E]">
                    {Math.round(config.huntThreshold * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.55}
                  max={0.92}
                  step={0.02}
                  value={config.huntThreshold}
                  onChange={(e) => onUpdateConfig({ huntThreshold: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Paranormal Cooldown</span>
                  <span className="font-mono text-[#F5F3EE]">{config.paranormalCooldownSec}s</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={45}
                  step={1}
                  value={config.paranormalCooldownSec}
                  onChange={(e) =>
                    onUpdateConfig({ paranormalCooldownSec: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#1B202A]">
              <label className="flex items-center justify-between gap-3 p-3 bg-[#0C0F14] border border-[#1E232D] cursor-pointer">
                <span className="text-xs text-[#D6D9DF]">Zero-Wallhack LOS Walls</span>
                <input
                  type="checkbox"
                  checked={config.enforceLineOfSightWalls}
                  onChange={(e) =>
                    onUpdateConfig({ enforceLineOfSightWalls: e.target.checked })
                  }
                  className="accent-[#D99B43]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 p-3 bg-[#0C0F14] border border-[#1E232D] cursor-pointer">
                <span className="text-xs text-[#D6D9DF]">NavMesh Anti-Stall Recovery</span>
                <input
                  type="checkbox"
                  checked={config.serverAuthoritativeNavRecovery}
                  onChange={(e) =>
                    onUpdateConfig({ serverAuthoritativeNavRecovery: e.target.checked })
                  }
                  className="accent-[#D99B43]"
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F5F3EE]">
                P05 Intelligent Horror AI Acceptance Gates
              </h3>
              <span
                className={`font-mono text-xs ${
                  validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
                }`}
              >
                {validation.passedCount}/{validation.totalCount} Passing
              </span>
            </div>

            <div className="space-y-2.5">
              {validation.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-3 bg-[#0C0F14] border border-[#1C212B] flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-medium text-[#ECEAE4]">{chk.label}</div>
                    <div className="mt-0.5 text-[11px] text-[#8E95A1] leading-relaxed">
                      {chk.detail}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      chk.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                    }`}
                  >
                    {chk.passed ? 'PASS' : 'FIX'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 03: DEPLOYABLE UNITY C# HORROR AI ARTIFACTS                  */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1A1E27] pb-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">03</span>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] tracking-wide">
              Server-Authoritative Unity C# Horror AI Artifacts
            </h2>
          </div>
          <p className="text-xs text-[#8E95A1]">
            Ready-to-commit sensory perception graph, stealth locker controller, event director, and anti-stall NavMesh agent
          </p>
        </div>

        <div className="bg-[#101318] border border-[#1E232D]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#1E232D] bg-[#0C0F14]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'perception', label: 'SensoryPerceptionGraph.cs' },
                  { id: 'hiding', label: 'StealthHidingController.cs' },
                  { id: 'director', label: 'ParanormalEventDirector.cs' },
                  { id: 'navmesh', label: 'CreatureNavMeshAgent.cs' },
                ] as { id: ArtifactTabId; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setArtifactTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                    artifactTab === tab.id
                      ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                      : 'bg-[#141820] text-[#A7ADB8] hover:text-[#F5F3EE]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(activeArtifact.filename, activeArtifact.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer"
              >
                {copiedId === activeArtifact.filename ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#6AB882]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadText(activeArtifact.filename, activeArtifact.content)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download
              </button>
            </div>
          </div>

          <pre className="p-5 overflow-x-auto text-xs font-mono leading-relaxed text-[#CFD4DC] bg-[#090B0E] max-h-[380px]">
            <code>{activeArtifact.content}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};

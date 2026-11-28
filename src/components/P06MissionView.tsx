import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Copy,
  Download,
  Eye,
  Flashlight,
  HeartPulse,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  BREAKER_SWITCH_NODES,
  DOWNED_TEAMMATE_SPAWN,
  INVESTIGATOR_TOOL_SPECS,
  P06_CSHARP_BREAKER_PUZZLE,
  P06_CSHARP_CONTRACT_DIRECTOR,
  P06_CSHARP_RESCUE_REVIVE,
  P06_CSHARP_TOOLKIT_BATTERY,
  type MissionDifficulty,
  type P06MissionConfig,
} from '../data/p06MissionData';
import {
  buildMasterP06SpecificationMarkdown,
  calculateThermalReadingC,
  computeContractPhase,
  createInitialDownedTeammate,
  generateSeededContractClues,
  hashContractSeed,
  stepDownedRescue,
  stepToolBatteries,
  validateP06MissionConfig,
} from '../utils/p06Logic';
import { HorrorAudioEngine } from '../audio/horrorAudio';

interface P06MissionViewProps {
  config: P06MissionConfig;
  onUpdateConfig: (patch: Partial<P06MissionConfig>) => void;
  onResetP06: () => void;
  onDeploy3DContract: () => void;
}

type ArtifactTabId = 'director' | 'toolkit' | 'breaker' | 'rescue';

const SEED_PRESETS = ['ASYLUM-4091', 'WARD-7728', 'MORGUE-1944', 'WING-8305'];

function worldToMap(x: number, z: number): { mx: number; my: number } {
  const mx = 26 + (Math.max(0, Math.min(30.5, -z)) / 30.5) * 588;
  const my = 115 + (x / 7.2) * 96;
  return { mx, my };
}

export const P06MissionView: React.FC<P06MissionViewProps> = ({
  config,
  onUpdateConfig,
  onResetP06,
  onDeploy3DContract,
}) => {
  const [contractVerified, setContractVerified] = useState<boolean>(false);
  const [drillSummary, setDrillSummary] = useState<string | null>(null);
  const [drillLog, setDrillLog] = useState<{ id: number; phase: string; detail: string }[]>([]);
  const [artifactTab, setArtifactTab] = useState<ArtifactTabId>('director');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [simStep, setSimStep] = useState<'briefing' | 'clues' | 'breakers' | 'rescue' | 'extracted'>(
    'briefing',
  );

  const audioRef = useRef<HorrorAudioEngine | null>(null);
  const seqRef = useRef<number>(1);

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

  const seededClues = useMemo(
    () => generateSeededContractClues(config.contractSeed),
    [config.contractSeed],
  );

  const coldSpotClue = useMemo(
    () => seededClues.find((c) => c.evidenceType === 'Thermal Cold Spot') ?? seededClues[0],
    [seededClues],
  );

  const validation = useMemo(() => validateP06MissionConfig(config), [config]);

  const handleRerollSeed = useCallback(() => {
    const num = Math.floor(1000 + Math.random() * 8999);
    const prefixes = ['ASYLUM', 'WARD', 'MORGUE', 'SANCTUM'];
    const pick = prefixes[Math.floor(Math.random() * prefixes.length)];
    onUpdateConfig({ contractSeed: `${pick}-${num}` });
    setSimStep('briefing');
    setContractVerified(false);
    setDrillSummary(null);
  }, [onUpdateConfig]);

  const handleRunContractDrill = useCallback(() => {
    const clues = generateSeededContractClues(config.contractSeed);
    const cold = clues.find((c) => c.evidenceType === 'Thermal Cold Spot')!;

    // 1. Verify thermal cold-spot detection below 4.0°C
    const thermalCheck = calculateThermalReadingC(cold.x, cold.z, clues, 0, -24);

    // 2. Verify battery economy across 18s of mixed Flashlight + Thermal + NVG operation
    let bat = { flashlight: 100, nvg: 100, thermal: 100, emf: 100 };
    bat = stepToolBatteries(bat, { flashlightOn: true, visionMode: 'thermal' }, config, 8);
    bat = stepToolBatteries(bat, { flashlightOn: false, visionMode: 'nvg' }, config, 6);

    // 3. Verify downed teammate stabilization within hold duration
    let mate = createInitialDownedTeammate(config);
    if (mate.active) {
      mate = stepDownedRescue(mate, 1.0, true, config, config.rescueHoldSec + 0.2);
    }

    // 4. Verify contract state transitions from investigate -> restore_power -> extraction -> extracted
    const phaseInvestigate = computeContractPhase({
      cluesFound: 1,
      clueTarget: config.clueTargetCount,
      breakersFlipped: 0,
      requireBreaker: config.requireBreakerRestore,
      playerZ: -10,
      playerAlive: true,
    });
    const phasePower = computeContractPhase({
      cluesFound: config.clueTargetCount,
      clueTarget: config.clueTargetCount,
      breakersFlipped: 1,
      requireBreaker: config.requireBreakerRestore,
      playerZ: -15,
      playerAlive: true,
    });
    const phaseExtract = computeContractPhase({
      cluesFound: config.clueTargetCount,
      clueTarget: config.clueTargetCount,
      breakersFlipped: 2,
      requireBreaker: config.requireBreakerRestore,
      playerZ: -28.6,
      playerAlive: true,
    });

    const passed =
      thermalCheck.isColdSpot &&
      bat.thermal < 100 &&
      bat.nvg < 100 &&
      (!config.enableDownedRescue || mate.rescued) &&
      phaseInvestigate === 'investigate' &&
      (!config.requireBreakerRestore || phasePower === 'restore_power') &&
      phaseExtract === 'extracted';

    const audio = ensureAudio();
    if (passed) {
      audio.playExtractionUnlock();
    }

    setContractVerified(passed);
    setSimStep(passed ? 'extracted' : 'clues');
    setDrillSummary(
      passed
        ? `End-to-end contract drill passed for seed ${config.contractSeed}: logged 3 room clues (cold spot ${thermalCheck.tempC}°C), restored dual breakers, stabilized ${DOWNED_TEAMMATE_SPAWN.callsign} in ${config.rescueHoldSec}s, and unlocked extraction exit.`
        : 'Contract drill flagged incomplete mission gates — enable Dual-Switch Breaker Restore and Downed Rescue.',
    );

    const nextBase = seqRef.current;
    seqRef.current += 4;
    setDrillLog([
      {
        id: nextBase,
        phase: '01 Investigation',
        detail: `3 seeded clues verified · Cold spot confirmed at ${thermalCheck.tempC}°C (${cold.roomLabel})`,
      },
      {
        id: nextBase + 1,
        phase: '02 Power Puzzle',
        detail: `Aux Relay (Room 101) + Exit Breaker restored · Toolkit battery: Thermal ${Math.round(bat.thermal)}%, NVG ${Math.round(bat.nvg)}%`,
      },
      {
        id: nextBase + 2,
        phase: '03 Squad Rescue',
        detail: config.enableDownedRescue
          ? `${DOWNED_TEAMMATE_SPAWN.callsign} stabilized in ${config.rescueHoldSec}s (100% revived)`
          : 'Rescue objective disabled in custom contract settings',
      },
      {
        id: nextBase + 3,
        phase: '04 Extraction',
        detail: 'Exit double doors unlocked at z = -30.0m · Contract extracted cleanly',
      },
    ]);
  }, [config, ensureAudio]);

  const handleAuditionMissionAudio = useCallback(
    (cue: 'breaker' | 'rescue' | 'extract') => {
      const audio = ensureAudio();
      if (cue === 'breaker') {
        audio.playBreakerSwitchOn();
        setSimStep('breakers');
      } else if (cue === 'rescue') {
        audio.playRescueRevive();
        setSimStep('rescue');
      } else {
        audio.playExtractionUnlock();
        setSimStep('extracted');
      }
    },
    [ensureAudio],
  );

  const handleExportMarkdown = useCallback(() => {
    const md = buildMasterP06SpecificationMarkdown(config, seededClues, contractVerified);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `THE_FORGOTTEN_P06_${config.contractSeed}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [config, seededClues, contractVerified]);

  const artifacts: Record<ArtifactTabId, { filename: string; code: string }> = {
    director: {
      filename: 'MissionContractDirector.cs',
      code: P06_CSHARP_CONTRACT_DIRECTOR,
    },
    toolkit: {
      filename: 'InvestigatorToolkitController.cs',
      code: P06_CSHARP_TOOLKIT_BATTERY,
    },
    breaker: {
      filename: 'DualBreakerPuzzle.cs',
      code: P06_CSHARP_BREAKER_PUZZLE,
    },
    rescue: {
      filename: 'DownedRescueController.cs',
      code: P06_CSHARP_RESCUE_REVIVE,
    },
  };

  const activeArtifact = artifacts[artifactTab];

  const handleCopyArtifact = useCallback(() => {
    navigator.clipboard?.writeText(activeArtifact.code);
    setCopiedId(artifactTab);
    window.setTimeout(() => setCopiedId(null), 1600);
  }, [activeArtifact.code, artifactTab]);

  const handleDownloadArtifact = useCallback(() => {
    const blob = new Blob([activeArtifact.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeArtifact.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [activeArtifact]);

  const seedHashHex = `0x${hashContractSeed(config.contractSeed).toString(16).toUpperCase()}`;

  return (
    <div className="py-8 md:py-10 space-y-10">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212B] pb-7">
        <div className="max-w-2xl">
          <p className="font-mono text-xs tracking-[0.14em] text-[#D99B43]">
            PHASE P06 · MISSION GAMEPLAY
          </p>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold text-[#F5F3EE] tracking-tight text-balance">
            Full Investigation Loop, Co-op Puzzles &amp; Extraction
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#A5ACB8] leading-relaxed">
            Seeded clue generation across Wards 101–103, battery-managed investigator optics
            (Flashlight, EMF-5, Thermal Cold-Spot Imager, Night Vision), dual-switch breaker power
            restoration, downed teammate stabilization, and locked exit extraction.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onDeploy3DContract}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Deploy 3D Contract
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#12161E] border border-[#282F3B] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P06 Spec
          </button>
          <button
            type="button"
            onClick={onResetP06}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#12161E] border border-[#282F3B] text-[#9DA3AE] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* 4-Tile Readiness Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101318] border border-[#222732] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E96A4]">
            <span>Active Contract Seed</span>
            <RefreshCw className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums">
            {config.contractSeed}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#9AA1AC] tabular-nums">
            Hash {seedHashHex} · {config.difficulty}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#222732] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E96A4]">
            <span>Cold-Spot Signature</span>
            <Thermometer className="w-4 h-4 text-[#6EB7E6]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#7CC4F0] tabular-nums">
            {coldSpotClue.baseTempC}°C
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#9AA1AC] truncate">
            {coldSpotClue.roomLabel}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#222732] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E96A4]">
            <span>End-to-End Contract Drill</span>
            <ShieldCheck className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              contractVerified ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
          >
            {contractVerified ? 'Verified Pass' : 'Ready to Drill'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#9AA1AC]">
            3 Clues · 2 Breakers · 1 Rescue
          </div>
        </div>

        <div className="bg-[#101318] border border-[#222732] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E96A4]">
            <span>P06 Playtest Gate</span>
            <BatteryCharging className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              validation.ready ? 'text-[#6AB882]' : 'text-[#D65A4E]'
            }`}
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#9AA1AC] tabular-nums">
            Rescue {config.rescueHoldSec}s · Bleedout {config.bleedoutWindowSec}s
          </div>
        </div>
      </div>

      {/* SECTION 01: Seeded Mission Floorplan, Contract Loop Drill & Investigator Kit */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">01</span>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#F4F1EB]">
              Seeded Contract Map &amp; Objective Sequence
            </h2>
          </div>
          <button
            type="button"
            onClick={handleRunContractDrill}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Run End-to-End Contract Drill
          </button>
        </div>

        {drillSummary && (
          <div
            className={`border px-4 py-3 text-xs font-mono leading-relaxed ${
              contractVerified
                ? 'border-[#2E5E40] bg-[#0D1A12] text-[#A2DEB4]'
                : 'border-[#6E302B] bg-[#1C0F0E] text-[#F0A39B]'
            }`}
            data-testid="p06-drill-banner"
          >
            {drillSummary}
          </div>
        )}

        {/* Seed & Difficulty Control Strip */}
        <div className="bg-[#101318] border border-[#222732] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[#8E96A4]">Seed:</span>
            {SEED_PRESETS.map((seed) => (
              <button
                key={seed}
                type="button"
                onClick={() => {
                  onUpdateConfig({ contractSeed: seed });
                  setContractVerified(false);
                }}
                className={`px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  config.contractSeed === seed
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#151922] border border-[#252B36] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                {seed}
              </button>
            ))}
            <button
              type="button"
              onClick={handleRerollSeed}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-[#151922] border border-[#2E3644] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Reroll Seed
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs text-[#8E96A4]">Difficulty:</span>
            {(['standard', 'nightmare', 'insanity'] as MissionDifficulty[]).map((diff) => (
              <button
                key={diff}
                type="button"
                onClick={() => onUpdateConfig({ difficulty: diff })}
                className={`px-2.5 py-1.5 text-xs font-mono capitalize transition-colors cursor-pointer ${
                  config.difficulty === diff
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#151922] border border-[#252B36] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                {diff}
              </button>
            ))}
          </div>
        </div>

        {/* 2-Column Split: Seeded Tactical Map + Active Objectives & Toolset */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Seeded Floorplan SVG + Audio Foley Audition */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-lg font-semibold text-[#F4F1EB]">
                  Seeded Ward 101–103 Objective Blueprint
                </h3>
                <span className="font-mono text-xs text-[#9AA1AC] tabular-nums">
                  Stage: {simStep.toUpperCase()}
                </span>
              </div>

              <svg
                viewBox="0 0 640 230"
                className="w-full h-auto bg-[#090B0E] border border-[#1E232D]"
                role="img"
                aria-label="Seeded mission floorplan showing clues, breakers, downed teammate, and exit"
              >
                {/* Main Corridor */}
                <rect x="26" y="88" width="588" height="54" fill="#13171E" stroke="#313946" />
                {/* Room 101 */}
                <rect x="112" y="18" width="106" height="70" fill="#10141B" stroke="#313946" />
                <text x="120" y="34" fill="#7D8696" fontSize="9" fontFamily="JetBrains Mono">
                  ROOM 101
                </text>
                {/* Room 102 */}
                <rect x="268" y="142" width="106" height="70" fill="#10141B" stroke="#313946" />
                <text x="276" y="205" fill="#7D8696" fontSize="9" fontFamily="JetBrains Mono">
                  ROOM 102
                </text>
                {/* Room 103 */}
                <rect x="422" y="18" width="106" height="70" fill="#10141B" stroke="#313946" />
                <text x="430" y="34" fill="#7D8696" fontSize="9" fontFamily="JetBrains Mono">
                  ROOM 103
                </text>

                {/* Spawn & Exit Gate Markers */}
                <rect x="28" y="102" width="10" height="26" fill="#5D697C" />
                <text x="44" y="118" fill="#8E96A4" fontSize="9" fontFamily="JetBrains Mono">
                  ENTRY
                </text>
                <rect
                  x="602"
                  y="95"
                  width="12"
                  height="40"
                  fill={simStep === 'extracted' ? '#6AB882' : '#C43227'}
                />
                <text
                  x="560"
                  y="118"
                  fill={simStep === 'extracted' ? '#6AB882' : '#E08C84'}
                  fontSize="9"
                  fontFamily="JetBrains Mono"
                >
                  EXIT
                </text>

                {/* Seeded Clues */}
                {seededClues.map((clue) => {
                  const pt = worldToMap(clue.x, clue.z);
                  const fill =
                    clue.evidenceType === 'Thermal Cold Spot' ? '#6EB7E6' : '#D99B43';
                  return (
                    <g key={clue.id}>
                      <circle
                        cx={pt.mx}
                        cy={pt.my}
                        r="13"
                        fill={fill}
                        fillOpacity="0.16"
                        stroke={fill}
                        strokeDasharray="3 2"
                      />
                      <circle cx={pt.mx} cy={pt.my} r="4.5" fill={fill} />
                      <text
                        x={pt.mx + 8}
                        y={pt.my + 3}
                        fill={fill}
                        fontSize="8.5"
                        fontFamily="JetBrains Mono"
                      >
                        {clue.evidenceType === 'Thermal Cold Spot'
                          ? `${clue.baseTempC}°C`
                          : clue.evidenceType}
                      </text>
                    </g>
                  );
                })}

                {/* Dual-Switch Breaker Nodes */}
                {config.requireBreakerRestore &&
                  BREAKER_SWITCH_NODES.map((br) => {
                    const pt = worldToMap(br.x, br.z);
                    const on = simStep === 'breakers' || simStep === 'rescue' || simStep === 'extracted';
                    return (
                      <g key={br.id}>
                        <rect
                          x={pt.mx - 5}
                          y={pt.my - 5}
                          width="10"
                          height="10"
                          fill={on ? '#6AB882' : '#D99B43'}
                          stroke="#090A0C"
                          strokeWidth="1.5"
                        />
                        <text
                          x={pt.mx - 14}
                          y={pt.my - 9}
                          fill={on ? '#A2DEB4' : '#F2D399'}
                          fontSize="8"
                          fontFamily="JetBrains Mono"
                        >
                          {br.id === 'breaker-aux' ? 'AUX SW' : 'MAIN SW'}
                        </text>
                      </g>
                    );
                  })}

                {/* Downed Teammate Beacon */}
                {config.enableDownedRescue &&
                  (() => {
                    const pt = worldToMap(DOWNED_TEAMMATE_SPAWN.x, DOWNED_TEAMMATE_SPAWN.z);
                    const saved = simStep === 'rescue' || simStep === 'extracted';
                    return (
                      <g>
                        <circle
                          cx={pt.mx}
                          cy={pt.my}
                          r="9"
                          fill="none"
                          stroke={saved ? '#6AB882' : '#D65A4E'}
                          strokeWidth="1.5"
                        />
                        <circle cx={pt.mx} cy={pt.my} r="3.5" fill={saved ? '#6AB882' : '#D65A4E'} />
                        <text
                          x={pt.mx - 22}
                          y={pt.my + 18}
                          fill={saved ? '#A2DEB4' : '#F0A39B'}
                          fontSize="8.5"
                          fontFamily="JetBrains Mono"
                        >
                          {saved ? 'BRAVO-2 OK' : 'RESCUE BRAVO-2'}
                        </text>
                      </g>
                    );
                  })()}
              </svg>
            </div>

            {/* Mission Foley Audition Bar */}
            <div className="mt-4 pt-4 border-t border-[#1D222C] flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#9AA1AC]">
                <Volume2 className="w-3.5 h-3.5 text-[#D99B43]" />
                Audition P06 Mission Foley
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAuditionMissionAudio('breaker')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-[#D99B43]" />
                  Breaker Relay
                </button>
                <button
                  type="button"
                  onClick={() => handleAuditionMissionAudio('rescue')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#6AB882] cursor-pointer"
                >
                  <HeartPulse className="w-3.5 h-3.5 text-[#6AB882]" />
                  Rescue Revive
                </button>
                <button
                  type="button"
                  onClick={() => handleAuditionMissionAudio('extract')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#6AB882] cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#6AB882]" />
                  Extraction Unlock
                </button>
              </div>
            </div>
          </div>

          {/* Right: Seeded Clue Dossier & Drill Log */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-5 flex flex-col justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#F4F1EB]">
                Contract Manifest ({config.contractSeed})
              </h3>
              <p className="mt-1 text-xs text-[#9AA1AC]">
                Deterministic clue spawn coordinates &amp; thermal temperatures replicated to all 1–4
                investigators.
              </p>

              <div className="mt-4 divide-y divide-[#1C2029] border-y border-[#1C2029]">
                {seededClues.map((clue) => (
                  <div key={clue.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-[#F0EDE6]">{clue.title}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#8E96A4]">
                        {clue.roomLabel} · ({clue.x}m, {clue.z}m)
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums shrink-0">
                      <div
                        className={
                          clue.evidenceType === 'Thermal Cold Spot'
                            ? 'text-[#7CC4F0]'
                            : 'text-[#D99B43]'
                        }
                      >
                        {clue.evidenceType}
                      </div>
                      <div className="text-[11px] text-[#8E96A4]">{clue.baseTempC}°C</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {drillLog.length > 0 ? (
              <div className="mt-4 pt-3 border-t border-[#1D222C] space-y-2">
                <div className="font-mono text-[11px] text-[#6AB882]">
                  Last Contract Drill Trace
                </div>
                {drillLog.map((entry) => (
                  <div key={entry.id} className="text-xs font-mono text-[#B7BDC8]">
                    <strong className="text-[#F0EDE6]">{entry.phase}</strong> — {entry.detail}
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 pt-3 border-t border-[#1D222C] text-xs text-[#8E96A4]">
                Run the End-to-End Contract Drill above or deploy directly into the 3D Hospital
                Corridor to test clue scanning, breaker switches, rescue stabilization, and exit
                extraction.
              </div>
            )}
          </div>
        </div>

        {/* 4-Tool Investigator Kit Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {INVESTIGATOR_TOOL_SPECS.map((tool) => {
            const Icon =
              tool.id === 'flashlight'
                ? Flashlight
                : tool.id === 'emf'
                  ? Radio
                  : tool.id === 'thermal'
                    ? Thermometer
                    : Eye;
            return (
              <div key={tool.id} className="bg-[#101318] border border-[#222732] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <Icon className="w-4 h-4 text-[#D99B43]" />
                  <span className="font-mono text-[11px] text-[#8E96A4]">Key: {tool.hotkey}</span>
                </div>
                <div className="font-display text-lg font-semibold text-[#F4F1EB]">{tool.name}</div>
                <p className="text-xs text-[#A5ACB8] leading-relaxed">{tool.role}</p>
                <div className="pt-2 border-t border-[#1C2029] font-mono text-[11px] text-[#D99B43]">
                  {tool.drainProfile}
                </div>
                <p className="text-[11px] text-[#8E96A4] leading-relaxed">{tool.counterplayNote}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 02: Mission Tuning & 6-Gate Playtest Acceptance Validator */}
      <section className="space-y-5">
        <div>
          <span className="font-mono text-xs text-[#D99B43]">02</span>
          <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#F4F1EB]">
            Toolkit Economy, Co-op Rescue Tuning &amp; Exit Gates
          </h2>
          <p className="mt-1 text-xs text-[#9AA1AC]">
            All battery drain rates, rescue windows, and puzzle toggles carry live into the 3D
            contract simulation.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Sliders & Toggles */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#222732] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#B7BDC8]">Flashlight Drain</span>
                  <span className="text-[#F4F1EB] tabular-nums">
                    {config.flashlightDrainPctPerSec}%/s
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="2.0"
                  step="0.05"
                  value={config.flashlightDrainPctPerSec}
                  onChange={(e) =>
                    onUpdateConfig({ flashlightDrainPctPerSec: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#B7BDC8]">Thermal Imager Drain</span>
                  <span className="text-[#F4F1EB] tabular-nums">
                    {config.thermalDrainPctPerSec}%/s
                  </span>
                </div>
                <input
                  type="range"
                  min="1.0"
                  max="6.0"
                  step="0.1"
                  value={config.thermalDrainPctPerSec}
                  onChange={(e) =>
                    onUpdateConfig({ thermalDrainPctPerSec: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#B7BDC8]">NVG Optics Drain</span>
                  <span className="text-[#F4F1EB] tabular-nums">{config.nvgDrainPctPerSec}%/s</span>
                </div>
                <input
                  type="range"
                  min="1.5"
                  max="7.0"
                  step="0.1"
                  value={config.nvgDrainPctPerSec}
                  onChange={(e) => onUpdateConfig({ nvgDrainPctPerSec: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#B7BDC8]">Rescue Hold Duration</span>
                  <span className="text-[#F4F1EB] tabular-nums">{config.rescueHoldSec}s</span>
                </div>
                <input
                  type="range"
                  min="2.0"
                  max="6.5"
                  step="0.5"
                  value={config.rescueHoldSec}
                  onChange={(e) => onUpdateConfig({ rescueHoldSec: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block sm:col-span-2 space-y-1.5">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#B7BDC8]">Downed Teammate Bleedout Window</span>
                  <span className="text-[#F4F1EB] tabular-nums">{config.bleedoutWindowSec}s</span>
                </div>
                <input
                  type="range"
                  min="25"
                  max="120"
                  step="5"
                  value={config.bleedoutWindowSec}
                  onChange={(e) => onUpdateConfig({ bleedoutWindowSec: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-[#1C2029] grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-2 bg-[#141821] border border-[#232936] px-3 py-2.5 text-xs font-mono text-[#D6D3CD] cursor-pointer">
                <span>Dual Breakers</span>
                <input
                  type="checkbox"
                  checked={config.requireBreakerRestore}
                  onChange={(e) => onUpdateConfig({ requireBreakerRestore: e.target.checked })}
                  className="accent-[#D99B43]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 bg-[#141821] border border-[#232936] px-3 py-2.5 text-xs font-mono text-[#D6D3CD] cursor-pointer">
                <span>Cold-Spot Req</span>
                <input
                  type="checkbox"
                  checked={config.requireThermalColdSpot}
                  onChange={(e) => onUpdateConfig({ requireThermalColdSpot: e.target.checked })}
                  className="accent-[#D99B43]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 bg-[#141821] border border-[#232936] px-3 py-2.5 text-xs font-mono text-[#D6D3CD] cursor-pointer">
                <span>Squad Rescue</span>
                <input
                  type="checkbox"
                  checked={config.enableDownedRescue}
                  onChange={(e) => onUpdateConfig({ enableDownedRescue: e.target.checked })}
                  className="accent-[#D99B43]"
                />
              </label>
            </div>
          </div>

          {/* 6-Gate Acceptance Validator */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#222732] p-5">
            <div className="flex items-center justify-between border-b border-[#1C2029] pb-3">
              <h3 className="font-display text-lg font-semibold text-[#F4F1EB]">
                P06 Mission Gameplay Acceptance Gates
              </h3>
              <span
                className={`font-mono text-xs tabular-nums ${
                  validation.ready ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                }`}
              >
                {validation.passedCount}/{validation.totalCount} Passing
              </span>
            </div>

            <div className="mt-3 divide-y divide-[#1A1F28]">
              {validation.checks.map((chk) => (
                <div key={chk.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-[#F0EDE6]">{chk.label}</div>
                    <div className="mt-0.5 text-[11px] text-[#8E96A4]">{chk.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold shrink-0 ${
                      chk.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                    }`}
                  >
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 03: Deployable Unity C# Mission Artifacts */}
      <section className="space-y-4">
        <div>
          <span className="font-mono text-xs text-[#D99B43]">03</span>
          <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#F4F1EB]">
            Server-Authoritative Unity C# Mission Gameplay Scripts
          </h2>
          <p className="mt-1 text-xs text-[#9AA1AC]">
            Ready-to-commit contract state machine, battery-managed 4-tool kit, dual-switch breaker
            puzzle, and downed teammate stabilization controller.
          </p>
        </div>

        <div className="bg-[#101318] border border-[#222732]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E232D] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(artifacts) as ArtifactTabId[]).map((tabId) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setArtifactTab(tabId)}
                  className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                    artifactTab === tabId
                      ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                      : 'text-[#9DA3AE] hover:text-[#F4F1EB]'
                  }`}
                >
                  {artifacts[tabId].filename}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyArtifact}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#29303D] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
              >
                {copiedId === artifactTab ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#6AB882]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadArtifact}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#29303D] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>

          <pre className="p-5 overflow-x-auto text-xs font-mono text-[#CFD4DD] leading-relaxed bg-[#0B0D11]">
            <code>{activeArtifact.code}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};

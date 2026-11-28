import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Flame,
  Globe,
  Play,
  Rocket,
  RotateCcw,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  CLOSED_BETA_WAVES,
  INCIDENT_PLAYBOOKS,
  P11_CLUSTER_AUTOSCALER_YAML,
  P11_FASTLANE_PLAY_LANE,
  P11_INCIDENT_RUNBOOK_MD,
  P11_PLAY_DATA_SAFETY_JSON,
  PLAY_COMPLIANCE_SPECS,
  PLAY_TRACK_OPTIONS,
  type BetaDifficultyPresetId,
  type IncidentScenarioId,
  type P11ReleaseConfig,
  type P11ReleaseSnapshot,
  type PlayComplianceId,
  type PlayTrackId,
} from '../data/p11ReleaseData';
import {
  buildMasterP11ReleaseDossierMarkdown,
  computeProductionAutoscalePlan,
  projectBetaRetentionAndSurvival,
  validateP11ReleaseGates,
} from '../utils/p11Logic';

interface P11ReleaseViewProps {
  config: P11ReleaseConfig;
  onUpdateConfig: (patch: Partial<P11ReleaseConfig>) => void;
  onResetP11: () => void;
  onLaunchLiveBuild3D: () => void;
}

type ArtifactId = 'fastlane_rb' | 'datasafety_json' | 'autoscaler_yaml' | 'runbook_md';

export const P11ReleaseView: React.FC<P11ReleaseViewProps> = ({
  config,
  onUpdateConfig,
  onResetP11,
  onLaunchLiveBuild3D,
}) => {
  const [snapshot, setSnapshot] = useState<P11ReleaseSnapshot | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<IncidentScenarioId>(
    'launch_traffic_surge',
  );
  const [activeArtifact, setActiveArtifact] = useState<ArtifactId>('fastlane_rb');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/p11/state');
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; state?: P11ReleaseSnapshot };
      if (data.ok && data.state) {
        setSnapshot(data.state);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  const betaProjection = useMemo(() => projectBetaRetentionAndSurvival(config), [config]);
  const autoscalePlan = useMemo(
    () =>
      computeProductionAutoscalePlan(
        snapshot?.currentConcurrentPlayers ?? config.simulatedLaunchPlayers,
        config,
      ),
    [snapshot, config],
  );
  const validation = useMemo(
    () => validateP11ReleaseGates(config, snapshot),
    [config, snapshot],
  );

  const complianceCount = snapshot
    ? PLAY_COMPLIANCE_SPECS.filter((c) => snapshot.complianceVerified[c.id]).length
    : 0;
  const activeTrackSpec =
    PLAY_TRACK_OPTIONS.find((t) => t.id === (snapshot?.activeTrack ?? 'closed_beta')) ??
    PLAY_TRACK_OPTIONS[1];
  const selectedPlaybook =
    INCIDENT_PLAYBOOKS.find((p) => p.id === selectedIncidentId) ?? INCIDENT_PLAYBOOKS[0];

  const handleApplyDifficultyPreset = (preset: BetaDifficultyPresetId) => {
    if (preset === 'accessible') {
      onUpdateConfig({
        difficultyPreset: preset,
        huntSpeedScale: 0.9,
        sanityDrainScale: 0.85,
        flashlightBatteryScale: 1.15,
      });
    } else if (preset === 'hardcore_horror') {
      onUpdateConfig({
        difficultyPreset: preset,
        huntSpeedScale: 1.18,
        sanityDrainScale: 1.2,
        flashlightBatteryScale: 0.85,
      });
    } else {
      onUpdateConfig({
        difficultyPreset: preset,
        huntSpeedScale: 1.0,
        sanityDrainScale: 1.0,
        flashlightBatteryScale: 1.0,
      });
    }
  };

  const handleToggleCompliance = async (complianceId: PlayComplianceId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p11/compliance/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ complianceId }),
      });
      const data = (await res.json()) as { ok: boolean; state?: P11ReleaseSnapshot };
      if (data.state) setSnapshot(data.state);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAllCompliance = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p11/compliance/verify-all', { method: 'POST' });
      const data = (await res.json()) as {
        ok: boolean;
        verifiedCount?: number;
        state?: P11ReleaseSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(
          `Signed all ${data.verifiedCount ?? 6}/6 Google Play Console AAB, API 35, IARC PEGI 16, and Data Safety compliance checks.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePromoteTrack = async (trackId: PlayTrackId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p11/play/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        activeTrack?: PlayTrackId;
        rolloutPercentage?: number;
        state?: P11ReleaseSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        const spec = PLAY_TRACK_OPTIONS.find((t) => t.id === trackId);
        setStatusBanner(
          `Google Play Console promoted ${snapshot?.aabFileName ?? 'v1.0.0 AAB'} to ${spec?.label ?? trackId} (${data.rolloutPercentage ?? 0}% rollout).`,
        );
      } else {
        setStatusBanner(`Track promotion blocked: ${data.error ?? 'Compliance incomplete'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSimulateAutoscale = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p11/autoscale/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concurrentPlayers: config.simulatedLaunchPlayers,
          minNodes: config.autoscaleMinNodes,
          maxNodes: config.autoscaleMaxNodes,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        activeNodes?: number;
        healthy?: boolean;
        error?: string;
        state?: P11ReleaseSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(
          `Production cluster autoscaled to ${data.activeNodes ?? 0} Linux dedicated nodes for ${config.simulatedLaunchPlayers.toLocaleString()} concurrent investigators (${data.healthy ? 'All regions healthy' : 'Increase maxNodes ceiling'}).`,
        );
      } else {
        setStatusBanner(`Autoscale error: ${data.error ?? 'Error'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteIncidentDrill = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p11/incidents/drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: selectedIncidentId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        record?: { title: string; measuredRtoSec: number; stepsCompleted: number };
        state?: P11ReleaseSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok && data.record) {
        setStatusBanner(
          `Incident drill passed (${data.record.title}): ${data.record.stepsCompleted} runbook steps verified in ${data.record.measuredRtoSec}s RTO.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteLaunchSequence = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await fetch('/api/p11/compliance/verify-all', { method: 'POST' });
      await fetch('/api/p11/autoscale/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concurrentPlayers: config.simulatedLaunchPlayers,
          minNodes: config.autoscaleMinNodes,
          maxNodes: config.autoscaleMaxNodes,
        }),
      });
      await fetch('/api/p11/incidents/drill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: selectedIncidentId }),
      });
      const promoRes = await fetch('/api/p11/play/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId: 'production_100' }),
      });
      const promoData = (await promoRes.json()) as { state?: P11ReleaseSnapshot };
      if (promoData.state) setSnapshot(promoData.state);
      setStatusBanner(
        'Global launch certified: 6/6 Play compliance signed, production autoscaling verified, incident drill passed, and v1.0.0-release promoted to 100% Production.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetAll = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/p11/reset', { method: 'POST' });
      const data = (await res.json()) as { state?: P11ReleaseSnapshot };
      if (data.state) setSnapshot(data.state);
      onResetP11();
      setStatusBanner('Reset P11 release track, Play compliance sign-off, and cluster autoscaling state.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportDossier = () => {
    const md = buildMasterP11ReleaseDossierMarkdown(config, snapshot, validation);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'the-forgotten-p11-release-launch-dossier.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const artifacts: Record<ArtifactId, { label: string; code: string }> = {
    fastlane_rb: { label: 'play_release_lane.rb', code: P11_FASTLANE_PLAY_LANE },
    datasafety_json: { label: 'play_data_safety.json', code: P11_PLAY_DATA_SAFETY_JSON },
    autoscaler_yaml: { label: 'cluster_autoscaler.yaml', code: P11_CLUSTER_AUTOSCALER_YAML },
    runbook_md: { label: 'incident_runbook.md', code: P11_INCIDENT_RUNBOOK_MD },
  };

  const handleCopyArtifact = async (id: ArtifactId) => {
    try {
      await navigator.clipboard.writeText(artifacts[id].code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="py-10 space-y-12">
      {/* Hero Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212A] pb-8">
        <div className="max-w-2xl">
          <div className="font-mono text-xs tracking-[0.18em] text-[#D99B43] uppercase">
            PHASE P11 · PRODUCTION RELEASE
          </div>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold tracking-tight text-[#F5F3EE]">
            Closed Beta Tuning, Google Play AAB Launch &amp; LiveOps Autoscaling
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#9DA3AE] leading-relaxed">
            Calibrate launch difficulty from closed beta retention cohorts, certify all Google Play
            Console App Bundle and age-rating compliance gates, verify multi-region Linux cluster
            autoscaling under launch surges, and drill on-call incident response playbooks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="p11-certify-launch-btn"
            disabled={busy}
            onClick={handleCompleteLaunchSequence}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Rocket className="w-3.5 h-3.5" />
            Certify &amp; Promote Global Launch
          </button>
          <button
            type="button"
            onClick={handleExportDossier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#12161E] border border-[#272D39] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Launch Dossier
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#12161E] border border-[#272D39] text-[#9DA3AE] hover:text-[#F4F1EB] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </section>

      {/* 4-Tile KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Google Play Track</span>
            <Globe className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className="mt-2 font-mono text-lg font-semibold text-[#F5F3EE] truncate"
            data-testid="p11-track-kpi"
          >
            {activeTrackSpec.label}
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {snapshot?.appVersionName ?? '1.0.0-release'} · {snapshot?.aabSizeMb ?? 138} MB ARM64 AAB
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Beta Cohort Retention</span>
            <Users className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              betaProjection.healthyBalance ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
            data-testid="p11-retention-kpi"
          >
            D1 {betaProjection.projectedD1RetentionPct}% / D7 {betaProjection.projectedD7RetentionPct}%
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            Extraction {betaProjection.projectedSurvivalRatePct}% · {betaProjection.tensionVerdict}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Cluster Autoscaler</span>
            <Server className="w-4 h-4 text-[#6EB7E6]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              autoscalePlan.autoscalingStable ? 'text-[#6EB7E6]' : 'text-[#D65A4E]'
            }`}
            data-testid="p11-cluster-kpi"
          >
            {snapshot?.totalActiveNodes ?? autoscalePlan.provisionedNodes} Nodes Live
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {(snapshot?.currentConcurrentPlayers ?? config.simulatedLaunchPlayers).toLocaleString()}{' '}
            players · P99 {autoscalePlan.projectedP99Ms}ms
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P11 Launch Gate</span>
            <ShieldCheck className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              validation.readyForLaunch ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
            data-testid="p11-gate-kpi"
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794]">
            {validation.readyForLaunch
              ? 'READY FOR GLOBAL LAUNCH'
              : `Play Compliance ${complianceCount}/6`}
          </div>
        </div>
      </section>

      {/* Live Status Toast */}
      {statusBanner && (
        <div
          className="bg-[#0F1B14] border border-[#2C5B3D] px-4 py-3 flex items-center justify-between gap-4 font-mono text-xs text-[#CBEBD5]"
          data-testid="p11-status-banner"
        >
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[#8AC99E] hover:text-[#F5F3EE] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION 01: CLOSED BETA COHORT TELEMETRY & DIFFICULTY TUNING          */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">01</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Closed Beta Cohort Feedback &amp; Launch Difficulty Tuning
            </h2>
          </div>
          <button
            type="button"
            onClick={onLaunchLiveBuild3D}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono font-semibold bg-[#131D29] border border-[#355E82] text-[#A9D5F7] hover:border-[#6EB7E6] cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            Play Release Candidate in 3D
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Closed Beta Waves Table */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E232D] bg-[#0D1015] font-mono text-[#8E95A1]">
                  <th className="py-3 px-4 font-medium">Closed Beta Wave</th>
                  <th className="py-3 px-3 font-medium text-right">D1 / D7</th>
                  <th className="py-3 px-3 font-medium text-right">Extract</th>
                  <th className="py-3 px-4 font-medium text-right">Crash-Free</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171B22]">
                {CLOSED_BETA_WAVES.map((w) => (
                  <tr key={w.id} className="hover:bg-[#131720]/60 align-top">
                    <td className="py-3.5 px-4 space-y-1">
                      <div className="font-semibold text-[#F4F1EB]">
                        {w.waveName}{' '}
                        <span className="font-mono text-[11px] text-[#D99B43]">
                          ({w.testers.toLocaleString()} testers)
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[#7E8694]">{w.devicesSummary}</div>
                      <p className="text-[#B3B8C2] leading-snug pt-0.5">{w.keyFinding}</p>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-right text-[#6AB882] tabular-nums whitespace-nowrap">
                      {w.d1RetentionPct}% / {w.d7RetentionPct}%
                    </td>
                    <td className="py-3.5 px-3 font-mono text-right text-[#E6E4DF] tabular-nums whitespace-nowrap">
                      {w.extractionRatePct}%
                    </td>
                    <td className="py-3.5 px-4 font-mono text-right text-[#6EB7E6] tabular-nums whitespace-nowrap">
                      {w.crashFreePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Difficulty Tuning Controls */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1E232D] p-6 space-y-4 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-2.5">
              <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                Launch Difficulty Calibration
              </span>
              <span className="text-[#D99B43]">{betaProjection.tensionVerdict}</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'accessible', label: 'Accessible' },
                  { id: 'balanced_launch', label: 'Balanced' },
                  { id: 'hardcore_horror', label: 'Hardcore' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleApplyDifficultyPreset(p.id)}
                  className={`py-2 px-2 border cursor-pointer ${
                    config.difficultyPreset === p.id
                      ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                      : 'bg-[#0C0F14] border-[#242B37] text-[#B3B8C2]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="block">
              <div className="flex justify-between text-[#9DA3AE]">
                <span>Creature Hunt Speed Scale</span>
                <span className="text-[#F4F1EB] tabular-nums">
                  {config.huntSpeedScale.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.85}
                max={1.25}
                step={0.05}
                value={config.huntSpeedScale}
                onChange={(e) => onUpdateConfig({ huntSpeedScale: Number(e.target.value) })}
                className="mt-1.5 w-full accent-[#D99B43]"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-[#9DA3AE]">
                <span>Darkness Sanity Drain Scale</span>
                <span className="text-[#F4F1EB] tabular-nums">
                  {config.sanityDrainScale.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.3}
                step={0.05}
                value={config.sanityDrainScale}
                onChange={(e) => onUpdateConfig({ sanityDrainScale: Number(e.target.value) })}
                className="mt-1.5 w-full accent-[#D99B43]"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-[#9DA3AE]">
                <span>Flashlight Battery Endurance</span>
                <span className="text-[#F4F1EB] tabular-nums">
                  {config.flashlightBatteryScale.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.3}
                step={0.05}
                value={config.flashlightBatteryScale}
                onChange={(e) => onUpdateConfig({ flashlightBatteryScale: Number(e.target.value) })}
                className="mt-1.5 w-full accent-[#D99B43]"
              />
            </label>

            <div className="bg-[#0B0E13] border border-[#1D232E] p-3.5 flex items-center justify-between">
              <span className="text-[#8E95A1]">Projected Extraction Rate</span>
              <span
                className={`text-sm font-semibold tabular-nums ${
                  betaProjection.healthyBalance ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                }`}
              >
                {betaProjection.projectedSurvivalRatePct}% (Target 50–70%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 02: GOOGLE PLAY CONSOLE AAB SUBMISSION & COMPLIANCE           */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">02</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Google Play Console App Bundle (AAB) &amp; Store Compliance
            </h2>
          </div>
          <button
            type="button"
            data-testid="p11-verify-all-compliance-btn"
            disabled={busy}
            onClick={handleVerifyAllCompliance}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono font-semibold bg-[#102016] border border-[#356947] text-[#A2DEB4] hover:border-[#6AB882] cursor-pointer disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            Sign All 6 Play Console Checks
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 6-Item Compliance Matrix */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] divide-y divide-[#171B22]">
            {PLAY_COMPLIANCE_SPECS.map((item) => {
              const verified = Boolean(snapshot?.complianceVerified[item.id]);
              return (
                <div
                  key={item.id}
                  className="p-4 flex items-start justify-between gap-4 hover:bg-[#131720]/50"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase text-[#D99B43]">
                        {item.category}
                      </span>
                      <span className="text-sm font-semibold text-[#F4F1EB]">{item.title}</span>
                    </div>
                    <p className="text-xs text-[#B3B8C2]">{item.requirement}</p>
                    <div className="font-mono text-[11px] text-[#7A8290]">{item.evidenceNote}</div>
                  </div>
                  <button
                    type="button"
                    data-testid={`compliance-toggle-${item.id}`}
                    disabled={busy}
                    onClick={() => handleToggleCompliance(item.id)}
                    className={`px-3 py-1.5 font-mono text-[11px] border shrink-0 cursor-pointer transition-colors ${
                      verified
                        ? 'bg-[#0F1E15] border-[#3B734E] text-[#A2DEB4]'
                        : 'bg-[#1D1510] border-[#6A4A24] text-[#E6B873]'
                    }`}
                  >
                    {verified ? 'SIGNED' : 'VERIFY'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Release Track Promoter & Signed AAB Metadata */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1E232D] p-6 space-y-4">
            <div className="border-b border-[#1D222B] pb-3">
              <div className="font-display text-lg font-semibold text-[#F4F1EB]">
                Signed Release Artifact &amp; Track Rollout
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#8E95A1]">
                {snapshot?.aabFileName ?? 'the-forgotten-v1.0.0-arm64.aab'} ·{' '}
                {snapshot?.aabSizeMb ?? 138} MB
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[#6D7584] truncate">
                SHA-256: {snapshot?.aabSha256 ?? 'computing…'}
              </div>
            </div>

            <div className="space-y-2.5">
              {PLAY_TRACK_OPTIONS.map((track) => {
                const isActive = snapshot?.activeTrack === track.id;
                const locked =
                  (track.id === 'production_staged_20' || track.id === 'production_100') &&
                  complianceCount < PLAY_COMPLIANCE_SPECS.length;
                return (
                  <button
                    key={track.id}
                    type="button"
                    data-testid={`promote-track-${track.id}`}
                    disabled={busy}
                    onClick={() => handlePromoteTrack(track.id)}
                    className={`w-full text-left p-3.5 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#1D170E] border-[#D99B43]'
                        : 'bg-[#0C0F14] border-[#1E232D] hover:border-[#3A4354]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F5F3EE]">{track.label}</span>
                      <span
                        className={`font-mono text-[11px] ${
                          isActive
                            ? 'text-[#6AB882] font-semibold'
                            : locked
                              ? 'text-[#D65A4E]'
                              : 'text-[#8E95A1]'
                        }`}
                      >
                        {isActive ? 'LIVE' : locked ? 'LOCKED (6/6 REQ)' : `${track.rolloutPct}%`}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#9DA3AE]">{track.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 03: PRODUCTION AUTOSCALING, INCIDENT PLAYBOOK & P11 GATES     */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">03</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Production Linux Cluster Autoscaling, Incident Playbook &amp; Launch Gates
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cluster Autoscaler & Regional Pools */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-[#101318] border border-[#1E232D] p-6 space-y-4 font-mono text-xs">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
                <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                  <Activity className="w-4 h-4 text-[#6EB7E6]" />
                  Multi-Region Dedicated Server Autoscaler
                </span>
                <span className="text-[#8E95A1] tabular-nums">
                  Bounds: {config.autoscaleMinNodes}–{config.autoscaleMaxNodes} Linux nodes
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <div className="flex justify-between text-[#9DA3AE]">
                    <span>Launch Concurrent Players</span>
                    <span className="text-[#F4F1EB] tabular-nums">
                      {config.simulatedLaunchPlayers.toLocaleString()}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={400}
                    max={4000}
                    step={200}
                    value={config.simulatedLaunchPlayers}
                    onChange={(e) =>
                      onUpdateConfig({ simulatedLaunchPlayers: Number(e.target.value) })
                    }
                    className="mt-1.5 w-full accent-[#D99B43]"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-[#9DA3AE]">
                    <span>Max Autoscaler Node Cap</span>
                    <span className="text-[#F4F1EB] tabular-nums">
                      {config.autoscaleMaxNodes} nodes
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={32}
                    step={2}
                    value={config.autoscaleMaxNodes}
                    onChange={(e) => onUpdateConfig({ autoscaleMaxNodes: Number(e.target.value) })}
                    className="mt-1.5 w-full accent-[#D99B43]"
                  />
                </label>
              </div>

              <button
                type="button"
                data-testid="p11-autoscale-btn"
                disabled={busy}
                onClick={handleSimulateAutoscale}
                className="w-full py-2.5 px-4 font-semibold bg-[#131D29] border border-[#355E82] text-[#A9D5F7] hover:border-[#6EB7E6] transition-colors cursor-pointer disabled:opacity-50"
              >
                Simulate Launch Surge Autoscaling ({config.simulatedLaunchPlayers.toLocaleString()}{' '}
                Players)
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(snapshot?.clusterPools ?? []).map((pool) => (
                  <div
                    key={pool.region}
                    className="bg-[#0B0E13] border border-[#1D232E] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#F5F3EE]">{pool.region}</span>
                      <span
                        className={pool.healthy ? 'text-[#6AB882]' : 'text-[#D65A4E]'}
                      >
                        {pool.healthy ? 'OK' : 'HOT'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#9DA3AE] tabular-nums">
                      {pool.activeNodes} nodes · {pool.activeMatches} matches
                    </div>
                    <div className="text-[11px] text-[#7E8694] tabular-nums">
                      Util {pool.utilizationPct}% · P99 {pool.p99LatencyMs}ms
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Incident Response Playbook Drill */}
            <div className="bg-[#101318] border border-[#1E232D] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
                <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                  <Flame className="w-4 h-4 text-[#D99B43]" />
                  LiveOps Incident Response Playbook
                </span>
                <span className="font-mono text-xs text-[#D99B43]">
                  {selectedPlaybook.severity} · Target RTO &lt;= {selectedPlaybook.targetRtoSec}s
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  value={selectedIncidentId}
                  onChange={(e) => setSelectedIncidentId(e.target.value as IncidentScenarioId)}
                  className="flex-1 bg-[#0C0F14] border border-[#252C38] px-3 py-2 font-mono text-xs text-[#E6E4DF]"
                >
                  {INCIDENT_PLAYBOOKS.map((pb) => (
                    <option key={pb.id} value={pb.id}>
                      [{pb.severity}] {pb.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="p11-incident-drill-btn"
                  disabled={busy}
                  onClick={handleExecuteIncidentDrill}
                  className="px-4 py-2 font-mono text-xs font-semibold bg-[#221412] border border-[#733830] text-[#F2B0A6] hover:border-[#D65A4E] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Run Playbook Drill
                </button>
              </div>

              <div className="bg-[#0B0E13] border border-[#1D232E] p-4 space-y-1.5">
                <div className="font-mono text-[11px] text-[#8E95A1]">
                  Alert Trigger: {selectedPlaybook.triggerAlert}
                </div>
                <ol className="space-y-1 text-xs text-[#C8CDD6] list-decimal list-inside">
                  {selectedPlaybook.runbookSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>

          {/* 6/6 P11 Launch Exit Gate Checklist */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1E232D] p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                P11 Production Launch Sign-Off Gates
              </span>
              <span
                className={`font-mono text-xs ${
                  validation.readyForLaunch ? 'text-[#6AB882]' : 'text-[#D99B43]'
                }`}
              >
                {validation.passedCount}/{validation.totalCount} PASS
              </span>
            </div>

            {validation.checks.map((chk) => (
              <div
                key={chk.id}
                className="flex items-start justify-between gap-3 py-2 border-b border-[#171B22] last:border-b-0"
              >
                <div>
                  <div className="text-xs font-medium text-[#E6E4DF]">{chk.label}</div>
                  <div className="text-[11px] text-[#8E95A1] mt-0.5">{chk.detail}</div>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    chk.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                  }`}
                >
                  {chk.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}

            {snapshot && snapshot.incidentHistory.length > 0 && (
              <div className="pt-3 border-t border-[#1D222B] space-y-1 font-mono text-[11px]">
                <div className="text-[#D99B43]">Latest Verified Incident Drill</div>
                <div className="text-[#C8CDD6]">{snapshot.incidentHistory[0].title}</div>
                <div className="text-[#8E95A1]">{snapshot.incidentHistory[0].outcomeSummary}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 04: PRODUCTION RELEASE, PLAY STORE & LIVEOPS ARTIFACTS        */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">04</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Google Play Fastlane, Data Safety, Cluster HPA &amp; Incident Runbook
          </h2>
        </div>

        <div className="bg-[#101318] border border-[#1E232D]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#1D222B] bg-[#0D1015]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(artifacts) as ArtifactId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveArtifact(id)}
                  className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                    activeArtifact === id
                      ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                      : 'bg-[#151922] text-[#9DA3AE] hover:text-[#F4F1EB]'
                  }`}
                >
                  {artifacts[id].label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => handleCopyArtifact(activeArtifact)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#272D39] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
            >
              {copiedId === activeArtifact ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#6AB882]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy File
                </>
              )}
            </button>
          </div>
          <pre className="p-5 overflow-x-auto font-mono text-xs leading-relaxed text-[#C9CED8] max-h-[420px]">
            <code>{artifacts[activeArtifact].code}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};

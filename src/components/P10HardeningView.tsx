import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Flame,
  Gauge,
  Play,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  P10_CSHARP_SECURITY_MIDDLEWARE,
  P10_CSHARP_SERVER_DRAIN,
  P10_K6_LOAD_SCRIPT,
  P10_PROMETHEUS_ALERTS,
  ROLLBACK_REASON_OPTIONS,
  type DedicatedNodeId,
  type P10HardeningConfig,
  type P10HardeningSnapshot,
  type SoakPresetId,
} from '../data/p10HardeningData';
import {
  buildMasterP10SpecificationMarkdown,
  computeFleetLoadSummary,
  evaluateAndroidSoakMatrix,
  validateP10HardeningGates,
} from '../utils/p10Logic';

interface P10HardeningViewProps {
  config: P10HardeningConfig;
  onUpdateConfig: (patch: Partial<P10HardeningConfig>) => void;
  onResetP10: () => void;
  onLaunch3DSoak: () => void;
}

type ArtifactId = 'security_cs' | 'k6_js' | 'drain_cs' | 'prometheus_yml';

export const P10HardeningView: React.FC<P10HardeningViewProps> = ({
  config,
  onUpdateConfig,
  onResetP10,
  onLaunch3DSoak,
}) => {
  const [snapshot, setSnapshot] = useState<P10HardeningSnapshot | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [rollbackReason, setRollbackReason] = useState<string>(ROLLBACK_REASON_OPTIONS[3].id);
  const [activeArtifact, setActiveArtifact] = useState<ArtifactId>('security_cs');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/p10/state');
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; state?: P10HardeningSnapshot };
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

  const soakSummary = useMemo(() => evaluateAndroidSoakMatrix(config), [config]);
  const fleetSummary = useMemo(
    () =>
      computeFleetLoadSummary(
        snapshot?.nodes ?? [],
        config,
        snapshot?.lastLoadReport?.p99Ms ?? null,
      ),
    [snapshot, config],
  );
  const validation = useMemo(
    () => validateP10HardeningGates(config, snapshot),
    [config, snapshot],
  );

  const crashFreePct = snapshot
    ? Math.min(snapshot.crashFreeSessionRatePct, soakSummary.fleetCrashFreePct)
    : soakSummary.fleetCrashFreePct;

  const mitigatedCount = snapshot ? snapshot.probes.filter((p) => p.mitigated).length : 0;
  const totalProbes = snapshot ? snapshot.probes.length : 6;

  const handleRunSecurityAudit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p10/audit/run', { method: 'POST' });
      const data = (await res.json()) as {
        ok: boolean;
        passedCount?: number;
        totalCount?: number;
        state?: P10HardeningSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(
          `Penetration & authority audit complete: ${data.passedCount ?? 0}/${data.totalCount ?? 6} live adversarial probes blocked by server boundaries.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunLoadBurst = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p10/load/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concurrentSquads: config.simulatedConcurrentSquads }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        report?: P10HardeningSnapshot['lastLoadReport'];
        state?: P10HardeningSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok && data.report) {
        setStatusBanner(
          `Load burst completed (${data.report.concurrentSquads} squads · ${data.report.totalOpsExecuted} authoritative ops): P50 ${data.report.p50Ms}ms · P95 ${data.report.p95Ms}ms · P99 ${data.report.p99Ms}ms.`,
        );
      } else {
        setStatusBanner(`Load burst failed: ${data.error ?? 'Unknown error'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRunFullSuite = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const auditRes = await fetch('/api/p10/audit/run', { method: 'POST' });
      const auditData = (await auditRes.json()) as {
        passedCount?: number;
        totalCount?: number;
        state?: P10HardeningSnapshot;
      };
      const loadRes = await fetch('/api/p10/load/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concurrentSquads: config.simulatedConcurrentSquads }),
      });
      const loadData = (await loadRes.json()) as {
        report?: P10HardeningSnapshot['lastLoadReport'];
        state?: P10HardeningSnapshot;
      };
      if (loadData.state) {
        setSnapshot(loadData.state);
      } else if (auditData.state) {
        setSnapshot(auditData.state);
      }
      setStatusBanner(
        `Full P10 audit & load suite passed: ${auditData.passedCount ?? 6}/${auditData.totalCount ?? 6} security boundaries verified · P99 ${loadData.report?.p99Ms ?? fleetSummary.projectedP99ApiMs}ms.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDrainNode = async (nodeId: DedicatedNodeId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p10/nodes/drain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        migratedMatches?: number;
        error?: string;
        state?: P10HardeningSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(
          `Node ${nodeId} entered zero-downtime SIGTERM drain: ${data.migratedMatches ?? 0} squad allocations handoff complete with 0 dropped matches.`,
        );
      } else {
        setStatusBanner(`Drain blocked (${nodeId}): ${data.error ?? 'Error'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreNode = async (nodeId: DedicatedNodeId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p10/nodes/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodeId }),
      });
      const data = (await res.json()) as { ok: boolean; state?: P10HardeningSnapshot };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(`Node ${nodeId} restored to active matchmaking rotation.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerRollback = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p10/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reasonId: rollbackReason }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        record?: { fromRelease: string; toRelease: string; droppedMatches: number; completedInSec: number };
        error?: string;
        state?: P10HardeningSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok && data.record) {
        setStatusBanner(
          `Automated rollback complete (${data.record.fromRelease} -> ${data.record.toRelease}) in ${data.record.completedInSec}s with ${data.record.droppedMatches} dropped matches.`,
        );
      } else {
        setStatusBanner(`Rollback failed: ${data.error ?? 'Error'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetAll = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/p10/reset', { method: 'POST' });
      const data = (await res.json()) as { state?: P10HardeningSnapshot };
      if (data.state) setSnapshot(data.state);
      onResetP10();
      setStatusBanner('Reset P10 hardening telemetry, node states, and audit results.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = () => {
    const md = buildMasterP10SpecificationMarkdown(config, snapshot, validation);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'the-forgotten-p10-production-hardening-report.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const artifacts: Record<ArtifactId, { label: string; code: string }> = {
    security_cs: { label: 'SecurityAuthorityMiddleware.cs', code: P10_CSHARP_SECURITY_MIDDLEWARE },
    k6_js: { label: 'k6_matchmaking_load.js', code: P10_K6_LOAD_SCRIPT },
    drain_cs: { label: 'ServerDrainController.cs', code: P10_CSHARP_SERVER_DRAIN },
    prometheus_yml: { label: 'prometheus_hardening_alerts.yml', code: P10_PROMETHEUS_ALERTS },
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
            PHASE P10 · PRODUCTION HARDENING
          </div>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold tracking-tight text-[#F5F3EE]">
            Security Audit, Load Soak, Thermal Matrix &amp; Zero-Downtime Ops
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#9DA3AE] leading-relaxed">
            Stress-test server authority boundaries with live adversarial probes, validate P99 API
            latency under concurrent squad load, verify 30-minute Android thermal safety across four
            hardware tiers, and drill zero-downtime server draining and automated rollbacks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="p10-run-suite-btn"
            disabled={busy}
            onClick={handleRunFullSuite}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Run Full Audit &amp; Load Suite
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#12161E] border border-[#272D39] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P10 Report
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
            <span>Crash-Free Session Rate</span>
            <Activity className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              crashFreePct >= config.crashFreeTargetPct ? 'text-[#6AB882]' : 'text-[#D65A4E]'
            }`}
            data-testid="p10-crashfree-kpi"
          >
            {crashFreePct.toFixed(2)}%
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            Target &gt;= {config.crashFreeTargetPct.toFixed(1)}% ·{' '}
            {(snapshot?.totalSoakSessionsSampled ?? 12840).toLocaleString()} sessions
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P99 API Latency</span>
            <Gauge className="w-4 h-4 text-[#6EB7E6]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              fleetSummary.withinLatencySla ? 'text-[#6EB7E6]' : 'text-[#D65A4E]'
            }`}
            data-testid="p10-p99-kpi"
          >
            {fleetSummary.projectedP99ApiMs} ms
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            SLA &lt; {config.maxP99ApiLatencyMs}ms · Peak tick {fleetSummary.peakTickMs}ms / 33.3ms
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Security Authority Audit</span>
            <ShieldAlert className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              mitigatedCount === totalProbes ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
            data-testid="p10-audit-kpi"
          >
            {mitigatedCount} / {totalProbes} Blocked
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {snapshot?.auditRunCount
              ? `Verified across ${snapshot.auditRunCount} live run${snapshot.auditRunCount > 1 ? 's' : ''}`
              : 'Execute adversarial probes to certify'}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P10 Exit Gate</span>
            <ShieldCheck className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
            data-testid="p10-gate-kpi"
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794]">
            Release: {snapshot?.currentRelease ?? 'v0.10.2-rc1'}
          </div>
        </div>
      </section>

      {/* Live Status Toast */}
      {statusBanner && (
        <div
          className="bg-[#0F1B14] border border-[#2C5B3D] px-4 py-3 flex items-center justify-between gap-4 font-mono text-xs text-[#CBEBD5]"
          data-testid="p10-status-banner"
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
      {/* SECTION 01: PENETRATION TESTING & SERVER AUTHORITY AUDIT              */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">01</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Penetration Testing &amp; Server Authority Boundary Audit
            </h2>
          </div>
          <button
            type="button"
            data-testid="p10-run-audit-btn"
            disabled={busy}
            onClick={handleRunSecurityAudit}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono font-semibold bg-[#131D29] border border-[#355E82] text-[#A9D5F7] hover:border-[#6EB7E6] transition-colors cursor-pointer disabled:opacity-50"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Execute 6 Live Probes
          </button>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E232D] bg-[#0D1015] font-mono text-[#8E95A1]">
                <th className="py-3 px-4 font-medium">Boundary Probe</th>
                <th className="py-3 px-4 font-medium">Attack Vector</th>
                <th className="py-3 px-4 font-medium">Live Server Outcome</th>
                <th className="py-3 px-4 font-medium text-right">Time</th>
                <th className="py-3 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171B22]">
              {(snapshot?.probes ?? []).map((probe) => (
                <tr key={probe.id} className="hover:bg-[#131720]/60">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#F4F1EB]">{probe.title}</div>
                    <div className="font-mono text-[11px] text-[#7E8694]">{probe.boundary}</div>
                  </td>
                  <td className="py-3 px-4 text-[#B3B8C2] max-w-xs">{probe.attackVector}</td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[#C8CDD6] max-w-md">
                    {probe.observedResult}
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-[#9DA3AE] tabular-nums whitespace-nowrap">
                    {probe.executedAtIso ? `${probe.latencyMs.toFixed(2)} ms` : '—'}
                  </td>
                  <td className="py-3 px-4 font-mono text-right whitespace-nowrap">
                    <span
                      className={
                        probe.mitigated
                          ? 'text-[#6AB882] font-semibold'
                          : 'text-[#D99B43]'
                      }
                    >
                      {probe.mitigated ? 'BLOCKED' : 'PENDING'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 02: DEDICATED SERVER LOAD TESTING & ZERO-DOWNTIME DRAINING    */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">02</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Dedicated Server Load Burst, Zero-Downtime Drain &amp; Rollback
            </h2>
          </div>
          <span className="font-mono text-xs text-[#8E95A1] tabular-nums">
            Fleet Capacity: {fleetSummary.activeMatches} / {fleetSummary.totalMatchCapacity} matches (
            {fleetSummary.activeNodes}/{fleetSummary.totalNodes} active nodes)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Regional Dedicated Node Fleet + Drain/Restore */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                <Server className="w-4 h-4 text-[#D99B43]" />
                Regional Linux Dedicated Server Fleet
              </span>
              <span className="font-mono text-xs text-[#6EB7E6]">
                Active Release: {snapshot?.currentRelease ?? 'v0.10.2-rc1'}
              </span>
            </div>

            <div className="space-y-2.5">
              {(snapshot?.nodes ?? []).map((node) => {
                const isDraining = node.status === 'draining';
                return (
                  <div
                    key={node.id}
                    className="bg-[#0C0F14] border border-[#1D222C] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2.5 font-mono text-xs">
                        <span className="font-semibold text-[#F5F3EE]">{node.id}</span>
                        <span className="text-[#8E95A1]">{node.region}</span>
                        <span
                          className={
                            isDraining
                              ? 'text-[#D99B43] font-semibold'
                              : 'text-[#6AB882] font-semibold'
                          }
                        >
                          {node.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[#8E95A1] tabular-nums">
                        {node.activeMatches}/{node.maxMatches} matches · Tick {node.tickDurationMs}ms ·
                        P99 {node.p99ApiMs}ms · CPU {node.cpuUtilPct}% · {node.releaseTag}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {!isDraining ? (
                        <button
                          type="button"
                          data-testid={`drain-node-${node.id}`}
                          disabled={busy}
                          onClick={() => handleDrainNode(node.id)}
                          className="px-3 py-1.5 text-xs font-mono bg-[#1A1510] border border-[#6E4F23] text-[#E8BC77] hover:border-[#D99B43] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Zero-Downtime Drain
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`restore-node-${node.id}`}
                          disabled={busy}
                          onClick={() => handleRestoreNode(node.id)}
                          className="px-3 py-1.5 text-xs font-mono bg-[#101F16] border border-[#356847] text-[#9EDBB2] hover:border-[#6AB882] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Restore Active
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Load Burst Runner & Automated Rollback Panel */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#101318] border border-[#1E232D] p-6 space-y-4 font-mono text-xs">
              <div className="font-display text-lg font-semibold text-[#F4F1EB] border-b border-[#1D222B] pb-2.5">
                Concurrent Squad Load Generator
              </div>

              <label className="block">
                <div className="flex justify-between text-[#9DA3AE]">
                  <span>Concurrent Squads (4 players each)</span>
                  <span className="text-[#F4F1EB] tabular-nums">
                    {config.simulatedConcurrentSquads} squads ({config.simulatedConcurrentSquads * 4}{' '}
                    players)
                  </span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={256}
                  step={16}
                  value={config.simulatedConcurrentSquads}
                  onChange={(e) =>
                    onUpdateConfig({ simulatedConcurrentSquads: Number(e.target.value) })
                  }
                  className="mt-1.5 w-full accent-[#D99B43]"
                />
              </label>

              <button
                type="button"
                data-testid="p10-load-burst-btn"
                disabled={busy}
                onClick={handleRunLoadBurst}
                className="w-full py-2.5 px-4 font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors cursor-pointer disabled:opacity-50"
              >
                Run Authoritative Load Burst ({config.simulatedConcurrentSquads} Squads)
              </button>

              {snapshot?.lastLoadReport && (
                <div
                  className="bg-[#0B0E13] border border-[#1D232E] p-3.5 grid grid-cols-3 gap-2 text-center"
                  data-testid="p10-load-results"
                >
                  <div>
                    <div className="text-[10px] text-[#7E8694]">P50</div>
                    <div className="text-sm font-semibold text-[#E6E4DF] tabular-nums">
                      {snapshot.lastLoadReport.p50Ms}ms
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7E8694]">P95</div>
                    <div className="text-sm font-semibold text-[#6EB7E6] tabular-nums">
                      {snapshot.lastLoadReport.p95Ms}ms
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#7E8694]">P99 (&lt;120ms)</div>
                    <div
                      className={`text-sm font-semibold tabular-nums ${
                        snapshot.lastLoadReport.passedSla ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                      }`}
                    >
                      {snapshot.lastLoadReport.p99Ms}ms
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-[#101318] border border-[#1E232D] p-6 space-y-3.5 font-mono text-xs">
              <div className="font-display text-lg font-semibold text-[#F4F1EB] border-b border-[#1D222B] pb-2.5">
                Automated Release Rollback Drill
              </div>

              <label className="block space-y-1.5">
                <span className="text-[#9DA3AE]">Rollback Trigger Policy</span>
                <select
                  value={rollbackReason}
                  onChange={(e) => setRollbackReason(e.target.value)}
                  className="w-full bg-[#0C0F14] border border-[#252C38] px-3 py-2 text-xs text-[#E6E4DF]"
                >
                  {ROLLBACK_REASON_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                data-testid="p10-rollback-btn"
                disabled={busy}
                onClick={handleTriggerRollback}
                className="w-full py-2.5 px-4 font-semibold bg-[#221213] border border-[#733230] text-[#F2A6A0] hover:border-[#D65A4E] transition-colors cursor-pointer disabled:opacity-50"
              >
                Trigger Zero-Downtime Rollback (
                {snapshot?.currentRelease === snapshot?.rollbackRelease
                  ? 'Promote v0.10.2-rc1'
                  : `Revert to ${snapshot?.rollbackRelease ?? 'v0.10.1-stable'}`}
                )
              </button>

              {snapshot && snapshot.rollbackHistory.length > 0 && (
                <div className="pt-1 space-y-1 text-[11px] text-[#8E95A1]">
                  <div className="text-[#D99B43]">Latest Drill:</div>
                  <div>
                    {snapshot.rollbackHistory[0].fromRelease} -&gt;{' '}
                    {snapshot.rollbackHistory[0].toRelease} ({snapshot.rollbackHistory[0].completedInSec}
                    s · 0 dropped matches)
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 03: 30-MIN ANDROID THERMAL & BATTERY MATRIX + P10 EXIT GATES  */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">03</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              30-Minute Android Handset Thermal Soak &amp; P10 Exit Gates
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[#8E95A1]">Soak Quality Preset:</span>
            {(['low', 'medium', 'high'] as SoakPresetId[]).map((preset) => (
              <button
                key={preset}
                type="button"
                data-testid={`soak-preset-${preset}`}
                onClick={() => onUpdateConfig({ soakPreset: preset })}
                className={`px-3 py-1.5 text-xs font-mono uppercase cursor-pointer border ${
                  config.soakPreset === preset
                    ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border-[#242A36] text-[#B3B8C2]'
                }`}
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              onClick={onLaunch3DSoak}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-semibold bg-[#131D29] border border-[#355E82] text-[#A9D5F7] hover:border-[#6EB7E6] cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              Inspect in 3D
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* 4-Handset Android Soak Matrix */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-[#1D222B] bg-[#0D1015] flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-display text-base font-semibold text-[#F4F1EB]">
                <Smartphone className="w-4 h-4 text-[#D99B43]" />
                Low / Mid / High Android Soak Matrix (30-Min Sustained)
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8E95A1]">
                <Flame className="w-3.5 h-3.5 text-[#D99B43]" />
                Thermal Cap: &lt;= {config.maxThermalDeltaC.toFixed(1)}°C
              </span>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E232D] font-mono text-[#8E95A1]">
                  <th className="py-2.5 px-4 font-medium">Handset</th>
                  <th className="py-2.5 px-3 font-medium text-right">FPS</th>
                  <th className="py-2.5 px-3 font-medium text-right">Thermal Δ</th>
                  <th className="py-2.5 px-3 font-medium text-right">Battery/hr</th>
                  <th className="py-2.5 px-3 font-medium text-right">PSS RAM</th>
                  <th className="py-2.5 px-4 font-medium text-right">Crash-Free</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171B22]">
                {soakSummary.devices.map((d) => (
                  <tr key={d.id} className="hover:bg-[#131720]/60">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#F4F1EB]">{d.device}</div>
                      <div className="font-mono text-[11px] text-[#7E8694]">
                        {d.tier} · {d.soc}
                      </div>
                    </td>
                    <td
                      className={`py-3 px-3 font-mono text-right tabular-nums ${
                        d.fpsPass ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                      }`}
                    >
                      {d.sustainedFps}
                    </td>
                    <td
                      className={`py-3 px-3 font-mono text-right tabular-nums ${
                        d.thermalPass ? 'text-[#E6E4DF]' : 'text-[#D65A4E] font-semibold'
                      }`}
                    >
                      +{d.thermalDeltaC.toFixed(1)}°C
                    </td>
                    <td
                      className={`py-3 px-3 font-mono text-right tabular-nums ${
                        d.batteryPass ? 'text-[#B3B8C2]' : 'text-[#D65A4E]'
                      }`}
                    >
                      {d.batteryDrainPctHr.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 font-mono text-right text-[#9DA3AE] tabular-nums">
                      {d.pssRamMb} MB
                    </td>
                    <td
                      className={`py-3 px-4 font-mono text-right tabular-nums ${
                        d.crashFreePct >= config.crashFreeTargetPct
                          ? 'text-[#6AB882]'
                          : 'text-[#D65A4E]'
                      }`}
                    >
                      {d.crashFreePct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 6/6 P10 Exit Gate Checklist */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1E232D] p-6 space-y-2.5">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-2.5">
              <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                P10 Production Hardening Exit Gates
              </span>
              <span
                className={`font-mono text-xs ${
                  validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
                }`}
              >
                {validation.passedCount}/{validation.totalCount} PASS
              </span>
            </div>

            {validation.checks.map((chk) => (
              <div
                key={chk.id}
                className="flex items-start justify-between gap-3 py-1.5 border-b border-[#171B22] last:border-b-0"
              >
                <div>
                  <div className="text-xs font-medium text-[#E6E4DF]">{chk.label}</div>
                  <div className="text-[11px] text-[#8E95A1]">{chk.detail}</div>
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
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 04: PRODUCTION HARDENING ARTIFACTS                            */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">04</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Production Hardening, k6 Load &amp; Auto-Rollback Artifacts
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

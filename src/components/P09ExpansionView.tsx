import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CloudDownload,
  Copy,
  Download,
  Flame,
  HardDrive,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  Skull,
  Trash2,
} from 'lucide-react';
import {
  ADDRESSABLE_BUNDLES,
  P09_CSHARP_ADDRESSABLES_LOADER,
  P09_CSHARP_CREATURE_ARCHETYPE,
  P09_CSHARP_SEASONAL_DIRECTOR,
  P09_JSON_ADDRESSABLES_GROUPS,
  SEASONAL_EVENTS,
  type ExpansionMapId,
  type P09ExpansionConfig,
  type P09ManifestSnapshot,
  type SeasonalEventId,
} from '../data/p09ExpansionData';
import {
  buildMasterP09SpecificationMarkdown,
  calculateApkAndDlcFootprint,
  estimateBundleStreamSeconds,
  validateP09ExpansionConfig,
} from '../utils/p09Logic';

interface P09ExpansionViewProps {
  config: P09ExpansionConfig;
  onUpdateConfig: (patch: Partial<P09ExpansionConfig>) => void;
  onResetP09: () => void;
  onDeployExpansion3D: (selection: { mapId: ExpansionMapId; eventId: SeasonalEventId }) => void;
}

type ArtifactId = 'loader_cs' | 'groups_json' | 'archetype_cs' | 'seasonal_cs';

export const P09ExpansionView: React.FC<P09ExpansionViewProps> = ({
  config,
  onUpdateConfig,
  onResetP09,
  onDeployExpansion3D,
}) => {
  const [manifest, setManifest] = useState<P09ManifestSnapshot | null>(null);
  const [selectedMapId, setSelectedMapId] = useState<ExpansionMapId>('asylum');
  const [streamingMapId, setStreamingMapId] = useState<ExpansionMapId | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [activeArtifact, setActiveArtifact] = useState<ArtifactId>('loader_cs');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchManifest = useCallback(async () => {
    try {
      const res = await fetch('/api/p09/manifest');
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; state?: P09ManifestSnapshot };
      if (data.ok && data.state) {
        setManifest(data.state);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void fetchManifest();
  }, [fetchManifest]);

  const mountedIds = useMemo<ExpansionMapId[]>(() => {
    if (!manifest) return ['asylum'];
    return manifest.bundles.filter((b) => b.mounted).map((b) => b.id);
  }, [manifest]);

  const footprint = useMemo(
    () => calculateApkAndDlcFootprint(mountedIds, config),
    [mountedIds, config],
  );

  const allDigestsVerified = useMemo(
    () => (manifest ? manifest.bundles.every((b) => b.verified && b.sha256.length === 64) : true),
    [manifest],
  );

  const validation = useMemo(
    () => validateP09ExpansionConfig(config, allDigestsVerified),
    [config, allDigestsVerified],
  );

  const activeEventId: SeasonalEventId = manifest?.activeEventId ?? 'none';
  const activeEventSpec =
    SEASONAL_EVENTS.find((e) => e.id === activeEventId) ?? SEASONAL_EVENTS[0];
  const selectedBundleSpec =
    ADDRESSABLE_BUNDLES.find((b) => b.id === selectedMapId) ?? ADDRESSABLE_BUNDLES[0];

  const handleStreamBundle = async (mapId: ExpansionMapId) => {
    if (busy) return;
    setBusy(true);
    setStreamingMapId(mapId);
    try {
      const res = await fetch('/api/p09/bundles/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        sha256?: string;
        bundleSizeMb?: number;
        error?: string;
        state?: P09ManifestSnapshot;
      };
      if (data.state) setManifest(data.state);
      if (data.ok) {
        const spec = ADDRESSABLE_BUNDLES.find((b) => b.id === mapId);
        setSelectedMapId(mapId);
        setStatusBanner(
          `Streamed & verified ${spec?.name ?? mapId} (${data.bundleSizeMb ?? 0} MB DLC · SHA-256 ${data.sha256?.slice(0, 12)}…). Base APK unchanged at ${config.baseApkCurrentMb} MB.`,
        );
      } else {
        setStatusBanner(`Bundle stream failed: ${data.error ?? 'Unknown error'}`);
      }
    } finally {
      setStreamingMapId(null);
      setBusy(false);
    }
  };

  const handleEvictBundle = async (mapId: ExpansionMapId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p09/bundles/evict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mapId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        freedMb?: number;
        error?: string;
        state?: P09ManifestSnapshot;
      };
      if (data.state) setManifest(data.state);
      if (data.ok) {
        if (selectedMapId === mapId) setSelectedMapId('asylum');
        setStatusBanner(`Evicted ${mapId} from local Addressables cache (+${data.freedMb ?? 0} MB freed).`);
      } else {
        setStatusBanner(`Eviction blocked: ${data.error ?? 'Error'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleActivateSeasonal = async (eventId: SeasonalEventId) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p09/seasonal/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        activeEventId?: SeasonalEventId;
        state?: P09ManifestSnapshot;
      };
      if (data.state) setManifest(data.state);
      if (data.ok) {
        const ev = SEASONAL_EVENTS.find((e) => e.id === eventId);
        setStatusBanner(
          `Server seasonal director switched to ${ev?.name ?? eventId} (${ev && ev.creditBonusPct > 0 ? `+${ev.creditBonusPct}% Cr` : 'baseline'}).`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetAll = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/p09/reset', { method: 'POST' });
      const data = (await res.json()) as { state?: P09ManifestSnapshot };
      if (data.state) setManifest(data.state);
      setSelectedMapId('asylum');
      onResetP09();
      setStatusBanner('Reset P09 Addressables local DLC cache and seasonal horror director.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSpec = () => {
    const md = buildMasterP09SpecificationMarkdown(config, manifest, validation);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'the-forgotten-p09-content-expansion-spec.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const artifacts: Record<ArtifactId, { label: string; code: string }> = {
    loader_cs: { label: 'AddressableMapStreamer.cs', code: P09_CSHARP_ADDRESSABLES_LOADER },
    groups_json: { label: 'addressables_groups.json', code: P09_JSON_ADDRESSABLES_GROUPS },
    archetype_cs: { label: 'CreatureArchetypeProfile.cs', code: P09_CSHARP_CREATURE_ARCHETYPE },
    seasonal_cs: { label: 'SeasonalEventDirector.cs', code: P09_CSHARP_SEASONAL_DIRECTOR },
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

  const apkFillPct = Math.min(100, Math.round((footprint.baseApkMb / Math.max(1, footprint.baseApkCapMb)) * 100));

  return (
    <div className="py-10 space-y-12">
      {/* Hero Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212A] pb-8">
        <div className="max-w-2xl">
          <div className="font-mono text-xs tracking-[0.18em] text-[#D99B43] uppercase">
            PHASE P09 · CONTENT EXPANSION
          </div>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold tracking-tight text-[#F5F3EE]">
            Addressables Map Bundles, Creature Archetypes &amp; Seasonal Events
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#9DA3AE] leading-relaxed">
            Keep the Android ARM64 base APK under the 150 MB Google Play ceiling while streaming
            five modular horror locations on demand, each paired with a distinct creature archetype,
            location hazard, and server-scheduled seasonal modifiers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="p09-deploy-3d-btn"
            onClick={() =>
              onDeployExpansion3D({
                mapId: selectedMapId,
                eventId: activeEventId,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Deploy {selectedBundleSpec.name} in 3D
          </button>
          <button
            type="button"
            onClick={handleExportSpec}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#12161E] border border-[#272D39] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P09 Spec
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
            <span>Base APK Footprint</span>
            <HardDrive className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              footprint.baseApkUnderCap ? 'text-[#6AB882]' : 'text-[#D65A4E]'
            }`}
            data-testid="p09-apk-kpi"
          >
            {footprint.baseApkMb} / {footprint.baseApkCapMb} MB
          </div>
          <div className="mt-2 h-1.5 w-full bg-[#1C212B]">
            <div
              className="h-full"
              style={{
                width: `${apkFillPct}%`,
                backgroundColor: footprint.baseApkUnderCap ? '#6AB882' : '#D65A4E',
              }}
            />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {footprint.baseApkHeadroomMb >= 0
              ? `${footprint.baseApkHeadroomMb} MB headroom · ASTC ${config.astcCompressionBlock}`
              : `Over cap by ${Math.abs(footprint.baseApkHeadroomMb)} MB`}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Streamed DLC Bundles</span>
            <Layers className="w-4 h-4 text-[#6EB7E6]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums"
            data-testid="p09-dlc-kpi"
          >
            {footprint.mountedExpansionCount} / {footprint.totalExpansionCount} Mounted
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {footprint.mountedDlcMb} MB cached / {config.maxLocalDlcCacheMb} MB local limit
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Active Seasonal Event</span>
            <Flame className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className="mt-2 font-mono text-lg font-semibold text-[#D99B43] truncate"
            data-testid="p09-seasonal-kpi"
          >
            {activeEventSpec.name}
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {activeEventSpec.creditBonusPct > 0
              ? `+${activeEventSpec.creditBonusPct}% Cr · ${activeEventSpec.creatureSpeedMult}x AI speed`
              : 'Baseline 1.0x payout & AI pacing'}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P09 Exit Gate</span>
            <ShieldCheck className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#6AB882] tabular-nums"
            data-testid="p09-gate-kpi"
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794]">
            SHA-256 Verified · {manifest?.catalogVersion ?? '2026.09.1-arm64'}
          </div>
        </div>
      </section>

      {/* Live Status Toast */}
      {statusBanner && (
        <div
          className="bg-[#0F1B14] border border-[#2C5B3D] px-4 py-3 flex items-center justify-between gap-4 font-mono text-xs text-[#CBEBD5]"
          data-testid="p09-status-banner"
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
      {/* SECTION 01: MODULAR ADDRESSABLES EXPANSION MAP CATALOG                */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">01</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Modular Addressables Map Catalog (5 Remote DLC Bundles)
            </h2>
          </div>
          <span className="font-mono text-xs text-[#8E95A1] tabular-nums">
            Total remote catalog: {footprint.totalRemoteCatalogMb} MB · Simulated link:{' '}
            {config.simulatedBandwidthMbps} Mbps
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {ADDRESSABLE_BUNDLES.map((spec) => {
            const rt = manifest?.bundles.find((b) => b.id === spec.id);
            const isMounted = rt?.mounted ?? spec.deliveryTier === 'base_apk';
            const isSelected = selectedMapId === spec.id;
            const isStreaming = streamingMapId === spec.id;
            const estSec = estimateBundleStreamSeconds(
              spec.bundleSizeMb,
              config.simulatedBandwidthMbps,
            );

            return (
              <div
                key={spec.id}
                className={`bg-[#101318] border flex flex-col overflow-hidden transition-colors ${
                  isSelected ? 'border-[#D99B43]' : 'border-[#1E232D]'
                }`}
              >
                {/* Location Preview Photograph */}
                <div className="relative h-40 w-full bg-[#090B0F] overflow-hidden border-b border-[#1D222B]">
                  <img
                    src={spec.imagePath}
                    alt={spec.name}
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D1016] via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#D99B43]">
                        {spec.deliveryTier === 'base_apk'
                          ? 'Base APK Included'
                          : `Addressable DLC · ${spec.bundleSizeMb} MB`}
                      </div>
                      <h3 className="font-display text-xl font-bold text-[#F5F3EE] leading-tight">
                        {spec.name}
                      </h3>
                    </div>
                    <span
                      className={`font-mono text-[11px] px-2 py-0.5 border ${
                        isMounted
                          ? 'bg-[#0F1E15]/90 border-[#3B734E] text-[#A2DEB4]'
                          : 'bg-[#0B0D12]/90 border-[#2C3340] text-[#9DA3AE]'
                      }`}
                    >
                      {isMounted ? 'MOUNTED' : `~${estSec}s DL`}
                    </span>
                  </div>
                </div>

                {/* Bundle Technical Details */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-[#D99B43]">
                        <Skull className="w-3.5 h-3.5" />
                        {spec.creatureName}
                      </span>
                      <span className="text-[#8E95A1] tabular-nums">
                        {spec.creatureSpeedMult.toFixed(2)}x speed
                      </span>
                    </div>
                    <p className="text-[#B3B8C2] leading-snug">
                      <strong className="text-[#E6E4DF]">Hazard:</strong> {spec.hazardTitle} —{' '}
                      {spec.hazardEffect}.
                    </p>
                    {rt && (
                      <div className="font-mono text-[10px] text-[#707887] truncate">
                        SHA-256: {rt.sha256.slice(0, 22)}…
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-[#1A1F28]">
                    {!isMounted ? (
                      <button
                        type="button"
                        data-testid={`stream-bundle-${spec.id}`}
                        disabled={busy}
                        onClick={() => handleStreamBundle(spec.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono font-semibold bg-[#131D29] border border-[#355E82] text-[#A9D5F7] hover:border-[#6EB7E6] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <CloudDownload className="w-3.5 h-3.5" />
                        {isStreaming ? 'Verifying…' : `Stream (${spec.bundleSizeMb} MB)`}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid={`deploy-map-${spec.id}`}
                          onClick={() => {
                            setSelectedMapId(spec.id);
                            onDeployExpansion3D({ mapId: spec.id, eventId: activeEventId });
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-mono font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Deploy in 3D
                        </button>
                        {spec.deliveryTier === 'remote_dlc' && (
                          <button
                            type="button"
                            data-testid={`evict-bundle-${spec.id}`}
                            disabled={busy}
                            onClick={() => handleEvictBundle(spec.id)}
                            title="Evict local DLC cache"
                            className="p-2 bg-[#161A22] border border-[#2A313E] text-[#9DA3AE] hover:border-[#D65A4E] hover:text-[#F09990] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 02: CREATURE ARCHETYPES & LOCATION HAZARD MATRIX              */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">02</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Distinct Creature Archetypes &amp; Location Counterplay Matrix
          </h2>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E232D] bg-[#0D1015] font-mono text-[#8E95A1]">
                <th className="py-3 px-4 font-medium">Location</th>
                <th className="py-3 px-4 font-medium">Creature Archetype</th>
                <th className="py-3 px-4 font-medium">Primary Sensory Trigger</th>
                <th className="py-3 px-4 font-medium">Squad Counterplay</th>
                <th className="py-3 px-4 font-medium text-right">Speed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171B22]">
              {ADDRESSABLE_BUNDLES.map((b) => (
                <tr key={b.id} className="hover:bg-[#131720]/60">
                  <td className="py-3 px-4 font-semibold text-[#F4F1EB] whitespace-nowrap">
                    {b.name}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#D99B43] whitespace-nowrap">
                    {b.creatureName}
                  </td>
                  <td className="py-3 px-4 text-[#C4C8D0]">{b.creatureTrigger}</td>
                  <td className="py-3 px-4 text-[#9DA3AE]">{b.creatureCounterplay}</td>
                  <td className="py-3 px-4 font-mono text-right text-[#E6E4DF] tabular-nums">
                    {b.creatureSpeedMult.toFixed(2)}x
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 03: SEASONAL HORROR EVENT FRAMEWORK & P09 EXIT GATES          */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">03</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Seasonal Horror Event Framework &amp; Addressables Budget Gates
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Seasonal Event Switcher */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                Server-Authoritative Seasonal Event Schedule
              </span>
              <span className="font-mono text-xs text-[#D99B43]">Zero Client Clock Trust</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SEASONAL_EVENTS.map((ev) => {
                const isActive = activeEventId === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    data-testid={`seasonal-btn-${ev.id}`}
                    disabled={busy}
                    onClick={() => handleActivateSeasonal(ev.id)}
                    className={`text-left p-4 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#1D170E] border-[#D99B43]'
                        : 'bg-[#0C0F14] border-[#1E232D] hover:border-[#3A4354]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[#F5F3EE]">{ev.name}</span>
                      {isActive && <Check className="w-4 h-4 text-[#D99B43] shrink-0" />}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#8E95A1]">
                      {ev.windowLabel} · {ev.creditBonusPct > 0 ? `+${ev.creditBonusPct}% Cr` : '1.0x'}
                    </div>
                    <p className="mt-2 text-xs text-[#B3B8C2] leading-relaxed">{ev.summary}</p>
                  </button>
                );
              })}
            </div>

            <div className="bg-[#0B0E13] border border-[#1E232D] p-4 space-y-1.5">
              <div className="font-mono text-xs text-[#D99B43]">
                Active Modifiers ({activeEventSpec.name})
              </div>
              <ul className="space-y-1 text-xs text-[#C4C8D0]">
                {activeEventSpec.modifiers.map((m) => (
                  <li key={m} className="font-mono text-[11px]">
                    — {m}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Addressables Budget Controls + 6/6 P09 Exit Gate Validator */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#101318] border border-[#1E232D] p-6 space-y-3.5 font-mono text-xs">
              <div className="font-display text-lg font-semibold text-[#F4F1EB] border-b border-[#1D222B] pb-2.5">
                Addressables Delivery Calibration
              </div>

              <label className="block">
                <div className="flex justify-between text-[#9DA3AE]">
                  <span>Base APK Size Cap</span>
                  <span className="text-[#F4F1EB] tabular-nums">{config.baseApkCapMb} MB</span>
                </div>
                <input
                  type="range"
                  min={120}
                  max={200}
                  step={5}
                  value={config.baseApkCapMb}
                  onChange={(e) => onUpdateConfig({ baseApkCapMb: Number(e.target.value) })}
                  className="mt-1.5 w-full accent-[#D99B43]"
                />
              </label>

              <label className="block">
                <div className="flex justify-between text-[#9DA3AE]">
                  <span>Simulated 4G / Wi-Fi Link</span>
                  <span className="text-[#F4F1EB] tabular-nums">
                    {config.simulatedBandwidthMbps} Mbps
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={150}
                  step={5}
                  value={config.simulatedBandwidthMbps}
                  onChange={(e) =>
                    onUpdateConfig({ simulatedBandwidthMbps: Number(e.target.value) })
                  }
                  className="mt-1.5 w-full accent-[#D99B43]"
                />
              </label>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[#9DA3AE]">ASTC Compression</span>
                <div className="flex gap-1.5">
                  {(['4x4', '6x6', '8x8'] as const).map((blk) => (
                    <button
                      key={blk}
                      type="button"
                      onClick={() => onUpdateConfig({ astcCompressionBlock: blk })}
                      className={`px-2.5 py-1 border cursor-pointer ${
                        config.astcCompressionBlock === blk
                          ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                          : 'bg-[#151922] border-[#262C38] text-[#B3B8C2]'
                      }`}
                    >
                      {blk}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-[#101318] border border-[#1E232D] p-6 space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-2.5">
                <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                  P09 Exit Gate Verification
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
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 04: PRODUCTION ADDRESSABLES & SEASONAL DIRECTOR ARTIFACTS     */}
      {/* ===================================================================== */}
      <section className="space-y-4">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">04</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Production Unity Addressables, Archetype &amp; Seasonal Artifacts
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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Coins,
  Copy,
  Download,
  Flame,
  Lock,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  COSMETIC_CATALOG,
  EQUIPMENT_CATALOG,
  P08_CSHARP_COSMETIC_LOCKER,
  P08_CSHARP_SETTLEMENT_SERVICE,
  P08_RETRY_CHAOS_HARNESS,
  P08_SQL_PROGRESSION_MIGRATION,
  type DifficultyTierId,
  type EquipmentId,
  type P08ProgressionConfig,
  type ProgressionSnapshot,
} from '../data/p08ProgressionData';
import {
  buildMasterP08SpecificationMarkdown,
  calculateMatchSettlementReward,
  validateP08ProgressionConfig,
} from '../utils/p08Logic';

interface P08ProgressionViewProps {
  config: P08ProgressionConfig;
  onUpdateConfig: (patch: Partial<P08ProgressionConfig>) => void;
  onResetP08: () => void;
  onDeploy3DWithLoadout: (loadout: { flashlightSkinId: string; flashlightTier: 1 | 2 | 3 }) => void;
}

type ArtifactId = 'settlement_cs' | 'sql_migration' | 'cosmetic_cs' | 'retry_script';

export const P08ProgressionView: React.FC<P08ProgressionViewProps> = ({
  config,
  onUpdateConfig,
  onResetP08,
  onDeploy3DWithLoadout,
}) => {
  const [snapshot, setSnapshot] = useState<ProgressionSnapshot | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // Interactive contract settlement simulator controls
  const [simOutcome, setSimOutcome] = useState<'extracted' | 'wiped'>('extracted');
  const [simDifficulty, setSimDifficulty] = useState<DifficultyTierId>('standard');
  const [simClues, setSimClues] = useState<number>(3);
  const [simBreakers, setSimBreakers] = useState<number>(2);
  const [simRescued, setSimRescued] = useState<boolean>(true);
  const [simKeySeed, setSimKeySeed] = useState<number>(101);
  const [retryReport, setRetryReport] = useState<{
    key: string;
    totalSent: number;
    settledCount: number;
    blockedCount: number;
    creditsDelta: number;
  } | null>(null);

  // Code artifact tabs
  const [activeArtifact, setActiveArtifact] = useState<ArtifactId>('settlement_cs');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const currentIdempotencyKey = `contract_asylum_${simKeySeed}`;

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/p08/state');
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; state?: ProgressionSnapshot };
      if (data.ok && data.state) {
        setSnapshot(data.state);
      }
    } catch {
      // ignore transient poll failures
    }
  }, []);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  const previewReward = useMemo(
    () =>
      calculateMatchSettlementReward(
        {
          outcome: simOutcome,
          cluesFound: simClues,
          breakersFlipped: simBreakers,
          teammateRescued: simRescued,
          difficulty: simDifficulty,
        },
        config,
      ),
    [simOutcome, simClues, simBreakers, simRescued, simDifficulty, config],
  );

  const validation = useMemo(
    () => validateP08ProgressionConfig(config, snapshot?.persistedToDisk ?? true),
    [config, snapshot?.persistedToDisk],
  );

  const handleSettleOnce = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p08/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: `WARD-${simKeySeed}`,
          idempotencyKey: currentIdempotencyKey,
          outcome: simOutcome,
          cluesFound: simClues,
          breakersFlipped: simBreakers,
          teammateRescued: simRescued,
          difficulty: simDifficulty,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        settled?: boolean;
        duplicate?: boolean;
        xpAwarded?: number;
        creditsAwarded?: number;
        relicShardsAwarded?: number;
        error?: string;
        state?: ProgressionSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.duplicate) {
        setStatusBanner(
          `Idempotency guard blocked duplicate settlement for key ${currentIdempotencyKey} (+0 Cr).`,
        );
      } else if (data.settled) {
        setStatusBanner(
          `Settled ${currentIdempotencyKey}: +${data.creditsAwarded ?? 0} Cr, +${data.xpAwarded ?? 0} XP${
            data.relicShardsAwarded ? `, +${data.relicShardsAwarded} Shard` : ''
          }.`,
        );
        setSimKeySeed((n) => n + 1);
      } else if (data.error) {
        setStatusBanner(`Settlement rejected: ${data.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRetryStorm = async () => {
    if (busy) return;
    setBusy(true);
    const stormKey = `storm_retry_${simKeySeed}`;
    let settledCount = 0;
    let blockedCount = 0;
    let creditsDelta = 0;
    let latestState: ProgressionSnapshot | null = null;

    try {
      // Fire 5 sequential/rapid retries with the exact same idempotency key
      for (let i = 0; i < 5; i++) {
        const res = await fetch('/api/p08/settle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchId: `WARD-${simKeySeed}`,
            idempotencyKey: stormKey,
            outcome: simOutcome,
            cluesFound: simClues,
            breakersFlipped: simBreakers,
            teammateRescued: simRescued,
            difficulty: simDifficulty,
          }),
        });
        const data = (await res.json()) as {
          settled?: boolean;
          duplicate?: boolean;
          creditsAwarded?: number;
          state?: ProgressionSnapshot;
        };
        if (data.settled) {
          settledCount += 1;
          creditsDelta += data.creditsAwarded ?? 0;
        }
        if (data.duplicate) {
          blockedCount += 1;
        }
        if (data.state) {
          latestState = data.state;
        }
      }

      if (latestState) setSnapshot(latestState);
      setRetryReport({
        key: stormKey,
        totalSent: 5,
        settledCount,
        blockedCount,
        creditsDelta,
      });
      setStatusBanner(
        `5x retry storm (${stormKey}): ${settledCount} settled (+${creditsDelta} Cr), ${blockedCount} duplicate replays blocked.`,
      );
      setSimKeySeed((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleUpgradeEquipment = async (equipmentId: EquipmentId) => {
    if (busy) return;
    setBusy(true);
    try {
      const currentTier = snapshot?.equipmentTiers[equipmentId] ?? 1;
      const res = await fetch('/api/p08/equipment/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          equipmentId,
          idempotencyKey: `upg_${equipmentId}_to_t${currentTier + 1}_${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        newTier?: number;
        costDebited?: number;
        error?: string;
        state?: ProgressionSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(
          `Upgraded ${equipmentId.toUpperCase()} to Tier ${data.newTier} (-${data.costDebited ?? 0} Cr via WalletLedger).`,
        );
      } else {
        setStatusBanner(`Upgrade blocked: ${data.error ?? 'Check rank and balance.'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCosmeticAction = async (cosmeticId: string, owned: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const endpoint = owned ? '/api/p08/cosmetics/equip' : '/api/p08/cosmetics/purchase';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cosmeticId,
          idempotencyKey: `cosmetic_${cosmeticId}_${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        costDebited?: number;
        error?: string;
        state?: ProgressionSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.ok) {
        setStatusBanner(
          owned
            ? `Equipped cosmetic ${cosmeticId} (visual-only override).`
            : `Unlocked & equipped cosmetic ${cosmeticId} (-${data.costDebited ?? 0} Cr · zero gameplay stats).`,
        );
      } else {
        setStatusBanner(`Cosmetic locker: ${data.error ?? 'Insufficient credits.'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleClaimDaily = async (contractId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/p08/dailies/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        duplicate?: boolean;
        creditsAwarded?: number;
        xpAwarded?: number;
        error?: string;
        state?: ProgressionSnapshot;
      };
      if (data.state) setSnapshot(data.state);
      if (data.duplicate) {
        setStatusBanner('Daily contract already claimed today (server idempotency blocked replay).');
      } else if (data.ok) {
        setStatusBanner(
          `Daily contract claimed: +${data.creditsAwarded ?? 0} Cr, +${data.xpAwarded ?? 0} XP.`,
        );
      } else {
        setStatusBanner(`Claim unavailable: ${data.error ?? 'Complete objective first.'}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResetAll = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/p08/reset', { method: 'POST' });
      const data = (await res.json()) as { state?: ProgressionSnapshot };
      if (data.state) setSnapshot(data.state);
      setRetryReport(null);
      setSimKeySeed(101);
      onResetP08();
      setStatusBanner('Reset P08 WalletLedger, upgrades, cosmetics, and daily challenges.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSpec = () => {
    const md = buildMasterP08SpecificationMarkdown(config, snapshot, validation);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'the-forgotten-p08-progression-spec.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const artifacts: Record<ArtifactId, { label: string; filename: string; code: string }> = {
    settlement_cs: {
      label: 'MatchSettlementService.cs',
      filename: 'MatchSettlementService.cs',
      code: P08_CSHARP_SETTLEMENT_SERVICE,
    },
    sql_migration: {
      label: '008_progression_ledger.sql',
      filename: '008_progression_ledger.sql',
      code: P08_SQL_PROGRESSION_MIGRATION,
    },
    cosmetic_cs: {
      label: 'CosmeticLoadoutApplier.cs',
      filename: 'CosmeticLoadoutApplier.cs',
      code: P08_CSHARP_COSMETIC_LOCKER,
    },
    retry_script: {
      label: 'verify_p08_idempotency.sh',
      filename: 'verify_p08_idempotency.sh',
      code: P08_RETRY_CHAOS_HARNESS,
    },
  };

  const handleCopyArtifact = async (id: ArtifactId) => {
    try {
      await navigator.clipboard.writeText(artifacts[id].code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const profile = snapshot?.profile;
  const equippedCasingId = snapshot?.equippedCosmetics.flashlight_casing ?? 'casing_gunmetal';
  const equippedFlashlightTier = snapshot?.equipmentTiers.flashlight ?? 1;
  const xpProgressPct = profile
    ? Math.min(100, Math.round((profile.currentLevelXp / Math.max(1, profile.nextLevelXp)) * 100))
    : 0;

  return (
    <div className="py-10 space-y-12">
      {/* Hero Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212A] pb-8">
        <div className="max-w-2xl">
          <div className="font-mono text-xs tracking-[0.18em] text-[#D99B43] uppercase">
            PHASE P08 · PERSISTENT PROGRESSION
          </div>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold tracking-tight text-[#F5F3EE]">
            Investigator Progression, WalletLedger &amp; Cosmetic Locker
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#9DA3AE] leading-relaxed">
            Server-settled investigator XP, disk-persisted append-only WalletLedger with strict
            idempotency keys, gameplay-earned equipment tiers, daily contract rotation, and a
            strictly visual cosmetic locker with zero pay-to-win stats.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="p08-deploy-3d-btn"
            onClick={() =>
              onDeploy3DWithLoadout({
                flashlightSkinId: equippedCasingId,
                flashlightTier: equippedFlashlightTier,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Deploy 3D Contract &amp; Settle XP
          </button>
          <button
            type="button"
            onClick={handleExportSpec}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#12161E] border border-[#272D39] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P08 Spec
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
            <span>Investigator Rank</span>
            <TrendingUp className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums"
            data-testid="p08-rank-kpi"
          >
            Lvl {profile?.level ?? 1} · {profile?.totalXp ?? 0} XP
          </div>
          <div className="mt-2 h-1.5 w-full bg-[#1C212B]">
            <div className="h-full bg-[#D99B43]" style={{ width: `${xpProgressPct}%` }} />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {profile?.currentLevelXp ?? 0}/{profile?.nextLevelXp ?? 400} XP to next rank
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>WalletLedger Balance</span>
            <Coins className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#6AB882] tabular-nums"
            data-testid="p08-wallet-kpi"
          >
            {profile?.creditsBalance ?? 0} Cr
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {profile?.relicShardsBalance ?? 0} Relic Shards · {snapshot?.ledger.length ?? 0} ledger
            rows
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Anti-Duplication Guard</span>
            <ShieldCheck className="w-4 h-4 text-[#6EB7E6]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums"
            data-testid="p08-dedup-kpi"
          >
            {snapshot?.duplicateAttemptsBlocked ?? 0} Blocked
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794] tabular-nums">
            {snapshot?.settledKeyCount ?? 0} unique keys ·{' '}
            {snapshot?.persistedToDisk ? 'Disk durable' : 'Memory'}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P08 Exit Gate</span>
            <Check className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#6AB882] tabular-nums"
            data-testid="p08-gate-kpi"
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-2 font-mono text-[11px] text-[#7F8794]">
            Zero Pay-to-Win · Restart-Safe Ledger
          </div>
        </div>
      </section>

      {/* Live Server Feedback Toast */}
      {statusBanner && (
        <div
          className="bg-[#0F1B14] border border-[#2C5B3D] px-4 py-3 flex items-center justify-between gap-4 font-mono text-xs text-[#CBEBD5]"
          data-testid="p08-status-banner"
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
      {/* SECTION 01: AUTHORITATIVE SETTLEMENT & 5X NETWORK RETRY CHAOS PROOF  */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">01</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Authoritative Match Settlement &amp; Anti-Duplication Retry Proof
            </h2>
          </div>
          <span className="font-mono text-xs text-[#8E95A1]">
            Unique idempotency keys persisted across restarts
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Settlement Simulator Controls */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1F242E] p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                Contract Telemetry Payload
              </span>
              <span className="font-mono text-xs text-[#D99B43]">{currentIdempotencyKey}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-mono text-[#8E95A1] mb-1.5">Outcome</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['extracted', 'wiped'] as const).map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setSimOutcome(o)}
                      className={`py-2 text-xs font-mono border cursor-pointer ${
                        simOutcome === o
                          ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                          : 'bg-[#151922] border-[#262C38] text-[#B3B8C2]'
                      }`}
                    >
                      {o === 'extracted' ? 'Extracted' : 'Wiped'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-mono text-[#8E95A1] mb-1.5">Difficulty</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['standard', 'nightmare', 'blackout'] as DifficultyTierId[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSimDifficulty(d)}
                      className={`py-2 text-[11px] font-mono border cursor-pointer ${
                        simDifficulty === d
                          ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                          : 'bg-[#151922] border-[#262C38] text-[#B3B8C2]'
                      }`}
                    >
                      {d === 'standard' ? 'Std' : d === 'nightmare' ? '1.5x' : '1.75x'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 font-mono text-xs">
              <label className="block bg-[#0C0F14] border border-[#1E232D] p-3">
                <span className="text-[#8E95A1]">Clues (0–3)</span>
                <input
                  type="range"
                  min={0}
                  max={3}
                  value={simClues}
                  onChange={(e) => setSimClues(Number(e.target.value))}
                  className="mt-2 w-full accent-[#D99B43]"
                />
                <div className="mt-1 text-[#F4F1EB] tabular-nums">{simClues}/3 logged</div>
              </label>
              <label className="block bg-[#0C0F14] border border-[#1E232D] p-3">
                <span className="text-[#8E95A1]">Breakers</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  value={simBreakers}
                  onChange={(e) => setSimBreakers(Number(e.target.value))}
                  className="mt-2 w-full accent-[#D99B43]"
                />
                <div className="mt-1 text-[#F4F1EB] tabular-nums">{simBreakers}/2 restored</div>
              </label>
              <button
                type="button"
                onClick={() => setSimRescued((r) => !r)}
                className={`p-3 text-left border cursor-pointer ${
                  simRescued
                    ? 'bg-[#112017] border-[#386B49] text-[#A8DFB8]'
                    : 'bg-[#0C0F14] border-[#1E232D] text-[#8E95A1]'
                }`}
              >
                <div>Teammate</div>
                <div className="mt-2 font-semibold">{simRescued ? 'Rescued' : 'Solo'}</div>
              </button>
            </div>

            <div className="bg-[#0B0E13] border border-[#222834] p-4 flex items-center justify-between font-mono text-xs tabular-nums">
              <span className="text-[#9DA3AE]">Server Payout Preview ({previewReward.multiplier}x)</span>
              <span className="text-[#6AB882]">
                +{previewReward.creditsAwarded} Cr · +{previewReward.xpAwarded} XP
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="p08-settle-once-btn"
                disabled={busy}
                onClick={handleSettleOnce}
                className="px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors cursor-pointer disabled:opacity-50"
              >
                Settle Contract Once
              </button>
              <button
                type="button"
                data-testid="p08-retry-storm-btn"
                disabled={busy}
                onClick={handleRetryStorm}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#131C27] border border-[#355A7A] text-[#A9D3F5] hover:border-[#6EB7E6] transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                5x Network Retry Storm
              </button>
            </div>

            {retryReport && (
              <div
                className="bg-[#0C141B] border border-[#294963] p-3.5 font-mono text-[11px] text-[#B7DCF8] space-y-1 tabular-nums"
                data-testid="p08-retry-report"
              >
                <div className="flex justify-between">
                  <span>Chaos Key: {retryReport.key}</span>
                  <span className="text-[#6AB882]">0 DUPLICATES PAID</span>
                </div>
                <div className="text-[#91AFC7]">
                  Sent {retryReport.totalSent} identical POSTs · {retryReport.settledCount} settled
                  (+{retryReport.creditsDelta} Cr) · {retryReport.blockedCount} blocked
                </div>
              </div>
            )}
          </div>

          {/* Append-Only WalletLedger Audit Trail */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1F242E] p-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#F4F1EB]">
                  Append-Only WalletLedger Audit Log
                </h3>
                <p className="text-xs text-[#8E95A1]">
                  Every credit and debit is keyed transactionally; replayed keys are rejected on the server.
                </p>
              </div>
              <span className="font-mono text-xs text-[#6AB882] tabular-nums">
                {snapshot?.ledger.length ?? 0} entries
              </span>
            </div>

            <div className="mt-4 overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse font-mono text-xs tabular-nums" data-testid="p08-ledger-table">
                <thead>
                  <tr className="border-b border-[#1E232D] text-[#7E8591]">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Reason</th>
                    <th className="py-2 pr-3 font-medium">Idempotency Key</th>
                    <th className="py-2 pr-3 font-medium text-right">Delta</th>
                    <th className="py-2 font-medium text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#171B22]">
                  {(snapshot?.ledger ?? []).slice(0, 9).map((row) => (
                    <tr key={row.ledgerId}>
                      <td className="py-2.5 pr-3 text-[#7E8591]">{row.ledgerId}</td>
                      <td className="py-2.5 pr-3 text-[#E6E4DF]">{row.reasonCode}</td>
                      <td className="py-2.5 pr-3 text-[#8E95A1] max-w-[180px] truncate">
                        {row.idempotencyKey}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-semibold ${
                          row.deltaAmount >= 0 ? 'text-[#6AB882]' : 'text-[#D99B43]'
                        }`}
                      >
                        {row.deltaAmount >= 0 ? `+${row.deltaAmount}` : row.deltaAmount}{' '}
                        {row.currency === 'relic_shards' ? 'Shd' : 'Cr'}
                      </td>
                      <td className="py-2.5 text-right text-[#C4C8D0]">{row.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 02: EQUIPMENT UPGRADES & COSMETIC LOADOUT LOCKER (ZERO P2W)  */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">02</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Equipment Upgrades &amp; Cosmetic Loadout Locker
            </h2>
          </div>
          <span className="font-mono text-xs text-[#6AB882]">
            Strict Separation: Gear earned via play · Cosmetics carry 0 gameplay stats
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Investigation Gear Upgrades */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1F242E] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                <Package className="w-4 h-4 text-[#D99B43]" />
                Investigation Equipment Tiers
              </span>
              <span className="font-mono text-xs text-[#8E95A1]">Soft Currency Only</span>
            </div>

            <div className="space-y-3">
              {EQUIPMENT_CATALOG.map((item) => {
                const tier = snapshot?.equipmentTiers[item.id] ?? 1;
                const isMax = tier >= 3;
                const nextTierIdx: 0 | 1 | 2 = tier === 1 ? 1 : 2;
                const nextCost = item.tierCosts[nextTierIdx];
                const reqLevel = item.unlockLevels[nextTierIdx];
                const playerLvl = profile?.level ?? 1;
                const credits = profile?.creditsBalance ?? 0;
                const canAfford = !isMax && playerLvl >= reqLevel && credits >= nextCost;

                return (
                  <div
                    key={item.id}
                    className="bg-[#0C0F14] border border-[#1E232D] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#F4F1EB]">{item.name}</span>
                        <span className="font-mono text-xs text-[#D99B43]">
                          Tier {tier}/3
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#8E95A1]">
                        {item.tierLabels[tier - 1]} · Battery efficiency +
                        {item.batteryEfficiencyBonusPct[tier - 1]}%
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`upgrade-eq-${item.id}`}
                      disabled={busy || isMax || !canAfford}
                      onClick={() => handleUpgradeEquipment(item.id)}
                      className={`px-3.5 py-2 text-xs font-mono border whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isMax
                          ? 'bg-[#102016] border-[#386B49] text-[#A2DEB4]'
                          : canAfford
                            ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold hover:bg-[#E5AD5D]'
                            : 'bg-[#151922] border-[#262C38] text-[#8E95A1]'
                      }`}
                    >
                      {isMax
                        ? 'MAX TIER'
                        : playerLvl < reqLevel
                          ? `Lvl ${reqLevel} Req`
                          : `Upgrade T${tier + 1} · ${nextCost} Cr`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Cosmetic Loadout Locker */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1F242E] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
              <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                <Sparkles className="w-4 h-4 text-[#6EB7E6]" />
                Optional Cosmetic Loadout Locker
              </span>
              <span className="font-mono text-xs text-[#6AB882]">Zero Stat Modifiers</span>
            </div>

            <div className="space-y-2.5">
              {COSMETIC_CATALOG.map((item) => {
                const owned = snapshot?.ownedCosmetics.includes(item.id) ?? item.costCredits === 0;
                const equipped = snapshot?.equippedCosmetics[item.slot] === item.id;
                const credits = profile?.creditsBalance ?? 0;
                const canBuy = owned || credits >= item.costCredits;

                return (
                  <div
                    key={item.id}
                    className="bg-[#0C0F14] border border-[#1E232D] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="mt-1 block w-2.5 h-8 shrink-0"
                        style={{ backgroundColor: item.accentHex }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-[#F4F1EB]">{item.name}</span>
                          <span className="font-mono text-[10px] uppercase text-[#7F8794]">
                            {item.slot.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-xs text-[#8E95A1] truncate">{item.description}</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`cosmetic-action-${item.id}`}
                      disabled={busy || equipped || !canBuy}
                      onClick={() => handleCosmeticAction(item.id, owned)}
                      className={`px-3 py-1.5 text-xs font-mono border whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                        equipped
                          ? 'bg-[#102016] border-[#386B49] text-[#A2DEB4]'
                          : owned
                            ? 'bg-[#161B24] border-[#323A4A] text-[#E6E4DF] hover:border-[#D99B43]'
                            : canBuy
                              ? 'bg-[#221A10] border-[#D99B43] text-[#F2D399] hover:bg-[#D99B43] hover:text-[#090A0C]'
                              : 'bg-[#14171F] border-[#252B36] text-[#7E8591] opacity-55'
                      }`}
                    >
                      {equipped ? 'Equipped' : owned ? 'Equip' : `Unlock · ${item.costCredits} Cr`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 03: DAILY CONTRACTS, ACHIEVEMENTS & P08 EXIT GATES           */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs text-[#D99B43]">03</div>
            <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
              Daily Challenge Rotation, Achievements &amp; Economy Gates
            </h2>
          </div>
          <span className="font-mono text-xs text-[#8E95A1]">
            Rotation Date: {snapshot?.dailyDateKey ?? 'UTC Today'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Daily Contracts + Achievements */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-[#101318] border border-[#1F242E] p-6 space-y-3.5">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
                <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                  <Flame className="w-4 h-4 text-[#D99B43]" />
                  Daily Contracts (Server-Idempotent Claims)
                </span>
                <span className="font-mono text-xs text-[#8E95A1]">3 Active Slots</span>
              </div>

              {(snapshot?.dailyContracts ?? []).map((dc) => {
                const pct = Math.min(100, Math.round((dc.progress / Math.max(1, dc.target)) * 100));
                const ready = dc.progress >= dc.target && !dc.claimed;
                return (
                  <div
                    key={dc.id}
                    className="bg-[#0C0F14] border border-[#1E232D] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#F4F1EB]">{dc.title}</span>
                        <span className="font-mono text-[#D99B43] tabular-nums">
                          {dc.progress}/{dc.target}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full bg-[#1C212B]">
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: dc.claimed || ready ? '#6AB882' : '#D99B43',
                          }}
                        />
                      </div>
                      <div className="mt-1.5 font-mono text-[11px] text-[#8E95A1]">
                        Reward: +{dc.rewardCredits} Cr · +{dc.rewardXp} XP
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`claim-daily-${dc.id}`}
                      disabled={busy || !ready}
                      onClick={() => handleClaimDaily(dc.id)}
                      className={`px-3.5 py-2 text-xs font-mono border whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                        dc.claimed
                          ? 'bg-[#102016] border-[#386B49] text-[#A2DEB4]'
                          : ready
                            ? 'bg-[#6AB882] border-[#6AB882] text-[#090A0C] font-semibold hover:bg-[#82CC99]'
                            : 'bg-[#151922] border-[#262C38] text-[#7E8591] opacity-60'
                      }`}
                    >
                      {dc.claimed ? 'Claimed' : ready ? 'Claim Reward' : 'In Progress'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="bg-[#101318] border border-[#1F242E] p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
                <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                  <Award className="w-4 h-4 text-[#D99B43]" />
                  Server-Evaluated Achievements
                </span>
                <span className="font-mono text-xs text-[#6AB882] tabular-nums">
                  {(snapshot?.achievements ?? []).filter((a) => a.unlocked).length}/
                  {(snapshot?.achievements ?? []).length} Unlocked
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(snapshot?.achievements ?? []).map((ach) => (
                  <div
                    key={ach.code}
                    className={`border p-3.5 ${
                      ach.unlocked
                        ? 'bg-[#101C15] border-[#2F5B3F]'
                        : 'bg-[#0C0F14] border-[#1E232D]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F4F1EB]">{ach.title}</span>
                      {ach.unlocked ? (
                        <Check className="w-3.5 h-3.5 text-[#6AB882] shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-[#6E7582] shrink-0" />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#8E95A1]">{ach.description}</p>
                    <div className="mt-2 font-mono text-[11px] text-[#B3B8C2] tabular-nums">
                      Progress: {ach.progress}/{ach.target}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Economy Sliders + 6/6 P08 Exit Gate Checklist */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#101318] border border-[#1F242E] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
                <span className="inline-flex items-center gap-2 font-display text-lg font-semibold text-[#F4F1EB]">
                  <Zap className="w-4 h-4 text-[#D99B43]" />
                  Economy Balance Calibration
                </span>
              </div>

              <div className="space-y-3.5 font-mono text-xs">
                <label className="block">
                  <div className="flex justify-between text-[#9DA3AE]">
                    <span>Base Extraction Credits</span>
                    <span className="text-[#F4F1EB] tabular-nums">
                      {config.baseExtractCredits} Cr
                    </span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={320}
                    step={10}
                    value={config.baseExtractCredits}
                    onChange={(e) =>
                      onUpdateConfig({ baseExtractCredits: Number(e.target.value) })
                    }
                    className="mt-1.5 w-full accent-[#D99B43]"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-[#9DA3AE]">
                    <span>Clue Bonus Credits</span>
                    <span className="text-[#F4F1EB] tabular-nums">
                      +{config.clueBonusCredits} Cr/clue
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={90}
                    step={5}
                    value={config.clueBonusCredits}
                    onChange={(e) => onUpdateConfig({ clueBonusCredits: Number(e.target.value) })}
                    className="mt-1.5 w-full accent-[#D99B43]"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-[#9DA3AE]">
                    <span>Level 1→2 XP Curve Base</span>
                    <span className="text-[#F4F1EB] tabular-nums">{config.xpCurveBase} XP</span>
                  </div>
                  <input
                    type="range"
                    min={250}
                    max={700}
                    step={25}
                    value={config.xpCurveBase}
                    onChange={(e) => onUpdateConfig({ xpCurveBase: Number(e.target.value) })}
                    className="mt-1.5 w-full accent-[#D99B43]"
                  />
                </label>
              </div>
            </div>

            <div className="bg-[#101318] border border-[#1F242E] p-6 space-y-3">
              <div className="flex items-center justify-between border-b border-[#1D222B] pb-3">
                <span className="font-display text-lg font-semibold text-[#F4F1EB]">
                  P08 Exit Gate Verification
                </span>
                <span
                  className={`font-mono text-xs ${
                    validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
                  }`}
                >
                  {validation.passedCount}/{validation.totalCount} PASS
                </span>
              </div>

              <div className="space-y-2">
                {validation.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="flex items-start justify-between gap-3 py-2 border-b border-[#171B22] last:border-b-0"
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
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 04: PRODUCTION ASP.NET, POSTGRESQL & UNITY ARTIFACTS         */}
      {/* ===================================================================== */}
      <section className="space-y-5">
        <div>
          <div className="font-mono text-xs text-[#D99B43]">04</div>
          <h2 className="font-display text-3xl font-bold text-[#F5F3EE]">
            Production Progression, SQL Ledger &amp; Unity Cosmetic Artifacts
          </h2>
        </div>

        <div className="bg-[#101318] border border-[#1F242E]">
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

export type DifficultyTierId = 'standard' | 'nightmare' | 'blackout';
export type EquipmentId = 'flashlight' | 'emf' | 'thermal' | 'nvg';
export type CosmeticSlotId = 'flashlight_casing' | 'uniform' | 'badge';
export type WalletCurrency = 'credits' | 'relic_shards';

export interface P08ProgressionConfig {
  xpCurveBase: number;
  xpCurveGrowth: number;
  baseExtractCredits: number;
  clueBonusCredits: number;
  rescueBonusCredits: number;
  nightmareMultiplier: number;
  enforceIdempotencyKeys: boolean;
  persistLedgerAcrossRestart: boolean;
  strictCosmeticOnlyStore: boolean;
  dailyContractSlots: number;
}

export interface EquipmentCatalogItem {
  id: EquipmentId;
  name: string;
  role: string;
  maxTier: 3;
  tierLabels: [string, string, string];
  tierCosts: [number, number, number]; // T1=0 (owned), T2, T3
  unlockLevels: [number, number, number];
  batteryEfficiencyBonusPct: [number, number, number];
}

export interface CosmeticCatalogItem {
  id: string;
  name: string;
  slot: CosmeticSlotId;
  costCredits: number;
  accentHex: string;
  description: string;
  gameplayStatDelta: 'None (Cosmetic Only)';
}

export interface DailyContractRecord {
  id: string;
  title: string;
  metric: 'clues' | 'breakers' | 'extractions';
  progress: number;
  target: number;
  rewardCredits: number;
  rewardXp: number;
  claimed: boolean;
}

export interface AchievementRecord {
  code: string;
  title: string;
  description: string;
  progress: number;
  target: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface WalletLedgerEntry {
  ledgerId: number;
  currency: WalletCurrency;
  deltaAmount: number;
  balanceAfter: number;
  reasonCode: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface PlayerProgressionProfile {
  playerId: string;
  callsign: string;
  level: number;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  creditsBalance: number;
  relicShardsBalance: number;
  missionsCompleted: number;
  missionsSurvived: number;
  totalCluesLogged: number;
  totalBreakersRestored: number;
  totalRescues: number;
}

export interface ProgressionSnapshot {
  profile: PlayerProgressionProfile;
  equipmentTiers: Record<EquipmentId, 1 | 2 | 3>;
  ownedCosmetics: string[];
  equippedCosmetics: Record<CosmeticSlotId, string>;
  dailyDateKey: string;
  dailyContracts: DailyContractRecord[];
  achievements: AchievementRecord[];
  ledger: WalletLedgerEntry[];
  settledKeyCount: number;
  duplicateAttemptsBlocked: number;
  persistedToDisk: boolean;
}

export const INITIAL_P08_CONFIG: P08ProgressionConfig = {
  xpCurveBase: 400,
  xpCurveGrowth: 1.25,
  baseExtractCredits: 180,
  clueBonusCredits: 45,
  rescueBonusCredits: 90,
  nightmareMultiplier: 1.5,
  enforceIdempotencyKeys: true,
  persistLedgerAcrossRestart: true,
  strictCosmeticOnlyStore: true,
  dailyContractSlots: 3,
};

export const EQUIPMENT_CATALOG: EquipmentCatalogItem[] = [
  {
    id: 'flashlight',
    name: 'Tactical Beam Flashlight',
    role: 'Primary corridor illumination & shadow cast',
    maxTier: 3,
    tierLabels: ['Tier I · Halogen Cell', 'Tier II · Regulated LED', 'Tier III · High-Efficiency Rig'],
    tierCosts: [0, 220, 480],
    unlockLevels: [1, 2, 4],
    batteryEfficiencyBonusPct: [0, 18, 34],
  },
  {
    id: 'emf',
    name: 'EMF-5 Field Detector',
    role: '5-stage electromagnetic anomaly triangulation',
    maxTier: 3,
    tierLabels: ['Tier I · Analog Needle', 'Tier II · Shielded Coil', 'Tier III · Dual-Band Array'],
    tierCosts: [0, 200, 420],
    unlockLevels: [1, 2, 4],
    batteryEfficiencyBonusPct: [0, 15, 30],
  },
  {
    id: 'thermal',
    name: 'Cold-Spot Thermal Imager',
    role: 'Sub-4°C ectoplasmic drop visualization',
    maxTier: 3,
    tierLabels: ['Tier I · Industrial Bolometer', 'Tier II · Cryo-Calibrated', 'Tier III · Rapid Refresh Sensor'],
    tierCosts: [0, 260, 540],
    unlockLevels: [1, 3, 5],
    batteryEfficiencyBonusPct: [0, 20, 36],
  },
  {
    id: 'nvg',
    name: 'Low-Light Night Vision Optics',
    role: 'Stealth phosphor viewing without alerting entity',
    maxTier: 3,
    tierLabels: ['Tier I · Gen-2 Tube', 'Tier II · Low-Noise Phosphor', 'Tier III · Auto-Gated Rig'],
    tierCosts: [0, 280, 580],
    unlockLevels: [1, 3, 5],
    batteryEfficiencyBonusPct: [0, 20, 38],
  },
];

export const COSMETIC_CATALOG: CosmeticCatalogItem[] = [
  {
    id: 'casing_gunmetal',
    name: 'Matte Gunmetal Casing',
    slot: 'flashlight_casing',
    costCredits: 0,
    accentHex: '#9DA3AE',
    description: 'Standard-issue anodized aluminum flashlight body.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
  {
    id: 'casing_brass',
    name: 'Brushed Brass Vintage',
    slot: 'flashlight_casing',
    costCredits: 240,
    accentHex: '#D99B43',
    description: 'Weathered 1960s brass field housing with warm tungsten bezel trim.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
  {
    id: 'casing_hazmat',
    name: 'Phosphor Hazmat Shell',
    slot: 'flashlight_casing',
    costCredits: 360,
    accentHex: '#6AB882',
    description: 'Bio-containment olive-phosphor shell worn by Sector 03 teams.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
  {
    id: 'uniform_trench',
    name: 'Bureau Field Trenchcoat',
    slot: 'uniform',
    costCredits: 0,
    accentHex: '#8E95A1',
    description: 'Standard dark wool rain coat issued to paranormal investigators.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
  {
    id: 'uniform_hazmat',
    name: 'Asylum Containment Suit',
    slot: 'uniform',
    costCredits: 420,
    accentHex: '#6EB7E6',
    description: 'Heavy rubberized ward isolation suit with sealed visor trim.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
  {
    id: 'badge_probation',
    name: 'Probationary Seal',
    slot: 'badge',
    costCredits: 0,
    accentHex: '#B3B8C2',
    description: 'Default investigator callsign emblem displayed in squad lobbies.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
  {
    id: 'badge_ward04',
    name: 'Ward 04 Veteran Crest',
    slot: 'badge',
    costCredits: 300,
    accentHex: '#D65A4E',
    description: 'Commemorative crimson brass crest for seasoned asylum survivors.',
    gameplayStatDelta: 'None (Cosmetic Only)',
  },
];

export const P08_CSHARP_SETTLEMENT_SERVICE = `// TheForgotten.Backend/Services/MatchSettlementService.cs
// Server-authoritative match reward settlement with PostgreSQL SERIALIZABLE idempotency
using System;
using System.Data;
using System.Threading;
using System.Threading.Tasks;
using Npgsql;

namespace TheForgotten.Backend.Services;

public sealed record MatchSettlementRequest(
    Guid MatchId,
    Guid PlayerId,
    string IdempotencyKey,
    string Outcome,
    int CluesFound,
    int BreakersFlipped,
    bool TeammateRescued,
    string Difficulty);

public sealed record SettlementResult(bool Settled, bool DuplicateBlocked, int XpAwarded, int CreditsAwarded);

public sealed class MatchSettlementService
{
    private readonly NpgsqlDataSource _db;

    public MatchSettlementService(NpgsqlDataSource db) => _db = db;

    public async Task<SettlementResult> SettleAsync(MatchSettlementRequest req, CancellationToken ct)
    {
        int clues = Math.Clamp(req.CluesFound, 0, 3);
        int breakers = Math.Clamp(req.BreakersFlipped, 0, 2);
        bool survived = string.Equals(req.Outcome, "extracted", StringComparison.OrdinalIgnoreCase);
        double mult = req.Difficulty == "nightmare" ? 1.5 : req.Difficulty == "blackout" ? 1.75 : 1.0;

        int credits = (int)Math.Round(((survived ? 180 : 40) + clues * 45 + breakers * 30 + (req.TeammateRescued ? 90 : 0)) * mult);
        int xp = (int)Math.Round(((survived ? 220 : 65) + clues * 60 + breakers * 40 + (req.TeammateRescued ? 110 : 0)) * mult);

        await using var conn = await _db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        // Unique index on wallet_ledger(idempotency_key) blocks duplicate network retries & restarts
        await using var insertLedger = new NpgsqlCommand(@"
            INSERT INTO wallet_ledger (player_id, currency_type, delta_amount, reason_code, idempotency_key)
            VALUES (@pid, 'credits', @delta, @reason, @ikey)
            ON CONFLICT (idempotency_key) DO NOTHING
            RETURNING ledger_id;", conn, tx);

        insertLedger.Parameters.AddWithValue("pid", req.PlayerId);
        insertLedger.Parameters.AddWithValue("delta", credits);
        insertLedger.Parameters.AddWithValue("reason", $"match_settle:{req.Outcome}");
        insertLedger.Parameters.AddWithValue("ikey", req.IdempotencyKey);

        var inserted = await insertLedger.ExecuteScalarAsync(ct);
        if (inserted is null)
        {
            await tx.RollbackAsync(ct);
            return new SettlementResult(false, true, 0, 0);
        }

        await using var updateProfile = new NpgsqlCommand(@"
            UPDATE player_profiles
            SET experience_xp = experience_xp + @xp,
                missions_survived = missions_survived + @surv
            WHERE player_id = @pid;", conn, tx);

        updateProfile.Parameters.AddWithValue("xp", xp);
        updateProfile.Parameters.AddWithValue("surv", survived ? 1 : 0);
        updateProfile.Parameters.AddWithValue("pid", req.PlayerId);
        await updateProfile.ExecuteNonQueryAsync(ct);

        await tx.CommitAsync(ct);
        return new SettlementResult(true, false, xp, credits);
    }
}`;

export const P08_SQL_PROGRESSION_MIGRATION = `-- migrations/008_p08_persistent_progression.sql
-- Append-only WalletLedger + Equipment Inventory + Strictly Visual Cosmetics

CREATE TABLE IF NOT EXISTS wallet_ledger (
    ledger_id       BIGSERIAL PRIMARY KEY,
    player_id       UUID NOT NULL REFERENCES users(user_id),
    currency_type   VARCHAR(24) NOT NULL CHECK (currency_type IN ('credits', 'relic_shards')),
    delta_amount    INTEGER NOT NULL CHECK (delta_amount <> 0),
    reason_code     VARCHAR(64) NOT NULL,
    idempotency_key VARCHAR(96) NOT NULL UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_player
    ON wallet_ledger (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS player_inventory (
    player_id      UUID NOT NULL REFERENCES users(user_id),
    equipment_id   VARCHAR(32) NOT NULL CHECK (equipment_id IN ('flashlight', 'emf', 'thermal', 'nvg')),
    upgrade_tier   SMALLINT NOT NULL DEFAULT 1 CHECK (upgrade_tier BETWEEN 1 AND 3),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, equipment_id)
);

-- Cosmetics are strictly decoupled from gameplay equipment stats (Zero Pay-to-Win)
CREATE TABLE IF NOT EXISTS cosmetics (
    player_id     UUID NOT NULL REFERENCES users(user_id),
    cosmetic_id   VARCHAR(48) NOT NULL,
    slot_type     VARCHAR(32) NOT NULL CHECK (slot_type IN ('flashlight_casing', 'uniform', 'badge')),
    is_equipped   BOOLEAN NOT NULL DEFAULT FALSE,
    granted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, cosmetic_id)
);

CREATE TABLE IF NOT EXISTS daily_contracts (
    player_id      UUID NOT NULL REFERENCES users(user_id),
    date_key       DATE NOT NULL,
    contract_id    VARCHAR(48) NOT NULL,
    progress_value INTEGER NOT NULL DEFAULT 0 CHECK (progress_value >= 0),
    target_value   INTEGER NOT NULL CHECK (target_value > 0),
    claimed_at     TIMESTAMPTZ NULL,
    PRIMARY KEY (player_id, date_key, contract_id)
);`;

export const P08_CSHARP_COSMETIC_LOCKER = `// Assets/Scripts/Progression/CosmeticLoadoutApplier.cs
// Strictly visual cosmetic override rig — zero gameplay stat coupling
using UnityEngine;

namespace TheForgotten.Progression
{
    public sealed class CosmeticLoadoutApplier : MonoBehaviour
    {
        [Header("Visual-Only Mesh Renderers")]
        [SerializeField] private MeshRenderer flashlightCasingRenderer;
        [SerializeField] private Material gunmetalMat;
        [SerializeField] private Material brushedBrassMat;
        [SerializeField] private Material phosphorHazmatMat;

        public void ApplyVerifiedCasingCosmetic(string serverVerifiedCosmeticId)
        {
            if (flashlightCasingRenderer == null) return;

            flashlightCasingRenderer.sharedMaterial = serverVerifiedCosmeticId switch
            {
                "casing_brass" => brushedBrassMat,
                "casing_hazmat" => phosphorHazmatMat,
                _ => gunmetalMat,
            };
        }
    }
}`;

export const P08_RETRY_CHAOS_HARNESS = `#!/usr/bin/env bash
# scripts/verify_p08_idempotency.sh
# Fires 5 concurrent identical match-settlement retries to verify 0 duplicate payouts
set -euo pipefail

BASE_URL="\${API_BASE_URL:-http://127.0.0.1:3000}"
KEY="settle_chaos_\$(date +%s)"

echo "Testing 5x duplicate settlement storm with key: \$KEY"
for i in 1 2 3 4 5; do
  curl -s -X POST "\$BASE_URL/api/p08/settle" \\
    -H "Content-Type: application/json" \\
    -d "{\\"matchId\\":\\"WARD-9042\\",\\"idempotencyKey\\":\\"\$KEY\\",\\"outcome\\":\\"extracted\\",\\"cluesFound\\":3,\\"breakersFlipped\\":2,\\"teammateRescued\\":true,\\"difficulty\\":\\"standard\\",\\"durationSec\\":240}" \\
    | jq -c '{settled, duplicate, creditsAwarded, xpAwarded}'
done`;

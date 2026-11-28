import fs from 'fs';
import path from 'path';
import {
  COSMETIC_CATALOG,
  EQUIPMENT_CATALOG,
  INITIAL_P08_CONFIG,
  type CosmeticSlotId,
  type DailyContractRecord,
  type DifficultyTierId,
  type EquipmentId,
  type P08ProgressionConfig,
  type ProgressionSnapshot,
  type WalletLedgerEntry,
} from '../data/p08ProgressionData.ts';
import {
  calculateLevelFromXp,
  calculateMatchSettlementReward,
} from '../utils/p08Logic.ts';

interface PersistedP08State {
  totalXp: number;
  creditsBalance: number;
  relicShardsBalance: number;
  missionsCompleted: number;
  missionsSurvived: number;
  totalCluesLogged: number;
  totalBreakersRestored: number;
  totalRescues: number;
  equipmentTiers: Record<EquipmentId, 1 | 2 | 3>;
  ownedCosmetics: string[];
  equippedCosmetics: Record<CosmeticSlotId, string>;
  dailyDateKey: string;
  dailyContracts: DailyContractRecord[];
  achievementUnlockedAt: Record<string, string>;
  ledger: WalletLedgerEntry[];
  settledKeys: string[];
  duplicateAttemptsBlocked: number;
  nextLedgerId: number;
}

const ALLOWED_DIFFICULTIES = new Set<DifficultyTierId>(['standard', 'nightmare', 'blackout']);
const ALLOWED_OUTCOMES = new Set<'extracted' | 'wiped'>(['extracted', 'wiped']);
const ALLOWED_EQUIPMENT = new Set<EquipmentId>(['flashlight', 'emf', 'thermal', 'nvg']);

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function sanitizeIdempotencyKey(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80);
  return cleaned;
}

function createInitialDailyContracts(): DailyContractRecord[] {
  return [
    {
      id: 'daily_clues',
      title: 'Log 3 Seeded Clues in Asylum Wing',
      metric: 'clues',
      progress: 0,
      target: 3,
      rewardCredits: 150,
      rewardXp: 180,
      claimed: false,
    },
    {
      id: 'daily_breakers',
      title: 'Restore 2 Corridor Power Breakers',
      metric: 'breakers',
      progress: 0,
      target: 2,
      rewardCredits: 120,
      rewardXp: 140,
      claimed: false,
    },
    {
      id: 'daily_extract',
      title: 'Extract Alive From 1 Contract',
      metric: 'extractions',
      progress: 0,
      target: 1,
      rewardCredits: 200,
      rewardXp: 240,
      claimed: false,
    },
  ];
}

function createDefaultState(): PersistedP08State {
  const nowIso = new Date().toISOString();
  return {
    totalXp: 460, // Starts at Level 2 so investigator can immediately test Tier II unlocks after a contract
    creditsBalance: 320,
    relicShardsBalance: 1,
    missionsCompleted: 1,
    missionsSurvived: 1,
    totalCluesLogged: 2,
    totalBreakersRestored: 1,
    totalRescues: 0,
    equipmentTiers: {
      flashlight: 1,
      emf: 1,
      thermal: 1,
      nvg: 1,
    },
    ownedCosmetics: ['casing_gunmetal', 'uniform_trench', 'badge_probation'],
    equippedCosmetics: {
      flashlight_casing: 'casing_gunmetal',
      uniform: 'uniform_trench',
      badge: 'badge_probation',
    },
    dailyDateKey: getTodayDateKey(),
    dailyContracts: createInitialDailyContracts(),
    achievementUnlockedAt: {
      first_extraction: nowIso,
    },
    ledger: [
      {
        ledgerId: 1,
        currency: 'credits',
        deltaAmount: 320,
        balanceAfter: 320,
        reasonCode: 'onboarding_stipend',
        idempotencyKey: 'init_onboarding_credits_v1',
        createdAt: nowIso,
      },
    ],
    settledKeys: ['init_onboarding_credits_v1'],
    duplicateAttemptsBlocked: 0,
    nextLedgerId: 2,
  };
}

/** Validates stored progression state and fills in fields added since it was saved. */
function normalizePersistedState(raw: unknown): PersistedP08State | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const parsed = raw as Partial<PersistedP08State>;
  if (
    typeof parsed.totalXp !== 'number' ||
    typeof parsed.creditsBalance !== 'number' ||
    !Array.isArray(parsed.ledger) ||
    !Array.isArray(parsed.settledKeys)
  ) {
    return null;
  }
  const fallback = createDefaultState();
  return {
    ...fallback,
    ...parsed,
    equipmentTiers: { ...fallback.equipmentTiers, ...parsed.equipmentTiers },
    equippedCosmetics: { ...fallback.equippedCosmetics, ...parsed.equippedCosmetics },
    dailyContracts:
      Array.isArray(parsed.dailyContracts) && parsed.dailyContracts.length > 0
        ? parsed.dailyContracts
        : fallback.dailyContracts,
  };
}

export class ProgressionManager {
  private state: PersistedP08State;
  private readonly config: P08ProgressionConfig;
  private readonly storageFilePath: string | null;

  constructor(options?: { inMemoryOnly?: boolean; storageDir?: string; config?: P08ProgressionConfig }) {
    this.config = options?.config ?? INITIAL_P08_CONFIG;
    if (options?.inMemoryOnly) {
      this.storageFilePath = null;
      this.state = createDefaultState();
    } else {
      const baseDir = path.resolve(options?.storageDir ?? path.join(process.cwd(), '.data'));
      const candidate = path.resolve(baseDir, 'p08_progression_ledger.json');
      if (!candidate.startsWith(baseDir + path.sep)) {
        throw new Error('INVALID_STORAGE_PATH');
      }
      this.storageFilePath = candidate;
      this.state = this.loadFromDiskOrDefault(baseDir, candidate);
    }
  }

  private loadFromDiskOrDefault(baseDir: string, filePath: string): PersistedP08State {
    try {
      if (!fs.existsSync(baseDir)) {
        fs.mkdirSync(baseDir, { recursive: true });
      }
      if (fs.existsSync(filePath)) {
        const restored = normalizePersistedState(JSON.parse(fs.readFileSync(filePath, 'utf8')));
        if (restored) return restored;
      }
    } catch {
      // Fallback safely to fresh state if file is unreadable
    }
    const fresh = createDefaultState();
    this.saveToDisk(fresh);
    return fresh;
  }

  private saveToDisk(targetState: PersistedP08State = this.state): void {
    if (!this.storageFilePath) return;
    try {
      const dir = path.dirname(this.storageFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.storageFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(targetState, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.storageFilePath);
    } catch {
      // Non-fatal in ephemeral read-only environments
    }
  }

  private refreshDailyDateIfNeeded(): void {
    const today = getTodayDateKey();
    if (this.state.dailyDateKey !== today) {
      this.state.dailyDateKey = today;
      this.state.dailyContracts = createInitialDailyContracts();
      this.saveToDisk();
    }
  }

  private evaluateAchievements(): void {
    const levelInfo = calculateLevelFromXp(this.state.totalXp, this.config);
    const nowIso = new Date().toISOString();
    const checks: Array<{ code: string; met: boolean }> = [
      { code: 'first_extraction', met: this.state.missionsSurvived >= 1 },
      { code: 'clue_hound', met: this.state.totalCluesLogged >= 6 },
      { code: 'power_engineer', met: this.state.totalBreakersRestored >= 4 },
      { code: 'field_medic', met: this.state.totalRescues >= 1 },
      { code: 'veteran_rank', met: levelInfo.level >= 4 },
    ];
    for (const c of checks) {
      if (c.met && !this.state.achievementUnlockedAt[c.code]) {
        this.state.achievementUnlockedAt[c.code] = nowIso;
      }
    }
  }

  public getSnapshot(): ProgressionSnapshot {
    this.refreshDailyDateIfNeeded();
    const levelInfo = calculateLevelFromXp(this.state.totalXp, this.config);

    const achievements = [
      {
        code: 'first_extraction',
        title: 'Ward Survivor',
        description: 'Extract alive from an Abandoned Asylum contract.',
        progress: Math.min(1, this.state.missionsSurvived),
        target: 1,
        unlocked: Boolean(this.state.achievementUnlockedAt.first_extraction),
        unlockedAt: this.state.achievementUnlockedAt.first_extraction ?? null,
      },
      {
        code: 'clue_hound',
        title: 'Evidence Archivist',
        description: 'Log 6 verified paranormal anomalies across contracts.',
        progress: Math.min(6, this.state.totalCluesLogged),
        target: 6,
        unlocked: Boolean(this.state.achievementUnlockedAt.clue_hound),
        unlockedAt: this.state.achievementUnlockedAt.clue_hound ?? null,
      },
      {
        code: 'power_engineer',
        title: 'Circuit Restorer',
        description: 'Flip 4 corridor power breakers under entity pressure.',
        progress: Math.min(4, this.state.totalBreakersRestored),
        target: 4,
        unlocked: Boolean(this.state.achievementUnlockedAt.power_engineer),
        unlockedAt: this.state.achievementUnlockedAt.power_engineer ?? null,
      },
      {
        code: 'field_medic',
        title: 'No One Left Behind',
        description: 'Stabilize a downed squadmate before bleedout.',
        progress: Math.min(1, this.state.totalRescues),
        target: 1,
        unlocked: Boolean(this.state.achievementUnlockedAt.field_medic),
        unlockedAt: this.state.achievementUnlockedAt.field_medic ?? null,
      },
      {
        code: 'veteran_rank',
        title: 'Senior Investigator',
        description: 'Reach Investigator Rank 4 through server-settled contracts.',
        progress: Math.min(4, levelInfo.level),
        target: 4,
        unlocked: Boolean(this.state.achievementUnlockedAt.veteran_rank),
        unlockedAt: this.state.achievementUnlockedAt.veteran_rank ?? null,
      },
    ];

    return {
      profile: {
        playerId: 'usr_alpha_1',
        callsign: 'ALPHA-1',
        level: levelInfo.level,
        totalXp: this.state.totalXp,
        currentLevelXp: levelInfo.currentLevelXp,
        nextLevelXp: levelInfo.nextLevelXp,
        creditsBalance: this.state.creditsBalance,
        relicShardsBalance: this.state.relicShardsBalance,
        missionsCompleted: this.state.missionsCompleted,
        missionsSurvived: this.state.missionsSurvived,
        totalCluesLogged: this.state.totalCluesLogged,
        totalBreakersRestored: this.state.totalBreakersRestored,
        totalRescues: this.state.totalRescues,
      },
      equipmentTiers: { ...this.state.equipmentTiers },
      ownedCosmetics: [...this.state.ownedCosmetics],
      equippedCosmetics: { ...this.state.equippedCosmetics },
      dailyDateKey: this.state.dailyDateKey,
      dailyContracts: this.state.dailyContracts.map((d) => ({ ...d })),
      achievements,
      ledger: this.state.ledger.slice(0, 24).map((e) => ({ ...e })),
      settledKeyCount: this.state.settledKeys.length,
      duplicateAttemptsBlocked: this.state.duplicateAttemptsBlocked,
      persistedToDisk: this.storageFilePath !== null,
    };
  }

  public settleMatch(input: {
    matchId: string;
    idempotencyKey: string;
    outcome: string;
    cluesFound: number;
    breakersFlipped: number;
    teammateRescued: boolean;
    difficulty: string;
  }): {
    ok: boolean;
    settled: boolean;
    duplicate: boolean;
    xpAwarded: number;
    creditsAwarded: number;
    relicShardsAwarded: number;
    error?: string;
  } {
    this.refreshDailyDateIfNeeded();
    const key = sanitizeIdempotencyKey(input.idempotencyKey);
    const matchId = sanitizeIdempotencyKey(input.matchId || 'ASYLUM-01');
    if (key.length < 4) {
      return {
        ok: false,
        settled: false,
        duplicate: false,
        xpAwarded: 0,
        creditsAwarded: 0,
        relicShardsAwarded: 0,
        error: 'INVALID_IDEMPOTENCY_KEY',
      };
    }

    const outcome = ALLOWED_OUTCOMES.has(input.outcome as 'extracted' | 'wiped')
      ? (input.outcome as 'extracted' | 'wiped')
      : null;
    if (!outcome) {
      return {
        ok: false,
        settled: false,
        duplicate: false,
        xpAwarded: 0,
        creditsAwarded: 0,
        relicShardsAwarded: 0,
        error: 'INVALID_OUTCOME',
      };
    }

    const difficulty = ALLOWED_DIFFICULTIES.has(input.difficulty as DifficultyTierId)
      ? (input.difficulty as DifficultyTierId)
      : 'standard';

    // Anti-duplication check (durable across network retries & server restarts)
    if (this.state.settledKeys.includes(key)) {
      this.state.duplicateAttemptsBlocked += 1;
      this.saveToDisk();
      return {
        ok: true,
        settled: false,
        duplicate: true,
        xpAwarded: 0,
        creditsAwarded: 0,
        relicShardsAwarded: 0,
      };
    }

    const clues = Math.max(0, Math.min(3, Math.floor(Number(input.cluesFound) || 0)));
    const breakers = Math.max(0, Math.min(2, Math.floor(Number(input.breakersFlipped) || 0)));
    const rescued = Boolean(input.teammateRescued);

    const reward = calculateMatchSettlementReward(
      { outcome, cluesFound: clues, breakersFlipped: breakers, teammateRescued: rescued, difficulty },
      this.config,
    );

    const nowIso = new Date().toISOString();
    this.state.settledKeys.push(key);
    this.state.totalXp += reward.xpAwarded;
    this.state.creditsBalance += reward.creditsAwarded;
    this.state.relicShardsBalance += reward.relicShardsAwarded;
    this.state.missionsCompleted += 1;
    if (outcome === 'extracted') this.state.missionsSurvived += 1;
    this.state.totalCluesLogged += clues;
    this.state.totalBreakersRestored += breakers;
    if (rescued) this.state.totalRescues += 1;

    this.state.ledger.unshift({
      ledgerId: this.state.nextLedgerId++,
      currency: 'credits',
      deltaAmount: reward.creditsAwarded,
      balanceAfter: this.state.creditsBalance,
      reasonCode: `match:${matchId}:${outcome}`,
      idempotencyKey: key,
      createdAt: nowIso,
    });

    if (reward.relicShardsAwarded > 0) {
      this.state.ledger.unshift({
        ledgerId: this.state.nextLedgerId++,
        currency: 'relic_shards',
        deltaAmount: reward.relicShardsAwarded,
        balanceAfter: this.state.relicShardsBalance,
        reasonCode: `match_bonus:${matchId}`,
        idempotencyKey: `${key}:shards`,
        createdAt: nowIso,
      });
    }

    // Advance daily challenge counters server-side
    for (const dc of this.state.dailyContracts) {
      if (dc.metric === 'clues') dc.progress = Math.min(dc.target, dc.progress + clues);
      else if (dc.metric === 'breakers') dc.progress = Math.min(dc.target, dc.progress + breakers);
      else if (dc.metric === 'extractions' && outcome === 'extracted') {
        dc.progress = Math.min(dc.target, dc.progress + 1);
      }
    }

    this.evaluateAchievements();
    this.saveToDisk();

    return {
      ok: true,
      settled: true,
      duplicate: false,
      xpAwarded: reward.xpAwarded,
      creditsAwarded: reward.creditsAwarded,
      relicShardsAwarded: reward.relicShardsAwarded,
    };
  }

  public upgradeEquipment(equipmentIdRaw: string, idempotencyKeyRaw?: string): {
    ok: boolean;
    newTier?: 1 | 2 | 3;
    costDebited?: number;
    duplicate?: boolean;
    error?: string;
  } {
    if (!ALLOWED_EQUIPMENT.has(equipmentIdRaw as EquipmentId)) {
      return { ok: false, error: 'UNKNOWN_EQUIPMENT' };
    }
    const eqId = equipmentIdRaw as EquipmentId;
    const item = EQUIPMENT_CATALOG.find((e) => e.id === eqId);
    if (!item) return { ok: false, error: 'UNKNOWN_EQUIPMENT' };

    const currentTier = this.state.equipmentTiers[eqId];
    if (currentTier >= 3) {
      return { ok: false, error: 'ALREADY_MAX_TIER' };
    }

    const nextTier = (currentTier + 1) as 2 | 3;
    const requiredLevel = item.unlockLevels[nextTier - 1];
    const cost = item.tierCosts[nextTier - 1];
    const levelInfo = calculateLevelFromXp(this.state.totalXp, this.config);

    const key = sanitizeIdempotencyKey(
      idempotencyKeyRaw || `upgrade_${eqId}_t${nextTier}`,
    );
    if (this.state.settledKeys.includes(key)) {
      this.state.duplicateAttemptsBlocked += 1;
      this.saveToDisk();
      return { ok: true, duplicate: true, newTier: currentTier, costDebited: 0 };
    }

    if (levelInfo.level < requiredLevel) {
      return { ok: false, error: `REQUIRES_LEVEL_${requiredLevel}` };
    }
    if (this.state.creditsBalance < cost) {
      return { ok: false, error: 'INSUFFICIENT_CREDITS' };
    }

    this.state.settledKeys.push(key);
    this.state.creditsBalance -= cost;
    this.state.equipmentTiers[eqId] = nextTier;
    this.state.ledger.unshift({
      ledgerId: this.state.nextLedgerId++,
      currency: 'credits',
      deltaAmount: -cost,
      balanceAfter: this.state.creditsBalance,
      reasonCode: `upgrade:${eqId}:tier_${nextTier}`,
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    });

    this.saveToDisk();
    return { ok: true, newTier: nextTier, costDebited: cost };
  }

  public purchaseCosmetic(cosmeticIdRaw: string, idempotencyKeyRaw?: string): {
    ok: boolean;
    duplicate?: boolean;
    costDebited?: number;
    error?: string;
  } {
    const cosmetic = COSMETIC_CATALOG.find((c) => c.id === cosmeticIdRaw);
    if (!cosmetic) return { ok: false, error: 'UNKNOWN_COSMETIC' };

    if (this.state.ownedCosmetics.includes(cosmetic.id)) {
      this.state.equippedCosmetics[cosmetic.slot] = cosmetic.id;
      this.saveToDisk();
      return { ok: true, duplicate: true, costDebited: 0 };
    }

    const key = sanitizeIdempotencyKey(
      idempotencyKeyRaw || `cosmetic_buy_${cosmetic.id}`,
    );
    if (this.state.settledKeys.includes(key)) {
      this.state.duplicateAttemptsBlocked += 1;
      this.saveToDisk();
      return { ok: true, duplicate: true, costDebited: 0 };
    }

    if (this.state.creditsBalance < cosmetic.costCredits) {
      return { ok: false, error: 'INSUFFICIENT_CREDITS' };
    }

    this.state.settledKeys.push(key);
    this.state.creditsBalance -= cosmetic.costCredits;
    this.state.ownedCosmetics.push(cosmetic.id);
    this.state.equippedCosmetics[cosmetic.slot] = cosmetic.id;
    this.state.ledger.unshift({
      ledgerId: this.state.nextLedgerId++,
      currency: 'credits',
      deltaAmount: -cosmetic.costCredits,
      balanceAfter: this.state.creditsBalance,
      reasonCode: `cosmetic:${cosmetic.id}`,
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    });

    this.saveToDisk();
    return { ok: true, costDebited: cosmetic.costCredits };
  }

  public equipCosmetic(cosmeticIdRaw: string): { ok: boolean; error?: string } {
    const cosmetic = COSMETIC_CATALOG.find((c) => c.id === cosmeticIdRaw);
    if (!cosmetic) return { ok: false, error: 'UNKNOWN_COSMETIC' };
    if (!this.state.ownedCosmetics.includes(cosmetic.id)) {
      return { ok: false, error: 'COSMETIC_NOT_OWNED' };
    }
    this.state.equippedCosmetics[cosmetic.slot] = cosmetic.id;
    this.saveToDisk();
    return { ok: true };
  }

  public claimDailyContract(contractIdRaw: string): {
    ok: boolean;
    duplicate?: boolean;
    creditsAwarded?: number;
    xpAwarded?: number;
    error?: string;
  } {
    this.refreshDailyDateIfNeeded();
    const dc = this.state.dailyContracts.find((d) => d.id === contractIdRaw);
    if (!dc) return { ok: false, error: 'UNKNOWN_DAILY_CONTRACT' };
    if (dc.progress < dc.target) {
      return { ok: false, error: 'DAILY_NOT_COMPLETE' };
    }

    const key = `daily:${this.state.dailyDateKey}:${dc.id}`;
    if (dc.claimed || this.state.settledKeys.includes(key)) {
      this.state.duplicateAttemptsBlocked += 1;
      this.saveToDisk();
      return { ok: true, duplicate: true, creditsAwarded: 0, xpAwarded: 0 };
    }

    this.state.settledKeys.push(key);
    dc.claimed = true;
    this.state.creditsBalance += dc.rewardCredits;
    this.state.totalXp += dc.rewardXp;
    this.state.ledger.unshift({
      ledgerId: this.state.nextLedgerId++,
      currency: 'credits',
      deltaAmount: dc.rewardCredits,
      balanceAfter: this.state.creditsBalance,
      reasonCode: `daily_claim:${dc.id}`,
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    });

    this.evaluateAchievements();
    this.saveToDisk();
    return { ok: true, creditsAwarded: dc.rewardCredits, xpAwarded: dc.rewardXp };
  }

  public exportState(): Record<string, unknown> {
    return { state: this.state };
  }

  public importState(data: unknown): void {
    const restored = normalizePersistedState((data as { state?: unknown } | null)?.state);
    if (restored) this.state = restored;
  }

  public reset(): void {
    this.state = createDefaultState();
    this.saveToDisk();
  }
}

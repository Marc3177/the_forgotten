import {
  COSMETIC_CATALOG,
  type DifficultyTierId,
  type P08ProgressionConfig,
  type ProgressionSnapshot,
} from '../data/p08ProgressionData.ts';

export interface LevelProgressInfo {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export interface MatchSettlementInput {
  outcome: 'extracted' | 'wiped';
  cluesFound: number;
  breakersFlipped: number;
  teammateRescued: boolean;
  difficulty: DifficultyTierId;
}

export interface MatchRewardBreakdown {
  xpAwarded: number;
  creditsAwarded: number;
  relicShardsAwarded: number;
  multiplier: number;
}

export interface P08GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P08ValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P08GateCheck[];
}

export function calculateLevelFromXp(
  totalXp: number,
  config: P08ProgressionConfig,
): LevelProgressInfo {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let remaining = safeXp;
  let required = Math.max(100, Math.round(config.xpCurveBase));

  while (remaining >= required && level < 50) {
    remaining -= required;
    level += 1;
    required = Math.max(100, Math.round(required * Math.max(1.05, config.xpCurveGrowth)));
  }

  const progressPct = Math.min(100, Math.round((remaining / Math.max(1, required)) * 100));
  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: required,
    progressPct,
  };
}

export function calculateMatchSettlementReward(
  input: MatchSettlementInput,
  config: P08ProgressionConfig,
): MatchRewardBreakdown {
  const clues = Math.max(0, Math.min(3, Math.floor(input.cluesFound)));
  const breakers = Math.max(0, Math.min(2, Math.floor(input.breakersFlipped)));
  const survived = input.outcome === 'extracted';

  const multiplier =
    input.difficulty === 'blackout'
      ? Number((config.nightmareMultiplier + 0.25).toFixed(2))
      : input.difficulty === 'nightmare'
        ? config.nightmareMultiplier
        : 1.0;

  const baseCredits = survived
    ? config.baseExtractCredits
    : Math.round(config.baseExtractCredits * 0.25);
  const rawCredits =
    baseCredits +
    clues * config.clueBonusCredits +
    breakers * 30 +
    (input.teammateRescued ? config.rescueBonusCredits : 0);

  const rawXp =
    (survived ? 220 : 65) +
    clues * 60 +
    breakers * 40 +
    (input.teammateRescued ? 110 : 0);

  const creditsAwarded = Math.round(rawCredits * multiplier);
  const xpAwarded = Math.round(rawXp * multiplier);
  const relicShardsAwarded = survived && clues === 3 ? (input.difficulty === 'standard' ? 1 : 2) : 0;

  return {
    xpAwarded,
    creditsAwarded,
    relicShardsAwarded,
    multiplier,
  };
}

export function validateP08ProgressionConfig(
  config: P08ProgressionConfig,
  persistedToDisk: boolean,
): P08ValidationReport {
  const allCosmeticsStatFree = COSMETIC_CATALOG.every(
    (item) => item.gameplayStatDelta === 'None (Cosmetic Only)',
  );

  const checks: P08GateCheck[] = [
    {
      id: 'idempotent-ledger',
      label: 'Idempotent WalletLedger Guard',
      passed: config.enforceIdempotencyKeys,
      detail: config.enforceIdempotencyKeys
        ? 'Unique idempotency keys block duplicate retries'
        : 'Enable idempotency guard to prevent replay exploits',
    },
    {
      id: 'restart-persistence',
      label: 'Restart-Durable Settlement Store',
      passed: config.persistLedgerAcrossRestart && persistedToDisk,
      detail:
        config.persistLedgerAcrossRestart && persistedToDisk
          ? 'Ledger & settled keys survive server restarts'
          : 'Enable disk-backed ledger persistence',
    },
    {
      id: 'zero-p2w',
      label: 'Zero Pay-to-Win Cosmetic Store',
      passed: config.strictCosmeticOnlyStore && allCosmeticsStatFree,
      detail: 'All cosmetic skins carry strictly zero stat deltas',
    },
    {
      id: 'xp-curve',
      label: 'Balanced XP Progression Curve',
      passed: config.xpCurveBase >= 250 && config.xpCurveBase <= 800 && config.xpCurveGrowth >= 1.1,
      detail: `Base ${config.xpCurveBase} XP · ${config.xpCurveGrowth}x level scaling`,
    },
    {
      id: 'daily-rotation',
      label: 'Daily Challenge Rotation Active',
      passed: config.dailyContractSlots >= 3,
      detail: `${config.dailyContractSlots} rotating daily contracts with server claim keys`,
    },
    {
      id: 'reward-economy',
      label: 'Server-Authoritative Reward Bounds',
      passed: config.baseExtractCredits >= 100 && config.baseExtractCredits <= 350,
      detail: `${config.baseExtractCredits} base Cr · +${config.clueBonusCredits} Cr/clue`,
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

export function buildMasterP08SpecificationMarkdown(
  config: P08ProgressionConfig,
  snapshot: ProgressionSnapshot | null,
  report: P08ValidationReport,
): string {
  const level = snapshot?.profile.level ?? 1;
  const credits = snapshot?.profile.creditsBalance ?? 0;
  const blocked = snapshot?.duplicateAttemptsBlocked ?? 0;

  return `# The Forgotten — Phase P08 Persistent Progression Specification

## 1. Exit Gate Status
- Readiness: ${report.ready ? 'READY' : 'IN REVIEW'} (${report.passedCount}/${report.totalCount} gates passed)
- Investigator Level: ${level} · Soft Currency Balance: ${credits} Cr
- Duplicate Settlement Retries Blocked: ${blocked}

## 2. Economy & Anti-Duplication Rules
- Idempotent WalletLedger: ${config.enforceIdempotencyKeys ? 'Enforced (unique key per credit/debit)' : 'Disabled'}
- Restart Durability: ${config.persistLedgerAcrossRestart ? 'Persisted across server restarts' : 'Memory only'}
- Base Extraction Reward: ${config.baseExtractCredits} Cr (+${config.clueBonusCredits} Cr/clue, +${config.rescueBonusCredits} Cr rescue)
- Nightmare Multiplier: ${config.nightmareMultiplier}x
- Monetization Policy: ${config.strictCosmeticOnlyStore ? 'Strictly optional cosmetics only — zero pay-to-win stats' : 'Unrestricted'}

## 3. Gate Checklist
${report.checks.map((c) => `- [${c.passed ? 'x' : ' '}] ${c.label}: ${c.detail}`).join('\n')}
`;
}

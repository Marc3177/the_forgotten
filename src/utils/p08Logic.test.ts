import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  COSMETIC_CATALOG,
  INITIAL_P08_CONFIG,
} from '../data/p08ProgressionData.ts';
import {
  calculateLevelFromXp,
  calculateMatchSettlementReward,
  validateP08ProgressionConfig,
} from './p08Logic.ts';
import { ProgressionManager } from '../server/p08ProgressionEngine.ts';

test('calculateLevelFromXp and calculateMatchSettlementReward scale accurately with difficulty', () => {
  const lvl = calculateLevelFromXp(950, INITIAL_P08_CONFIG);
  assert.equal(lvl.level, 3);
  assert.ok(lvl.currentLevelXp >= 0 && lvl.currentLevelXp < lvl.nextLevelXp);

  const std = calculateMatchSettlementReward(
    {
      outcome: 'extracted',
      cluesFound: 3,
      breakersFlipped: 2,
      teammateRescued: true,
      difficulty: 'standard',
    },
    INITIAL_P08_CONFIG,
  );
  const nightmare = calculateMatchSettlementReward(
    {
      outcome: 'extracted',
      cluesFound: 3,
      breakersFlipped: 2,
      teammateRescued: true,
      difficulty: 'nightmare',
    },
    INITIAL_P08_CONFIG,
  );
  assert.equal(std.creditsAwarded, 465);
  assert.equal(nightmare.creditsAwarded, Math.round(465 * 1.5));
  assert.equal(std.relicShardsAwarded, 1);
  assert.equal(nightmare.relicShardsAwarded, 2);
});

test('ProgressionManager blocks duplicate network retries and survives simulated server restart', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p08-restart-test-'));
  try {
    const mgr1 = new ProgressionManager({ storageDir: tmpDir });
    const startBal = mgr1.getSnapshot().profile.creditsBalance;

    const first = mgr1.settleMatch({
      matchId: 'WARD-404',
      idempotencyKey: 'settle_retry_proof_01',
      outcome: 'extracted',
      cluesFound: 3,
      breakersFlipped: 2,
      teammateRescued: true,
      difficulty: 'standard',
    });
    assert.equal(first.ok, true);
    assert.equal(first.settled, true);
    assert.equal(first.duplicate, false);

    // 4 rapid network retries with identical key must grant 0 extra credits
    for (let i = 0; i < 4; i++) {
      const dup = mgr1.settleMatch({
        matchId: 'WARD-404',
        idempotencyKey: 'settle_retry_proof_01',
        outcome: 'extracted',
        cluesFound: 3,
        breakersFlipped: 2,
        teammateRescued: true,
        difficulty: 'standard',
      });
      assert.equal(dup.duplicate, true);
      assert.equal(dup.creditsAwarded, 0);
      assert.equal(dup.xpAwarded, 0);
    }

    // Simulate full server process restart by instantiating a brand new ProgressionManager on same storageDir
    const mgrAfterRestart = new ProgressionManager({ storageDir: tmpDir });
    const postRestartReplay = mgrAfterRestart.settleMatch({
      matchId: 'WARD-404',
      idempotencyKey: 'settle_retry_proof_01',
      outcome: 'extracted',
      cluesFound: 3,
      breakersFlipped: 2,
      teammateRescued: true,
      difficulty: 'standard',
    });
    assert.equal(postRestartReplay.duplicate, true);
    assert.equal(postRestartReplay.creditsAwarded, 0);

    const snap = mgrAfterRestart.getSnapshot();
    assert.equal(snap.profile.creditsBalance, startBal + first.creditsAwarded);
    assert.equal(snap.duplicateAttemptsBlocked, 5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ProgressionManager enforces equipment upgrades, zero-P2W cosmetic purchases, and idempotent daily claims', () => {
  const mgr = new ProgressionManager({ inMemoryOnly: true });

  // Upgrade flashlight to Tier II (requires Lvl 2, costs 220 Cr; starting profile is Lvl 2 with 320 Cr)
  const upg = mgr.upgradeEquipment('flashlight', 'upg_flash_t2_test');
  assert.equal(upg.ok, true);
  assert.equal(upg.newTier, 2);
  assert.equal(mgr.getSnapshot().profile.creditsBalance, 100);

  // Settle a contract to earn credits & complete daily_extract + daily_clues + daily_breakers
  mgr.settleMatch({
    matchId: 'WARD-555',
    idempotencyKey: 'settle_daily_555',
    outcome: 'extracted',
    cluesFound: 3,
    breakersFlipped: 2,
    teammateRescued: false,
    difficulty: 'standard',
  });

  // Claim daily_extract once, then attempt double-claim
  const claim1 = mgr.claimDailyContract('daily_extract');
  assert.equal(claim1.ok, true);
  assert.equal(claim1.creditsAwarded, 200);
  const claim2 = mgr.claimDailyContract('daily_extract');
  assert.equal(claim2.duplicate, true);
  assert.equal(claim2.creditsAwarded, 0);

  // Purchase strictly cosmetic casing_brass (zero gameplay stats)
  const buy = mgr.purchaseCosmetic('casing_brass', 'buy_brass_01');
  assert.equal(buy.ok, true);
  assert.equal(mgr.getSnapshot().equippedCosmetics.flashlight_casing, 'casing_brass');
  assert.ok(COSMETIC_CATALOG.every((c) => c.gameplayStatDelta === 'None (Cosmetic Only)'));
});

test('validateP08ProgressionConfig verifies all 6/6 P08 Exit Gates', () => {
  const report = validateP08ProgressionConfig(INITIAL_P08_CONFIG, true);
  assert.equal(report.ready, true);
  assert.equal(report.passedCount, 6);
  assert.equal(report.totalCount, 6);
});

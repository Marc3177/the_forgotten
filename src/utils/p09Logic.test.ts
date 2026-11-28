import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADDRESSABLE_BUNDLES,
  INITIAL_P09_CONFIG,
} from '../data/p09ExpansionData.ts';
import {
  calculateApkAndDlcFootprint,
  estimateBundleStreamSeconds,
  validateP09ExpansionConfig,
} from './p09Logic.ts';
import { ExpansionContentManager } from '../server/p09ExpansionEngine.ts';

test('calculateApkAndDlcFootprint keeps base APK <= 150MB while tracking remote DLC bundles separately', () => {
  const initial = calculateApkAndDlcFootprint(['asylum'], INITIAL_P09_CONFIG);
  assert.equal(initial.baseApkUnderCap, true);
  assert.equal(initial.baseApkMb, 138);
  assert.equal(initial.mountedDlcMb, 0);
  assert.equal(initial.totalExpansionCount, 5);
  assert.equal(initial.totalRemoteCatalogMb, 356);

  const twoMounted = calculateApkAndDlcFootprint(
    ['asylum', 'blackwood-manor', 'underground-lab'],
    INITIAL_P09_CONFIG,
  );
  assert.equal(twoMounted.baseApkMb, 138);
  assert.equal(twoMounted.mountedDlcMb, 142);
  assert.equal(twoMounted.mountedExpansionCount, 2);

  const dlSec = estimateBundleStreamSeconds(68, 45);
  assert.ok(dlSec > 10 && dlSec < 20);
});

test('ExpansionContentManager verifies SHA-256 digests, mounts/evicts DLC maps, and protects base APK map', () => {
  const mgr = new ExpansionContentManager();
  const boot = mgr.getSnapshot();
  assert.equal(boot.bundles.find((b) => b.id === 'asylum')?.mounted, true);
  assert.equal(boot.bundles.find((b) => b.id === 'blackwood-manor')?.mounted, false);

  const streamRes = mgr.streamBundle('blackwood-manor');
  assert.equal(streamRes.ok, true);
  assert.equal(streamRes.alreadyMounted, false);
  assert.equal(streamRes.sha256?.length, 64);
  assert.equal(mgr.getSnapshot().bundles.find((b) => b.id === 'blackwood-manor')?.mounted, true);

  // Evicting base APK map must be rejected
  const badEvict = mgr.evictBundle('asylum');
  assert.equal(badEvict.ok, false);
  assert.equal(badEvict.error, 'CANNOT_EVICT_BASE_APK_MAP');

  // Evicting remote DLC bundle frees cache cleanly
  const evictRes = mgr.evictBundle('blackwood-manor');
  assert.equal(evictRes.ok, true);
  assert.equal(evictRes.freedMb, 68);
  assert.equal(mgr.getSnapshot().bundles.find((b) => b.id === 'blackwood-manor')?.mounted, false);

  // Reject unknown map IDs
  assert.equal(mgr.streamBundle('../../../etc/passwd').ok, false);
});

test('ExpansionContentManager enforces seasonal horror event allowlist and 6/6 P09 exit gates pass', () => {
  const mgr = new ExpansionContentManager();
  assert.equal(mgr.setSeasonalEvent('blood_moon').ok, true);
  assert.equal(mgr.getSnapshot().activeEventId, 'blood_moon');
  assert.equal(mgr.setSeasonalEvent('invalid_event').ok, false);

  const report = validateP09ExpansionConfig(INITIAL_P09_CONFIG, true);
  assert.equal(report.ready, true);
  assert.equal(report.passedCount, 6);
  assert.equal(report.totalCount, 6);
  assert.equal(ADDRESSABLE_BUNDLES.length, 6);
});

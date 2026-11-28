import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_P11_CONFIG } from '../data/p11ReleaseData.ts';
import { ReleaseLaunchManager } from '../server/p11ReleaseEngine.ts';
import {
  computeProductionAutoscalePlan,
  projectBetaRetentionAndSurvival,
  validateP11ReleaseGates,
} from './p11Logic.ts';

test('P11 ReleaseLaunchManager blocks production promotion until 6/6 Google Play compliance checks are signed', () => {
  const mgr = new ReleaseLaunchManager();

  // Initially store_listing_assets is unsigned, so production promotion must fail
  const blocked = mgr.promotePlayTrack('production_100');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'COMPLIANCE_INCOMPLETE_FOR_PRODUCTION');

  // Unknown track and unknown compliance IDs must be rejected
  assert.equal(mgr.promotePlayTrack('hack_track').ok, false);
  assert.equal(mgr.toggleComplianceCheck('unknown_check').ok, false);

  // Verify all 6 compliance items, then production promotion succeeds
  const verified = mgr.verifyAllCompliance();
  assert.equal(verified.verifiedCount, 6);

  const promoted = mgr.promotePlayTrack('production_staged_20');
  assert.equal(promoted.ok, true);
  assert.equal(promoted.rolloutPercentage, 20);

  // Revoking any compliance check safely reverts production back to closed_beta
  mgr.toggleComplianceCheck('age_rating_pegi16', false);
  assert.equal(mgr.getSnapshot().activeTrack, 'closed_beta');
});

test('P11 autoscaler and incident playbook drills certify 6/6 global launch gates', () => {
  const mgr = new ReleaseLaunchManager();

  // Reject out-of-range player count and unknown incident scenario
  assert.equal(mgr.simulateLaunchAutoscaling(99999).ok, false);
  assert.equal(mgr.executeIncidentDrill('unknown_incident').ok, false);

  // Execute full launch certification sequence
  mgr.verifyAllCompliance();
  const autoRes = mgr.simulateLaunchAutoscaling(1600, 4, 20);
  assert.equal(autoRes.ok, true);
  assert.equal(autoRes.healthy, true);
  assert.ok((autoRes.activeNodes ?? 0) >= 12);

  const drillRes = mgr.executeIncidentDrill('postgres_failover');
  assert.equal(drillRes.ok, true);
  assert.ok((drillRes.record?.measuredRtoSec ?? 999) <= 120);

  const promoRes = mgr.promotePlayTrack('production_100');
  assert.equal(promoRes.ok, true);
  assert.equal(promoRes.rolloutPercentage, 100);

  const beta = projectBetaRetentionAndSurvival(INITIAL_P11_CONFIG);
  assert.equal(beta.healthyBalance, true);
  assert.ok(beta.projectedD1RetentionPct >= 42);
  assert.ok(beta.projectedD7RetentionPct >= 18);

  const plan = computeProductionAutoscalePlan(1600, INITIAL_P11_CONFIG);
  assert.equal(plan.autoscalingStable, true);
  assert.ok(plan.projectedP99Ms < 120);

  const gates = validateP11ReleaseGates(INITIAL_P11_CONFIG, mgr.getSnapshot());
  assert.equal(gates.readyForLaunch, true);
  assert.equal(gates.passedCount, 6);
  assert.equal(gates.totalCount, 6);
});

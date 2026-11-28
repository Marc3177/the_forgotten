import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_P10_CONFIG } from '../data/p10HardeningData.ts';
import { ProductionHardeningManager } from '../server/p10HardeningEngine.ts';
import {
  computeFleetLoadSummary,
  evaluateAndroidSoakMatrix,
  validateP10HardeningGates,
} from './p10Logic.ts';

test('P10 live security audit blocks all 6 adversarial probes across server boundaries', () => {
  const mgr = new ProductionHardeningManager();
  const audit = mgr.runSecurityAudit();

  assert.equal(audit.ok, true);
  assert.equal(audit.passedCount, 6);
  assert.equal(audit.totalCount, 6);

  const snap = mgr.getSnapshot();
  assert.equal(snap.probes.every((p) => p.mitigated), true);
  assert.equal(snap.auditRunCount, 1);
});

test('P10 zero-downtime node drain protects last active node and rollback drops zero matches', () => {
  const mgr = new ProductionHardeningManager();

  // Unknown node rejected
  assert.equal(mgr.drainNode('node-hack-99').ok, false);

  // Drain 3 of 4 nodes cleanly
  assert.equal(mgr.drainNode('node-ap-01').ok, true);
  assert.equal(mgr.drainNode('node-ap-02').ok, true);
  assert.equal(mgr.drainNode('node-eu-01').ok, true);

  // Draining final active node must be blocked
  const lastDrain = mgr.drainNode('node-us-01');
  assert.equal(lastDrain.ok, false);
  assert.equal(lastDrain.error, 'CANNOT_DRAIN_LAST_ACTIVE_NODE');

  // Unknown rollback reason rejected
  assert.equal(mgr.triggerAutomatedRollback('invalid_reason').ok, false);

  // Valid rollback succeeds with 0 dropped matches
  const rb = mgr.triggerAutomatedRollback('planned_drill');
  assert.equal(rb.ok, true);
  assert.equal(rb.record?.droppedMatches, 0);
  assert.equal(mgr.getSnapshot().currentRelease, 'v0.10.1-stable');
});

test('P10 load burst, Android thermal soak matrix, and 6/6 exit gates certify production readiness', () => {
  const mgr = new ProductionHardeningManager();

  // Out-of-range squads rejected
  assert.equal(mgr.runLoadBurst(9999).ok, false);

  // Execute audit + load burst + drain drill
  mgr.runSecurityAudit();
  const burst = mgr.runLoadBurst(64);
  assert.equal(burst.ok, true);
  assert.equal(burst.report?.passedSla, true);
  assert.ok((burst.report?.p99Ms ?? 999) < 120);

  mgr.drainNode('node-ap-02');
  mgr.restoreNode('node-ap-02');

  const soak = evaluateAndroidSoakMatrix(INITIAL_P10_CONFIG);
  assert.ok(soak.fleetCrashFreePct >= 99.5);
  assert.ok(soak.motoG62ThermalDeltaC <= 12.0);

  const fleet = computeFleetLoadSummary(
    mgr.getSnapshot().nodes,
    INITIAL_P10_CONFIG,
    burst.report?.p99Ms ?? null,
  );
  assert.equal(fleet.withinLatencySla, true);
  assert.equal(fleet.withinTickBudget, true);

  const gates = validateP10HardeningGates(INITIAL_P10_CONFIG, mgr.getSnapshot());
  assert.equal(gates.ready, true);
  assert.equal(gates.passedCount, 6);
  assert.equal(gates.totalCount, 6);
});

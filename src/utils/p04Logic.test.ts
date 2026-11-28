import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_P04_NETCODE } from '../data/p04MultiplayerData.ts';
import { MultiplayerRoomManager } from '../server/multiplayerRoomEngine.ts';
import {
  computeJitterMs,
  generateMultiplayerComposeYaml,
  validateP04NetcodeConfig,
} from './p04Logic.ts';

test('validateP04NetcodeConfig passes default 30Hz dedicated server config and flags sub-30Hz or client AI', () => {
  const ok = validateP04NetcodeConfig(INITIAL_P04_NETCODE);
  assert.equal(ok.ready, true);
  assert.equal(ok.passedCount, ok.totalCount);
  assert.equal(ok.tickBudgetMs, 33.3);
  assert.equal(ok.maxConcurrentRooms, 64);

  const weak = validateP04NetcodeConfig({
    ...INITIAL_P04_NETCODE,
    tickRateHz: 20,
    serverAuthoritativeAi: false,
    reconnectGraceSec: 10,
  });
  assert.equal(weak.ready, false);
  assert.equal(weak.passedCount, 3);
});

test('computeJitterMs computes average consecutive RTT delta accurately', () => {
  assert.equal(computeJitterMs([]), 0);
  assert.equal(computeJitterMs([24]), 0);
  assert.equal(computeJitterMs([20, 30, 26, 40]), 9.3);
});

test('generateMultiplayerComposeYaml embeds live UDP port, tick rate, and grace window', () => {
  const yaml = generateMultiplayerComposeYaml({
    ...INITIAL_P04_NETCODE,
    tickRateHz: 60,
    udpPortStart: 8000,
    reconnectGraceSec: 50,
  });
  assert.ok(yaml.includes('8000:8000/udp'));
  assert.ok(yaml.includes('FORGOTTEN_TICK_HZ: "60"'));
  assert.ok(yaml.includes('FORGOTTEN_RECONNECT_GRACE_SEC: "50"'));
});

test('MultiplayerRoomManager enforces 4-player cap, authoritative movement bounds, door sync, and seamless reconnect', () => {
  const mgr = new MultiplayerRoomManager();
  assert.equal(mgr.joinOrReconnect('asylum-01', 'p1', 'Alpha').ok, true);
  assert.equal(mgr.joinOrReconnect('asylum-01', 'p2', 'Bravo').ok, true);
  assert.equal(mgr.joinOrReconnect('asylum-01', 'p3', 'Charlie').ok, true);
  assert.equal(mgr.joinOrReconnect('asylum-01', 'p4', 'Delta').ok, true);

  // 5th player rejected
  const fifth = mgr.joinOrReconnect('asylum-01', 'p5', 'Echo');
  assert.equal(fifth.ok, false);
  assert.equal(fifth.reason, 'MATCH_FULL');

  // Move p1 and toggle Room 101 door
  const moved = mgr.applyMoveInput('asylum-01', 'p1', {
    seq: 42,
    x: 0.2,
    z: -3.2,
    yaw: 0.4,
    flashlightOn: false,
  });
  assert.ok(moved);
  assert.equal(moved.lastAckSeq, 42);
  assert.equal(moved.flashlightOn, false);

  const door = mgr.toggleDoor('asylum-01', 'door-101', 'Alpha');
  assert.ok(door);
  assert.equal(door.isOpen, false);

  // Idempotent anomaly scan
  assert.equal(mgr.scanAnomaly('asylum-01', 'anom-101'), true);
  assert.equal(mgr.scanAnomaly('asylum-01', 'anom-101'), false);

  // Disconnect & seamless reconnect restores exact coordinates & flashlight state
  assert.equal(mgr.markDisconnected('asylum-01', 'p1'), true);
  const resumed = mgr.joinOrReconnect('asylum-01', 'p1', 'Alpha');
  assert.equal(resumed.ok, true);
  assert.equal(resumed.reconnected, true);
  const p1Restored = resumed.snapshot.players.find((p) => p.playerId === 'p1');
  assert.ok(p1Restored);
  assert.equal(p1Restored.reconnectCount, 1);
  assert.equal(p1Restored.flashlightOn, false);
  assert.ok(p1Restored.z < -2.0);
});

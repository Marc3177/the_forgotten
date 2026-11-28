import assert from 'node:assert/strict';
import test from 'node:test';
import { MultiplayerRoomManager } from './multiplayerRoomEngine.ts';
import {
  SessionSandboxStore,
  isValidSessionId,
  newSessionId,
  readCookie,
} from './sessionSandbox.ts';
import {
  ConnectionCounter,
  TokenBucket,
  clientIpFrom,
  isAllowedOrigin,
  parseOriginAllowlist,
  resolveClientIp,
} from './wsGuards.ts';

test('session ids are random, url-safe and validated', () => {
  const a = newSessionId();
  const b = newSessionId();
  assert.notEqual(a, b);
  assert.ok(isValidSessionId(a));
  assert.equal(isValidSessionId('short'), false);
  assert.equal(isValidSessionId('bad id with spaces and more chars!'), false);
  assert.equal(isValidSessionId(undefined), false);
});

test('readCookie finds a named cookie', () => {
  assert.equal(readCookie('a=1; fsid=abc; b=2', 'fsid'), 'abc');
  assert.equal(readCookie('a=1', 'fsid'), undefined);
  assert.equal(readCookie(undefined, 'fsid'), undefined);
});

test('visitor sandboxes are isolated from each other', () => {
  const store = new SessionSandboxStore();
  const a = store.get('session-a');
  const b = store.get('session-b');
  assert.notEqual(a.social, b.social);
  assert.equal(store.get('session-a'), a);
});

test('sandbox store evicts least recently used and idle sessions', () => {
  const store = new SessionSandboxStore({ maxSessions: 2, idleTtlMs: 1000 });
  store.get('one', 0);
  store.get('two', 0);
  store.get('one', 10); // touch: "two" is now oldest
  store.get('three', 20);
  assert.equal(store.size, 2);
  assert.equal(store.peek('two'), undefined);
  assert.ok(store.peek('one'));
  assert.equal(store.sweep(5000), 2);
  assert.equal(store.size, 0);
});

test('token bucket allows bursts then throttles to the sustained rate', () => {
  const bucket = new TokenBucket(10, 5, 0);
  for (let i = 0; i < 5; i++) assert.ok(bucket.take(0));
  assert.equal(bucket.take(0), false);
  assert.ok(bucket.take(100)); // 0.1s refills one token
  assert.equal(bucket.take(100), false);
});

test('origin check allows same host and allowlist only', () => {
  const allow = parseOriginAllowlist('https://play.example.com, not a url');
  assert.ok(isAllowedOrigin('https://game.run.app', 'game.run.app', allow));
  assert.ok(isAllowedOrigin('https://play.example.com', 'game.run.app', allow));
  assert.ok(isAllowedOrigin(undefined, 'game.run.app', allow));
  assert.equal(isAllowedOrigin('https://evil.example', 'game.run.app', allow), false);
  assert.equal(isAllowedOrigin('garbage', 'game.run.app', allow), false);
});

test('connection counter caps sockets per key', () => {
  const counter = new ConnectionCounter(2);
  assert.ok(counter.tryAcquire('ip'));
  assert.ok(counter.tryAcquire('ip'));
  assert.equal(counter.tryAcquire('ip'), false);
  counter.release('ip');
  assert.ok(counter.tryAcquire('ip'));
});

test('client ip uses the proxy-appended forwarded entry only when trusted', () => {
  assert.equal(clientIpFrom('1.1.1.1, 2.2.2.2', '9.9.9.9', true), '2.2.2.2');
  assert.equal(clientIpFrom('1.1.1.1', '9.9.9.9', false), '9.9.9.9');
});

test('a configured client-ip header (CDN) wins over X-Forwarded-For', () => {
  const headers = { 'cf-connecting-ip': '5.5.5.5', 'x-forwarded-for': '5.5.5.5, 104.16.0.1' };
  assert.equal(resolveClientIp(headers, '10.0.0.1', true, 'CF-Connecting-IP'), '5.5.5.5');
  assert.equal(resolveClientIp(headers, '10.0.0.1', true), '104.16.0.1');
  assert.equal(resolveClientIp({}, '10.0.0.1', true, 'cf-connecting-ip'), '10.0.0.1');
});

test('room manager prunes empty rooms and rejects unknown item slots and anomalies', () => {
  const rooms = new MultiplayerRoomManager();
  rooms.joinOrReconnect('ROOM-A', 'p1', 'Alpha');
  rooms.applyMoveInput('ROOM-A', 'p1', {
    seq: 1,
    x: 0,
    z: -1.5,
    yaw: 0,
    itemSlot: { huge: 'object' } as never,
  });
  const player = rooms.getSnapshot('ROOM-A').players.find((p) => p.playerId === 'p1');
  assert.equal(player?.itemSlot, 'flashlight');
  assert.equal(rooms.scanAnomaly('ROOM-A', 'made-up-id'), false);
  assert.equal(rooms.scanAnomaly('ROOM-A', 'anom-101'), true);

  assert.equal(rooms.pruneIdleRooms(), 0);
  rooms.removePlayer('ROOM-A', 'p1');
  assert.equal(rooms.pruneIdleRooms(), 1);
  assert.equal(rooms.hasRoom('ROOM-A'), false);
});

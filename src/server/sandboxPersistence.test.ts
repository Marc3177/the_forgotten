import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { PostgresSandboxPersistence, type SandboxPersistence } from './sandboxPersistence.ts';
import { SessionSandboxStore, exportSandbox, importSandbox } from './sessionSandbox.ts';

const SESSION = 'session-aaaaaaaaaaaaaaaaaaaaaa';

function changeEverySimulator(store: SessionSandboxStore, sessionId: string): void {
  const sb = store.get(sessionId);
  assert.ok(sb.social.issueManualBan({ targetId: 'usr_bravo_2', scope: 'voice_mute', reason: 'test' }).ok);
  assert.ok(
    sb.progression.settleMatch({
      matchId: 'M1',
      idempotencyKey: 'key-1',
      outcome: 'extracted',
      cluesFound: 3,
      breakersFlipped: 2,
      teammateRescued: true,
      difficulty: 'standard',
    }).ok,
  );
  sb.expansion.setSeasonalEvent('blood_moon');
  assert.ok(sb.hardening.drainNode('node-ap-01').ok);
  assert.ok(sb.release.verifyAllCompliance().ok);
  store.markDirty(sessionId);
}

test('sandbox export/import round-trips every simulator', () => {
  const store = new SessionSandboxStore();
  changeEverySimulator(store, SESSION);
  const original = store.get(SESSION);
  const saved = JSON.parse(JSON.stringify(exportSandbox(original)));

  const restoredStore = new SessionSandboxStore();
  const restored = restoredStore.get(SESSION);
  importSandbox(restored, saved);

  assert.deepEqual(restored.social.getSnapshot(), original.social.getSnapshot());
  assert.deepEqual(
    restored.progression.getSnapshot().profile.creditsBalance,
    original.progression.getSnapshot().profile.creditsBalance,
  );
  assert.equal(restored.expansion.getSnapshot().activeEventId, original.expansion.getSnapshot().activeEventId);
  assert.deepEqual(restored.hardening.getSnapshot().nodes, original.hardening.getSnapshot().nodes);
  assert.deepEqual(restored.release.getSnapshot(), original.release.getSnapshot());
});

test('corrupt or foreign stored state falls back to defaults', () => {
  const store = new SessionSandboxStore();
  const sb = store.get(SESSION);
  const before = JSON.stringify(exportSandbox(sb));
  importSandbox(sb, { v: 1, social: { bans: 'not-an-array' }, progression: { state: { totalXp: 'x' } } });
  importSandbox(sb, { v: 999, social: { bans: [] } });
  importSandbox(sb, null);
  assert.equal(JSON.stringify(exportSandbox(sb)), before);
});

test('progress survives a restart through Postgres', async () => {
  const db = new PGlite();
  const persistence = new PostgresSandboxPersistence(db);
  await persistence.init();
  await persistence.init(); // idempotent

  const first = new SessionSandboxStore({ persistence });
  changeEverySimulator(first, SESSION);
  const expectedCredits = first.get(SESSION).progression.getSnapshot().profile.creditsBalance;
  assert.equal(await first.flush(), 1);
  assert.equal(first.pendingWrites, 0);

  // A brand new store simulates a fresh server process.
  const second = new SessionSandboxStore({ persistence });
  await second.ensureLoaded(SESSION);
  const restored = second.get(SESSION);
  assert.equal(restored.progression.getSnapshot().profile.creditsBalance, expectedCredits);
  assert.equal(restored.expansion.getSnapshot().activeEventId, 'blood_moon');
  assert.ok(restored.social.isBanned('usr_bravo_2', 'voice_mute'));

  // Unknown sessions start fresh and are not written until they change.
  await second.ensureLoaded('session-bbbbbbbbbbbbbbbbbbbbbb');
  assert.equal(await second.flush(), 0);

  assert.equal(await persistence.pruneOlderThan(90), 0);
  await db.query("UPDATE visitor_sandboxes SET updated_at = now() - interval '100 days'");
  assert.equal(await persistence.pruneOlderThan(90), 1);
  await db.close();
});

test('failed saves are retried on the next flush', async () => {
  let failNext = true;
  const saved = new Map<string, unknown>();
  const flaky: SandboxPersistence = {
    load: async () => null,
    save: async (id, state) => {
      if (failNext) {
        failNext = false;
        throw new Error('connection reset');
      }
      saved.set(id, state);
    },
    pruneOlderThan: async () => 0,
    ping: async () => undefined,
  };
  const errors: string[] = [];
  const store = new SessionSandboxStore({ persistence: flaky, onError: (_e, ctx) => errors.push(ctx) });
  store.get(SESSION);
  store.markDirty(SESSION);
  assert.equal(await store.flush(), 0);
  assert.deepEqual(errors, ['save failed']);
  assert.equal(store.pendingWrites, 1);
  assert.equal(await store.flush(), 1);
  assert.ok(saved.has(SESSION));
});

test('unsaved changes survive LRU eviction', async () => {
  const saved = new Map<string, unknown>();
  const persistence: SandboxPersistence = {
    load: async (id) => saved.get(id) ?? null,
    save: async (id, state) => void saved.set(id, state),
    pruneOlderThan: async () => 0,
    ping: async () => undefined,
  };
  const store = new SessionSandboxStore({ persistence, maxSessions: 1 });
  changeEverySimulator(store, SESSION);
  store.get('session-cccccccccccccccccccccc'); // evicts SESSION from the LRU map
  assert.equal(await store.flush(), 1);
  assert.ok(saved.has(SESSION));
});

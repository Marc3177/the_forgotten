import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_P03_INFRA } from '../data/p03BackendData.ts';
import {
  commitIdempotentLedgerCredit,
  createInitialWalletLedgerState,
  generateDockerComposeYaml,
  generateNginxConf,
  rotateRefreshToken,
  signupAndIssueSession,
  validateP03InfraConfig,
} from './p03Logic.ts';

test('validateP03InfraConfig passes default Ubuntu TLS stack and flags weak auth or unencrypted backups', () => {
  const baseline = validateP03InfraConfig(INITIAL_P03_INFRA);
  assert.equal(baseline.ready, true);
  assert.equal(baseline.passedCount, baseline.totalCount);

  const weak = validateP03InfraConfig({
    ...INITIAL_P03_INFRA,
    tlsMode: 'Internal Self-Signed',
    jwtAccessMinutes: 30,
    reuseDetectionRevokesFamily: false,
    backupEncryptionEnabled: false,
  });
  assert.equal(weak.ready, false);
  assert.equal(weak.passedCount, 2);
});

test('JWT refresh token rotates cleanly once and revokes the entire session family on stolen-token replay', () => {
  const s1 = signupAndIssueSession('Satan_Lead', 'Moto G62 5G');
  assert.equal(s1.activeRefreshToken, 'rt_9f4c2a_v1');
  assert.equal(s1.revoked, false);

  // Legitimate single-use rotation
  const s2 = rotateRefreshToken(s1, 'rt_9f4c2a_v1');
  assert.equal(s2.activeRefreshToken, 'rt_9f4c2a_v2');
  assert.equal(s2.rotationVerified, true);
  assert.equal(s2.revoked, false);

  // Attacker replays consumed rt_9f4c2a_v1 -> entire family immediately revoked
  const s3 = rotateRefreshToken(s2, 'rt_9f4c2a_v1');
  assert.equal(s3.revoked, true);
  assert.equal(s3.reuseRevocationVerified, true);

  // Even the previously active v2 token is now rejected because the family is revoked
  const s4 = rotateRefreshToken(s3, 'rt_9f4c2a_v2');
  assert.equal(s4.logs[s4.logs.length - 1].code, 'SESSION_FAMILY_REVOKED');
});

test('WalletLedger idempotency prevents duplicate payouts under repeated network retries', () => {
  let ledger = createInitialWalletLedgerState();
  assert.equal(ledger.balance, 250);

  // First settlement commits +150
  ledger = commitIdempotentLedgerCredit(ledger, {
    idempotencyKey: 'match-asylum-001-p1',
    amount: 150,
    reasonCode: 'MATCH_EXTRACTION_WIN',
  });
  assert.equal(ledger.balance, 400);
  assert.equal(ledger.duplicatesBlocked, 0);

  // 3 network retries with identical key must NOT increase balance
  for (let i = 0; i < 3; i++) {
    ledger = commitIdempotentLedgerCredit(ledger, {
      idempotencyKey: 'match-asylum-001-p1',
      amount: 150,
      reasonCode: 'MATCH_EXTRACTION_WIN',
    });
  }
  assert.equal(ledger.balance, 400);
  assert.equal(ledger.duplicatesBlocked, 3);

  // New match key commits cleanly
  ledger = commitIdempotentLedgerCredit(ledger, {
    idempotencyKey: 'match-manor-002-p1',
    amount: 200,
    reasonCode: 'MATCH_EXTRACTION_WIN',
  });
  assert.equal(ledger.balance, 600);
});

test('Docker Compose and Nginx generators embed configured pool, Redis cap, rate limit, and zero raw secrets', () => {
  const compose = generateDockerComposeYaml({
    ...INITIAL_P03_INFRA,
    pgPoolSize: 120,
    redisMaxMemoryMb: 1024,
  });
  assert.ok(compose.includes('Maximum Pool Size=120'));
  assert.ok(compose.includes('1024mb'));
  assert.ok(compose.includes('${POSTGRES_PASSWORD}'));

  const nginx = generateNginxConf({
    ...INITIAL_P03_INFRA,
    domainName: 'prod.forgotten-ops.net',
    rateLimitReqPerSec: 65,
  });
  assert.ok(nginx.includes('server_name prod.forgotten-ops.net;'));
  assert.ok(nginx.includes('rate=65r/s;'));
});

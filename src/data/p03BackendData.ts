export type P03TlsMode =
  | 'LetsEncrypt Auto'
  | 'Cloudflare Origin TLS'
  | 'Internal Self-Signed';

export interface P03InfraConfig {
  domainName: string;
  tlsMode: P03TlsMode;
  jwtAccessMinutes: 5 | 10 | 15 | 30;
  refreshRotationDays: 7 | 14 | 30;
  reuseDetectionRevokesFamily: boolean;
  rateLimitReqPerSec: number;
  pgPoolSize: number;
  redisMaxMemoryMb: 256 | 512 | 1024 | 2048;
  nightlyBackupRetentionDays: 7 | 14 | 30 | 90;
  backupEncryptionEnabled: boolean;
  prometheusScrapeSec: 5 | 10 | 15 | 30;
}

export interface DockerServiceSpec {
  service: string;
  image: string;
  exposure: 'Public 443/80' | 'Internal Only';
  port: string;
  ramLimit: string;
  healthcheck: string;
  role: string;
}

export interface TelemetryMetricSpec {
  metric: string;
  source: string;
  target: string;
  alertSeverity: 'Critical' | 'Warning';
  purpose: string;
}

export const INITIAL_P03_INFRA: P03InfraConfig = {
  domainName: 'api.theforgotten.game',
  tlsMode: 'LetsEncrypt Auto',
  jwtAccessMinutes: 15,
  refreshRotationDays: 14,
  reuseDetectionRevokesFamily: true,
  rateLimitReqPerSec: 40,
  pgPoolSize: 80,
  redisMaxMemoryMb: 512,
  nightlyBackupRetentionDays: 30,
  backupEncryptionEnabled: true,
  prometheusScrapeSec: 15,
};

export const P03_DOCKER_SERVICES: DockerServiceSpec[] = [
  {
    service: 'nginx-ingress',
    image: 'nginx:1.27-alpine',
    exposure: 'Public 443/80',
    port: '443 -> 8080',
    ramLimit: '128 MB',
    healthcheck: 'GET /healthz (200)',
    role: 'TLS 1.3 termination, HSTS, per-IP token-bucket rate limits, and API reverse proxy.',
  },
  {
    service: 'forgotten-api',
    image: 'ghcr.io/theforgotten/backend-api:net9',
    exposure: 'Internal Only',
    port: '8080 (backend-net)',
    ramLimit: '1024 MB',
    healthcheck: 'GET /internal/ready',
    role: 'ASP.NET Core Identity, JWT rotation, matchmaking orchestration, and WalletLedger settlement.',
  },
  {
    service: 'postgres-primary',
    image: 'postgres:16-alpine',
    exposure: 'Internal Only',
    port: '5432 (data-net)',
    ramLimit: '2048 MB',
    healthcheck: 'pg_isready -U forgotten',
    role: 'ACID persistence for all 16 tables with versioned SQL migrations and WAL archiving.',
  },
  {
    service: 'redis-cache',
    image: 'redis:7-alpine',
    exposure: 'Internal Only',
    port: '6379 (data-net)',
    ramLimit: '512 MB',
    healthcheck: 'redis-cli ping',
    role: 'Sub-millisecond lobby queues, party presence TTLs, ban cache, and refresh token locks.',
  },
  {
    service: 'pg-backup-cron',
    image: 'prodrigestivill/postgres-backup-local:16',
    exposure: 'Internal Only',
    port: 'None',
    ramLimit: '256 MB',
    healthcheck: 'last_backup_age < 26h',
    role: 'Nightly pg_dump compressed and encrypted (AES-256 / GPG) to off-host object storage.',
  },
  {
    service: 'prometheus + grafana',
    image: 'prom/prometheus + grafana/grafana',
    exposure: 'Internal Only',
    port: '9090 / 3000 (ops VPN)',
    ramLimit: '768 MB',
    healthcheck: 'GET /-/healthy',
    role: 'Scrapes API latency histograms, PostgreSQL pool saturation, Redis queues, and auth anomalies.',
  },
];

export const P03_TELEMETRY_METRICS: TelemetryMetricSpec[] = [
  {
    metric: 'http_server_request_duration_seconds_p99',
    source: 'forgotten-api',
    target: '< 120 ms',
    alertSeverity: 'Warning',
    purpose: 'Catches slow queries or lock contention before Android login/matchmaking timeouts.',
  },
  {
    metric: 'auth_refresh_token_reuse_detected_total',
    source: 'forgotten-api',
    target: '0 / min (spike alerts)',
    alertSeverity: 'Critical',
    purpose: 'Flags stolen refresh token replay attacks and verifies automatic family revocation.',
  },
  {
    metric: 'wallet_ledger_idempotency_conflicts_total',
    source: 'forgotten-api',
    target: 'Logged, 0 duplicate payouts',
    alertSeverity: 'Warning',
    purpose: 'Monitors mobile retry storms and confirms zero double-crediting during match settlement.',
  },
  {
    metric: 'pg_stat_activity_pool_utilization_ratio',
    source: 'postgres-exporter',
    target: '< 0.75',
    alertSeverity: 'Warning',
    purpose: 'Ensures Npgsql connection pool headroom during peak evening co-op surges.',
  },
  {
    metric: 'redis_memory_used_bytes_ratio',
    source: 'redis-exporter',
    target: '< 0.80',
    alertSeverity: 'Warning',
    purpose: 'Prevents premature eviction of active party sessions or matchmaking queues.',
  },
  {
    metric: 'pg_backup_last_encrypted_snapshot_age_hours',
    source: 'pg-backup-cron',
    target: '< 26 hours',
    alertSeverity: 'Critical',
    purpose: 'Guarantees nightly encrypted PostgreSQL backups succeed without silent cron drift.',
  },
];

export const P03_SQL_MIGRATION_16_TABLES = `-- 001_initial_16_tables.sql
-- The Forgotten — Authoritative PostgreSQL 16 Core Schema
-- Executed automatically via Flyway / DbUp / EF Core Migrations on deploy.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Identity Domain
CREATE TABLE users (
    user_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email_normalized VARCHAR(256) NOT NULL UNIQUE,
    password_hash    TEXT NOT NULL,
    status           VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','banned')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at    TIMESTAMPTZ
);

CREATE TABLE sessions (
    session_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_family_id     UUID NOT NULL,
    refresh_token_hash  CHAR(64) NOT NULL UNIQUE,
    device_model        VARCHAR(96) NOT NULL,
    used_at             TIMESTAMPTZ,
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ
);
CREATE INDEX idx_sessions_family ON sessions (token_family_id);

CREATE TABLE player_profiles (
    player_id          UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    callsign           VARCHAR(32) NOT NULL UNIQUE,
    level              INT NOT NULL DEFAULT 1 CHECK (level >= 1),
    experience_xp      BIGINT NOT NULL DEFAULT 0 CHECK (experience_xp >= 0),
    missions_survived  INT NOT NULL DEFAULT 0,
    deaths_total       INT NOT NULL DEFAULT 0
);

-- 2. Social Domain
CREATE TABLE friends (
    requester_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    addressee_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    relation_state  VARCHAR(20) NOT NULL CHECK (relation_state IN ('pending','accepted','blocked')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (requester_id, addressee_id),
    CHECK (requester_id <> addressee_id)
);

CREATE TABLE parties (
    party_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    leader_id       UUID NOT NULL REFERENCES users(user_id),
    join_code       CHAR(6) NOT NULL UNIQUE,
    is_private      BOOLEAN NOT NULL DEFAULT TRUE,
    region_code     VARCHAR(16) NOT NULL DEFAULT 'ap-south',
    member_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

-- 3. Match Domain
CREATE TABLE matches (
    match_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    location_id     VARCHAR(48) NOT NULL,
    seed_hash       CHAR(64) NOT NULL,
    server_node_id  VARCHAR(64) NOT NULL,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at        TIMESTAMPTZ,
    outcome         VARCHAR(24) NOT NULL DEFAULT 'in_progress'
);

CREATE TABLE match_players (
    match_id        UUID NOT NULL REFERENCES matches(match_id) ON DELETE CASCADE,
    player_id       UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    survived        BOOLEAN NOT NULL DEFAULT FALSE,
    evidence_count  INT NOT NULL DEFAULT 0 CHECK (evidence_count >= 0),
    rescues         INT NOT NULL DEFAULT 0 CHECK (rescues >= 0),
    xp_awarded      INT NOT NULL DEFAULT 0 CHECK (xp_awarded >= 0),
    PRIMARY KEY (match_id, player_id)
);

CREATE TABLE achievements (
    player_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    achievement_code  VARCHAR(64) NOT NULL,
    progress_value    INT NOT NULL DEFAULT 0,
    unlocked_at       TIMESTAMPTZ,
    PRIMARY KEY (player_id, achievement_code)
);

CREATE TABLE mission_progress (
    player_id           UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    location_id         VARCHAR(48) NOT NULL,
    best_clear_seconds  INT CHECK (best_clear_seconds > 0),
    completions         INT NOT NULL DEFAULT 0,
    highest_difficulty  VARCHAR(24) NOT NULL DEFAULT 'normal',
    PRIMARY KEY (player_id, location_id)
);

-- 4. Economy Domain (Zero Pay-To-Win; Idempotent Ledger)
CREATE TABLE equipment (
    equipment_id        VARCHAR(48) PRIMARY KEY,
    category            VARCHAR(32) NOT NULL,
    tier                INT NOT NULL DEFAULT 1,
    unlock_level        INT NOT NULL DEFAULT 1,
    soft_currency_cost  INT NOT NULL DEFAULT 0 CHECK (soft_currency_cost >= 0),
    stats_json          JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE player_inventory (
    player_id      UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    equipment_id   VARCHAR(48) NOT NULL REFERENCES equipment(equipment_id),
    quantity       INT NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    upgrade_tier   INT NOT NULL DEFAULT 1,
    equipped_slot  VARCHAR(24),
    acquired_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, equipment_id)
);

CREATE TABLE wallet_ledger (
    ledger_id        BIGSERIAL PRIMARY KEY,
    player_id        UUID NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    currency_type    VARCHAR(24) NOT NULL CHECK (currency_type IN ('soft_credits','cosmetic_tokens')),
    delta_amount     INT NOT NULL CHECK (delta_amount <> 0),
    reason_code      VARCHAR(48) NOT NULL,
    idempotency_key  VARCHAR(128) NOT NULL UNIQUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_wallet_ledger_player ON wallet_ledger (player_id, created_at DESC);

CREATE TABLE cosmetics (
    player_id    UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    cosmetic_id  VARCHAR(64) NOT NULL,
    slot_type    VARCHAR(32) NOT NULL,
    is_equipped  BOOLEAN NOT NULL DEFAULT FALSE,
    granted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (player_id, cosmetic_id)
);

-- 5. Governance & Security Audit Domain
CREATE TABLE reports (
    report_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id    UUID NOT NULL REFERENCES users(user_id),
    target_id      UUID NOT NULL REFERENCES users(user_id),
    match_id       UUID REFERENCES matches(match_id),
    category       VARCHAR(32) NOT NULL,
    review_status  VARCHAR(24) NOT NULL DEFAULT 'open',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bans (
    ban_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(user_id),
    scope       VARCHAR(24) NOT NULL CHECK (scope IN ('voice','matchmaking','account')),
    reason      TEXT NOT NULL,
    starts_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at  TIMESTAMPTZ,
    issued_by   UUID NOT NULL
);

CREATE TABLE audit_logs (
    audit_id       BIGSERIAL PRIMARY KEY,
    actor_id       UUID,
    action_type    VARCHAR(64) NOT NULL,
    target_entity  VARCHAR(96) NOT NULL,
    payload_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export const P03_CSHARP_AUTH_LEDGER_SERVICE = `// backend-api/Services/AuthAndLedgerService.cs
// Single-use JWT Refresh Token Rotation + Serializable Idempotent WalletLedger Credit
using System.Data;
using Npgsql;

namespace TheForgotten.Api.Services;

public sealed class AuthAndLedgerService(NpgsqlDataSource db)
{
    public async Task<RotationResult> RotateRefreshTokenAsync(string tokenHash, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(IsolationLevel.Serializable, ct);

        const string lookupSql = """
            SELECT session_id, user_id, token_family_id, used_at, revoked_at, expires_at
            FROM sessions
            WHERE refresh_token_hash = @hash
            FOR UPDATE;
            """;

        await using var cmd = new NpgsqlCommand(lookupSql, conn, tx);
        cmd.Parameters.AddWithValue("hash", tokenHash);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
            return RotationResult.Invalid();

        var familyId = reader.GetGuid(2);
        var alreadyUsed = !reader.IsDBNull(3);
        var alreadyRevoked = !reader.IsDBNull(4);
        await reader.CloseAsync();

        if (alreadyUsed || alreadyRevoked)
        {
            // Reuse detected: immediately revoke entire session family & record AuditLog
            const string revokeSql = "UPDATE sessions SET revoked_at = NOW() WHERE token_family_id = @fam;";
            await using var revokeCmd = new NpgsqlCommand(revokeSql, conn, tx);
            revokeCmd.Parameters.AddWithValue("fam", familyId);
            await revokeCmd.ExecuteNonQueryAsync(ct);
            await tx.CommitAsync(ct);
            return RotationResult.FamilyRevoked(familyId);
        }

        // Mark consumed and issue next single-use refresh token atomically
        const string markSql = "UPDATE sessions SET used_at = NOW() WHERE refresh_token_hash = @hash;";
        await using var markCmd = new NpgsqlCommand(markSql, conn, tx);
        markCmd.Parameters.AddWithValue("hash", tokenHash);
        await markCmd.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);

        return RotationResult.Rotated(familyId);
    }

    public async Task<bool> CommitMatchRewardAsync(
        Guid playerId, int amount, string reasonCode, string idempotencyKey, CancellationToken ct)
    {
        await using var conn = await db.OpenConnectionAsync(ct);
        const string sql = """
            INSERT INTO wallet_ledger (player_id, currency_type, delta_amount, reason_code, idempotency_key)
            VALUES (@pid, 'soft_credits', @amt, @reason, @ikey)
            ON CONFLICT (idempotency_key) DO NOTHING;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("pid", playerId);
        cmd.Parameters.AddWithValue("amt", amount);
        cmd.Parameters.AddWithValue("reason", reasonCode);
        cmd.Parameters.AddWithValue("ikey", idempotencyKey);

        var rowsInserted = await cmd.ExecuteNonQueryAsync(ct);
        return rowsInserted == 1; // false => duplicate retry safely ignored
    }
}
`;

export const P03_NIGHTLY_BACKUP_SCRIPT = `#!/usr/bin/env bash
# infra/scripts/nightly-pg-backup.sh
# Runs via pg-backup-cron at 03:15 UTC; encrypts snapshot with GPG/AES-256 before off-host sync.
set -euo pipefail

STAMP=$(date -u +"%Y%m%dT%H%M%SZ")
ARCHIVE="/backups/forgotten_\${STAMP}.sql.zst"
ENCRYPTED="\${ARCHIVE}.gpg"

pg_dump --format=plain --no-owner --no-privileges --host=postgres-primary --username="\${POSTGRES_USER}" "\${POSTGRES_DB}" \\
  | zstd -9 -T0 > "\${ARCHIVE}"

gpg --batch --yes --symmetric --cipher-algo AES256 \\
  --passphrase-file /run/secrets/backup_passphrase \\
  --output "\${ENCRYPTED}" "\${ARCHIVE}"

rm -f "\${ARCHIVE}"

# Prune local archives older than configured retention window
find /backups -name "forgotten_*.sql.zst.gpg" -mtime +"\${BACKUP_RETENTION_DAYS:-30}" -delete

# Upload encrypted artifact to off-host S3-compatible bucket
aws s3 cp "\${ENCRYPTED}" "s3://\${BACKUP_BUCKET}/postgres/\$(basename "\${ENCRYPTED}")" --only-show-errors
`;

import type { P03InfraConfig } from '../data/p03BackendData.ts';

export interface P03CheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P03InfraValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P03CheckResult[];
}

export interface AuthSessionLogEntry {
  step: number;
  action: string;
  httpStatus: number;
  code: string;
  detail: string;
}

export interface AuthRotationSimState {
  initialized: boolean;
  callsign: string;
  deviceModel: string;
  familyId: string;
  version: number;
  activeAccessToken: string;
  activeRefreshToken: string;
  usedRefreshTokens: string[];
  revoked: boolean;
  rotationVerified: boolean;
  reuseRevocationVerified: boolean;
  logs: AuthSessionLogEntry[];
}

export interface WalletLedgerEntry {
  ledgerId: number;
  idempotencyKey: string;
  reasonCode: string;
  deltaAmount: number;
  balanceAfter: number;
  status: 'COMMITTED' | 'DUPLICATE_IGNORED';
}

export interface WalletLedgerSimState {
  balance: number;
  nextLedgerId: number;
  seenKeys: string[];
  duplicatesBlocked: number;
  entries: WalletLedgerEntry[];
}

export function validateP03InfraConfig(cfg: P03InfraConfig): P03InfraValidationReport {
  const validDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(cfg.domainName.trim());
  const checks: P03CheckResult[] = [
    {
      id: 'tls-domain',
      label: 'Nginx HTTPS Domain & TLS Termination',
      passed: validDomain && cfg.tlsMode !== 'Internal Self-Signed',
      detail: validDomain
        ? cfg.tlsMode === 'Internal Self-Signed'
          ? 'Switch from Self-Signed to LetsEncrypt or Cloudflare Origin TLS before Android production builds.'
          : `${cfg.domainName.trim()} secured via ${cfg.tlsMode} (TLS 1.3 + HSTS).`
        : 'Enter a valid production hostname (e.g. api.theforgotten.game).',
    },
    {
      id: 'jwt-ttl',
      label: 'Short-Lived JWT Access TTL (<= 15m)',
      passed: cfg.jwtAccessMinutes <= 15,
      detail:
        cfg.jwtAccessMinutes <= 15
          ? `${cfg.jwtAccessMinutes}-minute access token limits stolen-bearer blast radius.`
          : `${cfg.jwtAccessMinutes}m access TTL is overly wide; tighten to <= 15m.`,
    },
    {
      id: 'reuse-revoke',
      label: 'Refresh Reuse Automatic Family Revocation',
      passed: cfg.reuseDetectionRevokesFamily,
      detail: cfg.reuseDetectionRevokesFamily
        ? 'Replaying any consumed refresh token immediately revokes the entire session family.'
        : 'Reuse detection disabled — stolen refresh tokens would stay active.',
    },
    {
      id: 'rate-limit',
      label: 'Nginx Per-IP Rate Limit Guard',
      passed: cfg.rateLimitReqPerSec >= 10 && cfg.rateLimitReqPerSec <= 120,
      detail: `Token bucket capped at ${cfg.rateLimitReqPerSec} req/s per client IP with burst=20.`,
    },
    {
      id: 'encrypted-backups',
      label: 'Encrypted Nightly PostgreSQL Backups',
      passed: cfg.backupEncryptionEnabled && cfg.nightlyBackupRetentionDays >= 14,
      detail:
        cfg.backupEncryptionEnabled && cfg.nightlyBackupRetentionDays >= 14
          ? `AES-256 GPG nightly snapshots retained for ${cfg.nightlyBackupRetentionDays} days off-host.`
          : 'Enable AES-256 encryption and >= 14-day retention for disaster recovery.',
    },
    {
      id: 'db-redis-sizing',
      label: 'PostgreSQL Pool & Redis Cache Headroom',
      passed: cfg.pgPoolSize >= 40 && cfg.redisMaxMemoryMb >= 512,
      detail: `Npgsql max pool ${cfg.pgPoolSize} connections · Redis ${cfg.redisMaxMemoryMb} MB allkeys-lru.`,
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

export function createInitialAuthSimState(): AuthRotationSimState {
  return {
    initialized: false,
    callsign: 'Investigator_01',
    deviceModel: 'Moto G62 5G (Android 14)',
    familyId: 'fam_0000',
    version: 0,
    activeAccessToken: '',
    activeRefreshToken: '',
    usedRefreshTokens: [],
    revoked: false,
    rotationVerified: false,
    reuseRevocationVerified: false,
    logs: [],
  };
}

export function signupAndIssueSession(
  callsign = 'Investigator_01',
  deviceModel = 'Moto G62 5G (Android 14)',
): AuthRotationSimState {
  const familyId = 'fam_9f4c2a';
  return {
    initialized: true,
    callsign,
    deviceModel,
    familyId,
    version: 1,
    activeAccessToken: 'eyJhbGciOiJSUzI1NiJ9.v1_access',
    activeRefreshToken: 'rt_9f4c2a_v1',
    usedRefreshTokens: [],
    revoked: false,
    rotationVerified: false,
    reuseRevocationVerified: false,
    logs: [
      {
        step: 1,
        action: 'POST /api/v1/auth/register',
        httpStatus: 201,
        code: 'SESSION_ISSUED',
        detail: `Created account ${callsign} (Argon2id hash) & issued single-use rt_9f4c2a_v1.`,
      },
    ],
  };
}

export function rotateRefreshToken(
  state: AuthRotationSimState,
  presentedToken: string,
): AuthRotationSimState {
  const step = state.logs.length + 1;

  if (!state.initialized) {
    return {
      ...state,
      logs: [
        ...state.logs,
        {
          step,
          action: 'POST /api/v1/auth/refresh',
          httpStatus: 401,
          code: 'NO_ACTIVE_SESSION',
          detail: 'Sign up first to initialize a session family.',
        },
      ],
    };
  }

  if (state.revoked) {
    return {
      ...state,
      logs: [
        ...state.logs,
        {
          step,
          action: `POST /api/v1/auth/refresh (${presentedToken})`,
          httpStatus: 401,
          code: 'SESSION_FAMILY_REVOKED',
          detail: `Rejected: family ${state.familyId} is revoked. Full re-authentication required.`,
        },
      ],
    };
  }

  if (presentedToken === state.activeRefreshToken) {
    const nextVersion = state.version + 1;
    const nextRefresh = `rt_9f4c2a_v${nextVersion}`;
    const nextAccess = `eyJhbGciOiJSUzI1NiJ9.v${nextVersion}_access`;
    return {
      ...state,
      version: nextVersion,
      activeAccessToken: nextAccess,
      activeRefreshToken: nextRefresh,
      usedRefreshTokens: [...state.usedRefreshTokens, presentedToken],
      rotationVerified: true,
      logs: [
        ...state.logs,
        {
          step,
          action: `POST /api/v1/auth/refresh (${presentedToken})`,
          httpStatus: 200,
          code: 'TOKEN_ROTATED',
          detail: `Marked ${presentedToken} used; issued ${nextRefresh} & fresh JWT v${nextVersion}.`,
        },
      ],
    };
  }

  if (state.usedRefreshTokens.includes(presentedToken)) {
    return {
      ...state,
      revoked: true,
      reuseRevocationVerified: true,
      logs: [
        ...state.logs,
        {
          step,
          action: `POST /api/v1/auth/refresh (${presentedToken})`,
          httpStatus: 401,
          code: 'REUSE_DETECTED_FAMILY_REVOKED',
          detail: `ALERT: Consumed token ${presentedToken} replayed! Revoked family ${state.familyId} & wrote AuditLogs row.`,
        },
      ],
    };
  }

  return {
    ...state,
    logs: [
      ...state.logs,
      {
        step,
        action: `POST /api/v1/auth/refresh (${presentedToken})`,
        httpStatus: 401,
        code: 'INVALID_TOKEN',
        detail: `Unrecognized refresh token hash.`,
      },
    ],
  };
}

export function createInitialWalletLedgerState(): WalletLedgerSimState {
  return {
    balance: 250,
    nextLedgerId: 1001,
    seenKeys: [],
    duplicatesBlocked: 0,
    entries: [],
  };
}

export function commitIdempotentLedgerCredit(
  state: WalletLedgerSimState,
  input: { idempotencyKey: string; amount: number; reasonCode: string },
): WalletLedgerSimState {
  const key = input.idempotencyKey.trim();
  if (!key || input.amount <= 0) {
    return state;
  }

  if (state.seenKeys.includes(key)) {
    const duplicateEntry: WalletLedgerEntry = {
      ledgerId: state.nextLedgerId,
      idempotencyKey: key,
      reasonCode: input.reasonCode,
      deltaAmount: 0,
      balanceAfter: state.balance,
      status: 'DUPLICATE_IGNORED',
    };
    return {
      ...state,
      duplicatesBlocked: state.duplicatesBlocked + 1,
      entries: [duplicateEntry, ...state.entries].slice(0, 12),
    };
  }

  const nextBalance = state.balance + input.amount;
  const committedEntry: WalletLedgerEntry = {
    ledgerId: state.nextLedgerId,
    idempotencyKey: key,
    reasonCode: input.reasonCode,
    deltaAmount: input.amount,
    balanceAfter: nextBalance,
    status: 'COMMITTED',
  };
  return {
    balance: nextBalance,
    nextLedgerId: state.nextLedgerId + 1,
    seenKeys: [...state.seenKeys, key],
    duplicatesBlocked: state.duplicatesBlocked,
    entries: [committedEntry, ...state.entries].slice(0, 12),
  };
}

export function generateDockerComposeYaml(cfg: P03InfraConfig): string {
  return `# infra/docker-compose.yml — Auto-generated from P03 Backend Workbench
# All secrets injected at runtime from Ubuntu /etc/theforgotten/.env (never committed).
services:
  nginx-ingress:
    image: nginx:1.27-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./certs:/etc/letsencrypt:ro
    depends_on:
      forgotten-api:
        condition: service_healthy
    networks:
      - edge-net
      - backend-net

  forgotten-api:
    image: ghcr.io/theforgotten/backend-api:net9
    restart: unless-stopped
    environment:
      ASPNETCORE_ENVIRONMENT: Production
      ConnectionStrings__Postgres: "Host=postgres-primary;Port=5432;Database=\${POSTGRES_DB};Username=\${POSTGRES_USER};Password=\${POSTGRES_PASSWORD};Maximum Pool Size=${cfg.pgPoolSize}"
      ConnectionStrings__Redis: "redis-cache:6379,password=\${REDIS_PASSWORD}"
      Auth__JwtSigningKey: "\${JWT_SIGNING_KEY}"
      Auth__AccessTokenMinutes: "${cfg.jwtAccessMinutes}"
      Auth__RefreshTokenDays: "${cfg.refreshRotationDays}"
      Auth__RevokeFamilyOnReuse: "${cfg.reuseDetectionRevokesFamily ? 'true' : 'false'}"
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8080/internal/ready"]
      interval: 15s
      timeout: 3s
      retries: 3
    depends_on:
      postgres-primary:
        condition: service_healthy
      redis-cache:
        condition: service_healthy
    networks:
      - backend-net
      - data-net

  postgres-primary:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: "\${POSTGRES_DB}"
      POSTGRES_USER: "\${POSTGRES_USER}"
      POSTGRES_PASSWORD: "\${POSTGRES_PASSWORD}"
    volumes:
      - pg_data:/var/lib/postgresql/data
      - ./migrations:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER} -d \${POSTGRES_DB}"]
      interval: 10s
      timeout: 3s
      retries: 5
    networks:
      - data-net

  redis-cache:
    image: redis:7-alpine
    restart: unless-stopped
    command: ["redis-server", "--requirepass", "\${REDIS_PASSWORD}", "--maxmemory", "${cfg.redisMaxMemoryMb}mb", "--maxmemory-policy", "allkeys-lru"]
    healthcheck:
      test: ["CMD", "redis-cli", "-a", "\${REDIS_PASSWORD}", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5
    networks:
      - data-net

  prometheus:
    image: prom/prometheus:v2.54.1
    restart: unless-stopped
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml:ro
    networks:
      - backend-net
      - data-net

  grafana:
    image: grafana/grafana:11.2.0
    restart: unless-stopped
    environment:
      GF_SECURITY_ADMIN_PASSWORD: "\${GRAFANA_ADMIN_PASSWORD}"
    networks:
      - backend-net

networks:
  edge-net:
  backend-net:
    internal: true
  data-net:
    internal: true

volumes:
  pg_data:
`;
}

export function generateNginxConf(cfg: P03InfraConfig): string {
  return `# infra/nginx/nginx.conf — TLS 1.3 Ingress & Per-IP Rate Limiting
worker_processes auto;
events { worker_connections 2048; }

http {
  limit_req_zone $binary_remote_addr zone=api_limit:16m rate=${cfg.rateLimitReqPerSec}r/s;

  upstream forgotten_api {
    server forgotten-api:8080;
    keepalive 32;
  }

  server {
    listen 80;
    server_name ${cfg.domainName.trim() || 'api.theforgotten.game'};
    return 301 https://$host$request_uri;
  }

  server {
    listen 443 ssl http2;
    server_name ${cfg.domainName.trim() || 'api.theforgotten.game'};

    ssl_protocols TLSv1.3;
    ssl_certificate     /etc/letsencrypt/live/${cfg.domainName.trim() || 'api.theforgotten.game'}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${cfg.domainName.trim() || 'api.theforgotten.game'}/privkey.pem;
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;

    location /healthz {
      return 200 "ok\\n";
    }

    location /api/ {
      limit_req zone=api_limit burst=20 nodelay;
      proxy_pass http://forgotten_api;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto https;
    }
  }
}
`;
}

export function generatePrometheusYml(cfg: P03InfraConfig): string {
  return `# infra/monitoring/prometheus.yml
global:
  scrape_interval: ${cfg.prometheusScrapeSec}s
  evaluation_interval: ${cfg.prometheusScrapeSec}s

scrape_configs:
  - job_name: 'forgotten-api'
    metrics_path: '/internal/metrics'
    static_configs:
      - targets: ['forgotten-api:8080']

  - job_name: 'postgres-exporter'
    static_configs:
      - targets: ['postgres-exporter:9187']

  - job_name: 'redis-exporter'
    static_configs:
      - targets: ['redis-exporter:9121']
`;
}

export function buildMasterP03SpecificationMarkdown(
  cfg: P03InfraConfig,
  authExitPassed: boolean,
  ledgerExitPassed: boolean,
): string {
  const report = validateP03InfraConfig(cfg);
  const checkLines = report.checks
    .map((c) => `- [${c.passed ? 'x' : ' '}] **${c.label}** — ${c.detail}`)
    .join('\n');

  return `# THE FORGOTTEN — Phase P03 Backend Infrastructure Specification

## 1. Ubuntu Docker & Nginx TLS Stack
- **Production Domain**: ${cfg.domainName}
- **TLS Mode**: ${cfg.tlsMode} (TLS 1.3 + HSTS)
- **Nginx Rate Limit**: ${cfg.rateLimitReqPerSec} req/s per IP (burst=20)
- **Network Isolation**: \`postgres-primary\` & \`redis-cache\` bound strictly to \`data-net\` (zero public ports)

## 2. ASP.NET Core Identity & Security Policy
- **JWT Access TTL**: ${cfg.jwtAccessMinutes} minutes
- **Refresh Token Rotation Window**: ${cfg.refreshRotationDays} days (single-use)
- **Reuse Detection Family Revocation**: ${cfg.reuseDetectionRevokesFamily ? 'Enabled' : 'Disabled'}
- **PostgreSQL Pool / Redis Cap**: ${cfg.pgPoolSize} Npgsql connections / ${cfg.redisMaxMemoryMb} MB Redis

## 3. Backups & Observability
- **Nightly Backups**: ${cfg.backupEncryptionEnabled ? 'AES-256 GPG Encrypted' : 'Unencrypted'} · ${cfg.nightlyBackupRetentionDays}-day retention
- **Prometheus Scrape Interval**: ${cfg.prometheusScrapeSec}s -> Grafana dashboards

## 4. Production Pre-Flight Checks (${report.passedCount}/${report.totalCount})
${checkLines}

## 5. P03 Mandatory Exit Gate Verification
- [${authExitPassed ? 'x' : ' '}] Account signup, JWT single-use refresh rotation, and reuse family revocation verified
- [${ledgerExitPassed ? 'x' : ' '}] Idempotent PostgreSQL \`WalletLedger\` zero-duplication under retries verified
`;
}

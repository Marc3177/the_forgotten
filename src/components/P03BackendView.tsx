import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  KeyRound,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  P03_CSHARP_AUTH_LEDGER_SERVICE,
  P03_DOCKER_SERVICES,
  P03_NIGHTLY_BACKUP_SCRIPT,
  P03_SQL_MIGRATION_16_TABLES,
  P03_TELEMETRY_METRICS,
  type P03InfraConfig,
  type P03TlsMode,
} from '../data/p03BackendData';
import {
  buildMasterP03SpecificationMarkdown,
  commitIdempotentLedgerCredit,
  createInitialAuthSimState,
  createInitialWalletLedgerState,
  generateDockerComposeYaml,
  generateNginxConf,
  generatePrometheusYml,
  rotateRefreshToken,
  signupAndIssueSession,
  validateP03InfraConfig,
  type AuthRotationSimState,
  type WalletLedgerSimState,
} from '../utils/p03Logic';

type P03ArtifactTab =
  | 'compose'
  | 'nginx'
  | 'sql'
  | 'csharp'
  | 'backup'
  | 'prometheus';

interface P03BackendViewProps {
  config: P03InfraConfig;
  onUpdateConfig: (patch: Partial<P03InfraConfig>) => void;
  onResetP03: () => void;
  onNavigateSchema: () => void;
}

export const P03BackendView: React.FC<P03BackendViewProps> = ({
  config,
  onUpdateConfig,
  onResetP03,
  onNavigateSchema,
}) => {
  const [authSim, setAuthSim] = useState<AuthRotationSimState>(createInitialAuthSimState);
  const [ledgerSim, setLedgerSim] = useState<WalletLedgerSimState>(
    createInitialWalletLedgerState,
  );
  const [selectedArtifact, setSelectedArtifact] = useState<P03ArtifactTab>('compose');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const infraValidation = useMemo(() => validateP03InfraConfig(config), [config]);
  const dockerComposeContent = useMemo(() => generateDockerComposeYaml(config), [config]);
  const nginxConfContent = useMemo(() => generateNginxConf(config), [config]);
  const prometheusContent = useMemo(() => generatePrometheusYml(config), [config]);

  const authExitPassed = authSim.rotationVerified && authSim.reuseRevocationVerified;
  const ledgerExitPassed =
    ledgerSim.seenKeys.length >= 1 && ledgerSim.duplicatesBlocked >= 1;

  const masterMarkdown = useMemo(
    () => buildMasterP03SpecificationMarkdown(config, authExitPassed, ledgerExitPassed),
    [config, authExitPassed, ledgerExitPassed],
  );

  const artifacts: {
    id: P03ArtifactTab;
    label: string;
    filename: string;
    summary: string;
    content: string;
  }[] = useMemo(
    () => [
      {
        id: 'compose',
        label: 'docker-compose.yml',
        filename: 'infra/docker-compose.yml',
        summary: 'Live-configured 6-service Ubuntu Docker stack with internal DB network isolation.',
        content: dockerComposeContent,
      },
      {
        id: 'nginx',
        label: 'nginx.conf',
        filename: 'infra/nginx/nginx.conf',
        summary: 'TLS 1.3 ingress, HSTS headers, and per-IP token-bucket API rate limiting.',
        content: nginxConfContent,
      },
      {
        id: 'sql',
        label: '001_initial_16_tables.sql',
        filename: 'backend-api/Migrations/001_initial_16_tables.sql',
        summary: 'Complete 16-table PostgreSQL 16 schema with constraints and unique WalletLedger key.',
        content: P03_SQL_MIGRATION_16_TABLES,
      },
      {
        id: 'csharp',
        label: 'AuthAndLedgerService.cs',
        filename: 'backend-api/Services/AuthAndLedgerService.cs',
        summary: 'ASP.NET Core Identity single-use JWT rotation + ON CONFLICT WalletLedger settlement.',
        content: P03_CSHARP_AUTH_LEDGER_SERVICE,
      },
      {
        id: 'backup',
        label: 'nightly-pg-backup.sh',
        filename: 'infra/scripts/nightly-pg-backup.sh',
        summary: 'Automated zstd + AES-256 GPG encrypted nightly pg_dump to off-host storage.',
        content: P03_NIGHTLY_BACKUP_SCRIPT,
      },
      {
        id: 'prometheus',
        label: 'prometheus.yml',
        filename: 'infra/monitoring/prometheus.yml',
        summary: 'Metrics scrape config for ASP.NET Core, PostgreSQL exporter, and Redis exporter.',
        content: prometheusContent,
      },
    ],
    [dockerComposeContent, nginxConfContent, prometheusContent],
  );

  const activeArtifact =
    artifacts.find((a) => a.id === selectedArtifact) ?? artifacts[0];

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback visual confirmation in restricted iframe contexts
    }
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2200);
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runFullAuthReplaySuite = () => {
    const s1 = signupAndIssueSession('Investigator_01', 'Moto G62 5G (Android 14)');
    const s2 = rotateRefreshToken(s1, 'rt_9f4c2a_v1');
    const s3 = rotateRefreshToken(s2, 'rt_9f4c2a_v1');
    setAuthSim(s3);
  };

  const runRetryStormLedgerTest = () => {
    setLedgerSim((prev) => {
      let next = commitIdempotentLedgerCredit(prev, {
        idempotencyKey: 'match-asylum-001-p1',
        amount: 150,
        reasonCode: 'MATCH_EXTRACTION_WIN',
      });
      next = commitIdempotentLedgerCredit(next, {
        idempotencyKey: 'match-asylum-001-p1',
        amount: 150,
        reasonCode: 'MATCH_EXTRACTION_WIN',
      });
      next = commitIdempotentLedgerCredit(next, {
        idempotencyKey: 'match-asylum-001-p1',
        amount: 150,
        reasonCode: 'MATCH_EXTRACTION_WIN',
      });
      return next;
    });
  };

  return (
    <div className="space-y-16 pb-20 pt-6">
      {/* Header & Top Action Bar */}
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#1E222B] pb-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9AA1AC]">
              <span>Phase P03 Deliverable</span>
              <span aria-hidden="true">·</span>
              <span>ASP.NET Core Identity &amp; JWT</span>
              <span aria-hidden="true">·</span>
              <span>PostgreSQL 16 + Redis</span>
              <span aria-hidden="true">·</span>
              <span>Ubuntu Docker + Nginx TLS</span>
            </div>
            <h1 className="font-display text-4xl md:text-5xl font-bold text-[#F5F3EE]">
              Backend Infrastructure &amp; Ledger Authority
            </h1>
            <p className="text-sm text-[#A9AFBA] max-w-2xl leading-relaxed">
              Configure the self-hostable Ubuntu Docker Compose stack, validate Nginx TLS and encrypted nightly backups, and run the mandatory P03 exit-gate tests for JWT refresh-token reuse revocation and idempotent WalletLedger settlement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onNavigateSchema}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              Inspect 16-Table Schema
            </button>
            <button
              type="button"
              onClick={() => copyText('p03-md', masterMarkdown)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedId === 'p03-md' ? (
                <Check className="w-3.5 h-3.5 text-[#6AB882]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'p03-md' ? 'Copied P03 Spec' : 'Copy P03 Spec'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile('THE_FORGOTTEN_P03_Backend_Infrastructure.md', masterMarkdown)
              }
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#C4C8D0] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .md
            </button>
            <button
              type="button"
              onClick={onResetP03}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#101318] border border-[#232833] text-[#9AA1AC] hover:text-[#F4F1EB] transition-colors whitespace-nowrap cursor-pointer"
              title="Reset P03 defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Quantitative Readiness Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F242D] border border-[#1F242D]">
          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Ubuntu Container Stack</div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB] tabular-nums">
              {P03_DOCKER_SERVICES.length} Services · TLS 1.3
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC]">
              Zero public DB/Redis ports
            </div>
          </div>

          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Infra Pre-Flight Gate</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold tabular-nums ${
                infraValidation.ready ? 'text-[#6AB882]' : 'text-[#D65A4E]'
              }`}
              data-testid="p03-infra-status"
            >
              {infraValidation.passedCount}/{infraValidation.totalCount}{' '}
              {infraValidation.ready ? 'Ready' : 'Needs Fix'}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] truncate">
              {config.domainName}
            </div>
          </div>

          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">JWT Rotation Exit Gate</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold ${
                authExitPassed ? 'text-[#6AB882]' : 'text-[#D99B43]'
              }`}
              data-testid="p03-auth-gate"
            >
              {authExitPassed ? 'Passed' : 'Pending Test'}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC]">
              Single-use + reuse revocation
            </div>
          </div>

          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">WalletLedger Exit Gate</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold ${
                ledgerExitPassed ? 'text-[#6AB882]' : 'text-[#D99B43]'
              }`}
              data-testid="p03-ledger-gate"
            >
              {ledgerExitPassed ? 'Passed' : 'Pending Test'}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              {ledgerSim.duplicatesBlocked} duplicate retries blocked
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 01: INTERACTIVE P03 EXIT GATE VERIFICATION LAB               */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            01. Mandatory Exit Gate Verification Lab
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Execute live state-machine simulations for P03&apos;s two security invariants: single-use JWT refresh rotation with theft family revocation, and idempotent WalletLedger match payouts.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Verification Card A: JWT Refresh Token Rotation & Reuse Revocation */}
          <div className="bg-[#101318] border border-[#222732] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-2xl font-semibold text-[#F4F1EB]">
                  <KeyRound className="w-5 h-5 text-[#D99B43]" />
                  JWT Refresh Rotation &amp; Reuse Detection
                </div>
                <span
                  className={`font-mono text-xs ${
                    authExitPassed ? 'text-[#6AB882]' : 'text-[#D99B43]'
                  }`}
                >
                  {authExitPassed ? 'VERIFIED' : authSim.revoked ? 'REVOKED' : 'READY'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-[#0A0C10] border border-[#1E232D] p-3 text-xs font-mono">
                <div>
                  <div className="text-[#7E8591]">Active Refresh Token</div>
                  <div className="mt-0.5 text-[#E6E4DF] truncate">
                    {authSim.initialized
                      ? authSim.revoked
                        ? 'NONE (FAMILY REVOKED)'
                        : authSim.activeRefreshToken
                      : 'Not issued'}
                  </div>
                </div>
                <div>
                  <div className="text-[#7E8591]">Consumed History</div>
                  <div className="mt-0.5 text-[#D99B43] tabular-nums">
                    {authSim.usedRefreshTokens.length} used · Family {authSim.familyId}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAuthSim(signupAndIssueSession())}
                  className="px-3 py-2 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                >
                  1. Sign Up
                </button>
                <button
                  type="button"
                  disabled={!authSim.initialized || authSim.revoked}
                  onClick={() =>
                    setAuthSim((s) => rotateRefreshToken(s, s.activeRefreshToken))
                  }
                  className="px-3 py-2 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] disabled:opacity-40 cursor-pointer"
                >
                  2. Rotate Token
                </button>
                <button
                  type="button"
                  disabled={authSim.usedRefreshTokens.length === 0}
                  onClick={() =>
                    setAuthSim((s) => rotateRefreshToken(s, s.usedRefreshTokens[0]))
                  }
                  className="px-3 py-2 text-xs font-mono bg-[#1D1214] border border-[#6E2D2D] text-[#E6A29B] hover:border-[#D65A4E] disabled:opacity-40 cursor-pointer"
                >
                  3. Replay Old Token
                </button>
                <button
                  type="button"
                  onClick={runFullAuthReplaySuite}
                  className="px-3 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] cursor-pointer ml-auto"
                >
                  Run Full Auth Test
                </button>
              </div>
            </div>

            <div className="bg-[#090B0F] border border-[#1B202A] p-3.5 space-y-2 max-h-48 overflow-y-auto font-mono text-[11px]">
              {authSim.logs.length === 0 ? (
                <div className="text-[#7E8591]">
                  Click &ldquo;1. Sign Up&rdquo; or &ldquo;Run Full Auth Test&rdquo; to inspect live Sessions + AuditLogs rotation traces.
                </div>
              ) : (
                authSim.logs.map((entry) => (
                  <div
                    key={entry.step}
                    className="border-b border-[#171B24] pb-2 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#CFD4DC] truncate">{entry.action}</span>
                      <span
                        className={
                          entry.httpStatus < 300 ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                        }
                      >
                        {entry.httpStatus} {entry.code}
                      </span>
                    </div>
                    <div className="text-[#8E95A1] mt-0.5">{entry.detail}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Verification Card B: Idempotent WalletLedger Settlement */}
          <div className="bg-[#101318] border border-[#222732] p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display text-2xl font-semibold text-[#F4F1EB]">
                  <ShieldCheck className="w-5 h-5 text-[#D99B43]" />
                  Idempotent WalletLedger Settlement
                </div>
                <span
                  className={`font-mono text-xs ${
                    ledgerExitPassed ? 'text-[#6AB882]' : 'text-[#D99B43]'
                  }`}
                >
                  {ledgerExitPassed ? 'ZERO DUPLICATES' : 'READY'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 bg-[#0A0C10] border border-[#1E232D] p-3 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-[#7E8591]">Soft Balance</div>
                  <div
                    className="mt-0.5 text-lg font-semibold text-[#F4F1EB]"
                    data-testid="p03-wallet-balance"
                  >
                    {ledgerSim.balance} cr
                  </div>
                </div>
                <div>
                  <div className="text-[#7E8591]">Unique Keys</div>
                  <div className="mt-0.5 text-lg font-semibold text-[#D99B43]">
                    {ledgerSim.seenKeys.length}
                  </div>
                </div>
                <div>
                  <div className="text-[#7E8591]">Retries Blocked</div>
                  <div className="mt-0.5 text-lg font-semibold text-[#6AB882]">
                    {ledgerSim.duplicatesBlocked}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLedgerSim((s) =>
                      commitIdempotentLedgerCredit(s, {
                        idempotencyKey: 'match-asylum-001-p1',
                        amount: 150,
                        reasonCode: 'MATCH_EXTRACTION_WIN',
                      }),
                    )
                  }
                  className="px-3 py-2 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                >
                  Commit Asylum (+150)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLedgerSim((s) =>
                      commitIdempotentLedgerCredit(s, {
                        idempotencyKey: 'match-manor-002-p1',
                        amount: 200,
                        reasonCode: 'MATCH_EXTRACTION_WIN',
                      }),
                    )
                  }
                  className="px-3 py-2 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                >
                  Commit Manor (+200)
                </button>
                <button
                  type="button"
                  onClick={runRetryStormLedgerTest}
                  className="px-3 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] cursor-pointer ml-auto"
                >
                  Simulate 3x Retry Storm
                </button>
              </div>
            </div>

            <div className="bg-[#090B0F] border border-[#1B202A] p-3.5 space-y-2 max-h-48 overflow-y-auto font-mono text-[11px]">
              {ledgerSim.entries.length === 0 ? (
                <div className="text-[#7E8591]">
                  Click &ldquo;Simulate 3x Retry Storm&rdquo; to prove PostgreSQL UNIQUE(idempotency_key) blocks duplicate rewards under network retries.
                </div>
              ) : (
                ledgerSim.entries.map((row, idx) => (
                  <div
                    key={`${row.ledgerId}-${idx}`}
                    className="flex items-center justify-between gap-2 border-b border-[#171B24] pb-1.5 last:border-b-0 last:pb-0 tabular-nums"
                  >
                    <span className="text-[#CFD4DC] truncate">{row.idempotencyKey}</span>
                    <span
                      className={
                        row.status === 'COMMITTED'
                          ? 'text-[#6AB882] whitespace-nowrap'
                          : 'text-[#D99B43] whitespace-nowrap'
                      }
                    >
                      {row.status === 'COMMITTED'
                        ? `+${row.deltaAmount} -> ${row.balanceAfter}`
                        : '200 IGNORED (0 delta)'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 02: UBUNTU DOCKER, NGINX TLS & BACKUP CONFIGURATOR           */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            02. Ubuntu Stack, TLS Security &amp; Backup Policy
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Tune production security limits, PostgreSQL pools, and encrypted backup retention. Live changes update the generated Docker, Nginx, and Prometheus manifests below.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-4 text-xs font-mono">
            <label className="block space-y-1">
              <span className="text-[#8E95A1]">Production API Hostname</span>
              <input
                type="text"
                value={config.domainName}
                onChange={(e) => onUpdateConfig({ domainName: e.target.value })}
                className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[#8E95A1] block">Nginx TLS Mode</span>
                <select
                  value={config.tlsMode}
                  onChange={(e) =>
                    onUpdateConfig({ tlsMode: e.target.value as P03TlsMode })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value="LetsEncrypt Auto">LetsEncrypt Auto</option>
                  <option value="Cloudflare Origin TLS">Cloudflare Origin TLS</option>
                  <option value="Internal Self-Signed">Internal Self-Signed</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#8E95A1] block">JWT Access TTL</span>
                <select
                  value={config.jwtAccessMinutes}
                  onChange={(e) =>
                    onUpdateConfig({
                      jwtAccessMinutes: Number(e.target.value) as 5 | 10 | 15 | 30,
                    })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value={5}>5 min (Strict)</option>
                  <option value={10}>10 min</option>
                  <option value={15}>15 min (Balanced)</option>
                  <option value={30}>30 min (Wide)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#8E95A1] block">Redis Memory Cap</span>
                <select
                  value={config.redisMaxMemoryMb}
                  onChange={(e) =>
                    onUpdateConfig({
                      redisMaxMemoryMb: Number(e.target.value) as 256 | 512 | 1024 | 2048,
                    })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value={256}>256 MB</option>
                  <option value={512}>512 MB (Recommended)</option>
                  <option value={1024}>1024 MB</option>
                  <option value={2048}>2048 MB</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#8E95A1] block">Backup Retention</span>
                <select
                  value={config.nightlyBackupRetentionDays}
                  onChange={(e) =>
                    onUpdateConfig({
                      nightlyBackupRetentionDays: Number(e.target.value) as
                        | 7
                        | 14
                        | 30
                        | 90,
                    })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days (Recommended)</option>
                  <option value={90}>90 days</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <div className="flex justify-between tabular-nums">
                <span className="text-[#B3B8C2]">Nginx Per-IP Rate Limit</span>
                <span className="text-[#D99B43]">{config.rateLimitReqPerSec} req/s</span>
              </div>
              <input
                type="range"
                min={10}
                max={120}
                step={5}
                value={config.rateLimitReqPerSec}
                onChange={(e) =>
                  onUpdateConfig({ rateLimitReqPerSec: Number(e.target.value) })
                }
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between tabular-nums">
                <span className="text-[#B3B8C2]">PostgreSQL Npgsql Max Pool</span>
                <span className="text-[#E6E4DF]">{config.pgPoolSize} conns</span>
              </div>
              <input
                type="range"
                min={20}
                max={200}
                step={10}
                value={config.pgPoolSize}
                onChange={(e) => onUpdateConfig({ pgPoolSize: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <div className="pt-2 border-t border-[#1E222B] space-y-2.5 font-sans">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[#C4C8D0]">
                  Revoke Entire Session Family on Refresh Reuse
                </span>
                <input
                  type="checkbox"
                  checked={config.reuseDetectionRevokesFamily}
                  onChange={(e) =>
                    onUpdateConfig({ reuseDetectionRevokesFamily: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#D99B43] cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-[#C4C8D0]">
                  Encrypt Nightly PostgreSQL Backups (AES-256 GPG)
                </span>
                <input
                  type="checkbox"
                  checked={config.backupEncryptionEnabled}
                  onChange={(e) =>
                    onUpdateConfig({ backupEncryptionEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#D99B43] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-[#1E222B] pb-3">
              <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
                Production Security &amp; Deployment Gate
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 font-mono text-xs ${
                  infraValidation.ready ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                }`}
              >
                {infraValidation.ready ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                {infraValidation.passedCount}/{infraValidation.totalCount} Passed
              </span>
            </div>

            <div className="divide-y divide-[#1A1F28]">
              {infraValidation.checks.map((chk) => (
                <div key={chk.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-[#E6E4DF]">{chk.label}</div>
                    <div className="mt-0.5 text-xs text-[#9AA1AC]">{chk.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-xs shrink-0 ${
                      chk.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                    }`}
                  >
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 03: CONTAINER TOPOLOGY & PROMETHEUS / GRAFANA TELEMETRY      */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2 font-display text-2xl font-semibold text-[#F4F1EB]">
              <Server className="w-5 h-5 text-[#D99B43]" />
              03. Self-Hostable Ubuntu Docker Services
            </div>
            <div className="bg-[#101318] border border-[#222732] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E222B] text-[#8E95A1] font-mono">
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Exposure</th>
                    <th className="py-3 px-4">RAM</th>
                    <th className="py-3 px-4">Healthcheck</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1F28]">
                  {P03_DOCKER_SERVICES.map((svc) => (
                    <tr key={svc.service} className="hover:bg-[#141820]/70">
                      <td className="py-3 px-4">
                        <div className="font-mono font-medium text-[#E6E4DF]">
                          {svc.service}
                        </div>
                        <div className="text-[11px] text-[#8E95A1] mt-0.5">{svc.role}</div>
                      </td>
                      <td
                        className={`py-3 px-4 font-mono whitespace-nowrap ${
                          svc.exposure === 'Public 443/80'
                            ? 'text-[#D99B43]'
                            : 'text-[#6AB882]'
                        }`}
                      >
                        {svc.exposure}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#CFD4DC] whitespace-nowrap">
                        {svc.ramLimit}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#9AA1AC] whitespace-nowrap">
                        {svc.healthcheck}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2 font-display text-2xl font-semibold text-[#F4F1EB]">
              <Activity className="w-5 h-5 text-[#D99B43]" />
              Prometheus &amp; Grafana Alerts
            </div>
            <div className="bg-[#101318] border border-[#222732] divide-y divide-[#1A1F28]">
              {P03_TELEMETRY_METRICS.map((m) => (
                <div key={m.metric} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="text-[#E6E4DF] truncate">{m.metric}</span>
                    <span
                      className={
                        m.alertSeverity === 'Critical'
                          ? 'text-[#D65A4E] shrink-0'
                          : 'text-[#D99B43] shrink-0'
                      }
                    >
                      {m.target}
                    </span>
                  </div>
                  <p className="text-xs text-[#9AA1AC] leading-relaxed">{m.purpose}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 04: READY-TO-DEPLOY INFRASTRUCTURE & SQL ARTIFACTS           */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            04. Deployable Docker, Nginx, PostgreSQL &amp; C# Artifacts
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Copy or download production starter files directly into your Ubuntu deployment host and ASP.NET Core repository. Zero hardcoded secrets.
          </p>
        </div>

        <div className="bg-[#0C0F14] border border-[#222732]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#1E222B]">
            <div
              className="flex flex-wrap items-center gap-1"
              role="tablist"
              aria-label="P03 deployable artifacts"
            >
              {artifacts.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedArtifact === art.id}
                  onClick={() => setSelectedArtifact(art.id)}
                  className={`px-2.5 py-1.5 text-xs font-mono transition-colors whitespace-nowrap cursor-pointer ${
                    selectedArtifact === art.id
                      ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                      : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                  }`}
                >
                  {art.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(activeArtifact.id, activeArtifact.content)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#D6D3CD] hover:border-[#D99B43] cursor-pointer"
              >
                {copiedId === activeArtifact.id ? (
                  <Check className="w-3 h-3 text-[#6AB882]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedId === activeArtifact.id ? 'Copied' : 'Copy File'}
              </button>
              <button
                type="button"
                onClick={() => downloadFile(activeArtifact.label, activeArtifact.content)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#9AA1AC] hover:text-[#F4F1EB] cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Save
              </button>
            </div>
          </div>

          <div className="px-5 py-2.5 border-b border-[#181C24] text-xs text-[#9AA1AC] flex items-center justify-between gap-2">
            <span className="font-mono text-[#E6E4DF]">{activeArtifact.filename}</span>
            <span className="hidden sm:inline">{activeArtifact.summary}</span>
          </div>

          <pre
            className="p-5 text-xs font-mono text-[#CFD4DC] overflow-x-auto leading-relaxed max-h-[500px]"
            data-testid="p03-active-artifact"
          >
            {activeArtifact.content}
          </pre>
        </div>
      </section>
    </div>
  );
};

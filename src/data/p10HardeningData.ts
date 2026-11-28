export type SecurityProbeId =
  | 'jwt_replay'
  | 'room_authority_tamper'
  | 'ledger_double_spend'
  | 'dlc_path_traversal'
  | 'report_flood_rate_limit'
  | 'ban_evasion_gate';

export type DedicatedNodeId = 'node-ap-01' | 'node-ap-02' | 'node-eu-01' | 'node-us-01';

export type NodeOperationalStatus = 'active' | 'draining' | 'standby' | 'rolled_back';

export type HandsetTier = 'Low-End' | 'Mid-Range Ref' | 'Upper-Mid' | 'Flagship';

export type SoakPresetId = 'low' | 'medium' | 'high';

export interface P10HardeningConfig {
  crashFreeTargetPct: number;
  maxP99ApiLatencyMs: number;
  maxThermalDeltaC: number;
  maxBatteryDrainPctPerHr: number;
  simulatedConcurrentSquads: number;
  drainGraceWindowSec: number;
  soakPreset: SoakPresetId;
}

export interface SecurityProbeResult {
  id: SecurityProbeId;
  title: string;
  boundary: string;
  attackVector: string;
  expectedDefense: string;
  observedResult: string;
  mitigated: boolean;
  latencyMs: number;
  executedAtIso: string | null;
}

export interface DedicatedNodeState {
  id: DedicatedNodeId;
  region: string;
  hostLabel: string;
  releaseTag: string;
  status: NodeOperationalStatus;
  activeMatches: number;
  maxMatches: number;
  tickDurationMs: number;
  p99ApiMs: number;
  cpuUtilPct: number;
  ramUsedGb: number;
  ramTotalGb: number;
}

export interface LoadBurstReport {
  runCount: number;
  concurrentSquads: number;
  totalOpsExecuted: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  throughputOpsPerSec: number;
  errorRatePct: number;
  passedSla: boolean;
  executedAtIso: string;
}

export interface RollbackDrillRecord {
  id: string;
  fromRelease: string;
  toRelease: string;
  reason: string;
  droppedMatches: number;
  completedInSec: number;
  executedAtIso: string;
}

export interface P10HardeningSnapshot {
  currentRelease: string;
  rollbackRelease: string;
  crashFreeSessionRatePct: number;
  totalSoakSessionsSampled: number;
  auditRunCount: number;
  probes: SecurityProbeResult[];
  nodes: DedicatedNodeState[];
  lastLoadReport: LoadBurstReport | null;
  rollbackHistory: RollbackDrillRecord[];
  drainDrillVerified: boolean;
  rollbackDrillVerified: boolean;
}

export interface AndroidHandsetProfile {
  id: string;
  device: string;
  soc: string;
  ramGb: number;
  tier: HandsetTier;
  recommendedPreset: SoakPresetId;
  baseFpsMedium: number;
  baseP99FrameMsMedium: number;
  baseThermalDeltaCMedium: number;
  baseBatteryPctHrMedium: number;
  pssRamMb: number;
  crashFreePct: number;
}

export const INITIAL_P10_CONFIG: P10HardeningConfig = {
  crashFreeTargetPct: 99.5,
  maxP99ApiLatencyMs: 120,
  maxThermalDeltaC: 12.0,
  maxBatteryDrainPctPerHr: 18,
  simulatedConcurrentSquads: 64,
  drainGraceWindowSec: 180,
  soakPreset: 'medium',
};

export const ANDROID_SOAK_MATRIX: AndroidHandsetProfile[] = [
  {
    id: 'redmi-12c',
    device: 'Redmi 12C (4GB)',
    soc: 'MediaTek Helio G85 · Mali-G52',
    ramGb: 4,
    tier: 'Low-End',
    recommendedPreset: 'low',
    baseFpsMedium: 28,
    baseP99FrameMsMedium: 38.4,
    baseThermalDeltaCMedium: 11.8,
    baseBatteryPctHrMedium: 17.6,
    pssRamMb: 1090,
    crashFreePct: 99.54,
  },
  {
    id: 'moto-g62-5g',
    device: 'Moto G62 5G (Reference)',
    soc: 'Snapdragon 695 5G · Adreno 619',
    ramGb: 6,
    tier: 'Mid-Range Ref',
    recommendedPreset: 'medium',
    baseFpsMedium: 44,
    baseP99FrameMsMedium: 28.6,
    baseThermalDeltaCMedium: 8.5,
    baseBatteryPctHrMedium: 14.2,
    pssRamMb: 1180,
    crashFreePct: 99.78,
  },
  {
    id: 'poco-x6',
    device: 'POCO X6 5G (8GB)',
    soc: 'Snapdragon 7s Gen 2 · Adreno 710',
    ramGb: 8,
    tier: 'Upper-Mid',
    recommendedPreset: 'high',
    baseFpsMedium: 58,
    baseP99FrameMsMedium: 18.9,
    baseThermalDeltaCMedium: 7.4,
    baseBatteryPctHrMedium: 13.1,
    pssRamMb: 1260,
    crashFreePct: 99.84,
  },
  {
    id: 'pixel-8-pro',
    device: 'Google Pixel 8 Pro (12GB)',
    soc: 'Google Tensor G3 · Immortalis-G715',
    ramGb: 12,
    tier: 'Flagship',
    recommendedPreset: 'high',
    baseFpsMedium: 60,
    baseP99FrameMsMedium: 16.9,
    baseThermalDeltaCMedium: 6.8,
    baseBatteryPctHrMedium: 11.8,
    pssRamMb: 1340,
    crashFreePct: 99.91,
  },
];

export const ROLLBACK_REASON_OPTIONS = [
  { id: 'crash_rate_breach', label: 'Crash-Free Rate < 99.5% Threshold' },
  { id: 'p99_latency_spike', label: 'P99 API Latency > 120ms Sustained' },
  { id: 'shader_hitch_regression', label: 'Android Adreno 619 Shader Hitch Regression' },
  { id: 'planned_drill', label: 'Scheduled Pre-Launch Rollback Verification Drill' },
] as const;

export const P10_CSHARP_SECURITY_MIDDLEWARE = `// SecurityAuthorityMiddleware.cs — ASP.NET Core P10 Hardening Pipeline
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

namespace TheForgotten.Backend.Security;

public static class HardeningServiceExtensions
{
    public static IServiceCollection AddProductionHardening(this IServiceCollection services)
    {
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

            options.AddPolicy("MatchmakingPolicy", ctx =>
                RateLimitPartition.GetTokenBucketLimiter(
                    partitionKey: ctx.User?.FindFirst("sub")?.Value ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
                    factory: _ => new TokenBucketRateLimiterOptions
                    {
                        TokenLimit = 12,
                        TokensPerPeriod = 4,
                        ReplenishmentPeriod = TimeSpan.FromSeconds(10),
                        QueueLimit = 0,
                    }));

            options.AddPolicy("ModerationReportPolicy", ctx =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ctx.User?.FindFirst("sub")?.Value ?? "anon",
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = 3,
                        Window = TimeSpan.FromMinutes(15),
                        QueueLimit = 0,
                    }));
        });

        services.AddHsts(opts =>
        {
            opts.Preload = true;
            opts.IncludeSubDomains = true;
            opts.MaxAge = TimeSpan.FromDays(365);
        });

        return services;
    }
}
`;

export const P10_K6_LOAD_SCRIPT = `// k6_matchmaking_load.js — P10 Dedicated Server & API Load Soak
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 64 },   // Ramp to 64 concurrent squads (256 players)
    { duration: '15m', target: 128 }, // Sustained soak at 128 squads (512 players)
    { duration: '3m', target: 0 },    // Graceful ramp-down & drain validation
  ],
  thresholds: {
    http_req_duration: ['p(99)<120', 'p(95)<75'],
    http_req_failed: ['rate<0.005'],  // >= 99.5% success / crash-free SLA
  },
};

export default function () {
  const baseUrl = __ENV.API_BASE_URL || 'https://api.theforgotten.local';
  const health = http.get(\`\${baseUrl}/api/p04/health\`);
  check(health, {
    'health 200': (r) => r.status === 200,
    'tick rate 30Hz': (r) => r.json('tickRateHz') === 30,
  });

  const manifest = http.get(\`\${baseUrl}/api/p09/manifest\`);
  check(manifest, {
    'manifest 200': (r) => r.status === 200,
  });

  sleep(0.5);
}
`;

export const P10_CSHARP_SERVER_DRAIN = `// ServerDrainController.cs — Unity Linux Dedicated Server SIGTERM Graceful Drain
using System;
using System.Threading;
using System.Threading.Tasks;
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.DedicatedServer.Ops
{
    public sealed class ServerDrainController : MonoBehaviour
    {
        [SerializeField] private int drainGraceWindowSec = 180;
        public bool IsDraining { get; private set; }

        public void BeginZeroDowntimeDrain(string reason)
        {
            if (IsDraining) return;
            IsDraining = true;

            Debug.Log($"[Drain] Entering SIGTERM drain mode ({reason}). Rejecting new matchmaking allocations.");
            NotifyMatchmakerNodeDraining();
            _ = WaitForActiveMatchesThenExitAsync(CancellationToken.None);
        }

        private async Task WaitForActiveMatchesThenExitAsync(CancellationToken ct)
        {
            var deadline = DateTime.UtcNow.AddSeconds(drainGraceWindowSec);
            while (DateTime.UtcNow < deadline && NetworkManager.Singleton != null &&
                   NetworkManager.Singleton.ConnectedClientsList.Count > 0)
            {
                await Task.Delay(1000, ct);
            }

            Debug.Log("[Drain] Active contracts settled cleanly. Exiting process with code 0.");
            Application.Quit(0);
        }

        private void NotifyMatchmakerNodeDraining()
        {
            // Marks Redis node health key as draining so Nginx & Matchmaker route new squads elsewhere.
        }
    }
}
`;

export const P10_PROMETHEUS_ALERTS = `# prometheus_hardening_alerts.yml — P10 SLO & Auto-Rollback Alert Rules
groups:
  - name: the_forgotten_p10_hardening
    interval: 15s
    rules:
      - alert: CrashFreeSessionRateBelowSLO
        expr: (1 - (sum(rate(client_session_crashes_total[15m])) / clamp_min(sum(rate(client_sessions_started_total[15m])), 1))) * 100 < 99.5
        for: 5m
        labels:
          severity: critical
          action: auto_rollback
        annotations:
          summary: "Crash-free session rate dropped below 99.5% P10 exit gate"

      - alert: ApiP99LatencyBreach
        expr: histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket[5m])) by (le)) > 0.120
        for: 3m
        labels:
          severity: critical
        annotations:
          summary: "Backend API P99 latency exceeded 120ms budget"

      - alert: DedicatedServerTickOverrun
        expr: histogram_quantile(0.99, sum(rate(dedicated_server_tick_ms_bucket[2m])) by (le, node)) > 22
        for: 2m
        labels:
          severity: warning
        annotations:
          summary: "30Hz authoritative tick loop exceeding 22ms safety headroom (33.3ms hard cap)"
`;

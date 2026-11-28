import type {
  MatchRoomSnapshot,
  P04NetcodeConfig,
} from '../data/p04MultiplayerData.ts';

export interface P04GateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface P04ValidationReport {
  ready: boolean;
  passedCount: number;
  totalCount: number;
  checks: P04GateCheck[];
  tickBudgetMs: number;
  maxConcurrentRooms: number;
}

export function validateP04NetcodeConfig(cfg: P04NetcodeConfig): P04ValidationReport {
  const tickBudgetMs = Number((1000 / cfg.tickRateHz).toFixed(1));
  const portSpan = Math.max(0, cfg.udpPortEnd - cfg.udpPortStart + 1);

  const checks: P04GateCheck[] = [
    {
      id: 'tick-rate',
      label: 'Authoritative 30Hz+ Server Tick Rate',
      passed: cfg.tickRateHz >= 30,
      detail: `${cfg.tickRateHz}Hz server simulation (${tickBudgetMs}ms per tick frame budget).`,
    },
    {
      id: 'jitter-ceiling',
      label: 'Mobile 4G/Wi-Fi Jitter Tolerance (<= 150ms)',
      passed: cfg.jitterBudgetMs <= 150 && cfg.interpolationDelayMs >= 50,
      detail: `Target jitter cap ${cfg.jitterBudgetMs}ms with ${cfg.interpolationDelayMs}ms entity interpolation buffer.`,
    },
    {
      id: 'reconnect-grace',
      label: 'Drop & Reconnect Grace Window (30–60s)',
      passed: cfg.reconnectGraceSec >= 30 && cfg.reconnectGraceSec <= 60,
      detail: `Preserves investigator coordinates, flashlight, and clues for ${cfg.reconnectGraceSec}s during mobile handoff.`,
    },
    {
      id: 'udp-range',
      label: 'Dedicated Container UDP Port Pool (>= 32 rooms)',
      passed: portSpan >= 32 && cfg.udpPortStart >= 1024,
      detail: `UDP ${cfg.udpPortStart}–${cfg.udpPortEnd} (${portSpan} isolated match instances per Ubuntu host).`,
    },
    {
      id: 'server-ai',
      label: '100% Server-Authoritative Creature & Doors',
      passed: cfg.serverAuthoritativeAi,
      detail: cfg.serverAuthoritativeAi
        ? 'Clients only send inputs; server owns corridor movement bounds, doors, clues, and monster AI.'
        : 'Client-owned AI violates anti-cheat authority mandate.',
    },
    {
      id: 'containerized',
      label: 'Headless Linux Dedicated Server Containers',
      passed: cfg.headlessContainerized,
      detail: cfg.headlessContainerized
        ? 'Ubuntu 24.04 batchmode/nographics container per active 1–4 player session.'
        : 'Enable container isolation for zero-downtime draining and crash recovery.',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    ready: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
    tickBudgetMs,
    maxConcurrentRooms: portSpan,
  };
}

export function computeJitterMs(samples: number[]): number {
  if (samples.length < 2) return 0;
  let deltaSum = 0;
  for (let i = 1; i < samples.length; i++) {
    deltaSum += Math.abs(samples[i] - samples[i - 1]);
  }
  return Number((deltaSum / (samples.length - 1)).toFixed(1));
}

export function generateMultiplayerComposeYaml(cfg: P04NetcodeConfig): string {
  return `# infra/multiplayer-compose.yml — Auto-generated from P04 Multiplayer Workbench
services:
  match-server-01:
    build:
      context: ..
      dockerfile: infra/Dockerfile.dedicated
    restart: unless-stopped
    ports:
      - "${cfg.udpPortStart}:${cfg.udpPortStart}/udp"
    environment:
      FORGOTTEN_TICK_HZ: "${cfg.tickRateHz}"
      FORGOTTEN_MAX_PLAYERS: "${cfg.maxPlayersPerRoom}"
      FORGOTTEN_RECONNECT_GRACE_SEC: "${cfg.reconnectGraceSec}"
      FORGOTTEN_INTERP_MS: "${cfg.interpolationDelayMs}"
      BACKEND_INTERNAL_URL: "http://forgotten-api:8080"
    deploy:
      resources:
        limits:
          cpus: "1.0"
          memory: 512M
`;
}

export function buildMasterP04SpecificationMarkdown(
  cfg: P04NetcodeConfig,
  snapshot: MatchRoomSnapshot | null,
  jitterMs: number,
  reconnectTested: boolean,
): string {
  const report = validateP04NetcodeConfig(cfg);
  const connectedCount = snapshot
    ? snapshot.players.filter((p) => p.status === 'connected').length
    : 0;
  const checkLines = report.checks
    .map((c) => `- [${c.passed ? 'x' : ' '}] **${c.label}** — ${c.detail}`)
    .join('\n');

  return `# THE FORGOTTEN — Phase P04 Multiplayer Foundation Specification

## 1. Dedicated Linux Server & Transport Profile
- **Authoritative Tick Rate**: ${cfg.tickRateHz} Hz (${report.tickBudgetMs} ms budget)
- **Squad Capacity**: 1–${cfg.maxPlayersPerRoom} investigators per isolated room
- **UDP Container Port Pool**: ${cfg.udpPortStart}–${cfg.udpPortEnd} (${report.maxConcurrentRooms} rooms/host)
- **Interpolation / Jitter Budget**: ${cfg.interpolationDelayMs} ms buffer · <= ${cfg.jitterBudgetMs} ms mobile jitter ceiling
- **Disconnect / Reconnect Grace Window**: ${cfg.reconnectGraceSec} seconds

## 2. Live WebSocket Authority Session Telemetry
- **Active Room**: ${snapshot?.roomCode ?? 'Not joined'}
- **Connected Investigators**: ${connectedCount}/4
- **Measured Jitter**: ${jitterMs} ms
- **Server Tick Duration**: ${snapshot?.serverTickDurationMs.toFixed(2) ?? '0.00'} ms
- **Drop / Reconnect State Recovery Verified**: ${reconnectTested ? 'Yes' : 'Pending'}

## 3. P04 Dedicated Server Pre-Flight Gates (${report.passedCount}/${report.totalCount})
${checkLines}
`;
}

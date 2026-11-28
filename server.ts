import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { WebSocketServer, WebSocket } from 'ws';
import {
  captureError,
  flushMonitoring,
  initMonitoring,
  readMonitoringConfig,
  sentryIngestOrigin,
} from './src/server/monitoring.ts';
import { PostgresSandboxPersistence } from './src/server/sandboxPersistence.ts';
import {
  MultiplayerRoomManager,
  sanitizeRoomCode,
} from './src/server/multiplayerRoomEngine.ts';
import {
  SESSION_COOKIE,
  SessionSandboxStore,
  isValidSessionId,
  newSessionId,
  readCookie,
  type VisitorSandbox,
} from './src/server/sessionSandbox.ts';
import {
  ConnectionCounter,
  TokenBucket,
  isAllowedOrigin,
  parseOriginAllowlist,
  resolveClientIp,
} from './src/server/wsGuards.ts';
import type { ReplicatedDoorState, SharedItemSlot } from './src/data/p04MultiplayerData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

const PORT = Number(readCliArg('--port') || process.env.PORT) || 3000;
const HOST = readCliArg('--host') || process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';
// Cloud Run sits behind exactly one Google front end; trust its X-Forwarded-For.
const TRUST_PROXY = process.env.TRUST_PROXY ? process.env.TRUST_PROXY === 'true' : IS_PROD;
const ALLOWED_ORIGINS = parseOriginAllowlist(process.env.ALLOWED_ORIGINS);
// Hosts behind a CDN (Render uses Cloudflare) should name the header that carries
// the real client IP, e.g. CLIENT_IP_HEADER=cf-connecting-ip.
const CLIENT_IP_HEADER = process.env.CLIENT_IP_HEADER?.trim() || undefined;
const clientIp = (req: http.IncomingMessage) =>
  resolveClientIp(req.headers, req.socket.remoteAddress, TRUST_PROXY, CLIENT_IP_HEADER);

// Abuse limits for the public match server.
const MAX_ROOMS = 500;
const MAX_SOCKETS_PER_IP = 16; // one browser may run the main client plus 3 squad bots per tab
const WS_MAX_PAYLOAD_BYTES = 4 * 1024;
const WS_MSGS_PER_SEC = 60; // client sends 30 Hz movement plus pings and actions
const WS_MSG_BURST = 120;
const WS_MAX_DROPPED_BEFORE_CLOSE = 600;
const SHUTDOWN_GRACE_MS = 8_000;
const SANDBOX_FLUSH_INTERVAL_MS = 5_000;
const SANDBOX_RETENTION_DAYS = 90;

const MONITORING = readMonitoringConfig(IS_PROD);
initMonitoring(MONITORING);
const SENTRY_ORIGIN = sentryIngestOrigin(MONITORING.dsn);

type PersistenceStatus = 'memory' | 'postgres' | 'unavailable';

/** Connects to Postgres when DATABASE_URL is set; otherwise sandboxes stay in memory. */
async function connectPersistence(): Promise<{
  persistence: PostgresSandboxPersistence | null;
  pool: pg.Pool | null;
  status: PersistenceStatus;
}> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return { persistence: null, pool: null, status: 'memory' };
  const pool = new pg.Pool({
    connectionString: url,
    // Neon strings carry channel_binding=require; node-postgres only honours it via this flag.
    enableChannelBinding: /[?&]channel_binding=require\b/.test(url),
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', (err) => captureError(err, 'postgres-pool'));
  const persistence = new PostgresSandboxPersistence(pool);
  try {
    await persistence.init();
    console.log('[The Forgotten] visitor progress is stored in Postgres');
    return { persistence, pool, status: 'postgres' };
  } catch (err) {
    // Keep serving in memory rather than crash-looping on a database outage.
    captureError(err, 'postgres-init');
    await pool.end().catch(() => undefined);
    return { persistence: null, pool: null, status: 'unavailable' };
  }
}

interface ClientMeta {
  ws: WebSocket;
  ip: string;
  ownerKey: string;
  roomCode: string | null;
  playerId: string | null;
  callsign: string;
  bucket: TokenBucket;
  dropped: number;
}

interface IncomingWsMessage {
  type: string;
  roomCode?: string;
  playerId?: string;
  callsign?: string;
  seq?: number;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  pitch?: number;
  flashlightOn?: boolean;
  isCrouching?: boolean;
  itemSlot?: SharedItemSlot;
  rttMs?: number;
  doorId?: ReplicatedDoorState['id'];
  anomalyId?: string;
  clientTimeMs?: number;
  transmitting?: boolean;
  channel?: 'proximity' | 'walkie';
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

function sessionCookieHeader(id: string): string {
  const parts = [
    `${SESSION_COOKIE}=${id}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 30}`,
  ];
  if (IS_PROD) parts.push('Secure');
  return parts.join('; ');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  if (TRUST_PROXY) app.set('trust proxy', 1);

  const roomManager = new MultiplayerRoomManager();
  const db = await connectPersistence();
  const sandboxes = new SessionSandboxStore({
    persistence: db.persistence,
    onError: (err, context) => captureError(err, `sandbox ${context}`),
  });
  const clients = new Set<ClientMeta>();
  const socketsPerIp = new ConnectionCounter(MAX_SOCKETS_PER_IP);
  // Which owner (session cookie, or a per-socket key) holds each room slot.
  const slotOwners = new Map<string, string>();
  const slotKey = (roomCode: string, playerId: string) => `${roomCode}|${playerId}`;
  const startedAtMs = Date.now();
  let shuttingDown = false;

  const broadcastToRoom = (roomCode: string, payload: unknown) => {
    const serialized = JSON.stringify(payload);
    for (const c of clients) {
      if (c.roomCode === roomCode && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(serialized);
      }
    }
  };

  // ---- HTTP middleware -------------------------------------------------------

  if (IS_PROD) {
    app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
            imgSrc: ["'self'", 'data:', 'blob:'],
            mediaSrc: ["'self'", 'data:', 'blob:'],
            connectSrc: ["'self'", 'ws:', 'wss:', ...(SENTRY_ORIGIN ? [SENTRY_ORIGIN] : [])],
            workerSrc: ["'self'", 'blob:'],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            // Cloud Run is HTTPS-only already; upgrading would break plain-HTTP local runs.
            upgradeInsecureRequests: null,
          },
        },
        crossOriginEmbedderPolicy: false,
      }),
    );
  }
  app.use(compression());

  // Health check stays outside rate limits and sessions.
  app.get(['/healthz', '/api/p04/health'], (_req, res) => {
    res.json({
      status: shuttingDown ? 'draining' : 'ok',
      tickRateHz: 30,
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      activeRooms: roomManager.roomCount(),
      connectedSockets: clients.size,
      persistence: db.status,
      pendingWrites: sandboxes.pendingWrites,
    });
  });

  // Every visitor gets a session cookie that keys their simulator sandbox and
  // owns the multiplayer slots they create.
  app.use((req, res, next) => {
    let id = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!isValidSessionId(id)) {
      id = newSessionId();
      res.append('Set-Cookie', sessionCookieHeader(id));
    }
    res.locals.sessionId = id;
    next();
  });

  const limiterBase = {
    windowMs: 60_000,
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    keyGenerator: (req: Request) => ipKeyGenerator(clientIp(req)),
    // IP resolution is handled by clientIp(); skip the library's proxy heuristics.
    validate: { trustProxy: false, xForwardedForHeader: false },
  };
  const apiLimiter = rateLimit({ ...limiterBase, limit: 300 });
  // Drills that run real in-process benchmarks are CPU heavy.
  const heavyLimiter = rateLimit({ ...limiterBase, limit: 10 });
  app.use('/api', apiLimiter, express.json({ limit: '16kb' }));
  app.use(
    ['/api/p10/audit/run', '/api/p10/load/run', '/api/p11/autoscale/simulate'],
    heavyLimiter,
  );

  const sb = (res: Response): VisitorSandbox => sandboxes.get(res.locals.sessionId as string);

  // Public client settings (the Sentry browser DSN is designed to be public).
  app.get('/api/config', (_req, res) => {
    res.json({
      sentryDsn: MONITORING.dsn,
      environment: MONITORING.environment,
      release: MONITORING.release,
    });
  });

  // Load the visitor's saved sandbox before the route runs, and queue a save
  // after any request that may have changed it.
  app.use(['/api/p07', '/api/p08', '/api/p09', '/api/p10', '/api/p11'], (req, res, next) => {
    const sessionId = res.locals.sessionId as string;
    if (req.method !== 'GET') {
      res.on('finish', () => sandboxes.markDirty(sessionId));
    }
    sandboxes.ensureLoaded(sessionId).then(() => next(), next);
  });

  // ---- P04 dedicated server status --------------------------------------------

  app.get('/api/p04/rooms', (_req, res) => {
    // Room codes act as join codes for private rooms, so only aggregates are public.
    const rooms = roomManager.listActiveRoomSummaries();
    res.json({
      rooms: rooms.map(({ roomCode: _code, ...rest }) => rest),
      totalRooms: rooms.length,
    });
  });

  // ---- P07 social / party / moderation (per-visitor sandbox) ------------------

  app.get('/api/p07/state', (_req, res) => {
    res.json({ ok: true, state: sb(res).social.getSnapshot() });
  });

  app.post('/api/p07/friends/add', (req, res) => {
    const { social } = sb(res);
    const result = social.addFriend(str(req.body?.callsign), str(req.body?.region) || undefined);
    res.status(result.ok ? 200 : 400).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/friends/block', (req, res) => {
    const { social } = sb(res);
    const result = social.toggleBlockFriend(str(req.body?.friendId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/party/invite', (req, res) => {
    const { social } = sb(res);
    const result = social.inviteFriendToParty(str(req.body?.friendId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/party/kick', (req, res) => {
    const { social } = sb(res);
    const result = social.kickFromParty(str(req.body?.memberId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/party/room', (req, res) => {
    const { social } = sb(res);
    const isPrivate = typeof req.body?.isPrivate === 'boolean' ? req.body.isPrivate : true;
    const result = social.createPrivateRoom(
      str(req.body?.region) || undefined,
      str(req.body?.difficulty) || undefined,
      isPrivate,
    );
    res.status(result.ok ? 200 : 403).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/matchmaking/join', (req, res) => {
    const { social } = sb(res);
    const result = social.joinMatchmakingQueue(
      str(req.body?.region, 'ap-south-1'),
      str(req.body?.difficulty, 'standard'),
    );
    res.status(result.ok ? 200 : 403).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/matchmaking/cancel', (_req, res) => {
    const { social } = sb(res);
    const result = social.cancelMatchmakingQueue();
    res.json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/reports', (req, res) => {
    const { social } = sb(res);
    const result = social.submitModerationReport({
      targetId: str(req.body?.targetId),
      matchId: str(req.body?.matchId, 'ASYLUM-01'),
      category: str(req.body?.category),
      reason: str(req.body?.reason),
    });
    const status = result.ok ? 200 : result.error === 'REPORT_RATE_LIMIT_EXCEEDED' ? 429 : 400;
    res.status(status).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/bans/issue', (req, res) => {
    const { social } = sb(res);
    const result = social.issueManualBan({
      targetId: str(req.body?.targetId),
      scope: str(req.body?.scope),
      reason: str(req.body?.reason),
    });
    res.status(result.ok ? 200 : 400).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/bans/revoke', (req, res) => {
    const { social } = sb(res);
    const result = social.revokeBan(str(req.body?.banId));
    res.status(result.ok ? 200 : 404).json({ ...result, state: social.getSnapshot() });
  });

  app.post('/api/p07/reset', (_req, res) => {
    const { social } = sb(res);
    social.reset();
    res.json({ ok: true, state: social.getSnapshot() });
  });

  // ---- P08 progression / wallet ledger (per-visitor sandbox) -------------------

  app.get('/api/p08/state', (_req, res) => {
    res.json({ ok: true, state: sb(res).progression.getSnapshot() });
  });

  app.post('/api/p08/settle', (req, res) => {
    const { progression } = sb(res);
    const result = progression.settleMatch({
      matchId: str(req.body?.matchId, 'ASYLUM-01'),
      idempotencyKey: str(req.body?.idempotencyKey),
      outcome: str(req.body?.outcome),
      cluesFound: num(req.body?.cluesFound, 0),
      breakersFlipped: num(req.body?.breakersFlipped, 0),
      teammateRescued: Boolean(req.body?.teammateRescued),
      difficulty: str(req.body?.difficulty, 'standard'),
    });
    res.status(result.ok ? 200 : 400).json({ ...result, state: progression.getSnapshot() });
  });

  app.post('/api/p08/equipment/upgrade', (req, res) => {
    const { progression } = sb(res);
    const result = progression.upgradeEquipment(
      str(req.body?.equipmentId),
      str(req.body?.idempotencyKey) || undefined,
    );
    res.status(result.ok ? 200 : 400).json({ ...result, state: progression.getSnapshot() });
  });

  app.post('/api/p08/cosmetics/purchase', (req, res) => {
    const { progression } = sb(res);
    const result = progression.purchaseCosmetic(
      str(req.body?.cosmeticId),
      str(req.body?.idempotencyKey) || undefined,
    );
    res.status(result.ok ? 200 : 400).json({ ...result, state: progression.getSnapshot() });
  });

  app.post('/api/p08/cosmetics/equip', (req, res) => {
    const { progression } = sb(res);
    const result = progression.equipCosmetic(str(req.body?.cosmeticId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: progression.getSnapshot() });
  });

  app.post('/api/p08/dailies/claim', (req, res) => {
    const { progression } = sb(res);
    const result = progression.claimDailyContract(str(req.body?.contractId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: progression.getSnapshot() });
  });

  app.post('/api/p08/reset', (_req, res) => {
    const { progression } = sb(res);
    progression.reset();
    res.json({ ok: true, state: progression.getSnapshot() });
  });

  // ---- P09 content expansion (per-visitor sandbox) -----------------------------

  app.get('/api/p09/manifest', (_req, res) => {
    res.json({ ok: true, state: sb(res).expansion.getSnapshot() });
  });

  app.post('/api/p09/bundles/stream', (req, res) => {
    const { expansion } = sb(res);
    const result = expansion.streamBundle(str(req.body?.mapId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: expansion.getSnapshot() });
  });

  app.post('/api/p09/bundles/evict', (req, res) => {
    const { expansion } = sb(res);
    const result = expansion.evictBundle(str(req.body?.mapId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: expansion.getSnapshot() });
  });

  app.post('/api/p09/seasonal/activate', (req, res) => {
    const { expansion } = sb(res);
    const result = expansion.setSeasonalEvent(str(req.body?.eventId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: expansion.getSnapshot() });
  });

  app.post('/api/p09/reset', (_req, res) => {
    const { expansion } = sb(res);
    expansion.reset();
    res.json({ ok: true, state: expansion.getSnapshot() });
  });

  // ---- P10 hardening drills (per-visitor sandbox) ------------------------------

  app.get('/api/p10/state', (_req, res) => {
    res.json({ ok: true, state: sb(res).hardening.getSnapshot() });
  });

  app.post('/api/p10/audit/run', (_req, res) => {
    const { hardening } = sb(res);
    const result = hardening.runSecurityAudit();
    res.json({ ...result, state: hardening.getSnapshot() });
  });

  app.post('/api/p10/load/run', (req, res) => {
    const { hardening } = sb(res);
    const result = hardening.runLoadBurst(num(req.body?.concurrentSquads, 64));
    res.status(result.ok ? 200 : 400).json({ ...result, state: hardening.getSnapshot() });
  });

  app.post('/api/p10/nodes/drain', (req, res) => {
    const { hardening } = sb(res);
    const result = hardening.drainNode(str(req.body?.nodeId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: hardening.getSnapshot() });
  });

  app.post('/api/p10/nodes/restore', (req, res) => {
    const { hardening } = sb(res);
    const result = hardening.restoreNode(str(req.body?.nodeId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: hardening.getSnapshot() });
  });

  app.post('/api/p10/rollback', (req, res) => {
    const { hardening } = sb(res);
    const result = hardening.triggerAutomatedRollback(str(req.body?.reasonId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: hardening.getSnapshot() });
  });

  app.post('/api/p10/reset', (_req, res) => {
    const { hardening } = sb(res);
    hardening.reset();
    res.json({ ok: true, state: hardening.getSnapshot() });
  });

  // ---- P11 release drills (per-visitor sandbox) --------------------------------

  app.get('/api/p11/state', (_req, res) => {
    res.json({ ok: true, state: sb(res).release.getSnapshot() });
  });

  app.post('/api/p11/compliance/toggle', (req, res) => {
    const { release } = sb(res);
    const verified = typeof req.body?.verified === 'boolean' ? req.body.verified : undefined;
    const result = release.toggleComplianceCheck(str(req.body?.complianceId), verified);
    res.status(result.ok ? 200 : 400).json({ ...result, state: release.getSnapshot() });
  });

  app.post('/api/p11/compliance/verify-all', (_req, res) => {
    const { release } = sb(res);
    const result = release.verifyAllCompliance();
    res.json({ ...result, state: release.getSnapshot() });
  });

  app.post('/api/p11/play/promote', (req, res) => {
    const { release } = sb(res);
    const result = release.promotePlayTrack(str(req.body?.trackId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: release.getSnapshot() });
  });

  app.post('/api/p11/autoscale/simulate', (req, res) => {
    const { release } = sb(res);
    const result = release.simulateLaunchAutoscaling(
      num(req.body?.concurrentPlayers, 1600),
      num(req.body?.minNodes, 4),
      num(req.body?.maxNodes, 20),
    );
    res.status(result.ok ? 200 : 400).json({ ...result, state: release.getSnapshot() });
  });

  app.post('/api/p11/incidents/drill', (req, res) => {
    const { release } = sb(res);
    const result = release.executeIncidentDrill(str(req.body?.scenarioId));
    res.status(result.ok ? 200 : 400).json({ ...result, state: release.getSnapshot() });
  });

  app.post('/api/p11/reset', (_req, res) => {
    const { release } = sb(res);
    release.reset();
    res.json({ ok: true, state: release.getSnapshot() });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'NOT_FOUND' });
  });

  // ---- Frontend ----------------------------------------------------------------

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    // Vite emits content-hashed files under /assets; they never change.
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y' }),
    );
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // JSON errors without stack traces (e.g. malformed or oversized request bodies).
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
        ? err.status
        : 500;
    if (status >= 500) captureError(err, 'http');
    if (res.headersSent) return;
    res.status(status).json({ ok: false, error: status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST' });
  });

  // ---- Match WebSocket -----------------------------------------------------------

  const server = http.createServer(app);
  server.headersTimeout = 30_000;
  server.requestTimeout = 60_000;
  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD_BYTES });

  const rejectUpgrade = (socket: import('node:stream').Duplex, status: number, text: string) => {
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  };

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath !== '/ws/match' || shuttingDown) {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }
    if (!isAllowedOrigin(request.headers.origin, request.headers.host, ALLOWED_ORIGINS)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }
    const ip = clientIp(request);
    if (!socketsPerIp.tryAcquire(ip)) {
      rejectUpgrade(socket, 429, 'Too Many Requests');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, ip);
    });
  });

  wss.on('connection', (ws: WebSocket, request: http.IncomingMessage, ip: string) => {
    const cookieSession = readCookie(request.headers.cookie, SESSION_COOKIE);
    const meta: ClientMeta = {
      ws,
      ip,
      // Slots are owned by the browser session, so a tab can reconnect to its
      // own slot but nobody else can take it over by guessing the playerId.
      ownerKey: isValidSessionId(cookieSession)
        ? `s:${cookieSession}`
        : `c:${crypto.randomUUID()}`,
      roomCode: null,
      playerId: null,
      callsign: 'Investigator',
      bucket: new TokenBucket(WS_MSGS_PER_SEC, WS_MSG_BURST),
      dropped: 0,
    };
    clients.add(meta);

    const send = (payload: unknown) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    };

    ws.on('error', (err) => {
      console.warn('[ws] socket error', err.message);
    });

    ws.on('message', (rawBuf) => {
      if (!meta.bucket.take()) {
        meta.dropped += 1;
        if (meta.dropped > WS_MAX_DROPPED_BEFORE_CLOSE) ws.close(1008, 'rate limit');
        return;
      }

      let msg: IncomingWsMessage;
      try {
        const parsed: unknown = JSON.parse(rawBuf.toString());
        if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { type?: unknown }).type !== 'string') {
          return;
        }
        msg = parsed as IncomingWsMessage;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        send({
          type: 'pong',
          clientTimeMs: num(msg.clientTimeMs, Date.now()),
          serverTimeMs: Date.now(),
        });
        return;
      }

      if (msg.type === 'join') {
        if (meta.roomCode && meta.playerId) {
          send({ type: 'join:rejected', reason: 'ALREADY_IN_ROOM' });
          return;
        }
        const roomCode = sanitizeRoomCode(str(msg.roomCode, 'ASYLUM-01'));
        const playerId = (str(msg.playerId) || `p_${crypto.randomUUID()}`).slice(0, 48);
        const callsign = (str(msg.callsign) || 'Investigator').slice(0, 24);

        if (!roomManager.hasRoom(roomCode) && roomManager.roomCount() >= MAX_ROOMS) {
          send({ type: 'join:rejected', reason: 'SERVER_FULL' });
          return;
        }

        const key = slotKey(roomCode, playerId);
        const owner = slotOwners.get(key);
        if (owner && owner !== meta.ownerKey && roomManager.hasPlayer(roomCode, playerId)) {
          send({ type: 'join:rejected', reason: 'PLAYER_ID_IN_USE' });
          return;
        }
        const liveDuplicate = Array.from(clients).some(
          (c) =>
            c !== meta &&
            c.roomCode === roomCode &&
            c.playerId === playerId &&
            c.ws.readyState === WebSocket.OPEN,
        );
        if (liveDuplicate) {
          send({ type: 'join:rejected', reason: 'PLAYER_ID_IN_USE' });
          return;
        }

        const result = roomManager.joinOrReconnect(roomCode, playerId, callsign);
        if (!result.ok) {
          send({ type: 'join:rejected', reason: result.reason || 'JOIN_FAILED' });
          return;
        }

        slotOwners.set(key, meta.ownerKey);
        meta.roomCode = roomCode;
        meta.playerId = playerId;
        meta.callsign = callsign;

        send({
          type: 'room:snapshot',
          reconnected: result.reconnected,
          playerId,
          snapshot: result.snapshot,
        });

        broadcastToRoom(roomCode, {
          type: result.reconnected ? 'player:reconnected' : 'player:joined',
          playerId,
          callsign,
          snapshot: result.snapshot,
        });
        return;
      }

      if (!meta.roomCode || !meta.playerId) return;

      if (msg.type === 'input:move') {
        roomManager.applyMoveInput(meta.roomCode, meta.playerId, {
          seq: num(msg.seq, 0),
          x: num(msg.x, 0),
          y: msg.y,
          z: num(msg.z, -1.5),
          yaw: num(msg.yaw, 0),
          pitch: msg.pitch,
          flashlightOn: msg.flashlightOn,
          isCrouching: msg.isCrouching,
          itemSlot: msg.itemSlot,
          rttMs: msg.rttMs,
        });
        return;
      }

      if (msg.type === 'door:toggle' && typeof msg.doorId === 'string') {
        const updated = roomManager.toggleDoor(meta.roomCode, msg.doorId, meta.callsign);
        if (updated) {
          broadcastToRoom(meta.roomCode, {
            type: 'door:updated',
            door: updated,
            snapshot: roomManager.getSnapshot(meta.roomCode),
          });
        }
        return;
      }

      if (msg.type === 'anomaly:scan' && typeof msg.anomalyId === 'string') {
        const added = roomManager.scanAnomaly(meta.roomCode, msg.anomalyId);
        if (added) {
          broadcastToRoom(meta.roomCode, {
            type: 'anomaly:scanned',
            anomalyId: msg.anomalyId,
            by: meta.callsign,
            snapshot: roomManager.getSnapshot(meta.roomCode),
          });
        }
        return;
      }

      if (msg.type === 'voice:ptt') {
        // Moderation is simulated per visitor: a mute issued in your own P07
        // sandbox applies to your own transmissions.
        const sessionId = meta.ownerKey.startsWith('s:') ? meta.ownerKey.slice(2) : null;
        const mutedByMod = sessionId
          ? (sandboxes.peek(sessionId)?.social.isBanned(meta.playerId, 'voice_mute') ?? false)
          : false;
        broadcastToRoom(meta.roomCode, {
          type: 'voice:ptt:state',
          playerId: meta.playerId,
          callsign: meta.callsign,
          transmitting: !mutedByMod && Boolean(msg.transmitting),
          channel: msg.channel === 'walkie' ? 'walkie' : 'proximity',
        });
        return;
      }

      if (msg.type === 'leave') {
        const leftRoom = meta.roomCode;
        const leftPlayer = meta.playerId;
        roomManager.removePlayer(leftRoom, leftPlayer);
        slotOwners.delete(slotKey(leftRoom, leftPlayer));
        meta.roomCode = null;
        meta.playerId = null;
        if (roomManager.hasRoom(leftRoom)) {
          broadcastToRoom(leftRoom, {
            type: 'player:left',
            playerId: leftPlayer,
            snapshot: roomManager.getSnapshot(leftRoom),
          });
        }
      }
    });

    ws.on('close', () => {
      clients.delete(meta);
      socketsPerIp.release(meta.ip);
      if (meta.roomCode && meta.playerId) {
        const roomCode = meta.roomCode;
        const playerId = meta.playerId;
        roomManager.markDisconnected(roomCode, playerId);
        broadcastToRoom(roomCode, {
          type: 'player:disconnected',
          playerId,
          callsign: meta.callsign,
          snapshot: roomManager.getSnapshot(roomCode),
        });
      }
    });
  });

  // Authoritative 30Hz server simulation loop (33.3ms tick interval)
  let lastTickMs = Date.now();
  const tickTimer = setInterval(() => {
    const nowMs = Date.now();
    const dtSec = Math.min(0.1, Math.max(0.01, (nowMs - lastTickMs) / 1000));
    lastTickMs = nowMs;

    const roomsWithClients = new Set<string>();
    for (const c of clients) {
      if (c.roomCode && c.ws.readyState === WebSocket.OPEN) roomsWithClients.add(c.roomCode);
    }

    for (const roomCode of roomsWithClients) {
      try {
        const snapshot = roomManager.stepRoomTick(roomCode, dtSec, nowMs);
        if (snapshot) {
          broadcastToRoom(roomCode, { type: 'room:tick', snapshot });
        }
      } catch (err) {
        captureError(err, 'tick', { roomCode });
      }
    }
  }, 33);

  // Housekeeping: free idle rooms, their slot owners, and stale sandboxes.
  const sweepTimer = setInterval(() => {
    const nowMs = Date.now();
    roomManager.pruneIdleRooms(nowMs);
    for (const key of slotOwners.keys()) {
      const sep = key.indexOf('|');
      if (!roomManager.hasPlayer(key.slice(0, sep), key.slice(sep + 1))) slotOwners.delete(key);
    }
    sandboxes.sweep(nowMs);
  }, 60_000);

  // Save changed visitor sandboxes in small batches, and drop long-idle rows daily.
  const flushTimer = setInterval(() => {
    void sandboxes.flush();
  }, SANDBOX_FLUSH_INTERVAL_MS);
  const pruneSavedSandboxes = () => {
    db.persistence
      ?.pruneOlderThan(SANDBOX_RETENTION_DAYS)
      .catch((err) => captureError(err, 'postgres-prune'));
  };
  const pruneTimer = setInterval(pruneSavedSandboxes, 24 * 60 * 60 * 1000);
  setTimeout(pruneSavedSandboxes, 60_000).unref();

  // Detect dead sockets (mobile clients often vanish without a close frame).
  const alive = new WeakSet<WebSocket>();
  wss.on('connection', (ws: WebSocket) => {
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
  });
  const heartbeatTimer = setInterval(() => {
    for (const c of clients) {
      if (!alive.has(c.ws)) {
        c.ws.terminate();
        continue;
      }
      alive.delete(c.ws);
      c.ws.ping();
    }
  }, 30_000);

  server.listen(PORT, HOST, () => {
    console.log(`[The Forgotten] server listening on http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });

  // Cloud Run sends SIGTERM before stopping an instance.
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[The Forgotten] ${signal} received, draining`);
    clearInterval(tickTimer);
    clearInterval(sweepTimer);
    clearInterval(heartbeatTimer);
    clearInterval(flushTimer);
    clearInterval(pruneTimer);
    for (const c of clients) c.ws.close(1001, 'server restarting');
    setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref();
    // Save unsent progress before exiting.
    void (async () => {
      await sandboxes.flush().catch((err) => captureError(err, 'shutdown-flush'));
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.pool?.end().catch(() => undefined);
      await flushMonitoring();
      process.exit(0);
    })();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  captureError(reason, 'unhandled-rejection');
});

process.on('uncaughtException', (err) => {
  captureError(err, 'uncaught-exception');
  // State may be corrupt; report, then let the platform restart the process.
  void flushMonitoring().finally(() => process.exit(1));
});

startServer().catch((err) => {
  captureError(err, 'startup');
  void flushMonitoring().finally(() => process.exit(1));
});

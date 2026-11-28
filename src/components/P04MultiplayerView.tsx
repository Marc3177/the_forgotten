import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  DoorClosed,
  DoorOpen,
  Download,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  P04_CSHARP_DEDICATED_SERVER,
  P04_CSHARP_RECONNECT_MANAGER,
  P04_CSHARP_RECONCILIATION,
  P04_UNITY_DEDICATED_DOCKERFILE,
  type MatchRoomSnapshot,
  type P04NetcodeConfig,
  type ReplicatedDoorState,
} from '../data/p04MultiplayerData';
import {
  buildMasterP04SpecificationMarkdown,
  computeJitterMs,
  generateMultiplayerComposeYaml,
  validateP04NetcodeConfig,
} from '../utils/p04Logic';
import { getMatchWebSocketUrl, squadWsPool } from '../utils/p04SquadPool';

interface P04MultiplayerViewProps {
  config: P04NetcodeConfig;
  activeRoomCode: string;
  onChangeRoomCode: (code: string) => void;
  onUpdateConfig: (patch: Partial<P04NetcodeConfig>) => void;
  onResetP04: () => void;
  onJoin3DMatch: (roomCode: string) => void;
}

type ArtifactTabId =
  | 'dockerfile'
  | 'compose'
  | 'server-cs'
  | 'prediction-cs'
  | 'reconnect-cs';

interface EventLogItem {
  id: number;
  time: string;
  message: string;
  tone: 'neutral' | 'good' | 'warn';
}

interface WsIncomingPayload {
  type: string;
  snapshot?: MatchRoomSnapshot | null;
  reconnected?: boolean;
  playerId?: string;
  callsign?: string;
  door?: ReplicatedDoorState;
  anomalyId?: string;
  by?: string;
  reason?: string;
  clientTimeMs?: number;
}

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

// Map 3D hospital coordinates (x in [-6.8..+6.8], z in [0..-30.5]) onto SVG (width 640, height 230)
// Horizontal axis = Z depth (0m entrance at left -> -30m exit at right), Vertical axis = X (-6.8 top -> +6.8 bottom)
function worldToMap(x: number, z: number): { mx: number; my: number } {
  const mx = 26 + (Math.max(0, Math.min(30.5, -z)) / 30.5) * 588;
  const my = 115 + (x / 7.2) * 96;
  return { mx, my };
}

export const P04MultiplayerView: React.FC<P04MultiplayerViewProps> = ({
  config,
  activeRoomCode,
  onChangeRoomCode,
  onUpdateConfig,
  onResetP04,
  onJoin3DMatch,
}) => {
  const [roomInput, setRoomInput] = useState<string>(activeRoomCode);
  const [callsign, setCallsign] = useState<string>('ALPHA-1');
  const [wsState, setWsState] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [snapshot, setSnapshot] = useState<MatchRoomSnapshot | null>(null);
  const [rttSamples, setRttSamples] = useState<number[]>([]);
  const [latestRttMs, setLatestRttMs] = useState<number>(0);
  const [reconnectTested, setReconnectTested] = useState<boolean>(false);
  const [testingReconnect, setTestingReconnect] = useState<boolean>(false);
  const [eventLog, setEventLog] = useState<EventLogItem[]>([]);
  const [artifactTab, setArtifactTab] = useState<ArtifactTabId>('dockerfile');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [botCount, setBotCount] = useState<number>(() => squadWsPool.listBots(activeRoomCode).length);

  const wsRef = useRef<WebSocket | null>(null);
  const localPlayerIdRef = useRef<string>(
    `op_${Math.random().toString(36).slice(2, 8)}`,
  );
  const eventSeqRef = useRef<number>(1);
  const lastRoomCodeRef = useRef<string>(activeRoomCode);

  const pushEvent = useCallback((message: string, tone: EventLogItem['tone'] = 'neutral') => {
    const id = eventSeqRef.current++;
    setEventLog((prev) => [{ id, time: nowStamp(), message, tone }, ...prev].slice(0, 7));
  }, []);

  // Track active squadmate pool count
  useEffect(() => {
    setBotCount(squadWsPool.listBots(activeRoomCode).length);
    return squadWsPool.subscribe(() => {
      setBotCount(squadWsPool.listBots(activeRoomCode).length);
    });
  }, [activeRoomCode]);

  // Connect real operator WebSocket to /ws/match for the active room
  useEffect(() => {
    lastRoomCodeRef.current = activeRoomCode;
    let disposed = false;
    setWsState('connecting');

    const ws = new WebSocket(getMatchWebSocketUrl());
    wsRef.current = ws;

    const pingTimer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping', clientTimeMs: performance.now() }));
      }
    }, 1500);

    ws.addEventListener('open', () => {
      if (disposed) return;
      setWsState('open');
      ws.send(
        JSON.stringify({
          type: 'join',
          roomCode: activeRoomCode,
          playerId: localPlayerIdRef.current,
          callsign: callsign.trim() || 'ALPHA-1',
        }),
      );
      ws.send(JSON.stringify({ type: 'ping', clientTimeMs: performance.now() }));
    });

    ws.addEventListener('message', (ev) => {
      if (disposed) return;
      let msg: WsIncomingPayload;
      try {
        msg = JSON.parse(String(ev.data)) as WsIncomingPayload;
      } catch {
        return;
      }

      if (msg.type === 'pong' && typeof msg.clientTimeMs === 'number') {
        const rtt = Math.max(1, Math.round(performance.now() - msg.clientTimeMs));
        setLatestRttMs(rtt);
        setRttSamples((prev) => [...prev.slice(-19), rtt]);
        return;
      }

      if (msg.snapshot) {
        setSnapshot(msg.snapshot);
      }

      if (msg.type === 'room:snapshot') {
        pushEvent(
          `Joined room ${activeRoomCode} via authoritative WebSocket (${msg.reconnected ? 'slot restored' : 'fresh slot'}).`,
          'good',
        );
      } else if (msg.type === 'player:joined' && msg.playerId !== localPlayerIdRef.current) {
        pushEvent(`${msg.callsign ?? msg.playerId} connected to ${activeRoomCode}.`, 'good');
      } else if (msg.type === 'player:reconnected') {
        setReconnectTested(true);
        pushEvent(
          `${msg.callsign ?? msg.playerId} reconnected cleanly — coordinates & flashlight preserved.`,
          'good',
        );
      } else if (msg.type === 'player:disconnected') {
        pushEvent(
          `${msg.callsign ?? msg.playerId} dropped — slot held in ${config.reconnectGraceSec}s grace window.`,
          'warn',
        );
      } else if (msg.type === 'door:updated' && msg.door) {
        pushEvent(
          `${msg.door.label} ${msg.door.isOpen ? 'opened' : 'closed'} by ${msg.door.lastToggledBy ?? 'server'}.`,
          'neutral',
        );
      } else if (msg.type === 'anomaly:scanned' && msg.anomalyId) {
        pushEvent(`Anomaly ${msg.anomalyId} verified by ${msg.by ?? 'squad'}.`, 'good');
      } else if (msg.type === 'join:rejected') {
        pushEvent(`Join rejected: ${msg.reason ?? 'ROOM_FULL'}.`, 'warn');
      }
    });

    ws.addEventListener('close', () => {
      if (!disposed) setWsState('closed');
    });

    return () => {
      disposed = true;
      window.clearInterval(pingTimer);
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'leave' }));
        }
        ws.close(1000, 'Switching room or view');
      } catch {
        // ignore
      }
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
    };
  }, [activeRoomCode, callsign, config.reconnectGraceSec, pushEvent]);

  const validation = useMemo(() => validateP04NetcodeConfig(config), [config]);
  const jitterMs = useMemo(() => computeJitterMs(rttSamples), [rttSamples]);
  const connectedPlayers = useMemo(
    () => (snapshot ? snapshot.players.filter((p) => p.status === 'connected') : []),
    [snapshot],
  );
  const totalSlotsUsed = snapshot?.players.length ?? 0;

  const handleSwitchRoom = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = roomInput
        .toUpperCase()
        .replace(/[^A-Z0-9-_]/g, '')
        .slice(0, 16) || 'ASYLUM-01';
      setRoomInput(cleaned);
      if (cleaned !== activeRoomCode) {
        squadWsPool.releaseRoom(activeRoomCode);
        onChangeRoomCode(cleaned);
      }
    },
    [activeRoomCode, onChangeRoomCode, roomInput],
  );

  const handleToggleDoor = useCallback((doorId: ReplicatedDoorState['id']) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'door:toggle', doorId }));
    }
  }, []);

  const handleSpawnSquadmate = useCallback(() => {
    const spawned = squadWsPool.spawnSquadmate(activeRoomCode);
    if (!spawned) {
      pushEvent('Squad at maximum 4/4 capacity for this room.', 'warn');
    }
  }, [activeRoomCode, pushEvent]);

  const handleTestDropReconnect = useCallback(async () => {
    if (testingReconnect) return;
    setTestingReconnect(true);
    try {
      await squadWsPool.testDropAndReconnect(activeRoomCode, (phase, who) => {
        if (phase === 'dropped') {
          pushEvent(`Triggered live socket drop for ${who} (4G/Wi-Fi handoff test).`, 'warn');
        } else {
          setReconnectTested(true);
          pushEvent(`${who} re-attached over fresh WebSocket with preserved state.`, 'good');
        }
      });
    } finally {
      setTestingReconnect(false);
    }
  }, [activeRoomCode, pushEvent, testingReconnect]);

  const handleReleaseSquadmates = useCallback(() => {
    squadWsPool.releaseRoom(activeRoomCode);
    pushEvent(`Released extra WebSocket squadmates in ${activeRoomCode}.`, 'neutral');
  }, [activeRoomCode, pushEvent]);

  const composeYaml = useMemo(() => generateMultiplayerComposeYaml(config), [config]);

  const activeArtifact = useMemo(() => {
    switch (artifactTab) {
      case 'dockerfile':
        return {
          filename: 'Dockerfile.dedicated',
          content: P04_UNITY_DEDICATED_DOCKERFILE,
        };
      case 'compose':
        return {
          filename: 'multiplayer-compose.yml',
          content: composeYaml,
        };
      case 'server-cs':
        return {
          filename: 'DedicatedMatchServer.cs',
          content: P04_CSHARP_DEDICATED_SERVER,
        };
      case 'prediction-cs':
        return {
          filename: 'PlayerInputPrediction.cs',
          content: P04_CSHARP_RECONCILIATION,
        };
      case 'reconnect-cs':
        return {
          filename: 'ReconnectSessionManager.cs',
          content: P04_CSHARP_RECONNECT_MANAGER,
        };
    }
  }, [artifactTab, composeYaml]);

  const handleCopy = useCallback((id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  }, []);

  const handleDownloadText = useCallback((filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleExportMasterSpec = useCallback(() => {
    const md = buildMasterP04SpecificationMarkdown(
      config,
      snapshot,
      jitterMs,
      reconnectTested,
    );
    handleDownloadText('the-forgotten-p04-multiplayer-spec.md', md);
  }, [config, handleDownloadText, jitterMs, reconnectTested, snapshot]);

  return (
    <div className="py-8 md:py-10 space-y-12" data-testid="p04-multiplayer-view">
      {/* Header Band */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212A] pb-7">
        <div className="max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.18em] text-[#D99B43]">
            Phase P04 · Multiplayer Foundation
          </div>
          <h1 className="mt-2 font-display text-4xl md:text-5xl font-bold tracking-[0.02em] text-[#F5F3EE] leading-[1.05]">
            Authoritative 4-Player Dedicated Match Server
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#A7ADB8] leading-relaxed">
            Live 30Hz server-authoritative WebSocket match engine validating 1–4 investigator movement bounds, shared corridor doors, flashlight replication, and seamless 4G/Wi-Fi drop recovery alongside deployable Linux dedicated server artifacts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onJoin3DMatch(activeRoomCode)}
            data-testid="p04-join-3d-btn"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Join Live Match in 3D
          </button>
          <button
            type="button"
            onClick={handleExportMasterSpec}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#101318] border border-[#262C37] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P04 Spec
          </button>
          <button
            type="button"
            onClick={onResetP04}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#101318] border border-[#262C37] text-[#9DA3AE] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </section>

      {/* 4-Tile Live Readiness Telemetry Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>WebSocket Authority</span>
            {wsState === 'open' ? (
              <Wifi className="w-4 h-4 text-[#6AB882]" />
            ) : (
              <WifiOff className="w-4 h-4 text-[#D65A4E]" />
            )}
          </div>
          <div
            className={`mt-2 font-mono text-xl font-semibold tabular-nums ${
              wsState === 'open' ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
            data-testid="p04-ws-status"
          >
            {wsState === 'open'
              ? `Live · ${snapshot?.tickRateHz ?? 30} Hz`
              : wsState === 'connecting'
                ? 'Connecting...'
                : 'Disconnected'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1]">
            Room {activeRoomCode} · Tick #{snapshot?.tick ?? 0}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Squad Capacity</span>
            <Users className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className="mt-2 font-mono text-xl font-semibold text-[#F5F3EE] tabular-nums"
            data-testid="p04-squad-count"
          >
            {connectedPlayers.length}/4 Connected
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1] tabular-nums">
            RTT {latestRttMs} ms · Jitter {jitterMs} ms ({jitterMs <= config.jitterBudgetMs ? 'Pass' : 'High'})
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>Server Tick Budget</span>
            <Radio className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div className="mt-2 font-mono text-xl font-semibold text-[#F5F3EE] tabular-nums">
            {(snapshot?.serverTickDurationMs ?? 0.08).toFixed(2)} ms
            <span className="text-xs font-normal text-[#8E95A1]"> / {validation.tickBudgetMs} ms</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1]">
            {validation.maxConcurrentRooms} UDP container ports allocated
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-4">
          <div className="flex items-center justify-between text-xs text-[#8E95A1]">
            <span>P04 Exit Gate</span>
            <ShieldCheck
              className={`w-4 h-4 ${validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'}`}
            />
          </div>
          <div
            className={`mt-2 font-mono text-xl font-semibold tabular-nums ${
              validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8E95A1]">
            Reconnect test: {reconnectTested ? 'Verified' : 'Pending'}
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 01: LIVE WEBSOCKET MATCH CONSOLE & 30M CORRIDOR AUTHORITY    */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1A1E27] pb-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">01</span>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] tracking-wide">
              Live Authoritative Match Room &amp; Corridor Floorplan
            </h2>
          </div>
          <p className="text-xs text-[#8E95A1]">
            Real WebSocket clients connected to <code className="text-[#D99B43]">/ws/match</code> · Shared with 3D Hospital Corridor
          </p>
        </div>

        {/* Control Toolbar */}
        <div className="bg-[#101318] border border-[#1E232D] p-4 flex flex-wrap items-center justify-between gap-4">
          <form onSubmit={handleSwitchRoom} className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2 text-xs text-[#9DA3AE]">
              <span>Room</span>
              <input
                type="text"
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                maxLength={16}
                aria-label="Match room code"
                className="w-32 px-2.5 py-1.5 bg-[#090B0E] border border-[#282E3A] font-mono text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D99B43]"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-[#9DA3AE]">
              <span>Callsign</span>
              <input
                type="text"
                value={callsign}
                onChange={(e) => setCallsign(e.target.value.toUpperCase().slice(0, 14))}
                maxLength={14}
                aria-label="Operator callsign"
                className="w-28 px-2.5 py-1.5 bg-[#090B0E] border border-[#282E3A] font-mono text-xs text-[#F5F3EE] focus:outline-none focus:border-[#D99B43]"
              />
            </label>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-[#171B22] border border-[#2D3442] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer"
            >
              Switch Room
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSpawnSquadmate}
              disabled={totalSlotsUsed >= 4 || wsState !== 'open'}
              data-testid="p04-add-squadmate-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add WS Squadmate ({totalSlotsUsed}/4)
            </button>

            <button
              type="button"
              onClick={handleTestDropReconnect}
              disabled={testingReconnect || wsState !== 'open'}
              data-testid="p04-test-reconnect-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#151A22] border border-[#2E3645] text-[#E6E4DF] hover:border-[#D99B43] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingReconnect ? 'animate-spin' : ''}`} />
              {testingReconnect ? 'Reconnecting...' : 'Test Drop & Reconnect'}
            </button>

            {botCount > 0 && (
              <button
                type="button"
                onClick={handleReleaseSquadmates}
                className="px-3 py-1.5 text-xs font-medium bg-[#14171D] border border-[#2A303B] text-[#9DA3AE] hover:text-[#F5F3EE] transition-colors cursor-pointer"
              >
                Release Extra ({botCount})
              </button>
            )}
          </div>
        </div>

        {/* Floorplan + Shared Door Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 8 cols: Live Top-Down Authoritative SVG Map */}
          <div className="lg:col-span-8 bg-[#101318] border border-[#1E232D] p-5 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F3EE]">
                  30m Asylum Wing · Authoritative Replication Map
                </h3>
                <p className="text-xs text-[#8E95A1]">
                  Live 30Hz positions for investigators, flashlight heading cones, synchronized doors, and stalking entity.
                </p>
              </div>
              <div className="flex items-center gap-4 font-mono text-[11px] text-[#9DA3AE]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 bg-[#D99B43]" /> Investigator
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 bg-[#D65A4E]" /> Entity
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 bg-[#6AB882]" /> Door Open
                </span>
              </div>
            </div>

            <div className="w-full bg-[#080A0D] border border-[#1B2029] p-2 overflow-hidden">
              <svg
                viewBox="0 0 640 230"
                className="w-full h-auto block"
                role="img"
                aria-label="Live authoritative 30m hospital corridor multiplayer map"
                data-testid="p04-authority-map"
              >
                {/* Architectural Grid */}
                {[0, 5, 10, 15, 20, 25, 30].map((m) => {
                  const pt = worldToMap(0, -m);
                  return (
                    <g key={m}>
                      <line
                        x1={pt.mx}
                        y1={14}
                        x2={pt.mx}
                        y2={214}
                        stroke="#141820"
                        strokeWidth="1"
                      />
                      <text
                        x={pt.mx}
                        y={226}
                        textAnchor="middle"
                        fill="#5E6673"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {m}m
                      </text>
                    </g>
                  );
                })}

                {/* Room 101 (x: -1.9..-6.4, z: -4.6..-9.8) */}
                {(() => {
                  const tl = worldToMap(-6.4, -4.6);
                  const br = worldToMap(-1.9, -9.8);
                  return (
                    <g>
                      <rect
                        x={tl.mx}
                        y={tl.my}
                        width={br.mx - tl.mx}
                        height={br.my - tl.my}
                        fill="#10141B"
                        stroke="#2A3140"
                        strokeWidth="1.2"
                      />
                      <text
                        x={tl.mx + 6}
                        y={tl.my + 13}
                        fill="#7F8896"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        RM 101
                      </text>
                    </g>
                  );
                })()}

                {/* Room 102 (x: +1.9..+6.4, z: -12.6..-17.8) */}
                {(() => {
                  const tl = worldToMap(1.9, -12.6);
                  const br = worldToMap(6.4, -17.8);
                  return (
                    <g>
                      <rect
                        x={tl.mx}
                        y={tl.my}
                        width={br.mx - tl.mx}
                        height={br.my - tl.my}
                        fill="#10141B"
                        stroke="#2A3140"
                        strokeWidth="1.2"
                      />
                      <text
                        x={tl.mx + 6}
                        y={br.my - 6}
                        fill="#7F8896"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        RM 102
                      </text>
                    </g>
                  );
                })()}

                {/* Room 103 (x: -1.9..-6.4, z: -20.6..-25.8) */}
                {(() => {
                  const tl = worldToMap(-6.4, -20.6);
                  const br = worldToMap(-1.9, -25.8);
                  return (
                    <g>
                      <rect
                        x={tl.mx}
                        y={tl.my}
                        width={br.mx - tl.mx}
                        height={br.my - tl.my}
                        fill="#10141B"
                        stroke="#2A3140"
                        strokeWidth="1.2"
                      />
                      <text
                        x={tl.mx + 6}
                        y={tl.my + 13}
                        fill="#7F8896"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        RM 103
                      </text>
                    </g>
                  );
                })()}

                {/* Main 30m Corridor (x: -1.9..+1.9, z: 0..-30) */}
                {(() => {
                  const tl = worldToMap(-1.9, 0);
                  const br = worldToMap(1.9, -30);
                  return (
                    <rect
                      x={tl.mx}
                      y={tl.my}
                      width={br.mx - tl.mx}
                      height={br.my - tl.my}
                      fill="#131720"
                      stroke="#394152"
                      strokeWidth="1.4"
                    />
                  );
                })()}

                {/* Synchronized Corridor Doors */}
                {(snapshot?.doors ?? []).map((door) => {
                  const pt = worldToMap(door.x, door.z);
                  return (
                    <g key={door.id}>
                      <line
                        x1={pt.mx - 10}
                        y1={pt.my}
                        x2={door.isOpen ? pt.mx - 2 : pt.mx + 10}
                        y2={door.isOpen ? pt.my + (door.x < 0 ? -12 : 12) : pt.my}
                        stroke={door.isOpen ? '#6AB882' : '#D99B43'}
                        strokeWidth="3"
                      />
                    </g>
                  );
                })}

                {/* Authoritative Stalking Creature */}
                {snapshot && (() => {
                  const cpt = worldToMap(snapshot.creature.x, snapshot.creature.z);
                  return (
                    <g>
                      <circle
                        cx={cpt.mx}
                        cy={cpt.my}
                        r={10}
                        fill="rgba(214, 90, 78, 0.18)"
                        stroke="#D65A4E"
                        strokeWidth="1.2"
                      />
                      <circle cx={cpt.mx} cy={cpt.my} r={4} fill="#D65A4E" />
                      <text
                        x={cpt.mx}
                        y={cpt.my - 13}
                        textAnchor="middle"
                        fill="#E58B82"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        ENTITY ({snapshot.creature.mode.toUpperCase()})
                      </text>
                    </g>
                  );
                })()}

                {/* Replicated Investigators (1-4) */}
                {(snapshot?.players ?? []).map((p) => {
                  const pt = worldToMap(p.x, p.z);
                  // Convert 3D yaw (0 = -Z -> +mx on map, +yaw turns left toward -X -> -my on map)
                  const fwdMx = Math.cos(p.yaw);
                  const fwdMy = -Math.sin(p.yaw);
                  const coneLen = 34;
                  const coneSpread = 0.34;
                  const leftX = pt.mx + (fwdMx * Math.cos(coneSpread) - fwdMy * Math.sin(coneSpread)) * coneLen;
                  const leftY = pt.my + (fwdMx * Math.sin(coneSpread) + fwdMy * Math.cos(coneSpread)) * coneLen;
                  const rightX = pt.mx + (fwdMx * Math.cos(-coneSpread) - fwdMy * Math.sin(-coneSpread)) * coneLen;
                  const rightY = pt.my + (fwdMx * Math.sin(-coneSpread) + fwdMy * Math.cos(-coneSpread)) * coneLen;

                  return (
                    <g key={p.playerId} opacity={p.status === 'connected' ? 1 : 0.45}>
                      {p.flashlightOn && p.status === 'connected' && (
                        <polygon
                          points={`${pt.mx},${pt.my} ${leftX},${leftY} ${rightX},${rightY}`}
                          fill="rgba(217, 155, 67, 0.22)"
                        />
                      )}
                      <circle
                        cx={pt.mx}
                        cy={pt.my}
                        r={5}
                        fill={p.colorHex}
                        stroke="#090A0C"
                        strokeWidth="1.5"
                      />
                      <text
                        x={pt.mx}
                        y={pt.my + 15}
                        textAnchor="middle"
                        fill="#E6E4DF"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {p.callsign}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Shared Door Toggles Row */}
            <div className="mt-4 pt-4 border-t border-[#1C212A] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#A7ADB8]">
                Shared Corridor Doors (Replicated to all clients &amp; 3D hinges)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {(snapshot?.doors ?? [
                  { id: 'door-101' as const, label: 'Room 101 Door', isOpen: true },
                  { id: 'door-102' as const, label: 'Room 102 Door', isOpen: true },
                  { id: 'door-103' as const, label: 'Room 103 Door', isOpen: false },
                ]).map((door) => (
                  <button
                    key={door.id}
                    type="button"
                    onClick={() => handleToggleDoor(door.id)}
                    data-testid={`p04-toggle-${door.id}`}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                      door.isOpen
                        ? 'bg-[#111E17] border-[#386B49] text-[#A2DEB4]'
                        : 'bg-[#191510] border-[#664A22] text-[#E6C080]'
                    }`}
                  >
                    {door.isOpen ? (
                      <DoorOpen className="w-3.5 h-3.5" />
                    ) : (
                      <DoorClosed className="w-3.5 h-3.5" />
                    )}
                    {door.label.replace(' Door', '')}: {door.isOpen ? 'OPEN' : 'CLOSED'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right 4 cols: Live Server Authority Event Log */}
          <div className="lg:col-span-4 bg-[#101318] border border-[#1E232D] p-5 flex flex-col">
            <h3 className="text-sm font-semibold text-[#F5F3EE]">
              Authoritative Server Event Stream
            </h3>
            <p className="mt-1 text-xs text-[#8E95A1]">
              Confirmed room joins, door mutations, anomaly scans, and drop/reconnect slot recoveries.
            </p>
            <div className="mt-4 flex-1 space-y-2 overflow-y-auto max-h-[260px]">
              {eventLog.length === 0 ? (
                <div className="text-xs font-mono text-[#737A87] py-4">
                  Waiting for WebSocket room snapshot...
                </div>
              ) : (
                eventLog.map((ev) => (
                  <div
                    key={ev.id}
                    className="border-l-2 pl-3 py-1.5 bg-[#0C0F14] text-xs"
                    style={{
                      borderColor:
                        ev.tone === 'good'
                          ? '#6AB882'
                          : ev.tone === 'warn'
                            ? '#D99B43'
                            : '#384152',
                    }}
                  >
                    <div className="font-mono text-[10px] text-[#7E8591]">{ev.time}</div>
                    <div className="mt-0.5 text-[#D8DADF] leading-snug">{ev.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Squad Replication Roster Table */}
        <div className="bg-[#101318] border border-[#1E232D] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E232D] bg-[#0C0F13] text-[#8E95A1] font-mono">
                <th className="py-3 px-4 font-medium">Investigator</th>
                <th className="py-3 px-4 font-medium">Connection</th>
                <th className="py-3 px-4 font-medium">Corridor Pos (X / Z)</th>
                <th className="py-3 px-4 font-medium">Kit &amp; Light</th>
                <th className="py-3 px-4 font-medium">Ack Seq</th>
                <th className="py-3 px-4 font-medium">RTT</th>
                <th className="py-3 px-4 font-medium">Reconnects</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F28] font-mono tabular-nums">
              {(snapshot?.players ?? []).map((p) => (
                <tr key={p.playerId} className="hover:bg-[#13171F]">
                  <td className="py-3 px-4 text-[#F5F3EE] font-semibold">
                    <span
                      className="inline-block w-2.5 h-2.5 mr-2 align-middle"
                      style={{ backgroundColor: p.colorHex }}
                    />
                    {p.callsign}
                    {p.playerId === localPlayerIdRef.current && (
                      <span className="ml-2 text-[10px] text-[#D99B43]">YOU</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        p.status === 'connected' ? 'text-[#6AB882]' : 'text-[#D99B43]'
                      }
                    >
                      {p.status === 'connected' ? 'Connected' : 'Grace Slot Held'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#C6CBD3]">
                    {p.x.toFixed(2)}m / {p.z.toFixed(2)}m
                  </td>
                  <td className="py-3 px-4 text-[#C6CBD3]">
                    {p.itemSlot.toUpperCase()} · {p.flashlightOn ? 'Beam On' : 'Dark'}
                  </td>
                  <td className="py-3 px-4 text-[#9DA3AE]">#{p.lastAckSeq}</td>
                  <td className="py-3 px-4 text-[#C6CBD3]">{p.rttMs} ms</td>
                  <td className="py-3 px-4 text-[#D99B43]">{p.reconnectCount}</td>
                </tr>
              ))}
              {(!snapshot || snapshot.players.length === 0) && (
                <tr>
                  <td colSpan={7} className="py-5 px-4 text-center text-[#7E8591]">
                    Connecting to authoritative room {activeRoomCode}...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 02: DEDICATED LINUX SERVER & UDP TRANSPORT CONFIGURATOR      */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1A1E27] pb-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">02</span>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] tracking-wide">
              Linux Dedicated Server &amp; Mobile UDP Transport Profile
            </h2>
          </div>
          <p className="text-xs text-[#8E95A1]">
            Configure Unity Linux headless container tick rate, jitter ceiling, and reconnect window
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Controls */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-5">
            <div>
              <label className="block text-xs font-medium text-[#B3B8C2] mb-2">
                Authoritative Server Tick Rate
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([20, 30, 60] as const).map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => onUpdateConfig({ tickRateHz: hz })}
                    className={`py-2 text-xs font-mono border transition-colors cursor-pointer ${
                      config.tickRateHz === hz
                        ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                        : 'bg-[#0C0E12] border-[#262C37] text-[#B3B8C2] hover:text-[#F5F3EE]'
                    }`}
                  >
                    {hz} Hz ({(1000 / hz).toFixed(1)} ms)
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Mobile Jitter Ceiling</span>
                  <span className="font-mono text-[#D99B43]">{config.jitterBudgetMs} ms</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={220}
                  step={10}
                  value={config.jitterBudgetMs}
                  onChange={(e) => onUpdateConfig({ jitterBudgetMs: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Interpolation Buffer</span>
                  <span className="font-mono text-[#D99B43]">{config.interpolationDelayMs} ms</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={140}
                  step={6}
                  value={config.interpolationDelayMs}
                  onChange={(e) => onUpdateConfig({ interpolationDelayMs: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-[#B3B8C2]">Reconnect Grace</span>
                  <span className="font-mono text-[#F5F3EE]">{config.reconnectGraceSec}s</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={90}
                  step={5}
                  value={config.reconnectGraceSec}
                  onChange={(e) => onUpdateConfig({ reconnectGraceSec: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </div>

              <label className="block text-xs text-[#B3B8C2]">
                <span>UDP Start Port</span>
                <input
                  type="number"
                  min={1024}
                  max={60000}
                  value={config.udpPortStart}
                  onChange={(e) => onUpdateConfig({ udpPortStart: Number(e.target.value) || 7777 })}
                  className="mt-1.5 w-full px-2.5 py-1.5 bg-[#090B0E] border border-[#262C37] font-mono text-xs text-[#F5F3EE]"
                />
              </label>

              <label className="block text-xs text-[#B3B8C2]">
                <span>UDP End Port</span>
                <input
                  type="number"
                  min={1056}
                  max={65535}
                  value={config.udpPortEnd}
                  onChange={(e) => onUpdateConfig({ udpPortEnd: Number(e.target.value) || 7840 })}
                  className="mt-1.5 w-full px-2.5 py-1.5 bg-[#090B0E] border border-[#262C37] font-mono text-xs text-[#F5F3EE]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#1B202A]">
              <label className="flex items-center justify-between gap-3 p-3 bg-[#0C0F14] border border-[#1E232D] cursor-pointer">
                <span className="text-xs text-[#D6D9DF]">Server-Authoritative AI &amp; Doors</span>
                <input
                  type="checkbox"
                  checked={config.serverAuthoritativeAi}
                  onChange={(e) => onUpdateConfig({ serverAuthoritativeAi: e.target.checked })}
                  className="accent-[#D99B43]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 p-3 bg-[#0C0F14] border border-[#1E232D] cursor-pointer">
                <span className="text-xs text-[#D6D9DF]">Headless Docker Containers</span>
                <input
                  type="checkbox"
                  checked={config.headlessContainerized}
                  onChange={(e) => onUpdateConfig({ headlessContainerized: e.target.checked })}
                  className="accent-[#D99B43]"
                />
              </label>
            </div>
          </div>

          {/* 6-Gate Pre-Flight Validator */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F5F3EE]">
                P04 Dedicated Server Pre-Flight Gates
              </h3>
              <span
                className={`font-mono text-xs ${
                  validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
                }`}
              >
                {validation.passedCount}/{validation.totalCount} Passing
              </span>
            </div>

            <div className="space-y-2.5">
              {validation.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-3 bg-[#0C0F14] border border-[#1C212B] flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-medium text-[#ECEAE4]">{chk.label}</div>
                    <div className="mt-0.5 text-[11px] text-[#8E95A1] leading-relaxed">
                      {chk.detail}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      chk.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                    }`}
                  >
                    {chk.passed ? 'PASS' : 'FIX'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 03: DEPLOYABLE LINUX SERVER & UNITY NETCODE ARTIFACTS        */}
      {/* ==================================================================== */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#1A1E27] pb-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">03</span>
            <h2 className="font-display text-2xl font-semibold text-[#F5F3EE] tracking-wide">
              Deployable Dedicated Server &amp; Unity Netcode Artifacts
            </h2>
          </div>
          <p className="text-xs text-[#8E95A1]">
            Ready-to-commit Ubuntu headless Dockerfile, Compose manifest, and C# Netcode classes
          </p>
        </div>

        <div className="bg-[#101318] border border-[#1E232D]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#1E232D] bg-[#0C0F14]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'dockerfile', label: 'Dockerfile.dedicated' },
                  { id: 'compose', label: 'multiplayer-compose.yml' },
                  { id: 'server-cs', label: 'DedicatedMatchServer.cs' },
                  { id: 'prediction-cs', label: 'PlayerInputPrediction.cs' },
                  { id: 'reconnect-cs', label: 'ReconnectSessionManager.cs' },
                ] as { id: ArtifactTabId; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setArtifactTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                    artifactTab === tab.id
                      ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                      : 'bg-[#141820] text-[#A7ADB8] hover:text-[#F5F3EE]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(activeArtifact.filename, activeArtifact.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer"
              >
                {copiedId === activeArtifact.filename ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#6AB882]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadText(activeArtifact.filename, activeArtifact.content)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#2B3240] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download
              </button>
            </div>
          </div>

          <pre className="p-5 overflow-x-auto text-xs font-mono leading-relaxed text-[#CFD4DC] bg-[#090B0E] max-h-[380px]">
            <code>{activeArtifact.content}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};

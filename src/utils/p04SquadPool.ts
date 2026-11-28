import type { SharedItemSlot } from '../data/p04MultiplayerData.ts';

export interface ActiveSquadBotHandle {
  playerId: string;
  callsign: string;
  roomCode: string;
  ws: WebSocket;
  intervalId: number;
  seq: number;
  phaseOffset: number;
  x: number;
  z: number;
  yaw: number;
  flashlightOn: boolean;
  itemSlot: SharedItemSlot;
  dropped: boolean;
}

const CALLSIGN_POOL = ['BRAVO-2', 'CHARLIE-3', 'DELTA-4'];
const SLOT_POOL: SharedItemSlot[] = ['emf', 'thermal', 'nvg'];

export function getMatchWebSocketUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/match`;
}

class SquadWebSocketPool {
  private bots: ActiveSquadBotHandle[] = [];
  private listeners = new Set<() => void>();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit() {
    for (const fn of this.listeners) fn();
  }

  public listBots(roomCode?: string): ActiveSquadBotHandle[] {
    if (!roomCode) return [...this.bots];
    return this.bots.filter((b) => b.roomCode === roomCode);
  }

  public spawnSquadmate(roomCode: string): ActiveSquadBotHandle | null {
    const roomBots = this.listBots(roomCode);
    if (roomBots.length >= 3) return null;

    const usedCallsigns = new Set(roomBots.map((b) => b.callsign));
    const slotIndex = CALLSIGN_POOL.findIndex((c) => !usedCallsigns.has(c));
    const idx = slotIndex >= 0 ? slotIndex : roomBots.length;
    const callsign = CALLSIGN_POOL[idx] ?? `UNIT-${idx + 2}`;
    const playerId = `ws_squad_${roomCode.toLowerCase()}_${idx + 2}`;
    const itemSlot = SLOT_POOL[idx] ?? 'emf';

    const handle = this.openBotSocket(roomCode, playerId, callsign, idx, itemSlot);
    this.bots.push(handle);
    this.emit();
    return handle;
  }

  private openBotSocket(
    roomCode: string,
    playerId: string,
    callsign: string,
    idx: number,
    itemSlot: SharedItemSlot,
    existingState?: { x: number; z: number; yaw: number; seq: number },
  ): ActiveSquadBotHandle {
    const ws = new WebSocket(getMatchWebSocketUrl());
    const phaseOffset = idx * 2.1 + 0.6;
    // Place teammates ahead in clear sightlines down the 30m corridor
    const baseZones = [-5.6, -9.8, -14.2];
    const baseZ = baseZones[idx] ?? (-6.0 - idx * 4.0);
    const startZ = existingState?.z ?? baseZ;
    const startX = existingState?.x ?? (idx === 0 ? -0.65 : idx === 1 ? 0.65 : -0.2);

    const handle: ActiveSquadBotHandle = {
      playerId,
      callsign,
      roomCode,
      ws,
      intervalId: 0,
      seq: existingState?.seq ?? 0,
      phaseOffset,
      x: startX,
      z: startZ,
      yaw: existingState?.yaw ?? 0,
      flashlightOn: true,
      itemSlot,
      dropped: false,
    };

    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          type: 'join',
          roomCode,
          playerId,
          callsign,
        }),
      );
      // Immediately send initial corridor position
      handle.seq += 1;
      ws.send(
        JSON.stringify({
          type: 'input:move',
          seq: handle.seq,
          x: handle.x,
          y: 1.62,
          z: handle.z,
          yaw: handle.yaw,
          pitch: -0.02,
          flashlightOn: handle.flashlightOn,
          isCrouching: false,
          itemSlot: handle.itemSlot,
          rttMs: 18 + idx * 7,
        }),
      );
    });

    // Stream real movement packets at ~12Hz along the 30m corridor
    handle.intervalId = window.setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const t = performance.now() / 1000 + handle.phaseOffset;
      const nextZ = baseZ + Math.sin(t * 0.42) * 1.8;
      const nextX = (idx === 0 ? -0.55 : idx === 1 ? 0.55 : 0) + Math.cos(t * 0.55) * 0.35;
      const dx = nextX - handle.x;
      const dz = nextZ - handle.z;
      if (Math.hypot(dx, dz) > 0.004) {
        handle.yaw = Math.atan2(-dx, -dz);
      }
      handle.x = nextX;
      handle.z = nextZ;
      handle.seq += 1;
      ws.send(
        JSON.stringify({
          type: 'input:move',
          seq: handle.seq,
          x: Number(handle.x.toFixed(3)),
          y: 1.62,
          z: Number(handle.z.toFixed(3)),
          yaw: Number(handle.yaw.toFixed(3)),
          pitch: -0.02,
          flashlightOn: handle.flashlightOn,
          isCrouching: false,
          itemSlot: handle.itemSlot,
          rttMs: Math.round(16 + idx * 6 + Math.abs(Math.sin(t * 1.3)) * 12),
        }),
      );
    }, 85);

    return handle;
  }

  public async testDropAndReconnect(
    roomCode: string,
    onPhaseChange?: (phase: 'dropped' | 'reconnected', callsign: string) => void,
  ): Promise<boolean> {
    let target: ActiveSquadBotHandle | undefined = this.listBots(roomCode)[0];
    if (!target) {
      target = this.spawnSquadmate(roomCode) ?? undefined;
      if (!target) return false;
      await new Promise((r) => window.setTimeout(r, 250));
    }

    const saved = {
      playerId: target.playerId,
      callsign: target.callsign,
      roomCode: target.roomCode,
      idx: Math.max(0, CALLSIGN_POOL.indexOf(target.callsign)),
      itemSlot: target.itemSlot,
      x: target.x,
      z: target.z,
      yaw: target.yaw,
      seq: target.seq,
    };

    // Genuine TCP/WS close so server parks the player in disconnected grace state
    window.clearInterval(target.intervalId);
    target.dropped = true;
    try {
      target.ws.close(1000, 'Simulated mobile handoff drop');
    } catch {
      // ignore close errors
    }
    this.emit();
    onPhaseChange?.('dropped', saved.callsign);

    await new Promise((r) => window.setTimeout(r, 850));

    // Reopen fresh WebSocket with identical playerId to verify authoritative slot recovery
    const botIndex = this.bots.findIndex((b) => b.playerId === saved.playerId);
    const replacement = this.openBotSocket(
      saved.roomCode,
      saved.playerId,
      saved.callsign,
      saved.idx,
      saved.itemSlot,
      { x: saved.x, z: saved.z, yaw: saved.yaw, seq: saved.seq },
    );
    if (botIndex >= 0) {
      this.bots[botIndex] = replacement;
    } else {
      this.bots.push(replacement);
    }
    this.emit();
    onPhaseChange?.('reconnected', saved.callsign);
    return true;
  }

  public releaseRoom(roomCode: string) {
    const remaining: ActiveSquadBotHandle[] = [];
    for (const bot of this.bots) {
      if (bot.roomCode === roomCode) {
        window.clearInterval(bot.intervalId);
        try {
          if (bot.ws.readyState === WebSocket.OPEN) {
            bot.ws.send(JSON.stringify({ type: 'leave' }));
          }
          bot.ws.close(1000, 'Released by operator');
        } catch {
          // ignore
        }
      } else {
        remaining.push(bot);
      }
    }
    this.bots = remaining;
    this.emit();
  }

  public releaseAll() {
    for (const bot of this.bots) {
      window.clearInterval(bot.intervalId);
      try {
        if (bot.ws.readyState === WebSocket.OPEN) {
          bot.ws.send(JSON.stringify({ type: 'leave' }));
        }
        bot.ws.close(1000, 'Pool cleared');
      } catch {
        // ignore
      }
    }
    this.bots = [];
    this.emit();
  }
}

export const squadWsPool = new SquadWebSocketPool();

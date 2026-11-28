import {
  CORRIDOR_ANOMALIES,
  resolveCorridorMovement,
  stepCreaturePerception,
  type CreatureSimState,
} from '../utils/benchmarkLogic.ts';
import type {
  MatchRoomSnapshot,
  ReplicatedDoorState,
  ReplicatedPlayerState,
  SharedItemSlot,
} from '../data/p04MultiplayerData.ts';

const VALID_ITEM_SLOTS: ReadonlySet<string> = new Set<SharedItemSlot>([
  'flashlight',
  'emf',
  'thermal',
  'nvg',
]);
const VALID_ANOMALY_IDS: ReadonlySet<string> = new Set(CORRIDOR_ANOMALIES.map((a) => a.id));

const PLAYER_PALETTE =['#D99B43', '#6AB882', '#6CA0DC', '#D67C6C'];

const SPAWN_OFFSETS: [number, number][] = [
  [-0.7, -1.6],
  [0.7, -1.6],
  [-0.7, -2.9],
  [0.7, -2.9],
];

interface InternalRoom {
  roomCode: string;
  createdAtMs: number;
  tick: number;
  tickRateHz: number;
  lastTickDurationMs: number;
  reconnectGraceMs: number;
  players: Map<string, ReplicatedPlayerState>;
  doors: Map<ReplicatedDoorState['id'], ReplicatedDoorState>;
  scannedAnomalies: Set<string>;
  creature: CreatureSimState;
}

export function sanitizeRoomCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12);
  return cleaned || 'ASYLUM-01';
}

function createInitialDoors(): Map<ReplicatedDoorState['id'], ReplicatedDoorState> {
  const map = new Map<ReplicatedDoorState['id'], ReplicatedDoorState>();
  map.set('door-101', {
    id: 'door-101',
    label: 'Room 101 · Exam Ward',
    x: -1.9,
    z: -7.2,
    isOpen: true,
    lastToggledBy: null,
  });
  map.set('door-102', {
    id: 'door-102',
    label: 'Room 102 · Records',
    x: 1.9,
    z: -15.2,
    isOpen: true,
    lastToggledBy: null,
  });
  map.set('door-103', {
    id: 'door-103',
    label: 'Room 103 · Isolation',
    x: -1.9,
    z: -23.2,
    isOpen: true,
    lastToggledBy: null,
  });
  return map;
}

export class MultiplayerRoomManager {
  private rooms: Map<string, InternalRoom> = new Map();

  public getOrCreateRoom(rawCode: string, tickRateHz = 30): InternalRoom {
    const roomCode = sanitizeRoomCode(rawCode);
    let room = this.rooms.get(roomCode);
    if (!room) {
      room = {
        roomCode,
        createdAtMs: Date.now(),
        tick: 0,
        tickRateHz,
        lastTickDurationMs: 0.4,
        reconnectGraceMs: 45_000,
        players: new Map(),
        doors: createInitialDoors(),
        scannedAnomalies: new Set(),
        creature: {
          x: 0,
          z: -21.5,
          patrolDir: -1,
          mode: 'patrol',
          alertness: 0,
          targetX: 0,
          targetZ: -21.5,
        },
      };
      this.rooms.set(roomCode, room);
    }
    return room;
  }

  public joinOrReconnect(
    rawCode: string,
    playerId: string,
    callsign: string,
  ): {
    ok: boolean;
    reconnected: boolean;
    reason?: string;
    snapshot: MatchRoomSnapshot;
  } {
    const room = this.getOrCreateRoom(rawCode);
    const existing = room.players.get(playerId);

    if (existing) {
      const wasDisconnected = existing.status === 'disconnected';
      existing.status = 'connected';
      existing.disconnectedAtMs = null;
      existing.callsign = callsign.slice(0, 24) || existing.callsign;
      if (wasDisconnected) {
        existing.reconnectCount += 1;
      }
      return {
        ok: true,
        reconnected: wasDisconnected,
        snapshot: this.getSnapshot(room.roomCode),
      };
    }

    if (room.players.size >= 4) {
      // Reclaim the oldest abandoned disconnected slot if fewer than 4 players are actively connected
      let oldestDisconnectedId: string | null = null;
      let oldestDisconnectedAt = Infinity;
      for (const [pid, p] of room.players.entries()) {
        if (p.status === 'disconnected' && (p.disconnectedAtMs ?? 0) < oldestDisconnectedAt) {
          oldestDisconnectedAt = p.disconnectedAtMs ?? 0;
          oldestDisconnectedId = pid;
        }
      }
      if (oldestDisconnectedId) {
        room.players.delete(oldestDisconnectedId);
      } else {
        return {
          ok: false,
          reconnected: false,
          reason: 'MATCH_FULL',
          snapshot: this.getSnapshot(room.roomCode),
        };
      }
    }

    const slotIdx = room.players.size;
    const [sx, sz] = SPAWN_OFFSETS[slotIdx % SPAWN_OFFSETS.length];
    const colorHex = PLAYER_PALETTE[slotIdx % PLAYER_PALETTE.length];

    const player: ReplicatedPlayerState = {
      playerId,
      callsign: callsign.slice(0, 24) || `Investigator_${slotIdx + 1}`,
      colorHex,
      x: sx,
      y: 1.62,
      z: sz,
      yaw: 0,
      pitch: -0.02,
      flashlightOn: true,
      isCrouching: false,
      itemSlot: 'flashlight',
      status: 'connected',
      lastAckSeq: 0,
      rttMs: 12,
      reconnectCount: 0,
      disconnectedAtMs: null,
    };

    room.players.set(playerId, player);
    return {
      ok: true,
      reconnected: false,
      snapshot: this.getSnapshot(room.roomCode),
    };
  }

  public markDisconnected(rawCode: string, playerId: string, nowMs = Date.now()): boolean {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return false;
    const player = room.players.get(playerId);
    if (!player) return false;
    player.status = 'disconnected';
    player.disconnectedAtMs = nowMs;
    return true;
  }

  public removePlayer(rawCode: string, playerId: string): boolean {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return false;
    return room.players.delete(playerId);
  }

  public applyMoveInput(
    rawCode: string,
    playerId: string,
    payload: {
      seq: number;
      x: number;
      y?: number;
      z: number;
      yaw: number;
      pitch?: number;
      flashlightOn?: boolean;
      isCrouching?: boolean;
      itemSlot?: SharedItemSlot;
      rttMs?: number;
    },
  ): ReplicatedPlayerState | null {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;
    const player = room.players.get(playerId);
    if (!player || player.status !== 'connected') return null;

    // Server-authoritative collision validation prevents wall clipping / teleport cheats
    const maxStep = 2.4;
    const dx = Math.max(-maxStep, Math.min(maxStep, payload.x - player.x));
    const dz = Math.max(-maxStep, Math.min(maxStep, payload.z - player.z));
    const resolved = resolveCorridorMovement(
      player.x,
      player.z,
      player.x + dx,
      player.z + dz,
    );

    player.x = Number(resolved.x.toFixed(3));
    player.z = Number(resolved.z.toFixed(3));
    if (typeof payload.y === 'number' && Number.isFinite(payload.y)) {
      player.y = Math.max(0.95, Math.min(1.8, Number(payload.y.toFixed(2))));
    }
    if (typeof payload.yaw === 'number' && Number.isFinite(payload.yaw)) {
      player.yaw = Number(payload.yaw.toFixed(3));
    }
    if (typeof payload.pitch === 'number' && Number.isFinite(payload.pitch)) {
      player.pitch = Math.max(-0.85, Math.min(0.85, Number(payload.pitch.toFixed(3))));
    }
    if (typeof payload.flashlightOn === 'boolean') {
      player.flashlightOn = payload.flashlightOn;
    }
    if (typeof payload.isCrouching === 'boolean') {
      player.isCrouching = payload.isCrouching;
    }
    if (typeof payload.itemSlot === 'string' && VALID_ITEM_SLOTS.has(payload.itemSlot)) {
      player.itemSlot = payload.itemSlot;
    }
    if (typeof payload.rttMs === 'number' && Number.isFinite(payload.rttMs)) {
      player.rttMs = Math.max(1, Math.min(999, Math.round(payload.rttMs)));
    }
    if (typeof payload.seq === 'number' && payload.seq >= player.lastAckSeq) {
      player.lastAckSeq = payload.seq;
    }
    return player;
  }

  public toggleDoor(
    rawCode: string,
    doorId: ReplicatedDoorState['id'],
    actorCallsign: string,
  ): ReplicatedDoorState | null {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;
    const door = room.doors.get(doorId);
    if (!door) return null;
    door.isOpen = !door.isOpen;
    door.lastToggledBy = actorCallsign.slice(0, 24);
    return { ...door };
  }

  public scanAnomaly(rawCode: string, anomalyId: string): boolean {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return false;
    if (!VALID_ANOMALY_IDS.has(anomalyId)) return false;
    if (room.scannedAnomalies.has(anomalyId)) {
      return false; // Idempotent: ignore duplicate scan broadcasts
    }
    room.scannedAnomalies.add(anomalyId);
    return true;
  }

  public stepRoomTick(rawCode: string, dtSec: number, nowMs = Date.now()): MatchRoomSnapshot | null {
    const room = this.rooms.get(sanitizeRoomCode(rawCode));
    if (!room) return null;

    const startPerf = performance.now();
    room.tick += 1;

    // Expire disconnected slots past grace window
    for (const [pid, p] of room.players.entries()) {
      if (
        p.status === 'disconnected' &&
        p.disconnectedAtMs !== null &&
        nowMs - p.disconnectedAtMs > room.reconnectGraceMs
      ) {
        room.players.delete(pid);
      }
    }

    // Authoritative creature perception evaluates the nearest active connected investigator
    const connected = Array.from(room.players.values()).filter(
      (p) => p.status === 'connected',
    );
    if (connected.length > 0) {
      let nearest = connected[0];
      let bestDist = Math.hypot(
        nearest.x - room.creature.x,
        nearest.z - room.creature.z,
      );
      for (let i = 1; i < connected.length; i++) {
        const d = Math.hypot(
          connected[i].x - room.creature.x,
          connected[i].z - room.creature.z,
        );
        if (d < bestDist) {
          bestDist = d;
          nearest = connected[i];
        }
      }
      room.creature = stepCreaturePerception(
        room.creature,
        nearest.x,
        nearest.z,
        nearest.flashlightOn,
        false,
        nearest.isCrouching,
        dtSec,
      );
    }

    const elapsedMs = performance.now() - startPerf;
    room.lastTickDurationMs = Number(Math.max(0.05, elapsedMs).toFixed(2));
    return this.getSnapshot(room.roomCode);
  }

  public getSnapshot(rawCode: string): MatchRoomSnapshot {
    const room = this.getOrCreateRoom(rawCode);
    return {
      roomCode: room.roomCode,
      tick: room.tick,
      tickRateHz: room.tickRateHz,
      serverTickDurationMs: room.lastTickDurationMs,
      uptimeSec: Math.floor((Date.now() - room.createdAtMs) / 1000),
      players: Array.from(room.players.values()).map((p) => ({ ...p })),
      doors: Array.from(room.doors.values()).map((d) => ({ ...d })),
      scannedAnomalies: Array.from(room.scannedAnomalies),
      creature: {
        x: Number(room.creature.x.toFixed(3)),
        z: Number(room.creature.z.toFixed(3)),
        mode: room.creature.mode,
      },
    };
  }

  public listActiveRoomSummaries() {
    return Array.from(this.rooms.values()).map((r) => ({
      roomCode: r.roomCode,
      tick: r.tick,
      tickRateHz: r.tickRateHz,
      serverTickDurationMs: r.lastTickDurationMs,
      connectedPlayers: Array.from(r.players.values()).filter(
        (p) => p.status === 'connected',
      ).length,
      totalSlots: r.players.size,
      scannedAnomalies: r.scannedAnomalies.size,
    }));
  }

  public getActiveRoomCodes(): string[] {
    return Array.from(this.rooms.keys());
  }

  public hasRoom(rawCode: string): boolean {
    return this.rooms.has(sanitizeRoomCode(rawCode));
  }

  public hasPlayer(rawCode: string, playerId: string): boolean {
    return this.rooms.get(sanitizeRoomCode(rawCode))?.players.has(playerId) ?? false;
  }

  public roomCount(): number {
    return this.rooms.size;
  }

  /**
   * Drops disconnected slots past their grace window and deletes rooms left with
   * no players. Rooms are otherwise never freed, so without this a client could
   * grow server memory forever by joining random room codes.
   */
  public pruneIdleRooms(nowMs = Date.now()): number {
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      for (const [pid, p] of room.players.entries()) {
        if (
          p.status === 'disconnected' &&
          p.disconnectedAtMs !== null &&
          nowMs - p.disconnectedAtMs > room.reconnectGraceMs
        ) {
          room.players.delete(pid);
        }
      }
      if (room.players.size === 0) {
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }
}

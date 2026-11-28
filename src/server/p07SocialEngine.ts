import crypto from 'node:crypto';
import type {
  ActiveBanRecord,
  BanScope,
  MatchmakingTicketState,
  ModerationReportRecord,
  PartyRoomState,
  ReportCategory,
  SocialFriendRecord,
  SocialHubSnapshot,
  VoiceRegionId,
} from '../data/p07SocialData.ts';
import { applyFields, pickFields } from './stateCodec.ts';

const VALID_REGIONS = new Set<VoiceRegionId>(['ap-south-1', 'eu-central-1', 'us-east-1']);
const VALID_DIFFICULTIES = new Set<'standard' | 'nightmare' | 'insanity'>([
  'standard',
  'nightmare',
  'insanity',
]);
const VALID_REPORT_CATEGORIES = new Set<ReportCategory>([
  'voice_abuse',
  'griefing',
  'cheating',
  'harassment',
]);
const VALID_BAN_SCOPES = new Set<BanScope>(['voice_mute', 'matchmaking_ban', 'account_ban']);

export function sanitizeCallsign(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned.toUpperCase() : 'ALPHA-1';
}

export function generatePrivateRoomCode(): string {
  const num = crypto.randomInt(1000, 9999);
  return `WARD-${num}`;
}

/**
 * Authoritative server-side Social, Party, Matchmaking Queue, and Moderation Enforcement engine.
 * Models the PostgreSQL (Friends, Parties, Reports, Bans) + Redis matchmaking queue contracts.
 */
const SOCIAL_STATE_KEYS = ['friends', 'party', 'matchmaking', 'reports', 'bans'] as const;

export class SocialHubManager {
  private readonly localPlayerId = 'usr_alpha_1';
  private readonly localCallsign = 'ALPHA-1';
  private friends: SocialFriendRecord[] = [];
  private party: PartyRoomState;
  private matchmaking: MatchmakingTicketState;
  private reports: ModerationReportRecord[] = [];
  private bans: ActiveBanRecord[] = [];
  private reportLimitPerMatch = 3;
  private autoMuteThreshold = 2;
  private autoMatchBanThreshold = 3;

  constructor() {
    this.friends = [
      {
        id: 'usr_bravo_2',
        callsign: 'BRAVO-2',
        rankLevel: 14,
        presence: 'online',
        region: 'ap-south-1',
        blocked: false,
        inParty: false,
      },
      {
        id: 'usr_charlie_3',
        callsign: 'CHARLIE-3',
        rankLevel: 9,
        presence: 'online',
        region: 'ap-south-1',
        blocked: false,
        inParty: false,
      },
      {
        id: 'usr_delta_4',
        callsign: 'DELTA-4',
        rankLevel: 21,
        presence: 'online',
        region: 'eu-central-1',
        blocked: false,
        inParty: false,
      },
      {
        id: 'usr_echo_5',
        callsign: 'ECHO-5',
        rankLevel: 6,
        presence: 'in_match',
        region: 'us-east-1',
        blocked: false,
        inParty: false,
      },
    ];

    this.party = {
      partyId: 'pty_asylum_01',
      joinCode: 'ASYLUM-01',
      isPrivate: true,
      region: 'ap-south-1',
      difficulty: 'standard',
      maxMembers: 4,
      members: [
        {
          id: this.localPlayerId,
          callsign: this.localCallsign,
          isLeader: true,
          ready: true,
          micMode: 'proximity',
          voiceMutedByMod: false,
        },
      ],
    };

    this.matchmaking = {
      queued: false,
      ticketId: null,
      region: 'ap-south-1',
      difficulty: 'standard',
      playersFound: 1,
      requiredPlayers: 4,
      matchedRoomCode: null,
      estimatedWaitSec: 18,
      queuedAtMs: null,
    };
  }

  public getSnapshot(): SocialHubSnapshot {
    this.syncModerationFlags();
    return {
      localPlayerId: this.localPlayerId,
      localCallsign: this.localCallsign,
      friends: this.friends.map((f) => ({ ...f })),
      party: {
        ...this.party,
        members: this.party.members.map((m) => ({ ...m })),
      },
      matchmaking: { ...this.matchmaking },
      reports: this.reports.slice(0, 20).map((r) => ({ ...r })),
      bans: this.bans.map((b) => ({ ...b })),
      serverRegionLatencyMs: {
        'ap-south-1': 38,
        'eu-central-1': 66,
        'us-east-1': 92,
      },
    };
  }

  public addFriend(callsignRaw: string, regionRaw?: string): { ok: boolean; error?: string } {
    const callsign = sanitizeCallsign(callsignRaw);
    if (callsign === this.localCallsign) {
      return { ok: false, error: 'CANNOT_FRIEND_SELF' };
    }
    if (this.friends.some((f) => f.callsign === callsign)) {
      return { ok: false, error: 'ALREADY_IN_ROSTER' };
    }
    const region: VoiceRegionId =
      regionRaw && VALID_REGIONS.has(regionRaw as VoiceRegionId)
        ? (regionRaw as VoiceRegionId)
        : 'ap-south-1';

    this.friends.unshift({
      id: `usr_${callsign.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${crypto.randomBytes(2).toString('hex')}`,
      callsign,
      rankLevel: 1 + (callsign.length % 18),
      presence: 'online',
      region,
      blocked: false,
      inParty: false,
    });
    return { ok: true };
  }

  public toggleBlockFriend(friendId: string): { ok: boolean; error?: string } {
    const friend = this.friends.find((f) => f.id === friendId);
    if (!friend) return { ok: false, error: 'FRIEND_NOT_FOUND' };
    friend.blocked = !friend.blocked;
    if (friend.blocked && friend.inParty) {
      this.kickFromParty(friend.id);
    }
    return { ok: true };
  }

  public inviteFriendToParty(friendId: string): { ok: boolean; error?: string } {
    const friend = this.friends.find((f) => f.id === friendId);
    if (!friend) return { ok: false, error: 'FRIEND_NOT_FOUND' };
    if (friend.blocked) return { ok: false, error: 'PLAYER_BLOCKED' };
    if (this.isBanned(friend.id, 'matchmaking_ban')) {
      return { ok: false, error: 'PLAYER_MATCHMAKING_BANNED' };
    }
    if (this.party.members.some((m) => m.id === friend.id)) {
      return { ok: true }; // idempotent
    }
    if (this.party.members.length >= this.party.maxMembers) {
      return { ok: false, error: 'PARTY_FULL_MAX_4' };
    }

    friend.inParty = true;
    friend.presence = 'in_party';
    this.party.members.push({
      id: friend.id,
      callsign: friend.callsign,
      isLeader: false,
      ready: true,
      micMode: this.isBanned(friend.id, 'voice_mute') ? 'muted' : 'proximity',
      voiceMutedByMod: this.isBanned(friend.id, 'voice_mute'),
    });
    return { ok: true };
  }

  public kickFromParty(memberId: string): { ok: boolean; error?: string } {
    if (memberId === this.localPlayerId) {
      return { ok: false, error: 'CANNOT_REMOVE_LEADER' };
    }
    const idx = this.party.members.findIndex((m) => m.id === memberId);
    if (idx === -1) return { ok: false, error: 'MEMBER_NOT_FOUND' };
    this.party.members.splice(idx, 1);
    const friend = this.friends.find((f) => f.id === memberId);
    if (friend) {
      friend.inParty = false;
      friend.presence = 'online';
    }
    return { ok: true };
  }

  public createPrivateRoom(
    regionRaw?: string,
    difficultyRaw?: string,
    isPrivate = true,
  ): { ok: boolean; error?: string } {
    if (this.isBanned(this.localPlayerId, 'matchmaking_ban')) {
      return { ok: false, error: 'LOCAL_PLAYER_MATCHMAKING_BANNED' };
    }
    const region: VoiceRegionId =
      regionRaw && VALID_REGIONS.has(regionRaw as VoiceRegionId)
        ? (regionRaw as VoiceRegionId)
        : this.party.region;
    const difficulty =
      difficultyRaw && VALID_DIFFICULTIES.has(difficultyRaw as 'standard' | 'nightmare' | 'insanity')
        ? (difficultyRaw as 'standard' | 'nightmare' | 'insanity')
        : this.party.difficulty;

    this.party.joinCode = generatePrivateRoomCode();
    this.party.isPrivate = Boolean(isPrivate);
    this.party.region = region;
    this.party.difficulty = difficulty;
    return { ok: true };
  }

  public joinMatchmakingQueue(
    regionRaw: string,
    difficultyRaw: string,
  ): { ok: boolean; error?: string } {
    if (this.isBanned(this.localPlayerId, 'matchmaking_ban')) {
      return { ok: false, error: 'MATCHMAKING_SUSPENDED_BY_MODERATION' };
    }
    // Check if any current party member is matchmaking banned
    const bannedMember = this.party.members.find((m) => this.isBanned(m.id, 'matchmaking_ban'));
    if (bannedMember) {
      return { ok: false, error: `PARTY_MEMBER_SUSPENDED:${bannedMember.callsign}` };
    }

    const region: VoiceRegionId = VALID_REGIONS.has(regionRaw as VoiceRegionId)
      ? (regionRaw as VoiceRegionId)
      : 'ap-south-1';
    const difficulty = VALID_DIFFICULTIES.has(
      difficultyRaw as 'standard' | 'nightmare' | 'insanity',
    )
      ? (difficultyRaw as 'standard' | 'nightmare' | 'insanity')
      : 'standard';

    const squadSize = this.party.members.length;
    const matchedCode = generatePrivateRoomCode();
    this.party.region = region;
    this.party.difficulty = difficulty;
    this.party.isPrivate = false;
    this.party.joinCode = matchedCode;

    this.matchmaking = {
      queued: true,
      ticketId: `tkt_${crypto.randomBytes(4).toString('hex')}`,
      region,
      difficulty,
      playersFound: Math.min(4, Math.max(squadSize, 4)),
      requiredPlayers: 4,
      matchedRoomCode: matchedCode,
      estimatedWaitSec: 6,
      queuedAtMs: Date.now(),
    };
    return { ok: true };
  }

  public cancelMatchmakingQueue(): { ok: boolean } {
    this.matchmaking = {
      ...this.matchmaking,
      queued: false,
      ticketId: null,
      matchedRoomCode: null,
      playersFound: this.party.members.length,
      queuedAtMs: null,
    };
    return { ok: true };
  }

  public submitModerationReport(params: {
    reporterId?: string;
    targetId: string;
    matchId: string;
    category: string;
    reason: string;
  }): { ok: boolean; error?: string; autoBanIssued?: ActiveBanRecord | null } {
    const reporterId = String(params.reporterId || this.localPlayerId).slice(0, 48);
    const targetId = String(params.targetId || '').slice(0, 48);
    const matchId = String(params.matchId || this.party.joinCode).slice(0, 32);
    const reason = String(params.reason || '').trim().slice(0, 140);

    if (!targetId) return { ok: false, error: 'TARGET_REQUIRED' };
    if (reporterId === targetId) return { ok: false, error: 'SELF_REPORT_FORBIDDEN' };
    if (!VALID_REPORT_CATEGORIES.has(params.category as ReportCategory)) {
      return { ok: false, error: 'INVALID_REPORT_CATEGORY' };
    }
    const category = params.category as ReportCategory;

    // Rate-limit reports per reporter per match
    const countInMatch = this.reports.filter(
      (r) => r.reporterId === reporterId && r.matchId === matchId,
    ).length;
    if (countInMatch >= this.reportLimitPerMatch) {
      return { ok: false, error: 'REPORT_RATE_LIMIT_EXCEEDED' };
    }

    const targetCallsign = this.resolveCallsign(targetId);
    const record: ModerationReportRecord = {
      reportId: `rep_${crypto.randomBytes(4).toString('hex')}`,
      reporterId,
      targetId,
      targetCallsign,
      matchId,
      category,
      reason: reason || `In-match ${category} incident`,
      createdAtIso: new Date().toISOString(),
    };
    this.reports.unshift(record);

    // Evaluate automated moderation enforcement thresholds
    let autoBanIssued: ActiveBanRecord | null = null;
    const totalTargetReports = this.reports.filter((r) => r.targetId === targetId).length;
    const voiceReports = this.reports.filter(
      (r) => r.targetId === targetId && r.category === 'voice_abuse',
    ).length;

    if (totalTargetReports >= this.autoMatchBanThreshold) {
      autoBanIssued = this.upsertBan(
        targetId,
        targetCallsign,
        'matchmaking_ban',
        `Automated suspension (${totalTargetReports} reports)`,
        24 * 60,
      );
      this.kickFromParty(targetId);
    } else if (category === 'voice_abuse' && voiceReports >= this.autoMuteThreshold) {
      autoBanIssued = this.upsertBan(
        targetId,
        targetCallsign,
        'voice_mute',
        `Automated voice mute (${voiceReports} voice_abuse reports)`,
        120,
      );
    }

    this.syncModerationFlags();
    return { ok: true, autoBanIssued };
  }

  public issueManualBan(params: {
    targetId: string;
    scope: string;
    reason?: string;
  }): { ok: boolean; error?: string; ban?: ActiveBanRecord } {
    const targetId = String(params.targetId || '').slice(0, 48);
    if (!targetId) return { ok: false, error: 'TARGET_REQUIRED' };
    if (!VALID_BAN_SCOPES.has(params.scope as BanScope)) {
      return { ok: false, error: 'INVALID_BAN_SCOPE' };
    }
    const scope = params.scope as BanScope;
    const targetCallsign = this.resolveCallsign(targetId);
    const ban = this.upsertBan(
      targetId,
      targetCallsign,
      scope,
      String(params.reason || `Moderation ${scope}`).slice(0, 120),
      scope === 'voice_mute' ? 120 : 1440,
    );
    if (scope !== 'voice_mute' && targetId !== this.localPlayerId) {
      this.kickFromParty(targetId);
    }
    this.syncModerationFlags();
    return { ok: true, ban };
  }

  public revokeBan(banId: string): { ok: boolean; error?: string } {
    const ban = this.bans.find((b) => b.banId === banId);
    if (!ban) return { ok: false, error: 'BAN_NOT_FOUND' };
    ban.active = false;
    this.syncModerationFlags();
    return { ok: true };
  }

  public isBanned(targetId: string, scope: BanScope): boolean {
    const now = Date.now();
    return this.bans.some((b) => {
      if (!b.active || b.targetId !== targetId) return false;
      if (new Date(b.expiresAtIso).getTime() <= now) return false;
      if (b.scope === 'account_ban') return true;
      return b.scope === scope;
    });
  }

  public exportState(): Record<string, unknown> {
    return pickFields(this, SOCIAL_STATE_KEYS);
  }

  public importState(data: unknown): void {
    applyFields(this, data, SOCIAL_STATE_KEYS);
  }

  public reset(): void {
    const fresh = new SocialHubManager();
    this.friends = fresh.friends;
    this.party = fresh.party;
    this.matchmaking = fresh.matchmaking;
    this.reports = [];
    this.bans = [];
  }

  private resolveCallsign(playerId: string): string {
    if (playerId === this.localPlayerId) return this.localCallsign;
    const friend = this.friends.find((f) => f.id === playerId);
    if (friend) return friend.callsign;
    const member = this.party.members.find((m) => m.id === playerId);
    if (member) return member.callsign;
    return sanitizeCallsign(playerId);
  }

  private upsertBan(
    targetId: string,
    targetCallsign: string,
    scope: BanScope,
    reason: string,
    durationMin: number,
  ): ActiveBanRecord {
    const existing = this.bans.find(
      (b) => b.targetId === targetId && b.scope === scope && b.active,
    );
    if (existing) return existing;

    const now = Date.now();
    const record: ActiveBanRecord = {
      banId: `ban_${crypto.randomBytes(4).toString('hex')}`,
      targetId,
      targetCallsign,
      scope,
      reason,
      issuedAtIso: new Date(now).toISOString(),
      expiresAtIso: new Date(now + durationMin * 60_000).toISOString(),
      active: true,
    };
    this.bans.unshift(record);
    return record;
  }

  private syncModerationFlags(): void {
    for (const member of this.party.members) {
      const muted = this.isBanned(member.id, 'voice_mute');
      member.voiceMutedByMod = muted;
      if (muted) member.micMode = 'muted';
    }
  }
}

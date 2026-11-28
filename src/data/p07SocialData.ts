export type VoiceRegionId = 'ap-south-1' | 'eu-central-1' | 'us-east-1';

export type ReportCategory = 'voice_abuse' | 'griefing' | 'cheating' | 'harassment';

export type BanScope = 'voice_mute' | 'matchmaking_ban' | 'account_ban';

export type FriendPresence = 'online' | 'in_party' | 'in_match' | 'offline';

export interface P07SocialVoiceConfig {
  livekitRegion: VoiceRegionId;
  maxProximityMeters: number;
  wallOcclusionDb: number;
  walkieTalkieAiNoiseDb: number;
  targetMouthToEarMs: number;
  opusBitrateKbps: number;
  enablePushToTalk: boolean;
  reportRateLimitPerMatch: number;
  autoMuteReportThreshold: number;
  autoMatchBanThreshold: number;
}

export interface SocialFriendRecord {
  id: string;
  callsign: string;
  rankLevel: number;
  presence: FriendPresence;
  region: VoiceRegionId;
  blocked: boolean;
  inParty: boolean;
}

export interface PartyMemberRecord {
  id: string;
  callsign: string;
  isLeader: boolean;
  ready: boolean;
  micMode: 'proximity' | 'walkie' | 'muted';
  voiceMutedByMod: boolean;
}

export interface PartyRoomState {
  partyId: string;
  joinCode: string;
  isPrivate: boolean;
  region: VoiceRegionId;
  difficulty: 'standard' | 'nightmare' | 'insanity';
  members: PartyMemberRecord[];
  maxMembers: 4;
}

export interface MatchmakingTicketState {
  queued: boolean;
  ticketId: string | null;
  region: VoiceRegionId;
  difficulty: 'standard' | 'nightmare' | 'insanity';
  playersFound: number;
  requiredPlayers: number;
  matchedRoomCode: string | null;
  estimatedWaitSec: number;
  queuedAtMs: number | null;
}

export interface ModerationReportRecord {
  reportId: string;
  reporterId: string;
  targetId: string;
  targetCallsign: string;
  matchId: string;
  category: ReportCategory;
  reason: string;
  createdAtIso: string;
}

export interface ActiveBanRecord {
  banId: string;
  targetId: string;
  targetCallsign: string;
  scope: BanScope;
  reason: string;
  issuedAtIso: string;
  expiresAtIso: string;
  active: boolean;
}

export interface SocialHubSnapshot {
  localPlayerId: string;
  localCallsign: string;
  friends: SocialFriendRecord[];
  party: PartyRoomState;
  matchmaking: MatchmakingTicketState;
  reports: ModerationReportRecord[];
  bans: ActiveBanRecord[];
  serverRegionLatencyMs: Record<VoiceRegionId, number>;
}

export const INITIAL_P07_SOCIAL_CONFIG: P07SocialVoiceConfig = {
  livekitRegion: 'ap-south-1',
  maxProximityMeters: 16,
  wallOcclusionDb: 14,
  walkieTalkieAiNoiseDb: 62,
  targetMouthToEarMs: 145,
  opusBitrateKbps: 24,
  enablePushToTalk: true,
  reportRateLimitPerMatch: 3,
  autoMuteReportThreshold: 2,
  autoMatchBanThreshold: 3,
};

export const VOICE_REGION_LABELS: Record<VoiceRegionId, string> = {
  'ap-south-1': 'Mumbai · ap-south-1',
  'eu-central-1': 'Frankfurt · eu-central-1',
  'us-east-1': 'Virginia · us-east-1',
};

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  voice_abuse: 'Voice Abuse / Mic Spam',
  griefing: 'Intentional Griefing',
  cheating: 'Suspected Cheating',
  harassment: 'Harassment',
};

export const P07_CSHARP_LIVEKIT_VOICE = `// client-unity/Assets/Scripts/Voice/LiveKitProximityVoiceController.cs
// Spatialized 3D proximity voice (LiveKit WebRTC) + concrete wall attenuation + Walkie-Talkie PTT
using LiveKit;
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Voice
{
    public sealed class LiveKitProximityVoiceController : NetworkBehaviour
    {
        [Header("Spatial Attenuation & Occlusion")]
        [SerializeField] private float maxProximityMeters = 16f;
        [SerializeField] private float wallOcclusionDb = 14f;
        [SerializeField] private float wallLowPassCutoffHz = 820f;
        [SerializeField] private LayerMask concreteWallMask;

        [Header("Walkie-Talkie Radio (Broadcasts to Monster AI)")]
        [SerializeField] private float radioEmissionDb = 62f;

        public NetworkVariable<bool> IsRadioTransmitting = new(false);
        public NetworkVariable<bool> IsVoiceMutedByModeration = new(false);

        public void SetPushToTalkRadio(bool transmitting)
        {
            if (!IsOwner || IsVoiceMutedByModeration.Value) return;
            SetRadioStateServerRpc(transmitting);
        }

        [ServerRpc]
        private void SetRadioStateServerRpc(bool active)
        {
            if (IsVoiceMutedByModeration.Value)
            {
                IsRadioTransmitting.Value = false;
                return;
            }
            IsRadioTransmitting.Value = active;
            if (active)
            {
                // Feeds P05 Sensory Monster Perception AI without blocking LiveKit audio thread
                NoiseEventBus.BroadcastServerNoise(transform.position, radioEmissionDb, OwnerClientId);
            }
        }

        public float ComputeSpeakerGain(Vector3 listenerPos, Vector3 speakerPos, bool speakerOnRadio, out float lowPassHz)
        {
            if (speakerOnRadio)
            {
                lowPassHz = 2600f; // Crisp bandpass walkie-talkie timbre at any map distance
                return 0.92f;
            }

            float dist = Vector3.Distance(listenerPos, speakerPos);
            if (dist >= maxProximityMeters)
            {
                lowPassHz = wallLowPassCutoffHz;
                return 0f;
            }

            float rolloff = Mathf.Clamp01(1f - (dist / maxProximityMeters));
            bool occluded = Physics.Linecast(listenerPos, speakerPos, concreteWallMask);
            lowPassHz = occluded ? wallLowPassCutoffHz : 18000f;

            float wallLinear = occluded ? Mathf.Pow(10f, -wallOcclusionDb / 20f) : 1f;
            return rolloff * rolloff * wallLinear;
        }
    }
}
`;

export const P07_CSHARP_SOCIAL_MATCHMAKER = `// backend-dotnet/Services/SocialPartyMatchmakerService.cs
// Redis-backed 1-4 player squad parties, private join codes, and regional matchmaking queue
using StackExchange.Redis;
using System;
using System.Threading.Tasks;

namespace TheForgotten.Backend.Services
{
    public sealed class SocialPartyMatchmakerService
    {
        private readonly IDatabase _redis;
        private readonly ModerationEnforcementService _moderation;

        public SocialPartyMatchmakerService(IConnectionMultiplexer mux, ModerationEnforcementService moderation)
        {
            _redis = mux.GetDatabase();
            _moderation = moderation;
        }

        public async Task<(bool Ok, string CodeOrError)> CreatePrivatePartyAsync(Guid leaderId, string region)
        {
            if (await _moderation.IsMatchmakingBannedAsync(leaderId))
                return (false, "MATCHMAKING_SUSPENDED");

            string joinCode = $"ASYLUM-{Random.Shared.Next(1000, 9999)}";
            string partyKey = $"party:{joinCode}";

            await _redis.HashSetAsync(partyKey, new HashEntry[]
            {
                new("leader_id", leaderId.ToString()),
                new("region", region),
                new("is_private", "1"),
                new("members", leaderId.ToString())
            });
            await _redis.KeyExpireAsync(partyKey, TimeSpan.FromHours(2));
            return (true, joinCode);
        }

        public async Task<(bool Ok, string TicketOrError)> EnqueuePublicMatchAsync(Guid playerId, string region, string difficulty)
        {
            if (await _moderation.IsMatchmakingBannedAsync(playerId))
                return (false, "MATCHMAKING_SUSPENDED");

            string queueKey = $"mm:queue:{region}:{difficulty}";
            long nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            await _redis.SortedSetAddAsync(queueKey, playerId.ToString(), nowMs);
            return (true, $"tkt_{Guid.NewGuid():N}");
        }
    }
}
`;

export const P07_CSHARP_MODERATION = `// backend-dotnet/Services/ModerationEnforcementService.cs
// Rate-limited in-match reporting, PostgreSQL Reports/Bans persistence, and automated voice/match bans
using Npgsql;
using System;
using System.Threading.Tasks;

namespace TheForgotten.Backend.Services
{
    public sealed class ModerationEnforcementService
    {
        private readonly NpgsqlDataSource _db;
        private const int MaxReportsPerMatch = 3;
        private const int AutoVoiceMuteThreshold = 2;

        public ModerationEnforcementService(NpgsqlDataSource db) => _db = db;

        public async Task<(bool Accepted, string Status)> SubmitReportAsync(
            Guid reporterId, Guid targetId, Guid matchId, string category, string reason)
        {
            if (reporterId == targetId) return (false, "SELF_REPORT_FORBIDDEN");

            await using var conn = await _db.OpenConnectionAsync();
            await using var tx = await conn.BeginTransactionAsync();

            // 1. Rate-limit check per reporter per match (prevents mass-report abuse)
            await using var countCmd = new NpgsqlCommand(
                "SELECT COUNT(*) FROM reports WHERE reporter_id = @r AND match_id = @m", conn, tx);
            countCmd.Parameters.AddWithValue("r", reporterId);
            countCmd.Parameters.AddWithValue("m", matchId);
            long submitted = (long)(await countCmd.ExecuteScalarAsync() ?? 0L);
            if (submitted >= MaxReportsPerMatch) return (false, "RATE_LIMIT_EXCEEDED");

            // 2. Insert immutable report row
            await using var insertCmd = new NpgsqlCommand(
                "INSERT INTO reports (report_id, reporter_id, target_id, match_id, category, review_status) " +
                "VALUES (gen_random_uuid(), @r, @t, @m, @c, 'open')", conn, tx);
            insertCmd.Parameters.AddWithValue("r", reporterId);
            insertCmd.Parameters.AddWithValue("t", targetId);
            insertCmd.Parameters.AddWithValue("m", matchId);
            insertCmd.Parameters.AddWithValue("c", category);
            await insertCmd.ExecuteNonQueryAsync();

            // 3. Auto-enforce voice mute if target crosses threshold for voice_abuse
            if (category == "voice_abuse")
            {
                await using var abuseCmd = new NpgsqlCommand(
                    "SELECT COUNT(*) FROM reports WHERE target_id = @t AND category = 'voice_abuse' AND created_at > NOW() - INTERVAL '24 hours'", conn, tx);
                abuseCmd.Parameters.AddWithValue("t", targetId);
                long abuseCount = (long)(await abuseCmd.ExecuteScalarAsync() ?? 0L);
                if (abuseCount >= AutoVoiceMuteThreshold)
                {
                    await using var banCmd = new NpgsqlCommand(
                        "INSERT INTO bans (ban_id, user_id, scope, reason, starts_at, expires_at, issued_by) " +
                        "VALUES (gen_random_uuid(), @t, 'voice_mute', 'Automated voice abuse mute', NOW(), NOW() + INTERVAL '2 hours', 'auto-mod')", conn, tx);
                    banCmd.Parameters.AddWithValue("t", targetId);
                    await banCmd.ExecuteNonQueryAsync();
                }
            }

            await tx.CommitAsync();
            return (true, "REPORT_RECORDED");
        }

        public async Task<bool> IsMatchmakingBannedAsync(Guid userId)
        {
            await using var conn = await _db.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand(
                "SELECT EXISTS(SELECT 1 FROM bans WHERE user_id = @u AND scope IN ('matchmaking_ban','account_ban') AND expires_at > NOW())", conn);
            cmd.Parameters.AddWithValue("u", userId);
            return (bool)(await cmd.ExecuteScalarAsync() ?? false);
        }
    }
}
`;

export const P07_LIVEKIT_YAML = `# infra/livekit/livekit.yaml
# Self-hosted LiveKit WebRTC SFU isolated from the 30Hz Unity Dedicated Server tick loop
port: 7880
bind_addresses:
  - ""
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 50200
  use_external_ip: true
redis:
  address: redis:6379
room:
  max_participants: 4
  empty_timeout: 120
  departure_timeout: 20
audio:
  active_level: 32
  min_percentile: 40
  update_interval: 250
# API key & secret injected at runtime via LIVEKIT_KEYS environment variable (never hardcoded)
logging:
  level: info
  pion_level: warn
`;

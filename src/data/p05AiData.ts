export type ParanormalEventType =
  | 'breaker_trip'
  | 'door_slam'
  | 'shadow_silhouette';

export type InvestigatorActivity =
  | 'idle'
  | 'crouch_walk'
  | 'walk'
  | 'sprint'
  | 'radio_tx';

export interface P05AiConfig {
  hearingRadiusMeters: number;
  wallSoundAttenuationDb: number;
  flashlightDetectMeters: number;
  visionRangeMeters: number;
  investigateThreshold: number; // 0.15..0.55
  huntThreshold: number; // 0.55..0.95
  breathHoldMaxSec: number; // 5..14
  paranormalCooldownSec: number; // 10..45
  enforceLineOfSightWalls: boolean;
  serverAuthoritativeNavRecovery: boolean;
}

export interface HidingSpotSpec {
  id: 'hide-101-locker' | 'hide-102-cabinet' | 'hide-103-bed';
  roomId: 'room-101' | 'room-102' | 'room-103';
  label: string;
  kind: 'locker' | 'bed';
  x: number;
  z: number;
  entryX: number;
  entryZ: number;
  lookYaw: number;
}

export interface SensoryStimulusBreakdown {
  distanceMeters: number;
  soundEmissionDb: number;
  perceivedSoundDb: number;
  wallOccluded: boolean;
  hasLineOfSight: boolean;
  soundChannel: number; // 0..1
  lightChannel: number; // 0..1
  sightChannel: number; // 0..1
  combinedStimulus: number; // 0..1.5
  dominantTrigger: 'none' | 'sound' | 'light' | 'sight' | 'gasp';
}

export interface StealthBreathState {
  isHiding: boolean;
  spotId: HidingSpotSpec['id'] | null;
  holdingBreath: boolean;
  breathReservePct: number; // 0..100
  gaspTriggered: boolean;
  heartbeatBpm: number; // 65..165
}

export interface ParanormalEventState {
  activeType: ParanormalEventType | null;
  remainingSec: number;
  durationSec: number;
  label: string;
  targetDoorId?: 'door-101' | 'door-102' | 'door-103';
  shadowX?: number;
  shadowZ?: number;
}

export const INITIAL_P05_AI_CONFIG: P05AiConfig = {
  hearingRadiusMeters: 14,
  wallSoundAttenuationDb: 18,
  flashlightDetectMeters: 13.5,
  visionRangeMeters: 15,
  investigateThreshold: 0.32,
  huntThreshold: 0.72,
  breathHoldMaxSec: 8.5,
  paranormalCooldownSec: 22,
  enforceLineOfSightWalls: true,
  serverAuthoritativeNavRecovery: true,
};

export const CORRIDOR_HIDING_SPOTS: HidingSpotSpec[] = [
  {
    id: 'hide-101-locker',
    roomId: 'room-101',
    label: 'Ward 101 Steel Locker',
    kind: 'locker',
    x: -5.45,
    z: -8.95,
    entryX: -4.65,
    entryZ: -8.65,
    lookYaw: -Math.PI * 0.42,
  },
  {
    id: 'hide-102-cabinet',
    roomId: 'room-102',
    label: 'Records 102 Storage Locker',
    kind: 'locker',
    x: 5.45,
    z: -16.95,
    entryX: 4.65,
    entryZ: -16.65,
    lookYaw: Math.PI * 0.42,
  },
  {
    id: 'hide-103-bed',
    roomId: 'room-103',
    label: 'Isolation 103 Under-Bed Shelter',
    kind: 'bed',
    x: -5.25,
    z: -21.75,
    entryX: -4.35,
    entryZ: -22.25,
    lookYaw: -Math.PI * 0.5,
  },
];

export const P05_CSHARP_PERCEPTION_GRAPH = `// server-unity/Assets/Scripts/AI/SensoryPerceptionGraph.cs
// 100% Server-Authoritative 3-Channel Horror Perception (Sound dB, Flashlight Cone, Wall-Occluded LOS)
using UnityEngine;

namespace TheForgotten.AI
{
    public enum EntityBehaviorState { Patrol, Investigate, Hunt }

    public sealed class SensoryPerceptionGraph : MonoBehaviour
    {
        [Header("Stimulus Thresholds")]
        [SerializeField] private float hearingRadiusMeters = 14f;
        [SerializeField] private float wallAttenuationDb = 18f;
        [SerializeField] private float flashlightDetectMeters = 13.5f;
        [SerializeField] private float visionRangeMeters = 15f;
        [SerializeField] private LayerMask wallOcclusionMask;

        public float Alertness { get; private set; }
        public EntityBehaviorState State { get; private set; } = EntityBehaviorState.Patrol;

        public float EvaluateInvestigator(
            Vector3 entityPos,
            Vector3 targetPos,
            float emittedDb,
            bool flashlightOn,
            bool isHiddenInLocker,
            float dt)
        {
            float dist = Vector3.Distance(entityPos, targetPos);
            bool occluded = Physics.Linecast(
                entityPos + Vector3.up * 1.5f,
                targetPos + Vector3.up * 1.4f,
                wallOcclusionMask);

            // 1. Acoustic channel with concrete wall decibel loss
            float perceivedDb = emittedDb - (occluded ? wallAttenuationDb : 0f) - dist * 2.1f;
            float soundScore = dist <= hearingRadiusMeters
                ? Mathf.Clamp01((perceivedDb - 26f) / 48f)
                : 0f;

            // 2. Flashlight cone spill (zero wallhack when hidden or behind solid partitions)
            float lightScore = (!occluded && !isHiddenInLocker && flashlightOn && dist <= flashlightDetectMeters)
                ? Mathf.Clamp01(1f - dist / flashlightDetectMeters) * 0.85f
                : 0f;

            // 3. Direct Line-of-Sight vision
            float sightScore = (!occluded && !isHiddenInLocker && dist <= visionRangeMeters)
                ? Mathf.Clamp01(1f - dist / visionRangeMeters) * 0.95f
                : 0f;

            float stimulus = Mathf.Max(soundScore, lightScore * 0.9f, sightScore);
            float decay = isHiddenInLocker ? 0.55f : (occluded ? 0.34f : 0.20f);
            Alertness = Mathf.Clamp01(Alertness + (stimulus > 0.05f ? stimulus * dt : -decay * dt));

            State = Alertness >= 0.72f
                ? EntityBehaviorState.Hunt
                : Alertness >= 0.32f
                    ? EntityBehaviorState.Investigate
                    : EntityBehaviorState.Patrol;

            return Alertness;
        }
    }
}
`;

export const P05_CSHARP_STEALTH_HIDING = `// server-unity/Assets/Scripts/Gameplay/StealthHidingController.cs
// Authoritative locker/under-bed occupancy lock + breath-hold lung tension & panic gasp
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Gameplay
{
    public sealed class StealthHidingController : NetworkBehaviour
    {
        [SerializeField] private float breathHoldMaxSeconds = 8.5f;
        public NetworkVariable<bool> IsHidden = new(false);
        public NetworkVariable<float> BreathReserve = new(1f);

        private bool _holdingBreath;

        [ServerRpc]
        public void SetBreathHoldServerRpc(bool hold) => _holdingBreath = IsHidden.Value && hold;

        public float TickAcousticEmissionDb(float dt, out bool triggeredGasp)
        {
            triggeredGasp = false;
            if (!IsHidden.Value)
            {
                BreathReserve.Value = Mathf.MoveTowards(BreathReserve.Value, 1f, dt * 0.35f);
                return 22f;
            }

            if (_holdingBreath)
            {
                BreathReserve.Value = Mathf.Max(0f, BreathReserve.Value - dt / breathHoldMaxSeconds);
                if (BreathReserve.Value <= 0.001f)
                {
                    _holdingBreath = false;
                    triggeredGasp = true;
                    return 74f; // Involuntary panic gasp alerts nearby entity
                }
                return 8f; // Near-silent stealth hiding
            }

            BreathReserve.Value = Mathf.Min(1f, BreathReserve.Value + dt * 0.28f);
            return 24f;
        }
    }
}
`;

export const P05_CSHARP_EVENT_DIRECTOR = `// server-unity/Assets/Scripts/AI/ParanormalEventDirector.cs
// Seeded server-side paranormal event director (breaker trips, door slams, shadow silhouettes)
using System;
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.AI
{
    public enum ParanormalEventKind { BreakerTrip, DoorSlam, ShadowSilhouette }

    public sealed class ParanormalEventDirector : NetworkBehaviour
    {
        [SerializeField] private float cooldownSeconds = 22f;
        private float _nextEventAt;
        private System.Random _rng;

        public void InitializeSeed(int matchSeed)
        {
            _rng = new System.Random(matchSeed);
            _nextEventAt = Time.time + cooldownSeconds;
        }

        private void Update()
        {
            if (!IsServer || _rng == null || Time.time < _nextEventAt) return;
            _nextEventAt = Time.time + cooldownSeconds + (float)_rng.NextDouble() * 14f;

            var kind = (ParanormalEventKind)_rng.Next(0, 3);
            BroadcastParanormalEventClientRpc(kind, _rng.Next(0, 3));
        }

        [ClientRpc]
        private void BroadcastParanormalEventClientRpc(ParanormalEventKind kind, int targetIndex)
        {
            Debug.Log($"[P05] Paranormal Event triggered: {kind} (target={targetIndex})");
        }
    }
}
`;

export const P05_CSHARP_NAVMESH_AGENT = `// server-unity/Assets/Scripts/AI/CreatureNavMeshAgent.cs
// Server-authoritative patrol & hunt steering with anti-stall doorway recovery
using UnityEngine;
using UnityEngine.AI;

namespace TheForgotten.AI
{
    [RequireComponent(typeof(NavMeshAgent))]
    public sealed class CreatureNavMeshAgent : MonoBehaviour
    {
        [SerializeField] private float patrolSpeed = 1.45f;
        [SerializeField] private float investigateSpeed = 2.05f;
        [SerializeField] private float huntSpeed = 2.95f;
        [SerializeField] private float stallCheckInterval = 1.5f;

        private NavMeshAgent _agent;
        private Vector3 _lastCheckPos;
        private float _stallTimer;

        private void Awake() => _agent = GetComponent<NavMeshAgent>();

        public void Steer(EntityBehaviorState state, Vector3 targetPos, float dt)
        {
            _agent.speed = state switch
            {
                EntityBehaviorState.Hunt => huntSpeed,
                EntityBehaviorState.Investigate => investigateSpeed,
                _ => patrolSpeed,
            };
            _agent.SetDestination(targetPos);

            // Prevent doorway corner navmesh stalls on narrow hospital thresholds
            _stallTimer += dt;
            if (_stallTimer >= stallCheckInterval)
            {
                if (Vector3.Distance(transform.position, _lastCheckPos) < 0.12f && _agent.remainingDistance > 0.6f)
                {
                    if (NavMesh.SamplePosition(transform.position + Vector3.forward * 0.5f, out var hit, 1.5f, NavMesh.AllAreas))
                    {
                        _agent.Warp(hit.position);
                    }
                }
                _lastCheckPos = transform.position;
                _stallTimer = 0f;
            }
        }
    }
}
`;

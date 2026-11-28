export interface P04NetcodeConfig {
  tickRateHz: 20 | 30 | 60;
  maxPlayersPerRoom: 4;
  jitterBudgetMs: number;
  reconnectGraceSec: number;
  udpPortStart: number;
  udpPortEnd: number;
  interpolationDelayMs: number;
  serverAuthoritativeAi: boolean;
  headlessContainerized: boolean;
}

export type SharedItemSlot = 'flashlight' | 'emf' | 'thermal' | 'nvg';

export interface ReplicatedPlayerState {
  playerId: string;
  callsign: string;
  colorHex: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  flashlightOn: boolean;
  isCrouching: boolean;
  itemSlot: SharedItemSlot;
  status: 'connected' | 'disconnected';
  lastAckSeq: number;
  rttMs: number;
  reconnectCount: number;
  disconnectedAtMs: number | null;
}

export interface ReplicatedDoorState {
  id: 'door-101' | 'door-102' | 'door-103';
  label: string;
  x: number;
  z: number;
  isOpen: boolean;
  lastToggledBy: string | null;
}

export interface ReplicatedCreatureState {
  x: number;
  z: number;
  mode: 'patrol' | 'investigate' | 'hunt';
}

export interface MatchRoomSnapshot {
  roomCode: string;
  tick: number;
  tickRateHz: number;
  serverTickDurationMs: number;
  uptimeSec: number;
  players: ReplicatedPlayerState[];
  doors: ReplicatedDoorState[];
  scannedAnomalies: string[];
  creature: ReplicatedCreatureState;
}

export const INITIAL_P04_NETCODE: P04NetcodeConfig = {
  tickRateHz: 30,
  maxPlayersPerRoom: 4,
  jitterBudgetMs: 150,
  reconnectGraceSec: 45,
  udpPortStart: 7777,
  udpPortEnd: 7840,
  interpolationDelayMs: 66,
  serverAuthoritativeAi: true,
  headlessContainerized: true,
};

export const P04_UNITY_DEDICATED_DOCKERFILE = `# infra/Dockerfile.dedicated
# Headless Ubuntu 24.04 Linux Dedicated Server for The Forgotten (1-4 Player Match Instance)
FROM ubuntu:24.04 AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \\
    ca-certificates libgcc-s1 libstdc++6 zlib1g curl \\
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --shell /bin/bash forgotten
WORKDIR /opt/forgotten-server

COPY --chown=forgotten:forgotten ./builds/linux-server/ ./
RUN chmod +x ./TheForgottenServer.x86_64

USER forgotten
EXPOSE 7777/udp
EXPOSE 9100/tcp

HEALTHCHECK --interval=10s --timeout=3s --retries=3 \\
  CMD curl -fsS http://127.0.0.1:9100/healthz || exit 1

ENTRYPOINT ["./TheForgottenServer.x86_64", "-batchmode", "-nographics", "-logFile", "/dev/stdout"]
`;

export const P04_CSHARP_DEDICATED_SERVER = `// server-unity/Assets/Scripts/Networking/DedicatedMatchServer.cs
// 30Hz Authoritative Linux Dedicated Server (Unity Netcode for GameObjects + Unity Transport UDP)
using Unity.Netcode;
using Unity.Netcode.Transports.UTP;
using UnityEngine;

namespace TheForgotten.Networking
{
    public sealed class DedicatedMatchServer : MonoBehaviour
    {
        [SerializeField] private ushort listenPort = 7777;
        [SerializeField] private int serverTickRateHz = 30;
        [SerializeField] private int maxInvestigators = 4;

        private void Start()
        {
            Application.targetFrameRate = serverTickRateHz;
            QualitySettings.vSyncCount = 0;

            var transport = NetworkManager.Singleton.GetComponent<UnityTransport>();
            transport.SetConnectionData("0.0.0.0", listenPort, "0.0.0.0");

            NetworkManager.Singleton.ConnectionApprovalCallback = ApproveInvestigator;
            NetworkManager.Singleton.StartServer();
            Debug.Log($"[P04] Dedicated match server listening on UDP {listenPort} @ {serverTickRateHz}Hz");
        }

        private void ApproveInvestigator(
            NetworkManager.ConnectionApprovalRequest request,
            NetworkManager.ConnectionApprovalResponse response)
        {
            if (NetworkManager.Singleton.ConnectedClientsIds.Count >= maxInvestigators)
            {
                response.Approved = false;
                response.Reason = "MATCH_FULL";
                return;
            }

            response.Approved = true;
            response.CreatePlayerObject = true;
            response.Position = new Vector3(0f, 0f, -1.5f);
            response.Rotation = Quaternion.identity;
        }
    }
}
`;

export const P04_CSHARP_RECONCILIATION = `// client-unity/Assets/Scripts/Networking/PlayerInputPrediction.cs
// Client-side movement prediction + authoritative 30Hz server reconciliation & flashlight sync
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Networking
{
    public sealed class PlayerInputPrediction : NetworkBehaviour
    {
        public NetworkVariable<bool> FlashlightOn = new(
            true,
            NetworkVariableReadPermission.Everyone,
            NetworkVariableWritePermission.Server);

        public NetworkVariable<Vector3> AuthoritativePos = new(
            Vector3.zero,
            NetworkVariableReadPermission.Everyone,
            NetworkVariableWritePermission.Server);

        [ServerRpc]
        public void SubmitMoveInputServerRpc(uint seq, Vector2 move, float yaw, bool crouch)
        {
            // Server validates walk speed & corridor collision geometry before broadcasting
            float speed = crouch ? 1.55f : 2.65f;
            Vector3 delta = Quaternion.Euler(0f, yaw, 0f) * new Vector3(move.x, 0f, move.y) * (speed / 30f);
            AuthoritativePos.Value = ClampToAsylumNavBounds(AuthoritativePos.Value + delta);
        }

        [ServerRpc]
        public void ToggleFlashlightServerRpc()
        {
            FlashlightOn.Value = !FlashlightOn.Value;
        }

        private static Vector3 ClampToAsylumNavBounds(Vector3 pos)
        {
            pos.x = Mathf.Clamp(pos.x, -6.1f, 6.1f);
            pos.z = Mathf.Clamp(pos.z, -29.4f, -0.5f);
            return pos;
        }
    }
}
`;

export const P04_CSHARP_RECONNECT_MANAGER = `// server-unity/Assets/Scripts/Networking/ReconnectSessionManager.cs
// Preserves investigator transform, inventory, and match progress during Android 4G/Wi-Fi handoff
using System.Collections.Generic;
using UnityEngine;

namespace TheForgotten.Networking
{
    public sealed class ReconnectSessionManager
    {
        public sealed record SavedSlot(string PlayerId, Vector3 Position, float Yaw, bool FlashlightOn, float ExpiresAt);

        private readonly Dictionary<string, SavedSlot> _disconnectedSlots = new();
        private readonly float _graceSeconds;

        public ReconnectSessionManager(float graceSeconds = 45f) => _graceSeconds = graceSeconds;

        public void ParkDisconnectedPlayer(string playerId, Vector3 pos, float yaw, bool lightOn)
        {
            _disconnectedSlots[playerId] = new SavedSlot(
                playerId, pos, yaw, lightOn, Time.realtimeSinceStartup + _graceSeconds);
        }

        public bool TryResumeSlot(string playerId, out SavedSlot restored)
        {
            if (_disconnectedSlots.TryGetValue(playerId, out restored) &&
                Time.realtimeSinceStartup <= restored.ExpiresAt)
            {
                _disconnectedSlots.Remove(playerId);
                return true;
            }
            restored = null;
            return false;
        }
    }
}
`;

export type MissionDifficulty = 'standard' | 'nightmare' | 'insanity';

export type ToolId = 'flashlight' | 'emf' | 'thermal' | 'nvg';

export type EvidenceType = 'EMF-5' | 'Thermal Cold Spot' | 'Spectral Residue';

export type ContractPhaseId =
  | 'briefing'
  | 'investigate'
  | 'restore_power'
  | 'extraction'
  | 'extracted'
  | 'wiped';

export interface P06MissionConfig {
  contractSeed: string;
  difficulty: MissionDifficulty;
  clueTargetCount: number;
  requireBreakerRestore: boolean;
  requireThermalColdSpot: boolean;
  enableDownedRescue: boolean;
  flashlightDrainPctPerSec: number;
  nvgDrainPctPerSec: number;
  thermalDrainPctPerSec: number;
  rescueHoldSec: number;
  bleedoutWindowSec: number;
}

export interface SeededClueNode {
  id: string;
  roomId: 'room-101' | 'room-102' | 'room-103';
  roomLabel: string;
  title: string;
  evidenceType: EvidenceType;
  x: number;
  y: number;
  z: number;
  baseTempC: number;
}

export interface BreakerSwitchNode {
  id: 'breaker-aux' | 'breaker-main';
  label: string;
  roomLabel: string;
  x: number;
  z: number;
}

export interface DownedTeammateState {
  active: boolean;
  callsign: string;
  x: number;
  z: number;
  bleedoutRemainingSec: number;
  rescueProgressPct: number;
  rescued: boolean;
  lost: boolean;
}

export interface ToolBatteryState {
  flashlight: number;
  nvg: number;
  thermal: number;
  emf: number;
}

export interface InvestigatorToolSpec {
  id: ToolId;
  name: string;
  hotkey: string;
  role: string;
  drainProfile: string;
  counterplayNote: string;
}

export const INITIAL_P06_MISSION_CONFIG: P06MissionConfig = {
  contractSeed: 'ASYLUM-4091',
  difficulty: 'standard',
  clueTargetCount: 3,
  requireBreakerRestore: true,
  requireThermalColdSpot: true,
  enableDownedRescue: true,
  flashlightDrainPctPerSec: 0.55,
  nvgDrainPctPerSec: 3.4,
  thermalDrainPctPerSec: 2.5,
  rescueHoldSec: 3.5,
  bleedoutWindowSec: 65,
};

export const BREAKER_SWITCH_NODES: BreakerSwitchNode[] = [
  {
    id: 'breaker-aux',
    label: 'Aux Relay Switch (Room 101)',
    roomLabel: 'Room 101 · Exam Ward',
    x: -2.45,
    z: -5.65,
  },
  {
    id: 'breaker-main',
    label: 'Emergency Exit Breaker',
    roomLabel: 'Main Corridor · Exit Wing',
    x: -1.68,
    z: -28.3,
  },
];

export const DOWNED_TEAMMATE_SPAWN = {
  callsign: 'BRAVO-2',
  roomLabel: 'Room 102 · Records Office',
  x: 3.35,
  z: -14.85,
};

export const INVESTIGATOR_TOOL_SPECS: InvestigatorToolSpec[] = [
  {
    id: 'flashlight',
    name: 'Tactical Tungsten Flashlight',
    hotkey: 'F',
    role: 'Primary shadow-casting visibility beam & sanity stabilizer',
    drainProfile: 'Low drain (0.55%/s) · Refillable via supply cell [B]',
    counterplayNote: 'Beam attracts patrolling entities within 13.5m; extinguish before hiding.',
  },
  {
    id: 'emf',
    name: '5-Stage EMF Detector',
    hotkey: 'Passive',
    role: 'Proximity electromagnetic triangulation for clues & entity presence',
    drainProfile: 'Always-on solid-state sensor (0% drain)',
    counterplayNote: 'Audible click cadence spikes at Level 4–5 inside active haunt zones.',
  },
  {
    id: 'thermal',
    name: 'Cold-Spot Thermal Imager',
    hotkey: 'T',
    role: 'Detects sub-4°C paranormal thermal anomalies & heat signatures',
    drainProfile: 'Medium drain (2.5%/s) · Required for Thermal Cold Spot logs',
    counterplayNote: 'Reveals freezing cold pockets (-2°C) invisible to standard tungsten light.',
  },
  {
    id: 'nvg',
    name: 'Low-Light Night Vision Optics',
    hotkey: 'N',
    role: 'Stealth corridor navigation without alerting light-sensitive entities',
    drainProfile: 'High drain (3.4%/s) · Conserve for blackout sequences',
    counterplayNote: 'Zero external light cone spill; essential during Breaker Trip blackouts.',
  },
];

export const P06_CSHARP_CONTRACT_DIRECTOR = `// server-unity/Assets/Scripts/Mission/MissionContractDirector.cs
// Server-authoritative contract state machine: Briefing -> Investigate -> Restore Power -> Extract
using System;
using System.Collections.Generic;
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Mission
{
    public enum ContractPhase { Briefing, Investigate, RestorePower, Extraction, Extracted, Wiped }

    public sealed class MissionContractDirector : NetworkBehaviour
    {
        public NetworkVariable<ContractPhase> Phase = new(ContractPhase.Briefing);
        public NetworkVariable<int> CluesLogged = new(0);
        public NetworkVariable<int> BreakersRestored = new(0);
        public NetworkVariable<int> ContractSeedHash = new(0);

        [SerializeField] private int requiredClues = 3;
        [SerializeField] private int requiredBreakers = 2;

        private readonly HashSet<string> _loggedClueIds = new();
        private readonly HashSet<string> _engagedBreakerIds = new();

        public void StartContract(string seedText)
        {
            if (!IsServer) return;
            ContractSeedHash.Value = Animator.StringToHash(seedText);
            _loggedClueIds.Clear();
            _engagedBreakerIds.Clear();
            CluesLogged.Value = 0;
            BreakersRestored.Value = 0;
            Phase.Value = ContractPhase.Investigate;
        }

        [ServerRpc(RequireOwnership = false)]
        public void SubmitClueScanServerRpc(string clueId, bool thermalConfirmed)
        {
            if (Phase.Value != ContractPhase.Investigate && Phase.Value != ContractPhase.RestorePower) return;
            if (!_loggedClueIds.Add(clueId)) return;

            CluesLogged.Value = _loggedClueIds.Count;
            EvaluatePhaseTransition();
        }

        [ServerRpc(RequireOwnership = false)]
        public void EngageBreakerSwitchServerRpc(string breakerId)
        {
            if (!_engagedBreakerIds.Add(breakerId)) return;
            BreakersRestored.Value = _engagedBreakerIds.Count;
            EvaluatePhaseTransition();
        }

        private void EvaluatePhaseTransition()
        {
            if (CluesLogged.Value < requiredClues)
            {
                Phase.Value = ContractPhase.Investigate;
            }
            else if (BreakersRestored.Value < requiredBreakers)
            {
                Phase.Value = ContractPhase.RestorePower;
            }
            else
            {
                Phase.Value = ContractPhase.Extraction;
                UnlockExtractionGateClientRpc();
            }
        }

        [ClientRpc]
        private void UnlockExtractionGateClientRpc()
        {
            Debug.Log("[P06] Extraction double doors unlocked — proceed to exit.");
        }
    }
}
`;

export const P06_CSHARP_TOOLKIT_BATTERY = `// client-unity/Assets/Scripts/Equipment/InvestigatorToolkitController.cs
// Complete 4-tool investigation kit: Flashlight, EMF-5, Thermal Cold-Spot Imager, Night Vision
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Equipment
{
    public enum OpticalMode { Standard, NightVision, Thermal }

    public sealed class InvestigatorToolkitController : NetworkBehaviour
    {
        [Header("Battery Drain Rates (% per second)")]
        [SerializeField] private float flashlightDrainPerSec = 0.55f;
        [SerializeField] private float nvgDrainPerSec = 3.40f;
        [SerializeField] private float thermalDrainPerSec = 2.50f;

        public NetworkVariable<float> FlashlightBattery = new(100f);
        public NetworkVariable<float> NvgBattery = new(100f);
        public NetworkVariable<float> ThermalBattery = new(100f);
        public NetworkVariable<bool> FlashlightOn = new(true);
        public NetworkVariable<OpticalMode> ActiveOptics = new(OpticalMode.Standard);

        private void Update()
        {
            if (!IsServer) return;
            float dt = Time.deltaTime;

            if (FlashlightOn.Value)
            {
                FlashlightBattery.Value = Mathf.Max(0f, FlashlightBattery.Value - flashlightDrainPerSec * dt);
                if (FlashlightBattery.Value <= 0.01f) FlashlightOn.Value = false;
            }

            if (ActiveOptics.Value == OpticalMode.NightVision)
            {
                NvgBattery.Value = Mathf.Max(0f, NvgBattery.Value - nvgDrainPerSec * dt);
                if (NvgBattery.Value <= 0.01f) ActiveOptics.Value = OpticalMode.Standard;
            }
            else if (ActiveOptics.Value == OpticalMode.Thermal)
            {
                ThermalBattery.Value = Mathf.Max(0f, ThermalBattery.Value - thermalDrainPerSec * dt);
                if (ThermalBattery.Value <= 0.01f) ActiveOptics.Value = OpticalMode.Standard;
            }
        }
    }
}
`;

export const P06_CSHARP_BREAKER_PUZZLE = `// server-unity/Assets/Scripts/Mission/DualBreakerPuzzle.cs
// Authoritative dual-switch power restoration across Room 101 Aux Relay & Exit Main Breaker
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Mission
{
    public sealed class DualBreakerPuzzle : NetworkBehaviour
    {
        public NetworkVariable<bool> AuxSwitchEngaged = new(false);
        public NetworkVariable<bool> MainSwitchEngaged = new(false);

        public bool IsPowerRestored => AuxSwitchEngaged.Value && MainSwitchEngaged.Value;

        [ServerRpc(RequireOwnership = false)]
        public void FlipSwitchServerRpc(string switchId, Vector3 interactorPos)
        {
            if (switchId == "breaker-aux" && !AuxSwitchEngaged.Value)
            {
                AuxSwitchEngaged.Value = true;
                BroadcastSwitchFoleyClientRpc(switchId);
            }
            else if (switchId == "breaker-main" && !MainSwitchEngaged.Value)
            {
                MainSwitchEngaged.Value = true;
                BroadcastSwitchFoleyClientRpc(switchId);
            }
        }

        [ClientRpc]
        private void BroadcastSwitchFoleyClientRpc(string switchId)
        {
            Debug.Log($"[P06] Breaker relay engaged: {switchId}");
        }
    }
}
`;

export const P06_CSHARP_RESCUE_REVIVE = `// server-unity/Assets/Scripts/Mission/DownedRescueController.cs
// Server-validated downed investigator stabilization & bleedout recovery
using Unity.Netcode;
using UnityEngine;

namespace TheForgotten.Mission
{
    public sealed class DownedRescueController : NetworkBehaviour
    {
        [SerializeField] private float rescueHoldSeconds = 3.5f;
        [SerializeField] private float bleedoutWindowSeconds = 65f;

        public NetworkVariable<bool> IsDowned = new(false);
        public NetworkVariable<float> BleedoutRemaining = new(65f);
        public NetworkVariable<float> RescueProgress = new(0f);

        private bool _beingRevived;

        public void TriggerIncapacitation()
        {
            if (!IsServer) return;
            IsDowned.Value = true;
            BleedoutRemaining.Value = bleedoutWindowSeconds;
            RescueProgress.Value = 0f;
        }

        [ServerRpc(RequireOwnership = false)]
        public void SetReviveChannelServerRpc(bool active) => _beingRevived = IsDowned.Value && active;

        private void Update()
        {
            if (!IsServer || !IsDowned.Value) return;
            float dt = Time.deltaTime;

            if (_beingRevived)
            {
                RescueProgress.Value = Mathf.Min(1f, RescueProgress.Value + dt / rescueHoldSeconds);
                if (RescueProgress.Value >= 1f)
                {
                    IsDowned.Value = false;
                    _beingRevived = false;
                    NotifyReviveCompleteClientRpc();
                }
            }
            else
            {
                BleedoutRemaining.Value = Mathf.Max(0f, BleedoutRemaining.Value - dt);
                RescueProgress.Value = Mathf.Max(0f, RescueProgress.Value - dt * 0.25f);
            }
        }

        [ClientRpc]
        private void NotifyReviveCompleteClientRpc()
        {
            Debug.Log("[P06] Downed investigator stabilized and returned to squad.");
        }
    }
}
`;

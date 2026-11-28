import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Download,
  Flag,
  Mic,
  MicOff,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  P07_CSHARP_LIVEKIT_VOICE,
  P07_CSHARP_MODERATION,
  P07_CSHARP_SOCIAL_MATCHMAKER,
  P07_LIVEKIT_YAML,
  REPORT_CATEGORY_LABELS,
  VOICE_REGION_LABELS,
  type P07SocialVoiceConfig,
  type ReportCategory,
  type SocialHubSnapshot,
  type VoiceRegionId,
} from '../data/p07SocialData';
import {
  buildMasterP07SpecificationMarkdown,
  calculateSpatialVoiceAttenuation,
  estimateVoiceMouthToEarMs,
  validateP07SocialConfig,
} from '../utils/p07Logic';
import { HorrorAudioEngine } from '../audio/horrorAudio';

interface P07SocialVoiceViewProps {
  config: P07SocialVoiceConfig;
  onUpdateConfig: (patch: Partial<P07SocialVoiceConfig>) => void;
  onResetP07: () => void;
  onJoin3DWithParty: (roomCode: string) => void;
}

type VoiceProbePresetId = 'corridor_near' | 'wall_room101' | 'far_room103' | 'walkie_ptt';
type ArtifactId = 'livekit_cs' | 'matchmaker_cs' | 'moderation_cs' | 'livekit_yaml';

interface VoiceProbePreset {
  id: VoiceProbePresetId;
  label: string;
  detail: string;
  listenerX: number;
  listenerZ: number;
  speakerX: number;
  speakerZ: number;
  walkie: boolean;
}

const VOICE_PROBE_PRESETS: VoiceProbePreset[] = [
  {
    id: 'corridor_near',
    label: 'Corridor Direct LOS',
    detail: 'Same hallway · 4.6m open sightline',
    listenerX: 0,
    listenerZ: -7.2,
    speakerX: 0,
    speakerZ: -11.8,
    walkie: false,
  },
  {
    id: 'wall_room101',
    label: 'Behind Room 101 Wall',
    detail: 'Concrete plaster partition · low-pass muffled',
    listenerX: 0,
    listenerZ: -7.2,
    speakerX: -4.5,
    speakerZ: -5.2,
    walkie: false,
  },
  {
    id: 'far_room103',
    label: 'Far Isolation 103',
    detail: '18.2m separated · beyond proximity cutoff',
    listenerX: 0,
    listenerZ: -5.2,
    speakerX: -4.4,
    speakerZ: -23.0,
    walkie: false,
  },
  {
    id: 'walkie_ptt',
    label: 'Walkie-Talkie PTT [V]',
    detail: 'Full-wing radio bypass · alerts P05 AI',
    listenerX: 0,
    listenerZ: -3.2,
    speakerX: -4.4,
    speakerZ: -23.2,
    walkie: true,
  },
];

function worldToMap(x: number, z: number): { mx: number; my: number } {
  const mx = 26 + (Math.max(0, Math.min(30.5, -z)) / 30.5) * 588;
  const my = 115 + (x / 7.2) * 96;
  return { mx, my };
}

export const P07SocialVoiceView: React.FC<P07SocialVoiceViewProps> = ({
  config,
  onUpdateConfig,
  onResetP07,
  onJoin3DWithParty,
}) => {
  const [hub, setHub] = useState<SocialHubSnapshot | null>(null);
  const [hubNotice, setHubNotice] = useState<string | null>(null);
  const [hubError, setHubError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [probeId, setProbeId] = useState<VoiceProbePresetId>('wall_room101');
  const [newFriendCallsign, setNewFriendCallsign] = useState('');
  const [reportTargetId, setReportTargetId] = useState('usr_bravo_2');
  const [reportCategory, setReportCategory] = useState<ReportCategory>('voice_abuse');
  const [reportReason, setReportReason] = useState('Open mic static spam near Room 102');
  const [activeArtifact, setActiveArtifact] = useState<ArtifactId>('livekit_cs');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const audioRef = useRef<HorrorAudioEngine | null>(null);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new HorrorAudioEngine();
    }
    audioRef.current.start();
    return audioRef.current;
  }, []);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  const fetchSocialState = useCallback(async () => {
    try {
      const res = await fetch('/api/p07/state');
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; state?: SocialHubSnapshot };
      if (data.state) setHub(data.state);
    } catch {
      setHubError('Unable to reach authoritative P07 social server.');
    }
  }, []);

  useEffect(() => {
    void fetchSocialState();
  }, [fetchSocialState]);

  const mutateSocial = useCallback(
    async (
      endpoint: string,
      payload: Record<string, unknown>,
      actionKey: string,
      successMsg?: string,
    ) => {
      setBusyAction(actionKey);
      setHubError(null);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          ok: boolean;
          error?: string;
          state?: SocialHubSnapshot;
          autoBanIssued?: { scope: string; targetCallsign: string } | null;
        };
        if (data.state) setHub(data.state);
        if (!data.ok) {
          setHubError(data.error || 'Request rejected by authoritative server.');
          setHubNotice(null);
        } else if (data.autoBanIssued) {
          setHubNotice(
            `Automated enforcement issued ${data.autoBanIssued.scope} on ${data.autoBanIssued.targetCallsign}.`,
          );
        } else if (successMsg) {
          setHubNotice(successMsg);
        }
      } catch {
        setHubError('Network error communicating with P07 social backend.');
      } finally {
        setBusyAction(null);
      }
    },
    [],
  );

  const activeProbe =
    VOICE_PROBE_PRESETS.find((p) => p.id === probeId) ?? VOICE_PROBE_PRESETS[1];

  const voiceSample = useMemo(
    () =>
      calculateSpatialVoiceAttenuation(
        activeProbe.listenerX,
        activeProbe.listenerZ,
        activeProbe.speakerX,
        activeProbe.speakerZ,
        activeProbe.walkie,
        config,
      ),
    [activeProbe, config],
  );

  const estimatedLatencyMs = useMemo(
    () =>
      estimateVoiceMouthToEarMs(
        config.livekitRegion,
        config.opusBitrateKbps,
        hub?.serverRegionLatencyMs[config.livekitRegion],
      ),
    [config.livekitRegion, config.opusBitrateKbps, hub],
  );

  const validation = useMemo(() => validateP07SocialConfig(config), [config]);

  const activeBans = useMemo(
    () => (hub?.bans ?? []).filter((b) => b.active),
    [hub],
  );

  const artifactMap: Record<ArtifactId, { filename: string; code: string }> = {
    livekit_cs: {
      filename: 'LiveKitProximityVoiceController.cs',
      code: P07_CSHARP_LIVEKIT_VOICE,
    },
    matchmaker_cs: {
      filename: 'SocialPartyMatchmakerService.cs',
      code: P07_CSHARP_SOCIAL_MATCHMAKER,
    },
    moderation_cs: {
      filename: 'ModerationEnforcementService.cs',
      code: P07_CSHARP_MODERATION,
    },
    livekit_yaml: {
      filename: 'livekit-voice.yaml',
      code: P07_LIVEKIT_YAML,
    },
  };

  const handleCopyArtifact = useCallback((id: ArtifactId, code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  }, []);

  const handleDownloadFile = useCallback((filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleExportSpec = useCallback(() => {
    const md = buildMasterP07SpecificationMarkdown(config, voiceSample, activeBans.length);
    handleDownloadFile('the-forgotten-p07-social-voice-spec.md', md);
  }, [activeBans.length, config, handleDownloadFile, voiceSample]);

  const listenerPt = worldToMap(activeProbe.listenerX, activeProbe.listenerZ);
  const speakerPt = worldToMap(activeProbe.speakerX, activeProbe.speakerZ);

  return (
    <div className="py-10 space-y-12" data-testid="p07-social-voice-view">
      {/* Page Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#1D212A] pb-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs tracking-[0.18em] text-[#D99B43] uppercase">
            Phase P07 · Social &amp; Voice
          </p>
          <h1 className="mt-2 font-display text-4xl sm:text-5xl font-bold tracking-wide text-[#F5F3EE] leading-[1.06]">
            Spatial Proximity Voice, Squad Parties &amp; Moderation
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#A8AEB8] leading-relaxed">
            LiveKit WebRTC spatialized voice with concrete wall attenuation, push-to-talk
            walkie-talkies wired to Monster Perception AI, server-authoritative 1–4 player friends
            &amp; matchmaking queues, and rate-limited report/ban enforcement.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-testid="p07-deploy-3d-voice-btn"
            onClick={() => onJoin3DWithParty(hub?.party.joinCode || 'ASYLUM-01')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Join 3D Voice Match ({hub?.party.joinCode || 'ASYLUM-01'})
          </button>
          <button
            type="button"
            onClick={handleExportSpec}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#12161D] border border-[#262C37] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export P07 Spec
          </button>
          <button
            type="button"
            onClick={() => {
              onResetP07();
              void mutateSocial('/api/p07/reset', {}, 'reset', 'Reset P07 social server & voice config.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#101318] border border-[#222732] text-[#9DA3AE] hover:text-[#F4F1EB] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </section>

      {/* 4-Tile Readiness Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#9DA3AE]">
            <span>Mouth-to-Ear Latency</span>
            <Radio className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              estimatedLatencyMs < 180 ? 'text-[#6AB882]' : 'text-[#D65A4E]'
            }`}
            data-testid="p07-latency-kpi"
          >
            {estimatedLatencyMs} ms
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8A919E]">
            {VOICE_REGION_LABELS[config.livekitRegion]} · Opus {config.opusBitrateKbps}k
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#9DA3AE]">
            <span>Active Squad Party</span>
            <Users className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums"
            data-testid="p07-party-kpi"
          >
            {hub ? `${hub.party.members.length}/4` : '1/4'} · {hub?.party.joinCode || 'ASYLUM-01'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8A919E]">
            {hub?.party.isPrivate ? 'Private Room Code' : 'Public Matchmaking Room'}
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#9DA3AE]">
            <span>Moderation Enforcement</span>
            <ShieldAlert className="w-4 h-4 text-[#D99B43]" />
          </div>
          <div
            className="mt-2 font-mono text-2xl font-semibold text-[#F5F3EE] tabular-nums"
            data-testid="p07-mod-kpi"
          >
            {activeBans.length} Active {activeBans.length === 1 ? 'Ban' : 'Bans'}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8A919E]">
            {hub?.reports.length ?? 0} reports logged · Limit {config.reportRateLimitPerMatch}/match
          </div>
        </div>

        <div className="bg-[#101318] border border-[#1E232D] p-5">
          <div className="flex items-center justify-between text-xs text-[#9DA3AE]">
            <span>P07 Exit Gate</span>
            <ShieldCheck className="w-4 h-4 text-[#6AB882]" />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              validation.ready ? 'text-[#6AB882]' : 'text-[#D99B43]'
            }`}
          >
            {validation.passedCount}/{validation.totalCount} Gates
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#8A919E]">
            Wall -{config.wallOcclusionDb} dB · Radio {config.walkieTalkieAiNoiseDb} dB
          </div>
        </div>
      </section>

      {/* Server Feedback Banner */}
      {(hubNotice || hubError) && (
        <div
          className={`px-4 py-3 border font-mono text-xs flex items-center justify-between gap-4 ${
            hubError
              ? 'bg-[#211111] border-[#8B312B] text-[#F2B5AF]'
              : 'bg-[#102016] border-[#346444] text-[#BCE8C9]'
          }`}
          data-testid="p07-server-feedback"
        >
          <span>{hubError || hubNotice}</span>
          <button
            type="button"
            onClick={() => {
              setHubError(null);
              setHubNotice(null);
            }}
            className="text-current opacity-75 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* SECTION 01: Spatial Proximity Voice & Walkie-Talkie Attenuation Simulator */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <span className="font-mono text-xs text-[#D99B43]">01</span>
            <h2 className="font-display text-3xl font-semibold text-[#F5F3EE]">
              Spatial Proximity Voice &amp; Walkie-Talkie Acoustic Probe
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {VOICE_PROBE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`voice-probe-${preset.id}`}
                onClick={() => setProbeId(preset.id)}
                className={`px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                  probeId === preset.id
                    ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border-[#222732] text-[#B3B8C2] hover:text-[#F5F3EE]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Corridor Acoustic Raycast Map */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#1E232D] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                30m Asylum Wall Occlusion &amp; Rolloff Trace
              </h3>
              <span
                className={`font-mono text-xs ${
                  voiceSample.channelMode === 'walkie_talkie'
                    ? 'text-[#D99B43]'
                    : voiceSample.wallOccluded
                      ? 'text-[#6EB7E6]'
                      : 'text-[#6AB882]'
                }`}
              >
                {voiceSample.channelMode === 'walkie_talkie'
                  ? 'RADIO CH-04 (BYPASSES WALLS)'
                  : voiceSample.wallOccluded
                    ? `WALL OCCLUDED (-${config.wallOcclusionDb} dB)`
                    : voiceSample.channelMode === 'out_of_range'
                      ? 'OUT OF PROXIMITY RANGE'
                      : 'DIRECT CORRIDOR LOS'}
              </span>
            </div>

            <svg
              viewBox="0 0 640 230"
              className="w-full h-auto bg-[#090B0E] border border-[#1B2029]"
              role="img"
              aria-label="Corridor acoustic voice occlusion diagram"
            >
              {/* Main Corridor */}
              <rect x="26" y="88" width="588" height="54" fill="#12161E" stroke="#2A3140" />
              {/* Room 101, 102, 103 */}
              <rect x="112" y="18" width="114" height="70" fill="#0F1319" stroke="#2D3546" />
              <rect x="278" y="142" width="114" height="70" fill="#0F1319" stroke="#2D3546" />
              <rect x="434" y="18" width="114" height="70" fill="#0F1319" stroke="#2D3546" />
              <text x="122" y="34" fill="#7D8594" fontSize="10" fontFamily="JetBrains Mono, monospace">
                ROOM 101
              </text>
              <text x="288" y="204" fill="#7D8594" fontSize="10" fontFamily="JetBrains Mono, monospace">
                ROOM 102
              </text>
              <text x="444" y="34" fill="#7D8594" fontSize="10" fontFamily="JetBrains Mono, monospace">
                ROOM 103
              </text>

              {/* Proximity Range Circle around Listener */}
              <circle
                cx={listenerPt.mx}
                cy={listenerPt.my}
                r={(config.maxProximityMeters / 30.5) * 588 * 0.48}
                fill="rgba(217,155,67,0.05)"
                stroke="#3A4252"
                strokeDasharray="4 4"
              />

              {/* Acoustic Ray between Listener and Speaker */}
              <line
                x1={listenerPt.mx}
                y1={listenerPt.my}
                x2={speakerPt.mx}
                y2={speakerPt.my}
                stroke={
                  voiceSample.channelMode === 'walkie_talkie'
                    ? '#D99B43'
                    : voiceSample.wallOccluded
                      ? '#6EB7E6'
                      : '#6AB882'
                }
                strokeWidth="2"
                strokeDasharray={voiceSample.wallOccluded ? '5 4' : undefined}
              />

              {/* Listener Node (ALPHA-1) */}
              <circle cx={listenerPt.mx} cy={listenerPt.my} r="7" fill="#6AB882" />
              <text
                x={listenerPt.mx + 10}
                y={listenerPt.my + 4}
                fill="#E6E4DF"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                ALPHA-1 (Listener)
              </text>

              {/* Speaker Node (BRAVO-2) */}
              <circle
                cx={speakerPt.mx}
                cy={speakerPt.my}
                r="7"
                fill={voiceSample.channelMode === 'walkie_talkie' ? '#D99B43' : '#6EB7E6'}
              />
              <text
                x={Math.min(510, speakerPt.mx + 10)}
                y={speakerPt.my + 4}
                fill="#F5F3EE"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                BRAVO-2 ({voiceSample.distanceMeters}m)
              </text>
            </svg>

            {/* Live Web Audio Acoustic Audition */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1C212B]">
              <span className="inline-flex items-center gap-2 text-xs text-[#9DA3AE]">
                <Volume2 className="w-3.5 h-3.5 text-[#D99B43]" />
                Audition Live Acoustic Filter
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const a = ensureAudio();
                    a.playProximityVoiceProbe(voiceSample.effectiveGain || 0.08, voiceSample.lowPassCutoffHz);
                  }}
                  className="px-3 py-1.5 text-xs font-mono bg-[#141820] border border-[#28303E] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
                >
                  Hear Active Probe ({voiceSample.lowPassCutoffHz} Hz)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const a = ensureAudio();
                    a.playWalkieSquelch(true);
                    window.setTimeout(() => a.playWalkieSquelch(false), 320);
                  }}
                  className="px-3 py-1.5 text-xs font-mono bg-[#1C160E] border border-[#8E652B] text-[#F2D399] hover:border-[#D99B43] cursor-pointer"
                >
                  Walkie PTT Squelch
                </button>
              </div>
            </div>
          </div>

          {/* Acoustic Telemetry Breakdown */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#1E232D] p-5 flex flex-col justify-between space-y-5">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                {activeProbe.label}
              </h3>
              <p className="mt-1 text-xs text-[#9DA3AE]">{activeProbe.detail}</p>

              <div className="mt-5 grid grid-cols-2 gap-3 font-mono tabular-nums">
                <div className="bg-[#0B0D11] border border-[#1C212A] p-3">
                  <div className="text-[11px] text-[#8E95A1]">Effective Gain</div>
                  <div className="mt-1 text-xl text-[#F5F3EE]">
                    {Math.round(voiceSample.effectiveGain * 100)}%
                  </div>
                </div>
                <div className="bg-[#0B0D11] border border-[#1C212A] p-3">
                  <div className="text-[11px] text-[#8E95A1]">Attenuation</div>
                  <div className="mt-1 text-xl text-[#6EB7E6]">
                    {voiceSample.effectiveDbAttenuation} dB
                  </div>
                </div>
                <div className="bg-[#0B0D11] border border-[#1C212A] p-3">
                  <div className="text-[11px] text-[#8E95A1]">Low-Pass Cutoff</div>
                  <div className="mt-1 text-xl text-[#E6E4DF]">
                    {voiceSample.lowPassCutoffHz} Hz
                  </div>
                </div>
                <div className="bg-[#0B0D11] border border-[#1C212A] p-3">
                  <div className="text-[11px] text-[#8E95A1]">Monster AI Alert</div>
                  <div
                    className={`mt-1 text-xl ${
                      voiceSample.monsterAlertDb >= 60 ? 'text-[#D65A4E]' : 'text-[#D99B43]'
                    }`}
                  >
                    {voiceSample.monsterAlertDb} dB
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-[#0C0F14] border border-[#1E2430] text-xs text-[#A8AEB8] leading-relaxed">
              LiveKit WebRTC runs on its own media plane completely decoupled from the 30Hz
              dedicated server simulation loop, guaranteeing clear 4-player audio under 180ms with
              zero game-loop stalls.
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 02: Live Friends, Party Invites, Private Rooms & Matchmaking Queue */}
      <section className="space-y-5">
        <div>
          <span className="font-mono text-xs text-[#D99B43]">02</span>
          <h2 className="font-display text-3xl font-semibold text-[#F5F3EE]">
            Friends Roster, 1–4 Player Party &amp; Matchmaking Queue
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Friends Roster */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                Friends &amp; Presence
              </h3>
              <span className="font-mono text-xs text-[#8E95A1]">
                {hub?.friends.length ?? 0} investigators
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFriendCallsign.trim()) return;
                void mutateSocial(
                  '/api/p07/friends/add',
                  { callsign: newFriendCallsign.trim(), region: config.livekitRegion },
                  'add-friend',
                  `Added ${newFriendCallsign.trim().toUpperCase()} to friend roster.`,
                );
                setNewFriendCallsign('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newFriendCallsign}
                onChange={(e) => setNewFriendCallsign(e.target.value)}
                placeholder="Add callsign (e.g. FOXTROT-6)"
                maxLength={18}
                aria-label="Friend callsign"
                className="flex-1 px-3 py-2 text-xs font-mono bg-[#0A0C10] border border-[#252B36] text-[#F5F3EE] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D99B43]"
              />
              <button
                type="submit"
                disabled={busyAction === 'add-friend'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            <div className="divide-y divide-[#1A1F28] border-t border-[#1A1F28]">
              {(hub?.friends ?? []).map((friend) => (
                <div
                  key={friend.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm text-[#F5F3EE] font-medium">
                        {friend.callsign}
                      </span>
                      <span className="font-mono text-[11px] text-[#8E95A1]">
                        Lv.{friend.rankLevel} · {friend.region}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px]">
                      {friend.blocked ? (
                        <span className="text-[#D65A4E]">BLOCKED</span>
                      ) : friend.inParty ? (
                        <span className="text-[#6AB882]">IN YOUR PARTY</span>
                      ) : (
                        <span className="text-[#9DA3AE] uppercase">{friend.presence}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!friend.inParty && !friend.blocked && (
                      <button
                        type="button"
                        data-testid={`invite-friend-${friend.id}`}
                        disabled={busyAction !== null}
                        onClick={() =>
                          void mutateSocial(
                            '/api/p07/party/invite',
                            { friendId: friend.id },
                            `inv-${friend.id}`,
                            `${friend.callsign} joined squad party.`,
                          )
                        }
                        className="px-2.5 py-1.5 text-xs font-mono bg-[#141A15] border border-[#346444] text-[#A2DEB4] hover:border-[#6AB882] cursor-pointer"
                      >
                        Invite
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void mutateSocial(
                          '/api/p07/friends/block',
                          { friendId: friend.id },
                          `blk-${friend.id}`,
                          friend.blocked
                            ? `Unblocked ${friend.callsign}.`
                            : `Blocked ${friend.callsign}.`,
                        )
                      }
                      className="px-2.5 py-1.5 text-xs font-mono bg-[#151820] border border-[#262C37] text-[#9DA3AE] hover:text-[#F2EFE9] cursor-pointer"
                    >
                      {friend.blocked ? 'Unblock' : 'Block'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Squad Party Lobby & Public Matchmaking Queue */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                  Squad Party ({hub?.party.members.length ?? 1}/4)
                </h3>
                <p className="font-mono text-xs text-[#D99B43]">
                  Room Code: {hub?.party.joinCode || 'ASYLUM-01'} ·{' '}
                  {hub?.party.isPrivate ? 'Private Invite Only' : 'Public Queue Match'}
                </p>
              </div>
              <button
                type="button"
                data-testid="p07-new-private-code-btn"
                onClick={() =>
                  void mutateSocial(
                    '/api/p07/party/room',
                    { region: config.livekitRegion, difficulty: hub?.party.difficulty || 'standard', isPrivate: true },
                    'new-room',
                    'Generated new private squad room code.',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#141820] border border-[#2A3140] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Roll Private Code
              </button>
            </div>

            <div className="space-y-2">
              {(hub?.party.members ?? []).map((member) => (
                <div
                  key={member.id}
                  className="px-3.5 py-2.5 bg-[#0B0D11] border border-[#1C212A] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    {member.voiceMutedByMod ? (
                      <MicOff className="w-4 h-4 text-[#D65A4E]" />
                    ) : (
                      <Mic className="w-4 h-4 text-[#6AB882]" />
                    )}
                    <div>
                      <div className="font-mono text-xs text-[#F5F3EE]">
                        {member.callsign}{' '}
                        {member.isLeader && (
                          <span className="text-[#D99B43]">· LEADER</span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-[#8E95A1]">
                        {member.voiceMutedByMod
                          ? 'VOICE MUTED BY MODERATION'
                          : 'Proximity + Walkie-Talkie Ready'}
                      </div>
                    </div>
                  </div>
                  {!member.isLeader && (
                    <button
                      type="button"
                      onClick={() =>
                        void mutateSocial(
                          '/api/p07/party/kick',
                          { memberId: member.id },
                          `kick-${member.id}`,
                          `Removed ${member.callsign} from party.`,
                        )
                      }
                      className="px-2 py-1 text-[11px] font-mono bg-[#1A1314] border border-[#5B2724] text-[#E6A09A] cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Redis-Backed Public Matchmaking Controls */}
            <div className="pt-4 border-t border-[#1D222C] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#B3B8C2] uppercase tracking-wider">
                  Redis Public Matchmaking Queue
                </span>
                <span className="font-mono text-xs text-[#6AB882]" data-testid="p07-mm-status">
                  {hub?.matchmaking.queued
                    ? `Matched · ${hub.matchmaking.matchedRoomCode} (${hub.matchmaking.playersFound}/4)`
                    : 'Idle'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['ap-south-1', 'eu-central-1', 'us-east-1'] as VoiceRegionId[]).map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => onUpdateConfig({ livekitRegion: reg })}
                    className={`px-2.5 py-1.5 text-xs font-mono border cursor-pointer ${
                      config.livekitRegion === reg
                        ? 'bg-[#221A10] border-[#D99B43] text-[#F2D399]'
                        : 'bg-[#0C0E12] border-[#222732] text-[#9DA3AE]'
                    }`}
                  >
                    {reg} ({hub?.serverRegionLatencyMs[reg] ?? 45}ms)
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="p07-join-queue-btn"
                  disabled={busyAction !== null}
                  onClick={() =>
                    void mutateSocial(
                      '/api/p07/matchmaking/join',
                      { region: config.livekitRegion, difficulty: hub?.party.difficulty || 'standard' },
                      'mm-join',
                      'Assigned to authoritative regional matchmaking room.',
                    )
                  }
                  className="flex-1 px-4 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] cursor-pointer"
                >
                  {hub?.matchmaking.queued ? 'Re-Match Public Squad' : 'Enter Public Matchmaking'}
                </button>
                {hub?.matchmaking.queued && (
                  <button
                    type="button"
                    onClick={() =>
                      void mutateSocial(
                        '/api/p07/matchmaking/cancel',
                        {},
                        'mm-cancel',
                        'Left matchmaking queue.',
                      )
                    }
                    className="px-3.5 py-2 text-xs font-mono bg-[#151820] border border-[#2A3140] text-[#B3B8C2] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 03: In-Match Reporting, Automated Ban Enforcement & P07 Gates */}
      <section className="space-y-5">
        <div>
          <span className="font-mono text-xs text-[#D99B43]">03</span>
          <h2 className="font-display text-3xl font-semibold text-[#F5F3EE]">
            Moderation Reporting, Automated Bans &amp; Voice Acceptance Gates
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Live Moderation & Report Form */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                In-Match Report &amp; Auto-Enforcement Console
              </h3>
              <Flag className="w-4 h-4 text-[#D65A4E]" />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void mutateSocial(
                  '/api/p07/reports',
                  {
                    targetId: reportTargetId,
                    matchId: hub?.party.joinCode || 'ASYLUM-01',
                    category: reportCategory,
                    reason: reportReason,
                  },
                  'submit-report',
                  'Report logged in authoritative moderation ledger.',
                );
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-[#9DA3AE]">Target Investigator</span>
                  <select
                    value={reportTargetId}
                    onChange={(e) => setReportTargetId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-[#0A0C10] border border-[#252B36] text-[#F5F3EE]"
                  >
                    {(hub?.friends ?? []).map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.callsign}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-[#9DA3AE]">Violation Category</span>
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value as ReportCategory)}
                    className="w-full px-3 py-2 text-xs font-mono bg-[#0A0C10] border border-[#252B36] text-[#F5F3EE]"
                  >
                    {(Object.keys(REPORT_CATEGORY_LABELS) as ReportCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {REPORT_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-mono text-[#9DA3AE]">Incident Summary</span>
                <input
                  type="text"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  maxLength={140}
                  className="w-full px-3 py-2 text-xs font-mono bg-[#0A0C10] border border-[#252B36] text-[#F5F3EE]"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  data-testid="p07-submit-report-btn"
                  disabled={busyAction !== null}
                  className="px-4 py-2 text-xs font-semibold bg-[#B9382C] text-[#F5F3EE] hover:bg-[#CF4639] cursor-pointer"
                >
                  Submit Rate-Limited Report
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void mutateSocial(
                      '/api/p07/bans/issue',
                      {
                        targetId: reportTargetId,
                        scope: 'voice_mute',
                        reason: 'Manual moderator voice mute',
                      },
                      'issue-mute',
                      'Issued active voice mute enforcement.',
                    )
                  }
                  className="px-3 py-2 text-xs font-mono bg-[#181415] border border-[#612C28] text-[#F2B5AF] cursor-pointer"
                >
                  Enforce Voice Mute
                </button>
              </div>
            </form>

            {/* Active Bans Ledger */}
            <div className="pt-3 border-t border-[#1C212B] space-y-2">
              <div className="font-mono text-xs text-[#9DA3AE]">
                Active Moderation Bans ({activeBans.length})
              </div>
              {activeBans.length === 0 ? (
                <p className="text-xs text-[#7E8591]">
                  No active voice mutes or matchmaking suspensions. Submit 2 voice_abuse reports to
                  verify automated voice mute enforcement.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeBans.map((ban) => (
                    <div
                      key={ban.banId}
                      className="px-3 py-2 bg-[#1B1011] border border-[#5D2925] flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-mono text-xs text-[#F5D0CC]">
                          <Ban className="w-3 h-3 inline mr-1.5 text-[#D65A4E]" />
                          {ban.targetCallsign} · {ban.scope.toUpperCase()}
                        </div>
                        <div className="font-mono text-[11px] text-[#B8908C]">{ban.reason}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void mutateSocial(
                            '/api/p07/bans/revoke',
                            { banId: ban.banId },
                            `rev-${ban.banId}`,
                            `Revoked ${ban.scope} for ${ban.targetCallsign}.`,
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-mono bg-[#111419] border border-[#323946] text-[#D6D3CD] cursor-pointer"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Voice Plane Tuning & 6/6 P07 Acceptance Gates */}
          <div className="lg:col-span-6 bg-[#101318] border border-[#1E232D] p-5 space-y-5">
            <div className="space-y-3">
              <h3 className="font-display text-xl font-semibold text-[#F5F3EE]">
                Voice Plane Tuning &amp; Exit Gates ({validation.passedCount}/{validation.totalCount})
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="text-[#9DA3AE]">Wall Occlusion Drop</span>
                    <span className="text-[#F5F3EE]">-{config.wallOcclusionDb} dB</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={24}
                    step={1}
                    value={config.wallOcclusionDb}
                    onChange={(e) =>
                      onUpdateConfig({ wallOcclusionDb: Number(e.target.value) })
                    }
                    className="w-full accent-[#D99B43]"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="text-[#9DA3AE]">Walkie AI Noise</span>
                    <span className="text-[#F5F3EE]">{config.walkieTalkieAiNoiseDb} dB</span>
                  </div>
                  <input
                    type="range"
                    min={48}
                    max={74}
                    step={1}
                    value={config.walkieTalkieAiNoiseDb}
                    onChange={(e) =>
                      onUpdateConfig({ walkieTalkieAiNoiseDb: Number(e.target.value) })
                    }
                    className="w-full accent-[#D99B43]"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2 border-t border-[#1C212B] pt-4">
              {validation.checks.map((gate) => (
                <div
                  key={gate.id}
                  className="px-3 py-2.5 bg-[#0B0D11] border border-[#1B202A] flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-medium text-[#F5F3EE]">{gate.label}</div>
                    <div className="mt-0.5 text-[11px] font-mono text-[#8E95A1]">{gate.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold shrink-0 ${
                      gate.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                    }`}
                  >
                    {gate.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 04: Unity LiveKit, Social Matchmaker & Moderation Production Code */}
      <section className="space-y-4">
        <div>
          <span className="font-mono text-xs text-[#D99B43]">04</span>
          <h2 className="font-display text-3xl font-semibold text-[#F5F3EE]">
            LiveKit WebRTC, Redis Matchmaking &amp; Moderation Artifacts
          </h2>
        </div>

        <div className="bg-[#101318] border border-[#1E232D]">
          <div className="px-4 py-3 border-b border-[#1D222C] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(artifactMap) as ArtifactId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveArtifact(id)}
                  className={`px-3 py-1.5 text-xs font-mono cursor-pointer ${
                    activeArtifact === id
                      ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                      : 'bg-[#151922] text-[#B3B8C2] hover:text-[#F5F3EE]'
                  }`}
                >
                  {artifactMap[id].filename}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopyArtifact(activeArtifact, artifactMap[activeArtifact].code)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#262C37] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
              >
                {copiedId === activeArtifact ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#6AB882]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadFile(
                    artifactMap[activeArtifact].filename,
                    artifactMap[activeArtifact].code,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#151922] border border-[#262C37] text-[#E6E4DF] hover:border-[#D99B43] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>
          <pre className="p-5 overflow-x-auto text-xs font-mono text-[#CFD5DF] leading-relaxed">
            <code>{artifactMap[activeArtifact].code}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};

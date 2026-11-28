import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Flashlight,
  Layers,
  Play,
  RotateCcw,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import {
  P02_CODE_ARTIFACTS,
  P02_LOOK_PRESETS,
  P02_MATERIAL_BUDGET,
  P02_SIGN_OFF_ITEMS,
  type P02AudioMixConfig,
  type P02CodeArtifact,
  type P02LightingConfig,
  type P02LookPreset,
} from '../data/p02VisualSliceData';
import type { P01RenderSettings } from '../data/p01FoundationData';
import {
  buildMasterP02SignOffMarkdown,
  estimateP02FrameBudget,
  evaluateP02SignOff,
  generateP02LightingProfileCode,
  hexNumberToCss,
  kelvinToHexColor,
} from '../utils/p02Logic';
import { HorrorAudioEngine } from '../audio/horrorAudio';

interface P02VisualSliceViewProps {
  lighting: P02LightingConfig;
  audio: P02AudioMixConfig;
  signOffChecks: Record<string, boolean>;
  p01Render: P01RenderSettings;
  onUpdateLighting: (patch: Partial<P02LightingConfig>) => void;
  onUpdateAudio: (patch: Partial<P02AudioMixConfig>) => void;
  onToggleSignOff: (id: string) => void;
  onResetP02: () => void;
  onInspectIn3D: () => void;
}

export const P02VisualSliceView: React.FC<P02VisualSliceViewProps> = ({
  lighting,
  audio,
  signOffChecks,
  p01Render,
  onUpdateLighting,
  onUpdateAudio,
  onToggleSignOff,
  onResetP02,
  onInspectIn3D,
}) => {
  const [selectedArtifactId, setSelectedArtifactId] =
    useState<P02CodeArtifact['id']>('lighting');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [beamPos, setBeamPos] = useState<{ x: number; y: number }>({ x: 52, y: 48 });
  const auditionAudioRef = useRef<HorrorAudioEngine | null>(null);

  useEffect(() => {
    auditionAudioRef.current?.applyMix(audio);
  }, [audio]);

  useEffect(() => {
    return () => {
      auditionAudioRef.current?.dispose();
      auditionAudioRef.current = null;
    };
  }, []);

  const ensureAudio = () => {
    if (!auditionAudioRef.current) {
      auditionAudioRef.current = new HorrorAudioEngine();
    }
    auditionAudioRef.current.applyMix(audio);
    auditionAudioRef.current.start();
    return auditionAudioRef.current;
  };

  const beamColorHex = useMemo(
    () => hexNumberToCss(kelvinToHexColor(lighting.flashlightColorTempK)),
    [lighting.flashlightColorTempK],
  );

  const frameBudget = useMemo(
    () =>
      estimateP02FrameBudget(
        lighting,
        p01Render.shadowResolution,
        p01Render.renderScale,
      ),
    [lighting, p01Render.shadowResolution, p01Render.renderScale],
  );

  const signOff = useMemo(
    () => evaluateP02SignOff(signOffChecks, frameBudget.meets30FpsTarget),
    [signOffChecks, frameBudget.meets30FpsTarget],
  );

  const generatedLightingCs = useMemo(
    () => generateP02LightingProfileCode(lighting, audio),
    [lighting, audio],
  );

  const masterP02Markdown = useMemo(
    () =>
      buildMasterP02SignOffMarkdown(
        lighting,
        audio,
        signOffChecks,
        p01Render.shadowResolution,
        p01Render.renderScale,
      ),
    [lighting, audio, signOffChecks, p01Render.shadowResolution, p01Render.renderScale],
  );

  const activeArtifact =
    P02_CODE_ARTIFACTS.find((a) => a.id === selectedArtifactId) ?? P02_CODE_ARTIFACTS[0];

  const totalMaterialVramKb = useMemo(
    () => P02_MATERIAL_BUDGET.reduce((sum, item) => sum + item.vramKb, 0),
    [],
  );

  const applyPreset = (preset: P02LookPreset) => {
    onUpdateLighting({
      presetId: preset.id,
      ...preset.config,
    });
  };

  const updateCustomLighting = (patch: Partial<P02LightingConfig>) => {
    onUpdateLighting({
      presetId: 'custom',
      ...patch,
    });
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback visual confirmation in restricted iframe contexts
    }
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2200);
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePreviewBeamMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(12, Math.min(88, ((e.clientY - rect.top) / rect.height) * 100));
    setBeamPos({ x, y });
  };

  const activePresetLabel =
    P02_LOOK_PRESETS.find((p) => p.id === lighting.presetId)?.name ?? 'Custom Calibration';

  return (
    <div className="space-y-16 pb-20 pt-6">
      {/* Header & Top Action Bar */}
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#1E222B] pb-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9AA1AC]">
              <span>Phase P02 Deliverable</span>
              <span aria-hidden="true">·</span>
              <span>Baked Indirect GI &amp; Probes</span>
              <span aria-hidden="true">·</span>
              <span>Dynamic Flashlight Shadows</span>
              <span aria-hidden="true">·</span>
              <span>Spatial Hospital Audio</span>
            </div>
            <h1 className="font-display text-4xl md:text-5xl font-bold text-[#F5F3EE]">
              Visual Vertical Slice &amp; Lighting Sign-Off
            </h1>
            <p className="text-sm text-[#A9AFBA] max-w-2xl leading-relaxed">
              Calibrate PBR lighting, Kelvin flashlight optics, wet-floor reflection probes, and spatial hospital acoustics for the Abandoned Asylum corridor. Every lighting and audio adjustment applies live inside the 3D Corridor.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onInspectIn3D}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Inspect P02 Slice in 3D
            </button>
            <button
              type="button"
              onClick={() => copyText('p02-md', masterP02Markdown)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedId === 'p02-md' ? (
                <Check className="w-3.5 h-3.5 text-[#6AB882]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'p02-md' ? 'Copied P02 Report' : 'Copy P02 Report'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile('THE_FORGOTTEN_P02_Visual_Vertical_Slice.md', masterP02Markdown)
              }
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#C4C8D0] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .md
            </button>
            <button
              type="button"
              onClick={onResetP02}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#101318] border border-[#232833] text-[#9AA1AC] hover:text-[#F4F1EB] transition-colors whitespace-nowrap cursor-pointer"
              title="Reset P02 defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Quantitative Readiness Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F242D] border border-[#1F242D]">
          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Moto G62 5G GPU Budget</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold tabular-nums ${
                frameBudget.meets45FpsTarget
                  ? 'text-[#6AB882]'
                  : frameBudget.meets30FpsTarget
                    ? 'text-[#D99B43]'
                    : 'text-[#D65A4E]'
              }`}
              data-testid="p02-gpu-budget"
            >
              {frameBudget.estimatedGpuMs.toFixed(1)} ms · ~{frameBudget.estimatedFps} FPS
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              {frameBudget.estimatedVramMb} MB VRAM · {p01Render.shadowResolution}px PCF
            </div>
          </div>

          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Horror Contrast Grade</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold ${
                frameBudget.contrastGrade === 'Cinematic Horror'
                  ? 'text-[#F4F1EB]'
                  : 'text-[#D99B43]'
              }`}
              data-testid="p02-contrast-grade"
            >
              {frameBudget.contrastGrade}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              {frameBudget.contrastRatio}:1 key/GI · {activePresetLabel}
            </div>
          </div>

          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Flashlight Optics</div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB] tabular-nums flex items-center gap-2">
              <span
                className="inline-block w-3.5 h-3.5 border border-[#2C3340] shrink-0"
                style={{ backgroundColor: beamColorHex }}
                aria-hidden="true"
              />
              {lighting.flashlightLumens} lm · {lighting.flashlightConeDeg}°
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              {lighting.flashlightColorTempK}K ({beamColorHex})
            </div>
          </div>

          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">P02 Sign-Off Gate</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold tabular-nums ${
                signOff.readyForP03 ? 'text-[#6AB882]' : 'text-[#D99B43]'
              }`}
              data-testid="p02-signoff-status"
            >
              {signOff.passedCount}/{signOff.totalCount}{' '}
              {signOff.readyForP03 ? 'Cleared' : 'In Review'}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              {signOff.percent}% verified · Exit Gate P02 → P03
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 01: PBR LIGHTING, GI PROBES & FLASHLIGHT CALIBRATION         */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              01. PBR Lighting, Indirect GI &amp; Flashlight Rig
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Balance ACES Filmic exposure, cool moonlit indirect bounce, wet-floor reflection probes, and Kelvin flashlight temperature.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap bg-[#12151C] border border-[#232833] p-1"
            role="group"
            aria-label="P02 lighting look presets"
          >
            {P02_LOOK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  lighting.presetId === preset.id
                    ? 'bg-[#D99B43] text-[#090A0C]'
                    : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive Corridor Lighting & Beam Preview */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-6 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-[#9AA1AC]">
              <span className="inline-flex items-center gap-2 text-[#E6E4DF]">
                <Flashlight className="w-3.5 h-3.5 text-[#D99B43]" />
                Abandoned Asylum Wing · Sweep Pointer to Test Beam Cone
              </span>
              <span className="tabular-nums">
                Exp {lighting.exposure.toFixed(2)} · Fog {lighting.fogDensity.toFixed(3)}
              </span>
            </div>

            <div
              onPointerMove={handlePreviewBeamMove}
              onPointerDown={handlePreviewBeamMove}
              className="relative w-full aspect-[16/9] bg-[#060709] border border-[#2B313D] overflow-hidden cursor-crosshair select-none"
            >
              <img
                src="/assets/aistudio/1795849253846_3cb96794.jpg"
                alt="Abandoned Asylum P02 lighting look preview"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
                style={{
                  filter: `brightness(${(0.42 + lighting.ambientGiIntensity * 0.58) * lighting.exposure}) contrast(${1.05 + (1 - lighting.ambientGiIntensity) * 0.25})`,
                }}
              />

              {/* Cool Moonlit Indirect GI Veil & Distance Fog Extinction */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 50% 42%, rgba(12,18,28,${Math.min(
                    0.72,
                    lighting.fogDensity * 5.2,
                  )}) 0%, rgba(5,7,10,${Math.min(
                    0.92,
                    0.56 + (1 - lighting.ambientGiIntensity) * 0.34,
                  )}) 100%)`,
                }}
              />

              {/* Dynamic Kelvin Flashlight Cone Overlay */}
              <div
                className="absolute inset-0 pointer-events-none mix-blend-screen"
                style={{
                  background: `radial-gradient(circle ${
                    Math.round(lighting.flashlightConeDeg * 0.85)
                  }% at ${beamPos.x}% ${beamPos.y}%, ${beamColorHex}${Math.round(
                    Math.min(220, 60 + lighting.flashlightLumens * 4.5),
                  )
                    .toString(16)
                    .padStart(2, '0')} 0%, rgba(0,0,0,0) 74%)`,
                }}
              />

              {/* Wet Floor Specular Reflection Strip Preview */}
              <div
                className="absolute inset-x-0 bottom-0 h-1/3 pointer-events-none"
                style={{
                  background: `linear-gradient(to top, rgba(138,168,205,${
                    (lighting.reflectionIntensity * 0.28).toFixed(2)
                  }) 0%, rgba(0,0,0,0) 100%)`,
                }}
              />

              {/* Subtle Diagnostic Corner Readout */}
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-[#D6D3CD] pointer-events-none">
                <span className="bg-[#090A0C]/80 border border-[#262C36] px-2 py-1 tabular-nums">
                  GI {lighting.ambientGiIntensity.toFixed(2)} · Probe {lighting.reflectionIntensity.toFixed(2)}
                </span>
                <span className="bg-[#090A0C]/80 border border-[#262C36] px-2 py-1 tabular-nums">
                  {lighting.flashlightColorTempK}K · {lighting.flashlightConeDeg}° · Flicker{' '}
                  {Math.round(lighting.flickerSeverity * 100)}%
                </span>
              </div>
            </div>

            <p className="text-xs text-[#9AA1AC] leading-relaxed">
              {P02_LOOK_PRESETS.find((p) => p.id === lighting.presetId)?.summary ??
                'Custom P02 atmospheric calibration. Click Inspect P02 Slice in 3D to evaluate dynamic shadows, wet puddles, and moonlight shafts live.'}
            </p>
          </div>

          {/* Lighting Calibration Controls */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-4 text-xs">
            <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
              Lighting &amp; Optics Parameters
            </h3>

            <label className="block space-y-1">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">ACES Filmic Exposure</span>
                <span className="text-[#D99B43]">{lighting.exposure.toFixed(2)} EV</span>
              </div>
              <input
                type="range"
                min={0.85}
                max={1.6}
                step={0.02}
                value={lighting.exposure}
                onChange={(e) => updateCustomLighting({ exposure: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Baked Indirect GI Fill</span>
                <span className="text-[#E6E4DF]">{lighting.ambientGiIntensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.9}
                step={0.02}
                value={lighting.ambientGiIntensity}
                onChange={(e) =>
                  updateCustomLighting({ ambientGiIntensity: Number(e.target.value) })
                }
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Reflection Probe Specular</span>
                <span className="text-[#E6E4DF]">{lighting.reflectionIntensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.75}
                step={0.02}
                value={lighting.reflectionIntensity}
                onChange={(e) =>
                  updateCustomLighting({ reflectionIntensity: Number(e.target.value) })
                }
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Exponential Fog Extinction</span>
                <span className="text-[#E6E4DF]">{lighting.fogDensity.toFixed(3)}</span>
              </div>
              <input
                type="range"
                min={0.03}
                max={0.12}
                step={0.002}
                value={lighting.fogDensity}
                onChange={(e) => updateCustomLighting({ fogDensity: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1D222B]">
              <label className="block space-y-1">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Lumens</span>
                  <span className="text-[#D99B43]">{lighting.flashlightLumens}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={34}
                  step={1}
                  value={lighting.flashlightLumens}
                  onChange={(e) =>
                    updateCustomLighting({ flashlightLumens: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Cone Angle</span>
                  <span className="text-[#E6E4DF]">{lighting.flashlightConeDeg}°</span>
                </div>
                <input
                  type="range"
                  min={28}
                  max={58}
                  step={1}
                  value={lighting.flashlightConeDeg}
                  onChange={(e) =>
                    updateCustomLighting({ flashlightConeDeg: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Flashlight Kelvin Temperature</span>
                <span className="inline-flex items-center gap-1.5 text-[#E6E4DF]">
                  <span
                    className="inline-block w-2.5 h-2.5 border border-[#323947]"
                    style={{ backgroundColor: beamColorHex }}
                  />
                  {lighting.flashlightColorTempK}K
                </span>
              </div>
              <input
                type="range"
                min={2700}
                max={6500}
                step={100}
                value={lighting.flashlightColorTempK}
                onChange={(e) =>
                  updateCustomLighting({ flashlightColorTempK: Number(e.target.value) })
                }
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Ballast Flicker</span>
                  <span className="text-[#E6E4DF]">
                    {Math.round(lighting.flickerSeverity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={lighting.flickerSeverity}
                  onChange={(e) =>
                    updateCustomLighting({ flickerSeverity: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Dust Motes</span>
                  <span className="text-[#E6E4DF]">
                    {Math.round(lighting.dustDensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={lighting.dustDensity}
                  onChange={(e) =>
                    updateCustomLighting({ dustDensity: Number(e.target.value) })
                  }
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Live Generated URP Lighting Profile C# */}
        <div className="bg-[#0C0F14] border border-[#222732]">
          <div className="flex items-center justify-between px-5 py-3 border-b border-[#1E222B]">
            <span className="font-mono text-xs text-[#D99B43]">
              VerticalSliceLightingProfile.cs
            </span>
            <button
              type="button"
              onClick={() => copyText('p02-lighting-cs', generatedLightingCs)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#D6D3CD] hover:border-[#D99B43] cursor-pointer"
            >
              {copiedId === 'p02-lighting-cs' ? (
                <Check className="w-3 h-3 text-[#6AB882]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedId === 'p02-lighting-cs' ? 'Copied' : 'Copy C#'}
            </button>
          </div>
          <pre
            className="p-5 text-xs font-mono text-[#CFD4DC] overflow-x-auto leading-relaxed"
            data-testid="generated-p02-lighting-cs"
          >
            {generatedLightingCs}
          </pre>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 02: SPATIAL HOSPITAL AUDIO & ACOUSTIC MIX LAB                */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            02. Spatial Hospital Acoustics &amp; Dread Mix
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Tune architectural sub-bass pressure, fluorescent 120Hz ballast hum, tile footstep slap-back echo, and distant ward cues.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-6 grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Master Audio Gain</span>
                <span className="text-[#D99B43]">{Math.round(audio.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.8}
                step={0.02}
                value={audio.masterVolume}
                onChange={(e) => onUpdateAudio({ masterVolume: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">46Hz Corridor Room Drone</span>
                <span className="text-[#E6E4DF]">{Math.round(audio.roomDroneGain * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.roomDroneGain}
                onChange={(e) => onUpdateAudio({ roomDroneGain: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">120Hz Fluorescent Ballast Hum</span>
                <span className="text-[#E6E4DF]">{Math.round(audio.ballastHumGain * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.ballastHumGain}
                onChange={(e) => onUpdateAudio({ ballastHumGain: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Tile Footstep Reverb Tail</span>
                <span className="text-[#E6E4DF]">
                  {Math.round(audio.footstepReverbTail * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={audio.footstepReverbTail}
                onChange={(e) => onUpdateAudio({ footstepReverbTail: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Proximity Heartbeat Dread</span>
                <span className="text-[#E6E4DF]">{Math.round(audio.heartbeatGain * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={audio.heartbeatGain}
                onChange={(e) => onUpdateAudio({ heartbeatGain: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 border-t sm:border-t-0 sm:border-l border-[#1E222B] pt-3 sm:pt-0 sm:pl-4 cursor-pointer">
              <div>
                <div className="text-[#E6E4DF] font-medium">Distant Pipe Drips &amp; Ward Creaks</div>
                <div className="text-[#8E95A1] mt-0.5">
                  Procedural off-camera environmental tension cues
                </div>
              </div>
              <input
                type="checkbox"
                checked={audio.distantDripsEnabled}
                onChange={(e) => onUpdateAudio({ distantDripsEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#D99B43] shrink-0 cursor-pointer"
              />
            </label>
          </div>

          {/* Acoustic Audition Pad */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-display text-2xl font-semibold text-[#F4F1EB]">
                <Volume2 className="w-5 h-5 text-[#D99B43]" />
                Acoustic Foley Audition
              </div>
              <p className="text-xs text-[#9AA1AC]">
                Trigger procedural Web Audio cues using your live P02 mix settings above.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => ensureAudio().playFootstep(false)}
                className="px-3 py-2.5 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer text-left"
              >
                Tile Walk Step
              </button>
              <button
                type="button"
                onClick={() => ensureAudio().playFootstep(true)}
                className="px-3 py-2.5 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer text-left"
              >
                Tile Sprint Step
              </button>
              <button
                type="button"
                onClick={() => ensureAudio().playFlashlightClick()}
                className="px-3 py-2.5 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer text-left"
              >
                Flashlight Switch
              </button>
              <button
                type="button"
                onClick={() => ensureAudio().playWaterDrip()}
                className="px-3 py-2.5 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#E6E4DF] hover:border-[#D99B43] transition-colors cursor-pointer text-left"
              >
                Wet Pipe Drip
              </button>
              <button
                type="button"
                onClick={() => ensureAudio().playDistantWardCreak()}
                className="col-span-2 px-3 py-2.5 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#D99B43] hover:border-[#D99B43] transition-colors cursor-pointer text-left"
              >
                Distant Iron Bed / Ward Creak
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 03: PBR MATERIAL & TEXTURE VRAM BUDGET MATRIX                */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              03. Calibrated PBR Material &amp; ASTC Texture Budget
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Physically validated albedo bounds (30–240 sRGB) prevent crushed shadows and blown highlights under dynamic flashlight beams.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 font-mono text-xs text-[#D99B43] tabular-nums">
            <Layers className="w-3.5 h-3.5" />
            Core Corridor Set: {(totalMaterialVramKb / 1024).toFixed(2)} MB Compressed VRAM
          </span>
        </div>

        <div className="bg-[#101318] border border-[#222732] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1E222B] text-[#8E95A1] font-mono uppercase tracking-wider">
                <th className="py-3.5 px-4">Material Surface</th>
                <th className="py-3.5 px-4">Albedo sRGB</th>
                <th className="py-3.5 px-4">Roughness</th>
                <th className="py-3.5 px-4">Metal</th>
                <th className="py-3.5 px-4">ASTC Format</th>
                <th className="py-3.5 px-4 text-right">VRAM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F28]">
              {P02_MATERIAL_BUDGET.map((row) => (
                <tr key={row.material} className="hover:bg-[#141820]/70">
                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#E6E4DF]">{row.material}</div>
                    <div className="text-[11px] text-[#8E95A1] mt-0.5">{row.notes}</div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-[#CFD4DC] whitespace-nowrap">
                    {row.albedoRange}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-[#CFD4DC] whitespace-nowrap">
                    {row.roughness}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-[#CFD4DC] whitespace-nowrap">
                    {row.metalness}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-[#D99B43] whitespace-nowrap">
                    {row.compression}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-[#E6E4DF] text-right tabular-nums whitespace-nowrap">
                    {row.vramKb} KB
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 04: VISUAL SIGN-OFF GATES & P02 URP STARTER SCRIPTS          */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            04. Visual Sign-Off Gates &amp; Vertical Slice Scripts
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Verify all 6 visual quality and zero-hitch gates before advancing to Phase P03 Backend Infrastructure.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Sign-Off Checklist */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#1E222B] pb-3">
              <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
                P02 Exit Gate Checklist
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 font-mono text-xs ${
                  signOff.readyForP03 ? 'text-[#6AB882]' : 'text-[#D99B43]'
                }`}
              >
                {signOff.readyForP03 ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                {signOff.passedCount}/{signOff.totalCount}
              </span>
            </div>

            <div className="divide-y divide-[#1A1F28]">
              {P02_SIGN_OFF_ITEMS.map((item) => {
                const checked = Boolean(signOffChecks[item.id]);
                return (
                  <label
                    key={item.id}
                    className="py-3 flex items-start gap-3 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleSignOff(item.id)}
                      className="mt-1 w-4 h-4 accent-[#D99B43] shrink-0 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm font-medium ${
                            checked ? 'text-[#6AB882]' : 'text-[#E6E4DF]'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="font-mono text-[11px] text-[#8E95A1] shrink-0">
                          {item.category}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#9AA1AC] leading-relaxed">
                        {item.criterion}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Starter URP Vertical Slice Scripts */}
          <div className="lg:col-span-7 bg-[#0C0F14] border border-[#222732]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#1E222B]">
              <div
                className="flex flex-wrap items-center gap-1"
                role="tablist"
                aria-label="P02 starter scripts"
              >
                {P02_CODE_ARTIFACTS.map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedArtifactId === art.id}
                    onClick={() => setSelectedArtifactId(art.id)}
                    className={`px-2.5 py-1.5 text-xs font-mono transition-colors whitespace-nowrap cursor-pointer ${
                      selectedArtifactId === art.id
                        ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                        : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                    }`}
                  >
                    {art.filename.split('/').pop()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => copyText(activeArtifact.id, activeArtifact.content)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#D6D3CD] hover:border-[#D99B43] cursor-pointer"
              >
                {copiedId === activeArtifact.id ? (
                  <Check className="w-3 h-3 text-[#6AB882]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedId === activeArtifact.id ? 'Copied' : 'Copy File'}
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-[#181C24] text-xs text-[#9AA1AC] flex items-center justify-between gap-2">
              <span className="font-mono text-[#E6E4DF]">{activeArtifact.filename}</span>
              <span className="hidden sm:inline">{activeArtifact.summary}</span>
            </div>

            <pre className="p-5 text-xs font-mono text-[#CFD4DC] overflow-x-auto leading-relaxed max-h-[460px]">
              {activeArtifact.content}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FolderTree,
  Play,
  RotateCcw,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import {
  DEVICE_SAFE_AREA_PRESETS,
  P01_CODE_ARTIFACTS,
  REPO_BLUEPRINT,
  type P01ApkPipelineConfig,
  type P01CodeArtifact,
  type P01ControlSettings,
  type P01RenderSettings,
} from '../data/p01FoundationData';
import { QUALITY_TIERS, type QualityTierId } from '../data/projectData';
import {
  applyThumbstickDeadzone,
  buildMasterP01SpecificationMarkdown,
  generateGraphicsTierCode,
  validateApkPipelineConfig,
} from '../utils/p01Logic';

interface P01FoundationViewProps {
  controls: P01ControlSettings;
  renderSettings: P01RenderSettings;
  pipeline: P01ApkPipelineConfig;
  onUpdateControls: (patch: Partial<P01ControlSettings>) => void;
  onUpdateRender: (patch: Partial<P01RenderSettings>) => void;
  onUpdatePipeline: (patch: Partial<P01ApkPipelineConfig>) => void;
  onResetP01: () => void;
  onLaunch3DWithP01: (enableTouch: boolean) => void;
}

export const P01FoundationView: React.FC<P01FoundationViewProps> = ({
  controls,
  renderSettings,
  pipeline,
  onUpdateControls,
  onUpdateRender,
  onUpdatePipeline,
  onResetP01,
  onLaunch3DWithP01,
}) => {
  const [selectedArtifactId, setSelectedArtifactId] =
    useState<P01CodeArtifact['id']>('workflow');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [simStick, setSimStick] = useState<{ rawX: number; rawY: number }>({
    rawX: 0.48,
    rawY: -0.62,
  });

  const activeDevice =
    DEVICE_SAFE_AREA_PRESETS.find((d) => d.id === controls.devicePreviewId) ??
    DEVICE_SAFE_AREA_PRESETS[0];

  const activeArtifact =
    P01_CODE_ARTIFACTS.find((a) => a.id === selectedArtifactId) ?? P01_CODE_ARTIFACTS[0];

  const deadzonedStick = useMemo(
    () =>
      applyThumbstickDeadzone(
        simStick.rawX,
        simStick.rawY,
        controls.deadzone,
        controls.moveCurveExponent,
      ),
    [simStick.rawX, simStick.rawY, controls.deadzone, controls.moveCurveExponent],
  );

  const pipelineValidation = useMemo(
    () => validateApkPipelineConfig(pipeline),
    [pipeline],
  );

  const generatedRenderCs = useMemo(
    () => generateGraphicsTierCode(renderSettings),
    [renderSettings],
  );

  const masterP01Markdown = useMemo(
    () => buildMasterP01SpecificationMarkdown(controls, renderSettings, pipeline),
    [controls, renderSettings, pipeline],
  );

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

  const applyTierPreset = (tierId: QualityTierId) => {
    const preset = QUALITY_TIERS.find((t) => t.id === tierId) ?? QUALITY_TIERS[1];
    const targetFps: 30 | 45 | 60 =
      tierId === 'low' ? 30 : tierId === 'medium' ? 45 : 60;
    const shadowRes: 512 | 1024 | 2048 =
      tierId === 'low' ? 512 : tierId === 'ultra' ? 2048 : 1024;
    const mipLimit: 0 | 1 | 2 =
      tierId === 'low' ? 2 : tierId === 'medium' ? 1 : 0;

    onUpdateRender({
      activeTier: tierId,
      renderScale: preset.renderScale,
      shadowResolution: shadowRes,
      shadowDistanceMeters: tierId === 'low' ? 14 : tierId === 'medium' ? 22 : 28,
      targetFps,
      msaaSamples: tierId === 'ultra' ? 4 : tierId === 'high' ? 2 : 0,
      textureMipLimit: mipLimit,
      astcBlockSize: tierId === 'low' ? 'ASTC 8x8' : tierId === 'ultra' ? 'ASTC 4x4' : 'ASTC 6x6',
    });
  };

  const handlePreviewStickPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const r = rect.width / 2;
    const dx = (e.clientX - cx) / r;
    const dy = (e.clientY - cy) / r;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      setSimStick({ rawX: dx / mag, rawY: dy / mag });
    } else {
      setSimStick({ rawX: dx, rawY: dy });
    }
  };

  return (
    <div className="space-y-16 pb-20 pt-6">
      {/* Header & Top Action Bar */}
      <section className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#1E222B] pb-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9AA1AC]">
              <span>Phase P01 Deliverable</span>
              <span aria-hidden="true">·</span>
              <span>Repository &amp; Git LFS</span>
              <span aria-hidden="true">·</span>
              <span>Android Landscape Controls</span>
              <span aria-hidden="true">·</span>
              <span>Automated ARM64 APK CI</span>
            </div>
            <h1 className="font-display text-4xl md:text-5xl font-bold text-[#F5F3EE]">
              Project Foundation &amp; Build Pipeline
            </h1>
            <p className="text-sm text-[#A9AFBA] max-w-2xl leading-relaxed">
              Configure dual-thumb Android landscape ergonomics, mobile URP rendering profiles, and deterministic CI APK packaging. Control and render changes apply directly when you test inside the 3D Corridor.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onLaunch3DWithP01(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Test P01 Controls in 3D
            </button>
            <button
              type="button"
              onClick={() => copyText('p01-md', masterP01Markdown)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedId === 'p01-md' ? (
                <Check className="w-3.5 h-3.5 text-[#6AB882]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedId === 'p01-md' ? 'Copied P01 Spec' : 'Copy P01 Spec'}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile('THE_FORGOTTEN_P01_Project_Foundation.md', masterP01Markdown)
              }
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#C4C8D0] hover:text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .md
            </button>
            <button
              type="button"
              onClick={onResetP01}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium bg-[#101318] border border-[#232833] text-[#9AA1AC] hover:text-[#F4F1EB] transition-colors whitespace-nowrap cursor-pointer"
              title="Reset P01 defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Quantitative Readiness Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F242D] border border-[#1F242D]">
          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Landscape Safe Inset</div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB] tabular-nums">
              {controls.safeAreaInsetPx} px
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC]">{activeDevice.name}</div>
          </div>
          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Active URP Tier</div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[#D99B43] tabular-nums">
              {renderSettings.activeTier.toUpperCase()} · {Math.round(renderSettings.renderScale * 100)}%
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              {renderSettings.targetFps} FPS cap · {renderSettings.shadowResolution}px shadow
            </div>
          </div>
          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">Target Binary ABI</div>
            <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB]">
              {pipeline.arm64Enabled ? 'ARM64' : 'Missing'} · {pipeline.il2cppEnabled ? 'IL2CPP' : 'Mono'}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] tabular-nums">
              SDK {pipeline.minSdk} → {pipeline.targetSdk}
            </div>
          </div>
          <div className="bg-[#0E1015] p-5">
            <div className="text-xs text-[#8E95A1]">CI APK Gate Status</div>
            <div
              className={`mt-1.5 font-display text-2xl font-semibold tabular-nums ${
                pipelineValidation.ready ? 'text-[#6AB882]' : 'text-[#D65A4E]'
              }`}
              data-testid="p01-pipeline-status"
            >
              {pipelineValidation.passedCount}/{pipelineValidation.totalCount}{' '}
              {pipelineValidation.ready ? 'Ready' : 'Action Needed'}
            </div>
            <div className="mt-1 text-xs font-mono text-[#9AA1AC] truncate">
              {pipeline.applicationId}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 01: ANDROID LANDSCAPE CONTROLS & SAFE-AREA CALIBRATION        */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              01. Android Landscape Controls &amp; Safe-Area Ergonomics
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Calibrate radial deadzones, look sensitivity, and camera-cutout margins for Moto G62 5G and wide-aspect handsets.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap bg-[#12151C] border border-[#232833] p-1"
            role="group"
            aria-label="Android handset aspect preview"
          >
            {DEVICE_SAFE_AREA_PRESETS.map((dev) => (
              <button
                key={dev.id}
                type="button"
                onClick={() =>
                  onUpdateControls({
                    devicePreviewId: dev.id,
                    safeAreaInsetPx: dev.recommendedInsetPx,
                  })
                }
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  controls.devicePreviewId === dev.id
                    ? 'bg-[#D99B43] text-[#090A0C]'
                    : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                {dev.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive Landscape Device Viewport Preview */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-6 flex flex-col justify-between space-y-5">
            <div className="flex items-center justify-between text-xs font-mono text-[#9AA1AC]">
              <span className="inline-flex items-center gap-2 text-[#E6E4DF]">
                <Smartphone className="w-3.5 h-3.5 text-[#D99B43]" />
                {activeDevice.name} · {activeDevice.aspectLabel} ({activeDevice.resolution})
              </span>
              <span>{activeDevice.cutoutType}</span>
            </div>

            {/* Simulated Android Landscape Frame */}
            <div className="relative w-full aspect-[20/9] bg-[#08090C] border-2 border-[#2B313D] overflow-hidden select-none">
              <img
                src="/assets/aistudio/1795849253846_3cb96794.jpg"
                alt="Landscape Android viewport framing preview"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#08090C]/90 via-[#08090C]/25 to-[#08090C]/60" />

              {/* Left Camera Punch-Hole Indicator (on 20:9 / 19.5:9 phones) */}
              {activeDevice.id !== 'tablet-16-9' && (
                <div
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#050607] border border-[#3B4250]"
                  title="Front camera punch-hole cutout"
                />
              )}

              {/* Safe Area Guide Boundary */}
              <div
                className="absolute inset-y-3 border border-dashed border-[#D99B43]/45 pointer-events-none"
                style={{
                  left: `${controls.safeAreaInsetPx}px`,
                  right: `${controls.safeAreaInsetPx}px`,
                }}
              />

              {/* Left Analog Thumbstick Interactive Tester */}
              <div
                className="absolute bottom-5 flex flex-col items-center gap-1.5"
                style={{ left: `${controls.safeAreaInsetPx + 14}px` }}
              >
                <div
                  role="application"
                  aria-label="Test virtual analog thumbstick deadzone"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    handlePreviewStickPointer(e);
                  }}
                  onPointerMove={(e) => {
                    if (e.buttons === 1) handlePreviewStickPointer(e);
                  }}
                  className="relative w-24 h-24 rounded-full bg-[#0A0C10]/75 border border-[#495264] cursor-crosshair flex items-center justify-center"
                >
                  {/* Visual Deadzone Inner Ring */}
                  <div
                    className="rounded-full border border-[#D99B43]/70 bg-[#D99B43]/10 pointer-events-none"
                    style={{
                      width: `${Math.round(controls.deadzone * 100)}%`,
                      height: `${Math.round(controls.deadzone * 100)}%`,
                    }}
                  />
                  {/* Analog Knob */}
                  <div
                    className="absolute w-7 h-7 rounded-full bg-[#D99B43] border border-[#090A0C] pointer-events-none"
                    style={{
                      transform: `translate(${simStick.rawX * 34}px, ${simStick.rawY * 34}px)`,
                    }}
                  />
                </div>
                <span className="font-mono text-[10px] text-[#C4C8D0] tabular-nums">
                  Out ({deadzonedStick.x.toFixed(2)}, {deadzonedStick.y.toFixed(2)})
                </span>
              </div>

              {/* Right Look Zone Label & Tactile Action Cluster */}
              <div
                className="absolute bottom-5 flex items-end gap-3"
                style={{ right: `${controls.safeAreaInsetPx + 14}px` }}
              >
                <div className="hidden sm:flex flex-col items-end text-[10px] font-mono text-[#B3B8C2] pb-2">
                  <span>Right-Half Touch Look</span>
                  <span className="text-[#D99B43] tabular-nums">
                    {controls.lookSensitivity.toFixed(2)}x Sens
                  </span>
                </div>
                <div
                  className="grid grid-cols-2 gap-2 origin-bottom-right"
                  style={{ transform: `scale(${controls.buttonScale})` }}
                >
                  {['Light', 'Scan', 'Crouch', 'Radio'].map((btnLabel) => (
                    <div
                      key={btnLabel}
                      className="w-11 h-11 flex items-center justify-center bg-[#0B0D11]/85 border border-[#495264] text-[10px] font-mono text-[#E6E4DF]"
                    >
                      {btnLabel}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AA1AC]">
              <span>
                Drag the left analog stick in the frame above to verify deadzone rejection and curve scaling.
              </span>
              <span className="font-mono text-[#D99B43] tabular-nums">
                Magnitude: {deadzonedStick.magnitude.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Control Calibration Sliders */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-5">
            <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
              Input Ergonomics Parameters
            </h3>

            <div className="space-y-4 text-xs">
              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Radial Thumbstick Deadzone</span>
                  <span className="text-[#D99B43]">{Math.round(controls.deadzone * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.35}
                  step={0.01}
                  value={controls.deadzone}
                  onChange={(e) => onUpdateControls({ deadzone: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Right-Thumb Look Sensitivity</span>
                  <span className="text-[#D99B43]">{controls.lookSensitivity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.4}
                  step={0.05}
                  value={controls.lookSensitivity}
                  onChange={(e) => onUpdateControls({ lookSensitivity: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Movement Curve Exponent</span>
                  <span className="text-[#E6E4DF]">{controls.moveCurveExponent.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={2.2}
                  step={0.05}
                  value={controls.moveCurveExponent}
                  onChange={(e) => onUpdateControls({ moveCurveExponent: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Safe-Area Horizontal Inset</span>
                  <span className="text-[#E6E4DF]">{controls.safeAreaInsetPx} px</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={48}
                  step={2}
                  value={controls.safeAreaInsetPx}
                  onChange={(e) => onUpdateControls({ safeAreaInsetPx: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="text-[#B3B8C2]">Action Cluster Scale</span>
                  <span className="text-[#E6E4DF]">{Math.round(controls.buttonScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.2}
                  step={0.05}
                  value={controls.buttonScale}
                  onChange={(e) => onUpdateControls({ buttonScale: Number(e.target.value) })}
                  className="w-full accent-[#D99B43] cursor-pointer"
                />
              </label>

              <div className="pt-3 border-t border-[#1E222B] space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[#C4C8D0]">Invert Look Pitch (Y-Axis)</span>
                  <input
                    type="checkbox"
                    checked={controls.invertLookY}
                    onChange={(e) => onUpdateControls({ invertLookY: e.target.checked })}
                    className="w-4 h-4 accent-[#D99B43] cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[#C4C8D0]">Enable Dual-Thumb HUD by default in 3D</span>
                  <input
                    type="checkbox"
                    checked={controls.autoTouchIn3D}
                    onChange={(e) => onUpdateControls({ autoTouchIn3D: e.target.checked })}
                    className="w-4 h-4 accent-[#D99B43] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 02: RENDERING TIER & URP CONFIGURATION                       */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              02. Mobile URP Rendering Configuration
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Tune render scale, flashlight shadow budgets, ASTC compression, and frame caps. Generates ready-to-paste Unity URP C# profile code.
            </p>
          </div>

          <div
            className="inline-flex bg-[#12151C] border border-[#232833] p-1"
            role="group"
            aria-label="Rendering tier presets"
          >
            {QUALITY_TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => applyTierPreset(tier.id)}
                className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  renderSettings.activeTier === tier.id
                    ? 'bg-[#D99B43] text-[#090A0C]'
                    : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-4 text-xs">
            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Dynamic Render Scale</span>
                <span className="text-[#D99B43]">{Math.round(renderSettings.renderScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.55}
                max={1.0}
                step={0.05}
                value={renderSettings.renderScale}
                onChange={(e) => onUpdateRender({ renderScale: Number(e.target.value) })}
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 font-mono">
              <label className="space-y-1">
                <span className="text-[#8E95A1] block">Shadow Map</span>
                <select
                  value={renderSettings.shadowResolution}
                  onChange={(e) =>
                    onUpdateRender({
                      shadowResolution: Number(e.target.value) as 512 | 1024 | 2048,
                    })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value={512}>512px (Low)</option>
                  <option value={1024}>1024px (Mid/High)</option>
                  <option value={2048}>2048px (Ultra)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#8E95A1] block">Target FPS Cap</span>
                <select
                  value={renderSettings.targetFps}
                  onChange={(e) =>
                    onUpdateRender({ targetFps: Number(e.target.value) as 30 | 45 | 60 })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value={30}>30 FPS (Battery)</option>
                  <option value={45}>45 FPS (Moto G62)</option>
                  <option value={60}>60 FPS (High-End)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#8E95A1] block">MSAA Samples</span>
                <select
                  value={renderSettings.msaaSamples}
                  onChange={(e) =>
                    onUpdateRender({ msaaSamples: Number(e.target.value) as 0 | 2 | 4 })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value={0}>Disabled (Fastest)</option>
                  <option value={2}>2x MSAA</option>
                  <option value={4}>4x MSAA</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[#8E95A1] block">ASTC Texture Block</span>
                <select
                  value={renderSettings.astcBlockSize}
                  onChange={(e) =>
                    onUpdateRender({
                      astcBlockSize: e.target.value as P01RenderSettings['astcBlockSize'],
                    })
                  }
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                >
                  <option value="ASTC 8x8">ASTC 8x8 (Smallest)</option>
                  <option value="ASTC 6x6">ASTC 6x6 (Balanced)</option>
                  <option value="ASTC 4x4">ASTC 4x4 (Crisp)</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 font-mono">
              <span className="text-[#8E95A1] block">Android Graphics API Order</span>
              <select
                value={renderSettings.graphicsApi}
                onChange={(e) =>
                  onUpdateRender({
                    graphicsApi: e.target.value as P01RenderSettings['graphicsApi'],
                  })
                }
                className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
              >
                <option value="Vulkan + GLES3.2 Fallback">Vulkan + GLES 3.2 Fallback</option>
                <option value="GLES 3.2 Only">GLES 3.2 Only</option>
                <option value="Vulkan Strict">Vulkan Strict</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-[#B3B8C2]">Flashlight Shadow Distance</span>
                <span className="text-[#E6E4DF]">{renderSettings.shadowDistanceMeters} m</span>
              </div>
              <input
                type="range"
                min={10}
                max={30}
                step={2}
                value={renderSettings.shadowDistanceMeters}
                onChange={(e) =>
                  onUpdateRender({ shadowDistanceMeters: Number(e.target.value) })
                }
                className="w-full accent-[#D99B43] cursor-pointer"
              />
            </label>
          </div>

          <div className="lg:col-span-7 bg-[#0C0F14] border border-[#222732] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3 border-b border-[#1E222B]">
              <span className="font-mono text-xs text-[#D99B43]">
                ActiveAndroidRenderProfile.cs
              </span>
              <button
                type="button"
                onClick={() => copyText('render-cs', generatedRenderCs)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#151922] border border-[#2A303C] text-[#D6D3CD] hover:border-[#D99B43] cursor-pointer"
              >
                {copiedId === 'render-cs' ? (
                  <Check className="w-3 h-3 text-[#6AB882]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedId === 'render-cs' ? 'Copied' : 'Copy C#'}
              </button>
            </div>
            <pre
              className="p-5 text-xs font-mono text-[#CFD4DC] overflow-x-auto leading-relaxed flex-1"
              data-testid="generated-render-cs"
            >
              {generatedRenderCs}
            </pre>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* SECTION 03: REPOSITORY BLUEPRINT & AUTOMATED APK BUILD PIPELINE      */}
      {/* ==================================================================== */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            03. Repository Layout &amp; Automated ARM64 APK Pipeline
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Monorepo structure with Git LFS asset rules, deterministic Android build validation, and ready-to-commit CI workflows.
          </p>
        </div>

        {/* APK Pipeline Gate Validator */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
              Android Release Manifest Settings
            </h3>

            <div className="space-y-3 text-xs font-mono">
              <label className="block space-y-1">
                <span className="text-[#8E95A1]">Application ID (Reverse-DNS)</span>
                <input
                  type="text"
                  value={pipeline.applicationId}
                  onChange={(e) => onUpdatePipeline({ applicationId: e.target.value })}
                  className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] focus:outline-none focus:border-[#D99B43]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[#8E95A1] block">minSdk</span>
                  <input
                    type="number"
                    min={21}
                    max={35}
                    value={pipeline.minSdk}
                    onChange={(e) => onUpdatePipeline({ minSdk: Number(e.target.value) || 26 })}
                    className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#8E95A1] block">targetSdk (&gt;=34)</span>
                  <input
                    type="number"
                    min={28}
                    max={36}
                    value={pipeline.targetSdk}
                    onChange={(e) =>
                      onUpdatePipeline({ targetSdk: Number(e.target.value) || 34 })
                    }
                    className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                  />
                </label>
              </div>

              <div className="pt-2 space-y-2.5 font-sans">
                {(
                  [
                    { key: 'arm64Enabled', label: 'ARM64 64-bit Architecture' },
                    { key: 'il2cppEnabled', label: 'IL2CPP Native Scripting Backend' },
                    { key: 'landscapeLocked', label: 'Landscape Left/Right Only' },
                    { key: 'stripShaderVariants', label: 'Strip Unused URP Shader Variants' },
                    { key: 'keystoreConfigured', label: 'CI Encrypted Keystore Secrets Set' },
                  ] as const
                ).map((toggle) => (
                  <label
                    key={toggle.key}
                    className="flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-[#C4C8D0]">{toggle.label}</span>
                    <input
                      type="checkbox"
                      checked={pipeline[toggle.key]}
                      onChange={(e) => onUpdatePipeline({ [toggle.key]: e.target.checked })}
                      className="w-4 h-4 accent-[#D99B43] cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Pipeline Gate Check List */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-[#1E222B] pb-3">
              <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
                Automated Build Pre-Flight Checks
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 font-mono text-xs ${
                  pipelineValidation.ready ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                }`}
              >
                {pipelineValidation.ready ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                {pipelineValidation.passedCount}/{pipelineValidation.totalCount} Passed
              </span>
            </div>

            <div className="divide-y divide-[#1A1F28]">
              {pipelineValidation.checks.map((chk) => (
                <div key={chk.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-[#E6E4DF]">{chk.label}</div>
                    <div className="mt-0.5 text-xs text-[#9AA1AC]">{chk.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-xs shrink-0 ${
                      chk.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'
                    }`}
                  >
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Repository Tree + Starter Code Artifacts */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-4">
            <div className="flex items-center gap-2 font-display text-2xl font-semibold text-[#F4F1EB]">
              <FolderTree className="w-5 h-5 text-[#D99B43]" />
              Monorepo Structure
            </div>
            <div className="divide-y divide-[#1A1F28]">
              {REPO_BLUEPRINT.map((node) => (
                <div key={node.path} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="text-[#D99B43] font-medium">{node.path}</span>
                    {node.lfsTracked && <span className="text-[#8E95A1]">Git LFS</span>}
                  </div>
                  <p className="text-xs text-[#9AA1AC] leading-relaxed">{node.role}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#0C0F14] border border-[#222732]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#1E222B]">
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Starter pipeline files">
                {P01_CODE_ARTIFACTS.map((art) => (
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

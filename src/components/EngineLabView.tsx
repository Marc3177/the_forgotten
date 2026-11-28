import React, { useMemo } from 'react';
import { CheckCircle2, RotateCcw, ShieldAlert } from 'lucide-react';
import {
  ENGINE_BENCHMARK_SPECS,
  ENGINE_CAPABILITIES,
  type EngineId,
  type EngineMeasurement,
  QUALITY_TIERS,
} from '../data/projectData';
import {
  determineVerdict,
  evaluateEngineBenchmark,
} from '../utils/benchmarkLogic';

interface EngineLabViewProps {
  measurements: Record<EngineId, EngineMeasurement>;
  onUpdateMeasurement: (engineId: EngineId, patch: Partial<EngineMeasurement>) => void;
  onResetMeasurements: () => void;
}

export const EngineLabView: React.FC<EngineLabViewProps> = ({
  measurements,
  onUpdateMeasurement,
  onResetMeasurements,
}) => {
  const verdict = useMemo(() => determineVerdict(measurements), [measurements]);

  return (
    <div className="space-y-14 pb-20 pt-6">
      {/* Header & Governance Verdict Banner */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-5">
          <div>
            <div className="text-xs font-mono text-[#9AA1AC]">
              Moto G62 5G Reference Soak · 30-Minute Sustained Profile
            </div>
            <h1 className="mt-1 font-display text-4xl md:text-5xl font-bold text-[#F5F3EE]">
              Engine Benchmark Lab
            </h1>
          </div>
          <button
            type="button"
            onClick={onResetMeasurements}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#14171E] border border-[#2A2F3A] text-[#C4C8D0] hover:border-[#D99B43] hover:text-[#F4F1EB] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Baseline Estimates
          </button>
        </div>

        {/* Evidence Gate Verdict */}
        <div
          className="bg-[#11141A] border border-[#242A35] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
          data-testid="benchmark-verdict-banner"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-mono">
              {verdict.status === 'verified_winner' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#6AB882]" />
                  <span className="text-[#6AB882]">Verified Engine Selection Ready</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 text-[#D99B43]" />
                  <span className="text-[#D99B43]">
                    {verdict.status === 'pending_verification'
                      ? 'Evidence Required — Provisional Mode'
                      : 'Acceptance Gate Failure'}
                  </span>
                </>
              )}
            </div>
            <p className="text-sm text-[#D6D3CD] max-w-3xl leading-relaxed">{verdict.summary}</p>
          </div>

          <div className="flex items-center gap-6 font-mono tabular-nums shrink-0">
            {verdict.evaluations.map((ev) => {
              const name =
                ENGINE_BENCHMARK_SPECS.find((e) => e.id === ev.engineId)?.name ?? ev.engineId;
              return (
                <div key={ev.engineId} className="text-right">
                  <div className="text-[11px] text-[#8E95A1]">{name}</div>
                  <div
                    className={`text-xl font-semibold ${
                      verdict.winnerId === ev.engineId ? 'text-[#6AB882]' : 'text-[#F0EDE6]'
                    }`}
                  >
                    {ev.compositeScore}
                    <span className="text-xs text-[#7E8591]">/100</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Interactive Device Telemetry Cards for Unity 6 URP, Unreal 5, Godot 4 */}
      <section className="space-y-5">
        <div>
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            01. Record Moto G62 5G Measured Results
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Adjust measurements after running the 30-minute hospital corridor soak on hardware. Toggle verification once real device logs are entered.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {ENGINE_BENCHMARK_SPECS.map((eng) => {
            const m = measurements[eng.id];
            const evalRes = evaluateEngineBenchmark(m);
            return (
              <div
                key={eng.id}
                className="bg-[#101318] border border-[#222732] p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#F4F1EB]">
                        {eng.name}
                      </h3>
                      <div className="text-xs font-mono text-[#8E95A1]">{eng.pipeline}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-2xl font-semibold text-[#D99B43]">
                        {evalRes.compositeScore}
                      </div>
                      <div className="text-[11px] text-[#8E95A1]">Composite</div>
                    </div>
                  </div>

                  {/* Verified Toggle */}
                  <label className="flex items-center justify-between gap-3 border-y border-[#1E222B] py-3 text-xs cursor-pointer">
                    <span className="text-[#C4C8D0] font-medium">
                      Verified on Moto G62 5G hardware
                    </span>
                    <input
                      type="checkbox"
                      checked={m.verifiedOnDevice}
                      onChange={(e) =>
                        onUpdateMeasurement(eng.id, { verifiedOnDevice: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#D99B43] cursor-pointer"
                    />
                  </label>

                  {/* Numeric Inputs */}
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <label className="space-y-1">
                      <span className="text-[#8E95A1] block">30m FPS (&gt;=30)</span>
                      <input
                        type="number"
                        min={10}
                        max={120}
                        step={1}
                        value={m.sustainedFps30m}
                        onChange={(e) =>
                          onUpdateMeasurement(eng.id, {
                            sustainedFps30m: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#8E95A1] block">p99 Frame ms (&lt;=33.3)</span>
                      <input
                        type="number"
                        min={8}
                        max={100}
                        step={0.5}
                        value={m.p99FrameTimeMs}
                        onChange={(e) =>
                          onUpdateMeasurement(eng.id, {
                            p99FrameTimeMs: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#8E95A1] block">Peak RAM MB (&lt;=1800)</span>
                      <input
                        type="number"
                        min={200}
                        max={4000}
                        step={20}
                        value={m.peakRamMb}
                        onChange={(e) =>
                          onUpdateMeasurement(eng.id, {
                            peakRamMb: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#8E95A1] block">Thermal +°C (&lt;=12)</span>
                      <input
                        type="number"
                        min={1}
                        max={25}
                        step={0.2}
                        value={m.thermalDeltaC}
                        onChange={(e) =>
                          onUpdateMeasurement(eng.id, {
                            thermalDeltaC: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#8E95A1] block">APK Size MB (&lt;=250)</span>
                      <input
                        type="number"
                        min={20}
                        max={800}
                        step={5}
                        value={m.apkSizeMb}
                        onChange={(e) =>
                          onUpdateMeasurement(eng.id, {
                            apkSizeMb: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#8E95A1] block">Visual Quality (1-10)</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        step={0.1}
                        value={m.visualQualityScore}
                        onChange={(e) =>
                          onUpdateMeasurement(eng.id, {
                            visualQualityScore: Number(e.target.value) || 1,
                          })
                        }
                        className="w-full bg-[#0A0C10] border border-[#252B36] px-2.5 py-2 text-[#F0EDE6] tabular-nums focus:outline-none focus:border-[#D99B43]"
                      />
                    </label>
                  </div>

                  {/* Acceptance Gate Readout */}
                  <div className="space-y-1.5 pt-2 border-t border-[#1E222B]">
                    {evalRes.gates.map((g) => (
                      <div
                        key={g.gate}
                        className="flex items-center justify-between text-xs font-mono tabular-nums"
                      >
                        <span className="text-[#9AA1AC] truncate pr-2">{g.gate}</span>
                        <span className={g.passed ? 'text-[#6AB882]' : 'text-[#D65A4E]'}>
                          {g.actual} · {g.passed ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#1E222B] text-xs font-mono text-[#B3B8C2]">
                  Status: <span className="text-[#F0EDE6]">{evalRes.recommendationLabel}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Android Graphics Performance Target Matrix */}
      <section className="space-y-5">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            02. Proposed Android Performance Targets
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Engineering tier budgets across Low, Medium (Moto G62 5G baseline), High, and Ultra quality presets.
          </p>
        </div>

        <div className="overflow-x-auto border border-[#20252F] bg-[#101318]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#20252F] text-xs font-mono text-[#8E95A1]">
                <th className="py-3.5 px-5 font-medium">Preset</th>
                <th className="py-3.5 px-5 font-medium">Target FPS</th>
                <th className="py-3.5 px-5 font-medium">Texture Quality</th>
                <th className="py-3.5 px-5 font-medium">Render Scale</th>
                <th className="py-3.5 px-5 font-medium">Shadows</th>
                <th className="py-3.5 px-5 font-medium">Fog</th>
                <th className="py-3.5 px-5 font-medium">Reflections</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1E26] text-sm font-mono tabular-nums">
              {QUALITY_TIERS.map((tier) => (
                <tr key={tier.id} className="hover:bg-[#141820] transition-colors">
                  <td className="py-3.5 px-5 font-sans font-semibold text-[#F0EDE6]">
                    {tier.label}
                  </td>
                  <td className="py-3.5 px-5 text-[#D99B43]">{tier.targetFps}</td>
                  <td className="py-3.5 px-5 text-[#D6D3CD]">{tier.textureQuality}</td>
                  <td className="py-3.5 px-5 text-[#D6D3CD]">{tier.renderScaleLabel}</td>
                  <td className="py-3.5 px-5 font-sans text-[#A9AFBA]">{tier.shadows}</td>
                  <td className="py-3.5 px-5 font-sans text-[#A9AFBA]">{tier.fog}</td>
                  <td className="py-3.5 px-5 font-sans text-[#A9AFBA]">{tier.reflections}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Engine Capability Matrix */}
      <section className="space-y-5">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            03. Engine Capability Matrix
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Qualitative architecture comparison across Unity 6 URP, Unreal Engine 5, and Godot 4.
          </p>
        </div>

        <div className="overflow-x-auto border border-[#20252F] bg-[#101318]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#20252F] text-xs font-mono text-[#8E95A1]">
                <th className="py-3.5 px-5 font-medium">Capability</th>
                <th className="py-3.5 px-5 font-medium">Unity 6 URP</th>
                <th className="py-3.5 px-5 font-medium">Unreal Engine 5</th>
                <th className="py-3.5 px-5 font-medium">Godot 4</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1E26] text-sm">
              {ENGINE_CAPABILITIES.map((row) => (
                <tr key={row.capability} className="hover:bg-[#141820] transition-colors">
                  <td className="py-3.5 px-5 font-medium text-[#E6E4DF]">{row.capability}</td>
                  <td className="py-3.5 px-5 text-[#D6D3CD]">{row.unity}</td>
                  <td className="py-3.5 px-5 text-[#A9AFBA]">{row.unreal}</td>
                  <td className="py-3.5 px-5 text-[#A9AFBA]">{row.godot}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

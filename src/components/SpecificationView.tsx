import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Play } from 'lucide-react';
import {
  ENGINE_BENCHMARK_SPECS,
  type EngineId,
  type EngineMeasurement,
  P00_BENCHMARK_REQUIREMENTS,
  PROJECT_SPECS,
} from '../data/projectData';
import {
  buildMasterP00SpecificationMarkdown,
  determineVerdict,
} from '../utils/benchmarkLogic';

interface SpecificationViewProps {
  measurements: Record<EngineId, EngineMeasurement>;
  onLaunch3D: () => void;
  onNavigateTab: (tab: 'spec' | 'lab' | 'locations' | 'architecture') => void;
}

export const SpecificationView: React.FC<SpecificationViewProps> = ({
  measurements,
  onLaunch3D,
  onNavigateTab,
}) => {
  const [selectedEngine, setSelectedEngine] = useState<EngineId>('unity');
  const [copiedSpec, setCopiedSpec] = useState(false);

  const verdict = useMemo(() => determineVerdict(measurements), [measurements]);
  const masterMarkdown = useMemo(
    () => buildMasterP00SpecificationMarkdown(measurements),
    [measurements],
  );
  const activeEngineSpec =
    ENGINE_BENCHMARK_SPECS.find((e) => e.id === selectedEngine) ?? ENGINE_BENCHMARK_SPECS[0];

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(masterMarkdown);
      setCopiedSpec(true);
      window.setTimeout(() => setCopiedSpec(false), 2400);
    } catch {
      setCopiedSpec(true);
      window.setTimeout(() => setCopiedSpec(false), 2400);
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([masterMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'THE_FORGOTTEN_P00_Engine_Evaluation_Specification.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-16 pb-20">
      {/* Hero Section: Two-Column Balanced Architectural Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch pt-6">
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9AA1AC] font-mono">
              <span>Phase P00 Deliverable</span>
              <span aria-hidden="true">·</span>
              <span>Android Landscape Co-op</span>
              <span aria-hidden="true">·</span>
              <span>Moto G62 5G Reference</span>
            </div>

            <h1 className="font-display text-5xl md:text-6xl font-bold tracking-tight text-[#F5F3EE] leading-[1.03]">
              The Forgotten — P00 Engine Evaluation Specification
            </h1>

            <p className="text-base text-[#B8BDC7] leading-relaxed max-w-xl">
              An authoritative engineering mandate for evaluating Unity 6 URP, Unreal Engine 5, and Godot 4 inside an identical 30-metre abandoned hospital corridor before committing production code.
            </p>
          </div>

          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onLaunch3D}
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Launch 3D Corridor
              </button>
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium bg-[#14171E] border border-[#2A2F3A] text-[#E6E4DF] hover:border-[#D99B43] transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedSpec ? <Check className="w-4 h-4 text-[#6AB882]" /> : <Copy className="w-4 h-4" />}
                {copiedSpec ? 'Copied Spec' : 'Copy Spec'}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium bg-[#14171E] border border-[#2A2F3A] text-[#C4C8D0] hover:text-[#F5F3EE] hover:border-[#555E6E] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download .md
              </button>
            </div>

            <p className="text-xs text-[#9AA1AC] border-t border-[#1D2129] pt-4 leading-relaxed">
              <strong className="text-[#E6E4DF] font-medium">Current Verdict:</strong> {verdict.summary}
            </p>
          </div>
        </div>

        {/* Hero Visual Anchor: User-Attached Abandoned Asylum Corridor Reference */}
        <div className="lg:col-span-6 relative min-h-[320px] lg:min-h-[400px] border border-[#232832] bg-[#111419] overflow-hidden">
          <img
            src="/assets/aistudio/1795849253846_3cb96794.jpg"
            alt="Abandoned Asylum 30-metre corridor lighting and peeling plaster visual reference"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090A0C] via-[#090A0C]/35 to-transparent" />
          <div className="absolute bottom-0 inset-x-0 p-6 flex items-end justify-between gap-4">
            <div>
              <div className="text-xs font-mono text-[#D99B43]">
                Reference Target · Abandoned Asylum Wing
              </div>
              <div className="mt-1 font-display text-2xl font-semibold text-[#F5F3EE]">
                30m Corridor + 3 Furnished Rooms
              </div>
            </div>
            <button
              type="button"
              onClick={onLaunch3D}
              className="px-3.5 py-2 text-xs font-semibold bg-[#0B0D10]/90 border border-[#D99B43] text-[#F5EFE4] hover:bg-[#D99B43] hover:text-[#090A0C] transition-colors whitespace-nowrap cursor-pointer"
            >
              Walk in 3D
            </button>
          </div>
        </div>
      </section>

      {/* Full-Width Quantitative Target Strip (Claim-to-Proof Adjacency) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#1F242D] border border-[#1F242D]">
        <div className="bg-[#0E1015] p-5">
          <div className="text-xs text-[#8E95A1]">Reference Handset</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB]">
            Moto G62 5G
          </div>
          <div className="mt-1 text-xs text-[#9AA1AC] font-mono">Snapdragon 695 · 30m soak</div>
        </div>
        <div className="bg-[#0E1015] p-5">
          <div className="text-xs text-[#8E95A1]">Sustained Medium Floor</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#D99B43] tabular-nums">
            30–45 FPS
          </div>
          <div className="mt-1 text-xs text-[#9AA1AC] font-mono tabular-nums">p99 frame &lt;= 33.3 ms</div>
        </div>
        <div className="bg-[#0E1015] p-5">
          <div className="text-xs text-[#8E95A1]">Memory &amp; Thermal Cap</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB] tabular-nums">
            1.8 GB / +12°C
          </div>
          <div className="mt-1 text-xs text-[#9AA1AC] font-mono tabular-nums">APK base &lt;= 250 MB</div>
        </div>
        <div className="bg-[#0E1015] p-5">
          <div className="text-xs text-[#8E95A1]">Shortlisted Engines</div>
          <div className="mt-1.5 font-display text-2xl font-semibold text-[#F4F1EB]">
            Unity · UE5 · Godot
          </div>
          <div className="mt-1 text-xs text-[#9AA1AC] font-mono">Identical scene parity</div>
        </div>
      </section>

      {/* Section 01: Mandatory P00 Test Environment Checklist */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              01. Canonical P00 Benchmark Environment
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Every shortlisted engine must implement these exact six elements at identical resolution before scoring.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('lab')}
            className="text-sm font-medium text-[#D99B43] hover:text-[#E9B568] transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Engine Benchmark Lab →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {P00_BENCHMARK_REQUIREMENTS.map((req, idx) => (
            <div key={req.id} className="bg-[#101318] border border-[#20252F] p-5 space-y-2.5">
              <div className="font-mono text-xs text-[#8E95A1] tabular-nums">
                Requirement 0{idx + 1}
              </div>
              <h3 className="font-display text-xl font-semibold text-[#F0EDE6]">{req.title}</h3>
              <p className="text-sm text-[#A9AFBA] leading-relaxed">{req.spec}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 02: Engine-Specific Master Instructions */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              02. Master Engine Build Instructions
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Select an engine to review its rendering configuration, Android packaging rules, and scene parity checklist.
            </p>
          </div>

          <div
            className="inline-flex bg-[#12151C] border border-[#232833] p-1"
            role="tablist"
            aria-label="Shortlisted game engines"
          >
            {ENGINE_BENCHMARK_SPECS.map((eng) => (
              <button
                key={eng.id}
                type="button"
                role="tab"
                aria-selected={selectedEngine === eng.id}
                onClick={() => setSelectedEngine(eng.id)}
                className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  selectedEngine === eng.id
                    ? 'bg-[#D99B43] text-[#090A0C]'
                    : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                {eng.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-[#101318] border border-[#20252F] p-6 space-y-5">
            <div>
              <div className="text-xs font-mono text-[#D99B43]">{activeEngineSpec.provisionalRank}</div>
              <h3 className="mt-1 font-display text-3xl font-semibold text-[#F4F1EB]">
                {activeEngineSpec.name}
              </h3>
              <div className="mt-1 text-xs text-[#9AA1AC] font-mono">
                {activeEngineSpec.pipeline} · {activeEngineSpec.language}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#E6E4DF]">Key Strengths</h4>
              <ul className="space-y-2 text-sm text-[#A9AFBA]">
                {activeEngineSpec.strengths.map((s) => (
                  <li key={s} className="leading-relaxed">
                    — {s}
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 border-t border-[#1E222B] pt-4">
              <h4 className="text-xs font-semibold text-[#D99B43]">Benchmark Risks to Validate</h4>
              <ul className="space-y-2 text-sm text-[#A9AFBA]">
                {activeEngineSpec.risks.map((r) => (
                  <li key={r} className="leading-relaxed">
                    — {r}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#101318] border border-[#20252F] p-6 space-y-6">
            <div>
              <h4 className="font-display text-xl font-semibold text-[#F4F1EB]">
                Android Packaging &amp; Rendering Checklist
              </h4>
              <ol className="mt-3 space-y-2.5 text-sm text-[#C4C8D0]">
                {activeEngineSpec.buildChecklist.map((item, idx) => (
                  <li key={item} className="flex gap-3 leading-relaxed">
                    <span className="font-mono text-xs text-[#D99B43] pt-0.5 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="border-t border-[#1E222B] pt-5">
              <h4 className="font-display text-xl font-semibold text-[#F4F1EB]">
                Scene Parity Implementation Steps
              </h4>
              <ol className="mt-3 space-y-2.5 text-sm text-[#C4C8D0]">
                {activeEngineSpec.sceneSetupInstructions.map((step, idx) => (
                  <li key={step} className="flex gap-3 leading-relaxed">
                    <span className="font-mono text-xs text-[#8E95A1] pt-0.5 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Section 03: Baseline Project Specification Table */}
      <section className="space-y-5">
        <div className="border-b border-[#1E222B] pb-4">
          <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
            03. Project Baseline Requirements
          </h2>
          <p className="mt-1 text-sm text-[#9AA1AC]">
            Proposed starting engineering contract for The Forgotten prior to P01 lock-in.
          </p>
        </div>

        <div className="overflow-x-auto border border-[#20252F] bg-[#101318]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#20252F] text-xs font-mono text-[#8E95A1]">
                <th className="py-3.5 px-5 font-medium">Category</th>
                <th className="py-3.5 px-5 font-medium">Specification</th>
                <th className="py-3.5 px-5 font-medium">Engineering Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1E26] text-sm">
              {PROJECT_SPECS.map((row) => (
                <tr key={row.category} className="hover:bg-[#141820] transition-colors">
                  <td className="py-3.5 px-5 font-medium text-[#E6E4DF] whitespace-nowrap">
                    {row.category}
                  </td>
                  <td className="py-3.5 px-5 text-[#D6D3CD]">{row.specification}</td>
                  <td className="py-3.5 px-5 text-[#9AA1AC]">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

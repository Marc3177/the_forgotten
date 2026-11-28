import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import {
  DATABASE_TABLES,
  ROADMAP_PHASES,
  TECH_STACK,
  type DatabaseTableSpec,
} from '../data/projectData';

interface ArchitectureRoadmapViewProps {
  completedMilestones: Record<string, boolean>;
  onToggleMilestone: (key: string) => void;
}

export const ArchitectureRoadmapView: React.FC<ArchitectureRoadmapViewProps> = ({
  completedMilestones,
  onToggleMilestone,
}) => {
  const [tableDomain, setTableDomain] = useState<'All' | DatabaseTableSpec['domain']>('All');
  const [tableQuery, setTableQuery] = useState('');
  const [selectedTableName, setSelectedTableName] = useState<string>(DATABASE_TABLES[0].name);
  const [selectedPhaseCode, setSelectedPhaseCode] = useState<string>(ROADMAP_PHASES[0].code);

  const filteredTables = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    return DATABASE_TABLES.filter((t) => {
      if (tableDomain !== 'All' && t.domain !== tableDomain) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.purpose.toLowerCase().includes(q) ||
        t.columns.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [tableDomain, tableQuery]);

  const activeTable =
    DATABASE_TABLES.find((t) => t.name === selectedTableName) ?? DATABASE_TABLES[0];
  const activePhase =
    ROADMAP_PHASES.find((p) => p.code === selectedPhaseCode) ?? ROADMAP_PHASES[0];

  const totalDeliverables = useMemo(
    () => ROADMAP_PHASES.reduce((sum, p) => sum + p.deliverables.length, 0),
    [],
  );
  const completedCount = useMemo(
    () => Object.values(completedMilestones).filter(Boolean).length,
    [completedMilestones],
  );

  return (
    <div className="space-y-16 pb-20 pt-6">
      {/* Section 01: Self-Hostable Authoritative Architecture Diagram */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-5">
          <div className="text-xs font-mono text-[#9AA1AC]">
            Self-Hostable Ubuntu Docker Stack · Zero Direct Client Database Access
          </div>
          <h1 className="mt-1 font-display text-4xl md:text-5xl font-bold text-[#F5F3EE]">
            Backend Architecture, Database &amp; Roadmap
          </h1>
          <p className="mt-2 text-sm text-[#A9AFBA] max-w-2xl leading-relaxed">
            Authoritative dedicated servers own monster perception, player damage, clues, and mission payouts while voice traffic remains isolated on LiveKit / WebRTC.
          </p>
        </div>

        {/* Clean Structural Architecture Topology */}
        <div className="bg-[#101318] border border-[#20252F] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-semibold text-[#F4F1EB]">
              01. Authoritative Multiplayer Topology
            </h2>
            <span className="text-xs font-mono text-[#8E95A1]">
              Ubuntu Linux Host · Docker + Nginx + Prometheus/Grafana
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
            <div className="bg-[#0B0D11] border border-[#232834] p-4 space-y-2">
              <div className="font-mono text-xs text-[#D99B43]">Tier 1 · Edge Clients</div>
              <div className="font-display text-xl font-semibold text-[#F0EDE6]">
                Android Landscape (1–4)
              </div>
              <p className="text-xs text-[#9AA1AC] leading-relaxed">
                Renders PBR world and submits validated movement, flashlight, and interaction inputs. Never queries PostgreSQL directly.
              </p>
            </div>

            <div className="bg-[#0B0D11] border border-[#232834] p-4 space-y-2">
              <div className="font-mono text-xs text-[#D99B43]">Tier 2 · Ingress &amp; Voice</div>
              <div className="font-display text-xl font-semibold text-[#F0EDE6]">
                Nginx TLS + LiveKit
              </div>
              <p className="text-xs text-[#9AA1AC] leading-relaxed">
                Nginx routes HTTPS API requests with rate limiting. LiveKit WebRTC handles spatial proximity voice and walkie-talkies independently.
              </p>
            </div>

            <div className="bg-[#0B0D11] border border-[#232834] p-4 space-y-2">
              <div className="font-mono text-xs text-[#D99B43]">Tier 3 · Authority Plane</div>
              <div className="font-display text-xl font-semibold text-[#F0EDE6]">
                ASP.NET Core + Linux Server
              </div>
              <p className="text-xs text-[#9AA1AC] leading-relaxed">
                Headless match servers simulate monster AI &amp; damage over UDP. ASP.NET Core Identity &amp; API share C# validation contracts.
              </p>
            </div>

            <div className="bg-[#0B0D11] border border-[#232834] p-4 space-y-2">
              <div className="font-mono text-xs text-[#D99B43]">Tier 4 · Persistence</div>
              <div className="font-display text-xl font-semibold text-[#F0EDE6]">
                PostgreSQL + Redis
              </div>
              <p className="text-xs text-[#9AA1AC] leading-relaxed">
                Redis powers fast matchmaking queues and party presence. PostgreSQL enforces 16-table ACID progression and anti-duplication ledgers.
              </p>
            </div>
          </div>

          {/* Complete Technology Stack Grid */}
          <div className="overflow-x-auto border border-[#1E222B]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E222B] bg-[#0C0E13] text-xs font-mono text-[#8E95A1]">
                  <th className="py-3 px-4 font-medium">Component</th>
                  <th className="py-3 px-4 font-medium">Recommended Technology</th>
                  <th className="py-3 px-4 font-medium">Layer</th>
                  <th className="py-3 px-4 font-medium">Architectural Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#181C24] text-xs">
                {TECH_STACK.map((item) => (
                  <tr key={item.component} className="hover:bg-[#141820] transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[#E6E4DF] whitespace-nowrap">
                      {item.component}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#D99B43] whitespace-nowrap">
                      {item.technology}
                    </td>
                    <td className="py-2.5 px-4 text-[#9AA1AC] whitespace-nowrap">{item.layer}</td>
                    <td className="py-2.5 px-4 text-[#A9AFBA]">{item.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 02: 16-Table PostgreSQL Database Schema Explorer */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              02. PostgreSQL Schema ({DATABASE_TABLES.length} Core Tables)
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Versioned migrations, automated backups, reward-duplication prevention, and strict account recovery safeguards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8E95A1] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={tableQuery}
                onChange={(e) => setTableQuery(e.target.value)}
                placeholder="Search tables or columns..."
                aria-label="Search database tables"
                className="pl-8 pr-3 py-2 text-xs bg-[#101318] border border-[#242A35] text-[#E6E4DF] placeholder:text-[#6E7582] focus:outline-none focus:border-[#D99B43] w-56"
              />
            </div>

            <div className="inline-flex bg-[#12151C] border border-[#232833] p-1">
              {(['All', 'Identity', 'Social', 'Match', 'Economy', 'Governance'] as const).map(
                (dom) => (
                  <button
                    key={dom}
                    type="button"
                    onClick={() => setTableDomain(dom)}
                    className={`px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      tableDomain === dom
                        ? 'bg-[#D99B43] text-[#090A0C]'
                        : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                    }`}
                  >
                    {dom}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Table List */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredTables.length === 0 ? (
              <div className="sm:col-span-2 bg-[#101318] border border-[#20252F] p-8 text-center text-sm text-[#8E95A1]">
                No database tables match &ldquo;{tableQuery}&rdquo;.
              </div>
            ) : (
              filteredTables.map((table) => {
                const isSelected = table.name === activeTable.name;
                return (
                  <button
                    key={table.name}
                    type="button"
                    onClick={() => setSelectedTableName(table.name)}
                    className={`text-left p-4 bg-[#101318] border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#D99B43]'
                        : 'border-[#20252F] hover:border-[#464E5D]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-[#F0EDE6]">
                        {table.name}
                      </span>
                      <span className="text-[11px] font-mono text-[#8E95A1]">{table.domain}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#9AA1AC] line-clamp-2 leading-relaxed">
                      {table.purpose}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          {/* Selected Table Inspector */}
          <div className="lg:col-span-5 bg-[#101318] border border-[#222732] p-6 space-y-5">
            <div>
              <div className="text-xs font-mono text-[#D99B43]">
                {activeTable.domain} Domain · PK: {activeTable.primaryKey}
              </div>
              <h3 className="mt-1 font-mono text-2xl font-semibold text-[#F4F1EB]">
                {activeTable.name}
              </h3>
              <p className="mt-2 text-sm text-[#A9AFBA] leading-relaxed">{activeTable.purpose}</p>
            </div>

            <div className="border-t border-[#1E222B] pt-4">
              <div className="text-xs font-mono text-[#8E95A1]">Schema Columns</div>
              <div className="mt-2.5 space-y-1.5 font-mono text-xs">
                {activeTable.columns.map((col, idx) => (
                  <div
                    key={col}
                    className="flex items-center justify-between py-1.5 px-2.5 bg-[#0B0D11] border border-[#1B2029]"
                  >
                    <span className="text-[#E6E4DF]">{col}</span>
                    <span className="text-[#78808D]">{idx === 0 ? 'KEY' : 'COLUMN'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-[#1E222B] pt-4">
              <div className="text-xs font-mono text-[#D99B43]">Transaction &amp; Security Rule</div>
              <p className="mt-1 text-sm text-[#C4C8D0] leading-relaxed">
                {activeTable.integrityRule}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 03: P00–P11 Development Roadmap & Milestone Tracker */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              03. Development Roadmap (P00–P11)
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Inspect each milestone exit gate and check off deliverables as production advances.
            </p>
          </div>
          <div className="font-mono text-xs text-[#D99B43] tabular-nums">
            {completedCount} / {totalDeliverables} Deliverables Checked
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Phase Selector Rail */}
          <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
            {ROADMAP_PHASES.map((phase) => {
              const isSelected = phase.code === activePhase.code;
              const doneInPhase = phase.deliverables.filter(
                (_, i) => completedMilestones[`${phase.code}-${i}`],
              ).length;
              return (
                <button
                  key={phase.code}
                  type="button"
                  onClick={() => setSelectedPhaseCode(phase.code)}
                  className={`text-left p-3.5 bg-[#101318] border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#D99B43]'
                      : 'border-[#20252F] hover:border-[#464E5D]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className={isSelected ? 'text-[#D99B43] font-semibold' : 'text-[#9AA1AC]'}>
                      {phase.code}
                    </span>
                    <span className="text-[#78808D]">
                      {doneInPhase}/{phase.deliverables.length}
                    </span>
                  </div>
                  <div className="mt-1 font-display text-lg font-semibold text-[#F0EDE6] leading-tight">
                    {phase.title}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Phase Detail & Checklist */}
          <div className="lg:col-span-7 bg-[#101318] border border-[#222732] p-6 space-y-5">
            <div>
              <div className="font-mono text-xs text-[#D99B43]">
                {activePhase.code} · {activePhase.status}
              </div>
              <h3 className="mt-1 font-display text-3xl font-semibold text-[#F4F1EB]">
                {activePhase.title}
              </h3>
              <p className="mt-2 text-sm text-[#B8BDC7] leading-relaxed">{activePhase.summary}</p>
            </div>

            <div className="border-t border-[#1E222B] pt-4 space-y-2.5">
              <div className="text-xs font-mono text-[#8E95A1]">Phase Deliverables</div>
              {activePhase.deliverables.map((deliv, idx) => {
                const key = `${activePhase.code}-${idx}`;
                const checked = Boolean(completedMilestones[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onToggleMilestone(key)}
                    aria-pressed={checked}
                    className="w-full text-left flex items-start gap-3 p-3 bg-[#0B0D11] border border-[#1E232D] hover:border-[#3A4150] transition-colors cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 shrink-0 flex items-center justify-center border ${
                        checked
                          ? 'bg-[#D99B43] border-[#D99B43] text-[#090A0C]'
                          : 'border-[#3E4554] bg-transparent'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <span
                      className={`text-sm leading-relaxed ${
                        checked ? 'text-[#8E95A1] line-through' : 'text-[#E6E4DF]'
                      }`}
                    >
                      {deliv}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[#1E222B] pt-4">
              <div className="text-xs font-mono text-[#D99B43]">Mandatory Exit Gate</div>
              <p className="mt-1 text-sm text-[#D6D3CD] leading-relaxed">{activePhase.exitGate}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

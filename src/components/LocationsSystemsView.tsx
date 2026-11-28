import React, { useState } from 'react';
import { Play } from 'lucide-react';
import {
  GAMEPLAY_SYSTEMS,
  LOCATIONS,
  type GameplaySystem,
} from '../data/projectData';

interface LocationsSystemsViewProps {
  onLaunch3D: () => void;
}

export const LocationsSystemsView: React.FC<LocationsSystemsViewProps> = ({
  onLaunch3D,
}) => {
  const [selectedLocationId, setSelectedLocationId] = useState<string>(LOCATIONS[0].id);
  const [systemFilter, setSystemFilter] = useState<'All' | GameplaySystem['category']>('All');

  const activeLocation =
    LOCATIONS.find((l) => l.id === selectedLocationId) ?? LOCATIONS[0];

  const filteredSystems =
    systemFilter === 'All'
      ? GAMEPLAY_SYSTEMS
      : GAMEPLAY_SYSTEMS.filter((s) => s.category === systemFilter);

  return (
    <div className="space-y-16 pb-20 pt-6">
      {/* Header */}
      <section className="space-y-6">
        <div className="border-b border-[#1E222B] pb-5">
          <div className="text-xs font-mono text-[#9AA1AC]">
            Six Contained Horror Environments · Randomized Paranormal Contracts
          </div>
          <h1 className="mt-1 font-display text-4xl md:text-5xl font-bold text-[#F5F3EE]">
            Abandoned Locations &amp; Co-op Systems
          </h1>
          <p className="mt-2 text-sm text-[#A9AFBA] max-w-2xl leading-relaxed">
            Concentrating Android GPU budgets into compact, high-detail interiors allows realistic PBR materials, baked indirect bounce light, and tense four-player soundscapes.
          </p>
        </div>

        {/* Active Location Dossier Spotlight */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-[#101318] border border-[#222732] items-stretch">
          <div className="lg:col-span-7 relative min-h-[300px] lg:min-h-[380px] bg-[#0B0D10] overflow-hidden">
            <img
              src={activeLocation.imagePath}
              alt={`${activeLocation.name} visual atmosphere reference`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090A0C]/90 via-[#090A0C]/20 to-transparent" />
            <div className="absolute bottom-5 left-6 right-6 flex items-end justify-between gap-4">
              <div>
                <div className="text-xs font-mono text-[#D99B43]">
                  {activeLocation.archetype} · {activeLocation.floorArea}
                </div>
                <h2 className="mt-1 font-display text-3xl md:text-4xl font-bold text-[#F5F3EE]">
                  {activeLocation.name}
                </h2>
              </div>
              {activeLocation.id === 'asylum' && (
                <button
                  type="button"
                  onClick={onLaunch3D}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Launch 3D Benchmark
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <p className="text-sm text-[#C4C8D0] leading-relaxed">{activeLocation.summary}</p>

              <div className="space-y-3 border-t border-[#1E222B] pt-4 text-xs">
                <div>
                  <div className="font-mono text-[#8E95A1]">Lighting Profile</div>
                  <div className="mt-0.5 text-sm text-[#E6E4DF]">{activeLocation.lightingProfile}</div>
                </div>
                <div>
                  <div className="font-mono text-[#8E95A1]">Primary Creature Hazard</div>
                  <div className="mt-0.5 text-sm text-[#E6E4DF]">{activeLocation.primaryHazard}</div>
                </div>
                <div>
                  <div className="font-mono text-[#8E95A1]">Acoustic Signature</div>
                  <div className="mt-0.5 text-sm text-[#E6E4DF]">{activeLocation.acousticSignature}</div>
                </div>
              </div>
            </div>

            <div className="border-t border-[#1E222B] pt-4">
              <div className="text-xs font-mono text-[#D99B43]">Randomized Contract Objectives</div>
              <ul className="mt-2 space-y-1.5 text-sm text-[#A9AFBA]">
                {activeLocation.objectives.map((obj) => (
                  <li key={obj}>— {obj}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* 6-Location Visual Reference Grid (All 6 User-Uploaded Images) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {LOCATIONS.map((loc) => {
            const isSelected = loc.id === activeLocation.id;
            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => setSelectedLocationId(loc.id)}
                className={`group text-left bg-[#101318] border transition-colors overflow-hidden cursor-pointer ${
                  isSelected
                    ? 'border-[#D99B43]'
                    : 'border-[#20252F] hover:border-[#464E5D]'
                }`}
              >
                <div className="relative aspect-[16/10] w-full bg-[#0A0C0F] overflow-hidden">
                  <img
                    src={loc.imagePath}
                    alt={`${loc.name} environment concept`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#090A0C]/85 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4">
                    <div className="text-[11px] font-mono text-[#C8CCD4]">{loc.archetype}</div>
                    <div className="font-display text-2xl font-semibold text-[#F5F3EE]">
                      {loc.name}
                    </div>
                  </div>
                </div>
                <div className="p-4 text-xs text-[#9AA1AC] leading-relaxed">
                  {loc.lightingProfile}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Core Co-op Gameplay Systems */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1E222B] pb-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#F4F1EB]">
              Core Gameplay &amp; Authority Systems
            </h2>
            <p className="mt-1 text-sm text-[#9AA1AC]">
              Every survival mechanic maps cleanly to dedicated-server ownership to eliminate client-side tampering.
            </p>
          </div>

          <div
            className="inline-flex bg-[#12151C] border border-[#232833] p-1"
            role="group"
            aria-label="Filter gameplay systems"
          >
            {(['All', 'Perception', 'Equipment', 'Survival', 'Multiplayer'] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSystemFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    systemFilter === cat
                      ? 'bg-[#D99B43] text-[#090A0C]'
                      : 'text-[#B3B8C2] hover:text-[#F4F1EB]'
                  }`}
                >
                  {cat}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredSystems.map((sys) => (
            <div key={sys.id} className="bg-[#101318] border border-[#20252F] p-6 space-y-3">
              <div className="text-xs font-mono text-[#8E95A1]">{sys.category}</div>
              <h3 className="font-display text-2xl font-semibold text-[#F0EDE6]">{sys.title}</h3>
              <p className="text-sm text-[#A9AFBA] leading-relaxed">{sys.summary}</p>
              <div className="pt-3 border-t border-[#1C2029] text-xs text-[#9AA1AC]">
                <span className="font-mono text-[#D99B43]">Server Authority: </span>
                {sys.serverAuthority}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

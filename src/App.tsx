import { useCallback, useEffect, useState } from 'react';
import {
  INITIAL_BENCHMARK_MEASUREMENTS,
  type EngineId,
  type EngineMeasurement,
} from './data/projectData';
import {
  INITIAL_P01_CONTROLS,
  INITIAL_P01_PIPELINE,
  INITIAL_P01_RENDER,
  type P01ApkPipelineConfig,
  type P01ControlSettings,
  type P01RenderSettings,
} from './data/p01FoundationData';
import {
  INITIAL_P02_AUDIO,
  INITIAL_P02_LIGHTING,
  type P02AudioMixConfig,
  type P02LightingConfig,
} from './data/p02VisualSliceData';
import {
  INITIAL_P03_INFRA,
  type P03InfraConfig,
} from './data/p03BackendData';
import {
  INITIAL_P04_NETCODE,
  type P04NetcodeConfig,
} from './data/p04MultiplayerData';
import {
  INITIAL_P05_AI_CONFIG,
  type P05AiConfig,
} from './data/p05AiData';
import {
  INITIAL_P06_MISSION_CONFIG,
  type P06MissionConfig,
} from './data/p06MissionData';
import {
  INITIAL_P07_SOCIAL_CONFIG,
  type P07SocialVoiceConfig,
} from './data/p07SocialData';
import {
  INITIAL_P08_CONFIG,
  type P08ProgressionConfig,
} from './data/p08ProgressionData';
import {
  INITIAL_P09_CONFIG,
  type ExpansionMapId,
  type P09ExpansionConfig,
  type SeasonalEventId,
} from './data/p09ExpansionData';
import {
  INITIAL_P10_CONFIG,
  type P10HardeningConfig,
} from './data/p10HardeningData';
import {
  INITIAL_P11_CONFIG,
  type P11ReleaseConfig,
} from './data/p11ReleaseData';
import { CorridorBenchmarkView } from './components/CorridorBenchmarkView';
import { SpecificationView } from './components/SpecificationView';
import { P01FoundationView } from './components/P01FoundationView';
import { P02VisualSliceView } from './components/P02VisualSliceView';
import { P03BackendView } from './components/P03BackendView';
import { P04MultiplayerView } from './components/P04MultiplayerView';
import { P05AiView } from './components/P05AiView';
import { P06MissionView } from './components/P06MissionView';
import { P07SocialVoiceView } from './components/P07SocialVoiceView';
import { P08ProgressionView } from './components/P08ProgressionView';
import { P09ExpansionView } from './components/P09ExpansionView';
import { P10HardeningView } from './components/P10HardeningView';
import { P11ReleaseView } from './components/P11ReleaseView';
import { EngineLabView } from './components/EngineLabView';
import { LocationsSystemsView } from './components/LocationsSystemsView';
import { ArchitectureRoadmapView } from './components/ArchitectureRoadmapView';

type HubTab = 'core' | 'backend' | 'systems' | 'liveops' | 'launch' | 'world';
type CoreSubTab = 'spec' | 'lab' | 'p01' | 'p02';
type BackendSubTab = 'p03' | 'p04';
type SystemsSubTab = 'p05' | 'p06';
type LiveOpsSubTab = 'p07' | 'p08' | 'p09';
type LaunchSubTab = 'p10' | 'p11';
type WorldSubTab = 'locations' | 'architecture';

const STORAGE_MEASUREMENTS_KEY = 'the_forgotten_p00_measurements_v1';
const STORAGE_MILESTONES_KEY = 'the_forgotten_roadmap_checks_v1';
const STORAGE_P01_KEY = 'the_forgotten_p01_foundation_v1';
const STORAGE_P02_KEY = 'the_forgotten_p02_visual_slice_v1';
const STORAGE_P03_KEY = 'the_forgotten_p03_backend_v1';
const STORAGE_P04_KEY = 'the_forgotten_p04_netcode_v1';
const STORAGE_P05_KEY = 'the_forgotten_p05_ai_v1';
const STORAGE_P06_KEY = 'the_forgotten_p06_mission_v1';
const STORAGE_P07_KEY = 'the_forgotten_p07_social_v1';
const STORAGE_P08_KEY = 'the_forgotten_p08_progression_v1';
const STORAGE_P09_KEY = 'the_forgotten_p09_expansion_v1';
const STORAGE_P10_KEY = 'the_forgotten_p10_hardening_v1';
const STORAGE_P11_KEY = 'the_forgotten_p11_release_v1';

interface StoredP01State {
  controls: P01ControlSettings;
  render: P01RenderSettings;
  pipeline: P01ApkPipelineConfig;
}

interface StoredP02State {
  lighting: P02LightingConfig;
  audio: P02AudioMixConfig;
  signOffChecks: Record<string, boolean>;
}

function loadInitialMeasurements(): Record<EngineId, EngineMeasurement> {
  try {
    const raw = localStorage.getItem(STORAGE_MEASUREMENTS_KEY);
    if (!raw) return INITIAL_BENCHMARK_MEASUREMENTS;
    const parsed = JSON.parse(raw) as Record<EngineId, EngineMeasurement>;
    if (parsed.unity && parsed.unreal && parsed.godot) return parsed;
  } catch {
    // fallback to defaults
  }
  return INITIAL_BENCHMARK_MEASUREMENTS;
}

function loadInitialMilestones(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_MILESTONES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, boolean>;
  } catch {
    return {};
  }
}

function loadInitialP01(): StoredP01State {
  try {
    const raw = localStorage.getItem(STORAGE_P01_KEY);
    if (!raw) {
      return {
        controls: INITIAL_P01_CONTROLS,
        render: INITIAL_P01_RENDER,
        pipeline: INITIAL_P01_PIPELINE,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredP01State>;
    return {
      controls: { ...INITIAL_P01_CONTROLS, ...parsed.controls },
      render: { ...INITIAL_P01_RENDER, ...parsed.render },
      pipeline: { ...INITIAL_P01_PIPELINE, ...parsed.pipeline },
    };
  } catch {
    return {
      controls: INITIAL_P01_CONTROLS,
      render: INITIAL_P01_RENDER,
      pipeline: INITIAL_P01_PIPELINE,
    };
  }
}

function loadInitialP02(): StoredP02State {
  try {
    const raw = localStorage.getItem(STORAGE_P02_KEY);
    if (!raw) {
      return {
        lighting: INITIAL_P02_LIGHTING,
        audio: INITIAL_P02_AUDIO,
        signOffChecks: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredP02State>;
    return {
      lighting: { ...INITIAL_P02_LIGHTING, ...parsed.lighting },
      audio: { ...INITIAL_P02_AUDIO, ...parsed.audio },
      signOffChecks: parsed.signOffChecks ?? {},
    };
  } catch {
    return {
      lighting: INITIAL_P02_LIGHTING,
      audio: INITIAL_P02_AUDIO,
      signOffChecks: {},
    };
  }
}

function loadInitialP03(): P03InfraConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P03_KEY);
    if (!raw) return INITIAL_P03_INFRA;
    const parsed = JSON.parse(raw) as Partial<P03InfraConfig>;
    return { ...INITIAL_P03_INFRA, ...parsed };
  } catch {
    return INITIAL_P03_INFRA;
  }
}

function loadInitialP04(): P04NetcodeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P04_KEY);
    if (!raw) return INITIAL_P04_NETCODE;
    const parsed = JSON.parse(raw) as Partial<P04NetcodeConfig>;
    return { ...INITIAL_P04_NETCODE, ...parsed };
  } catch {
    return INITIAL_P04_NETCODE;
  }
}

function loadInitialP05(): P05AiConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P05_KEY);
    if (!raw) return INITIAL_P05_AI_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P05AiConfig>;
    return { ...INITIAL_P05_AI_CONFIG, ...parsed };
  } catch {
    return INITIAL_P05_AI_CONFIG;
  }
}

function loadInitialP06(): P06MissionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P06_KEY);
    if (!raw) return INITIAL_P06_MISSION_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P06MissionConfig>;
    return { ...INITIAL_P06_MISSION_CONFIG, ...parsed };
  } catch {
    return INITIAL_P06_MISSION_CONFIG;
  }
}

function loadInitialP07(): P07SocialVoiceConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P07_KEY);
    if (!raw) return INITIAL_P07_SOCIAL_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P07SocialVoiceConfig>;
    return { ...INITIAL_P07_SOCIAL_CONFIG, ...parsed };
  } catch {
    return INITIAL_P07_SOCIAL_CONFIG;
  }
}

function loadInitialP08(): P08ProgressionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P08_KEY);
    if (!raw) return INITIAL_P08_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P08ProgressionConfig>;
    return { ...INITIAL_P08_CONFIG, ...parsed };
  } catch {
    return INITIAL_P08_CONFIG;
  }
}

function loadInitialP09(): P09ExpansionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P09_KEY);
    if (!raw) return INITIAL_P09_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P09ExpansionConfig>;
    return { ...INITIAL_P09_CONFIG, ...parsed };
  } catch {
    return INITIAL_P09_CONFIG;
  }
}

function loadInitialP10(): P10HardeningConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P10_KEY);
    if (!raw) return INITIAL_P10_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P10HardeningConfig>;
    return { ...INITIAL_P10_CONFIG, ...parsed };
  } catch {
    return INITIAL_P10_CONFIG;
  }
}

function loadInitialP11(): P11ReleaseConfig {
  try {
    const raw = localStorage.getItem(STORAGE_P11_KEY);
    if (!raw) return INITIAL_P11_CONFIG;
    const parsed = JSON.parse(raw) as Partial<P11ReleaseConfig>;
    return { ...INITIAL_P11_CONFIG, ...parsed };
  } catch {
    return INITIAL_P11_CONFIG;
  }
}

const NAV_ITEMS: { id: HubTab; label: string }[] = [
  { id: 'core', label: 'Core P00–P02' },
  { id: 'backend', label: 'Backend P03–P04' },
  { id: 'systems', label: 'Systems P05–P06' },
  { id: 'liveops', label: 'LiveOps P07–P09' },
  { id: 'launch', label: 'Launch P10–P11' },
  { id: 'world', label: 'World & Arch' },
];

export default function App() {
  const autostartParam =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [in3DMode, setIn3DMode] = useState<boolean>(autostartParam);
  const [launchTouchOn3D, setLaunchTouchOn3D] = useState<boolean>(false);
  const [directPlay3D, setDirectPlay3D] = useState<boolean>(autostartParam);
  const [coopRoomCode3D, setCoopRoomCode3D] = useState<string | null>(null);
  const [p04RoomCode, setP04RoomCode] = useState<string>('ASYLUM-01');
  const [p08Loadout, setP08Loadout] = useState<{ flashlightSkinId: string; flashlightTier: 1 | 2 | 3 }>({
    flashlightSkinId: 'casing_gunmetal',
    flashlightTier: 1,
  });
  const [p09Expansion, setP09Expansion] = useState<{
    mapId: ExpansionMapId;
    eventId: SeasonalEventId;
  }>({
    mapId: 'asylum',
    eventId: 'none',
  });
  const [activeTab, setActiveTab] = useState<HubTab>('launch');
  const [coreSubTab, setCoreSubTab] = useState<CoreSubTab>('spec');
  const [backendSubTab, setBackendSubTab] = useState<BackendSubTab>('p04');
  const [systemsSubTab, setSystemsSubTab] = useState<SystemsSubTab>('p06');
  const [liveOpsSubTab, setLiveOpsSubTab] = useState<LiveOpsSubTab>('p09');
  const [launchSubTab, setLaunchSubTab] = useState<LaunchSubTab>('p11');
  const [worldSubTab, setWorldSubTab] = useState<WorldSubTab>('locations');
  const [measurements, setMeasurements] = useState<Record<EngineId, EngineMeasurement>>(
    loadInitialMeasurements,
  );
  const [completedMilestones, setCompletedMilestones] = useState<Record<string, boolean>>(
    loadInitialMilestones,
  );
  const [p01State, setP01State] = useState<StoredP01State>(loadInitialP01);
  const [p02State, setP02State] = useState<StoredP02State>(loadInitialP02);
  const [p03Config, setP03Config] = useState<P03InfraConfig>(loadInitialP03);
  const [p04Config, setP04Config] = useState<P04NetcodeConfig>(loadInitialP04);
  const [p05Config, setP05Config] = useState<P05AiConfig>(loadInitialP05);
  const [p06Config, setP06Config] = useState<P06MissionConfig>(loadInitialP06);
  const [p07Config, setP07Config] = useState<P07SocialVoiceConfig>(loadInitialP07);
  const [p08Config, setP08Config] = useState<P08ProgressionConfig>(loadInitialP08);
  const [p09Config, setP09Config] = useState<P09ExpansionConfig>(loadInitialP09);
  const [p10Config, setP10Config] = useState<P10HardeningConfig>(loadInitialP10);
  const [p11Config, setP11Config] = useState<P11ReleaseConfig>(loadInitialP11);

  useEffect(() => {
    if (!in3DMode) {
      document.body.dataset.state = activeTab;
    }
  }, [in3DMode, activeTab]);

  const persistP01 = useCallback((next: StoredP01State) => {
    try {
      localStorage.setItem(STORAGE_P01_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistP02 = useCallback((next: StoredP02State) => {
    try {
      localStorage.setItem(STORAGE_P02_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleUpdateP01Controls = useCallback(
    (patch: Partial<P01ControlSettings>) => {
      setP01State((prev) => {
        const next = { ...prev, controls: { ...prev.controls, ...patch } };
        persistP01(next);
        return next;
      });
    },
    [persistP01],
  );

  const handleUpdateP01Render = useCallback(
    (patch: Partial<P01RenderSettings>) => {
      setP01State((prev) => {
        const next = { ...prev, render: { ...prev.render, ...patch } };
        persistP01(next);
        return next;
      });
    },
    [persistP01],
  );

  const handleUpdateP01Pipeline = useCallback(
    (patch: Partial<P01ApkPipelineConfig>) => {
      setP01State((prev) => {
        const next = { ...prev, pipeline: { ...prev.pipeline, ...patch } };
        persistP01(next);
        return next;
      });
    },
    [persistP01],
  );

  const handleResetP01 = useCallback(() => {
    const fresh: StoredP01State = {
      controls: INITIAL_P01_CONTROLS,
      render: INITIAL_P01_RENDER,
      pipeline: INITIAL_P01_PIPELINE,
    };
    setP01State(fresh);
    try {
      localStorage.removeItem(STORAGE_P01_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP02Lighting = useCallback(
    (patch: Partial<P02LightingConfig>) => {
      setP02State((prev) => {
        const next = { ...prev, lighting: { ...prev.lighting, ...patch } };
        persistP02(next);
        return next;
      });
    },
    [persistP02],
  );

  const handleUpdateP02Audio = useCallback(
    (patch: Partial<P02AudioMixConfig>) => {
      setP02State((prev) => {
        const next = { ...prev, audio: { ...prev.audio, ...patch } };
        persistP02(next);
        return next;
      });
    },
    [persistP02],
  );

  const handleToggleP02SignOff = useCallback(
    (id: string) => {
      setP02State((prev) => {
        const next = {
          ...prev,
          signOffChecks: {
            ...prev.signOffChecks,
            [id]: !prev.signOffChecks[id],
          },
        };
        persistP02(next);
        return next;
      });
    },
    [persistP02],
  );

  const handleResetP02 = useCallback(() => {
    const fresh: StoredP02State = {
      lighting: INITIAL_P02_LIGHTING,
      audio: INITIAL_P02_AUDIO,
      signOffChecks: {},
    };
    setP02State(fresh);
    try {
      localStorage.removeItem(STORAGE_P02_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP03Config = useCallback((patch: Partial<P03InfraConfig>) => {
    setP03Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P03_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP03 = useCallback(() => {
    setP03Config(INITIAL_P03_INFRA);
    try {
      localStorage.removeItem(STORAGE_P03_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP04Config = useCallback((patch: Partial<P04NetcodeConfig>) => {
    setP04Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P04_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP04 = useCallback(() => {
    setP04Config(INITIAL_P04_NETCODE);
    try {
      localStorage.removeItem(STORAGE_P04_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP05Config = useCallback((patch: Partial<P05AiConfig>) => {
    setP05Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P05_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP05 = useCallback(() => {
    setP05Config(INITIAL_P05_AI_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P05_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP06Config = useCallback((patch: Partial<P06MissionConfig>) => {
    setP06Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P06_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP06 = useCallback(() => {
    setP06Config(INITIAL_P06_MISSION_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P06_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP07Config = useCallback((patch: Partial<P07SocialVoiceConfig>) => {
    setP07Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P07_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP07 = useCallback(() => {
    setP07Config(INITIAL_P07_SOCIAL_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P07_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP08Config = useCallback((patch: Partial<P08ProgressionConfig>) => {
    setP08Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P08_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP08 = useCallback(() => {
    setP08Config(INITIAL_P08_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P08_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP09Config = useCallback((patch: Partial<P09ExpansionConfig>) => {
    setP09Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P09_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP09 = useCallback(() => {
    setP09Config(INITIAL_P09_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P09_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP10Config = useCallback((patch: Partial<P10HardeningConfig>) => {
    setP10Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P10_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP10 = useCallback(() => {
    setP10Config(INITIAL_P10_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P10_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateP11Config = useCallback((patch: Partial<P11ReleaseConfig>) => {
    setP11Config((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_P11_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleResetP11 = useCallback(() => {
    setP11Config(INITIAL_P11_CONFIG);
    try {
      localStorage.removeItem(STORAGE_P11_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleUpdateMeasurement = useCallback(
    (engineId: EngineId, patch: Partial<EngineMeasurement>) => {
      setMeasurements((prev) => {
        const next = {
          ...prev,
          [engineId]: { ...prev[engineId], ...patch },
        };
        try {
          localStorage.setItem(STORAGE_MEASUREMENTS_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    [],
  );

  const handleResetMeasurements = useCallback(() => {
    setMeasurements(INITIAL_BENCHMARK_MEASUREMENTS);
    try {
      localStorage.removeItem(STORAGE_MEASUREMENTS_KEY);
    } catch {
      // ignore
    }
  }, []);

  const handleToggleMilestone = useCallback((key: string) => {
    setCompletedMilestones((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(STORAGE_MILESTONES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const launch3D = useCallback(
    (enableTouch = false, autostartNow = false, roomCode: string | null = null) => {
      setLaunchTouchOn3D(enableTouch);
      setDirectPlay3D(autostartNow || enableTouch || Boolean(roomCode));
      setCoopRoomCode3D(roomCode);
      setIn3DMode(true);
    },
    [],
  );

  // Full-Viewport Game Shell when running the Live 3D 30m Abandoned Hospital Corridor
  if (in3DMode) {
    return (
      <CorridorBenchmarkView
        autostart={autostartParam || directPlay3D}
        p01Controls={p01State.controls}
        p01Render={p01State.render}
        p02Lighting={p02State.lighting}
        p02Audio={p02State.audio}
        p05AiConfig={p05Config}
        p06MissionConfig={p06Config}
        p07SocialConfig={p07Config}
        p08Loadout={p08Loadout}
        p09Expansion={p09Expansion}
        initialTouchEnabled={launchTouchOn3D}
        coopRoomCode={coopRoomCode3D}
        onExitToSpec={() => {
          setLaunchTouchOn3D(false);
          setDirectPlay3D(false);
          setCoopRoomCode3D(null);
          setIn3DMode(false);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#090A0C] text-[#E6E4DF]">
      {/* Strict 3-Zone Top Bar Contract (1 Brand + 6 concise nav links + 1 Primary CTA) */}
      <header className="sticky top-0 z-30 bg-[#090A0C]/95 border-b border-[#1D212A]">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('core');
              setCoreSubTab('spec');
            }}
            className="font-display text-2xl font-bold tracking-[0.06em] text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-pointer"
          >
            THE FORGOTTEN
          </button>

          {/* Zone 2: 6 Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? 'border-[#D99B43] text-[#F5F3EE]'
                    : 'border-transparent text-[#9DA3AE] hover:text-[#E6E4DF]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => launch3D(false, false)}
              className="px-4 py-2 text-xs font-semibold bg-[#D99B43] text-[#090A0C] hover:bg-[#E5AD5D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch 3D Benchmark
            </button>
          </div>
        </div>

        {/* Compact Mobile Sub-Nav (Only visible < md) */}
        <nav
          aria-label="Mobile sections"
          className="md:hidden flex items-center gap-1 overflow-x-auto px-5 py-2 border-t border-[#181B22] bg-[#0B0D10]"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-[#D99B43] text-[#090A0C]'
                  : 'text-[#9DA3AE]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-5 md:px-8">
        {activeTab === 'core' && (
          <div>
            <div className="pt-5 flex flex-wrap items-center gap-2 border-b border-[#181C24] pb-3">
              <button
                type="button"
                onClick={() => setCoreSubTab('spec')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  coreSubTab === 'spec'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P00 Specification
              </button>
              <button
                type="button"
                onClick={() => setCoreSubTab('lab')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  coreSubTab === 'lab'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                Moto G62 5G Engine Lab
              </button>
              <button
                type="button"
                onClick={() => setCoreSubTab('p01')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  coreSubTab === 'p01'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P01 Foundation
              </button>
              <button
                type="button"
                onClick={() => setCoreSubTab('p02')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  coreSubTab === 'p02'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P02 Visual Slice
              </button>
            </div>
            {coreSubTab === 'spec' ? (
              <SpecificationView
                measurements={measurements}
                onLaunch3D={() => launch3D(false, false)}
                onNavigateTab={(target) => {
                  if (target === 'lab') {
                    setActiveTab('core');
                    setCoreSubTab('lab');
                  } else if (target === 'spec') {
                    setActiveTab('core');
                    setCoreSubTab('spec');
                  } else if (target === 'locations') {
                    setActiveTab('world');
                    setWorldSubTab('locations');
                  } else if (target === 'architecture') {
                    setActiveTab('world');
                    setWorldSubTab('architecture');
                  }
                }}
              />
            ) : coreSubTab === 'lab' ? (
              <EngineLabView
                measurements={measurements}
                onUpdateMeasurement={handleUpdateMeasurement}
                onResetMeasurements={handleResetMeasurements}
              />
            ) : coreSubTab === 'p01' ? (
              <P01FoundationView
                controls={p01State.controls}
                renderSettings={p01State.render}
                pipeline={p01State.pipeline}
                onUpdateControls={handleUpdateP01Controls}
                onUpdateRender={handleUpdateP01Render}
                onUpdatePipeline={handleUpdateP01Pipeline}
                onResetP01={handleResetP01}
                onLaunch3DWithP01={(enableTouch) => launch3D(enableTouch, true)}
              />
            ) : (
              <P02VisualSliceView
                lighting={p02State.lighting}
                audio={p02State.audio}
                signOffChecks={p02State.signOffChecks}
                p01Render={p01State.render}
                onUpdateLighting={handleUpdateP02Lighting}
                onUpdateAudio={handleUpdateP02Audio}
                onToggleSignOff={handleToggleP02SignOff}
                onResetP02={handleResetP02}
                onInspectIn3D={() => launch3D(false, true)}
              />
            )}
          </div>
        )}
        {activeTab === 'backend' && (
          <div>
            <div className="pt-5 flex items-center gap-2 border-b border-[#181C24] pb-3">
              <button
                type="button"
                onClick={() => setBackendSubTab('p03')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  backendSubTab === 'p03'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P03 Backend
              </button>
              <button
                type="button"
                onClick={() => setBackendSubTab('p04')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  backendSubTab === 'p04'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P04 Co-op
              </button>
            </div>
            {backendSubTab === 'p03' ? (
              <P03BackendView
                config={p03Config}
                onUpdateConfig={handleUpdateP03Config}
                onResetP03={handleResetP03}
                onNavigateSchema={() => {
                  setActiveTab('world');
                  setWorldSubTab('architecture');
                }}
              />
            ) : (
              <P04MultiplayerView
                config={p04Config}
                activeRoomCode={p04RoomCode}
                onChangeRoomCode={setP04RoomCode}
                onUpdateConfig={handleUpdateP04Config}
                onResetP04={handleResetP04}
                onJoin3DMatch={(roomCode) => launch3D(false, true, roomCode)}
              />
            )}
          </div>
        )}
        {activeTab === 'systems' && (
          <div>
            <div className="pt-5 flex items-center gap-2 border-b border-[#181C24] pb-3">
              <button
                type="button"
                onClick={() => setSystemsSubTab('p05')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  systemsSubTab === 'p05'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P05 Horror AI
              </button>
              <button
                type="button"
                onClick={() => setSystemsSubTab('p06')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  systemsSubTab === 'p06'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P06 Mission
              </button>
            </div>
            {systemsSubTab === 'p05' ? (
              <P05AiView
                config={p05Config}
                onUpdateConfig={handleUpdateP05Config}
                onResetP05={handleResetP05}
                onTestAiIn3D={() => launch3D(false, true)}
              />
            ) : (
              <P06MissionView
                config={p06Config}
                onUpdateConfig={handleUpdateP06Config}
                onResetP06={handleResetP06}
                onDeploy3DContract={() => launch3D(false, true)}
              />
            )}
          </div>
        )}
        {activeTab === 'liveops' && (
          <div>
            <div className="pt-5 flex flex-wrap items-center gap-2 border-b border-[#181C24] pb-3">
              <button
                type="button"
                onClick={() => setLiveOpsSubTab('p07')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  liveOpsSubTab === 'p07'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P07 Social &amp; Voice
              </button>
              <button
                type="button"
                onClick={() => setLiveOpsSubTab('p08')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  liveOpsSubTab === 'p08'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P08 Progression
              </button>
              <button
                type="button"
                onClick={() => setLiveOpsSubTab('p09')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  liveOpsSubTab === 'p09'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P09 Content
              </button>
            </div>
            {liveOpsSubTab === 'p07' ? (
              <P07SocialVoiceView
                config={p07Config}
                onUpdateConfig={handleUpdateP07Config}
                onResetP07={handleResetP07}
                onJoin3DWithParty={(roomCode) => launch3D(false, true, roomCode)}
              />
            ) : liveOpsSubTab === 'p08' ? (
              <P08ProgressionView
                config={p08Config}
                onUpdateConfig={handleUpdateP08Config}
                onResetP08={handleResetP08}
                onDeploy3DWithLoadout={(loadout) => {
                  setP08Loadout(loadout);
                  launch3D(false, true);
                }}
              />
            ) : (
              <P09ExpansionView
                config={p09Config}
                onUpdateConfig={handleUpdateP09Config}
                onResetP09={handleResetP09}
                onDeployExpansion3D={(sel) => {
                  setP09Expansion(sel);
                  launch3D(false, true);
                }}
              />
            )}
          </div>
        )}
        {activeTab === 'launch' && (
          <div>
            <div className="pt-5 flex flex-wrap items-center gap-2 border-b border-[#181C24] pb-3">
              <button
                type="button"
                onClick={() => setLaunchSubTab('p10')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  launchSubTab === 'p10'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P10 Hardening
              </button>
              <button
                type="button"
                onClick={() => setLaunchSubTab('p11')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  launchSubTab === 'p11'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                P11 Release
              </button>
            </div>
            {launchSubTab === 'p10' ? (
              <P10HardeningView
                config={p10Config}
                onUpdateConfig={handleUpdateP10Config}
                onResetP10={handleResetP10}
                onLaunch3DSoak={() => launch3D(false, true)}
              />
            ) : (
              <P11ReleaseView
                config={p11Config}
                onUpdateConfig={handleUpdateP11Config}
                onResetP11={handleResetP11}
                onLaunchLiveBuild3D={() => launch3D(false, true)}
              />
            )}
          </div>
        )}
        {activeTab === 'world' && (
          <div>
            <div className="pt-5 flex items-center gap-2 border-b border-[#181C24] pb-3">
              <button
                type="button"
                onClick={() => setWorldSubTab('locations')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  worldSubTab === 'locations'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                Locations &amp; Systems
              </button>
              <button
                type="button"
                onClick={() => setWorldSubTab('architecture')}
                className={`px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${
                  worldSubTab === 'architecture'
                    ? 'bg-[#D99B43] text-[#090A0C] font-semibold'
                    : 'bg-[#101318] border border-[#222732] text-[#B3B8C2] hover:text-[#F4F1EB]'
                }`}
              >
                Architecture &amp; Roadmap
              </button>
            </div>
            {worldSubTab === 'locations' ? (
              <LocationsSystemsView onLaunch3D={() => launch3D(false, false)} />
            ) : (
              <ArchitectureRoadmapView
                completedMilestones={completedMilestones}
                onToggleMilestone={handleToggleMilestone}
              />
            )}
          </div>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#1A1E26] bg-[#08090B]">
        <div className="max-w-[1280px] mx-auto px-5 md:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#7E8591]">
          <span>The Forgotten · P00–P11 Complete Engineering, Multiplayer, LiveOps, Hardening &amp; Production Release Suite</span>
          <span>Reference Device: Moto G62 5G · 30Hz Authoritative Dedicated Server</span>
        </div>
      </footer>
    </div>
  );
}

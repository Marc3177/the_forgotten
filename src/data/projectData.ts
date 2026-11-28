export type EngineId = 'unity' | 'unreal' | 'godot';

export type QualityTierId = 'low' | 'medium' | 'high' | 'ultra';

export interface ProjectSpecRow {
  category: string;
  specification: string;
  notes: string;
}

export interface EngineCapabilityRow {
  capability: string;
  unity: string;
  unreal: string;
  godot: string;
}

export interface QualityPresetSpec {
  id: QualityTierId;
  label: string;
  targetFps: string;
  textureQuality: string;
  renderScale: number;
  renderScaleLabel: string;
  shadows: string;
  fog: string;
  reflections: string;
  shadowMapSize: number;
  fogDensity: number;
}

export interface LocationProfile {
  id: string;
  name: string;
  archetype: string;
  imagePath: string;
  floorArea: string;
  lightingProfile: string;
  primaryHazard: string;
  acousticSignature: string;
  summary: string;
  objectives: string[];
}

export interface GameplaySystem {
  id: string;
  title: string;
  category: 'Perception' | 'Equipment' | 'Survival' | 'Multiplayer';
  summary: string;
  serverAuthority: string;
}

export interface TechStackItem {
  component: string;
  technology: string;
  layer: 'Client' | 'Multiplayer' | 'Backend' | 'Assets & Audio' | 'Ops';
  rationale: string;
}

export interface DatabaseTableSpec {
  name: string;
  domain: 'Identity' | 'Social' | 'Match' | 'Economy' | 'Governance';
  purpose: string;
  primaryKey: string;
  columns: string[];
  integrityRule: string;
}

export interface RoadmapPhase {
  code: string;
  title: string;
  summary: string;
  status: 'Active' | 'Planned' | 'Upcoming';
  deliverables: string[];
  exitGate: string;
}

export interface EngineBenchmarkSpec {
  id: EngineId;
  name: string;
  pipeline: string;
  language: string;
  provisionalRank: string;
  strengths: string[];
  risks: string[];
  buildChecklist: string[];
  sceneSetupInstructions: string[];
}

export interface EngineMeasurement {
  engineId: EngineId;
  verifiedOnDevice: boolean;
  sustainedFps30m: number;
  low1PercentFps: number;
  avgFrameTimeMs: number;
  p99FrameTimeMs: number;
  peakRamMb: number;
  thermalDeltaC: number;
  apkSizeMb: number;
  visualQualityScore: number; // 1-10
  devVelocityScore: number; // 1-10 (higher = lower complexity / faster iteration)
}

export const PROJECT_SPECS: ProjectSpecRow[] = [
  { category: 'Platform', specification: 'Android (ARM64, Vulkan / GLES 3.2)', notes: 'Landscape locked, Moto G62 5G baseline' },
  { category: 'Orientation', specification: 'Landscape (16:9 to 20:9 safe areas)', notes: 'Dual-thumb touch ergonomics + optional controller' },
  { category: 'Genre', specification: 'Multiplayer psychological survival horror', notes: 'Small, high-detail spaces over open world' },
  { category: 'Perspective', specification: 'First person', notes: 'Physical head-bob, dynamic flashlight rig' },
  { category: 'Players', specification: '1–4 investigators per session', notes: 'Drop-in lobby, private rooms, public matchmaking' },
  { category: 'Graphics', specification: 'Realistic 3D, cinematic horror', notes: 'PBR materials, baked GI, dynamic flashlight shadows' },
  { category: 'Multiplayer', specification: 'Online co-op', notes: 'Proximity voice chat + walkie-talkie radio channels' },
  { category: 'Networking', specification: 'Authoritative dedicated servers', notes: 'Server controls monster AI, damage, rewards, items' },
  { category: 'Database', specification: 'PostgreSQL + Redis cache', notes: 'Persistent player accounts, ledger, progression' },
  { category: 'Monetization', specification: 'Optional cosmetics only', notes: 'Zero pay-to-win mechanics or stat-boosting gear' },
];

export const QUALITY_TIERS: QualityPresetSpec[] = [
  {
    id: 'low',
    label: 'Low',
    targetFps: '30 FPS',
    textureQuality: '512p',
    renderScale: 0.65,
    renderScaleLabel: '65%',
    shadows: 'Limited',
    fog: 'Basic',
    reflections: 'Baked',
    shadowMapSize: 512,
    fogDensity: 0.055,
  },
  {
    id: 'medium',
    label: 'Medium',
    targetFps: '30–45 FPS',
    textureQuality: '1K',
    renderScale: 0.8,
    renderScaleLabel: '80%',
    shadows: 'Medium',
    fog: 'Enhanced',
    reflections: 'Baked',
    shadowMapSize: 1024,
    fogDensity: 0.068,
  },
  {
    id: 'high',
    label: 'High',
    targetFps: '60 FPS',
    textureQuality: '2K',
    renderScale: 0.9,
    renderScaleLabel: '90%',
    shadows: 'High',
    fog: 'Advanced',
    reflections: 'Enhanced',
    shadowMapSize: 1024,
    fogDensity: 0.075,
  },
  {
    id: 'ultra',
    label: 'Ultra',
    targetFps: '60 FPS',
    textureQuality: 'Selective 4K',
    renderScale: 1.0,
    renderScaleLabel: '100%',
    shadows: 'Very high',
    fog: 'Advanced',
    reflections: 'Enhanced',
    shadowMapSize: 2048,
    fogDensity: 0.082,
  },
];

export const ENGINE_CAPABILITIES: EngineCapabilityRow[] = [
  { capability: 'Realistic mobile graphics', unity: 'Excellent', unreal: 'Excellent', godot: 'Very good' },
  { capability: 'Mid-range Android (Moto G62 5G)', unity: 'Excellent', unreal: 'Moderate', godot: 'Very good' },
  { capability: 'Multiplayer ecosystem', unity: 'Excellent', unreal: 'Excellent', godot: 'Good' },
  { capability: 'Asset ecosystem', unity: 'Excellent', unreal: 'Excellent', godot: 'Moderate' },
  { capability: 'AI-assisted coding', unity: 'Very good', unreal: 'Good', godot: 'Very good' },
  { capability: 'Development complexity', unity: 'Medium', unreal: 'High', godot: 'Medium' },
  { capability: 'Dedicated Linux servers', unity: 'Yes', unreal: 'Yes', godot: 'Yes' },
  { capability: 'Fully open-source', unity: 'No', unreal: 'No', godot: 'Yes' },
];

export const ENGINE_BENCHMARK_SPECS: EngineBenchmarkSpec[] = [
  {
    id: 'unity',
    name: 'Unity 6 LTS',
    pipeline: 'Universal Render Pipeline (URP) + Forward+',
    language: 'C# (.NET / IL2CPP ARM64)',
    provisionalRank: 'Provisional frontrunner — pending Moto G62 5G benchmark',
    strengths: [
      'Mature mobile Vulkan/GLES3 rendering path with predictable thermal headroom',
      'Native Netcode for GameObjects + Unity Transport UDP + Linux Dedicated Server target',
      'Shared C# data contracts and validation rules with ASP.NET Core backend',
      'Baked Progressive GPU lightmaps paired with 1 dynamic flashlight shadow caster',
    ],
    risks: [
      'Requires disciplined shader variant stripping to avoid Android hitching',
      'Proprietary licensing terms compared to fully open-source alternatives',
    ],
    buildChecklist: [
      'Lock Landscape Left/Right orientation, ARM64 IL2CPP, Vulkan primary with GLES 3.2 fallback',
      'Configure URP Renderer with Forward+ or single additional shadow-casting SpotLight (1024px PCF)',
      'Bake static corridor GI using Progressive Lightmapper (512px directional lightmaps + Reflection Probes)',
      'Profile 30-minute sustained run with Unity Profiler & Android GPU Inspector on Moto G62 5G',
    ],
    sceneSetupInstructions: [
      'Create 30m x 3.8m x 3.4m corridor prefab with modular 3m wall/floor/ceiling kits and shared PBR materials (ASTC 6x6 compression).',
      'Attach 3 side rooms (4.5m x 5.5m each) at Z = -7.2m, -15.2m, -23.2m with identical prop budgets (<= 45k visible tris per frame).',
      'Implement deterministic camera benchmark spline + free-roam landscape dual-thumbstick controller with dynamic SpotLight flashlight.',
      'Spawn 1 skinned animated creature (<= 18k tris, 48 bones) patrolling Z = -6m to -28m with spatialized 3D audio source.',
    ],
  },
  {
    id: 'unreal',
    name: 'Unreal Engine 5',
    pipeline: 'Mobile Forward / Mobile Deferred Renderer',
    language: 'C++ & Blueprints',
    provisionalRank: 'Visual ceiling candidate — verify mid-range thermal envelope',
    strengths: [
      'Out-of-the-box photorealistic material graph and atmospheric fog tooling',
      'Battle-tested server-authoritative replication architecture built into the engine core',
      'High-end cinematic audio routing via MetaSounds',
    ],
    risks: [
      'Higher baseline RAM footprint and larger initial APK/OBB payload on mid-range Android',
      'Desktop Lumen/Nanite paths are unsupported or experimental on Snapdragon 695 mobile GPUs',
      'Longer C++ iteration cycles and steeper Android NDK packaging complexity',
    ],
    buildChecklist: [
      'Disable Lumen, Nanite, and Virtual Shadow Maps; enable Mobile Forward Renderer with baked Lightmass GI',
      'Restrict dynamic shadows to single Modulated/CSM SpotLight for player flashlight; ASTC texture cook',
      'Enforce 120s shader PSO precache warm-up before beginning the 30-minute thermal logging window',
      'Compare base APK size and PSS memory ceiling against Moto G62 5G 4GB/6GB RAM constraints',
    ],
    sceneSetupInstructions: [
      'Import identical FBX/GLTF corridor geometry (30m length) and 3 furnished room prop packs with matching PBR albedo/ORM/normal maps.',
      'Bake static indirect lighting via GPU Lightmass; configure Exponential Height Fog matching Unity/Godot extinction curve.',
      'Configure single dynamic SpotLight on FirstPersonCharacter with exponential head-bob and touch virtual joysticks.',
      'Export CSV frame-time telemetry (stat unit, stat fps, thermal headroom API) across Low/Medium/High/Ultra scalability profiles.',
    ],
  },
  {
    id: 'godot',
    name: 'Godot 4',
    pipeline: 'Mobile Vulkan Renderer (Forward Mobile)',
    language: 'C# (.NET) / GDScript',
    provisionalRank: 'Lightweight open-source contender — verify mobile lighting parity',
    strengths: [
      'Zero licensing fees, fully open-source MIT codebase with tiny APK overhead',
      'Fast iteration loops, lightweight editor, and native Android Vulkan Mobile renderer',
      'Clean scene-tree composition well suited to AI-assisted code generation',
    ],
    risks: [
      'Smaller ready-made realistic horror PBR asset and middleware ecosystem',
      'Custom engineering needed for advanced volumetric fog, occlusion culling, and dedicated server orchestration',
    ],
    buildChecklist: [
      'Target Godot 4.x Forward Mobile renderer (Vulkan) with LightmapGI baked indirect illumination',
      'Limit dynamic SpotLight3D shadow atlas to 1024px PCF5; enable ETC2/ASTC VRAM compression',
      'Verify C# / GDScript headless Linux dedicated server export and ENet/WebRTC multiplayer transport',
      'Log frame times, draw calls, and Android battery temperature continuously for 30 minutes on Moto G62 5G',
    ],
    sceneSetupInstructions: [
      'Assemble identical 30m hospital corridor and 3 side rooms from shared glTF 2.0 scene kit with StandardMaterial3D ORM textures.',
      'Place LightmapGI probes and ReflectionProbes per room; match exponential fog density and flickering OmniLight3D fixtures.',
      'Attach FirstPerson CharacterBody3D with SpotLight3D flashlight, spatial AudioStreamPlayer3D ambience, and patrolling Skeleton3D creature.',
      'Run deterministic 30-minute soak script capturing frame delta histogram, peak static memory, and APK release footprint.',
    ],
  },
];

// Initial engineering estimates (clearly marked verifiedOnDevice: false until tested on Moto G62 5G)
export const INITIAL_BENCHMARK_MEASUREMENTS: Record<EngineId, EngineMeasurement> = {
  unity: {
    engineId: 'unity',
    verifiedOnDevice: false,
    sustainedFps30m: 44,
    low1PercentFps: 34,
    avgFrameTimeMs: 22.7,
    p99FrameTimeMs: 29.4,
    peakRamMb: 1180,
    thermalDeltaC: 8.5,
    apkSizeMb: 138,
    visualQualityScore: 8.8,
    devVelocityScore: 8.5,
  },
  unreal: {
    engineId: 'unreal',
    verifiedOnDevice: false,
    sustainedFps30m: 31,
    low1PercentFps: 22,
    avgFrameTimeMs: 32.2,
    p99FrameTimeMs: 44.8,
    peakRamMb: 1920,
    thermalDeltaC: 13.4,
    apkSizeMb: 286,
    visualQualityScore: 9.3,
    devVelocityScore: 6.0,
  },
  godot: {
    engineId: 'godot',
    verifiedOnDevice: false,
    sustainedFps30m: 47,
    low1PercentFps: 36,
    avgFrameTimeMs: 21.3,
    p99FrameTimeMs: 27.9,
    peakRamMb: 860,
    thermalDeltaC: 7.4,
    apkSizeMb: 74,
    visualQualityScore: 7.9,
    devVelocityScore: 8.2,
  },
};

export const LOCATIONS: LocationProfile[] = [
  {
    id: 'asylum',
    name: 'Abandoned Asylum',
    archetype: 'P00 Benchmark Reference Site',
    imagePath: '/assets/aistudio/1795849253846_3cb96794.jpg',
    floorArea: '30m Primary Wing + 3 Wards',
    lightingProfile: 'Flickering fluorescent tubes, barred moonlight windows, pitch-black alcoves',
    primaryHazard: 'Sound-sensitive ward stalker that triangulates sprint footsteps and open radios',
    acousticSignature: 'Fluorescent ballast hum, distant iron bed drag, wet plaster drips',
    summary:
      'Decommissioned psychiatric wing featuring peeling ochre plaster, narrow sightlines, and claustrophobic treatment rooms. Serves as the canonical P00 engine benchmark geometry.',
    objectives: [
      'Recover patient intake ledger in Room 102',
      'Capture EMF Level 5 signature inside Isolation Prep',
      'Restore emergency exit breaker without triggering ward lockdown',
    ],
  },
  {
    id: 'blackwood-manor',
    name: 'Blackwood Manor',
    archetype: 'Storm-Locked Estate',
    imagePath: '/assets/aistudio/1795849256532_94a821f8.jpg',
    floorArea: 'Two-Story Timber & Stone Interior',
    lightingProfile: 'Exterior lightning flashes, warm amber hearth spill, dense courtyard rain',
    primaryHazard: 'Light-averse apparition that accelerates when struck directly by high-lumen beams',
    acousticSignature: 'Creaking floorboards, rain lash against leaded glass, distant grandfather chime',
    summary:
      'Rain-drenched ancestral manor cut off by floodwater. Multi-floor balconies and locked parlor doors force four-player coordination to triangulate anomalies.',
    objectives: [
      'Locate family crypt key hidden across upper gallery',
      'Record thermal drop inside the flooded conservatory',
      'Coordinate dual-switch power restoration in the cellar',
    ],
  },
  {
    id: 'underground-lab',
    name: 'Underground Laboratory',
    archetype: 'Containment Facility',
    imagePath: '/assets/aistudio/1795849258410_f580134f.jpg',
    floorArea: 'Pressurized Bulkhead Sectors',
    lightingProfile: 'Crimson emergency strobes, grated overhead industrial cages, metallic specular sheen',
    primaryHazard: 'Aggressive containment breach entity drawn to active electronics and EMF sweeps',
    acousticSignature: 'Ventilation turbine thrum, pressurized airlock hiss, metallic bulkhead groans',
    summary:
      'Subterranean Soviet-era bio-acoustic research bunker with heavy steel tanks, narrow maintenance grates, and malfunctioning emergency lockdown doors.',
    objectives: [
      'Extract black-box telemetry drive from Sector 03',
      'Cycle decontamination airlock under silent protocol',
      'Evacuate via freight elevator before oxygen depletion',
    ],
  },
  {
    id: 'forgotten-village',
    name: 'Forgotten Village',
    archetype: 'Fogbound Timber Settlement',
    imagePath: '/assets/aistudio/1795849260347_6d241be9.jpg',
    floorArea: 'Compact Logging Hamlet & Mill',
    lightingProfile: 'Sodium utility poles piercing cold blue forest mist, reflective mud puddles',
    primaryHazard: 'Mimic entity that replays fragmented squad walkie-talkie transmissions in the fog',
    acousticSignature: 'High pine canopy wind, timber creak, distorted radio carrier static',
    summary:
      'Abandoned forestry settlement swallowed by night fog. Investigators move between timber cabins and the sawmill while managing limited sight distance.',
    objectives: [
      'Trace signal interference across three pole relays',
      'Identify the vanished surveyor log inside the sawmill loft',
      'Regroup at the timber bridge extraction marker',
    ],
  },
  {
    id: 'cursed-church',
    name: 'The Cursed Church',
    archetype: 'Sanctuary & Catacomb',
    imagePath: '/assets/aistudio/1795849262169_29e3e870.jpg',
    floorArea: 'Vaulted Nave, Balcony & Crypt',
    lightingProfile: 'Volumetric dust shafts, low candlelight flicker, deep gothic stonework shadows',
    primaryHazard: 'Sanity-draining choir phenomenon that punishes solo isolation away from teammates',
    acousticSignature: 'Long cathedral reverb tail, whispered litany, heavy pew scraping',
    summary:
      'Desecrated stone sanctuary draped in hanging dust and failing wax tapers. Vertical balcony sightlines allow investigators to spot patrolling entities from above.',
    objectives: [
      'Photograph three ritual markings with thermal optics',
      'Unlock the vestry iron gate using synchronized bells',
      'Survive the nave blackout sequence to reach the narthex doors',
    ],
  },
  {
    id: 'last-train-station',
    name: 'Last Train Station',
    archetype: 'Subterranean Metro Platform',
    imagePath: '/assets/aistudio/1795849263686_a61a07dd.jpg',
    floorArea: 'Dual Concourse & Stalled Railcars',
    lightingProfile: 'Cold halogen platform spill, amber maintenance barricades, dark subway tunnels',
    primaryHazard: 'High-speed tunnel hunter using stalled train carriages as ambush corridors',
    acousticSignature: 'Third-rail electrical crackle, tunnel pressure drafts, sliding train door slams',
    summary:
      'Abandoned underground transit terminal lined with derelict steel railcars and littered concrete platforms. Narrow carriage interiors create high-tension hiding routes.',
    objectives: [
      'Sweep four stalled carriages for passenger manifests',
      'Reset third-rail isolation switch in the control booth',
      'Escape up the sealed concourse stairwell',
    ],
  },
];

export const GAMEPLAY_SYSTEMS: GameplaySystem[] = [
  {
    id: 'voice-radio',
    title: 'Proximity Voice & Walkie-Talkies',
    category: 'Multiplayer',
    summary:
      'Spatialized 3D proximity voice attenuates through concrete walls. Long-range walkie-talkies let split teams coordinate, but radio static broadcasts player position to sound-reactive entities.',
    serverAuthority: 'LiveKit WebRTC voice plane decoupled from game simulation; transmit state replicated to server AI.',
  },
  {
    id: 'monster-ai',
    title: 'Sensory Monster Perception AI',
    category: 'Perception',
    summary:
      'Creatures evaluate three continuous stimulus channels: decibel noise (footsteps, voice, doors), light cone exposure (flashlights), and line-of-sight movement rather than omniscient wallhack chasing.',
    serverAuthority: '100% authoritative on Linux dedicated server; clients receive interpolated pose, state, and telegraph cues.',
  },
  {
    id: 'investigation-kit',
    title: 'Flashlight, EMF, Thermal & Night Vision',
    category: 'Equipment',
    summary:
      'Tactical handheld kit balancing visibility against risk: dynamic shadow-casting flashlight, 5-stage EMF detector, cold-spot thermal imager, and battery-limited night vision optics.',
    serverAuthority: 'Equipment ownership and battery/consumable state verified via server inventory and match session state.',
  },
  {
    id: 'vitals-sanity',
    title: 'Sanity, Fear, Stamina & Health',
    category: 'Survival',
    summary:
      'Extended darkness and paranormal sightings erode sanity, triggering audio hallucinations and elevated heart rate. Stamina governs sprint bursts and locker bracing during hunts.',
    serverAuthority: 'Server tracks authoritative damage, incapacitation, rescue progress, and anti-tamper sanity drain.',
  },
  {
    id: 'randomized-hauntings',
    title: 'Randomized Paranormal Events & Clues',
    category: 'Perception',
    summary:
      'Every contract seeds fresh clue placements, breaker locations, door states, and creature temperament profiles so repeat runs never devolve into rote memorization.',
    serverAuthority: 'Seeded server-side at match allocation; hidden clues only replicate when within verified discovery range.',
  },
  {
    id: 'coop-rescue',
    title: 'Co-op Puzzles, Hiding, Rescuing & Escape',
    category: 'Survival',
    summary:
      'Dual-switch power restoration, locker/under-bed stealth hiding, downed-teammate stabilization, and extraction gate sequences require deliberate squad roles.',
    serverAuthority: 'Interaction locks, hiding occupancy, and extraction validation executed strictly on the match server.',
  },
  {
    id: 'progression-social',
    title: 'Progression, Matchmaking & Seasonal Events',
    category: 'Multiplayer',
    summary:
      'Persistent investigator levels, equipment upgrades, cosmetic unlocks, friend parties, private lobby codes, daily contracts, and time-limited seasonal horror events.',
    serverAuthority: 'Committed transactionally in PostgreSQL with idempotent reward tokens and WalletLedger audit trail.',
  },
];

export const TECH_STACK: TechStackItem[] = [
  { component: 'Game engine', technology: 'Unity 6 LTS (provisional)', layer: 'Client', rationale: 'Subject to P00 Moto G62 5G benchmark confirmation' },
  { component: 'Rendering', technology: 'Universal Render Pipeline (URP)', layer: 'Client', rationale: 'Predictable mobile Vulkan/GLES3 frame pacing' },
  { component: 'Client programming', technology: 'C# (IL2CPP ARM64)', layer: 'Client', rationale: 'Shared validation contracts with ASP.NET Core' },
  { component: 'Real-time multiplayer', technology: 'Netcode for GameObjects', layer: 'Multiplayer', rationale: 'Server-authoritative entity replication' },
  { component: 'Network transport', technology: 'Unity Transport / UDP', layer: 'Multiplayer', rationale: 'Low-latency unreliable/reliable channel mix' },
  { component: 'Game server', technology: 'Unity Linux Dedicated Server', layer: 'Multiplayer', rationale: 'Headless authoritative match simulation' },
  { component: 'Voice chat', technology: 'LiveKit / WebRTC', layer: 'Multiplayer', rationale: 'Self-hostable spatial voice isolated from tick loop' },
  { component: 'Backend API', technology: 'ASP.NET Core', layer: 'Backend', rationale: 'High-throughput REST/gRPC meta-services in C#' },
  { component: 'Authentication', technology: 'ASP.NET Core Identity + JWT', layer: 'Backend', rationale: 'Secure account lifecycle and refresh rotation' },
  { component: 'Primary database', technology: 'PostgreSQL', layer: 'Backend', rationale: 'ACID transactions, migrations, ledger integrity' },
  { component: 'Cache & matchmaking', technology: 'Redis', layer: 'Backend', rationale: 'Sub-millisecond lobby queues, presence, rate limits' },
  { component: 'Asset modeling', technology: 'Blender', layer: 'Assets & Audio', rationale: 'LOD pipelines and clean lightmap UV2 unwrapping' },
  { component: 'Character generation', technology: 'Hyper3D Rodin + Rigging', layer: 'Assets & Audio', rationale: 'Rapid creature base meshes optimized for mobile' },
  { component: 'Materials', technology: 'PBR Textures (ASTC / ORM)', layer: 'Assets & Audio', rationale: 'Channel-packed occlusion/roughness/metallic maps' },
  { component: 'Audio', technology: 'Unity Spatial Audio', layer: 'Assets & Audio', rationale: 'HRTF occlusion and room reverb zones' },
  { component: 'Asset delivery', technology: 'Unity Addressables', layer: 'Assets & Audio', rationale: 'Keep base APK lean; stream seasonal maps' },
  { component: 'Deployment', technology: 'Docker + Ubuntu Linux', layer: 'Ops', rationale: 'Self-hostable containers for dev and production' },
  { component: 'Reverse proxy', technology: 'Nginx', layer: 'Ops', rationale: 'TLS termination, routing, and DDoS rate controls' },
  { component: 'Monitoring', technology: 'Prometheus + Grafana', layer: 'Ops', rationale: 'Tick duration, memory, active rooms, crash alerts' },
  { component: 'Version control', technology: 'Git + Git LFS', layer: 'Ops', rationale: 'Binary asset locking and deterministic CI builds' },
];

export const DATABASE_TABLES: DatabaseTableSpec[] = [
  {
    name: 'Users',
    domain: 'Identity',
    purpose: 'Secure player accounts, password hashes, email verification, and MFA recovery metadata.',
    primaryKey: 'user_id (UUID)',
    columns: ['user_id', 'email_normalized', 'password_hash', 'status', 'created_at', 'last_login_at'],
    integrityRule: 'Unique email index; bcrypt/Argon2id hashing; never exposed directly to game clients.',
  },
  {
    name: 'Sessions',
    domain: 'Identity',
    purpose: 'Active login tokens, rotating refresh tokens, device fingerprints, and revocation timestamps.',
    primaryKey: 'session_id (UUID)',
    columns: ['session_id', 'user_id (FK)', 'refresh_token_hash', 'device_model', 'expires_at', 'revoked_at'],
    integrityRule: 'Single-use refresh rotation with automatic family revocation on token reuse detection.',
  },
  {
    name: 'PlayerProfiles',
    domain: 'Identity',
    purpose: 'Display callsign, investigator rank, XP totals, survival ratios, and equipped title.',
    primaryKey: 'player_id (UUID)',
    columns: ['player_id (FK Users)', 'callsign', 'level', 'experience_xp', 'missions_survived', 'deaths_total'],
    integrityRule: 'Updated exclusively by Backend API upon signed Dedicated Server match settlement.',
  },
  {
    name: 'Friends',
    domain: 'Social',
    purpose: 'Bidirectional friend relationships, pending invite requests, and block lists.',
    primaryKey: '(requester_id, addressee_id)',
    columns: ['requester_id', 'addressee_id', 'relation_state', 'created_at', 'updated_at'],
    integrityRule: 'CHECK constraint prevents self-friending and enforces canonical pair uniqueness.',
  },
  {
    name: 'Parties',
    domain: 'Social',
    purpose: '1–4 player multiplayer squad lobbies, private join codes, and host assignment.',
    primaryKey: 'party_id (UUID)',
    columns: ['party_id', 'leader_id', 'join_code', 'is_private', 'region_code', 'member_ids_json'],
    integrityRule: 'Maximum 4 active members enforced server-side; synced with Redis for live presence.',
  },
  {
    name: 'Matches',
    domain: 'Match',
    purpose: 'Authoritative mission instances, location seed, difficulty tier, outcome, and duration.',
    primaryKey: 'match_id (UUID)',
    columns: ['match_id', 'location_id', 'seed_hash', 'server_node_id', 'started_at', 'ended_at', 'outcome'],
    integrityRule: 'Idempotency key on match_id prevents duplicate settlement or reward replay.',
  },
  {
    name: 'MatchPlayers',
    domain: 'Match',
    purpose: 'Per-investigator telemetry: evidence logged, rescues performed, sanity remaining, survival status.',
    primaryKey: '(match_id, player_id)',
    columns: ['match_id (FK)', 'player_id (FK)', 'survived', 'evidence_count', 'rescues', 'xp_awarded'],
    integrityRule: 'Composite unique key guarantees one payout record per player per completed match.',
  },
  {
    name: 'Equipment',
    domain: 'Economy',
    purpose: 'Static catalog of investigation gear (Flashlight, EMF, Thermal, NVG) and upgrade tiers.',
    primaryKey: 'equipment_id (VARCHAR)',
    columns: ['equipment_id', 'category', 'tier', 'unlock_level', 'soft_currency_cost', 'stats_json'],
    integrityRule: 'Read-only catalog managed via versioned SQL migrations; zero pay-to-win stats.',
  },
  {
    name: 'PlayerInventory',
    domain: 'Economy',
    purpose: 'Owned investigation tools, upgrade levels, and active loadout slot assignments.',
    primaryKey: '(player_id, equipment_id)',
    columns: ['player_id (FK)', 'equipment_id (FK)', 'quantity', 'upgrade_tier', 'equipped_slot', 'acquired_at'],
    integrityRule: 'Mutated only inside serializable transactions paired with WalletLedger entries.',
  },
  {
    name: 'WalletLedger',
    domain: 'Economy',
    purpose: 'Immutable append-only history of soft/cosmetic currency credits and debits.',
    primaryKey: 'ledger_id (BIGSERIAL)',
    columns: ['ledger_id', 'player_id (FK)', 'currency_type', 'delta_amount', 'reason_code', 'idempotency_key', 'created_at'],
    integrityRule: 'Append-only ledger with unique idempotency_key prevents reward duplication exploits.',
  },
  {
    name: 'Achievements',
    domain: 'Match',
    purpose: 'Unlocked milestones, challenge progress counters, and completion timestamps.',
    primaryKey: '(player_id, achievement_code)',
    columns: ['player_id (FK)', 'achievement_code', 'progress_value', 'unlocked_at'],
    integrityRule: 'Evaluated server-side from authoritative MatchPlayers telemetry.',
  },
  {
    name: 'MissionProgress',
    domain: 'Match',
    purpose: 'Tracks completed locations, highest cleared difficulty, and seasonal event milestones.',
    primaryKey: '(player_id, location_id)',
    columns: ['player_id (FK)', 'location_id', 'best_clear_seconds', 'completions', 'highest_difficulty'],
    integrityRule: 'Monotonic best-time updates guarded by server match validation.',
  },
  {
    name: 'Cosmetics',
    domain: 'Economy',
    purpose: 'Owned investigator outfits, flashlight casings, and badge emblems.',
    primaryKey: '(player_id, cosmetic_id)',
    columns: ['player_id (FK)', 'cosmetic_id', 'slot_type', 'is_equipped', 'granted_at'],
    integrityRule: 'Strictly visual overrides; separated from gameplay equipment tables.',
  },
  {
    name: 'Reports',
    domain: 'Governance',
    purpose: 'Player misconduct submissions (voice abuse, griefing, cheating) linked to match IDs.',
    primaryKey: 'report_id (UUID)',
    columns: ['report_id', 'reporter_id', 'target_id', 'match_id', 'category', 'review_status', 'created_at'],
    integrityRule: 'Rate-limited per reporter per match to prevent mass-report harassment.',
  },
  {
    name: 'Bans',
    domain: 'Governance',
    purpose: 'Temporary voice mutes, matchmaking suspensions, and permanent account restrictions.',
    primaryKey: 'ban_id (UUID)',
    columns: ['ban_id', 'user_id (FK)', 'scope', 'reason', 'starts_at', 'expires_at', 'issued_by'],
    integrityRule: 'Checked during session issuance and Redis matchmaking admission.',
  },
  {
    name: 'AuditLogs',
    domain: 'Governance',
    purpose: 'Tamper-evident trail of administrative overrides, ban edits, and security anomalies.',
    primaryKey: 'audit_id (BIGSERIAL)',
    columns: ['audit_id', 'actor_id', 'action_type', 'target_entity', 'payload_json', 'created_at'],
    integrityRule: 'Write-once archival log with automated off-host daily PostgreSQL backup snapshots.',
  },
];

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    code: 'P00',
    title: 'Engine evaluation',
    summary: 'Build equivalent 30m hospital corridor horror scenes in Unity 6 URP, Unreal Engine 5, and Godot 4. Benchmark sustained Android performance on Moto G62 5G.',
    status: 'Active',
    deliverables: [
      'Identical 30m corridor + 3 furnished rooms geometry & PBR texture kit',
      'First-person landscape controller with dynamic shadow flashlight & animated creature',
      '30-minute sustained Moto G62 5G FPS, p99 frame time, RAM, thermal & APK report',
      'Evidence-backed engine selection sign-off document',
    ],
    exitGate: 'Winning engine sustains >= 30 FPS (Medium) for 30 min on Moto G62 5G with <= 12°C thermal delta.',
  },
  {
    code: 'P01',
    title: 'Project foundation',
    summary: 'Repository structure, Git LFS, Android landscape touch/controller rig, rendering tier profiles, and automated CI APK builds.',
    status: 'Active',
    deliverables: [
      'Clean production repository with automated Android ARM64 APK pipeline',
      'Landscape dual-thumb touch controls with customizable deadzones and safe-area HUD',
      'Low / Medium / High / Ultra graphics preset manager',
    ],
    exitGate: 'One-command reproducible signed debug APK installs cleanly on reference devices.',
  },
  {
    code: 'P02',
    title: 'Visual vertical slice',
    summary: 'One photorealistic Abandoned Asylum hospital corridor with calibrated PBR lighting, flashlight shadows, footstep audio, and environmental dread.',
    status: 'Active',
    deliverables: [
      'Final-quality baked indirect lighting + reflection probes + flickering fixtures',
      'Spatialized hospital ambience, footsteps, and flashlight mechanics',
      'Visual sign-off confirming PC-grade horror feel on mobile hardware',
    ],
    exitGate: 'Sustained frame budget met at target visual bar with zero shader-compilation hitches.',
  },
  {
    code: 'P03',
    title: 'Backend infrastructure',
    summary: 'ASP.NET Core Identity authentication, PostgreSQL 16-table schema migrations, Redis session/matchmaking cache, and Docker + Nginx deployment.',
    status: 'Active',
    deliverables: [
      'Docker Compose stack running on Ubuntu server behind Nginx TLS',
      'Automated PostgreSQL migrations and encrypted nightly backups',
      'Prometheus + Grafana telemetry dashboards',
    ],
    exitGate: 'Account signup, JWT refresh rotation, and idempotent WalletLedger tests pass.',
  },
  {
    code: 'P04',
    title: 'Multiplayer foundation',
    summary: 'Four-player authoritative Linux dedicated servers, UDP state synchronization, door/flashlight replication, and seamless reconnection.',
    status: 'Active',
    deliverables: [
      'Headless Linux dedicated server containerized per match instance',
      '4-player movement, flashlight aim, and item synchronization at 30Hz server tick',
      'Graceful drop/reconnect state recovery within active contract',
    ],
    exitGate: '4 concurrent Android clients complete a 30-minute session on Ubuntu dev host under 150ms jitter.',
  },
  {
    code: 'P05',
    title: 'Intelligent horror AI',
    summary: 'Server-authoritative monster perception reacting to sound, light beams, and movement; patrol, hunt, hiding counterplay, and paranormal events.',
    status: 'Active',
    deliverables: [
      'Stimulus-driven perception graph (sound decibels, flashlight cone, line of sight)',
      'Stealth hiding spots (lockers, beds) with breathing/heartbeat tension loop',
      'Randomized environmental events (breaker trips, door slams, shadow silhouettes)',
    ],
    exitGate: 'Monster reacts reliably to audio/light without wallhack unfairness or navmesh stalls.',
  },
  {
    code: 'P06',
    title: 'Mission gameplay',
    summary: 'Full investigation loop: EMF detectors, thermal cameras, night vision, sanity/stamina, cooperative puzzles, rescues, and escape extraction.',
    status: 'Active',
    deliverables: [
      'Complete investigator toolset (Flashlight, EMF, Thermal, NVG)',
      'Randomized clue generation, co-op objectives, and downed-player rescue',
      'End-to-end contract loop from briefing to escape or wipe',
    ],
    exitGate: 'Playtesters complete full 1–4 player contracts with clear objective readability.',
  },
  {
    code: 'P07',
    title: 'Social and voice',
    summary: 'Friend lists, private room codes, public matchmaking queues, LiveKit/WebRTC proximity voice & walkie-talkies, and moderation reporting.',
    status: 'Active',
    deliverables: [
      'Spatialized proximity voice with wall attenuation + push-to-talk walkie-talkie',
      'Friends, party invites, private rooms, and Redis-backed matchmaking',
      'In-match player reporting and automated ban enforcement',
    ],
    exitGate: 'Clear 4-player voice over 4G/Wi-Fi with < 180ms mouth-to-ear latency and zero game-loop stalls.',
  },
  {
    code: 'P08',
    title: 'Persistent progression',
    summary: 'Investigator XP, equipment upgrades, achievements, optional cosmetics, daily contracts, and anti-duplication reward settlement.',
    status: 'Active',
    deliverables: [
      'Server-settled XP, soft currency WalletLedger, and equipment unlocks',
      'Optional cosmetic loadout locker (no pay-to-win stats)',
      'Daily challenge rotation and achievement tracking',
    ],
    exitGate: 'Zero reward duplication under simulated network retries and server restarts.',
  },
  {
    code: 'P09',
    title: 'Content expansion',
    summary: 'Roll out remaining locations (Blackwood Manor, Underground Lab, Forgotten Village, Cursed Church, Last Train Station) via Addressables.',
    status: 'Active',
    deliverables: [
      'Five additional maps delivered as modular Addressable bundles',
      'Distinct creature archetypes and location-specific paranormal hazards',
      'Seasonal horror event framework',
    ],
    exitGate: 'Base APK remains below size cap while DLC map bundles stream cleanly.',
  },
  {
    code: 'P10',
    title: 'Production hardening',
    summary: 'Security audit, dedicated server load testing, 30-minute thermal tuning across mid-range Android matrix, and crash telemetry.',
    status: 'Active',
    deliverables: [
      'Penetration testing of API auth, matchmaking, and server authority boundaries',
      'Sustained thermal & battery soak across low/mid/high Android handsets',
      'Automated rollback and zero-downtime server draining',
    ],
    exitGate: 'Crash-free session rate >= 99.5% and P99 API latency < 120ms under load.',
  },
  {
    code: 'P11',
    title: 'Release',
    summary: 'Closed beta testing, Google Play Store compliance & store assets, live operations runbook, and production deployment.',
    status: 'Active',
    deliverables: [
      'Closed beta cohort feedback sweep and difficulty tuning',
      'Google Play Console App Bundle (AAB) submission and age rating compliance',
      'Production Linux cluster monitoring and incident response playbook',
    ],
    exitGate: 'Live production launch with healthy player retention and stable dedicated server autoscaling.',
  },
];

export const P00_BENCHMARK_REQUIREMENTS = [
  {
    id: 'corridor',
    title: '30-Metre Abandoned Hospital Corridor',
    spec: '30.0m length × 3.8m width × 3.4m ceiling height. Peeling plaster walls, tiled linoleum floor, ceiling conduit pipes, barred moonlight windows, and double exit doors.',
  },
  {
    id: 'rooms',
    title: 'Three Furnished Side Rooms',
    spec: 'Room 101 (Examination Ward), Room 102 (Records Office), and Room 103 (Isolation & Morgue Prep) built with identical shared PBR prop assets across all three engines.',
  },
  {
    id: 'player',
    title: 'First-Person Character & Dynamic Flashlight',
    spec: 'Landscape dual-thumbstick + deterministic flythrough mode, physically damped head-bob, and 1 shadow-casting SpotLight flashlight (1024px PCF on Medium/High).',
  },
  {
    id: 'creature',
    title: 'One Animated Stalking Monster',
    spec: 'Single skinned horror creature (<= 18k triangles, 48 bones) patrolling the corridor and reacting to player light cone and sprint noise with skeletal animation.',
  },
  {
    id: 'atmosphere',
    title: 'Flickering Lights, Fog & Spatial Audio',
    spec: '3 flickering overhead fluorescent fixtures, exponential distance fog, drifting dust motes, and 3D spatialized ambient drone + fluorescent ballast buzz + footsteps.',
  },
  {
    id: 'parity',
    title: 'Identical Resolution & Visual Parity',
    spec: 'Matched 1080p landscape base resolution with identical 65%/80%/90%/100% render scales, ASTC textures, and 30-minute sustained soak protocol on Moto G62 5G.',
  },
];

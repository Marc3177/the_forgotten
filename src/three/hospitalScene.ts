import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { P02LightingConfig } from '../data/p02VisualSliceData.ts';
import type {
  ReplicatedDoorState,
  ReplicatedPlayerState,
} from '../data/p04MultiplayerData.ts';
import { CORRIDOR_HIDING_SPOTS } from '../data/p05AiData.ts';
import {
  BREAKER_SWITCH_NODES,
  DOWNED_TEAMMATE_SPAWN,
  type DownedTeammateState,
  type SeededClueNode,
} from '../data/p06MissionData.ts';
import { CORRIDOR_ANOMALIES, type CreatureMode } from '../utils/benchmarkLogic.ts';
import { kelvinToHexColor } from '../utils/p02Logic.ts';
import { createHospitalTextures, type ProceduralTextureSet } from './proceduralTextures.ts';

export interface FlickerLightRig {
  light: THREE.PointLight | null;
  tubeMesh: THREE.Mesh;
  tubeMat: THREE.MeshStandardMaterial;
  phase: number;
  baseIntensity: number;
  flickers: boolean;
}

export interface CreatureRig {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  eyeMat: THREE.MeshStandardMaterial;
}

export interface AnomalyVisual {
  id: string;
  group: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
}

export interface HospitalSceneBundle {
  scene: THREE.Scene;
  flashlight: THREE.SpotLight;
  flashlightTarget: THREE.Object3D;
  flashlightBeam: THREE.Mesh;
  flickerRigs: FlickerLightRig[];
  creature: CreatureRig;
  anomalies: AnomalyVisual[];
  dustPoints: THREE.Points;
  dustBasePositions: Float32Array;
  textures: ProceduralTextureSet;
  applyP02Lighting: (lighting: P02LightingConfig) => void;
  syncRemotePlayers: (
    players: ReplicatedPlayerState[],
    localPlayerId: string | null,
    dt: number,
  ) => void;
  syncDoors: (doors: ReplicatedDoorState[], dt: number) => void;
  applyParanormalAtmosphere: (
    breakerBlackout: boolean,
    shadowEvent: { active: boolean; x: number; z: number; opacity: number },
  ) => void;
  applyP06MissionState: (state: {
    clues: SeededClueNode[];
    flippedBreakers: ReadonlySet<string>;
    extractionUnlocked: boolean;
    downedTeammate: DownedTeammateState;
  }) => void;
  updateAtmosphere: (
    elapsed: number,
    creatureMode: CreatureMode,
    creatureMoving: boolean,
    creatureX: number,
    creatureZ: number,
    playerX: number,
    playerZ: number,
    scannedIds: ReadonlySet<string>,
  ) => number; // returns aggregate flicker intensity 0..1 for audio hum
  /**
   * 'reduced' switches off the two decorative window moonlight fills so every
   * lit pixel evaluates two fewer lights. Changing it recompiles shaders once.
   */
  setLightBudget: (budget: 'full' | 'reduced') => void;
  setFlashlightShadowSize: (size: number) => void;
  dispose: () => void;
}

export interface HospitalSceneOptions {
  /** Phones/tablets: cheaper texture filtering. */
  isTouch?: boolean;
}

function addContactShadow(
  parent: THREE.Object3D,
  tex: THREE.CanvasTexture,
  radiusX: number,
  radiusZ: number,
  x = 0,
  z = 0,
) {
  const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.015, z);
  parent.add(mesh);
}

function buildWallWithDoorway(
  length: number,
  height: number,
  doorCenterOffset: number,
  doorWidth: number,
  doorHeight: number,
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  wallThickness = 0.24,
): THREE.Group {
  const group = new THREE.Group();
  const halfLen = length / 2;
  const doorLeft = doorCenterOffset - doorWidth / 2;
  const doorRight = doorCenterOffset + doorWidth / 2;

  const seg1Len = doorLeft - -halfLen;
  if (seg1Len > 0.05) {
    const m1 = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, height, seg1Len), wallMat);
    m1.position.set(0, height / 2, -halfLen + seg1Len / 2);
    m1.receiveShadow = true;
    m1.castShadow = true;
    group.add(m1);
  }

  const seg2Len = halfLen - doorRight;
  if (seg2Len > 0.05) {
    const m2 = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, height, seg2Len), wallMat);
    m2.position.set(0, height / 2, doorRight + seg2Len / 2);
    m2.receiveShadow = true;
    m2.castShadow = true;
    group.add(m2);
  }

  // Header lintel above doorway
  const lintelH = height - doorHeight;
  if (lintelH > 0.05) {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, lintelH, doorWidth), wallMat);
    lintel.position.set(0, doorHeight + lintelH / 2, doorCenterOffset);
    lintel.receiveShadow = true;
    group.add(lintel);
  }

  // Solid wooden door jambs & lintel frame
  const jambL = new THREE.Mesh(new THREE.BoxGeometry(wallThickness + 0.06, doorHeight, 0.1), trimMat);
  jambL.position.set(0, doorHeight / 2, doorLeft + 0.05);
  group.add(jambL);

  const jambR = new THREE.Mesh(new THREE.BoxGeometry(wallThickness + 0.06, doorHeight, 0.1), trimMat);
  jambR.position.set(0, doorHeight / 2, doorRight - 0.05);
  group.add(jambR);

  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(wallThickness + 0.08, 0.12, doorWidth + 0.08), trimMat);
  topFrame.position.set(0, doorHeight + 0.02, doorCenterOffset);
  group.add(topFrame);

  // Partially ajar wooden hospital door hinged to one jamb
  const doorPivot = new THREE.Group();
  doorPivot.name = 'doorPivot';
  doorPivot.position.set(0, 0, doorLeft + 0.1);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorHeight - 0.06, doorWidth * 0.86), trimMat);
  doorLeaf.position.set(0, (doorHeight - 0.06) / 2, (doorWidth * 0.86) / 2);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  doorPivot.add(doorLeaf);
  // Swing open INWARD into the room so main corridor sightline stays unobstructed
  doorPivot.rotation.y = -1.25;
  group.add(doorPivot);

  return group;
}

/** Composite 8-part Rusted Hospital Bed (grounded at y = 0) */
function createHospitalBed(
  steelMat: THREE.Material,
  mattressMat: THREE.Material,
  pillowMat: THREE.Material,
  shadowTex: THREE.CanvasTexture,
): THREE.Group {
  const bed = new THREE.Group();

  // 4 corner posts
  const postGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.05, 8);
  const postCoords: [number, number][] = [
    [-0.48, -1.0],
    [0.48, -1.0],
    [-0.48, 1.0],
    [0.48, 1.0],
  ];
  for (const [px, pz] of postCoords) {
    const h = pz < 0 ? 1.15 : 0.88;
    const post = new THREE.Mesh(postGeo, steelMat);
    post.scale.y = h / 1.05;
    post.position.set(px, h / 2, pz);
    post.castShadow = true;
    bed.add(post);
  }

  // Headboard & footboard bars
  const headBar = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.045), steelMat);
  headBar.position.set(0, 1.12, -1.0);
  bed.add(headBar);

  const footBar = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.045), steelMat);
  footBar.position.set(0, 0.85, 1.0);
  bed.add(footBar);

  // Metal spring deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 2.02), steelMat);
  deck.position.set(0, 0.5, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  bed.add(deck);

  // Side safety rail (tilted)
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 1.2), steelMat);
  rail.position.set(0.5, 0.68, -0.1);
  bed.add(rail);

  // Stained mattress
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.19, 1.92), mattressMat);
  mattress.position.set(0, 0.635, 0);
  mattress.castShadow = true;
  mattress.receiveShadow = true;
  bed.add(mattress);

  // Rumpled pillow
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.11, 0.34), pillowMat);
  pillow.position.set(0.04, 0.78, -0.68);
  pillow.rotation.y = 0.14;
  bed.add(pillow);

  addContactShadow(bed, shadowTex, 0.72, 1.25);
  return bed;
}

/** Composite 5-part IV Drip Stand */
function createIvStand(steelMat: THREE.Material, bagMat: THREE.Material, shadowTex: THREE.CanvasTexture): THREE.Group {
  const stand = new THREE.Group();
  const base1 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.05), steelMat);
  base1.position.y = 0.04;
  const base2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.52), steelMat);
  base2.position.y = 0.04;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.85, 8), steelMat);
  pole.position.y = 0.95;
  pole.castShadow = true;
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.025), steelMat);
  hook.position.y = 1.86;
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.05), bagMat);
  bag.position.set(0.13, 1.7, 0);
  stand.add(base1, base2, pole, hook, bag);
  addContactShadow(stand, shadowTex, 0.36, 0.36);
  return stand;
}

/** Composite 7-part Wooden Office Desk with Drawers & Lamp */
function createOfficeDesk(
  woodMat: THREE.Material,
  metalMat: THREE.Material,
  paperMat: THREE.Material,
  shadowTex: THREE.CanvasTexture,
): THREE.Group {
  const desk = new THREE.Group();
  // Desktop slab
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.07, 0.82), woodMat);
  top.position.set(0, 0.76, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  desk.add(top);

  // Left & right drawer pedestals
  const leftPed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.74), woodMat);
  leftPed.position.set(-0.56, 0.36, 0);
  leftPed.castShadow = true;
  const rightPed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.74), woodMat);
  rightPed.position.set(0.56, 0.36, 0);
  rightPed.castShadow = true;
  desk.add(leftPed, rightPed);

  // Drawer metal pulls
  for (const side of [-0.56, 0.56]) {
    for (const dy of [0.22, 0.42, 0.6]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.03), metalMat);
      handle.position.set(side, dy, 0.38);
      desk.add(handle);
    }
  }

  // Scattered patient dossier folders
  const folder1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.36), paperMat);
  folder1.position.set(-0.18, 0.805, 0.05);
  folder1.rotation.y = 0.25;
  const folder2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.018, 0.34), paperMat);
  folder2.position.set(0.14, 0.805, -0.06);
  folder2.rotation.y = -0.35;
  desk.add(folder1, folder2);

  // Vintage desk lamp silhouette
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 10), metalMat);
  lampBase.position.set(0.54, 0.81, -0.2);
  const lampNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.32, 8), metalMat);
  lampNeck.position.set(0.54, 0.97, -0.2);
  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.12, 10), metalMat);
  lampShade.position.set(0.49, 1.12, -0.18);
  lampShade.rotation.z = 0.35;
  desk.add(lampBase, lampNeck, lampShade);

  addContactShadow(desk, shadowTex, 0.96, 0.55);
  return desk;
}

/** Composite 6-part Surgical Gurney (Room 103 Isolation) */
function createSurgicalGurney(steelMat: THREE.Material, padMat: THREE.Material, shadowTex: THREE.CanvasTexture): THREE.Group {
  const gurney = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 1.94), steelMat);
  top.position.set(0, 0.84, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 1.86), padMat);
  pad.position.set(0, 0.9, 0);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 1.56), steelMat);
  shelf.position.set(0, 0.3, 0);
  gurney.add(top, pad, shelf);

  const legGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.82, 8);
  for (const [lx, lz] of [
    [-0.32, -0.82],
    [0.32, -0.82],
    [-0.32, 0.82],
    [0.32, 0.82],
  ]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 0.42, lz);
    gurney.add(leg);
  }
  addContactShadow(gurney, shadowTex, 0.55, 1.12);
  return gurney;
}

/** Composite 5-part Wooden Corridor Bench */
function createCorridorBench(woodMat: THREE.Material, steelMat: THREE.Material, shadowTex: THREE.CanvasTexture): THREE.Group {
  const bench = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.85), woodMat);
  seat.position.set(0, 0.46, 0);
  seat.castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 1.85), woodMat);
  back.position.set(-0.2, 0.72, 0);
  bench.add(seat, back);
  for (const lz of [-0.74, 0.74]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.06), steelMat);
    leg.position.set(0, 0.22, lz);
    bench.add(leg);
  }
  addContactShadow(bench, shadowTex, 0.38, 1.05);
  return bench;
}

/** Composite 5-part Metal Filing / Medical Cabinet */
function createMetalCabinet(
  steelMat: THREE.Material,
  accentMat: THREE.Material,
  height: number,
  shadowTex: THREE.CanvasTexture,
): THREE.Group {
  const cab = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, height, 0.56), steelMat);
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  cab.add(body);

  const drawers = height > 1.5 ? 4 : 3;
  for (let i = 0; i < drawers; i++) {
    const y = 0.26 + i * ((height - 0.36) / drawers);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.02), accentMat);
    face.position.set(0, y, 0.285);
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.03), steelMat);
    pull.position.set(0, y + 0.03, 0.3);
    cab.add(face, pull);
  }
  addContactShadow(cab, shadowTex, 0.42, 0.4);
  return cab;
}

/** Composite 11-part Articulated Stalking Horror Creature ("The Forgotten") */
function createStalkingCreature(shadowTex: THREE.CanvasTexture): CreatureRig {
  const root = new THREE.Group();

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x3a3734,
    roughness: 0.86,
    metalness: 0.06,
  });
  const drapeMat = new THREE.MeshStandardMaterial({
    color: 0x16171a,
    roughness: 0.94,
    metalness: 0.04,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0x625a50,
    roughness: 0.65,
    metalness: 0.08,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xd9c79e,
    emissive: new THREE.Color(0xc8a363),
    emissiveIntensity: 0.65,
    roughness: 0.2,
  });

  // Legs pivoted at hip
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.16, 1.05, 0);
  const thighL = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.56, 8), drapeMat);
  thighL.position.y = -0.28;
  const shinL = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.54, 8), skinMat);
  shinL.position.set(0, -0.78, -0.04);
  leftLeg.add(thighL, shinL);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.16, 1.05, 0);
  const thighR = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.56, 8), drapeMat);
  thighR.position.y = -0.28;
  const shinR = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.54, 8), skinMat);
  shinR.position.set(0, -0.78, -0.04);
  rightLeg.add(thighR, shinR);

  // Hunched Torso + Ribcage Spine Detail
  const torso = new THREE.Group();
  torso.position.set(0, 1.05, 0);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.22), drapeMat);
  pelvis.position.y = 0.08;
  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.68, 9), drapeMat);
  chest.position.set(0, 0.52, 0.06);
  chest.rotation.x = 0.22;
  chest.castShadow = true;
  torso.add(pelvis, chest);

  // Spine vertebrae bumps along back
  for (let i = 0; i < 4; i++) {
    const vert = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.1), boneMat);
    vert.position.set(0, 0.28 + i * 0.14, -0.14 + i * 0.02);
    torso.add(vert);
  }

  // Gaunt elongated arms pivoted at shoulders
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.28, 0.78, 0.1);
  const upperL = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.56, 8), skinMat);
  upperL.position.y = -0.26;
  const foreL = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.025, 0.58, 8), skinMat);
  foreL.position.set(0, -0.74, 0.08);
  foreL.rotation.x = -0.28;
  leftArm.add(upperL, foreL);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 0.78, 0.1);
  const upperR = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.56, 8), skinMat);
  upperR.position.y = -0.26;
  const foreR = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.025, 0.58, 8), skinMat);
  foreR.position.set(0, -0.74, 0.08);
  foreR.rotation.x = -0.28;
  rightArm.add(upperR, foreR);

  // Tilted pale head with recessed glowing eyes
  const head = new THREE.Group();
  head.position.set(0, 0.92, 0.18);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.18, 8), skinMat);
  neck.position.y = 0.04;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), skinMat);
  skull.scale.set(0.88, 1.18, 0.95);
  skull.position.set(0, 0.2, 0.02);
  skull.castShadow = true;

  const eyeGeo = new THREE.SphereGeometry(0.022, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.052, 0.22, 0.135);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.052, 0.22, 0.135);
  head.add(neck, skull, eyeL, eyeR);

  torso.add(leftArm, rightArm, head);
  root.add(leftLeg, rightLeg, torso);

  addContactShadow(root, shadowTex, 0.52, 0.52);

  return { root, torso, head, leftArm, rightArm, leftLeg, rightLeg, eyeMat };
}

export function buildHospitalCorridorScene(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  options: HospitalSceneOptions = {},
): HospitalSceneBundle {
  const scene = new THREE.Scene();
  const decorativeFillLights: THREE.PointLight[] = [];
  scene.background = new THREE.Color(0x07090b);
  scene.fog = new THREE.FogExp2(0x07090b, 0.068);

  // Studio environment reflections (subtle dark room intensity so brushed steel glints)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  // 16× anisotropic filtering costs memory bandwidth mobile GPUs don't have; 4× is plenty there.
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const textures = createHospitalTextures(options.isTouch ? Math.min(4, maxAnisotropy) : maxAnisotropy);

  // Shared PBR Materials
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.wallMap,
    bumpMap: textures.wallBump,
    bumpScale: 0.04,
    roughness: 0.88,
    metalness: 0.04,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.floorMap,
    bumpMap: textures.floorBump,
    bumpScale: 0.025,
    roughness: 0.62,
    metalness: 0.08,
  });

  const roomFloorMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d3a,
    roughness: 0.72,
    metalness: 0.06,
  });

  const ceilMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.ceilingMap,
    roughness: 0.92,
    metalness: 0.02,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.woodMap,
    roughness: 0.78,
    metalness: 0.05,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.metalMap,
    roughness: 0.42,
    metalness: 0.78,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x22201d,
    roughness: 0.82,
    metalness: 0.12,
  });

  const mattressMat = new THREE.MeshStandardMaterial({
    color: 0x6e695c,
    roughness: 0.94,
    metalness: 0.0,
  });

  const pillowMat = new THREE.MeshStandardMaterial({
    color: 0x878072,
    roughness: 0.95,
    metalness: 0.0,
  });

  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xb7aa8d,
    roughness: 0.9,
    metalness: 0.0,
  });

  const cabinetAccentMat = new THREE.MeshStandardMaterial({
    color: 0x3b4445,
    roughness: 0.58,
    metalness: 0.45,
  });

  const padMat = new THREE.MeshStandardMaterial({
    color: 0x293334,
    roughness: 0.52,
    metalness: 0.1,
  });

  const bagMat = new THREE.MeshStandardMaterial({
    color: 0xaab8b3,
    roughness: 0.28,
    metalness: 0.05,
    transparent: true,
    opacity: 0.75,
  });

  // Ambient / Cool Moonlit Hemisphere Fill (deliberate warm/cool temperature contrast with tungsten flashlight)
  const hemi = new THREE.HemisphereLight(0x4b5c72, 0x1a1510, 0.55);
  scene.add(hemi);

  // ============================================================================
  // MAIN 30-METRE CORRIDOR SHELL (z = 0 to z = -30, width = 3.8m, height = 3.4m)
  // ============================================================================
  const CORRIDOR_LEN = 30;
  const CORRIDOR_W = 3.8;
  const CORRIDOR_H = 3.4;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CORRIDOR_W, CORRIDOR_LEN), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -CORRIDOR_LEN / 2);
  floor.receiveShadow = true;
  scene.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(CORRIDOR_W, CORRIDOR_LEN), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CORRIDOR_H, -CORRIDOR_LEN / 2);
  scene.add(ceiling);

  // Back wall behind spawn (z = 0)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(CORRIDOR_W + 0.5, CORRIDOR_H, 0.25), wallMat);
  backWall.position.set(0, CORRIDOR_H / 2, 0.12);
  scene.add(backWall);

  // Far end wall with Double Exit Doors (z = -30)
  const farWall = new THREE.Mesh(new THREE.BoxGeometry(CORRIDOR_W + 0.5, CORRIDOR_H, 0.25), wallMat);
  farWall.position.set(0, CORRIDOR_H / 2, -CORRIDOR_LEN - 0.12);
  farWall.receiveShadow = true;
  scene.add(farWall);

  // Double hospital exit doors at z = -29.9
  const exitFrame = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.55, 0.14), darkTrimMat);
  exitFrame.position.set(0, 1.28, -29.92);
  scene.add(exitFrame);

  for (const dx of [-0.49, 0.49]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.94, 2.42, 0.16), woodMat);
    leaf.position.set(dx, 1.22, -29.88);
    scene.add(leaf);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.08), steelMat);
    bar.position.set(dx, 1.05, -29.78);
    scene.add(bar);
  }

  // Illuminated EXIT sign over far double doors (shifts red -> emerald when extraction unlocks)
  const exitSignMat = new THREE.MeshStandardMaterial({
    color: 0x3b1010,
    emissive: new THREE.Color(0xc42c22),
    emissiveIntensity: 1.8,
    roughness: 0.35,
  });
  const exitSignBox = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.24, 0.14), exitSignMat);
  exitSignBox.position.set(0, 2.74, -29.82);
  scene.add(exitSignBox);

  const exitLight = new THREE.PointLight(0xd93829, 2.4, 9.5, 1.8);
  exitLight.position.set(0, 2.65, -28.8);
  scene.add(exitLight);

  // LEFT CORRIDOR WALL (x = -1.9) split into segments with Doorways at z = -7.2 (Room 101) and z = -23.2 (Room 103)
  const leftWallSeg1 = buildWallWithDoorway(15, CORRIDOR_H, 0.3, 1.65, 2.42, wallMat, woodMat);
  leftWallSeg1.position.set(-CORRIDOR_W / 2, 0, -7.5);
  scene.add(leftWallSeg1);

  const leftWallSeg2 = buildWallWithDoorway(15, CORRIDOR_H, -0.7, 1.65, 2.42, wallMat, woodMat);
  leftWallSeg2.position.set(-CORRIDOR_W / 2, 0, -22.5);
  scene.add(leftWallSeg2);

  // RIGHT CORRIDOR WALL (x = +1.9) with Doorway at z = -15.2 (Room 102)
  const rightWall = buildWallWithDoorway(30, CORRIDOR_H, -0.2, 1.65, 2.42, wallMat, woodMat);
  rightWall.position.set(CORRIDOR_W / 2, 0, -15);
  // Flip ajar door orientation on right wall
  rightWall.scale.x = -1;
  scene.add(rightWall);

  // Baseboards along corridor
  for (const side of [-1, 1]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, CORRIDOR_LEN), darkTrimMat);
    trim.position.set(side * (CORRIDOR_W / 2 - 0.12), 0.08, -CORRIDOR_LEN / 2);
    scene.add(trim);
  }

  // Barred recessed night windows along right wall at z = -4.2 and z = -25.8
  const moonlightMat = new THREE.MeshStandardMaterial({
    color: 0x16212e,
    emissive: new THREE.Color(0x18283a),
    emissiveIntensity: 0.65,
    roughness: 0.24,
    metalness: 0.25,
  });
  for (const wz of [-4.2, -25.8]) {
    const winGroup = new THREE.Group();
    winGroup.position.set(CORRIDOR_W / 2 - 0.13, 1.75, wz);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.56, 1.28), darkTrimMat);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 1.38), darkTrimMat);
    sill.position.set(-0.04, -0.78, 0);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.34), moonlightMat);
    pane.rotation.y = -Math.PI / 2;
    pane.position.x = -0.075;
    winGroup.add(frame, sill, pane);
    for (let b = -0.34; b <= 0.35; b += 0.22) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.38, 6), steelMat);
      bar.position.set(-0.085, 0, b);
      winGroup.add(bar);
    }
    for (const hy of [-0.36, 0.0, 0.36]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 1.1), darkTrimMat);
      cross.position.set(-0.085, hy, 0);
      winGroup.add(cross);
    }
    // P02 cool exterior moonlight spill (natural light falloff with zero flat-plane edges)
    const moonSpill = new THREE.PointLight(0x5279a8, 1.55, 6.8, 1.85);
    moonSpill.position.set(-0.65, 0.15, 0);
    winGroup.add(moonSpill);
    decorativeFillLights.push(moonSpill);

    scene.add(winGroup);
  }

  // P02 Wet Reflective Floor Puddles with soft feathered organic alpha edges
  const puddleCanvas = document.createElement('canvas');
  puddleCanvas.width = 128;
  puddleCanvas.height = 128;
  const pCtx = puddleCanvas.getContext('2d');
  if (pCtx) {
    pCtx.clearRect(0, 0, 128, 128);
    const blobs: [number, number, number][] = [
      [64, 64, 46],
      [48, 56, 30],
      [80, 70, 28],
      [60, 78, 24],
    ];
    for (const [bx, by, br] of blobs) {
      const grad = pCtx.createRadialGradient(bx, by, br * 0.12, bx, by, br);
      grad.addColorStop(0, 'rgba(255,255,255,0.85)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.38)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      pCtx.fillStyle = grad;
      pCtx.beginPath();
      pCtx.arc(bx, by, br, 0, Math.PI * 2);
      pCtx.fill();
    }
  }
  const puddleAlphaTex = new THREE.CanvasTexture(puddleCanvas);

  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x111519,
    alphaMap: puddleAlphaTex,
    roughness: 0.14,
    metalness: 0.22,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const puddlePlacements: [number, number, number, number][] = [
    [0.62, -4.4, 1.45, 1.05],
    [-0.45, -14.8, 1.25, 0.92],
    [0.52, -25.4, 1.55, 1.08],
  ];
  for (const [px, pz, rx, rz] of puddlePlacements) {
    const puddle = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.scale.set(rx, rz, 1);
    puddle.position.set(px, 0.008, pz);
    puddle.receiveShadow = true;
    scene.add(puddle);
  }

  // P02 Room Number Plaques (101, 102, 103) + Wall Emergency Electrical Breaker Box
  const plaqueTextures: THREE.CanvasTexture[] = [];
  const createPlaque = (label: string, x: number, z: number, rotY: number) => {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 64;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1b1d1c';
      ctx.fillRect(0, 0, 128, 64);
      ctx.strokeStyle = '#554d3d';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 120, 56);
      ctx.fillStyle = '#d5c7a6';
      ctx.font = '700 34px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 64, 34);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    plaqueTextures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.25 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.32), mat);
    mesh.position.set(x, 1.78, z);
    mesh.rotation.y = rotY;
    scene.add(mesh);
  };
  createPlaque('101', -CORRIDOR_W / 2 + 0.14, -5.95, 0);
  createPlaque('102', CORRIDOR_W / 2 - 0.14, -13.95, Math.PI);
  createPlaque('103', -CORRIDOR_W / 2 + 0.14, -21.95, 0);

  // P06 Dual-Switch Emergency Electrical Breaker Boxes (Aux Relay in Room 101 + Main Exit Breaker)
  interface BreakerPropRig {
    id: string;
    lever: THREE.Group;
    ledMat: THREE.MeshStandardMaterial;
  }
  const breakerRigs: BreakerPropRig[] = [];

  const createBreakerPanel = (
    id: string,
    x: number,
    y: number,
    z: number,
    rotY: number,
  ): BreakerPropRig => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 0.42), steelMat);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.3), darkTrimMat);
    collar.position.set(0.07, 0, 0);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xd99b43,
      emissive: new THREE.Color(0xd99b43),
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), ledMat);
    led.position.set(0.095, 0.16, 0.09);

    const lever = new THREE.Group();
    lever.position.set(0.09, -0.02, -0.05);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.18, 0.03), steelMat);
    arm.position.set(0.04, 0.07, 0);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.11), ledMat);
    handle.position.set(0.055, 0.15, 0);
    lever.add(arm, handle);
    lever.rotation.z = -0.65; // Down = off

    grp.add(box, collar, led, lever);
    scene.add(grp);
    return { id, lever, ledMat };
  };

  // Main Exit Breaker on left corridor wall near exit doors
  breakerRigs.push(
    createBreakerPanel(
      BREAKER_SWITCH_NODES[1].id,
      -CORRIDOR_W / 2 + 0.18,
      1.48,
      -28.3,
      0,
    ),
  );
  // Aux Relay Breaker inside Room 101 north wall near entrance
  breakerRigs.push(
    createBreakerPanel(
      BREAKER_SWITCH_NODES[0].id,
      -2.45,
      1.48,
      -4.66,
      -Math.PI / 2,
    ),
  );

  // P06 Downed Teammate Rig (BRAVO-2) in Room 102 Records Office
  const downedRig = new THREE.Group();
  downedRig.position.set(DOWNED_TEAMMATE_SPAWN.x, 0, DOWNED_TEAMMATE_SPAWN.z);
  const mateCoatMat = new THREE.MeshStandardMaterial({
    color: 0x2f3b4a,
    roughness: 0.8,
    metalness: 0.1,
  });
  const mateBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xd99b43,
    emissive: new THREE.Color(0xd99b43),
    emissiveIntensity: 1.6,
    roughness: 0.3,
  });
  const downedBodyGroup = new THREE.Group();
  const mateTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.92, 10), mateCoatMat);
  mateTorso.position.y = 0.46;
  const mateHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mateCoatMat);
  mateHead.position.y = 1.05;
  const mateBand = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 10), mateBeaconMat);
  mateBand.position.y = 0.86;
  downedBodyGroup.add(mateTorso, mateHead, mateBand);
  // Reclined posture on floor until stabilized
  downedBodyGroup.rotation.x = Math.PI * 0.44;
  downedBodyGroup.position.set(0, 0.22, -0.35);

  const rescueRingMat = new THREE.MeshBasicMaterial({
    color: 0xd99b43,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });
  const rescueRing = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.66, 24), rescueRingMat);
  rescueRing.rotation.x = -Math.PI / 2;
  rescueRing.position.y = 0.025;
  downedRig.add(downedBodyGroup, rescueRing);
  addContactShadow(downedRig, textures.contactShadowMap, 0.65, 0.72);
  scene.add(downedRig);

  // Overhead exposed hospital conduit pipes running full 30m length
  for (const px of [-1.25, 1.25, 1.42]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, CORRIDOR_LEN, 8), steelMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, CORRIDOR_H - 0.18, -CORRIDOR_LEN / 2);
    scene.add(pipe);
  }

  // Architectural ceiling cross-ribs every 5m for strong perspective depth
  for (let z = -3; z >= -28; z -= 5) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(CORRIDOR_W, 0.18, 0.24), darkTrimMat);
    beam.position.set(0, CORRIDOR_H - 0.09, z);
    scene.add(beam);
  }

  // Corridor props: Waiting bench & fallen medical cart against walls (keeping center path >= 2.6m wide!)
  const bench1 = createCorridorBench(woodMat, steelMat, textures.contactShadowMap);
  bench1.position.set(-1.52, 0, -13.2);
  scene.add(bench1);

  const bench2 = createCorridorBench(woodMat, steelMat, textures.contactShadowMap);
  bench2.position.set(1.52, 0, -21.4);
  bench2.rotation.y = Math.PI;
  scene.add(bench2);

  // ============================================================================
  // THREE FURNISHED ROOMS (IDENTICAL BENCHMARK ARCHITECTURE)
  // ============================================================================
  function buildRoomShell(centerX: number, centerZ: number, width: number, depth: number, openSide: 'east' | 'west') {
    const rFloor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), roomFloorMat);
    rFloor.rotation.x = -Math.PI / 2;
    rFloor.position.set(centerX, 0.004, centerZ);
    rFloor.receiveShadow = true;
    scene.add(rFloor);

    const rCeil = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilMat);
    rCeil.rotation.x = Math.PI / 2;
    rCeil.position.set(centerX, CORRIDOR_H, centerZ);
    scene.add(rCeil);

    // Outer back wall
    const outerX = openSide === 'east' ? centerX - width / 2 : centerX + width / 2;
    const outerWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, CORRIDOR_H, depth + 0.24), wallMat);
    outerWall.position.set(outerX, CORRIDOR_H / 2, centerZ);
    outerWall.receiveShadow = true;
    scene.add(outerWall);

    // North & South walls
    for (const dir of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(width, CORRIDOR_H, 0.24), wallMat);
      sideWall.position.set(centerX, CORRIDOR_H / 2, centerZ + dir * (depth / 2));
      sideWall.receiveShadow = true;
      scene.add(sideWall);
    }
  }

  // Room 101: Examination Ward (Left side: x in [-6.4, -1.9], z in [-10.0, -4.5])
  buildRoomShell(-4.15, -7.25, 4.5, 5.5, 'east');
  const bed101 = createHospitalBed(steelMat, mattressMat, pillowMat, textures.contactShadowMap);
  bed101.position.set(-4.8, 0, -8.3);
  bed101.rotation.y = Math.PI / 2;
  scene.add(bed101);

  const iv101 = createIvStand(steelMat, bagMat, textures.contactShadowMap);
  iv101.position.set(-4.1, 0, -9.2);
  scene.add(iv101);

  const cab101 = createMetalCabinet(steelMat, cabinetAccentMat, 1.15, textures.contactShadowMap);
  cab101.position.set(-5.7, 0, -5.6);
  cab101.rotation.y = Math.PI / 2;
  scene.add(cab101);

  // Room 102: Records & Observation Office (Right side: x in [1.9, 6.4], z in [-18.0, -12.5])
  buildRoomShell(4.15, -15.25, 4.5, 5.5, 'west');
  const desk102 = createOfficeDesk(woodMat, steelMat, paperMat, textures.contactShadowMap);
  desk102.position.set(4.65, 0, -15.2);
  desk102.rotation.y = -Math.PI / 2;
  scene.add(desk102);

  const cab102a = createMetalCabinet(steelMat, cabinetAccentMat, 1.65, textures.contactShadowMap);
  cab102a.position.set(5.75, 0, -13.4);
  cab102a.rotation.y = -Math.PI / 2;
  const cab102b = createMetalCabinet(steelMat, cabinetAccentMat, 1.65, textures.contactShadowMap);
  cab102b.position.set(5.75, 0, -17.0);
  cab102b.rotation.y = -Math.PI / 2;
  scene.add(cab102a, cab102b);

  // Room 103: Isolation & Morgue Prep (Left side: x in [-6.4, -1.9], z in [-26.0, -20.5])
  buildRoomShell(-4.15, -23.25, 4.5, 5.5, 'east');
  const gurney103 = createSurgicalGurney(steelMat, padMat, textures.contactShadowMap);
  gurney103.position.set(-4.7, 0, -23.3);
  gurney103.rotation.y = Math.PI / 2;
  scene.add(gurney103);

  const locker103 = createMetalCabinet(steelMat, cabinetAccentMat, 1.95, textures.contactShadowMap);
  locker103.position.set(-5.8, 0, -21.4);
  locker103.rotation.y = Math.PI / 2;
  scene.add(locker103);

  const iv103 = createIvStand(steelMat, bagMat, textures.contactShadowMap);
  iv103.position.set(-3.4, 0, -25.0);
  scene.add(iv103);

  // ============================================================================
  // FLICKERING FLUORESCENT FIXTURES (3 ACTIVE POINT LIGHTS + 2 EMISSIVE FIXTURES)
  // ============================================================================
  const flickerRigs: FlickerLightRig[] = [];
  const fixturePositions: { z: number; hasLight: boolean; flickers: boolean }[] = [
    { z: -4.5, hasLight: true, flickers: false },
    { z: -10.5, hasLight: true, flickers: true },
    { z: -16.5, hasLight: false, flickers: true },
    { z: -22.5, hasLight: true, flickers: true },
    { z: -27.2, hasLight: false, flickers: false },
  ];

  fixturePositions.forEach((fp, idx) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 1.35), darkTrimMat);
    housing.position.set(0, CORRIDOR_H - 0.14, fp.z);
    scene.add(housing);

    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xd8e2dc,
      emissive: new THREE.Color(0xc5d6c8),
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 1.24), tubeMat);
    tube.position.set(0, CORRIDOR_H - 0.19, fp.z);
    scene.add(tube);

    let pt: THREE.PointLight | null = null;
    if (fp.hasLight) {
      pt = new THREE.PointLight(0xd2ddd2, 2.2, 11.5, 1.7);
      pt.position.set(0, CORRIDOR_H - 0.35, fp.z);
      scene.add(pt);
    }

    flickerRigs.push({
      light: pt,
      tubeMesh: tube,
      tubeMat,
      phase: idx * 2.17 + 0.4,
      baseIntensity: 2.1,
      flickers: fp.flickers,
    });
  });

  // ============================================================================
  // PARANORMAL ANOMALY BEACONS (3 ROOMS TO SCAN)
  // ============================================================================
  const anomalies: AnomalyVisual[] = CORRIDOR_ANOMALIES.map((anom) => {
    const group = new THREE.Group();
    group.position.set(anom.x, anom.y, anom.z);

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xe6b45c,
      emissive: new THREE.Color(0xd99b43),
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), beaconMat);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.015, 8, 24),
      beaconMat,
    );
    ring.rotation.x = Math.PI / 2;
    group.add(core, ring);
    scene.add(group);
    return { id: anom.id, group, beaconMat, ring };
  });

  // ============================================================================
  // PLAYER DYNAMIC FLASHLIGHT RIG (1 SHADOW CASTER ON GPU)
  // ============================================================================
  const flashlight = new THREE.SpotLight(0xffe4b8, 22.0, 28, Math.PI / 4.6, 0.82, 1.45);
  flashlight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    flashlight.shadow.mapSize.width = 1024;
    flashlight.shadow.mapSize.height = 1024;
    flashlight.shadow.camera.near = 0.25;
    flashlight.shadow.camera.far = 26;
    flashlight.shadow.bias = -0.0005;
    flashlight.shadow.normalBias = 0.02;
  }
  const flashlightTarget = new THREE.Object3D();
  scene.add(flashlight);
  scene.add(flashlightTarget);
  flashlight.target = flashlightTarget;

  // Keep an empty invisible anchor for flashlightBeam API compatibility (eliminates harsh flat cone edge)
  const flashlightBeam = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  flashlightBeam.visible = false;
  scene.add(flashlightBeam);

  // ============================================================================
  // DRIFTING DUST MOTES (ZERO-GC POOLED BUFFER, SOFT CIRCULAR SPRITES)
  // ============================================================================
  const dustCount = 56;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustBasePositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const x = (Math.random() - 0.5) * 3.4;
    const y = 0.4 + Math.random() * 2.6;
    const z = -1.0 - Math.random() * 28.0;
    dustPositions[i * 3] = x;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = z;
    dustBasePositions[i * 3] = x;
    dustBasePositions[i * 3 + 1] = y;
    dustBasePositions[i * 3 + 2] = z;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xd9cfb8,
    map: textures.dustSpriteMap,
    size: 0.085,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  // ============================================================================
  // ANIMATED STALKING CREATURE
  // ============================================================================
  const creature = createStalkingCreature(textures.contactShadowMap);
  creature.root.position.set(0, 0, -21.5);
  scene.add(creature.root);

  // ============================================================================
  // P05 STEALTH HIDING LOCKERS & SHADOW SILHOUETTE APPARITION
  // ============================================================================
  const lockerBodyMat = new THREE.MeshStandardMaterial({
    color: 0x262e33,
    roughness: 0.68,
    metalness: 0.45,
  });
  const lockerAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd99b43,
    emissive: new THREE.Color(0xd99b43),
    emissiveIntensity: 0.4,
    roughness: 0.4,
    metalness: 0.5,
  });

  for (const spot of CORRIDOR_HIDING_SPOTS) {
    if (spot.kind === 'locker') {
      const lockerGroup = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.86, 2.05, 0.72), lockerBodyMat);
      shell.position.y = 1.025;
      shell.receiveShadow = true;
      const louver1 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.04), steelMat);
      louver1.position.set(0, 1.66, 0.36);
      const louver2 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.04), steelMat);
      louver2.position.set(0, 1.56, 0.36);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), lockerAccentMat);
      latch.position.set(0.28, 1.12, 0.36);
      lockerGroup.add(shell, louver1, louver2, latch);
      lockerGroup.position.set(spot.x, 0, spot.z);
      lockerGroup.rotation.y = spot.x < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      addContactShadow(lockerGroup, textures.contactShadowMap, 0.55, 0.55);
      scene.add(lockerGroup);
    } else {
      // Subtle floor shelter marker beside the Isolation 103 iron bed
      const marker = new THREE.Mesh(
        new THREE.RingGeometry(0.24, 0.3, 18),
        new THREE.MeshBasicMaterial({
          color: 0xd99b43,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
        }),
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(spot.entryX, 0.02, spot.entryZ);
      scene.add(marker);
    }
  }

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050608,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const shadowEyeMat = new THREE.MeshBasicMaterial({
    color: 0xe6e0d4,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const shadowApparition = new THREE.Group();
  const sBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 1.68, 10), shadowMat);
  sBody.position.y = 0.88;
  const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), shadowMat);
  sHead.position.y = 1.84;
  const sEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), shadowEyeMat);
  sEyeL.position.set(-0.05, 1.86, 0.13);
  const sEyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), shadowEyeMat);
  sEyeR.position.set(0.05, 1.86, 0.13);
  shadowApparition.add(sBody, sHead, sEyeL, sEyeR);
  shadowApparition.visible = false;
  scene.add(shadowApparition);

  // ============================================================================
  // P04 REPLICATED CO-OP INVESTIGATORS & SYNCHRONIZED DOOR PIVOTS
  // ============================================================================
  const doorPivots: Record<ReplicatedDoorState['id'], THREE.Object3D | undefined> = {
    'door-101': leftWallSeg1.getObjectByName('doorPivot'),
    'door-102': rightWall.getObjectByName('doorPivot'),
    'door-103': leftWallSeg2.getObjectByName('doorPivot'),
  };

  interface RemoteAvatarRig {
    root: THREE.Group;
    torchCone: THREE.Mesh;
    torchLensMat: THREE.MeshStandardMaterial;
    labelTex: THREE.CanvasTexture;
  }
  const remoteAvatars = new Map<string, RemoteAvatarRig>();

  const createRemoteAvatar = (p: ReplicatedPlayerState): RemoteAvatarRig => {
    const root = new THREE.Group();
    const coatMat = new THREE.MeshStandardMaterial({
      color: 0x353e4d,
      roughness: 0.78,
      metalness: 0.12,
    });
    const accentColor = new THREE.Color(p.colorHex || '#D99B43');
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.65,
      roughness: 0.45,
      metalness: 0.2,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.24, 10), coatMat);
    body.position.y = 0.72;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.09, 10), accentMat);
    collar.position.y = 1.32;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), coatMat);
    head.position.y = 1.54;
    const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.24, 8), steelMat);
    torchBody.rotation.x = Math.PI / 2;
    torchBody.position.set(0.24, 1.28, -0.22);

    const torchLensMat = new THREE.MeshStandardMaterial({
      color: 0xffe4b8,
      emissive: new THREE.Color(0xffe0a8),
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 8), torchLensMat);
    lens.position.set(0.24, 1.28, -0.345);
    lens.rotation.y = Math.PI;

    // Zero-recompile soft volumetric flashlight beam cone
    const coneGeo = new THREE.ConeGeometry(0.68, 3.2, 12, 1, true);
    coneGeo.translate(0, -1.6, 0);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffdca4,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const torchCone = new THREE.Mesh(coneGeo, coneMat);
    torchCone.position.set(0.24, 1.28, -0.35);

    // Callsign badge sprite above teammate
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 64;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(10,12,16,0.88)';
      ctx.fillRect(8, 8, 240, 48);
      ctx.strokeStyle = p.colorHex || '#D99B43';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, 240, 48);
      ctx.fillStyle = '#F5F3EE';
      ctx.font = '700 24px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.callsign.slice(0, 14), 128, 33);
    }
    const labelTex = new THREE.CanvasTexture(cv);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.scale.set(0.95, 0.24, 1);
    labelSprite.position.set(0, 1.94, 0);

    addContactShadow(root, textures.contactShadowMap, 0.44, 0.44);
    root.add(body, collar, head, torchBody, lens, torchCone, labelSprite);
    root.position.set(p.x, 0, p.z);
    root.rotation.y = p.yaw;
    scene.add(root);
    return { root, torchCone, torchLensMat, labelTex };
  };

  const syncRemotePlayers = (
    players: ReplicatedPlayerState[],
    localPlayerId: string | null,
    dt: number,
  ) => {
    const activeIds = new Set<string>();
    for (const p of players) {
      if (p.playerId === localPlayerId || p.status !== 'connected') continue;
      activeIds.add(p.playerId);
      let rig = remoteAvatars.get(p.playerId);
      if (!rig) {
        rig = createRemoteAvatar(p);
        remoteAvatars.set(p.playerId, rig);
      }
      const alpha = Math.min(1, dt * 12);
      rig.root.position.x = THREE.MathUtils.lerp(rig.root.position.x, p.x, alpha);
      rig.root.position.z = THREE.MathUtils.lerp(rig.root.position.z, p.z, alpha);
      rig.root.scale.y = THREE.MathUtils.lerp(
        rig.root.scale.y,
        p.isCrouching ? 0.72 : 1.0,
        alpha,
      );
      rig.root.rotation.y = p.yaw;
      rig.torchCone.visible = p.flashlightOn;
      rig.torchLensMat.emissiveIntensity = p.flashlightOn ? 2.2 : 0.05;
    }

    for (const [id, rig] of remoteAvatars.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(rig.root);
        rig.labelTex.dispose();
        remoteAvatars.delete(id);
      }
    }
  };

  const syncDoors = (doors: ReplicatedDoorState[], dt: number) => {
    for (const d of doors) {
      const pivot = doorPivots[d.id];
      if (!pivot) continue;
      const targetRot = d.isOpen ? -1.25 : 0;
      pivot.rotation.y = THREE.MathUtils.damp(pivot.rotation.y, targetRot, 8, dt);
    }
  };

  let activeFlickerSeverity = 0.78;
  let breakerBlackoutActive = false;
  let coldSpotClueId: string | null = null;

  const applyParanormalAtmosphere = (
    breakerBlackout: boolean,
    shadowEvent: { active: boolean; x: number; z: number; opacity: number },
  ) => {
    breakerBlackoutActive = breakerBlackout;
    shadowApparition.visible = shadowEvent.active && shadowEvent.opacity > 0.02;
    if (shadowApparition.visible) {
      shadowApparition.position.set(shadowEvent.x, 0, shadowEvent.z);
      shadowMat.opacity = shadowEvent.opacity * 0.88;
      shadowEyeMat.opacity = shadowEvent.opacity * 0.92;
    }
  };

  const applyP06MissionState = (state: {
    clues: SeededClueNode[];
    flippedBreakers: ReadonlySet<string>;
    extractionUnlocked: boolean;
    downedTeammate: DownedTeammateState;
  }) => {
    coldSpotClueId =
      state.clues.find((c) => c.evidenceType === 'Thermal Cold Spot')?.id ?? null;

    // 1. Reposition 3 anomaly beacons to match seeded contract clues
    for (let i = 0; i < anomalies.length; i++) {
      const clue = state.clues[i];
      if (!clue) continue;
      anomalies[i].group.position.set(clue.x, clue.y, clue.z);
    }

    // 2. Update dual-switch breaker levers & status LEDs
    for (const rig of breakerRigs) {
      const engaged = state.flippedBreakers.has(rig.id);
      rig.lever.rotation.z = engaged ? 0.52 : -0.65;
      rig.ledMat.color.setHex(engaged ? 0x6ab882 : 0xd99b43);
      rig.ledMat.emissive.setHex(engaged ? 0x4ca86c : 0xd99b43);
    }

    // 3. Update far exit door sign & glow (Red locked -> Emerald extraction unlocked)
    if (state.extractionUnlocked) {
      exitSignMat.color.setHex(0x123b24);
      exitSignMat.emissive.setHex(0x4cb878);
      exitLight.color.setHex(0x52c482);
    } else {
      exitSignMat.color.setHex(0x3b1010);
      exitSignMat.emissive.setHex(0xc42c22);
      exitLight.color.setHex(0xd93829);
    }

    // 4. Update downed teammate rig visibility & posture
    if (state.downedTeammate.lost) {
      downedRig.visible = false;
    } else if (state.downedTeammate.rescued) {
      downedRig.visible = true;
      downedBodyGroup.rotation.x = 0;
      downedBodyGroup.position.set(0, 0, 0);
      rescueRing.visible = false;
      mateBeaconMat.color.setHex(0x6ab882);
      mateBeaconMat.emissive.setHex(0x4ca86c);
    } else if (state.downedTeammate.active) {
      downedRig.visible = true;
      downedBodyGroup.rotation.x = Math.PI * 0.44;
      downedBodyGroup.position.set(0, 0.22, -0.35);
      rescueRing.visible = true;
      rescueRingMat.color.setHex(
        state.downedTeammate.rescueProgressPct > 0 ? 0x6ab882 : 0xd99b43,
      );
      mateBeaconMat.color.setHex(0xd99b43);
      mateBeaconMat.emissive.setHex(0xd99b43);
    } else {
      downedRig.visible = false;
    }
  };

  const applyP02Lighting = (lighting: P02LightingConfig) => {
    hemi.intensity = lighting.ambientGiIntensity;
    scene.environmentIntensity = lighting.reflectionIntensity;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = lighting.fogDensity;
    }
    flashlight.color.setHex(kelvinToHexColor(lighting.flashlightColorTempK));
    flashlight.angle = THREE.MathUtils.degToRad(lighting.flashlightConeDeg);
    dustMat.opacity = 0.06 + lighting.dustDensity * 0.52;
    dustPoints.visible = lighting.dustDensity > 0.02;
    activeFlickerSeverity = lighting.flickerSeverity;
  };

  const updateAtmosphere = (
    elapsed: number,
    creatureMode: CreatureMode,
    creatureMoving: boolean,
    creatureX: number,
    creatureZ: number,
    playerX: number,
    playerZ: number,
    scannedIds: ReadonlySet<string>,
  ): number => {
    // 1. Fluorescent flicker modulation scaled by P02 flicker severity & P05 breaker blackout
    let flickerSum = 0;
    for (let i = 0; i < flickerRigs.length; i++) {
      const rig = flickerRigs[i];
      let factor = 0.85;
      if (breakerBlackoutActive) {
        factor = 0.02;
      } else if (rig.flickers) {
        const wave =
          Math.sin(elapsed * 19 + rig.phase) *
          Math.sin(elapsed * 7.3 + rig.phase * 1.7) *
          Math.cos(elapsed * 2.1 + rig.phase);
        const rawFactor = wave > 0.32 ? 0.12 : wave > 0.05 ? 0.55 : 0.95;
        factor = 0.92 * (1 - activeFlickerSeverity) + rawFactor * activeFlickerSeverity;
      } else {
        factor = 0.82 + Math.sin(elapsed * 2.2 + rig.phase) * 0.08 * activeFlickerSeverity;
      }
      if (rig.light) {
        rig.light.intensity = rig.baseIntensity * factor;
      }
      rig.tubeMat.emissiveIntensity = breakerBlackoutActive ? 0.02 : 0.25 + factor * 1.35;
      flickerSum += factor;
    }

    // 2. Dust mote drift
    const posAttr = dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < dustCount; i++) {
      arr[i * 3] = dustBasePositions[i * 3] + Math.sin(elapsed * 0.45 + i) * 0.12;
      arr[i * 3 + 1] = dustBasePositions[i * 3 + 1] + Math.cos(elapsed * 0.35 + i * 1.3) * 0.08;
    }
    posAttr.needsUpdate = true;

    // 3. Anomalies rotation & scanned visual confirmation
    for (let i = 0; i < anomalies.length; i++) {
      const a = anomalies[i];
      const scanned = scannedIds.has(a.id);
      a.group.rotation.y = elapsed * (scanned ? 0.5 : 1.8);
      a.ring.rotation.z = elapsed * 1.2;
      if (scanned) {
        a.beaconMat.color.setHex(0x4b9e78);
        a.beaconMat.emissive.setHex(0x2d7a58);
        a.beaconMat.emissiveIntensity = 0.7;
      } else if (a.id === coldSpotClueId) {
        a.beaconMat.color.setHex(0x7cc4f0);
        a.beaconMat.emissive.setHex(0x4ea3d9);
        a.beaconMat.emissiveIntensity = 1.45 + Math.sin(elapsed * 5 + i) * 0.4;
      } else {
        a.beaconMat.color.setHex(0xe6b45c);
        a.beaconMat.emissive.setHex(0xd99b43);
        a.beaconMat.emissiveIntensity = 1.4 + Math.sin(elapsed * 5 + i) * 0.4;
      }
    }

    // 4. Creature articulated animation
    creature.root.position.set(creatureX, 0, creatureZ);
    const lookAngle = Math.atan2(playerX - creatureX, playerZ - creatureZ);
    creature.root.rotation.y = lookAngle;

    const gaitSpeed = creatureMode === 'hunt' ? 9.5 : creatureMode === 'investigate' ? 6.0 : 3.8;
    const gaitAmp = creatureMoving ? (creatureMode === 'hunt' ? 0.45 : 0.28) : 0.04;
    const swing = Math.sin(elapsed * gaitSpeed) * gaitAmp;

    creature.leftLeg.rotation.x = swing;
    creature.rightLeg.rotation.x = -swing;
    creature.leftArm.rotation.x = -swing * 0.75 - (creatureMode === 'hunt' ? 0.65 : 0.15);
    creature.rightArm.rotation.x = swing * 0.75 - (creatureMode === 'hunt' ? 0.65 : 0.15);
    creature.torso.position.y = 1.05 + Math.abs(Math.cos(elapsed * gaitSpeed)) * 0.04;
    creature.torso.rotation.z = Math.sin(elapsed * gaitSpeed * 0.5) * 0.08;

    // Head twitch telegraph when investigating or hunting
    const twitch = creatureMode === 'hunt' ? Math.sin(elapsed * 24) * 0.22 : Math.sin(elapsed * 1.6) * 0.12;
    creature.head.rotation.z = 0.22 + twitch;
    creature.eyeMat.emissive.setHex(creatureMode === 'hunt' ? 0xd93829 : 0xc8a363);
    creature.eyeMat.emissiveIntensity = creatureMode === 'hunt' ? 2.2 : 0.75;

    return flickerSum / flickerRigs.length;
  };

  const dispose = () => {
    textures.dispose();
    envTex.dispose();
    puddleAlphaTex.dispose();
    plaqueTextures.forEach((t) => t.dispose());
    remoteAvatars.forEach((rig) => rig.labelTex.dispose());
    remoteAvatars.clear();
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    scene,
    flashlight,
    flashlightTarget,
    flashlightBeam,
    flickerRigs,
    creature,
    anomalies,
    dustPoints,
    dustBasePositions,
    textures,
    applyP02Lighting,
    syncRemotePlayers,
    syncDoors,
    applyParanormalAtmosphere,
    applyP06MissionState,
    updateAtmosphere,
    setLightBudget: (budget) => {
      for (const light of decorativeFillLights) light.visible = budget === 'full';
    },
    setFlashlightShadowSize: (size) => {
      const shadow = flashlight.shadow;
      if (shadow.mapSize.width === size) return;
      shadow.mapSize.set(size, size);
      // The existing render target has the old size; three.js recreates it on next render.
      shadow.map?.dispose();
      shadow.map = null;
    },
    dispose,
  };
}

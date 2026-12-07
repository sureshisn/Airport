import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  AircraftFlightPhase,
  AircraftTurnaroundState,
  ApronBaySpec,
  AtcHoldReason,
  CameraPresetConfig,
  CameraPresetId,
  EnvironmentMode,
  InspectableAssetData,
  SimulationSnapshot,
  TugState,
  TurnaroundMilestone,
  TurnaroundStage,
} from '../types/airport';
import { createApronTextures, type TextureBundle } from './textures';
import { AtmosphereController } from '../lighting/AtmosphereController';
import { buildAirbusAircraft, type AircraftRig } from '../components/aircraftBuilder';
import {
  buildServiceRoadVehicle,
  buildStandGse,
  type MovingServiceVehicle,
  type StandGseRig,
} from '../components/groundEquipmentBuilder';
import { buildMaaApronEnvironment, MAA_LAYOUT } from './maaApronLayout';
import { buildBayFlightPaths, type BayFlightPaths } from './airfieldRouting';

export const CAMERA_PRESETS: CameraPresetConfig[] = [
  {
    id: 'overview',
    hotkey: '1',
    label: 'Tower Overview',
    shortLabel: 'Tower',
    description: 'High-angle view of RWY 07/25, Taxiway B, Taxi Lane H & Apron A stands',
  },
  {
    id: 'wingwalk',
    hotkey: '2',
    label: 'Wingwalk View',
    shortLabel: 'Wingwalk',
    description: 'Ground-level perspective tracking wingtip clearance & marshalers',
  },
  {
    id: 'nose',
    hotkey: '3',
    label: 'Cockpit / Nose Bay',
    shortLabel: 'Nose Bay',
    description: 'Tracks nose-wheel chocks, pushback tug coupling & 400Hz GPU',
  },
  {
    id: 'baggage',
    hotkey: '4',
    label: 'Baggage Hold (Aft)',
    shortLabel: 'Aft Hold',
    description: 'Close-up of lower aft cargo hold turnaround & belt loader',
  },
  {
    id: 'orbit',
    hotkey: '5',
    label: 'Free Orbit',
    shortLabel: 'Orbit',
    description: 'Unrestricted 3D pan, zoom & rotate across MAA',
  },
];

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function buildMilestones(stage: TurnaroundStage, is321: boolean): TurnaroundMilestone[] {
  const targetOffset = is321 ? 45 : 35;
  return [
    {
      id: 'in-block',
      label: 'On-Blocks & Wheel Chocks',
      code: 'CHOCKS',
      targetOffsetMin: 'T+01m',
      completed: stage !== 'arrival',
      active: stage === 'arrival',
    },
    {
      id: 'gpu',
      label: '400Hz GPU & Ground Air',
      code: 'GPU',
      targetOffsetMin: 'T+03m',
      completed: stage !== 'arrival',
      active: stage === 'servicing',
    },
    {
      id: 'baggage',
      label: is321 ? 'Aft/Bulk Hold ULD Ops' : 'Aft Cargo Belt Offload/Load',
      code: 'CARGO',
      targetOffsetMin: is321 ? 'T+24m' : 'T+18m',
      completed: stage === 'departure-ready',
      active: stage === 'servicing',
    },
    {
      id: 'wingwalk',
      label: 'Tug Pushback & ACB Strobe',
      code: 'PUSH/ACB',
      targetOffsetMin: `T+${targetOffset - 2}m`,
      completed: false,
      active: stage === 'departure-ready',
    },
  ];
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

interface ActiveAircraftRuntime {
  id: string;
  priorityOrder: number;
  bay: ApronBaySpec;
  rig: AircraftRig;
  gse: StandGseRig;
  paths: BayFlightPaths;
  phase: AircraftFlightPhase;
  tugState: TugState;
  routeProgress: number;
  speedMps: number;
  noseSteerRad: number;
  phaseTimer: number;
  tugTimer: number;
  pushbackRequested: boolean;
  pushbackRequestedAt: number;
  stagedWorldPos: THREE.Vector3;
  approachStartPos: THREE.Vector3;
  disconnectStartPos: THREE.Vector3;
  tugReturnCurve: THREE.CatmullRomCurve3 | null;
}

function createInitialAircraftStates(): Record<string, AircraftTurnaroundState> {
  return {
    a320: {
      id: 'a320',
      registration: 'VT-MAA',
      flightNumber: '6E 412',
      variant: 'A320',
      bayNumber: 24,
      apronLabel: 'Apron A (T1) · PB 24',
      route: 'BOM → MAA → BLR',
      flightPhase: 'taxi-in',
      stage: 'arrival',
      tugState: 'staged',
      atcHoldReason: 'NONE',
      groundSpeedKts: 14,
      locationLabel: 'Taxi Lane H → PB 24',
      acbActive: true,
      chocksInstalled: false,
      gpuConnected: false,
      gpuVoltage: 'STANDBY',
      wingwalkCleared: true,
      aftHoldStatus: 'Taxiing Into Stand PB 24',
      aftHoldLoadKg: 2480,
      fwdHoldLoadKg: 1920,
      fuelKg: 6850,
      elapsedMinutes: 0,
      targetMinutes: 35,
      milestones: buildMilestones('arrival', false),
    },
    a321: {
      id: 'a321',
      registration: 'VT-SIA',
      flightNumber: '6E 709',
      variant: 'A321',
      bayNumber: 47,
      apronLabel: 'Apron A North · PB 47',
      route: 'DEL → MAA → SIN',
      flightPhase: 'on-stand',
      stage: 'servicing',
      tugState: 'staged',
      atcHoldReason: 'NONE',
      groundSpeedKts: 0,
      locationLabel: 'On Blocks · PB 47',
      acbActive: false,
      chocksInstalled: true,
      gpuConnected: true,
      gpuVoltage: '115V / 400Hz',
      wingwalkCleared: false,
      aftHoldStatus: 'Belt Loader Active (ULD/Bulk)',
      aftHoldLoadKg: 4120,
      fwdHoldLoadKg: 3250,
      fuelKg: 11400,
      elapsedMinutes: 21,
      targetMinutes: 45,
      milestones: buildMilestones('servicing', true),
    },
    'a320-t2': {
      id: 'a320-t2',
      registration: 'VT-INT',
      flightNumber: 'AI 542',
      variant: 'A320',
      bayNumber: 29,
      apronLabel: 'Apron A (T2) · PB 29',
      route: 'DXB → MAA → HYD',
      flightPhase: 'pushback',
      stage: 'departure-ready',
      tugState: 'approaching',
      atcHoldReason: 'NONE',
      groundSpeedKts: 3,
      locationLabel: 'Pushback Tug Coupling · PB 29',
      acbActive: true,
      chocksInstalled: false,
      gpuConnected: false,
      gpuVoltage: 'DISCONNECTED',
      wingwalkCleared: true,
      aftHoldStatus: 'Hold Doors Secured (Closed)',
      aftHoldLoadKg: 2640,
      fwdHoldLoadKg: 2100,
      fuelKg: 8200,
      elapsedMinutes: 34,
      targetMinutes: 35,
      milestones: buildMilestones('departure-ready', false),
    },
  };
}

export class AirportSimulationEngine {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snap: SimulationSnapshot) => void;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly clock: THREE.Clock;
  private readonly textures: TextureBundle;
  private readonly atmosphere: AtmosphereController;
  private readonly envTexture: THREE.Texture;

  private readonly runtimes = new Map<string, ActiveAircraftRuntime>();
  private readonly movingVehicles: MovingServiceVehicle[] = [];
  private readonly serviceRoadCurve: THREE.CatmullRomCurve3;
  private readonly interactiveObjects: THREE.Object3D[] = [];
  private readonly selectionReticle: THREE.Mesh;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private aircraftStates: Record<string, AircraftTurnaroundState>;
  private environmentMode: EnvironmentMode = 'day';
  private cameraPreset: CameraPresetId = 'overview';
  private focusedAircraftId = 'a320';
  private simSpeed: 1 | 2 | 4 = 1;
  private selectedAssetId: string | null =
    typeof window !== 'undefined' && window.innerWidth < 768 ? null : 'a320:aircraft';
  private hoveredAssetId: string | null = null;

  private isTransitioningCamera = false;
  private readonly desiredCamPos = new THREE.Vector3(-48, 134, 198);
  private readonly desiredTarget = new THREE.Vector3(22, 2, -26);

  private rafId = 0;
  private fenceTimerId: number | null = null;
  private disposed = false;
  private elapsedTime = 0;
  private lastSnapshotEmit = 0;
  private resizeObserver: ResizeObserver;

  // Reusable zero-GC scratch objects
  private readonly _vPos = new THREE.Vector3();
  private readonly _vTan = new THREE.Vector3();
  private readonly _vTanAhead = new THREE.Vector3();
  private readonly _vRight = new THREE.Vector3();
  private readonly _vUp = new THREE.Vector3(0, 1, 0);
  private readonly _vFwd = new THREE.Vector3();
  private readonly _vNoseWorld = new THREE.Vector3();
  private readonly _vTugTarget = new THREE.Vector3();
  private readonly _vCamDesired = new THREE.Vector3();
  private readonly _vTargetDesired = new THREE.Vector3();

  constructor(container: HTMLElement, onSnapshot: (snap: SimulationSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.aircraftStates = createInitialAircraftStates();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.appendChild(canvas);

    this.scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 2200);
    this.camera.position.copy(this.desiredCamPos);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 560;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.target.copy(this.desiredTarget);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.isTransitioningCamera = false;
      if (this.cameraPreset !== 'orbit') {
        this.cameraPreset = 'orbit';
        this.emitSnapshot();
      }
    });

    this.clock = new THREE.Clock();

    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
    this.textures = createApronTextures(maxAniso);

    this.atmosphere = new AtmosphereController(
      this.scene,
      this.renderer,
      this.textures,
      this.isSoftwareGl
    );

    const maaLayout = buildMaaApronEnvironment(this.textures, maxAniso, this.isSoftwareGl);
    this.scene.add(maaLayout.root);
    this.serviceRoadCurve = maaLayout.serviceRoadCurve;
    this.atmosphere.bindApronSurface(maaLayout.apronSurfaceMaterial);
    this.atmosphere.registerFloodlights(maaLayout.floodlights);
    this.atmosphere.registerTaxiwayMaterials(maaLayout.taxiBlueMat, maaLayout.taxiAmberMat);
    this.interactiveObjects.push(...maaLayout.bayHitMeshes);

    // Spawn 3 active aircraft (PB 24 A320, PB 47 A321, PB 29 A320)
    this.registerActiveAircraft(
      'a320',
      1,
      'A320',
      maaLayout.bays.find((b) => b.bayNumber === 24)!,
      'taxi-in',
      0.72,
      'staged',
      false
    );
    this.registerActiveAircraft(
      'a321',
      2,
      'A321',
      maaLayout.bays.find((b) => b.bayNumber === 47)!,
      'on-stand',
      0,
      'staged',
      false
    );
    this.registerActiveAircraft(
      'a320-t2',
      3,
      'A320',
      maaLayout.bays.find((b) => b.bayNumber === 29)!,
      'pushback',
      0,
      'approaching',
      true
    );

    const bay53 = maaLayout.bays.find((b) => b.bayNumber === 53)!;
    const remoteJet = buildAirbusAircraft({
      id: 'a320-remote',
      variant: 'A320',
      textures: this.textures,
      castShadow: false,
      includePointLight: false,
    });
    remoteJet.root.position.set(bay53.x, 0, bay53.z);
    remoteJet.root.rotation.y = bay53.headingRad;
    this.scene.add(remoteJet.root);

    const fleetSpecs: Array<{ kind: 'fuel' | 'baggage-train' | 'catering'; t: number }> = [
      { kind: 'fuel', t: 0.06 },
      { kind: 'baggage-train', t: 0.30 },
      { kind: 'catering', t: 0.56 },
      { kind: 'fuel', t: 0.80 },
    ];
    for (const spec of fleetSpecs) {
      const veh = buildServiceRoadVehicle(
        spec.kind,
        this.textures,
        !this.isSoftwareGl,
        spec.t
      );
      this.scene.add(veh.root);
      this.movingVehicles.push(veh);
    }

    const reticleGeo = new THREE.RingGeometry(2.6, 3.1, 48);
    reticleGeo.rotateX(-Math.PI / 2);
    this.selectionReticle = new THREE.Mesh(
      reticleGeo,
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.selectionReticle.position.y = 0.06;
    this.selectionReticle.visible = this.selectedAssetId !== null;
    this.scene.add(this.selectionReticle);

    this.setCameraPreset('overview', true);

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.emitSnapshot();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private registerActiveAircraft(
    id: string,
    priorityOrder: number,
    variant: 'A320' | 'A321',
    bay: ApronBaySpec,
    initialPhase: AircraftFlightPhase,
    initialProgress: number,
    initialTugState: TugState,
    pushbackRequested: boolean
  ): void {
    const rig = buildAirbusAircraft({
      id,
      variant,
      textures: this.textures,
      castShadow: !this.isSoftwareGl,
      includePointLight: !this.isSoftwareGl,
    });
    this.scene.add(rig.root);
    this.interactiveObjects.push(...rig.hitMeshes);

    const gse = buildStandGse(
      rig,
      bay.x,
      bay.z,
      bay.headingRad,
      this.textures,
      !this.isSoftwareGl
    );
    this.scene.add(gse.standRoot);
    this.scene.add(gse.tugGroup);
    this.interactiveObjects.push(...gse.hitMeshes);

    const paths = buildBayFlightPaths(bay);

    const stagedWorldPos = gse.tugStagedLocalPos.clone();
    stagedWorldPos.applyAxisAngle(this._vUp, bay.headingRad);
    stagedWorldPos.add(new THREE.Vector3(bay.x, 0, bay.z));

    gse.tugGroup.position.copy(stagedWorldPos);
    gse.tugGroup.rotation.y = bay.headingRad;

    const runtime: ActiveAircraftRuntime = {
      id,
      priorityOrder,
      bay,
      rig,
      gse,
      paths,
      phase: initialPhase,
      tugState: initialTugState,
      routeProgress: initialProgress,
      speedMps: initialPhase === 'taxi-in' ? 7.5 : 0,
      noseSteerRad: 0,
      phaseTimer: initialPhase === 'on-stand' ? 8.0 : 0,
      tugTimer: 0,
      pushbackRequested,
      pushbackRequestedAt: pushbackRequested ? 0 : Number.POSITIVE_INFINITY,
      stagedWorldPos,
      approachStartPos: stagedWorldPos.clone(),
      disconnectStartPos: stagedWorldPos.clone(),
      tugReturnCurve: null,
    };

    if (initialPhase === 'on-stand' || initialPhase === 'pushback') {
      rig.root.position.set(bay.x, 0, bay.z);
      rig.root.rotation.y = bay.headingRad;
    } else if (initialPhase === 'taxi-in') {
      paths.arrivalTaxiCurve.getPointAt(initialProgress, rig.root.position);
      paths.arrivalTaxiCurve.getTangentAt(initialProgress, this._vTan);
      rig.root.rotation.y = Math.atan2(-this._vTan.x, -this._vTan.z);
    }

    this.runtimes.set(id, runtime);
    this.syncStandGseVisibility(runtime);
  }

  public setEnvironmentMode(mode: EnvironmentMode): void {
    this.environmentMode = mode;
    this.atmosphere.setMode(mode);
    this.emitSnapshot();
  }

  public setSimSpeed(speed: 1 | 2 | 4): void {
    this.simSpeed = speed;
    this.emitSnapshot();
  }

  public setFocusedAircraft(aircraftId: string, openInspection = true): void {
    if (!this.runtimes.has(aircraftId)) return;
    this.focusedAircraftId = aircraftId;
    if (openInspection) {
      this.selectedAssetId = `${aircraftId}:aircraft`;
    }
    if (this.cameraPreset === 'orbit') {
      this.setCameraPreset('wingwalk');
    } else {
      this.setCameraPreset(this.cameraPreset);
    }
    this.emitSnapshot();
  }

  public openFocusedInspection(): void {
    this.selectedAssetId = `${this.focusedAircraftId}:aircraft`;
    this.updateSelectionReticle();
    this.emitSnapshot();
  }

  public focusRunwayOverview(): void {
    this.cameraPreset = 'orbit';
    this.desiredTarget.set(-80, 2, MAA_LAYOUT.RUNWAY_Z + 40);
    this.desiredCamPos.set(-160, 82, -25);
    this.isTransitioningCamera = true;
    this.emitSnapshot();
  }

  public setCameraPreset(preset: CameraPresetId, instant = false): void {
    this.cameraPreset = preset;
    if (preset === 'orbit') {
      this.isTransitioningCamera = false;
      this.emitSnapshot();
      return;
    }

    this.computeCameraTargetsForPreset(preset, this.desiredCamPos, this.desiredTarget);

    if (instant) {
      this.camera.position.copy(this.desiredCamPos);
      this.controls.target.copy(this.desiredTarget);
      this.controls.update();
      this.isTransitioningCamera = false;
    } else {
      this.isTransitioningCamera = true;
    }
    this.emitSnapshot();
  }

  private computeCameraTargetsForPreset(
    preset: CameraPresetId,
    outCam: THREE.Vector3,
    outTarget: THREE.Vector3
  ): void {
    if (preset === 'overview') {
      outTarget.set(22, 2, -26);
      // Pull slightly further back on narrow portrait mobile so full apron & RWY 07/25 fit nicely
      const isPortrait = this.container.clientWidth < this.container.clientHeight;
      if (isPortrait) {
        outCam.set(-55, 165, 255);
      } else {
        outCam.set(-48, 134, 198);
      }
      return;
    }

    const rt = this.runtimes.get(this.focusedAircraftId) || this.runtimes.get('a320')!;
    const acPos = rt.rig.root.position;
    const acYaw = rt.rig.root.rotation.y;

    const toWorld = (lx: number, ly: number, lz: number, targetVec: THREE.Vector3) => {
      targetVec.set(lx, ly, lz).applyAxisAngle(this._vUp, acYaw).add(acPos);
    };

    if (preset === 'wingwalk') {
      const wt = rt.rig.wingtipRightLocalPos;
      toWorld(wt.x - 3.5, 2.4, wt.z - 1.5, outTarget);
      toWorld(wt.x + 12.5, 3.6, wt.z + 11.5, outCam);
    } else if (preset === 'nose') {
      toWorld(1.2, 2.0, rt.rig.noseWheelZ - 1.8, outTarget);
      toWorld(11.5, 4.4, rt.rig.noseWheelZ - 15.5, outCam);
    } else if (preset === 'baggage') {
      const aft = rt.rig.aftHoldLocalPos;
      toWorld(aft.x + 1.8, 1.6, aft.z + 0.6, outTarget);
      toWorld(aft.x + 13.5, 5.2, aft.z + 12.0, outCam);
    }
  }

  public setTurnaroundStage(aircraftId: string, stage: TurnaroundStage): void {
    const rt = this.runtimes.get(aircraftId);
    const state = this.aircraftStates[aircraftId];
    if (!rt || !state) return;

    const is321 = state.variant === 'A321';
    state.stage = stage;

    if (stage === 'departure-ready') {
      if (rt.phase !== 'pushback' && rt.phase !== 'taxi-out' && rt.phase !== 'takeoff') {
        rt.rig.root.position.set(rt.bay.x, 0, rt.bay.z);
        rt.rig.root.rotation.y = rt.bay.headingRad;
        rt.phase = 'on-stand';
        rt.tugState = 'staged';
        rt.speedMps = 0;
        rt.pushbackRequested = true;
        rt.pushbackRequestedAt = this.elapsedTime;
        rt.gse.tugGroup.position.copy(rt.stagedWorldPos);
        rt.gse.tugGroup.rotation.y = rt.bay.headingRad;

        state.flightPhase = 'on-stand';
        state.tugState = 'staged';
        state.acbActive = true;
        state.chocksInstalled = false;
        state.gpuConnected = false;
        state.gpuVoltage = 'DISCONNECTED';
        state.wingwalkCleared = true;
        state.aftHoldStatus = 'Hold Doors Secured · Push Queued';
        state.atcHoldReason = 'PUSHBACK_QUEUE';
        state.locationLabel = `Push Queue · PB ${rt.bay.bayNumber}`;
        state.elapsedMinutes = is321 ? 43 : 34;

        // Immediately grant pushback if Taxi Lane H corridor is free!
        this.tryGrantPushbackClearance(rt, state);
      }
    } else if (stage === 'arrival') {
      rt.rig.root.position.set(rt.bay.x, 0, rt.bay.z);
      rt.rig.root.rotation.y = rt.bay.headingRad;
      rt.phase = 'on-stand';
      rt.tugState = 'staged';
      rt.pushbackRequested = false;
      rt.pushbackRequestedAt = Number.POSITIVE_INFINITY;
      rt.phaseTimer = 0;
      rt.speedMps = 0;
      rt.gse.tugGroup.position.copy(rt.stagedWorldPos);
      rt.gse.tugGroup.rotation.y = rt.bay.headingRad;

      state.flightPhase = 'on-stand';
      state.tugState = 'staged';
      state.atcHoldReason = 'NONE';
      state.acbActive = true;
      state.chocksInstalled = false;
      state.gpuConnected = false;
      state.gpuVoltage = 'STANDBY';
      state.wingwalkCleared = true;
      state.aftHoldStatus = 'On-Blocks · Setting Wheel Chocks';
      state.locationLabel = `On Blocks · PB ${rt.bay.bayNumber}`;
      state.elapsedMinutes = 1;
    } else {
      rt.rig.root.position.set(rt.bay.x, 0, rt.bay.z);
      rt.rig.root.rotation.y = rt.bay.headingRad;
      rt.phase = 'on-stand';
      rt.tugState = 'staged';
      rt.pushbackRequested = false;
      rt.pushbackRequestedAt = Number.POSITIVE_INFINITY;
      rt.phaseTimer = 3.2;
      rt.speedMps = 0;
      rt.gse.tugGroup.position.copy(rt.stagedWorldPos);
      rt.gse.tugGroup.rotation.y = rt.bay.headingRad;

      state.flightPhase = 'on-stand';
      state.tugState = 'staged';
      state.atcHoldReason = 'NONE';
      state.acbActive = false;
      state.chocksInstalled = true;
      state.gpuConnected = true;
      state.gpuVoltage = '115V / 400Hz';
      state.wingwalkCleared = false;
      state.aftHoldStatus = 'Belt Loader Active (ULD/Bulk)';
      state.locationLabel = `Turnaround Servicing · PB ${rt.bay.bayNumber}`;
      state.elapsedMinutes = is321 ? 22 : 19;
    }

    state.milestones = buildMilestones(stage, is321);
    this.syncStandGseVisibility(rt);
    this.emitSnapshot();
  }

  public clearSelection(): void {
    this.selectedAssetId = null;
    this.selectionReticle.visible = false;
    this.emitSnapshot();
  }

  private syncStandGseVisibility(rt: ActiveAircraftRuntime): void {
    const st = this.aircraftStates[rt.id];
    const onStand = rt.phase === 'on-stand';

    rt.rig.chockGroup.visible = onStand && st.chocksInstalled;
    rt.gse.gpuCable.visible = onStand && st.gpuConnected;
    rt.gse.gpuLedMat.color.set(st.gpuConnected ? '#22c55e' : '#f59e0b');
    rt.gse.gpuLedMat.emissive.set(st.gpuConnected ? '#22c55e' : '#f59e0b');

    const aftPos = rt.rig.aftHoldLocalPos;
    const retract = onStand && st.stage === 'servicing' ? 0 : 4.2;
    rt.gse.beltLoaderGroup.position.set(aftPos.x + 4.2 + retract, 0, aftPos.z + 1.0);
  }

  /**
   * ATC Arbitrator #1: Opposite-Stand & Taxi Lane H Pushback Lock
   * Holds second tug cleanly inside TUG STG whenever another aircraft is pushing back
   * or taxiing through the Taxi Lane H pushback corridor.
   */
  private canGrantPushbackClearance(rt: ActiveAircraftRuntime): boolean {
    for (const other of this.runtimes.values()) {
      if (other.id === rt.id) continue;

      // Never allow two simultaneous pushbacks onto Taxi Lane H (especially opposite stands PB 29 vs PB 47)
      if (other.phase === 'pushback') {
        return false;
      }

      // If an earlier-queued aircraft is also waiting to push back, honor FIFO queue priority
      if (
        other.pushbackRequested &&
        other.phase === 'on-stand' &&
        (other.pushbackRequestedAt < rt.pushbackRequestedAt ||
          (other.pushbackRequestedAt === rt.pushbackRequestedAt &&
            other.priorityOrder < rt.priorityOrder))
      ) {
        return false;
      }

      // Also hold pushback if another aircraft is actively taxiing through our Taxi Lane H sector
      if (other.phase === 'taxi-in' || other.phase === 'taxi-out') {
        const oz = other.rig.root.position.z;
        const ox = other.rig.root.position.x;
        if (Math.abs(oz) < 42 && Math.abs(ox - rt.bay.x) < 135) {
          return false;
        }
      }
    }
    return true;
  }

  private tryGrantPushbackClearance(
    rt: ActiveAircraftRuntime,
    st: AircraftTurnaroundState
  ): boolean {
    if (!rt.pushbackRequested || rt.phase !== 'on-stand') return false;
    if (!this.canGrantPushbackClearance(rt)) {
      st.atcHoldReason = 'PUSHBACK_QUEUE';
      st.tugState = 'staged';
      st.locationLabel = `Hold Push · Taxi Lane H Busy`;
      return false;
    }

    rt.pushbackRequested = false;
    rt.phase = 'pushback';
    rt.tugState = 'approaching';
    rt.tugTimer = 0;
    rt.routeProgress = 0;
    rt.approachStartPos.copy(rt.gse.tugGroup.position);

    st.flightPhase = 'pushback';
    st.stage = 'departure-ready';
    st.tugState = 'approaching';
    st.atcHoldReason = 'NONE';
    st.acbActive = true;
    st.chocksInstalled = false;
    st.gpuConnected = false;
    st.gpuVoltage = 'DISCONNECTED';
    st.wingwalkCleared = true;
    st.aftHoldStatus = 'Hold Doors Secured (Closed)';
    st.locationLabel = `Tug Coupling · PB ${rt.bay.bayNumber}`;
    st.milestones = buildMilestones('departure-ready', st.variant === 'A321');
    this.syncStandGseVisibility(rt);
    return true;
  }

  /**
   * ATC Arbitrator #2: RWY 07/25 Landing Priority Lock
   * Landings always take priority over departing jets waiting at RWY 07 HOLD.
   */
  private isRunwayOccupiedByLanding(excludeId: string): boolean {
    for (const other of this.runtimes.values()) {
      if (other.id === excludeId) continue;
      if (
        other.phase === 'landing' &&
        other.routeProgress < other.paths.touchdownRatio + 0.10
      ) {
        return true;
      }
    }
    return false;
  }

  private isRunwayOccupiedByTakeoff(excludeId: string): boolean {
    for (const other of this.runtimes.values()) {
      if (other.id === excludeId) continue;
      if (other.phase === 'takeoff' && other.routeProgress < 0.94) {
        return true;
      }
    }
    return false;
  }

  /**
   * ATC Arbitrator #3: Taxiway Headway & IHP Junction Yielding
   * Prevents passing through another taxiing or pushing aircraft anywhere on H, G, D1, or B.
   */
  private isAircraftBlockingAhead(self: ActiveAircraftRuntime): boolean {
    const selfFwdX = -Math.sin(self.rig.root.rotation.y);
    const selfFwdZ = -Math.cos(self.rig.root.rotation.y);
    const lookX = self.rig.root.position.x + selfFwdX * 38;
    const lookZ = self.rig.root.position.z + selfFwdZ * 38;

    for (const other of this.runtimes.values()) {
      if (other.id === self.id) continue;
      if (other.phase === 'landing' || other.phase === 'takeoff') continue;
      // Ignore stationary jets already docked inside stands unless we're entering their exact bay
      if (other.phase === 'on-stand') continue;

      const ox = other.rig.root.position.x;
      const oz = other.rig.root.position.z;
      const dx = ox - self.rig.root.position.x;
      const dz = oz - self.rig.root.position.z;
      const distSq = dx * dx + dz * dz;

      // 1. Direct forward corridor separation (70m)
      if (distSq < 70 * 70) {
        const dot = dx * selfFwdX + dz * selfFwdZ;
        if (dot > 8) return true;
      }

      // 2. Converging IHP / Taxiway intersection protection
      const jdx = ox - lookX;
      const jdz = oz - lookZ;
      if (jdx * jdx + jdz * jdz < 50 * 50) {
        // Priority rule: pushback/landing-rollout > taxi-in > taxi-out, else lower priorityOrder goes first
        const selfRank = self.phase === 'taxi-in' ? 2 : 1;
        const otherRank =
          other.phase === 'pushback' ? 3 : other.phase === 'taxi-in' ? 2 : 1;
        if (otherRank > selfRank) return true;
        if (otherRank === selfRank && other.priorityOrder < self.priorityOrder) return true;
      }
    }
    return false;
  }

  private updateAircraftLifecycle(dt: number): void {
    const simDt = dt * this.simSpeed;

    for (const rt of this.runtimes.values()) {
      const st = this.aircraftStates[rt.id];
      const is321 = st.variant === 'A321';

      if (rt.phase === 'landing' || rt.phase === 'taxi-in') {
        const curve = rt.paths.arrivalTaxiCurve;
        const totalLen = curve.getLength();
        let targetSpeed = 8.5;
        let holdReason: AtcHoldReason = 'NONE';

        if (rt.routeProgress < rt.paths.touchdownRatio) {
          // Hold on final approach if another aircraft is taking off or landing on RWY 07
          const rwyBusy =
            rt.routeProgress < 0.14 &&
            (this.isRunwayOccupiedByTakeoff(rt.id) ||
              this.isRunwayOccupiedByLanding(rt.id));

          if (rwyBusy) {
            targetSpeed = 0;
            holdReason = 'FINAL_GO_HOLD';
            st.locationLabel = 'Final Hold · RWY 07 Occupied';
          } else {
            targetSpeed = THREE.MathUtils.lerp(56, 20, rt.routeProgress / rt.paths.touchdownRatio);
            st.locationLabel = 'Final / Rollout · RWY 07';
          }
          rt.phase = 'landing';
        } else {
          rt.phase = 'taxi-in';
          const remainingDist = (1 - rt.routeProgress) * totalLen;
          const blocked = this.isAircraftBlockingAhead(rt);

          if (blocked) {
            targetSpeed = 0;
            holdReason = 'IHP_TRAFFIC';
            st.locationLabel = 'Hold Short (IHP) · Traffic';
          } else if (remainingDist < 28) {
            targetSpeed = THREE.MathUtils.clamp(remainingDist * 0.38, 1.8, 8.0);
            st.locationLabel = `Lead-In Line · PB ${rt.bay.bayNumber}`;
          } else if (rt.rig.root.position.z < -85) {
            targetSpeed = 11.5;
            st.locationLabel = 'Taxiing via M / Taxiway B';
          } else {
            targetSpeed = 8.5;
            st.locationLabel = `Apron Taxi Lane H → PB ${rt.bay.bayNumber}`;
          }
        }

        rt.speedMps = THREE.MathUtils.lerp(
          rt.speedMps,
          targetSpeed,
          1 - Math.exp(-3.0 * simDt)
        );
        rt.routeProgress = Math.min(1, rt.routeProgress + (rt.speedMps * simDt) / totalLen);

        curve.getPointAt(rt.routeProgress, this._vPos);
        curve.getTangentAt(rt.routeProgress, this._vTan);
        const desiredYaw = Math.atan2(-this._vTan.x, -this._vTan.z);
        const yawDelta = wrapAngleDiff(desiredYaw, rt.rig.root.rotation.y);
        rt.rig.root.position.copy(this._vPos);
        rt.rig.root.rotation.y += yawDelta * Math.min(1, 7 * simDt);

        if (rt.routeProgress < rt.paths.touchdownRatio * 0.85) {
          rt.rig.root.rotation.x = 0.065;
        } else {
          rt.rig.root.rotation.x = THREE.MathUtils.lerp(rt.rig.root.rotation.x, 0, 0.15);
        }

        curve.getTangentAt(Math.min(1, rt.routeProgress + 0.015), this._vTanAhead);
        const aheadYaw = Math.atan2(-this._vTanAhead.x, -this._vTanAhead.z);
        const steer = THREE.MathUtils.clamp(wrapAngleDiff(aheadYaw, desiredYaw) * 2.6, -0.6, 0.6);
        rt.noseSteerRad = THREE.MathUtils.lerp(rt.noseSteerRad, steer, 0.2);
        rt.rig.noseGearPivot.rotation.y = rt.noseSteerRad;

        st.flightPhase = rt.phase;
        st.atcHoldReason = holdReason;
        st.groundSpeedKts = Math.round(rt.speedMps * 1.94384);
        st.acbActive = true;

        if (rt.routeProgress >= 0.999) {
          rt.rig.root.position.set(rt.bay.x, 0, rt.bay.z);
          rt.rig.root.rotation.set(0, rt.bay.headingRad, 0);
          rt.rig.noseGearPivot.rotation.y = 0;
          rt.phase = 'on-stand';
          rt.phaseTimer = 0;
          rt.speedMps = 0;
          rt.pushbackRequested = false;
          st.flightPhase = 'on-stand';
          st.stage = 'arrival';
          st.atcHoldReason = 'NONE';
          st.groundSpeedKts = 0;
          st.acbActive = false;
          st.chocksInstalled = true;
          st.gpuConnected = true;
          st.gpuVoltage = '115V / 400Hz';
          st.wingwalkCleared = false;
          st.aftHoldStatus = 'Belt Loader Active (ULD/Bulk)';
          st.locationLabel = `On Blocks · PB ${rt.bay.bayNumber}`;
          st.elapsedMinutes = 2;
          st.milestones = buildMilestones('servicing', is321);
          this.syncStandGseVisibility(rt);
        }
      } else if (rt.phase === 'on-stand') {
        rt.phaseTimer += simDt;
        rt.speedMps = 0;
        st.groundSpeedKts = 0;
        st.flightPhase = 'on-stand';

        if (rt.pushbackRequested) {
          this.tryGrantPushbackClearance(rt, st);
        } else if (rt.phaseTimer < 3.0) {
          st.stage = 'arrival';
          st.atcHoldReason = 'NONE';
          st.acbActive = true;
          st.chocksInstalled = false;
          st.gpuConnected = false;
          st.gpuVoltage = 'STANDBY';
          st.wingwalkCleared = true;
          st.locationLabel = `Setting Chocks · PB ${rt.bay.bayNumber}`;
        } else if (rt.phaseTimer < 16.0) {
          if (st.stage !== 'servicing') {
            st.stage = 'servicing';
            st.atcHoldReason = 'NONE';
            st.acbActive = false;
            st.chocksInstalled = true;
            st.gpuConnected = true;
            st.gpuVoltage = '115V / 400Hz';
            st.wingwalkCleared = false;
            st.aftHoldStatus = 'Belt Loader Active (ULD/Bulk)';
            st.locationLabel = `Turnaround Active · PB ${rt.bay.bayNumber}`;
            st.milestones = buildMilestones('servicing', is321);
            this.syncStandGseVisibility(rt);
          }
          st.elapsedMinutes = Math.min(
            st.targetMinutes - 2,
            Math.round(((rt.phaseTimer - 3.0) / 13.0) * (st.targetMinutes - 4) + 3)
          );
        } else {
          // Request departure pushback; tug stays safely in TUG STG if Taxi Lane H is occupied!
          rt.pushbackRequested = true;
          rt.pushbackRequestedAt = this.elapsedTime;
          st.stage = 'departure-ready';
          st.acbActive = true;
          st.chocksInstalled = false;
          st.gpuConnected = false;
          st.gpuVoltage = 'DISCONNECTED';
          st.wingwalkCleared = true;
          st.aftHoldStatus = 'Hold Doors Secured (Closed)';
          this.syncStandGseVisibility(rt);
          this.tryGrantPushbackClearance(rt, st);
        }
      } else if (rt.phase === 'pushback') {
        st.flightPhase = 'pushback';
        st.atcHoldReason = 'NONE';
        st.acbActive = true;
        this.updatePushbackAndTug(rt, st, simDt);
      } else if (rt.phase === 'taxi-out' || rt.phase === 'takeoff') {
        if (rt.tugState === 'returning') {
          this.advanceReturningTug(rt, st, simDt);
        }

        const curve = rt.paths.departureTaxiCurve;
        const totalLen = curve.getLength();
        let targetSpeed = 10.5;
        let holdReason: AtcHoldReason = 'NONE';

        // RWY 07 Holding Point (right before lining up on RWY 07 threshold)
        const atRwyHoldZone =
          rt.phase === 'taxi-out' &&
          rt.routeProgress >= 0.42 &&
          rt.routeProgress < rt.paths.takeoffRollRatio;

        const rwyBlockedByLanding =
          atRwyHoldZone &&
          (this.isRunwayOccupiedByLanding(rt.id) || this.isRunwayOccupiedByTakeoff(rt.id));

        const blockedAhead = rt.phase === 'taxi-out' && this.isAircraftBlockingAhead(rt);

        if (rt.routeProgress >= rt.paths.takeoffRollRatio) {
          rt.phase = 'takeoff';
          const rollT =
            (rt.routeProgress - rt.paths.takeoffRollRatio) / (1 - rt.paths.takeoffRollRatio);
          targetSpeed = THREE.MathUtils.lerp(18, 68, Math.min(1, rollT * 1.45));
          st.locationLabel = rollT > 0.62 ? 'Airborne Climb · RWY 07' : 'Takeoff Roll · RWY 07';
        } else if (rwyBlockedByLanding) {
          rt.phase = 'taxi-out';
          targetSpeed = 0;
          holdReason = 'RWY_LANDING_PRIORITY';
          st.locationLabel = 'Hold Short RWY 07 · Landing Priority';
        } else if (blockedAhead) {
          rt.phase = 'taxi-out';
          targetSpeed = 0;
          holdReason = 'IHP_TRAFFIC';
          st.locationLabel = 'Hold Short (IHP) · Traffic';
        } else {
          rt.phase = 'taxi-out';
          if (rt.rig.root.position.z > -40) {
            targetSpeed = 8.5;
            st.locationLabel = 'Taxiing on Taxi Lane H';
          } else {
            targetSpeed = 12.0;
            st.locationLabel = 'Taxiway B → RWY 07 Hold';
          }
        }

        rt.speedMps = THREE.MathUtils.lerp(
          rt.speedMps,
          targetSpeed,
          1 - Math.exp(-2.8 * simDt)
        );
        rt.routeProgress = Math.min(1, rt.routeProgress + (rt.speedMps * simDt) / totalLen);

        curve.getPointAt(rt.routeProgress, this._vPos);
        curve.getTangentAt(rt.routeProgress, this._vTan);
        const desiredYaw = Math.atan2(-this._vTan.x, -this._vTan.z);
        const yawDelta = wrapAngleDiff(desiredYaw, rt.rig.root.rotation.y);
        rt.rig.root.position.copy(this._vPos);
        rt.rig.root.rotation.y += yawDelta * Math.min(1, 7 * simDt);

        const targetPitch = this._vPos.y > 1.0 ? 0.14 : 0;
        rt.rig.root.rotation.x = THREE.MathUtils.lerp(rt.rig.root.rotation.x, targetPitch, 0.08);

        curve.getTangentAt(Math.min(1, rt.routeProgress + 0.015), this._vTanAhead);
        const aheadYaw = Math.atan2(-this._vTanAhead.x, -this._vTanAhead.z);
        const steer = THREE.MathUtils.clamp(wrapAngleDiff(aheadYaw, desiredYaw) * 2.4, -0.58, 0.58);
        rt.noseSteerRad = THREE.MathUtils.lerp(rt.noseSteerRad, steer, 0.2);
        rt.rig.noseGearPivot.rotation.y = rt.noseSteerRad;

        st.flightPhase = rt.phase;
        st.atcHoldReason = holdReason;
        st.groundSpeedKts = Math.round(rt.speedMps * 1.94384);

        if (rt.routeProgress >= 0.999) {
          rt.phase = 'landing';
          rt.routeProgress = 0;
          rt.speedMps = 52;
          rt.rig.root.rotation.x = 0.06;
          rt.tugState = 'staged';
          rt.gse.tugGroup.position.copy(rt.stagedWorldPos);
          rt.gse.tugGroup.rotation.y = rt.bay.headingRad;
          st.tugState = 'staged';
          st.atcHoldReason = 'NONE';
          st.flightPhase = 'landing';
          st.locationLabel = 'Final Approach · RWY 07';
        }
      }
    }
  }

  private updatePushbackAndTug(
    rt: ActiveAircraftRuntime,
    st: AircraftTurnaroundState,
    simDt: number
  ): void {
    const tug = rt.gse.tugGroup;
    const acYaw = rt.rig.root.rotation.y;

    this._vFwd.set(-Math.sin(acYaw), 0, -Math.cos(acYaw));
    const noseDistFromOrigin = -rt.rig.noseWheelZ;
    this._vNoseWorld
      .copy(rt.rig.root.position)
      .addScaledVector(this._vFwd, noseDistFromOrigin);
    this._vTugTarget.copy(this._vNoseWorld).addScaledVector(this._vFwd, 3.25);

    if (rt.tugState === 'approaching') {
      rt.tugTimer += simDt;
      const u = Math.min(1, rt.tugTimer / 3.4);
      const smoothU = u * u * (3 - 2 * u);

      tug.position.lerpVectors(rt.approachStartPos, this._vTugTarget, smoothU);
      const dx = this._vTugTarget.x - rt.approachStartPos.x;
      const dz = this._vTugTarget.z - rt.approachStartPos.z;
      const moveYaw = Math.atan2(dx, dz);
      const blendYaw = u > 0.72 ? acYaw : moveYaw;
      tug.rotation.y += wrapAngleDiff(blendYaw, tug.rotation.y) * Math.min(1, 6 * simDt);

      st.tugState = 'approaching';
      st.groundSpeedKts = 0;
      st.locationLabel = `Tug Coupling · PB ${rt.bay.bayNumber}`;

      if (u >= 1) {
        rt.tugState = 'coupled';
        rt.tugTimer = 0;
        st.tugState = 'coupled';
      }
    } else if (rt.tugState === 'coupled') {
      const curve = rt.paths.pushbackCurve;
      const totalLen = curve.getLength();

      const easeIn = Math.min(1, rt.routeProgress * 6 + 0.15);
      const easeOut = Math.min(1, (1 - rt.routeProgress) * 6 + 0.15);
      const targetPushSpeed = 3.6 * Math.min(easeIn, easeOut);
      rt.speedMps = THREE.MathUtils.lerp(rt.speedMps, targetPushSpeed, 0.18);
      rt.routeProgress = Math.min(1, rt.routeProgress + (rt.speedMps * simDt) / totalLen);

      curve.getPointAt(rt.routeProgress, this._vPos);
      curve.getTangentAt(rt.routeProgress, this._vTan);
      const desiredYaw = Math.atan2(this._vTan.x, this._vTan.z);
      const yawDelta = wrapAngleDiff(desiredYaw, rt.rig.root.rotation.y);
      rt.rig.root.position.copy(this._vPos);
      rt.rig.root.rotation.y += yawDelta * Math.min(1, 8 * simDt);

      curve.getTangentAt(Math.min(1, rt.routeProgress + 0.02), this._vTanAhead);
      const aheadYaw = Math.atan2(this._vTanAhead.x, this._vTanAhead.z);
      const steer = THREE.MathUtils.clamp(wrapAngleDiff(aheadYaw, desiredYaw) * 2.4, -0.55, 0.55);
      rt.noseSteerRad = THREE.MathUtils.lerp(rt.noseSteerRad, steer, 0.22);
      rt.rig.noseGearPivot.rotation.y = rt.noseSteerRad;

      const liveYaw = rt.rig.root.rotation.y;
      this._vFwd.set(-Math.sin(liveYaw), 0, -Math.cos(liveYaw));
      tug.position
        .copy(rt.rig.root.position)
        .addScaledVector(this._vFwd, noseDistFromOrigin + 3.25);
      tug.rotation.y = liveYaw + rt.noseSteerRad * 0.45;
      for (const fw of rt.gse.tugFrontWheels) fw.rotation.y = rt.noseSteerRad * 0.6;

      st.tugState = 'coupled';
      st.groundSpeedKts = Math.round(rt.speedMps * 1.94384);
      st.locationLabel = 'Pushing Back onto Taxi Lane H';

      if (rt.routeProgress >= 0.999) {
        rt.tugState = 'disconnecting';
        rt.tugTimer = 0;
        rt.speedMps = 0;
        rt.rig.noseGearPivot.rotation.y = 0;
        rt.disconnectStartPos.copy(tug.position);
        st.tugState = 'disconnecting';
        st.groundSpeedKts = 0;
        st.locationLabel = 'Towbar Clear · Engines Spooling';
      }
    } else if (rt.tugState === 'disconnecting') {
      rt.tugTimer += simDt;
      const u = Math.min(1, rt.tugTimer / 2.2);
      this._vFwd.set(-Math.sin(acYaw), 0, -Math.cos(acYaw));
      tug.position.copy(rt.disconnectStartPos).addScaledVector(this._vFwd, u * 5.8);

      st.tugState = 'disconnecting';
      st.groundSpeedKts = 0;

      if (u >= 1) {
        rt.tugState = 'returning';
        rt.tugTimer = 0;
        rt.tugReturnCurve = rt.paths.buildTugReturnCurve(
          tug.position.clone(),
          rt.stagedWorldPos,
          rt.bay
        );
        rt.phase = 'taxi-out';
        rt.routeProgress = 0;
        rt.speedMps = 1.5;
        st.tugState = 'returning';
        st.flightPhase = 'taxi-out';
        st.locationLabel = 'Taxiing Out on Taxi Lane H';
      }
    }
  }

  private advanceReturningTug(
    rt: ActiveAircraftRuntime,
    st: AircraftTurnaroundState,
    simDt: number
  ): void {
    if (!rt.tugReturnCurve) return;
    rt.tugTimer += simDt;
    const u = Math.min(1, rt.tugTimer / 6.2);
    const tug = rt.gse.tugGroup;

    rt.tugReturnCurve.getPointAt(u, this._vPos);
    rt.tugReturnCurve.getTangentAt(u, this._vTan);
    tug.position.copy(this._vPos);

    const travelYaw = Math.atan2(this._vTan.x, this._vTan.z);
    const targetYaw = u > 0.86 ? rt.bay.headingRad : travelYaw;
    tug.rotation.y += wrapAngleDiff(targetYaw, tug.rotation.y) * Math.min(1, 6 * simDt);

    if (u >= 1) {
      rt.tugState = 'staged';
      rt.tugReturnCurve = null;
      tug.position.copy(rt.stagedWorldPos);
      tug.rotation.y = rt.bay.headingRad;
      for (const fw of rt.gse.tugFrontWheels) fw.rotation.y = 0;
      st.tugState = 'staged';
    }
  }

  private updateAircraftAnimations(dt: number): void {
    const floodPower = this.atmosphere.getFloodlightPower();
    const cyclePos = this.elapsedTime % 1.3;
    const strobeFlash =
      (cyclePos > 0.04 && cyclePos < 0.13) || (cyclePos > 0.22 && cyclePos < 0.3);

    for (const rt of this.runtimes.values()) {
      const st = this.aircraftStates[rt.id];
      const rig = rt.rig;
      const acbOn = st.acbActive;

      rig.tailFloodMat.emissiveIntensity = 0.08 + floodPower * 0.95;
      rig.engineConeMat.opacity = acbOn ? 0.24 + floodPower * 0.24 : floodPower * 0.12;
      rig.taxiLightMat.emissiveIntensity =
        rt.phase === 'taxi-in' ||
        rt.phase === 'taxi-out' ||
        rt.phase === 'takeoff' ||
        rt.phase === 'landing'
          ? 2.8 + floodPower * 1.5
          : 0.15;

      if (acbOn && strobeFlash) {
        rig.acbMat.emissiveIntensity = 7.5;
        rig.acbLight.intensity = 28;
      } else {
        rig.acbMat.emissiveIntensity = acbOn ? 0.35 : 0.08;
        rig.acbLight.intensity = 0;
      }

      const spinRate =
        rt.phase === 'takeoff' || rt.phase === 'landing'
          ? 28.0
          : acbOn
            ? 17.0
            : 1.2;
      for (let i = 0; i < rig.fanSpinners.length; i++) {
        rig.fanSpinners[i].rotation.z += spinRate * dt;
      }

      rt.gse.tugBeaconMat.emissiveIntensity =
        (rt.tugState !== 'staged' || st.atcHoldReason === 'PUSHBACK_QUEUE') &&
        Math.sin(this.elapsedTime * 8) > 0.2
          ? 3.0
          : 0.35;

      if (rt.phase === 'on-stand' && st.stage === 'servicing') {
        for (let i = 0; i < rt.gse.cargoBags.length; i++) {
          const bag = rt.gse.cargoBags[i];
          const phase = ((bag.userData.beltPhase as number) + this.elapsedTime * 0.18) % 1;
          bag.position.z = 2.6 - phase * 5.2;
          bag.position.y = 0.26;
        }
      }

      const wave = Math.sin(this.elapsedTime * 3.4);
      for (let i = 0; i < rt.gse.wingwalkerWands.length; i++) {
        rt.gse.wingwalkerWands[i].rotation.z = (i % 2 === 0 ? -0.5 : 0.5) + wave * 0.32;
      }
    }
  }

  private isTaxiwayCrossingBusy(vx: number, vz: number): boolean {
    if (vz > -45 || vz < -95) return false;
    const crossings = [MAA_LAYOUT.TWY_G_X, MAA_LAYOUT.TWY_D1_X, MAA_LAYOUT.TWY_E_X];
    for (const cx of crossings) {
      if (Math.abs(vx - cx) < 28 && Math.abs(vx - cx) > 10) {
        for (const rt of this.runtimes.values()) {
          const ax = rt.rig.root.position.x;
          const az = rt.rig.root.position.z;
          if (Math.abs(ax - cx) < 42 && az < -12 && az > -125) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private updateServiceRoadFleet(dt: number): void {
    const simDt = dt * this.simSpeed;
    const count = this.movingVehicles.length;
    const totalLen = this.serviceRoadCurve.getLength();

    for (let i = 0; i < count; i++) {
      const veh = this.movingVehicles[i];

      let minGapMeters = 999;
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = this.movingVehicles[j];
        if (Math.abs(veh.laneOffset - other.laneOffset) > 1.2) continue;
        let diff = other.progress - veh.progress;
        if (diff < 0) diff += 1;
        const gapMeters = diff * totalLen - (veh.length + other.length) * 0.5;
        if (gapMeters < minGapMeters) minGapMeters = gapMeters;
      }

      const crossingBusy = this.isTaxiwayCrossingBusy(veh.root.position.x, veh.root.position.z);
      const desiredSpeed =
        crossingBusy || minGapMeters < 15
          ? 0
          : minGapMeters < 28
            ? veh.baseSpeed * 0.45
            : veh.baseSpeed;

      veh.speed = THREE.MathUtils.lerp(veh.speed, desiredSpeed, 1 - Math.exp(-3.2 * simDt));
      veh.progress = (veh.progress + (veh.speed * simDt) / totalLen) % 1;

      this.serviceRoadCurve.getPointAt(veh.progress, this._vPos);
      this.serviceRoadCurve.getTangentAt(veh.progress, this._vTan);
      this._vRight.crossVectors(this._vUp, this._vTan).normalize();

      veh.root.position.copy(this._vPos).addScaledVector(this._vRight, veh.laneOffset);
      const heading = Math.atan2(this._vTan.x, this._vTan.z);
      veh.root.rotation.y = heading;

      this.serviceRoadCurve.getTangentAt((veh.progress + 0.015) % 1, this._vTanAhead);
      const nextHeading = Math.atan2(this._vTanAhead.x, this._vTanAhead.z);
      const steerAngle = THREE.MathUtils.clamp(
        wrapAngleDiff(nextHeading, heading) * 2.2,
        -0.42,
        0.42
      );
      for (let w = 0; w < veh.frontWheels.length; w++) {
        veh.frontWheels[w].rotation.y = steerAngle;
      }

      const accelTilt = (desiredSpeed - veh.speed) * 0.008;
      veh.chassis.rotation.x = THREE.MathUtils.lerp(veh.chassis.rotation.x, accelTilt, 0.15);
      veh.beaconMat.emissiveIntensity = Math.sin(this.elapsedTime * 7.5 + i * 1.9) > 0.35 ? 2.6 : 0.3;
    }
  }

  private updateSelectionReticle(): void {
    if (!this.selectedAssetId) {
      this.selectionReticle.visible = false;
      return;
    }
    const [prefix, part] = this.selectedAssetId.split(':');
    if (prefix === 'bay') {
      const bayNum = Number(part);
      const rt =
        bayNum === 47
          ? this.runtimes.get('a321')
          : bayNum === 29
            ? this.runtimes.get('a320-t2')
            : this.runtimes.get('a320');
      if (rt) {
        const offsetZ = Math.cos(rt.bay.headingRad) * 11;
        this.selectionReticle.position.set(rt.bay.x, 0.06, rt.bay.z + offsetZ);
        this.selectionReticle.scale.setScalar(4.8);
        this.selectionReticle.visible = true;
      }
      return;
    }

    const rt = this.runtimes.get(prefix);
    if (!rt) {
      this.selectionReticle.visible = false;
      return;
    }

    this.selectionReticle.visible = true;
    if (part === 'aircraft') {
      this._vPos
        .set(0, 0, 12)
        .applyAxisAngle(this._vUp, rt.rig.root.rotation.y)
        .add(rt.rig.root.position);
      this.selectionReticle.position.set(this._vPos.x, 0.06, this._vPos.z);
      this.selectionReticle.scale.setScalar(5.8);
    } else if (part === 'tug') {
      this.selectionReticle.position.set(rt.gse.tugGroup.position.x, 0.06, rt.gse.tugGroup.position.z);
      this.selectionReticle.scale.setScalar(1.2);
    } else if (part === 'gpu') {
      this._vPos
        .copy(rt.gse.gpuGroup.position)
        .applyAxisAngle(this._vUp, rt.bay.headingRad)
        .add(rt.gse.standRoot.position);
      this.selectionReticle.position.set(this._vPos.x, 0.06, this._vPos.z);
      this.selectionReticle.scale.setScalar(0.95);
    } else if (part === 'chocks') {
      this._vPos
        .set(0, 0, rt.rig.noseWheelZ)
        .applyAxisAngle(this._vUp, rt.rig.root.rotation.y)
        .add(rt.rig.root.position);
      this.selectionReticle.position.set(this._vPos.x, 0.06, this._vPos.z);
      this.selectionReticle.scale.setScalar(0.75);
    } else if (part === 'baggage') {
      this._vPos
        .copy(rt.gse.beltLoaderGroup.position)
        .applyAxisAngle(this._vUp, rt.bay.headingRad)
        .add(rt.gse.standRoot.position);
      this.selectionReticle.position.set(this._vPos.x, 0.06, this._vPos.z);
      this.selectionReticle.scale.setScalar(1.45);
    } else if (part === 'wingwalk') {
      this._vPos
        .set(rt.rig.wingtipRightLocalPos.x + 1.2, 0, rt.rig.wingtipRightLocalPos.z)
        .applyAxisAngle(this._vUp, rt.rig.root.rotation.y)
        .add(rt.rig.root.position);
      this.selectionReticle.position.set(this._vPos.x, 0.06, this._vPos.z);
      this.selectionReticle.scale.setScalar(1.2);
    }
  }

  private buildSelectedAssetData(): InspectableAssetData | null {
    if (!this.selectedAssetId) return null;
    const [prefix, part] = this.selectedAssetId.split(':');

    if (prefix === 'bay') {
      const bayNum = Number(part);
      const rt =
        bayNum === 47
          ? this.runtimes.get('a321')!
          : bayNum === 29
            ? this.runtimes.get('a320-t2')!
            : this.runtimes.get('a320')!;
      const st = this.aircraftStates[rt.id];
      return {
        assetId: this.selectedAssetId,
        category: 'bay',
        title: `Stand PB ${bayNum}`,
        subtitle: st.apronLabel,
        bayNumber: bayNum,
        apronLabel: st.apronLabel,
        aircraftVariant: st.variant,
        aircraftId: st.id,
        statusLabel: rt.phase === 'on-stand' ? 'OCCUPIED' : 'ACTIVE TURN / CLEAR',
        statusTone: rt.phase === 'on-stand' ? 'active' : 'nominal',
        atcHoldReason: st.atcHoldReason,
        metrics: [
          { label: 'Stop Bars', value: 'A320 / A321' },
          { label: 'Taxi Lane', value: 'Apron Lane H' },
          { label: 'ERA Boundary', value: 'Painted / Clear' },
          { label: 'Wingtip Buffer', value: '6.2 m Clear' },
        ],
        notes: 'Chart-accurate Chennai (MAA) parking stand with curved lead-in line from Apron Taxi Lane H and wingtip-clear service road.',
      };
    }

    const st = this.aircraftStates[prefix];
    if (!st) return null;

    if (part === 'tug') {
      return {
        assetId: this.selectedAssetId,
        category: 'tug',
        title: 'Pushback Tug & Towbar',
        subtitle: `${st.variant} · ${st.registration} (PB ${st.bayNumber})`,
        bayNumber: st.bayNumber,
        apronLabel: st.apronLabel,
        aircraftVariant: st.variant,
        aircraftId: st.id,
        statusLabel:
          st.atcHoldReason === 'PUSHBACK_QUEUE'
            ? 'HOLDING IN TUG STG'
            : st.tugState.toUpperCase(),
        statusTone:
          st.atcHoldReason === 'PUSHBACK_QUEUE'
            ? 'caution'
            : st.tugState === 'coupled'
              ? 'active'
              : 'nominal',
        atcHoldReason: st.atcHoldReason,
        metrics: [
          { label: 'Tug Mode', value: st.tugState },
          { label: 'Towbar Link', value: st.tugState === 'coupled' ? 'Locked to Nose Gear' : 'Detached' },
          { label: 'Push Target', value: 'Apron Taxi Lane H' },
          { label: 'ATC Queue', value: st.atcHoldReason === 'PUSHBACK_QUEUE' ? 'Waiting on H' : 'Clear' },
        ],
        notes: 'Holds inside TUG STG if an opposing stand is already pushing onto Taxi Lane H, then couples, pushes, and returns cleanly.',
      };
    }

    if (part === 'gpu') {
      return {
        assetId: this.selectedAssetId,
        category: 'gpu',
        title: '400Hz Ground Power Unit',
        subtitle: `${st.variant} · ${st.registration} (${st.apronLabel})`,
        bayNumber: st.bayNumber,
        apronLabel: st.apronLabel,
        aircraftVariant: st.variant,
        aircraftId: st.id,
        statusLabel: st.gpuConnected ? 'CONNECTED' : 'STANDBY / UNPLUGGED',
        statusTone: st.gpuConnected ? 'nominal' : 'caution',
        atcHoldReason: st.atcHoldReason,
        metrics: [
          { label: 'Bus Output', value: st.gpuVoltage },
          { label: 'Cable Plug', value: st.gpuConnected ? 'Nose Receptacle Locked' : 'Stowed on Cart' },
          { label: 'Staging Box', value: 'R1 Nose Zone' },
          { label: 'APU Load', value: st.gpuConnected ? 'Offloaded' : 'APU Supplying' },
        ],
        notes: 'Solid-state 400Hz GPU staged inside the painted yellow ERA box.',
      };
    }

    if (part === 'chocks') {
      return {
        assetId: this.selectedAssetId,
        category: 'chocks',
        title: 'Wheel Chock Verification',
        subtitle: `${st.variant} · ${st.registration} (${st.apronLabel})`,
        bayNumber: st.bayNumber,
        apronLabel: st.apronLabel,
        aircraftVariant: st.variant,
        aircraftId: st.id,
        statusLabel: st.chocksInstalled ? 'CHOCKS IN PLACE' : 'CHOCKS REMOVED',
        statusTone: st.chocksInstalled ? 'nominal' : 'caution',
        atcHoldReason: st.atcHoldReason,
        metrics: [
          { label: 'Nose Gear', value: st.chocksInstalled ? 'Fore & Aft Wedged' : 'Clear for Towbar' },
          { label: 'Main Bogies', value: st.chocksInstalled ? 'L/R Secured' : 'Removed' },
          { label: 'ACB Interlock', value: st.acbActive ? 'ACB ON · Hold' : 'ACB OFF · Safe' },
          { label: 'Ground Speed', value: `${st.groundSpeedKts} kt` },
        ],
        notes: 'Ground crew approach nose and main landing gear only when Anti-Collision Beacons are OFF.',
      };
    }

    if (part === 'baggage') {
      return {
        assetId: this.selectedAssetId,
        category: 'baggage',
        title: 'Aft Cargo Hold & Belt Loader',
        subtitle: `${st.variant} · ${st.registration} (${st.apronLabel})`,
        bayNumber: st.bayNumber,
        apronLabel: st.apronLabel,
        aircraftVariant: st.variant,
        aircraftId: st.id,
        statusLabel: st.flightPhase === 'on-stand' && st.stage === 'servicing' ? 'LOADING ACTIVE' : st.aftHoldStatus.toUpperCase(),
        statusTone: st.stage === 'servicing' ? 'active' : 'nominal',
        atcHoldReason: st.atcHoldReason,
        metrics: [
          { label: 'Aft Hold Load', value: `${st.aftHoldLoadKg} kg` },
          { label: 'Fwd Hold Load', value: `${st.fwdHoldLoadKg} kg` },
          { label: 'Belt Boom', value: st.stage === 'servicing' && st.flightPhase === 'on-stand' ? 'Docked at Sill' : 'Retracted Clear' },
          { label: 'Hold Status', value: st.aftHoldStatus },
        ],
        notes:
          st.variant === 'A321'
            ? 'A321neo extended aft + bulk hold accommodates up to 10 LD3-45 containers.'
            : 'A320neo aft cargo hold serviced via sloped hydraulic belt loader.',
      };
    }

    if (part === 'wingwalk') {
      return {
        assetId: this.selectedAssetId,
        category: 'wingwalk',
        title: 'Wingwalk Clearance Line',
        subtitle: `${st.variant} · 35.8 m Wingspan (${st.apronLabel})`,
        bayNumber: st.bayNumber,
        apronLabel: st.apronLabel,
        aircraftVariant: st.variant,
        aircraftId: st.id,
        statusLabel: st.wingwalkCleared ? 'CLEAR FOR TAXI / PUSH' : 'ERA CONES DEPLOYED',
        statusTone: st.wingwalkCleared ? 'nominal' : 'active',
        atcHoldReason: st.atcHoldReason,
        metrics: [
          { label: 'Wingspan', value: '35.80 m (Sharklets)' },
          { label: 'Wingtip Buffer', value: '6.2 m Stand Pitch' },
          { label: 'Service Road Gap', value: '14+ m Clear' },
          { label: 'Wingwalkers', value: 'Port & Starboard Posted' },
        ],
        notes: 'Wingwalkers guard sharklet clearances and ensure painted airside service traffic remains outside aircraft wing envelopes.',
      };
    }

    return {
      assetId: this.selectedAssetId,
      category: 'aircraft',
      title: `Airbus ${st.variant}neo · ${st.registration}`,
      subtitle: `${st.flightNumber} (${st.route}) · ${st.apronLabel}`,
      bayNumber: st.bayNumber,
      apronLabel: st.apronLabel,
      aircraftVariant: st.variant,
      aircraftId: st.id,
      statusLabel: st.locationLabel.toUpperCase(),
      statusTone:
        st.atcHoldReason !== 'NONE'
          ? 'caution'
          : st.flightPhase === 'on-stand'
            ? 'nominal'
            : 'active',
      atcHoldReason: st.atcHoldReason,
      metrics: [
        { label: 'Flight Phase', value: `${st.flightPhase} · ${st.groundSpeedKts} kt` },
        { label: 'ACB Beacons', value: st.acbActive ? 'ON (Strobe)' : 'OFF (Safe)' },
        {
          label: 'Tug / Chocks',
          value:
            st.atcHoldReason === 'PUSHBACK_QUEUE'
              ? 'Tug Held in Box'
              : st.flightPhase === 'pushback' || st.tugState !== 'staged'
                ? `Tug: ${st.tugState}`
                : st.chocksInstalled
                  ? 'Chocks Set'
                  : 'Clear',
        },
        { label: '400Hz GPU', value: st.gpuConnected ? 'Connected · 115V' : 'Disconnected' },
      ],
      notes:
        st.variant === 'A321'
          ? 'Live-cycling Airbus A321neo (44.5 m) operating from PB 47 under Taxi Lane H & RWY 07 landing priority control.'
          : 'Live-cycling Airbus A320neo (37.6 m) executing RWY 07 landing rollout, taxiway IHP holds, turnaround, and coupled pushback.',
    };
  }

  private emitSnapshot(): void {
    const visMap: Record<EnvironmentMode, number> = {
      day: 10000,
      dusk: 7000,
      night: 8500,
      monsoon: 1600,
    };
    const windMap: Record<EnvironmentMode, number> = {
      day: 11,
      dusk: 8,
      night: 6,
      monsoon: 24,
    };
    const oatMap: Record<EnvironmentMode, number> = {
      day: 33,
      dusk: 29,
      night: 26,
      monsoon: 25,
    };

    const clonedStates: Record<string, AircraftTurnaroundState> = {};
    for (const [k, v] of Object.entries(this.aircraftStates)) {
      clonedStates[k] = { ...v, milestones: [...v.milestones] };
    }

    this.onSnapshot({
      environment: this.environmentMode,
      cameraPreset: this.cameraPreset,
      focusedAircraftId: this.focusedAircraftId,
      simSpeed: this.simSpeed,
      selectedAsset: this.buildSelectedAssetData(),
      hoveredAssetId: this.hoveredAssetId,
      aircraftStates: clonedStates,
      isSoftwareRenderer: this.isSoftwareGl,
      windKts: windMap[this.environmentMode],
      visibilityMeters: visMap[this.environmentMode],
      oatCelsius: oatMap[this.environmentMode],
    });
  }

  private raycastAtClientPoint(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveObjects, false);
    for (let i = 0; i < hits.length; i++) {
      const assetId = hits[i].object.userData.assetId;
      if (typeof assetId === 'string') return assetId;
    }
    return null;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const hit = this.raycastAtClientPoint(e.clientX, e.clientY);
    if (hit !== this.hoveredAssetId) {
      this.hoveredAssetId = hit;
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const hit = this.raycastAtClientPoint(e.clientX, e.clientY);
    if (hit) {
      this.selectedAssetId = hit;
      const [prefix] = hit.split(':');
      if (this.runtimes.has(prefix)) {
        this.focusedAircraftId = prefix;
      }
      this.updateSelectionReticle();
      this.emitSnapshot();
    }
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.rafId);
    if (this.fenceTimerId !== null) {
      clearTimeout(this.fenceTimerId);
      this.fenceTimerId = null;
    }
  };

  private readonly handleContextRestored = (): void => {
    this.clock.start();
    this.rafId = requestAnimationFrame(this.tick);
  };

  private readonly handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.fenceTimerId = window.setTimeout(cb, 16);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.fenceTimerId = window.setTimeout(cb, 16);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.clientWaitSync(sync, 0, 0);
      if (status === gl.WAIT_FAILED || status !== gl.TIMEOUT_EXPIRED) {
        gl.deleteSync(sync);
        cb();
      } else {
        this.fenceTimerId = window.setTimeout(poll, 4);
      }
    };
    this.fenceTimerId = window.setTimeout(poll, 0);
  }

  private readonly tick = (): void => {
    if (this.disposed) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedTime += dt;

    this.updateAircraftLifecycle(dt);
    this.updateAircraftAnimations(dt);
    this.updateServiceRoadFleet(dt);
    this.updateSelectionReticle();

    if (
      this.cameraPreset === 'wingwalk' ||
      this.cameraPreset === 'nose' ||
      this.cameraPreset === 'baggage'
    ) {
      this.computeCameraTargetsForPreset(
        this.cameraPreset,
        this._vCamDesired,
        this._vTargetDesired
      );
      const trackK = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(this._vCamDesired, trackK);
      this.controls.target.lerp(this._vTargetDesired, trackK);
      this.isTransitioningCamera = false;
    } else if (this.isTransitioningCamera) {
      const k = 1 - Math.exp(-5.0 * dt);
      this.camera.position.lerp(this.desiredCamPos, k);
      this.controls.target.lerp(this.desiredTarget, k);
      if (
        this.camera.position.distanceTo(this.desiredCamPos) < 0.25 &&
        this.controls.target.distanceTo(this.desiredTarget) < 0.15
      ) {
        this.camera.position.copy(this.desiredCamPos);
        this.controls.target.copy(this.desiredTarget);
        this.isTransitioningCamera = false;
      }
    }

    this.controls.update();
    this.atmosphere.update(dt, this.controls.target);

    if (this.selectionReticle.visible) {
      this.selectionReticle.rotation.y += dt * 0.55;
    }

    if (this.elapsedTime - this.lastSnapshotEmit > 0.25) {
      this.lastSnapshotEmit = this.elapsedTime;
      this.emitSnapshot();
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed) {
          this.rafId = requestAnimationFrame(this.tick);
        }
      });
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    if (this.fenceTimerId !== null) {
      clearTimeout(this.fenceTimerId);
      this.fenceTimerId = null;
    }

    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerup', this.handlePointerUp);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.dispose();
    this.atmosphere.dispose();
    this.textures.dispose();
    this.envTexture.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    });

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

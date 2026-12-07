export type EnvironmentMode = 'day' | 'dusk' | 'night' | 'monsoon';

export type CameraPresetId = 'overview' | 'wingwalk' | 'nose' | 'baggage' | 'orbit';

export type AircraftVariant = 'A320' | 'A321';

export type ApronZoneId = 'apron-south' | 'apron-west-43' | 'apron-mid-46' | 'apron-east-51';

export type TurnaroundStage = 'arrival' | 'servicing' | 'departure-ready';

export type AircraftFlightPhase =
  | 'landing'
  | 'taxi-in'
  | 'on-stand'
  | 'pushback'
  | 'taxi-out'
  | 'takeoff';

export type TugState = 'staged' | 'approaching' | 'coupled' | 'disconnecting' | 'returning';

export type AtcHoldReason =
  | 'NONE'
  | 'PUSHBACK_QUEUE'
  | 'IHP_TRAFFIC'
  | 'RWY_LANDING_PRIORITY'
  | 'FINAL_GO_HOLD';

export type InspectableCategory =
  | 'aircraft'
  | 'tug'
  | 'gpu'
  | 'chocks'
  | 'baggage'
  | 'wingwalk'
  | 'bay';

export interface TurnaroundMilestone {
  id: string;
  label: string;
  code: string;
  targetOffsetMin: string;
  completed: boolean;
  active: boolean;
}

export interface AircraftTurnaroundState {
  id: string;
  registration: string;
  flightNumber: string;
  variant: AircraftVariant;
  bayNumber: number;
  apronLabel: string;
  route: string;
  flightPhase: AircraftFlightPhase;
  stage: TurnaroundStage;
  tugState: TugState;
  atcHoldReason: AtcHoldReason;
  groundSpeedKts: number;
  locationLabel: string;
  acbActive: boolean;
  chocksInstalled: boolean;
  gpuConnected: boolean;
  gpuVoltage: string;
  wingwalkCleared: boolean;
  aftHoldStatus: string;
  aftHoldLoadKg: number;
  fwdHoldLoadKg: number;
  fuelKg: number;
  elapsedMinutes: number;
  targetMinutes: number;
  milestones: TurnaroundMilestone[];
}

export interface InspectableAssetData {
  assetId: string;
  category: InspectableCategory;
  title: string;
  subtitle: string;
  bayNumber: number;
  apronLabel: string;
  aircraftVariant: AircraftVariant;
  aircraftId: string;
  statusLabel: string;
  statusTone: 'nominal' | 'caution' | 'active';
  atcHoldReason: AtcHoldReason;
  metrics: Array<{ label: string; value: string }>;
  notes: string;
}

export interface CameraPresetConfig {
  id: CameraPresetId;
  hotkey: string;
  label: string;
  shortLabel: string;
  description: string;
}

export interface ApronBaySpec {
  bayNumber: number;
  apronZone: ApronZoneId;
  apronName: string;
  x: number;
  z: number;
  /** Y rotation in radians: 0 = nose -Z (North), Math.PI = nose +Z (South) */
  headingRad: number;
  maxCode: 'A320' | 'A321';
  hasAerobridge: boolean;
  subLabel?: string;
}

export interface SimulationSnapshot {
  environment: EnvironmentMode;
  cameraPreset: CameraPresetId;
  focusedAircraftId: string;
  simSpeed: 1 | 2 | 4;
  selectedAsset: InspectableAssetData | null;
  hoveredAssetId: string | null;
  aircraftStates: Record<string, AircraftTurnaroundState>;
  isSoftwareRenderer: boolean;
  windKts: number;
  visibilityMeters: number;
  oatCelsius: number;
}

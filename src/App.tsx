import { useCallback, useEffect, useRef, useState } from 'react';
import { AirportHud } from './hud/AirportHud';
import { AirportSimulationEngine } from './scene/AirportSimulationEngine';
import type {
  CameraPresetId,
  EnvironmentMode,
  SimulationSnapshot,
  TurnaroundStage,
} from './types/airport';

const INITIAL_SNAPSHOT: SimulationSnapshot = {
  environment: 'day',
  cameraPreset: 'overview',
  focusedAircraftId: 'a320',
  simSpeed: 1,
  selectedAsset: null,
  hoveredAssetId: null,
  aircraftStates: {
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
      milestones: [],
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
      milestones: [],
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
      milestones: [],
    },
  },
  isSoftwareRenderer: false,
  windKts: 11,
  visibilityMeters: 10000,
  oatCelsius: 33,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AirportSimulationEngine | null>(null);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(INITIAL_SNAPSHOT);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new AirportSimulationEngine(container, (next) => {
      setSnapshot(next);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectEnvironment = useCallback((mode: EnvironmentMode) => {
    engineRef.current?.setEnvironmentMode(mode);
  }, []);

  const handleSelectCameraPreset = useCallback((preset: CameraPresetId) => {
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleSelectAircraft = useCallback((id: string) => {
    const openDrawer = typeof window !== 'undefined' ? window.innerWidth >= 768 : true;
    engineRef.current?.setFocusedAircraft(id, openDrawer);
  }, []);

  const handleOpenInspection = useCallback(() => {
    engineRef.current?.openFocusedInspection();
  }, []);

  const handleFocusRunwayOverview = useCallback(() => {
    engineRef.current?.focusRunwayOverview();
  }, []);

  const handleSelectSimSpeed = useCallback((speed: 1 | 2 | 4) => {
    engineRef.current?.setSimSpeed(speed);
  }, []);

  const handleSetTurnaroundStage = useCallback((aircraftId: string, stage: TurnaroundStage) => {
    engineRef.current?.setTurnaroundStage(aircraftId, stage);
  }, []);

  const handleCloseSelection = useCallback(() => {
    engineRef.current?.clearSelection();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#070d19]">
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Chennai International Airport 3D Apron Simulation"
      />
      <AirportHud
        snapshot={snapshot}
        onSelectEnvironment={handleSelectEnvironment}
        onSelectCameraPreset={handleSelectCameraPreset}
        onSelectAircraft={handleSelectAircraft}
        onOpenInspection={handleOpenInspection}
        onFocusRunwayOverview={handleFocusRunwayOverview}
        onSelectSimSpeed={handleSelectSimSpeed}
        onSetTurnaroundStage={handleSetTurnaroundStage}
        onCloseSelection={handleCloseSelection}
      />
    </main>
  );
}

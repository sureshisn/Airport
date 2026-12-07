import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Gauge,
  Info,
  Layers,
  Moon,
  Plane,
  Radio,
  ShieldCheck,
  Sun,
  Sunset,
  X,
  Zap,
} from 'lucide-react';
import type {
  AtcHoldReason,
  CameraPresetId,
  EnvironmentMode,
  SimulationSnapshot,
  TurnaroundStage,
} from '../types/airport';
import { CAMERA_PRESETS } from '../scene/AirportSimulationEngine';

interface AirportHudProps {
  snapshot: SimulationSnapshot;
  onSelectEnvironment: (mode: EnvironmentMode) => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onSelectAircraft: (id: string) => void;
  onOpenInspection: () => void;
  onFocusRunwayOverview: () => void;
  onSelectSimSpeed: (speed: 1 | 2 | 4) => void;
  onSetTurnaroundStage: (aircraftId: string, stage: TurnaroundStage) => void;
  onCloseSelection: () => void;
}

const ENV_OPTIONS: Array<{
  id: EnvironmentMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'day', label: 'Day Ops', icon: Sun },
  { id: 'dusk', label: 'Dusk Shift', icon: Sunset },
  { id: 'night', label: 'Night Ops', icon: Moon },
  { id: 'monsoon', label: 'Monsoon Rain', icon: CloudRain },
];

const STAGE_OPTIONS: Array<{ id: TurnaroundStage; label: string }> = [
  { id: 'arrival', label: 'Arrival' },
  { id: 'servicing', label: 'Servicing' },
  { id: 'departure-ready', label: 'Pushback' },
];

function formatHoldBadge(reason: AtcHoldReason): string | null {
  if (reason === 'PUSHBACK_QUEUE') return 'HOLD: TAXI LANE H BUSY';
  if (reason === 'RWY_LANDING_PRIORITY') return 'HOLD: RWY 07 LANDING PRIORITY';
  if (reason === 'IHP_TRAFFIC') return 'HOLD SHORT (IHP): TRAFFIC';
  if (reason === 'FINAL_GO_HOLD') return 'FINAL HOLD: RWY OCCUPIED';
  return null;
}

export const AirportHud: React.FC<AirportHudProps> = ({
  snapshot,
  onSelectEnvironment,
  onSelectCameraPreset,
  onSelectAircraft,
  onOpenInspection,
  onFocusRunwayOverview,
  onSelectSimSpeed,
  onSetTurnaroundStage,
  onCloseSelection,
}) => {
  const [controlsCollapsed, setControlsCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [showCompareDrawer, setShowCompareDrawer] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === '1') onSelectCameraPreset('overview');
      else if (e.key === '2') onSelectCameraPreset('wingwalk');
      else if (e.key === '3') onSelectCameraPreset('nose');
      else if (e.key === '4') onSelectCameraPreset('baggage');
      else if (e.key === '5') onSelectCameraPreset('orbit');
      else if (e.key === 'h' || e.key === 'H') setControlsCollapsed((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelectCameraPreset]);

  const focusedState =
    snapshot.aircraftStates[snapshot.focusedAircraftId] || snapshot.aircraftStates.a320;
  const a320 = snapshot.aircraftStates.a320;
  const a321 = snapshot.aircraftStates.a321;
  const a320t2 = snapshot.aircraftStates['a320-t2'];

  const selected = snapshot.selectedAsset;
  const selectedAircraftState = selected
    ? snapshot.aircraftStates[selected.aircraftId] || focusedState
    : focusedState;

  const selectedHoldText = selected ? formatHoldBadge(selected.atcHoldReason) : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4 md:p-5 select-none">
      {/* MOBILE TOP STRIP (< 768px): Single compact non-blocking bar <= 50px */}
      <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-slate-700/75 bg-[#0b111c]/92 px-2.5 py-1.5 text-slate-100 shadow-lg md:hidden">
        <div className="flex items-center gap-1.5 pr-1 border-r border-slate-700/70 shrink-0">
          <Plane className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-xs font-semibold tracking-tight">MAA</span>
        </div>

        <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSelectAircraft('a320')}
            className={`min-h-[36px] rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              snapshot.focusedAircraftId === 'a320'
                ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/60'
                : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            PB24 · {a320.groundSpeedKts}kt
          </button>
          <button
            type="button"
            onClick={() => onSelectAircraft('a321')}
            className={`min-h-[36px] rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
              snapshot.focusedAircraftId === 'a321'
                ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/60'
                : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            PB47 · {a321.groundSpeedKts}kt
          </button>
          {a320t2 && (
            <button
              type="button"
              onClick={() => onSelectAircraft('a320-t2')}
              className={`min-h-[36px] rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                snapshot.focusedAircraftId === 'a320-t2'
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/60'
                  : 'bg-slate-800/80 text-slate-300'
              }`}
            >
              PB29 · {a320t2.groundSpeedKts}kt
            </button>
          )}
          <button
            type="button"
            onClick={onFocusRunwayOverview}
            className="min-h-[36px] rounded-md bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-300 whitespace-nowrap shrink-0"
          >
            RWY
          </button>
        </div>

        <button
          type="button"
          onClick={() => (selected ? onCloseSelection() : onOpenInspection())}
          aria-label="Inspect focused aircraft"
          className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md px-2 text-[11px] font-medium shrink-0 ${
            selected
              ? 'bg-sky-500 text-slate-950 font-semibold'
              : 'bg-slate-800 text-slate-200'
          }`}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* DESKTOP TOP ROW (>= 768px) */}
      <div className="hidden md:flex items-start justify-between gap-4">
        <div className="pointer-events-auto max-w-xl rounded-lg border border-slate-700/70 bg-[#0b111c]/92 px-4 py-3 text-slate-100 shadow-xl">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Plane className="h-4 w-4 text-amber-400" />
                <h1 className="text-sm font-semibold tracking-tight text-slate-50">
                  Chennai International (MAA)
                </h1>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                RWY 07/25 · TWY B, F, M, G, D1, H · PB 19–36, 43–49, 51–57
              </p>
            </div>
            <div className="text-right font-mono text-[11px] leading-tight text-slate-300 tabular-nums">
              <div className="text-amber-300">{snapshot.windKts} KT</div>
              <div>
                VIS {(snapshot.visibilityMeters / 1000).toFixed(1)} KM · {snapshot.oatCelsius}°C
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2.5">
            <button
              type="button"
              onClick={() => onSelectAircraft('a320')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                snapshot.focusedAircraftId === 'a320'
                  ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/60'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              PB 24 · A320 ({a320.groundSpeedKts} kt)
            </button>
            <button
              type="button"
              onClick={() => onSelectAircraft('a321')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                snapshot.focusedAircraftId === 'a321'
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/60'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              PB 47 · A321 ({a321.groundSpeedKts} kt)
            </button>
            {a320t2 && (
              <button
                type="button"
                onClick={() => onSelectAircraft('a320-t2')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  snapshot.focusedAircraftId === 'a320-t2'
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/60'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                PB 29 · A320 ({a320t2.groundSpeedKts} kt)
              </button>
            )}
            <button
              type="button"
              onClick={onFocusRunwayOverview}
              className="rounded-md bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
            >
              RWY 07/25
            </button>
            <button
              type="button"
              onClick={() => setShowCompareDrawer((v) => !v)}
              className={`ml-auto flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                showCompareDrawer
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/60'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              A320 vs A321
            </button>
          </div>
        </div>

        {/* DESKTOP TOP-RIGHT INSPECTION & COMPARE DRAWERS */}
        <div className="flex flex-col items-end gap-2.5">
          {selected && (
            <div className="pointer-events-auto w-80 lg:w-90 rounded-lg border border-slate-700/75 bg-[#0b111c]/94 p-3.5 text-slate-100 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block h-2 w-2 rounded-xs ${
                        selected.statusTone === 'nominal'
                          ? 'bg-emerald-400'
                          : selected.statusTone === 'caution'
                            ? 'bg-amber-400'
                            : 'bg-sky-400'
                      }`}
                    />
                    <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-300">
                      {selected.statusLabel}
                    </span>
                  </div>
                  <h2 className="mt-1 text-sm font-semibold text-white">{selected.title}</h2>
                  <p className="text-xs text-slate-400">{selected.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={onCloseSelection}
                  aria-label="Close inspection panel"
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {selectedHoldText && (
                <div className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-amber-200">
                  {selectedHoldText}
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2">
                {selected.metrics.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-md border border-slate-800 bg-slate-900/85 px-2.5 py-1.5"
                  >
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                      {m.label}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-medium text-slate-100 tabular-nums">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>

              {selected.category !== 'bay' && (
                <div className="mt-3 border-t border-slate-800 pt-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-medium text-slate-300">
                      {selectedAircraftState.variant} Phase & Tug Override
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      Tug: {selectedAircraftState.tugState}
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    {STAGE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSetTurnaroundStage(selectedAircraftState.id, opt.id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          selectedAircraftState.stage === opt.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="mt-2.5 border-t border-slate-800/80 pt-2 text-[11px] leading-relaxed text-slate-400">
                {selected.notes}
              </p>
            </div>
          )}

          {showCompareDrawer && (
            <div className="pointer-events-auto w-80 lg:w-90 rounded-lg border border-slate-700/75 bg-[#0b111c]/94 p-3.5 text-slate-100 shadow-2xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  A320 vs A321 Turnaround Ops
                </div>
                <button
                  type="button"
                  onClick={() => setShowCompareDrawer(false)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-b border-slate-800 pb-1.5 font-mono text-[10px] text-slate-400">
                <span>PARAMETER</span>
                <span className="text-sky-300">A320 (PB 24)</span>
                <span className="text-amber-300">A321 (PB 47)</span>
              </div>
              <div className="mt-1.5 space-y-1.5 font-mono text-[11px] tabular-nums">
                <div className="grid grid-cols-3 gap-1.5">
                  <span className="text-slate-400">Phase</span>
                  <span className="text-slate-200">{a320.flightPhase}</span>
                  <span className="text-slate-200">{a321.flightPhase}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <span className="text-slate-400">ATC Hold</span>
                  <span className="text-slate-200">{a320.atcHoldReason}</span>
                  <span className="text-slate-200">{a321.atcHoldReason}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <span className="text-slate-400">Tug Status</span>
                  <span className="text-slate-200">{a320.tugState}</span>
                  <span className="text-slate-200">{a321.tugState}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <span className="text-slate-400">ACB Status</span>
                  <span className={a320.acbActive ? 'text-rose-400' : 'text-emerald-300'}>
                    {a320.acbActive ? 'ON (Strobe)' : 'OFF (Safe)'}
                  </span>
                  <span className={a321.acbActive ? 'text-rose-400' : 'text-emerald-300'}>
                    {a321.acbActive ? 'ON (Strobe)' : 'OFF (Safe)'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <span className="text-slate-400">400Hz GPU</span>
                  <span className="text-slate-200">
                    {a320.gpuConnected ? 'PLUGGED' : 'OFFLINE'}
                  </span>
                  <span className="text-slate-200">
                    {a321.gpuConnected ? 'PLUGGED' : 'OFFLINE'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MOBILE SLIM BOTTOM SHEET (< 768px): Opens only on tap, never blocks the top ~64% 3D viewport */}
      {selected && (
        <div className="pointer-events-auto fixed inset-x-2 bottom-2 z-30 max-h-[36vh] overflow-y-auto rounded-t-2xl rounded-b-xl border border-slate-700/80 bg-[#0b111c]/96 p-3 text-slate-100 shadow-2xl md:hidden">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-600" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-block h-2 w-2 rounded-xs shrink-0 ${
                    selected.statusTone === 'nominal'
                      ? 'bg-emerald-400'
                      : selected.statusTone === 'caution'
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                  }`}
                />
                <span className="truncate font-mono text-[10px] font-semibold tracking-wider text-slate-300">
                  {selected.statusLabel}
                </span>
              </div>
              <h2 className="mt-0.5 truncate text-sm font-semibold text-white">{selected.title}</h2>
            </div>
            <button
              type="button"
              onClick={onCloseSelection}
              aria-label="Dismiss inspection drawer"
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800/90 text-slate-300 shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {selectedHoldText && (
            <div className="mt-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 font-mono text-[10px] font-semibold text-amber-200">
              {selectedHoldText}
            </div>
          )}

          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {selected.metrics.slice(0, 4).map((m) => (
              <div
                key={m.label}
                className="rounded-md border border-slate-800 bg-slate-900/90 px-2 py-1"
              >
                <div className="text-[9px] font-medium uppercase tracking-wider text-slate-400">
                  {m.label}
                </div>
                <div className="truncate font-mono text-[11px] font-medium text-slate-100 tabular-nums">
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          {selected.category !== 'bay' && (
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {STAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSetTurnaroundStage(selectedAircraftState.id, opt.id)}
                  className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                    selectedAircraftState.stage === opt.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BOTTOM-CENTER COLLAPSIBLE CONTROL DOCK (Hidden under mobile bottom sheet when inspecting) */}
      <div className={`flex flex-col items-center gap-1.5 ${selected ? 'hidden md:flex' : 'flex'}`}>
        <button
          type="button"
          onClick={() => setControlsCollapsed((prev) => !prev)}
          className="pointer-events-auto flex min-h-[40px] md:min-h-[28px] items-center gap-1.5 rounded-md border border-slate-700/75 bg-[#0b111c]/92 px-3.5 py-1.5 md:py-1 text-xs md:text-[11px] font-medium text-slate-300 shadow-lg transition-colors hover:bg-slate-800 hover:text-white"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-amber-400" />
              Controls [H]
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-amber-400" />
              Hide Controls [H]
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="pointer-events-auto flex w-full max-w-[96vw] md:w-auto flex-col gap-2 rounded-lg border border-slate-700/75 bg-[#0b111c]/94 p-2.5 text-slate-100 shadow-2xl xl:flex-row xl:items-center xl:gap-3">
            {/* Camera Presets [1]-[5] */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              <div className="mr-1 hidden items-center gap-1 text-[11px] font-medium text-slate-400 md:flex shrink-0">
                <Camera className="h-3.5 w-3.5 text-sky-400" />
                <span>CAM</span>
              </div>
              {CAMERA_PRESETS.map((preset) => {
                const active = snapshot.cameraPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.description}
                    onClick={() => onSelectCameraPreset(preset.id)}
                    className={`flex min-h-[40px] md:min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'bg-slate-800/85 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    <span
                      className={`hidden sm:inline font-mono text-[10px] tabular-nums ${
                        active ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      [{preset.hotkey}]
                    </span>
                    <span className="md:hidden">{preset.shortLabel}</span>
                    <span className="hidden md:inline">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden h-6 w-px bg-slate-700/70 xl:block" />

            {/* 4 Environment Modes + Speed */}
            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1">
                {ENV_OPTIONS.map((env) => {
                  const Icon = env.icon;
                  const active = snapshot.environment === env.id;
                  return (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => onSelectEnvironment(env.id)}
                      className={`flex min-h-[40px] md:min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'bg-slate-800/85 text-slate-300 hover:bg-slate-700 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{env.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-slate-700/70">
                <Gauge className="mr-0.5 h-3.5 w-3.5 text-emerald-400" />
                {([1, 2, 4] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onSelectSimSpeed(spd)}
                    className={`min-h-[40px] md:min-h-[30px] rounded-md px-2 py-1 font-mono text-xs font-medium transition-colors tabular-nums ${
                      snapshot.simSpeed === spd
                        ? 'bg-emerald-500 text-slate-950 font-semibold'
                        : 'bg-slate-800/85 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="hidden sm:flex items-center gap-3 font-mono text-[10px] text-slate-400/90">
          <span className="flex items-center gap-1">
            <Compass className="h-3 w-3" /> Drag to orbit · Scroll to zoom
          </span>
          <span className="flex items-center gap-1">
            <Radio className="h-3 w-3" /> Click Aircraft, Tug, GPU, Chocks or Aft Hold
          </span>
          <span className="flex items-center gap-1">
            <Zap className="h-3 w-3" /> {focusedState.variant} · {focusedState.locationLabel}
          </span>
        </div>
      </div>
    </div>
  );
};

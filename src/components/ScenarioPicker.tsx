import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  EyeOff,
  HardHat,
  HeartPulse,
  Home,
  Smartphone,
} from 'lucide-react';
import { REAL_LIFE_SCENARIOS } from '../data/beneficiaryProfiles';
import { RealLifeScenario, ScenarioId, SensorTelemetry } from '../types/seds';

interface ScenarioPickerProps {
  activeScenarioId: ScenarioId | 'custom_check' | null;
  onSelectScenario: (scenario: RealLifeScenario) => void;
  telemetry: SensorTelemetry;
  onChangeTelemetry: (next: SensorTelemetry) => void;
  onRunCustomSignal: () => void;
}

const SCENARIO_META: Record<
  ScenarioId,
  { icon: React.ReactNode; iconBg: string; tag: string }
> = {
  dropped_phone: {
    icon: <Smartphone className="w-4 h-4 text-emerald-700" aria-hidden="true" />,
    iconBg: 'bg-emerald-50 border border-emerald-200',
    tag: 'Skipped · No panic',
  },
  grandpa_slip: {
    icon: <Home className="w-4 h-4 text-amber-700" aria-hidden="true" />,
    iconBg: 'bg-amber-50 border border-amber-200',
    tag: 'Home fall',
  },
  feeling_unsafe: {
    icon: <EyeOff className="w-4 h-4 text-blue-700" aria-hidden="true" />,
    iconBg: 'bg-blue-50 border border-blue-200',
    tag: 'Silent alert',
  },
  workplace_hazard: {
    icon: <HardHat className="w-4 h-4 text-amber-700" aria-hidden="true" />,
    iconBg: 'bg-amber-50 border border-amber-200',
    tag: 'Bay hazard',
  },
  health_trouble: {
    icon: <HeartPulse className="w-4 h-4 text-red-600" aria-hidden="true" />,
    iconBg: 'bg-red-50 border border-red-200',
    tag: 'Pulse alert',
  },
};

export const ScenarioPicker: React.FC<ScenarioPickerProps> = ({
  activeScenarioId,
  onSelectScenario,
  telemetry,
  onChangeTelemetry,
  onRunCustomSignal,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  return (
    <section
      id="scenarios"
      aria-labelledby="scenarios-heading"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <h2
          id="scenarios-heading"
          className="text-base font-semibold text-slate-900 tracking-tight"
        >
          Try a Real-Life Situation
        </h2>

        <button
          type="button"
          onClick={() => setAdvancedOpen((prev) => !prev)}
          aria-expanded={advancedOpen}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <span>Advanced Sensors</span>
          {advancedOpen ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* 5 Crisp 1-Click Scenario Buttons */}
      <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {REAL_LIFE_SCENARIOS.map((scenario) => {
          const isSelected = activeScenarioId === scenario.id;
          const meta = SCENARIO_META[scenario.id];
          return (
            <button
              key={scenario.id}
              type="button"
              onClick={() => onSelectScenario(scenario)}
              className={`group text-left p-3.5 rounded-lg border transition-all duration-150 flex flex-col gap-2.5 cursor-pointer hover:-translate-y-0.5 ${
                isSelected
                  ? 'bg-blue-50/70 border-blue-600 ring-1 ring-blue-600'
                  : 'bg-slate-50/50 border-slate-200 hover:bg-white hover:border-slate-300 hover:shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${meta.iconBg}`}
                >
                  {meta.icon}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {meta.tag}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900 leading-snug group-hover:text-blue-700 transition-colors">
                {scenario.title}
              </div>
            </button>
          );
        })}
      </div>

      {advancedOpen && (
        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/70 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700">
              Manual Sensor Sliders
            </span>
            <button
              type="button"
              onClick={onRunCustomSignal}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Test Custom Signal
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block p-3 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
              <div className="flex justify-between font-medium text-slate-800 mb-1.5">
                <span>Impact</span>
                <span className="font-mono tabular-nums">{telemetry.impactG.toFixed(1)} G</span>
              </div>
              <input
                type="range"
                min={0.2}
                max={7.5}
                step={0.1}
                value={telemetry.impactG}
                onChange={(e) =>
                  onChangeTelemetry({ ...telemetry, impactG: Number(e.target.value) })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </label>

            <label className="block p-3 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
              <div className="flex justify-between font-medium text-slate-800 mb-1.5">
                <span>Heart Rate</span>
                <span className="font-mono tabular-nums">{telemetry.heartRateBpm} BPM</span>
              </div>
              <input
                type="range"
                min={45}
                max={175}
                step={1}
                value={telemetry.heartRateBpm}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...telemetry,
                    heartRateBpm: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </label>

            <label className="block p-3 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
              <div className="flex justify-between font-medium text-slate-800 mb-1.5">
                <span>Stillness</span>
                <span className="font-mono tabular-nums">{telemetry.inactivitySeconds} s</span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={1}
                value={telemetry.inactivitySeconds}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...telemetry,
                    inactivitySeconds: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </label>

            <label className="block p-3 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
              <div className="flex justify-between font-medium text-slate-800 mb-1.5">
                <span>Tilt</span>
                <span className="font-mono tabular-nums">{telemetry.tiltAngleDeg}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={90}
                step={1}
                value={telemetry.tiltAngleDeg}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...telemetry,
                    tiltAngleDeg: Number(e.target.value),
                  })
                }
                className="w-full accent-blue-600 cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}
    </section>
  );
};

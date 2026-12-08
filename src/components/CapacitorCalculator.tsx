import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BatteryCharging, RotateCcw } from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { formatPtNumber } from '../lib/wireGauge';
import {
  calculateSinglePhaseCapacitor,
  calculateSteinmetzCapacitor,
  type CapacitorMode,
  type SinglePhaseCapacitorRole,
} from '../lib/capacitorCalculator';

interface CapacitorCalculatorProps {
  motor: MotorSpec;
}

function inferDefaultVoltage(motor: MotorSpec, mode: CapacitorMode): number {
  const matches = (motor.voltage || '').match(/\d{2,3}/g) || [];
  const nums = matches.map((m) => Number(m)).filter((n) => n >= 100 && n <= 500);
  if (mode === 'single_phase') {
    if (nums.includes(220)) return 220;
    if (nums.includes(127) || nums.includes(110)) return 127;
    return 220;
  }
  if (nums.includes(220)) return 220;
  if (nums.includes(380)) return 380;
  if (nums.includes(127)) return 127;
  return 220;
}

function inferDefaultRole(motor: MotorSpec): SinglePhaseCapacitorRole {
  const spec = (motor.capacitorSpec || '').toLowerCase();
  if (spec.includes('permanente') || spec.includes('óleo') || spec.includes('oleo') || spec.includes('polipropileno')) {
    return 'permanente';
  }
  return 'partida';
}

export const CapacitorCalculator: React.FC<CapacitorCalculatorProps> = ({
  motor,
}) => {
  const initialMode: CapacitorMode =
    motor.phaseType === 'monofasico' ? 'single_phase' : 'steinmetz';

  const [mode, setMode] = useState<CapacitorMode>(initialMode);
  const [powerCvInput, setPowerCvInput] = useState<string>(
    motor.powerCv > 0 ? String(motor.powerCv) : '1'
  );
  const [voltageV, setVoltageV] = useState<number>(() =>
    inferDefaultVoltage(motor, initialMode)
  );
  const [frequencyHz, setFrequencyHz] = useState<number>(
    motor.frequencyHz === 50 ? 50 : 60
  );
  const [capacitorRole, setCapacitorRole] = useState<SinglePhaseCapacitorRole>(() =>
    inferDefaultRole(motor)
  );

  const resetFromMotor = () => {
    const nextMode: CapacitorMode =
      motor.phaseType === 'monofasico' ? 'single_phase' : 'steinmetz';
    setMode(nextMode);
    setPowerCvInput(motor.powerCv > 0 ? String(motor.powerCv) : '1');
    setVoltageV(inferDefaultVoltage(motor, nextMode));
    setFrequencyHz(motor.frequencyHz === 50 ? 50 : 60);
    setCapacitorRole(inferDefaultRole(motor));
  };

  useEffect(() => {
    resetFromMotor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motor.id]);

  const handleModeChange = (nextMode: CapacitorMode) => {
    setMode(nextMode);
    if (nextMode === 'single_phase' && voltageV > 220) {
      setVoltageV(220);
    }
  };

  const singleResult = useMemo(() => {
    if (mode !== 'single_phase') return null;
    return calculateSinglePhaseCapacitor({
      powerCv: Number(powerCvInput.replace(',', '.')),
      voltageV,
      frequencyHz,
      capacitorRole,
    });
  }, [mode, powerCvInput, voltageV, frequencyHz, capacitorRole]);

  const steinmetzResult = useMemo(() => {
    if (mode !== 'steinmetz') return null;
    return calculateSteinmetzCapacitor({
      powerCv: Number(powerCvInput.replace(',', '.')),
      voltageV,
      frequencyHz,
    });
  }, [mode, powerCvInput, voltageV, frequencyHz]);

  return (
    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xs min-w-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <BatteryCharging className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
              Capacitores (Monofásico & Ligação Steinmetz)
            </h3>
            <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 mt-0.5">
              Capacitância em µF, isolação mínima (VAC) e fechamento em rede monofásica
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetFromMotor}
          className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restaurar Ficha</span>
        </button>
      </div>

      <div className="p-4 space-y-4 min-w-0">
        {/* Mode Switcher */}
        <div
          role="group"
          aria-label="Modo de cálculo de capacitor"
          className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 rounded-xl"
        >
          <button
            type="button"
            aria-pressed={mode === 'single_phase'}
            onClick={() => handleModeChange('single_phase')}
            className={`min-h-[38px] px-2 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'single_phase'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-2xs'
                : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
            }`}
          >
            Motor Monofásico (1~)
          </button>
          <button
            type="button"
            aria-pressed={mode === 'steinmetz'}
            onClick={() => handleModeChange('steinmetz')}
            className={`min-h-[38px] px-2 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'steinmetz'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-2xs'
                : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
            }`}
          >
            Trifásico em Rede 1~ (Steinmetz)
          </button>
        </div>

        {/* Original Motor Capacitor Note if present */}
        {motor.capacitorSpec && (
          <div className="px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 flex flex-wrap items-center justify-between gap-2">
            <span>Especificação original da ficha:</span>
            <span className="font-mono font-bold text-amber-800 dark:text-amber-400">
              {motor.capacitorSpec}
            </span>
          </div>
        )}

        {/* Inputs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Potência (CV)
            </label>
            <input
              type="number"
              min={0.1}
              step="any"
              value={powerCvInput}
              onChange={(e) => setPowerCvInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Tensão da Rede
            </label>
            <select
              value={voltageV}
              onChange={(e) => setVoltageV(Number(e.target.value))}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value={127}>127 V</option>
              <option value={220}>220 V</option>
              {mode === 'steinmetz' && <option value={380}>380 V</option>}
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Frequência
            </label>
            <select
              value={frequencyHz}
              onChange={(e) => setFrequencyHz(Number(e.target.value))}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value={60}>60 Hz</option>
              <option value={50}>50 Hz</option>
            </select>
          </div>

          {mode === 'single_phase' ? (
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Função do Capacitor
              </label>
              <select
                value={capacitorRole}
                onChange={(e) =>
                  setCapacitorRole(e.target.value as SinglePhaseCapacitorRole)
                }
                className="w-full min-h-[38px] px-2.5 text-xs sm:text-sm font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              >
                <option value="partida">Partida (Eletrolítico)</option>
                <option value="permanente">Permanente (Óleo)</option>
              </select>
            </div>
          ) : (
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Potência Nominal (kW)
              </label>
              <div className="min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-100 dark:bg-zinc-950/60 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-lg flex items-center tabular-nums">
                {steinmetzResult ? `${formatPtNumber(steinmetzResult.powerKw, 2)} kW` : '—'}
              </div>
            </div>
          )}
        </div>

        {/* Single-Phase Result */}
        {mode === 'single_phase' && singleResult && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-950 border border-zinc-800 text-white">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 block">
                  Faixa Recomendada (µF)
                </span>
                <span className="mt-1 text-2xl font-mono font-bold text-amber-400 tabular-nums block">
                  {singleResult.minUf}–{singleResult.maxUf} µF
                </span>
                <span className="mt-0.5 text-[11px] font-mono text-zinc-400 block tabular-nums">
                  Referência central: {singleResult.nominalUf} µF
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Tensão Mínima de Isolação
                </span>
                <span className="mt-1 text-xl font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {singleResult.minVoltageRating}
                </span>
                <span className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400 block">
                  Rede {singleResult.voltageV} V · {singleResult.frequencyHz} Hz
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Tipo Construtivo
                </span>
                <span className="mt-1 text-sm font-bold text-zinc-950 dark:text-zinc-100 block leading-snug">
                  {singleResult.capacitorTypeLabel}
                </span>
              </div>
            </div>

            {singleResult.warnings.map((w, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 leading-relaxed"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Steinmetz Result */}
        {mode === 'steinmetz' && steinmetzResult && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-950 border border-zinc-800 text-white">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400 block">
                  Cap. Permanente (C_run)
                </span>
                <span className="mt-1 text-2xl font-mono font-bold text-amber-400 tabular-nums block">
                  {steinmetzResult.runUf} µF
                </span>
                <span className="mt-0.5 text-[10px] font-mono text-zinc-400 block">
                  Óleo / Polipropileno
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Cap. Auxiliar Partida
                </span>
                <span className="mt-1 text-lg font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {steinmetzResult.startMinUf}–{steinmetzResult.startMaxUf} µF
                </span>
                <span className="mt-0.5 text-[10px] text-zinc-600 dark:text-zinc-400 block">
                  Opcional p/ carga (c/ botão/relé)
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Fechamento & Isolação
                </span>
                <span className="mt-1 text-base font-bold text-zinc-950 dark:text-zinc-100 block">
                  {steinmetzResult.recommendedConnection}
                </span>
                <span className="mt-0.5 text-[11px] font-mono font-semibold text-amber-800 dark:text-amber-400 block">
                  Mín. {steinmetzResult.minVoltageRating}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Potência Útil (~70%)
                </span>
                <span className="mt-1 text-xl font-mono font-bold text-rose-700 dark:text-rose-400 tabular-nums block">
                  {formatPtNumber(steinmetzResult.effectiveCv, 2)} CV
                </span>
                <span className="mt-0.5 text-[10px] font-mono text-zinc-500 dark:text-zinc-400 block">
                  De {formatPtNumber(steinmetzResult.powerCv, 2)} CV nominais
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Limitações obrigatórias da ligação Steinmetz:</span>
              </div>
              <ul className="list-disc pl-5 space-y-1">
                {steinmetzResult.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {!singleResult && !steinmetzResult && (
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-xs text-zinc-600 dark:text-zinc-400 text-center">
            Informe uma potência positiva em CV para dimensionar os capacitores.
          </div>
        )}
      </div>
    </section>
  );
};

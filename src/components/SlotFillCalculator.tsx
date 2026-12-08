import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  RotateCcw,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { formatPtNumber } from '../lib/wireGauge';
import {
  calculateSlotFill,
  inferLayersInSlotFromMotor,
  inferTurnsPerCoilFromMotor,
  type SlotFillStatus,
} from '../lib/slotFillCalculator';

interface SlotFillCalculatorProps {
  motor: MotorSpec;
}

function getDefaultSlotGeometry(boreDiameterMm?: number): {
  b1: string;
  b2: string;
  h: string;
} {
  if (boreDiameterMm && boreDiameterMm >= 130) {
    return { b1: '6.8', b2: '9.2', h: '18.0' };
  }
  if (boreDiameterMm && boreDiameterMm <= 70) {
    return { b1: '4.2', b2: '5.8', h: '11.5' };
  }
  return { b1: '5.5', b2: '7.5', h: '14.0' };
}

export const SlotFillCalculator: React.FC<SlotFillCalculatorProps> = ({ motor }) => {
  const defaultGeom = useMemo(
    () => getDefaultSlotGeometry(motor.boreDiameterMm),
    [motor.boreDiameterMm]
  );

  const [b1Input, setB1Input] = useState<string>(defaultGeom.b1);
  const [b2Input, setB2Input] = useState<string>(defaultGeom.b2);
  const [hInput, setHInput] = useState<string>(defaultGeom.h);
  const [linerInput, setLinerInput] = useState<string>('0.25');
  const [wedgeInput, setWedgeInput] = useState<string>('1.8');
  const [separatorInput, setSeparatorInput] = useState<string>('0.25');
  const [turnsInput, setTurnsInput] = useState<string>(() =>
    String(inferTurnsPerCoilFromMotor(motor))
  );
  const [layersInSlot, setLayersInSlot] = useState<1 | 2>(() =>
    inferLayersInSlotFromMotor(motor)
  );
  const [wireSpecInput, setWireSpecInput] = useState<string>(
    motor.wireAwg || '1x AWG 21'
  );

  const resetFromMotor = () => {
    const geom = getDefaultSlotGeometry(motor.boreDiameterMm);
    setB1Input(geom.b1);
    setB2Input(geom.b2);
    setHInput(geom.h);
    setLinerInput('0.25');
    setWedgeInput('1.8');
    setSeparatorInput('0.25');
    setTurnsInput(String(inferTurnsPerCoilFromMotor(motor)));
    setLayersInSlot(inferLayersInSlotFromMotor(motor));
    setWireSpecInput(motor.wireAwg || '1x AWG 21');
  };

  useEffect(() => {
    resetFromMotor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motor.id]);

  const result = useMemo(() => {
    return calculateSlotFill({
      slotTopWidthMm: Number(b1Input.replace(',', '.')),
      slotBottomWidthMm: Number(b2Input.replace(',', '.')),
      slotHeightMm: Number(hInput.replace(',', '.')),
      linerThicknessMm: Number(linerInput.replace(',', '.')),
      wedgeAllowanceMm: Number(wedgeInput.replace(',', '.')),
      separatorThicknessMm: Number(separatorInput.replace(',', '.')),
      turnsPerCoil: Number(turnsInput.replace(',', '.')),
      layersInSlot,
      wireSpec: wireSpecInput,
    });
  }, [
    b1Input,
    b2Input,
    hInput,
    linerInput,
    wedgeInput,
    separatorInput,
    turnsInput,
    layersInSlot,
    wireSpecInput,
  ]);

  const statusStyles: Record<
    SlotFillStatus,
    {
      bar: string;
      badge: string;
      card: string;
      label: string;
    }
  > = {
    folgado: {
      bar: 'bg-emerald-500',
      badge:
        'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
      card:
        'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-200',
      label: 'Folgado',
    },
    ideal: {
      bar: 'bg-emerald-600',
      badge:
        'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
      card:
        'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-200',
      label: 'Ideal',
    },
    apertado: {
      bar: 'bg-amber-500',
      badge:
        'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30',
      card:
        'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800/70 text-amber-950 dark:text-amber-200',
      label: 'Apertado',
    },
    critico: {
      bar: 'bg-rose-600',
      badge:
        'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/30',
      card:
        'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-200',
      label: 'Crítico',
    },
  };

  return (
    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xs min-w-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
              Fator de Enchimento da Ranhura (Slot Fill)
            </h3>
            <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 mt-0.5">
              Verificação geométrica de acomodação manual dos fios na ranhura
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
        {/* Geometry + Winding Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Slot Geometry */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wide text-zinc-800 dark:text-zinc-200 pb-1.5 border-b border-zinc-200 dark:border-zinc-800">
              1. Geometria da Ranhura & Isolação (mm)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Boca b1 (mm)
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.1"
                  value={b1Input}
                  onChange={(e) => setB1Input(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Fundo b2 (mm)
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.1"
                  value={b2Input}
                  onChange={(e) => setB2Input(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Altura h (mm)
                </label>
                <input
                  type="number"
                  min={2}
                  step="0.1"
                  value={hInput}
                  onChange={(e) => setHInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Papel (mm)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.05"
                  value={linerInput}
                  onChange={(e) => setLinerInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Cunha (mm)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={wedgeInput}
                  onChange={(e) => setWedgeInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Separador
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.05"
                  disabled={layersInSlot === 1}
                  value={separatorInput}
                  onChange={(e) => setSeparatorInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg disabled:opacity-45"
                />
              </div>
            </div>
          </div>

          {/* Winding In Slot */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wide text-zinc-800 dark:text-zinc-200 pb-1.5 border-b border-zinc-200 dark:border-zinc-800">
              2. Bobina Alojada na Ranhura
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Espiras / Bobina
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={turnsInput}
                  onChange={(e) => setTurnsInput(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Camadas na Ranhura
                </label>
                <div className="grid grid-cols-2 gap-1">
                  {([1, 2] as const).map((layer) => (
                    <button
                      key={layer}
                      type="button"
                      aria-pressed={layersInSlot === layer}
                      onClick={() => setLayersInSlot(layer)}
                      className={`min-h-[38px] px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        layersInSlot === layer
                          ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                          : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {layer === 1 ? '1 (Única)' : '2 (Dupla)'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Bitola do Fio (AWG / Paralelo / Combinado)
              </label>
              <input
                type="text"
                value={wireSpecInput}
                onChange={(e) => setWireSpecInput(e.target.value)}
                placeholder="Ex: 1x AWG 22, 2 fios 21, 1x 18 + 1x 19 AWG"
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Result Area */}
        {!result ? (
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-xs text-zinc-600 dark:text-zinc-400 text-center">
            Informe dimensões válidas da ranhura, espiras e uma bitola AWG reconhecida (ex: <span className="font-mono">1x AWG 21</span> ou <span className="font-mono">2 fios 20</span>).
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Visual Occupancy Meter */}
            <div className="p-4 rounded-xl bg-white dark:bg-zinc-950/70 border border-zinc-300 dark:border-zinc-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                    Ocupação da Ranhura (Cobre Nu)
                  </span>
                  <div className="flex items-baseline gap-2.5 mt-0.5">
                    <span className="text-2xl font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums">
                      {formatPtNumber(result.bareFillPercent, 1)}%
                    </span>
                    <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                      ({formatPtNumber(result.insulatedFillPercent, 1)}% c/ esmalte)
                    </span>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-1 text-xs font-bold rounded-md border ${
                    statusStyles[result.status].badge
                  }`}
                >
                  {statusStyles[result.status].label}
                </span>
              </div>

              {/* Progress Bar (scaled cleanly to 60% max for manual winding clarity, marker at 42% & 46%) */}
              <div className="space-y-1">
                <div className="relative h-4 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      statusStyles[result.status].bar
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(2, (result.bareFillPercent / 60) * 100))}%`,
                    }}
                  />
                  {/* Ideal cap marker at 42% (70% of 60% scale) */}
                  <div
                    aria-hidden="true"
                    title="Limite ideal manual: 42%"
                    className="absolute top-0 bottom-0 w-0.5 bg-zinc-900/45 dark:bg-white/45"
                    style={{ left: '70%' }}
                  />
                  {/* Critical marker at 46% (76.67% of 60% scale) */}
                  <div
                    aria-hidden="true"
                    title="Limite crítico manual: 46%"
                    className="absolute top-0 bottom-0 w-0.5 bg-rose-900/60 dark:bg-rose-300/60"
                    style={{ left: '76.7%' }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                  <span>0%</span>
                  <span>35% Folgado</span>
                  <span>42% Ideal</span>
                  <span>46% Crítico</span>
                  <span>60%+</span>
                </div>
              </div>
            </div>

            {/* Area Breakdown Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Área Útil Ranhura
                </span>
                <span className="mt-0.5 text-base font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {formatPtNumber(result.netSlotAreaMm2, 1)} mm²
                </span>
                <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                  Bruta: {formatPtNumber(result.grossAreaMm2, 1)} mm²
                </span>
              </div>

              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Cobre na Ranhura
                </span>
                <span className="mt-0.5 text-base font-mono font-bold text-amber-800 dark:text-amber-400 tabular-nums block">
                  {formatPtNumber(result.copperAreaMm2, 2)} mm²
                </span>
                <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                  {Number(turnsInput) * layersInSlot} cond. × {formatPtNumber(result.wireAreaMm2, 3)}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Enchimento Nu
                </span>
                <span className="mt-0.5 text-base font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {formatPtNumber(result.bareFillPercent, 1)}%
                </span>
                <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                  Alvo manual: 35–42%
                </span>
              </div>

              <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Com Esmalte (×1,18)
                </span>
                <span className="mt-0.5 text-base font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {formatPtNumber(result.insulatedFillPercent, 1)}%
                </span>
                <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                  {formatPtNumber(result.insulatedCopperAreaMm2, 2)} mm²
                </span>
              </div>
            </div>

            {/* Practical Bench Diagnosis */}
            <div
              className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs leading-relaxed ${
                statusStyles[result.status].card
              }`}
            >
              {result.status === 'folgado' || result.status === 'ideal' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>
                <strong>Diagnóstico de inserção:</strong> {result.classification}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

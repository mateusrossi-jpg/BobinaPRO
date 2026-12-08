import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Scale,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import {
  calculateCopperWeight,
  compareCopperWeightWithMeasured,
  getInitialCopperWeightDefaults,
} from '../lib/copperWeight';
import { formatPtNumber } from '../lib/wireGauge';
import type { WindingLayer } from '../lib/windingCalculator';

interface CopperWeightCalculatorProps {
  motor: MotorSpec;
  onSaveCopperWeight?: (motor: MotorSpec, weightKg: number) => Promise<void>;
}

export const CopperWeightCalculator: React.FC<CopperWeightCalculatorProps> = ({
  motor,
  onSaveCopperWeight,
}) => {
  const [savingTarget, setSavingTarget] = useState<'estimated' | 'measured' | null>(null);
  const defaults = useMemo(() => getInitialCopperWeightDefaults(motor), [motor]);

  const [diameterInput, setDiameterInput] = useState<string>(() =>
    formatPtNumber(defaults.diameterMm, 3)
  );
  const [strands, setStrands] = useState<number>(defaults.strands);
  const [turnsInput, setTurnsInput] = useState<string>(() =>
    String(defaults.turnsPerCoil).replace('.', ',')
  );
  const [slotsInput, setSlotsInput] = useState<string>(() =>
    String(defaults.slots)
  );
  const [layer, setLayer] = useState<WindingLayer>(defaults.layer);
  const [meanTurnMmInput, setMeanTurnMmInput] = useState<string>(() =>
    String(defaults.meanTurnLengthMm)
  );
  const [measuredRealKgInput, setMeasuredRealKgInput] = useState<string>(() =>
    defaults.initialMeasuredKg !== undefined && defaults.initialMeasuredKg > 0
      ? formatPtNumber(defaults.initialMeasuredKg, 2)
      : ''
  );

  useEffect(() => {
    setDiameterInput(formatPtNumber(defaults.diameterMm, 3));
    setStrands(defaults.strands);
    setTurnsInput(String(defaults.turnsPerCoil).replace('.', ','));
    setSlotsInput(String(defaults.slots));
    setLayer(defaults.layer);
    setMeanTurnMmInput(String(defaults.meanTurnLengthMm));
    setMeasuredRealKgInput(
      defaults.initialMeasuredKg !== undefined && defaults.initialMeasuredKg > 0
        ? formatPtNumber(defaults.initialMeasuredKg, 2)
        : ''
    );
  }, [motor.id, defaults]);

  const parsedDiameterMm = Number(diameterInput.trim().replace(',', '.'));
  const parsedTurns = Number(turnsInput.trim().replace(',', '.'));
  const parsedSlots = Number(slotsInput.trim().replace(',', '.'));
  const parsedMeanTurnMm = Number(meanTurnMmInput.trim().replace(',', '.'));
  const parsedMeasuredRealKg = Number(measuredRealKgInput.trim().replace(',', '.'));

  const result = useMemo(
    () =>
      calculateCopperWeight({
        diameterMm: parsedDiameterMm,
        strands,
        turnsPerCoil: parsedTurns,
        slots: parsedSlots,
        layer,
        meanTurnLengthMm: parsedMeanTurnMm,
      }),
    [parsedDiameterMm, strands, parsedTurns, parsedSlots, layer, parsedMeanTurnMm]
  );

  const comparison = useMemo(() => {
    if (!result || !measuredRealKgInput.trim()) return null;
    return compareCopperWeightWithMeasured(
      result,
      parsedMeasuredRealKg,
      parsedMeanTurnMm
    );
  }, [result, measuredRealKgInput, parsedMeasuredRealKg, parsedMeanTurnMm]);

  const expectedInitialMeasured =
    defaults.initialMeasuredKg !== undefined && defaults.initialMeasuredKg > 0
      ? formatPtNumber(defaults.initialMeasuredKg, 2)
      : '';

  const isModified =
    diameterInput !== formatPtNumber(defaults.diameterMm, 3) ||
    strands !== defaults.strands ||
    turnsInput !== String(defaults.turnsPerCoil).replace('.', ',') ||
    slotsInput !== String(defaults.slots) ||
    layer !== defaults.layer ||
    meanTurnMmInput !== String(defaults.meanTurnLengthMm) ||
    measuredRealKgInput !== expectedInitialMeasured;

  const handleReset = () => {
    setDiameterInput(formatPtNumber(defaults.diameterMm, 3));
    setStrands(defaults.strands);
    setTurnsInput(String(defaults.turnsPerCoil).replace('.', ','));
    setSlotsInput(String(defaults.slots));
    setLayer(defaults.layer);
    setMeanTurnMmInput(String(defaults.meanTurnLengthMm));
    setMeasuredRealKgInput(expectedInitialMeasured);
  };

  const handleCalibrateMeanTurn = () => {
    if (!comparison) return;
    setMeanTurnMmInput(String(comparison.impliedMeanTurnLengthMm));
  };

  const handleSaveWeight = async (target: 'estimated' | 'measured', kg: number) => {
    if (!onSaveCopperWeight) return;
    setSavingTarget(target);
    try {
      await onSaveCopperWeight(motor, Math.round(kg * 100) / 100);
    } finally {
      setSavingTarget(null);
    }
  };

  return (
    <section
      aria-label="Utilitário de Cálculo e Conferência de Peso de Cobre"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
            Utilitário de Peso de Cobre: Estimado vs. Peso Medido Real (kg)
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Estime a massa total de cobre pela quantidade de fios, número de ranhuras e diâmetro do fio, e compare com o peso real aferido na balança da oficina.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {motor.copperWeightKg !== undefined && (
            <span className="text-xs font-mono text-slate-600 dark:text-zinc-300 tabular-nums whitespace-nowrap shrink-0">
              Ficha: {formatPtNumber(motor.copperWeightKg, 2)} kg
            </span>
          )}
          {isModified && (
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Restaurar da Ficha</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 1: Winding Geometry & Wire Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
        <div>
          <label
            htmlFor={`cu-dia-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
          >
            Diâmetro do Fio Nu (mm)
          </label>
          <div className="relative flex items-center">
            <input
              id={`cu-dia-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={diameterInput}
              onChange={(e) => setDiameterInput(e.target.value)}
              placeholder="0,723"
              className="w-full min-h-[42px] pl-3 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
              mm
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor={`cu-strands-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
          >
            Quantidade de Fios (Paralelo)
          </label>
          <select
            id={`cu-strands-${motor.id}`}
            value={strands}
            onChange={(e) => setStrands(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 cursor-pointer"
          >
            {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
              <option key={n} value={n}>
                {n}× {n === 1 ? 'fio (simples)' : 'fios em paralelo'}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`cu-slots-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
          >
            Número de Ranhuras (Z)
          </label>
          <input
            id={`cu-slots-${motor.id}`}
            type="number"
            min={6}
            max={144}
            step={2}
            value={slotsInput}
            onChange={(e) => setSlotsInput(e.target.value)}
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
          />
        </div>

        <div>
          <label
            htmlFor={`cu-turns-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
          >
            Espiras por Bobina
          </label>
          <input
            id={`cu-turns-${motor.id}`}
            type="text"
            inputMode="decimal"
            value={turnsInput}
            onChange={(e) => setTurnsInput(e.target.value)}
            placeholder="42"
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
          />
        </div>
      </div>

      {/* Row 2: Layer, Mean Turn Length & Measured Real Weight on Bench Scale */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
        <div>
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
            Camada de Enrolamento
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md">
            {(
              [
                { id: 'unica', label: 'Única (Z/2 bob.)' },
                { id: 'dupla', label: 'Dupla (Z bob.)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayer(opt.id)}
                className={`min-h-[34px] px-2 py-1 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  layer === opt.id
                    ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor={`cu-lm-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
          >
            Espira Média da Forma (mm)
          </label>
          <div className="relative flex items-center">
            <input
              id={`cu-lm-${motor.id}`}
              type="number"
              min={60}
              max={3500}
              step={5}
              value={meanTurnMmInput}
              onChange={(e) => setMeanTurnMmInput(e.target.value)}
              className="w-full min-h-[42px] pl-3 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
              mm
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor={`cu-real-kg-${motor.id}`}
            className="block text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5"
          >
            Peso Medido Real na Balança (kg)
          </label>
          <div className="relative flex items-center">
            <Scale className="w-4 h-4 text-amber-600 dark:text-amber-400 absolute left-3 pointer-events-none" />
            <input
              id={`cu-real-kg-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={measuredRealKgInput}
              onChange={(e) => setMeasuredRealKgInput(e.target.value)}
              placeholder="Ex: 1,45"
              className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm font-mono font-bold tabular-nums bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-amber-400/70 dark:border-amber-500/40 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 text-xs font-mono font-semibold text-amber-700 dark:text-amber-400 pointer-events-none">
              kg
            </span>
          </div>
        </div>
      </div>

      {/* Results & Comparison Strip */}
      {result ? (
        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40">
            <div className="px-3.5 py-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Peso Estimado (Cálculo)
              </span>
              <span className="text-xl font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                {formatPtNumber(result.copperWeightKg, 2)} kg
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                ~{Math.round(result.copperWeightKg * 1000)} g ·{' '}
                {formatPtNumber(result.totalWireLengthM, 1)} m de fio
              </span>
            </div>

            <div className="px-3.5 py-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Peso Medido Real (Balança)
              </span>
              <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                {comparison
                  ? `${formatPtNumber(comparison.measuredKg, 2)} kg`
                  : 'Não informado'}
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                {comparison
                  ? `~${Math.round(comparison.measuredKg * 1000)} g aferidos`
                  : 'Digite o peso real acima'}
              </span>
            </div>

            <div className="px-3.5 py-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Diferença (Real vs. Estimado)
              </span>
              {comparison ? (
                <>
                  <span
                    className={`text-xl font-mono font-bold tabular-nums ${
                      comparison.status === 'compativel'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : comparison.status === 'atencao'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {comparison.deltaPercent > 0 ? '+' : ''}
                    {formatPtNumber(comparison.deltaPercent, 1)}%
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                    {comparison.deltaKg > 0 ? '+' : ''}
                    {formatPtNumber(comparison.deltaKg, 2)} kg (
                    {comparison.deltaGrams > 0 ? '+' : ''}
                    {comparison.deltaGrams} g)
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xl font-mono font-bold text-slate-400 dark:text-zinc-500 tabular-nums">
                    —
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                    Aguardando pesagem real
                  </span>
                </>
              )}
            </div>

            <div className="px-3.5 py-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Separar no Estoque (+6%)
              </span>
              <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                {formatPtNumber(
                  comparison
                    ? Math.max(result.recommendedPurchaseKg, comparison.measuredKg * 1.05)
                    : result.recommendedPurchaseKg,
                  2
                )}{' '}
                kg
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                {result.coilsCount} bobinas · {formatPtNumber(result.totalTurns, 0)} esp. totais
              </span>
            </div>
          </div>

          {/* Comparison Diagnostic Card */}
          {comparison && (
            <div
              className={`p-3.5 rounded-md border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                comparison.status === 'compativel'
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                  : comparison.status === 'atencao'
                  ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20'
                  : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {comparison.status === 'compativel' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : comparison.status === 'atencao' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <span
                    className={`block text-xs font-bold ${
                      comparison.status === 'compativel'
                        ? 'text-emerald-900 dark:text-emerald-300'
                        : comparison.status === 'atencao'
                        ? 'text-amber-900 dark:text-amber-300'
                        : 'text-rose-900 dark:text-rose-300'
                    }`}
                  >
                    {comparison.statusLabel}
                  </span>
                  <p className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                    {comparison.diagnosis}
                  </p>
                </div>
              </div>

              {comparison.impliedMeanTurnLengthMm !== parsedMeanTurnMm && (
                <button
                  type="button"
                  onClick={handleCalibrateMeanTurn}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    Calibrar Espira ({comparison.impliedMeanTurnLengthMm} mm)
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Action Bar: Save Estimated or Measured Weight to Motor */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
              Seção total: <span className="font-mono font-semibold">{formatPtNumber(result.totalCopperAreaMm2, 3)} mm²</span> ({strands}× Ø {formatPtNumber(parsedDiameterMm, 3)} mm) · Densidade do cobre eletrolítico: <span className="font-mono">8,96 g/cm³</span>.
            </p>

            {onSaveCopperWeight && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {comparison && (
                  <button
                    type="button"
                    disabled={savingTarget !== null}
                    onClick={() => handleSaveWeight('measured', comparison.measuredKg)}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {savingTarget === 'measured' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Scale className="w-3.5 h-3.5" />
                    )}
                    <span>
                      Salvar Peso Real ({formatPtNumber(comparison.measuredKg, 2)} kg)
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={savingTarget !== null}
                  onClick={() => handleSaveWeight('estimated', result.copperWeightKg)}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 rounded-md hover:bg-amber-100 dark:hover:bg-amber-500/25 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {savingTarget === 'estimated' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Salvar Estimado ({formatPtNumber(result.copperWeightKg, 2)} kg)
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 text-xs text-slate-500 dark:text-zinc-400">
          Informe valores positivos para diâmetro, quantidade de fios, ranhuras, espiras e comprimento médio da espira para calcular o peso em kg.
        </div>
      )}
    </section>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Ruler,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import {
  AWG_TABLE,
  awgToAreaMm2,
  awgToDiameterMm,
  convertAreaMm2ToAwg,
  formatPtNumber,
  parseMotorWireAreaMm2,
  parsePrimaryAwgAndStrands,
} from '../lib/wireGauge';

interface WireCrossSectionAwgCalculatorProps {
  motor: MotorSpec;
}

type ConversionDirection = 'mm2-to-awg' | 'awg-to-mm2';

const WORKSHOP_AWG_LIST = AWG_TABLE.filter(
  (entry) => entry.awg >= 8 && entry.awg <= 32
);

function parseInitialAwgAndStrands(wireAwg?: string): {
  awg: number;
  strands: number;
} {
  return parsePrimaryAwgAndStrands(wireAwg, 8);
}

export const WireCrossSectionAwgCalculator: React.FC<
  WireCrossSectionAwgCalculatorProps
> = ({ motor }) => {
  const motorMainParsed = useMemo(
    () => parseMotorWireAreaMm2(motor.wireAwg, motor.wireMm),
    [motor.wireAwg, motor.wireMm]
  );

  const motorAuxParsed = useMemo(
    () => (motor.auxWireAwg ? parseMotorWireAreaMm2(motor.auxWireAwg) : null),
    [motor.auxWireAwg]
  );

  const initialAwgSpec = useMemo(
    () => parseInitialAwgAndStrands(motor.wireAwg),
    [motor.wireAwg]
  );

  const [direction, setDirection] = useState<ConversionDirection>('mm2-to-awg');
  const [areaMm2Input, setAreaMm2Input] = useState<string>(() =>
    motorMainParsed ? formatPtNumber(motorMainParsed.totalMm2, 3) : '0,823'
  );
  const [selectedAwg, setSelectedAwg] = useState<number>(initialAwgSpec.awg);
  const [strands, setStrands] = useState<number>(initialAwgSpec.strands);
  const [currentDensityInput, setCurrentDensityInput] = useState<string>('4,5');
  const [showReferenceTable, setShowReferenceTable] = useState<boolean>(false);

  useEffect(() => {
    const spec = parseInitialAwgAndStrands(motor.wireAwg);
    setSelectedAwg(spec.awg);
    setStrands(spec.strands);
    if (motorMainParsed) {
      setAreaMm2Input(formatPtNumber(motorMainParsed.totalMm2, 3));
    } else {
      setAreaMm2Input(formatPtNumber(awgToAreaMm2(spec.awg) * spec.strands, 3));
    }
  }, [motor.id, motor.wireAwg, motorMainParsed]);

  const handleLoadMotorWire = (type: 'main' | 'aux') => {
    if (type === 'main') {
      const spec = parseInitialAwgAndStrands(motor.wireAwg);
      setSelectedAwg(spec.awg);
      setStrands(spec.strands);
      const area = motorMainParsed
        ? motorMainParsed.totalMm2
        : awgToAreaMm2(spec.awg) * spec.strands;
      setAreaMm2Input(formatPtNumber(area, 3));
    } else if (type === 'aux' && motorAuxParsed) {
      const spec = parseInitialAwgAndStrands(motor.auxWireAwg);
      setSelectedAwg(spec.awg);
      setStrands(spec.strands);
      setAreaMm2Input(formatPtNumber(motorAuxParsed.totalMm2, 3));
    }
  };

  const handleAreaChange = (val: string) => {
    setDirection('mm2-to-awg');
    setAreaMm2Input(val);
    const num = Number(val.trim().replace(',', '.'));
    if (Number.isFinite(num) && num > 0) {
      const res = convertAreaMm2ToAwg(num, strands);
      if (res) {
        setSelectedAwg(res.nearest.awg);
      }
    }
  };

  const handleAwgChange = (newAwg: number) => {
    setDirection('awg-to-mm2');
    setSelectedAwg(newAwg);
    const totalArea = awgToAreaMm2(newAwg) * strands;
    setAreaMm2Input(formatPtNumber(totalArea, 3));
  };

  const handleStrandsChange = (newStrands: number) => {
    setStrands(newStrands);
    if (direction === 'awg-to-mm2') {
      const totalArea = awgToAreaMm2(selectedAwg) * newStrands;
      setAreaMm2Input(formatPtNumber(totalArea, 3));
    } else {
      const num = Number(areaMm2Input.trim().replace(',', '.'));
      if (Number.isFinite(num) && num > 0) {
        const res = convertAreaMm2ToAwg(num, newStrands);
        if (res) {
          setSelectedAwg(res.nearest.awg);
        }
      }
    }
  };

  const calc = useMemo(() => {
    const rawArea = Number(areaMm2Input.trim().replace(',', '.'));
    const rawJ = Number(currentDensityInput.trim().replace(',', '.'));
    const safeJ = Number.isFinite(rawJ) && rawJ > 0 ? rawJ : 4.5;

    const singleAwgAreaMm2 = awgToAreaMm2(selectedAwg);
    const singleAwgDiameterMm = awgToDiameterMm(selectedAwg);
    const totalAwgAreaMm2 = singleAwgAreaMm2 * strands;

    const effectiveTargetAreaMm2 =
      direction === 'mm2-to-awg' && Number.isFinite(rawArea) && rawArea > 0
        ? rawArea
        : totalAwgAreaMm2;

    const mm2ToAwgResult = convertAreaMm2ToAwg(effectiveTargetAreaMm2, strands);

    // Resistência linear do cobre a 20°C: R = ρ / A, onde ρ = 17,241 Ω·mm²/km
    const activeAreaMm2 =
      direction === 'awg-to-mm2'
        ? totalAwgAreaMm2
        : mm2ToAwgResult
        ? mm2ToAwgResult.nearest.areaMm2 * strands
        : totalAwgAreaMm2;

    const resistanceOhmPerKm20C =
      activeAreaMm2 > 0 ? 17.241 / activeAreaMm2 : 0;

    // Capacidade de corrente estimada para a densidade de corrente J (A/mm²)
    const maxCurrentAmp = activeAreaMm2 * safeJ;

    // Diâmetro equivalente caso fosse um único condutor com a seção total
    const equivalentSingleDiameterMm =
      effectiveTargetAreaMm2 > 0
        ? Math.sqrt((4 * effectiveTargetAreaMm2) / Math.PI)
        : 0;

    return {
      valid: effectiveTargetAreaMm2 > 0 && Boolean(mm2ToAwgResult),
      effectiveTargetAreaMm2,
      singleAwgAreaMm2,
      singleAwgDiameterMm,
      totalAwgAreaMm2,
      mm2ToAwgResult,
      resistanceOhmPerKm20C,
      maxCurrentAmp,
      safeJ,
      equivalentSingleDiameterMm,
    };
  }, [
    areaMm2Input,
    selectedAwg,
    strands,
    direction,
    currentDensityInput,
  ]);

  return (
    <section
      aria-label="Calculadora Bidirecional de Seção Transversal (mm²) e Bitola AWG"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Ruler className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Seção Transversal do Cobre (mm² ↔ AWG)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Converta bidirecionalmente a área da seção transversal (<span className="font-mono">mm²</span>) para bitola <span className="font-mono">AWG</span> (ASTM B258) e vice-versa, com suporte a condutores em paralelo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {motorMainParsed && (
            <button
              type="button"
              onClick={() => handleLoadMotorWire('main')}
              className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
              title="Restaurar bitola original do enrolamento principal deste motor"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                Fio do Motor: {motor.wireAwg} ({formatPtNumber(motorMainParsed.totalMm2, 3)} mm²)
              </span>
            </button>
          )}
          {motorAuxParsed && (
            <button
              type="button"
              onClick={() => handleLoadMotorWire('aux')}
              className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 cursor-pointer"
            >
              Auxiliar ({formatPtNumber(motorAuxParsed.totalMm2, 3)} mm²)
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowReferenceTable((v) => !v)}
            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Tabela AWG × mm²</span>
            {showReferenceTable ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Sentido da conversão de bitola"
          className="inline-flex p-1 bg-slate-100 dark:bg-zinc-800 rounded-md border border-slate-200/80 dark:border-zinc-700"
        >
          <button
            type="button"
            onClick={() => setDirection('mm2-to-awg')}
            className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              direction === 'mm2-to-awg'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>Seção (mm²) → Bitola AWG</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDirection('awg-to-mm2');
              setAreaMm2Input(
                formatPtNumber(awgToAreaMm2(selectedAwg) * strands, 3)
              );
            }}
            className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
              direction === 'awg-to-mm2'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>Bitola AWG → Seção (mm²)</span>
          </button>
        </div>

        <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
          Norma ASTM B258 · d(mm) = 0,127 × 92^((36 − AWG)/39)
        </span>
      </div>

      {/* 2x2 Bidirectional Controls Grid for spacious legibility */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
        {/* Column 1: Cross-Section Area in mm² */}
        <div className="space-y-1.5">
          <label
            htmlFor={`sheet-wire-mm2-${motor.id}`}
            className={`block text-xs font-semibold ${
              direction === 'mm2-to-awg'
                ? 'text-amber-800 dark:text-amber-300'
                : 'text-slate-700 dark:text-zinc-300'
            }`}
          >
            Área da Seção Transversal Total (mm²)
          </label>
          <div className="relative">
            <input
              id={`sheet-wire-mm2-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={areaMm2Input}
              onChange={(e) => handleAreaChange(e.target.value)}
              placeholder="Ex: 0,823"
              className={`w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-bold tabular-nums rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 ${
                direction === 'mm2-to-awg'
                  ? 'bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-zinc-100 border border-amber-400/80 dark:border-amber-500/40'
                  : 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700'
              }`}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-500 dark:text-zinc-400 pointer-events-none">
              mm²
            </span>
          </div>
        </div>

        {/* Column 2: AWG Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor={`sheet-wire-awg-${motor.id}`}
            className={`block text-xs font-semibold ${
              direction === 'awg-to-mm2'
                ? 'text-amber-800 dark:text-amber-300'
                : 'text-slate-700 dark:text-zinc-300'
            }`}
          >
            Bitola do Fio Esmaltado (AWG)
          </label>
          <select
            id={`sheet-wire-awg-${motor.id}`}
            value={selectedAwg}
            onChange={(e) => handleAwgChange(Number(e.target.value))}
            className={`w-full min-h-[42px] px-3 py-2 text-sm font-mono font-bold tabular-nums rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 cursor-pointer ${
              direction === 'awg-to-mm2'
                ? 'bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-zinc-100 border border-amber-400/80 dark:border-amber-500/40'
                : 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700'
            }`}
          >
            {AWG_TABLE.map((entry) => (
              <option key={entry.awg} value={entry.awg}>
                {entry.label} — {formatPtNumber(entry.areaMm2, 3)} mm² (Ø{' '}
                {formatPtNumber(entry.diameterMm, 3)} mm)
              </option>
            ))}
          </select>
        </div>

        {/* Column 3: Parallel Strands (1x to 6x) */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Condutores em Paralelo por Bobina (N×)
          </span>
          <div className="grid grid-cols-6 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md border border-slate-200/70 dark:border-zinc-700">
            {[1, 2, 3, 4, 5, 6].map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => handleStrandsChange(count)}
                className={`min-h-[32px] text-xs font-mono font-bold rounded transition-colors cursor-pointer ${
                  strands === count
                    ? 'bg-white dark:bg-zinc-950 text-amber-700 dark:text-amber-400 shadow-xs border border-amber-300/60 dark:border-amber-700/50'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                {count}×
              </button>
            ))}
          </div>
        </div>

        {/* Column 4: Current Density J (A/mm²) */}
        <div className="space-y-1.5">
          <label
            htmlFor={`sheet-wire-j-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Densidade de Corrente de Projeto — J (A/mm²)
          </label>
          <div className="relative">
            <input
              id={`sheet-wire-j-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={currentDensityInput}
              onChange={(e) => setCurrentDensityInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-16 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              A/mm²
            </span>
          </div>
        </div>
      </div>

      {/* 4-Column Readout Strip */}
      {calc.valid && calc.mm2ToAwgResult && (
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-lg bg-slate-50/60 dark:bg-zinc-950/50">
          {/* Card 1: AWG Result */}
          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Bitola Equivalente
            </span>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-amber-700 dark:text-amber-400">
                {strands > 1 ? `${strands} × ` : ''}
                {direction === 'awg-to-mm2'
                  ? `AWG ${selectedAwg}`
                  : calc.mm2ToAwgResult.nearest.label}
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
              Exato: AWG {formatPtNumber(calc.mm2ToAwgResult.exactAwg, 2)}
            </span>
          </div>

          {/* Card 2: Total Copper Cross-Section (mm²) */}
          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Seção Real ({strands}×)
            </span>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-slate-900 dark:text-zinc-100">
                {formatPtNumber(
                  direction === 'awg-to-mm2'
                    ? calc.totalAwgAreaMm2
                    : calc.mm2ToAwgResult.nearest.areaMm2 * strands,
                  3
                )}{' '}
                mm²
              </span>
            </div>
            <span
              className={`text-[11px] font-mono block mt-0.5 tabular-nums ${
                direction === 'awg-to-mm2'
                  ? 'text-slate-500 dark:text-zinc-400'
                  : Math.abs(calc.mm2ToAwgResult.diffPercent) <= 3.5
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : calc.mm2ToAwgResult.diffPercent < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {direction === 'awg-to-mm2'
                ? `${formatPtNumber(calc.singleAwgAreaMm2, 3)} mm² / fio`
                : `Desvio: ${
                    calc.mm2ToAwgResult.diffPercent > 0 ? '+' : ''
                  }${formatPtNumber(calc.mm2ToAwgResult.diffPercent, 1)}%`}
            </span>
          </div>

          {/* Card 3: Bare Wire Diameter (mm) */}
          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Diâmetro do Fio Nu
            </span>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-slate-900 dark:text-zinc-100">
                Ø{' '}
                {formatPtNumber(
                  direction === 'awg-to-mm2'
                    ? calc.singleAwgDiameterMm
                    : calc.mm2ToAwgResult.nearest.diameterMm,
                  3
                )}{' '}
                mm
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
              Equiv. 1×: Ø {formatPtNumber(calc.equivalentSingleDiameterMm, 3)} mm
            </span>
          </div>

          {/* Card 4: Linear Resistance & Current Capacity */}
          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Corrente ({formatPtNumber(calc.safeJ, 1)} A/mm²)
            </span>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {formatPtNumber(calc.maxCurrentAmp, 2)} A
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
              20°C: {formatPtNumber(calc.resistanceOhmPerKm20C, 2)} Ω/km
            </span>
          </div>
        </div>
      )}

      {/* Parallel Combinations & Neighbor Gauges Bar */}
      {calc.valid && calc.mm2ToAwgResult && (
        <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 inline-flex items-center gap-1">
              <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Equivalências em paralelo ({formatPtNumber(calc.effectiveTargetAreaMm2, 3)} mm²):
            </span>
            {calc.mm2ToAwgResult.parallelSuggestions.map((sug) => {
              const isSelected =
                strands === sug.strands && selectedAwg === sug.entry.awg;
              const sign = sug.diffPercent > 0.05 ? '+' : '';
              return (
                <button
                  key={sug.strands}
                  type="button"
                  onClick={() => {
                    setStrands(sug.strands);
                    setSelectedAwg(sug.entry.awg);
                  }}
                  className={`min-h-[28px] px-2.5 py-0.5 text-[11px] font-mono font-semibold rounded border transition-colors cursor-pointer tabular-nums ${
                    isSelected
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  {sug.strands}× {sug.entry.label} ({formatPtNumber(sug.totalAreaMm2, 3)} mm² ·{' '}
                  {sign}
                  {formatPtNumber(sug.diffPercent, 1)}%)
                </button>
              );
            })}
          </div>

          <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
            Vizinhas (1×):{' '}
            {calc.mm2ToAwgResult.thicker
              ? `Mais grosso ${calc.mm2ToAwgResult.thicker.label} (${formatPtNumber(
                  calc.mm2ToAwgResult.thicker.areaMm2,
                  3
                )} mm²)`
              : '—'}{' '}
            ·{' '}
            {calc.mm2ToAwgResult.thinner
              ? `Mais fino ${calc.mm2ToAwgResult.thinner.label} (${formatPtNumber(
                  calc.mm2ToAwgResult.thinner.areaMm2,
                  3
                )} mm²)`
              : '—'}
          </div>
        </div>
      )}

      {/* Expandable ASTM B258 Reference Table */}
      {showReferenceTable && (
        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
              Tabela Padrão de Fios Esmaltados (AWG 8 a AWG 32) — clique em uma bitola para selecionar
            </span>
          </div>
          <div className="max-h-56 overflow-y-auto border border-slate-200 dark:border-zinc-800 rounded-lg">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border-b border-slate-200 dark:border-zinc-700">
                <tr>
                  <th className="py-2 px-3 font-semibold">Bitola AWG</th>
                  <th className="py-2 px-3 font-semibold text-right">
                    Diâmetro Nu (mm)
                  </th>
                  <th className="py-2 px-3 font-semibold text-right">
                    Seção 1× (mm²)
                  </th>
                  <th className="py-2 px-3 font-semibold text-right">
                    Seção 2× (mm²)
                  </th>
                  <th className="py-2 px-3 font-semibold text-right">
                    Resistência 20°C (Ω/km)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 font-mono tabular-nums">
                {WORKSHOP_AWG_LIST.map((row) => {
                  const isCurrent = row.awg === selectedAwg;
                  return (
                    <tr
                      key={row.awg}
                      onClick={() => handleAwgChange(row.awg)}
                      className={`cursor-pointer transition-colors ${
                        isCurrent
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 font-bold'
                          : 'text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-800/70'
                      }`}
                    >
                      <td className="py-1.5 px-3">{row.label}</td>
                      <td className="py-1.5 px-3 text-right">
                        Ø {formatPtNumber(row.diameterMm, 3)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {formatPtNumber(row.areaMm2, 3)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {formatPtNumber(row.areaMm2 * 2, 3)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {formatPtNumber(17.241 / row.areaMm2, 2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};

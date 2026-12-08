import React, { useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, RotateCcw, AlertTriangle } from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import {
  AWG_TABLE,
  awgToAreaMm2,
  awgToDiameterMm,
  formatPtNumber,
  parsePrimaryAwgAndStrands,
} from '../lib/wireGauge';
import {
  estimateMeanTurnLengthMm,
  parseAverageTurnsPerCoil,
} from '../lib/copperWeight';
import { detectLayerFromWindingType } from '../lib/windingCalculator';

interface PhaseOhmicResistanceCalculatorProps {
  motor: MotorSpec;
}

const COPPER_RESISTIVITY_20C = 0.017241; // Ω·mm²/m (IACS 100% copper at 20°C)

function parseMotorInitialWire(wireAwg?: string): {
  awg: number;
  strands: number;
} {
  return parsePrimaryAwgAndStrands(wireAwg, 12);
}

function detectParallelPaths(internalConnection?: string): 1 | 2 | 4 {
  if (!internalConnection) return 1;
  const text = internalConnection.toLowerCase();
  if (text.includes('4') && text.includes('paral')) return 4;
  if (text.includes('2') && text.includes('paral')) return 2;
  if (text.includes('duplo') && text.includes('paral')) return 2;
  return 1;
}

function estimateCoilsPerPhase(motor: MotorSpec): number {
  if (
    motor.groupsPerPhase &&
    motor.coilsPerGroup &&
    motor.groupsPerPhase > 0 &&
    motor.coilsPerGroup > 0
  ) {
    return motor.groupsPerPhase * motor.coilsPerGroup;
  }
  const layer = detectLayerFromWindingType(motor.windingType);
  const totalCoils =
    layer === 'dupla' ? motor.slots : Math.round(motor.slots / 2);
  const phases = motor.phaseType === 'monofasico' ? 2 : 3;
  return Math.max(1, Math.round(totalCoils / phases));
}

export const PhaseOhmicResistanceCalculator: React.FC<
  PhaseOhmicResistanceCalculatorProps
> = ({ motor }) => {
  const initialWire = useMemo(
    () => parseMotorInitialWire(motor.wireAwg),
    [motor.wireAwg]
  );
  const defaultTurnsPerCoil = useMemo(
    () => parseAverageTurnsPerCoil(motor.turnsPerCoil),
    [motor.turnsPerCoil]
  );
  const defaultCoilsPerPhase = useMemo(
    () => estimateCoilsPerPhase(motor),
    [motor]
  );
  const defaultMeanTurnMm = useMemo(
    () => estimateMeanTurnLengthMm(motor),
    [motor]
  );
  const defaultParallelPaths = useMemo(
    () => detectParallelPaths(motor.internalConnection),
    [motor.internalConnection]
  );

  const [selectedAwg, setSelectedAwg] = useState<number>(initialWire.awg);
  const [strands, setStrands] = useState<number>(initialWire.strands);
  const [turnsPerCoilInput, setTurnsPerCoilInput] = useState<string>(() =>
    String(defaultTurnsPerCoil).replace('.', ',')
  );
  const [coilsPerPhaseInput, setCoilsPerPhaseInput] = useState<string>(() =>
    String(defaultCoilsPerPhase)
  );
  const [meanTurnMmInput, setMeanTurnMmInput] = useState<string>(() =>
    String(defaultMeanTurnMm)
  );
  const [parallelPaths, setParallelPaths] = useState<1 | 2 | 4>(
    defaultParallelPaths
  );
  const [ambientTempInput, setAmbientTempInput] = useState<string>('25');

  // Measured phase resistances for continuity & balance validation
  const [measuredRuInput, setMeasuredRuInput] = useState<string>(
    motor.benchTestChecklist?.ohmPhaseU || ''
  );
  const [measuredRvInput, setMeasuredRvInput] = useState<string>(
    motor.benchTestChecklist?.ohmPhaseV || ''
  );
  const [measuredRwInput, setMeasuredRwInput] = useState<string>(
    motor.benchTestChecklist?.ohmPhaseW || ''
  );

  useEffect(() => {
    setSelectedAwg(initialWire.awg);
    setStrands(initialWire.strands);
    setTurnsPerCoilInput(String(defaultTurnsPerCoil).replace('.', ','));
    setCoilsPerPhaseInput(String(defaultCoilsPerPhase));
    setMeanTurnMmInput(String(defaultMeanTurnMm));
    setParallelPaths(defaultParallelPaths);
    setMeasuredRuInput(motor.benchTestChecklist?.ohmPhaseU || '');
    setMeasuredRvInput(motor.benchTestChecklist?.ohmPhaseV || '');
    setMeasuredRwInput(motor.benchTestChecklist?.ohmPhaseW || '');
  }, [
    motor.id,
    initialWire,
    defaultTurnsPerCoil,
    defaultCoilsPerPhase,
    defaultMeanTurnMm,
    defaultParallelPaths,
    motor.benchTestChecklist?.ohmPhaseU,
    motor.benchTestChecklist?.ohmPhaseV,
    motor.benchTestChecklist?.ohmPhaseW,
  ]);

  const handleReset = () => {
    setSelectedAwg(initialWire.awg);
    setStrands(initialWire.strands);
    setTurnsPerCoilInput(String(defaultTurnsPerCoil).replace('.', ','));
    setCoilsPerPhaseInput(String(defaultCoilsPerPhase));
    setMeanTurnMmInput(String(defaultMeanTurnMm));
    setParallelPaths(defaultParallelPaths);
    setAmbientTempInput('25');
  };

  const calc = useMemo(() => {
    const turnsPerCoil = Number(turnsPerCoilInput.trim().replace(',', '.'));
    const coilsPerPhase = Number(coilsPerPhaseInput.trim().replace(',', '.'));
    const meanTurnMm = Number(meanTurnMmInput.trim().replace(',', '.'));
    const ambientTempC = Number(ambientTempInput.trim().replace(',', '.'));

    const safeTempC =
      Number.isFinite(ambientTempC) && ambientTempC >= -20 && ambientTempC <= 120
        ? ambientTempC
        : 25;

    const singleWireAreaMm2 = awgToAreaMm2(selectedAwg);
    const singleWireDiameterMm = awgToDiameterMm(selectedAwg);
    const conductorAreaMm2 = singleWireAreaMm2 * strands;

    const valid =
      Number.isFinite(turnsPerCoil) &&
      turnsPerCoil > 0 &&
      Number.isFinite(coilsPerPhase) &&
      coilsPerPhase > 0 &&
      Number.isFinite(meanTurnMm) &&
      meanTurnMm > 0 &&
      conductorAreaMm2 > 0;

    if (!valid) {
      return {
        valid: false,
        conductorAreaMm2,
        singleWireDiameterMm,
        totalTurnsPerPhase: 0,
        wireLengthPerCoilM: 0,
        wireLengthPerPhaseM: 0,
        coilResistanceOhm: 0,
        phaseResistance20COhm: 0,
        phaseResistanceTempOhm: 0,
        lineResistanceStarOhm: 0,
        lineResistanceDeltaOhm: 0,
        safeTempC,
        continuity: null,
      };
    }

    const totalTurnsPerPhase = turnsPerCoil * coilsPerPhase;
    const wireLengthPerCoilM = (turnsPerCoil * meanTurnMm) / 1000;
    const wireLengthPerPhaseM = wireLengthPerCoilM * coilsPerPhase;

    // Resistivity corrected to ambient measurement temperature T_amb
    const rhoTemp =
      COPPER_RESISTIVITY_20C * ((234.5 + safeTempC) / (234.5 + 20));

    // Single coil resistance at T_amb
    const coilResistanceOhm =
      (rhoTemp * wireLengthPerCoilM) / conductorAreaMm2;

    // Total phase resistance considering internal parallel paths (a = 1, 2, or 4):
    // Each path has (coilsPerPhase / a) coils in series, and there are 'a' paths in parallel -> divide by a^2
    const phaseResistance20COhm =
      ((COPPER_RESISTIVITY_20C * wireLengthPerPhaseM) / conductorAreaMm2) /
      (parallelPaths * parallelPaths);

    const phaseResistanceTempOhm =
      ((rhoTemp * wireLengthPerPhaseM) / conductorAreaMm2) /
      (parallelPaths * parallelPaths);

    // Line-to-line resistance between terminals (L1-L2, L2-L3, L3-L1)
    const lineResistanceStarOhm = 2 * phaseResistanceTempOhm; // Fechamento Y (2 fases em série)
    const lineResistanceDeltaOhm = (2 / 3) * phaseResistanceTempOhm; // Fechamento Δ (1 fase // 2 fases em série)

    // Evaluate continuity & phase balance if user typed measured resistance(s)
    const measuredValues = [measuredRuInput, measuredRvInput, measuredRwInput]
      .map((s) => s.trim().replace(',', '.'))
      .filter((s) => s.length > 0)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 0);

    let continuity: {
      avgMeasuredOhm: number;
      deviationFromExpectedPct: number;
      unbalancePct: number | null;
      tone: 'emerald' | 'amber' | 'rose';
      title: string;
      detail: string;
    } | null = null;

    if (measuredValues.length > 0) {
      const hasZeroOrOpen = measuredValues.some((v) => v <= 0.0001);
      const avgMeasuredOhm =
        measuredValues.reduce((a, b) => a + b, 0) / measuredValues.length;
      const deviationFromExpectedPct =
        ((avgMeasuredOhm - phaseResistanceTempOhm) / phaseResistanceTempOhm) *
        100;

      let unbalancePct: number | null = null;
      if (measuredValues.length >= 2 && avgMeasuredOhm > 0) {
        const maxDiff = Math.max(
          ...measuredValues.map((v) => Math.abs(v - avgMeasuredOhm))
        );
        unbalancePct = (maxDiff / avgMeasuredOhm) * 100;
      }

      if (hasZeroOrOpen) {
        continuity = {
          avgMeasuredOhm,
          deviationFromExpectedPct,
          unbalancePct,
          tone: 'rose',
          title: 'Falha de Continuidade / Curto Franco Detectado',
          detail:
            'Uma ou mais fases apresentaram leitura nula (0 Ω). Verifique emendas internas, solda dos cabos de saída ou curto direto nos terminais.',
        };
      } else if (unbalancePct !== null && unbalancePct > 5) {
        continuity = {
          avgMeasuredOhm,
          deviationFromExpectedPct,
          unbalancePct,
          tone: 'rose',
          title: `Desequilíbrio Resistivo Elevado entre Fases (${formatPtNumber(
            unbalancePct,
            1
          )}%)`,
          detail:
            'O desequilíbrio ôhmico entre as fases excede 5% (limite técnico ABNT/IEEE ≤ 3%). Confira erro de contagem de espiras, emenda fria ou espiras em curto em uma das fases.',
        };
      } else if (Math.abs(deviationFromExpectedPct) <= 10) {
        const balanceOk = unbalancePct === null || unbalancePct <= 3;
        continuity = {
          avgMeasuredOhm,
          deviationFromExpectedPct,
          unbalancePct,
          tone: balanceOk ? 'emerald' : 'amber',
          title: balanceOk
            ? 'Continuidade e Resistência por Fase Validadas'
            : `Continuidade Conforme · Atenção ao Equilíbrio (${formatPtNumber(
                unbalancePct ?? 0,
                1
              )}%)`,
          detail: `Média medida de ${formatPtNumber(
            avgMeasuredOhm,
            3
          )} Ω está dentro da faixa esperada (${formatPtNumber(
            phaseResistanceTempOhm,
            3
          )} Ω a ${safeTempC}°C, desvio de ${
            deviationFromExpectedPct > 0 ? '+' : ''
          }${formatPtNumber(deviationFromExpectedPct, 1)}%).${
            unbalancePct !== null
              ? ` Desequilíbrio entre fases: ${formatPtNumber(
                  unbalancePct,
                  2
                )}% (ideal ≤ 3%).`
              : ''
          }`,
        };
      } else if (deviationFromExpectedPct < -10) {
        continuity = {
          avgMeasuredOhm,
          deviationFromExpectedPct,
          unbalancePct,
          tone: 'amber',
          title: `Resistência Medida Abaixo da Esperada (${formatPtNumber(
            deviationFromExpectedPct,
            1
          )}%)`,
          detail: `A resistência medida (${formatPtNumber(
            avgMeasuredOhm,
            3
          )} Ω) é significativamente menor que a projetada (${formatPtNumber(
            phaseResistanceTempOhm,
            3
          )} Ω). Verifique se a medição foi feita em fechamento Triângulo (${formatPtNumber(
            lineResistanceDeltaOhm,
            3
          )} Ω), se há ligação em paralelo ou se o comprimento médio da espira é menor.`,
        };
      } else {
        continuity = {
          avgMeasuredOhm,
          deviationFromExpectedPct,
          unbalancePct,
          tone: 'amber',
          title: `Resistência Medida Acima da Esperada (+${formatPtNumber(
            deviationFromExpectedPct,
            1
          )}%)`,
          detail: `A resistência medida (${formatPtNumber(
            avgMeasuredOhm,
            3
          )} Ω) supera o valor estimado (${formatPtNumber(
            phaseResistanceTempOhm,
            3
          )} Ω). Verifique se a medição foi feita entre linhas em Estrela (${formatPtNumber(
            lineResistanceStarOhm,
            3
          )} Ω), resistência de ponta de prova do multímetro ou solda com mau contato.`,
        };
      }
    }

    return {
      valid: true,
      conductorAreaMm2,
      singleWireDiameterMm,
      totalTurnsPerPhase,
      wireLengthPerCoilM,
      wireLengthPerPhaseM,
      coilResistanceOhm,
      phaseResistance20COhm,
      phaseResistanceTempOhm,
      lineResistanceStarOhm,
      lineResistanceDeltaOhm,
      safeTempC,
      continuity,
    };
  }, [
    selectedAwg,
    strands,
    turnsPerCoilInput,
    coilsPerPhaseInput,
    meanTurnMmInput,
    parallelPaths,
    ambientTempInput,
    measuredRuInput,
    measuredRvInput,
    measuredRwInput,
  ]);

  const handleSimulateExpectedReadings = () => {
    if (!calc.valid) return;
    const base = calc.phaseResistanceTempOhm;
    setMeasuredRuInput(formatPtNumber(base, 3));
    setMeasuredRvInput(formatPtNumber(base * 1.005, 3));
    setMeasuredRwInput(formatPtNumber(base * 0.996, 3));
  };

  return (
    <section
      aria-label="Calculadora de Resistência Ôhmica por Fase e Validação de Continuidade"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Resistência Ôhmica por Fase e Validação de Continuidade (Ω)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Estime a resistência esperada por bobina, por fase e entre terminais (<span className="font-mono">R = ρ · L / S</span>) a partir da bitola, número de espiras e comprimento médio da bobina, validando a continuidade e o equilíbrio ôhmico.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">
            Ficha: {motor.wireAwg} · {motor.turnsPerCoil} esp.
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Ficha</span>
          </button>
        </div>
      </div>

      {/* Primary Winding Geometry & Wire Inputs (2x3 Grid on Desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
        {/* 1. Wire Gauge AWG */}
        <div className="space-y-1.5">
          <label
            htmlFor={`ohm-awg-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Bitola do Fio (AWG)
          </label>
          <select
            id={`ohm-awg-${motor.id}`}
            value={selectedAwg}
            onChange={(e) => setSelectedAwg(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-bold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 cursor-pointer"
          >
            {AWG_TABLE.map((entry) => (
              <option key={entry.awg} value={entry.awg}>
                {entry.label} ({formatPtNumber(entry.areaMm2, 3)} mm²)
              </option>
            ))}
          </select>
        </div>

        {/* 2. Parallel Strands */}
        <div className="space-y-1.5">
          <label
            htmlFor={`ohm-strands-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Fios em Paralelo por Bobina
          </label>
          <select
            id={`ohm-strands-${motor.id}`}
            value={strands}
            onChange={(e) => setStrands(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 cursor-pointer"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}× ({formatPtNumber(awgToAreaMm2(selectedAwg) * n, 3)} mm²)
              </option>
            ))}
          </select>
        </div>

        {/* 3. Internal Connection (1x Series, 2x Parallel, 4x Parallel) */}
        <div className="space-y-1.5">
          <label
            htmlFor={`ohm-paths-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Ligação Interna dos Grupos
          </label>
          <select
            id={`ohm-paths-${motor.id}`}
            value={parallelPaths}
            onChange={(e) =>
              setParallelPaths(Number(e.target.value) as 1 | 2 | 4)
            }
            className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600 cursor-pointer"
          >
            <option value={1}>1× Série (Padrão)</option>
            <option value={2}>2× Paralelo</option>
            <option value={4}>4× Paralelo</option>
          </select>
        </div>

        {/* 4. Turns per Coil */}
        <div className="space-y-1.5">
          <label
            htmlFor={`ohm-turns-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Espiras por Bobina (N)
          </label>
          <div className="relative">
            <input
              id={`ohm-turns-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={turnsPerCoilInput}
              onChange={(e) => setTurnsPerCoilInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              esp.
            </span>
          </div>
        </div>

        {/* 5. Coils per Phase */}
        <div className="space-y-1.5">
          <label
            htmlFor={`ohm-coils-phase-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Bobinas por Fase
          </label>
          <div className="relative">
            <input
              id={`ohm-coils-phase-${motor.id}`}
              type="text"
              inputMode="numeric"
              value={coilsPerPhaseInput}
              onChange={(e) => setCoilsPerPhaseInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              bob.
            </span>
          </div>
        </div>

        {/* 6. Mean Turn Length (mm) */}
        <div className="space-y-1.5">
          <label
            htmlFor={`ohm-mean-turn-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Compr. Médio da Espira (lm)
          </label>
          <div className="relative">
            <input
              id={`ohm-mean-turn-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={meanTurnMmInput}
              onChange={(e) => setMeanTurnMmInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              mm
            </span>
          </div>
        </div>
      </div>

      {/* 4-Column Expected Ohmic Resistance Readout */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-lg bg-slate-50/60 dark:bg-zinc-950/50">
        {/* Card 1: Expected Resistance per Phase */}
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Por Fase ({calc.safeTempC}°C)
          </span>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-xl font-bold text-amber-700 dark:text-amber-400">
              {calc.valid
                ? `${formatPtNumber(calc.phaseResistanceTempOhm, 3)} Ω`
                : '—'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            A 20°C: {calc.valid ? `${formatPtNumber(calc.phaseResistance20COhm, 3)} Ω` : '—'}
          </span>
        </div>

        {/* Card 2: Resistance per Single Coil & Wire Length */}
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Por Bobina Individual
          </span>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-900 dark:text-zinc-100">
              {calc.valid
                ? `${formatPtNumber(calc.coilResistanceOhm, 3)} Ω`
                : '—'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            Fio/fase: {calc.valid ? `${formatPtNumber(calc.wireLengthPerPhaseM, 1)} m` : '—'} (
            {calc.valid ? Math.round(calc.totalTurnsPerPhase) : 0} esp.)
          </span>
        </div>

        {/* Card 3: Line-to-Line Resistance in Delta (Δ) */}
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Fechamento Δ (2/3·Rf)
          </span>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-900 dark:text-zinc-100">
              {calc.valid
                ? `${formatPtNumber(calc.lineResistanceDeltaOhm, 3)} Ω`
                : '—'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            Entre L1-L2, L2-L3, L3-L1 (Δ)
          </span>
        </div>

        {/* Card 4: Line-to-Line Resistance in Star (Y) */}
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Fechamento Y (2·Rf)
          </span>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-xl font-bold text-slate-900 dark:text-zinc-100">
              {calc.valid
                ? `${formatPtNumber(calc.lineResistanceStarOhm, 3)} Ω`
                : '—'}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            Entre L1-L2, L2-L3, L3-L1 (Y)
          </span>
        </div>
      </div>

      {/* Continuity & Phase Balance Validation Strip */}
      <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Validação de Continuidade e Equilíbrio Ôhmico na Bancada (Leitura Real por Fase)
          </span>
          <button
            type="button"
            onClick={handleSimulateExpectedReadings}
            className="min-h-[28px] px-2.5 py-0.5 text-[11px] font-mono font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/40"
          >
            Preencher com Valor Esperado ({formatPtNumber(calc.phaseResistanceTempOhm, 3)} Ω)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label
              htmlFor={`ohm-ru-${motor.id}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1"
            >
              Fase U (1–4) Medida (Ω)
            </label>
            <input
              id={`ohm-ru-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={measuredRuInput}
              onChange={(e) => setMeasuredRuInput(e.target.value)}
              placeholder={
                calc.valid
                  ? `Ex: ${formatPtNumber(calc.phaseResistanceTempOhm, 2)}`
                  : 'Ex: 2,45'
              }
              className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          <div>
            <label
              htmlFor={`ohm-rv-${motor.id}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1"
            >
              Fase V (2–5) Medida (Ω)
            </label>
            <input
              id={`ohm-rv-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={measuredRvInput}
              onChange={(e) => setMeasuredRvInput(e.target.value)}
              placeholder={
                calc.valid
                  ? `Ex: ${formatPtNumber(calc.phaseResistanceTempOhm, 2)}`
                  : 'Ex: 2,46'
              }
              className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          <div>
            <label
              htmlFor={`ohm-rw-${motor.id}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1"
            >
              Fase W (3–6) Medida (Ω)
            </label>
            <input
              id={`ohm-rw-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={measuredRwInput}
              onChange={(e) => setMeasuredRwInput(e.target.value)}
              placeholder={
                calc.valid
                  ? `Ex: ${formatPtNumber(calc.phaseResistanceTempOhm, 2)}`
                  : 'Ex: 2,44'
              }
              className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          <div>
            <label
              htmlFor={`ohm-temp-${motor.id}`}
              className="block text-[11px] font-semibold text-slate-600 dark:text-zinc-400 mb-1"
            >
              Temp. Ambiente (°C)
            </label>
            <input
              id={`ohm-temp-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={ambientTempInput}
              onChange={(e) => setAmbientTempInput(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>
        </div>

        {calc.continuity ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1 text-xs">
            <p className="text-slate-600 dark:text-zinc-300 flex items-start gap-1.5">
              {calc.continuity.tone === 'emerald' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    calc.continuity.tone === 'rose'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
              )}
              <span>
                <strong
                  className={
                    calc.continuity.tone === 'emerald'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : calc.continuity.tone === 'amber'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }
                >
                  {calc.continuity.title}:
                </strong>{' '}
                {calc.continuity.detail}
              </span>
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
            Insira as leituras ôhmicas das fases U, V e W para validar automaticamente a continuidade contra a resistência calculada ({calc.valid ? `${formatPtNumber(calc.phaseResistanceTempOhm, 3)} Ω` : '—'}) e conferir o equilíbrio entre fases (limite ≤ 3%).
          </p>
        )}
      </div>
    </section>
  );
};

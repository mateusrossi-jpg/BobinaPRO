import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, RotateCcw } from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import {
  analyzeMotorEfficiency,
  extractVoltageCurrentPairs,
  getReferenceMotorBenchmarks,
  type NormalityStatus,
} from '../lib/motorEfficiency';
import { formatPtNumber } from '../lib/wireGauge';

interface EfficiencyCalculatorTabProps {
  motor: MotorSpec;
}

function parsePtNumber(str: string): number {
  const cleaned = str.trim().replace(',', '.').replace(/[^0-9.-]/g, '');
  return cleaned ? Number(cleaned) : NaN;
}

export const EfficiencyCalculatorTab: React.FC<EfficiencyCalculatorTabProps> = ({
  motor,
}) => {
  const pairs = useMemo(() => extractVoltageCurrentPairs(motor), [motor]);
  const benchmarks = useMemo(() => getReferenceMotorBenchmarks(motor), [motor]);

  const defaultPair = pairs[0] || { voltageV: 220, currentA: 5, label: '220 V' };

  const initialNoLoadA = useMemo(() => {
    const checklistI0 = motor.benchTestChecklist?.noLoadCurrentU;
    if (checklistI0) {
      const parsed = parsePtNumber(checklistI0);
      if (Number.isFinite(parsed) && parsed > 0) {
        return formatPtNumber(parsed, 2);
      }
    }
    const typical = (defaultPair.currentA * benchmarks.typicalNoLoadPct) / 100;
    return formatPtNumber(typical, 2);
  }, [motor.benchTestChecklist?.noLoadCurrentU, defaultPair.currentA, benchmarks.typicalNoLoadPct]);

  const [voltageInput, setVoltageInput] = useState<string>(() =>
    String(defaultPair.voltageV)
  );
  const [nominalCurrentInput, setNominalCurrentInput] = useState<string>(() =>
    formatPtNumber(defaultPair.currentA, 2)
  );
  const [noLoadCurrentInput, setNoLoadCurrentInput] = useState<string>(initialNoLoadA);
  const [loadCurrentInput, setLoadCurrentInput] = useState<string>(() =>
    formatPtNumber(defaultPair.currentA * 0.92, 2)
  );
  const [powerFactorInput, setPowerFactorInput] = useState<string>(() =>
    formatPtNumber(benchmarks.referencePowerFactor, 2)
  );
  const [loadRpmInput, setLoadRpmInput] = useState<string>(() => String(motor.rpm));

  useEffect(() => {
    const first = pairs[0] || { voltageV: 220, currentA: 5 };
    setVoltageInput(String(first.voltageV));
    setNominalCurrentInput(formatPtNumber(first.currentA, 2));
    const checklistI0 = motor.benchTestChecklist?.noLoadCurrentU;
    const parsedChecklist = checklistI0 ? parsePtNumber(checklistI0) : NaN;
    const typicalI0 =
      Number.isFinite(parsedChecklist) && parsedChecklist > 0
        ? parsedChecklist
        : (first.currentA * benchmarks.typicalNoLoadPct) / 100;
    setNoLoadCurrentInput(formatPtNumber(typicalI0, 2));
    setLoadCurrentInput(formatPtNumber(first.currentA * 0.92, 2));
    setPowerFactorInput(formatPtNumber(benchmarks.referencePowerFactor, 2));
    setLoadRpmInput(String(motor.rpm));
  }, [motor.id, pairs, benchmarks, motor.rpm, motor.benchTestChecklist?.noLoadCurrentU]);

  const handleSelectVoltagePair = (voltageV: number, currentA: number) => {
    setVoltageInput(String(voltageV));
    setNominalCurrentInput(formatPtNumber(currentA, 2));
    const typicalI0 = (currentA * benchmarks.typicalNoLoadPct) / 100;
    setNoLoadCurrentInput(formatPtNumber(typicalI0, 2));
    setLoadCurrentInput(formatPtNumber(currentA * 0.92, 2));
  };

  const handleApplyLoadPreset = (multiplier: number) => {
    const inVal = parsePtNumber(nominalCurrentInput);
    const baseA = Number.isFinite(inVal) && inVal > 0 ? inVal : defaultPair.currentA;
    setLoadCurrentInput(formatPtNumber(baseA * multiplier, 2));
  };

  const handleReset = () => {
    handleSelectVoltagePair(defaultPair.voltageV, defaultPair.currentA);
    setPowerFactorInput(formatPtNumber(benchmarks.referencePowerFactor, 2));
    setLoadRpmInput(String(motor.rpm));
  };

  const analysis = useMemo(
    () =>
      analyzeMotorEfficiency(motor, {
        voltageV: parsePtNumber(voltageInput),
        nominalCurrentA: parsePtNumber(nominalCurrentInput),
        noLoadCurrentA: parsePtNumber(noLoadCurrentInput),
        loadCurrentA: parsePtNumber(loadCurrentInput),
        powerFactor: parsePtNumber(powerFactorInput),
        measuredLoadRpm: parsePtNumber(loadRpmInput),
      }),
    [
      motor,
      voltageInput,
      nominalCurrentInput,
      noLoadCurrentInput,
      loadCurrentInput,
      powerFactorInput,
      loadRpmInput,
    ]
  );

  return (
    <div className="space-y-5">
      <section
        aria-label="Calculadora de Eficiência, Rendimento e Diagnóstico de Corrente"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-5"
      >
        {/* Header & Voltage Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Eficiência, Rendimento e Normalidade (Vazio vs. Carga)
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Insira a corrente medida em vazio (I₀) e em carga para estimar o rendimento mecânico (η), perdas e verificar se o motor opera dentro da normalidade.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {pairs.length > 1 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md">
                {pairs.map((p) => {
                  const active = Number(voltageInput) === p.voltageV;
                  return (
                    <button
                      key={p.voltageV}
                      type="button"
                      onClick={() => handleSelectVoltagePair(p.voltageV, p.currentA)}
                      className={`min-h-[32px] px-2.5 py-1 text-xs font-mono font-semibold rounded-sm whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={handleReset}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Restaurar Padrão</span>
            </button>
          </div>
        </div>

        {/* Input Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <div>
            <label
              htmlFor={`eff-volt-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Tensão da Rede (V)
            </label>
            <div className="relative flex items-center">
              <input
                id={`eff-volt-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={voltageInput}
                onChange={(e) => setVoltageInput(e.target.value)}
                className="w-full min-h-[42px] pl-3 pr-8 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                V
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`eff-in-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Corrente Nominal In (A)
            </label>
            <div className="relative flex items-center">
              <input
                id={`eff-in-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={nominalCurrentInput}
                onChange={(e) => setNominalCurrentInput(e.target.value)}
                className="w-full min-h-[42px] pl-3 pr-8 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                A
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`eff-i0-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Corrente em Vazio I₀ (A)
            </label>
            <div className="relative flex items-center">
              <input
                id={`eff-i0-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={noLoadCurrentInput}
                onChange={(e) => setNoLoadCurrentInput(e.target.value)}
                className="w-full min-h-[42px] pl-3 pr-8 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                A
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`eff-iload-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Corrente em Carga (A)
            </label>
            <div className="relative flex items-center">
              <input
                id={`eff-iload-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={loadCurrentInput}
                onChange={(e) => setLoadCurrentInput(e.target.value)}
                className="w-full min-h-[42px] pl-3 pr-8 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                A
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`eff-pf-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Fator de Potência (cos φ)
            </label>
            <input
              id={`eff-pf-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={powerFactorInput}
              onChange={(e) => setPowerFactorInput(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          <div>
            <label
              htmlFor={`eff-rpm-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Rotação em Carga (RPM)
            </label>
            <input
              id={`eff-rpm-${motor.id}`}
              type="text"
              inputMode="numeric"
              value={loadRpmInput}
              onChange={(e) => setLoadRpmInput(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>
        </div>

        {/* Quick Load Simulation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-500 dark:text-zinc-400 mr-1">
              Simular ponto de carga:
            </span>
            {[
              { label: '50% In', mult: 0.5 },
              { label: '75% In', mult: 0.75 },
              { label: '92% Típico', mult: 0.92 },
              { label: '100% Plena Carga', mult: 1.0 },
              { label: '115% Sobrecarga', mult: 1.15 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleApplyLoadPreset(preset.mult)}
                className="min-h-[30px] px-2.5 py-1 text-xs font-mono font-medium text-slate-700 dark:text-zinc-300 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 rounded-sm whitespace-nowrap cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <span className="font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
            Faixa I₀ normal ({motor.poles}P): {benchmarks.expectedNoLoadMinPct}% a{' '}
            {benchmarks.expectedNoLoadMaxPct}% de In (~
            {formatPtNumber(
              ((parsePtNumber(nominalCurrentInput) || defaultPair.currentA) *
                benchmarks.typicalNoLoadPct) /
                100,
              2
            )}{' '}
            A)
          </span>
        </div>

        {analysis ? (
          <>
            {/* Normality Verdict Banner */}
            <div
              className={`p-3.5 rounded-md border flex items-start gap-3 ${
                analysis.overallStatus === 'normal'
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                  : analysis.overallStatus === 'atencao'
                  ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20'
                  : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20'
              }`}
            >
              {analysis.overallStatus === 'normal' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : analysis.overallStatus === 'atencao' ? (
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <h4
                  className={`text-xs font-bold ${
                    analysis.overallStatus === 'normal'
                      ? 'text-emerald-900 dark:text-emerald-300'
                      : analysis.overallStatus === 'atencao'
                      ? 'text-amber-900 dark:text-amber-300'
                      : 'text-rose-900 dark:text-rose-300'
                  }`}
                >
                  {analysis.overallTitle}
                </h4>
                <p className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {analysis.overallSummary}
                </p>
              </div>
            </div>

            {/* 4-Column Engineering KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40">
              <div className="px-3.5 py-3">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                  Rendimento Estimado (η)
                </span>
                <span
                  className={`text-xl font-mono font-bold tabular-nums ${
                    analysis.efficiencyStatus === 'normal'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : analysis.efficiencyStatus === 'atencao'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatPtNumber(analysis.estimatedEfficiencyPct, 1)}%
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                  Ref. catálogo: {formatPtNumber(analysis.referenceEfficiencyPct, 1)}%
                </span>
              </div>

              <div className="px-3.5 py-3">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                  Relação Vazio (I₀ / In)
                </span>
                <span
                  className={`text-xl font-mono font-bold tabular-nums ${
                    analysis.noLoadStatus === 'normal'
                      ? 'text-slate-900 dark:text-zinc-100'
                      : analysis.noLoadStatus === 'atencao'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatPtNumber(analysis.noLoadRatioPct, 1)}%
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                  Normal {motor.poles}P: {analysis.expectedNoLoadMinPct}%–
                  {analysis.expectedNoLoadMaxPct}%
                </span>
              </div>

              <div className="px-3.5 py-3">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                  Carregamento (Icarga / In)
                </span>
                <span
                  className={`text-xl font-mono font-bold tabular-nums ${
                    analysis.loadStatus === 'normal'
                      ? 'text-slate-900 dark:text-zinc-100'
                      : analysis.loadStatus === 'atencao'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatPtNumber(analysis.loadFactorPct, 1)}%
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                  Entrada: {formatPtNumber(analysis.electricalInputKw, 2)} kW (
                  {formatPtNumber(analysis.apparentPowerKva, 2)} kVA)
                </span>
              </div>

              <div className="px-3.5 py-3">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                  Potência Útil Estimada (Eixo)
                </span>
                <span className="text-xl font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                  {formatPtNumber(analysis.estimatedOutputCv, 2)} CV
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block tabular-nums">
                  {formatPtNumber(analysis.estimatedOutputKw, 2)} kW · Perdas ~
                  {formatPtNumber(analysis.estimatedLossesKw, 2)} kW
                </span>
              </div>
            </div>

            {/* Detailed Diagnostic Comparison Table */}
            <div className="pt-2 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                Análise Técnica por Grandeza (Carcaça {motor.frame} · {motor.powerCv} CV ·{' '}
                {motor.poles} Polos)
              </h4>

              <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-md">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-zinc-800/80 text-slate-600 dark:text-zinc-300 border-b border-slate-200 dark:border-zinc-800">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Parâmetro</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Medido / Calc.</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Referência</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Diagnóstico de Bancada</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 tabular-nums">
                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        Corrente em Vazio (I₀)
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-right text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        {noLoadCurrentInput} A ({formatPtNumber(analysis.noLoadRatioPct, 1)}%)
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                        {analysis.expectedNoLoadMinPct}% a {analysis.expectedNoLoadMaxPct}% de In
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusLabel status={analysis.noLoadStatus} />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-300">
                        {analysis.noLoadDiagnosis}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        Corrente em Carga (I)
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-right text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        {loadCurrentInput} A ({formatPtNumber(analysis.loadFactorPct, 1)}%)
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                        ≤ {nominalCurrentInput} A (100% In)
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusLabel status={analysis.loadStatus} />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-300">
                        {analysis.loadDiagnosis}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        Rendimento Mecânico (η)
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-right text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        {formatPtNumber(analysis.estimatedEfficiencyPct, 1)}%
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                        ~{formatPtNumber(analysis.referenceEfficiencyPct, 1)}% (NBR 17094)
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusLabel status={analysis.efficiencyStatus} />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-300">
                        {analysis.efficiencyDiagnosis}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        Escorregamento (s%)
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-right text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                        {formatPtNumber(analysis.slipPct, 2)}% ({loadRpmInput} RPM)
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                        {formatPtNumber(analysis.nominalSlipPct, 2)}% ({motor.rpm} RPM)
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusLabel
                          status={
                            analysis.slipPct > analysis.nominalSlipPct * 1.5
                              ? 'atencao'
                              : 'normal'
                          }
                        />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-300">
                        Rotação síncrona: {analysis.synchronousRpm} RPM ({motor.frequencyHz} Hz).{' '}
                        {analysis.slipPct > analysis.nominalSlipPct * 1.5
                          ? 'Escorregamento elevado — verificar sobrecarga no eixo ou barras do rotor.'
                          : 'Queda de rotação sob carga dentro do comportamento normal.'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div className="py-4 text-xs text-slate-500 dark:text-zinc-400">
            Preencha valores numéricos válidos para tensão, corrente nominal, corrente em vazio, corrente em carga e fator de potência (0,10 a 1,00).
          </div>
        )}
      </section>
    </div>
  );
};

function StatusLabel({ status }: { status: NormalityStatus }) {
  if (status === 'normal') {
    return (
      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
        Normal
      </span>
    );
  }
  if (status === 'atencao') {
    return (
      <span className="font-semibold text-amber-700 dark:text-amber-400">
        Atenção
      </span>
    );
  }
  return (
    <span className="font-semibold text-rose-700 dark:text-rose-400">
      Crítico
    </span>
  );
}

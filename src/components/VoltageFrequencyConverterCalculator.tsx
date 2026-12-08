import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Info,
  RotateCcw,
  Zap,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { formatPtNumber, parseMotorWireAreaMm2 } from '../lib/wireGauge';
import {
  convertVoltageFrequency,
  formatTurnsList,
  parseInitialVoltageAndConnection,
  parseTurnsList,
  type WindingConnectionType,
} from '../lib/voltageFrequencyConverter';

interface VoltageFrequencyConverterCalculatorProps {
  motor: MotorSpec;
}

const CONNECTION_OPTIONS: Array<{
  id: WindingConnectionType;
  label: string;
  short: string;
}> = [
  { id: 'delta', label: 'Triângulo (Δ)', short: 'Δ' },
  { id: 'star', label: 'Estrela (Y)', short: 'Y' },
  { id: 'single', label: 'Monofásico (1~)', short: '1~' },
];

function getDefaultTarget(
  v1: number,
  f1: number,
  conn1: WindingConnectionType
): { v2: number; f2: number; conn2: WindingConnectionType } {
  if (conn1 === 'single') {
    return {
      v2: v1 <= 150 ? 220 : 127,
      f2: f1,
      conn2: 'single',
    };
  }
  if (v1 === 220) {
    return { v2: 380, f2: f1, conn2: conn1 };
  }
  if (v1 === 380) {
    return { v2: 440, f2: f1, conn2: conn1 };
  }
  return { v2: 220, f2: f1, conn2: conn1 };
}

export const VoltageFrequencyConverterCalculator: React.FC<
  VoltageFrequencyConverterCalculatorProps
> = ({ motor }) => {
  const motorWireParsed = useMemo(
    () => parseMotorWireAreaMm2(motor.wireAwg, motor.wireMm),
    [motor.wireAwg, motor.wireMm]
  );

  const initialOrig = useMemo(
    () => parseInitialVoltageAndConnection(motor),
    [motor]
  );

  const initialTurnsText = useMemo(() => {
    const parsed = parseTurnsList(motor.turnsPerCoil);
    return parsed.length > 0 ? formatTurnsList(parsed) : '40';
  }, [motor.turnsPerCoil]);

  const initialFreq = motor.frequencyHz && motor.frequencyHz > 0 ? motor.frequencyHz : 60;
  const initialTarget = useMemo(
    () => getDefaultTarget(initialOrig.v1, initialFreq, initialOrig.conn1),
    [initialOrig.v1, initialFreq, initialOrig.conn1]
  );

  const [turnsInput, setTurnsInput] = useState<string>(initialTurnsText);
  const [wireAreaInput, setWireAreaInput] = useState<string>(() =>
    motorWireParsed ? formatPtNumber(motorWireParsed.totalMm2, 3) : '0,518'
  );
  const [v1Input, setV1Input] = useState<string>(String(initialOrig.v1));
  const [f1Input, setF1Input] = useState<string>(String(initialFreq));
  const [conn1, setConn1] = useState<WindingConnectionType>(initialOrig.conn1);

  const [v2Input, setV2Input] = useState<string>(String(initialTarget.v2));
  const [f2Input, setF2Input] = useState<string>(String(initialTarget.f2));
  const [conn2, setConn2] = useState<WindingConnectionType>(initialTarget.conn2);

  useEffect(() => {
    const orig = parseInitialVoltageAndConnection(motor);
    const freq = motor.frequencyHz && motor.frequencyHz > 0 ? motor.frequencyHz : 60;
    const target = getDefaultTarget(orig.v1, freq, orig.conn1);
    const turns = parseTurnsList(motor.turnsPerCoil);

    setTurnsInput(turns.length > 0 ? formatTurnsList(turns) : '40');
    setWireAreaInput(
      motorWireParsed ? formatPtNumber(motorWireParsed.totalMm2, 3) : '0,518'
    );
    setV1Input(String(orig.v1));
    setF1Input(String(freq));
    setConn1(orig.conn1);
    setV2Input(String(target.v2));
    setF2Input(String(target.f2));
    setConn2(target.conn2);
  }, [motor, motorWireParsed]);

  const handleReset = () => {
    const orig = parseInitialVoltageAndConnection(motor);
    const freq = motor.frequencyHz && motor.frequencyHz > 0 ? motor.frequencyHz : 60;
    const target = getDefaultTarget(orig.v1, freq, orig.conn1);
    const turns = parseTurnsList(motor.turnsPerCoil);

    setTurnsInput(turns.length > 0 ? formatTurnsList(turns) : '40');
    setWireAreaInput(
      motorWireParsed ? formatPtNumber(motorWireParsed.totalMm2, 3) : '0,518'
    );
    setV1Input(String(orig.v1));
    setF1Input(String(freq));
    setConn1(orig.conn1);
    setV2Input(String(target.v2));
    setF2Input(String(target.f2));
    setConn2(target.conn2);
  };

  const result = useMemo(() => {
    const parsedTurns = parseTurnsList(turnsInput);
    const wireAreaMm2 = Number(wireAreaInput.trim().replace(',', '.'));
    const v1 = Number(v1Input.trim().replace(',', '.'));
    const f1 = Number(f1Input.trim().replace(',', '.'));
    const v2 = Number(v2Input.trim().replace(',', '.'));
    const f2 = Number(f2Input.trim().replace(',', '.'));

    return convertVoltageFrequency({
      originalTurns: parsedTurns,
      originalWireAreaMm2: wireAreaMm2,
      v1,
      f1,
      conn1,
      v2,
      f2,
      conn2,
      poles: motor.poles,
    });
  }, [turnsInput, wireAreaInput, v1Input, f1Input, conn1, v2Input, f2Input, conn2, motor.poles]);

  const quickPresets = useMemo(() => {
    if (motor.phaseType === 'monofasico') {
      return [
        { label: '127V → 220V', v1: 127, f1: 60, c1: 'single' as const, v2: 220, f2: 60, c2: 'single' as const },
        { label: '220V → 127V', v1: 220, f1: 60, c1: 'single' as const, v2: 127, f2: 60, c2: 'single' as const },
        { label: '60Hz → 50Hz', v1: Number(v1Input) || 220, f1: 60, c1: 'single' as const, v2: Number(v1Input) || 220, f2: 50, c2: 'single' as const },
      ];
    }
    return [
      { label: '220V Δ → 380V Δ', v1: 220, f1: 60, c1: 'delta' as const, v2: 380, f2: 60, c2: 'delta' as const },
      { label: '220V Δ → 380V Y', v1: 220, f1: 60, c1: 'delta' as const, v2: 380, f2: 60, c2: 'star' as const },
      { label: '220V Δ → 440V Δ', v1: 220, f1: 60, c1: 'delta' as const, v2: 440, f2: 60, c2: 'delta' as const },
      { label: '60Hz → 50Hz', v1: Number(v1Input) || 220, f1: 60, c1: conn1, v2: Number(v1Input) || 220, f2: 50, c2: conn1 },
    ];
  }, [motor.phaseType, v1Input, conn1]);

  return (
    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xs min-w-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
              Conversão de Tensão, Frequência e Ligação
            </h3>
            <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 mt-0.5">
              Fluxo constante (Φ ∝ V/f) · Densidade de corrente constante (J)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restaurar Ficha</span>
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Quick Workshop Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mr-1">
            Atalhos:
          </span>
          {quickPresets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setV1Input(String(p.v1));
                setF1Input(String(p.f1));
                setConn1(p.c1);
                setV2Input(String(p.v2));
                setF2Input(String(p.f2));
                setConn2(p.c2);
              }}
              className="min-h-[30px] px-2.5 py-1 text-[11px] font-mono font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300/80 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-zinc-700 rounded-md whitespace-nowrap cursor-pointer transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Input Columns: Original vs New Condition */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Original Card */}
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <span className="text-xs font-bold uppercase tracking-wide text-zinc-800 dark:text-zinc-200">
                1. Dados Originais
              </span>
              {motorWireParsed && (
                <span className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 truncate">
                  Fio ficha: {motor.wireAwg}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Espiras / Bobina
                </label>
                <input
                  type="text"
                  value={turnsInput}
                  onChange={(e) => setTurnsInput(e.target.value)}
                  placeholder="Ex: 48-74 ou 40"
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Seção Original (mm²)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={wireAreaInput}
                  onChange={(e) => setWireAreaInput(e.target.value)}
                  placeholder="Ex: 0,823"
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Tensão V1 (V)
                </label>
                <input
                  type="number"
                  min={12}
                  step="any"
                  value={v1Input}
                  onChange={(e) => setV1Input(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Frequência f1 (Hz)
                </label>
                <input
                  type="number"
                  min={10}
                  max={400}
                  step="any"
                  value={f1Input}
                  onChange={(e) => setF1Input(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Ligação Original
              </label>
              <div className="grid grid-cols-3 gap-1">
                {CONNECTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={conn1 === opt.id}
                    onClick={() => setConn1(opt.id)}
                    className={`min-h-[36px] px-1.5 py-1 text-[11px] sm:text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      conn1 === opt.id
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Target Condition Card */}
          <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/90 dark:border-amber-900/50 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-200/80 dark:border-amber-900/50">
              <span className="text-xs font-bold uppercase tracking-wide text-amber-950 dark:text-amber-300">
                2. Nova Condição Desejada
              </span>
              <span className="text-[11px] font-mono text-amber-800 dark:text-amber-400">
                {motor.poles}P
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                  Nova Tensão V2 (V)
                </label>
                <input
                  type="number"
                  min={12}
                  step="any"
                  value={v2Input}
                  onChange={(e) => setV2Input(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-bold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                  Nova Freq. f2 (Hz)
                </label>
                <input
                  type="number"
                  min={10}
                  max={400}
                  step="any"
                  value={f2Input}
                  onChange={(e) => setF2Input(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 text-sm font-mono font-bold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-amber-300 dark:border-amber-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 mb-1">
                Nova Ligação
              </label>
              <div className="grid grid-cols-3 gap-1">
                {CONNECTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={conn2 === opt.id}
                    onClick={() => setConn2(opt.id)}
                    className={`min-h-[36px] px-1.5 py-1 text-[11px] sm:text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      conn2 === opt.id
                        ? 'bg-amber-600 text-white border-amber-600 dark:bg-amber-500 dark:text-zinc-950 dark:border-amber-500'
                        : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-amber-300/80 dark:border-zinc-700 hover:bg-amber-50 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {result && (
              <div className="pt-1 flex items-center justify-between text-[11px] font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                <span>V fase original: {formatPtNumber(result.vPhase1, 1)} V</span>
                <ArrowRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="font-bold text-zinc-950 dark:text-zinc-100">
                  V fase nova: {formatPtNumber(result.vPhase2, 1)} V
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Calculation Results */}
        {!result ? (
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-xs text-zinc-600 dark:text-zinc-400 text-center">
            Informe valores positivos válidos de espiras, seção do condutor (mm²), tensões e frequências para recalcular o enrolamento.
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Primary 3-Metric Highlight Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-950 border border-zinc-800 text-white">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 block">
                  Novas Espiras / Bobina
                </span>
                <span className="mt-1 text-xl font-mono font-bold text-amber-400 tabular-nums block break-words">
                  {formatTurnsList(result.newTurns)}
                </span>
                <span className="mt-0.5 text-[11px] font-mono text-zinc-400 block tabular-nums">
                  Original: {formatTurnsList(result.originalTurns)}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Nova Seção Necessária
                </span>
                <span className="mt-1 text-xl font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {formatPtNumber(result.newAreaMm2, 3)} mm²
                </span>
                <span className="mt-0.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 block tabular-nums">
                  Original: {formatPtNumber(result.originalWireAreaMm2, 3)} mm²
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Fator de Conversão (k)
                </span>
                <span className="mt-1 text-xl font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  ×{formatPtNumber(result.turnsRatio, 3)}
                </span>
                <span className="mt-0.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 block tabular-nums">
                  (V₂f / V₁f) × (f₁ / f₂)
                </span>
              </div>
            </div>

            {/* Automatic Technical Warnings */}
            {result.warnings.length > 0 && (
              <div className="space-y-2">
                {result.warnings.map((w) => (
                  <div
                    key={w.code}
                    className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs leading-relaxed ${
                      w.severity === 'warning'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
                        : 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-950 dark:text-sky-200'
                    }`}
                  >
                    {w.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    )}
                    <span>{w.message}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Top 3 AWG Wire Suggestions */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  3 Melhores Sugestões de Fio AWG (1, 2 ou 3 fios em paralelo)
                </h4>
                <span className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                  Alvo: {formatPtNumber(result.newAreaMm2, 3)} mm²
                </span>
              </div>

              <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
                {result.wireSuggestions.map((sug, idx) => {
                  const absErr = Math.abs(sug.errorPercent);
                  const errTone =
                    absErr <= 3
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30'
                      : sug.errorPercent > 3 && sug.errorPercent <= 10
                      ? 'bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/30'
                      : 'bg-amber-100 text-amber-950 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30';

                  return (
                    <div
                      key={`${sug.strands}-${sug.awg}`}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                        idx === 0
                          ? 'bg-amber-50/50 dark:bg-zinc-800/50'
                          : 'bg-white dark:bg-zinc-900'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-mono font-bold text-zinc-950 dark:text-zinc-100">
                            {sug.label}
                          </span>
                          {idx === 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950">
                              Mais próximo
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 mt-0.5 tabular-nums">
                          Ø {formatPtNumber(sug.diameterMm, 3)} mm ({sug.strands}{' '}
                          {sug.strands === 1 ? 'fio' : 'fios em paralelo'})
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <div className="text-xs font-mono font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                            {formatPtNumber(sug.totalAreaMm2, 3)} mm²
                          </div>
                          <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                            Área real
                          </div>
                        </div>

                        <span
                          className={`min-w-[62px] text-center px-2 py-1 text-xs font-mono font-bold rounded-md border tabular-nums ${errTone}`}
                        >
                          {sug.errorPercent >= 0 ? '+' : ''}
                          {formatPtNumber(sug.errorPercent, 1)}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

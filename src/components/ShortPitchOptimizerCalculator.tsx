import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { formatPtNumber } from '../lib/wireGauge';
import {
  analyzeShortPitchOptions,
  parseOriginalPitchSpanFromMotor,
  parseOriginalTurnsFromMotor,
} from '../lib/shortPitchOptimizer';

interface ShortPitchOptimizerCalculatorProps {
  motor: MotorSpec;
}

export const ShortPitchOptimizerCalculator: React.FC<
  ShortPitchOptimizerCalculatorProps
> = ({ motor }) => {
  const initialSlots = motor.slots > 0 ? motor.slots : 36;
  const initialPoles = motor.poles >= 2 ? motor.poles : 4;
  const initialSpan = useMemo(
    () => parseOriginalPitchSpanFromMotor(motor),
    [motor]
  );
  const initialTurns = useMemo(
    () => parseOriginalTurnsFromMotor(motor),
    [motor]
  );

  const [slotsInput, setSlotsInput] = useState<string>(String(initialSlots));
  const [polesInput, setPolesInput] = useState<string>(String(initialPoles));
  const [pitchSpanInput, setPitchSpanInput] = useState<string>(String(initialSpan));
  const [turnsInput, setTurnsInput] = useState<string>(String(initialTurns));

  useEffect(() => {
    setSlotsInput(String(motor.slots > 0 ? motor.slots : 36));
    setPolesInput(String(motor.poles >= 2 ? motor.poles : 4));
    setPitchSpanInput(String(parseOriginalPitchSpanFromMotor(motor)));
    setTurnsInput(String(parseOriginalTurnsFromMotor(motor)));
  }, [motor]);

  const handleReset = () => {
    setSlotsInput(String(motor.slots > 0 ? motor.slots : 36));
    setPolesInput(String(motor.poles >= 2 ? motor.poles : 4));
    setPitchSpanInput(String(parseOriginalPitchSpanFromMotor(motor)));
    setTurnsInput(String(parseOriginalTurnsFromMotor(motor)));
  };

  const result = useMemo(() => {
    const slots = Math.round(Number(slotsInput));
    const poles = Math.round(Number(polesInput));
    const originalPitchSpan = Math.round(Number(pitchSpanInput));
    const originalTurns = Number(turnsInput.trim().replace(',', '.'));

    return analyzeShortPitchOptions({
      slots,
      poles,
      originalPitchSpan: originalPitchSpan > 0 ? originalPitchSpan : undefined,
      originalTurns,
    });
  }, [slotsInput, polesInput, pitchSpanInput, turnsInput]);

  const availableSpansForSelect = useMemo(() => {
    const z = Math.round(Number(slotsInput));
    const p = Math.round(Number(polesInput));
    if (!Number.isFinite(z) || !Number.isFinite(p) || z < 6 || p < 2) return [];
    const tauP = z / p;
    const maxY = Math.max(1, Math.floor(tauP));
    const minY = Math.max(1, Math.floor(tauP * 0.6));
    const list: number[] = [];
    for (let y = maxY; y >= minY; y--) {
      list.push(y);
    }
    return list;
  }, [slotsInput, polesInput]);

  return (
    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xs min-w-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Sliders className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
              Passo Encurtado & Supressão de Harmônicas
            </h3>
            <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 mt-0.5">
              Fator de passo kp (1ª, 5ª e 7ª) · Correção de espiras para mesmo fluxo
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

      <div className="p-4 space-y-4 min-w-0">
        {/* Discreet Notice for Single-Phase Motors */}
        {motor.phaseType === 'monofasico' && (
          <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 flex items-start gap-2.5 text-xs text-sky-950 dark:text-sky-200">
            <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>
              Esta ficha é de um motor <strong>monofásico</strong>. A análise de atenuação de 5ª e 7ª harmônicas aplica-se a estatores <strong>trifásicos de dupla camada</strong>, mas você pode simular manualmente qualquer estator alterando Z e P abaixo.
            </span>
          </div>
        )}

        {/* Compact Input Parameters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 min-w-0">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Ranhuras (Z)
            </label>
            <input
              type="number"
              min={6}
              max={144}
              step={1}
              value={slotsInput}
              onChange={(e) => setSlotsInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Polos (P)
            </label>
            <select
              value={polesInput}
              onChange={(e) => setPolesInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            >
              {[2, 4, 6, 8, 10, 12].map((p) => (
                <option key={p} value={p}>
                  {p} Polos
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Passo Atual
            </label>
            {availableSpansForSelect.length > 0 ? (
              <select
                value={
                  availableSpansForSelect.includes(Number(pitchSpanInput))
                    ? pitchSpanInput
                    : String(availableSpansForSelect[0])
                }
                onChange={(e) => setPitchSpanInput(e.target.value)}
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              >
                {availableSpansForSelect.map((y) => (
                  <option key={y} value={y}>
                    1-{y + 1} (y={y})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={pitchSpanInput}
                onChange={(e) => setPitchSpanInput(e.target.value)}
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            )}
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Espiras Atuais
            </label>
            <input
              type="number"
              min={1}
              step={1}
              value={turnsInput}
              onChange={(e) => setTurnsInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>
        </div>

        {!result ? (
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-xs text-zinc-600 dark:text-zinc-400 text-center">
            Informe valores válidos de Ranhuras (Z ≥ 6), Polos (P ≥ 2) e Espiras para comparar os passos encurtados.
          </div>
        ) : (
          <div className="space-y-3.5 min-w-0">
            {/* Compact Summary Strip */}
            <div className="grid grid-cols-3 gap-2 min-w-0">
              <div className="p-2.5 sm:p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 min-w-0">
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Passo Polar (τp)
                </span>
                <span className="mt-0.5 text-base sm:text-lg font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {Number.isInteger(result.tauP)
                    ? result.tauP
                    : formatPtNumber(result.tauP, 2)}{' '}
                  <span className="text-xs font-normal text-zinc-600 dark:text-zinc-400">
                    ranh.
                  </span>
                </span>
              </div>

              <div className="p-2.5 sm:p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 min-w-0">
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Atual ({result.originalNotation})
                </span>
                <span className="mt-0.5 text-base sm:text-lg font-mono font-bold text-amber-800 dark:text-amber-400 tabular-nums block">
                  kp {formatPtNumber(result.kp1Original, 3)}
                </span>
              </div>

              <div className="p-2.5 sm:p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 min-w-0">
                <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-400 block">
                  Melhor Zona
                </span>
                <span className="mt-0.5 text-base sm:text-lg font-mono font-bold text-emerald-950 dark:text-emerald-300 tabular-nums block">
                  {result.recommendedCandidate
                    ? `${result.recommendedCandidate.notation}`
                    : '—'}
                </span>
              </div>
            </div>

            {/* Responsive Compact Comparison Table (no page overflow) */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden min-w-0">
              <div className="w-full overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-zinc-100/90 dark:bg-zinc-950/80 border-b border-zinc-200 dark:border-zinc-800 text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                      <th className="py-2 px-2 sm:px-3">Passo</th>
                      <th className="py-2 px-1.5 sm:px-3 text-right">% τp</th>
                      <th className="py-2 px-1.5 sm:px-3 text-right">kp (1ª)</th>
                      <th className="py-2 px-1.5 sm:px-3 text-right">5ª / 7ª Harm.</th>
                      <th className="py-2 px-2 sm:px-3 text-right">Espiras Eq.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800 text-xs font-mono tabular-nums">
                    {result.candidates.map((cand) => {
                      const rowBg = cand.isRecommended
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                        : cand.isOriginal
                        ? 'bg-amber-50/70 dark:bg-amber-950/25'
                        : 'bg-white dark:bg-zinc-900';

                      return (
                        <tr key={cand.pitchSpan} className={rowBg}>
                          <td className="py-2.5 px-2 sm:px-3 align-top">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="font-bold text-zinc-950 dark:text-zinc-100 whitespace-nowrap">
                                {cand.notation}
                              </span>
                              {cand.isOriginal && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-bold uppercase bg-amber-200/90 text-amber-950 dark:bg-amber-500/25 dark:text-amber-300">
                                  Atual
                                </span>
                              )}
                              {cand.isRecommended && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-bold uppercase bg-emerald-200/90 text-emerald-950 dark:bg-emerald-500/25 dark:text-emerald-300">
                                  {cand.zone === 'optimal' ? 'Ótimo' : 'Melhor'}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 font-sans text-[10px] sm:text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                              {cand.classification}
                              {cand.endWindingSavingPercent > 0 && (
                                <span className="font-mono text-zinc-700 dark:text-zinc-300">
                                  {' '}
                                  · Cabeça −{formatPtNumber(cand.endWindingSavingPercent, 1)}%
                                </span>
                              )}
                            </p>
                          </td>

                          <td className="py-2.5 px-1.5 sm:px-3 text-right align-top whitespace-nowrap text-zinc-800 dark:text-zinc-200 font-semibold">
                            {formatPtNumber(cand.ratioPercent, 1)}%
                          </td>

                          <td className="py-2.5 px-1.5 sm:px-3 text-right align-top whitespace-nowrap font-bold text-zinc-950 dark:text-zinc-100">
                            {formatPtNumber(cand.kp1, 3)}
                          </td>

                          <td className="py-2.5 px-1.5 sm:px-3 text-right align-top whitespace-nowrap">
                            <span
                              className={
                                cand.kp5 <= 0.35
                                  ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                  : 'text-zinc-700 dark:text-zinc-300'
                              }
                            >
                              {formatPtNumber(cand.kp5, 2)}
                            </span>
                            <span className="text-zinc-400 dark:text-zinc-600"> / </span>
                            <span
                              className={
                                cand.kp7 <= 0.35
                                  ? 'font-bold text-emerald-700 dark:text-emerald-400'
                                  : 'text-zinc-700 dark:text-zinc-300'
                              }
                            >
                              {formatPtNumber(cand.kp7, 2)}
                            </span>
                          </td>

                          <td className="py-2.5 px-2 sm:px-3 text-right align-top whitespace-nowrap">
                            <div className="font-bold text-zinc-950 dark:text-zinc-100">
                              {cand.adjustedTurns}
                            </div>
                            {Math.abs(cand.turnsIncreasePercent) >= 0.5 && (
                              <div className="text-[10px] text-zinc-600 dark:text-zinc-400">
                                {cand.turnsIncreasePercent > 0 ? '+' : ''}
                                {formatPtNumber(cand.turnsIncreasePercent, 1)}%
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Technical Note on End-Winding Copper Saving vs Extra Turns */}
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 flex items-start gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
              {result.candidates.some((c) => c.isOriginal && c.zone === 'excessive') ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              )}
              <span>
                <strong>Nota de bancada:</strong> encurtar o passo reduz o comprimento das cabeças de bobina proporcionalmente a <span className="font-mono">(1 − y / τp)</span> e atenua ruído magnético/aquecimento de 5ª e 7ª harmônicas, porém o aumento de espiras necessário (<span className="font-mono">kp1_orig / kp1</span>) para manter o mesmo fluxo compensa parte da economia no peso total de cobre.
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

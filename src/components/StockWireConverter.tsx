import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  areaMm2ToExactAwg,
  DEFAULT_LOCAL_STOCK_AWGS,
  findStockWireSubstitutions,
  formatPtNumber,
  parseMotorWireAreaMm2,
  STOCK_AWG_RANGE,
} from '../lib/wireGauge';

interface StockWireConverterProps {
  motorId: string;
  wireAwg?: string;
  wireMm?: string;
  auxWireAwg?: string;
}

const STORAGE_KEY = 'bobinapro_local_wire_stock_awg';

function loadSavedStock(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LOCAL_STOCK_AWGS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((n): n is number => typeof n === 'number' && n >= 10 && n <= 32);
    }
  } catch {
    // Fallback to default stock
  }
  return DEFAULT_LOCAL_STOCK_AWGS;
}

export const StockWireConverter: React.FC<StockWireConverterProps> = ({
  motorId,
  wireAwg,
  wireMm,
  auxWireAwg,
}) => {
  const motorMainWire = useMemo(
    () => parseMotorWireAreaMm2(wireAwg, wireMm),
    [wireAwg, wireMm]
  );
  const motorAuxWire = useMemo(
    () => (auxWireAwg ? parseMotorWireAreaMm2(auxWireAwg) : null),
    [auxWireAwg]
  );

  const [inputMode, setInputMode] = useState<'awg' | 'mm2'>('awg');
  const [awgText, setAwgText] = useState<string>(() => wireAwg || '1x AWG 20');
  const [areaText, setAreaText] = useState<string>(() =>
    motorMainWire ? formatPtNumber(motorMainWire.totalMm2, 3) : '0,518'
  );
  const [maxStrands, setMaxStrands] = useState<number>(4);
  const [stockAwgs, setStockAwgs] = useState<number[]>(loadSavedStock);

  useEffect(() => {
    setAwgText(wireAwg || '1x AWG 20');
    setAreaText(motorMainWire ? formatPtNumber(motorMainWire.totalMm2, 3) : '0,518');
    setInputMode(wireAwg ? 'awg' : 'mm2');
  }, [motorId, wireAwg, motorMainWire]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stockAwgs));
    } catch {
      // Ignore storage quota errors
    }
  }, [stockAwgs]);

  const targetAreaMm2 = useMemo(() => {
    if (inputMode === 'awg') {
      const parsed = parseMotorWireAreaMm2(awgText);
      return parsed ? parsed.totalMm2 : NaN;
    }
    const normalized = areaText.trim().replace(',', '.');
    if (!normalized) return NaN;
    const val = Number(normalized);
    return Number.isFinite(val) && val > 0 ? val : NaN;
  }, [inputMode, awgText, areaText]);

  const equivalentDiameterMm = useMemo(() => {
    if (!Number.isFinite(targetAreaMm2) || targetAreaMm2 <= 0) return NaN;
    return Math.sqrt((4 * targetAreaMm2) / Math.PI);
  }, [targetAreaMm2]);

  const equivalentSingleAwg = useMemo(() => {
    if (!Number.isFinite(targetAreaMm2) || targetAreaMm2 <= 0) return NaN;
    return areaMm2ToExactAwg(targetAreaMm2);
  }, [targetAreaMm2]);

  const substitutions = useMemo(
    () => findStockWireSubstitutions(targetAreaMm2, stockAwgs, maxStrands),
    [targetAreaMm2, stockAwgs, maxStrands]
  );

  const toggleStockAwg = (awg: number) => {
    setStockAwgs((prev) =>
      prev.includes(awg) ? prev.filter((item) => item !== awg) : [...prev, awg].sort((a, b) => a - b)
    );
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="Conversão de Bitola para Estoque Local"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-5"
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Conversão de Bitola (Original → Estoque Local)
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Converta o fio especificado na ficha para 1 ou mais fios em paralelo usando apenas as bitolas disponíveis no estoque da oficina.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {motorMainWire && (
              <button
                type="button"
                onClick={() => {
                  if (wireAwg) {
                    setInputMode('awg');
                    setAwgText(wireAwg);
                  } else {
                    setInputMode('mm2');
                  }
                  setAreaText(formatPtNumber(motorMainWire.totalMm2, 3));
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>Original ({wireAwg || `${formatPtNumber(motorMainWire.totalMm2, 2)} mm²`})</span>
              </button>
            )}
            {motorAuxWire && auxWireAwg && (
              <button
                type="button"
                onClick={() => {
                  setInputMode('awg');
                  setAwgText(auxWireAwg);
                  setAreaText(formatPtNumber(motorAuxWire.totalMm2, 3));
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Auxiliar ({auxWireAwg})
              </button>
            )}
          </div>
        </div>

        {/* Original Wire Input Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
              Formato de entrada
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md">
              <button
                type="button"
                onClick={() => setInputMode('awg')}
                className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                  inputMode === 'awg'
                    ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                AWG
              </button>
              <button
                type="button"
                onClick={() => {
                  if (Number.isFinite(targetAreaMm2) && targetAreaMm2 > 0) {
                    setAreaText(formatPtNumber(targetAreaMm2, 3));
                  }
                  setInputMode('mm2');
                }}
                className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                  inputMode === 'mm2'
                    ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                }`}
              >
                mm²
              </button>
            </div>
          </div>

          <div className="md:col-span-5">
            {inputMode === 'awg' ? (
              <div>
                <label
                  htmlFor={`stock-awg-input-${motorId}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
                >
                  Bitola original (aceita paralelo ex: 2x AWG 21)
                </label>
                <input
                  id={`stock-awg-input-${motorId}`}
                  type="text"
                  value={awgText}
                  onChange={(e) => setAwgText(e.target.value)}
                  placeholder="Ex: 2x AWG 21 ou 1x 17 + 1x 18"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono font-semibold bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor={`stock-mm2-input-${motorId}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
                >
                  Seção total original de cobre (mm²)
                </label>
                <div className="relative flex items-center">
                  <input
                    id={`stock-mm2-input-${motorId}`}
                    type="text"
                    inputMode="decimal"
                    value={areaText}
                    onChange={(e) => setAreaText(e.target.value)}
                    placeholder="Ex: 0,82"
                    className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                  />
                  <span className="absolute right-3.5 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                    mm²
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="md:col-span-4">
            <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
              Máximo de fios em paralelo
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md">
              {[1, 2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setMaxStrands(count)}
                  className={`min-h-[36px] px-2 py-1 text-xs font-mono font-semibold rounded-sm whitespace-nowrap transition-colors cursor-pointer ${
                    maxStrands === count
                      ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {count === 1 ? '1 fio' : `≤ ${count}×`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Baseline Target Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 dark:border-zinc-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40">
          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Seção Alvo de Cobre
            </span>
            <span className="text-base font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {Number.isFinite(targetAreaMm2) ? `${formatPtNumber(targetAreaMm2, 3)} mm²` : '—'}
            </span>
          </div>
          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Diâmetro Único Equivalente
            </span>
            <span className="text-base font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {Number.isFinite(equivalentDiameterMm)
                ? `Ø ${formatPtNumber(equivalentDiameterMm, 3)} mm`
                : '—'}
            </span>
          </div>
          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Bitola AWG Equivalente (1 fio)
            </span>
            <span className="text-base font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {Number.isFinite(equivalentSingleAwg)
                ? `AWG ${formatPtNumber(equivalentSingleAwg, 1)}`
                : '—'}
            </span>
          </div>
        </div>

        {/* Local Stock Spool Selector */}
        <div className="pt-2 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                Bitolas Disponíveis no Seu Estoque Local ({stockAwgs.length} selecionadas)
              </h4>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Marque os carretéis que você tem em bancada hoje. Sua lista fica salva automaticamente neste dispositivo.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setStockAwgs(DEFAULT_LOCAL_STOCK_AWGS)}
                className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Padrão Oficina
              </button>
              <button
                type="button"
                onClick={() => setStockAwgs(STOCK_AWG_RANGE.map((e) => e.awg))}
                className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Marcar Todos
              </button>
              <button
                type="button"
                onClick={() => setStockAwgs([])}
                className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-zinc-400 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Limpar
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
            {STOCK_AWG_RANGE.map((entry) => {
              const selected = stockAwgs.includes(entry.awg);
              return (
                <button
                  key={entry.awg}
                  type="button"
                  onClick={() => toggleStockAwg(entry.awg)}
                  aria-pressed={selected}
                  className={`min-h-[44px] px-2 py-1.5 rounded-md border text-center transition-colors cursor-pointer ${
                    selected
                      ? 'border-amber-600/80 bg-amber-50/70 dark:bg-amber-950/35 text-slate-900 dark:text-zinc-100'
                      : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-500 dark:text-zinc-500 hover:bg-slate-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="block text-xs font-mono font-bold tabular-nums">
                    {entry.awg}
                  </span>
                  <span className="block text-[10px] font-mono opacity-80 tabular-nums">
                    {formatPtNumber(entry.diameterMm, 2)}mm
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ranked Substitutions Table */}
        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 space-y-2.5">
          <h4 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
            Melhores Equivalências com o Estoque Selecionado
          </h4>

          {stockAwgs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400 py-3">
              Marque ao menos uma bitola AWG acima no seu estoque local para calcular as substituições possíveis.
            </p>
          ) : !Number.isFinite(targetAreaMm2) || targetAreaMm2 <= 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400 py-3">
              Informe uma bitola AWG (ex: <span className="font-mono">2x AWG 21</span>) ou seção em mm² válida para visualizar as equivalências.
            </p>
          ) : substitutions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400 py-3">
              Nenhuma combinação dentro da tolerância (-18% a +25%) foi encontrada com o estoque e o limite de fios em paralelo selecionados. Experimente ampliar o máximo de fios em paralelo ou marcar bitolas mais próximas.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-zinc-800 rounded-md">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-zinc-800/80 text-slate-600 dark:text-zinc-300 border-b border-slate-200 dark:border-zinc-800">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Combinação no Estoque</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Fios</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Seção Total</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Diferença</th>
                    <th className="py-2.5 px-3 font-semibold">Critério de Bancada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800 tabular-nums">
                  {substitutions.map((sub, idx) => {
                    const sign = sub.diffPercent > 0.05 ? '+' : '';
                    return (
                      <tr
                        key={sub.id}
                        className={
                          idx === 0
                            ? 'bg-amber-50/40 dark:bg-amber-950/20'
                            : 'bg-white dark:bg-zinc-900'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-zinc-100 whitespace-nowrap">
                          {sub.label}
                          {idx === 0 && (
                            <span className="ml-2 text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400">
                              Melhor opção
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-center text-slate-700 dark:text-zinc-300">
                          {sub.totalStrands}×
                        </td>
                        <td className="py-2.5 px-3 font-mono text-right text-slate-900 dark:text-zinc-100 font-semibold whitespace-nowrap">
                          {formatPtNumber(sub.totalAreaMm2, 3)} mm²
                        </td>
                        <td
                          className={`py-2.5 px-3 font-mono text-right font-semibold whitespace-nowrap ${
                            sub.status === 'ideal'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : sub.status === 'folga'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {sign}
                          {formatPtNumber(sub.diffPercent, 1)}%
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-300">
                          {sub.status === 'ideal'
                            ? 'Equivalência direta (-3% a +5%)'
                            : sub.status === 'folga'
                            ? 'Seção maior — conferir folga na ranhura'
                            : sub.diffPercent < -3
                            ? 'Abaixo do original — risco de aquecimento'
                            : 'Seção bem acima do original'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

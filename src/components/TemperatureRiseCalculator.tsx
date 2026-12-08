import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Thermometer } from 'lucide-react';
import type { MotorSpec } from '../types/motor';

interface TemperatureRiseCalculatorProps {
  motor: MotorSpec;
}

type InsulationClassId = 'B' | 'F' | 'H';

interface InsulationSpec {
  id: InsulationClassId;
  label: string;
  maxTempC: number;
  maxDeltaTK: number;
  hotSpotAllowanceK: number;
  description: string;
}

const INSULATION_SPECS: Record<InsulationClassId, InsulationSpec> = {
  B: {
    id: 'B',
    label: 'Classe B (130 °C)',
    maxTempC: 130,
    maxDeltaTK: 80,
    hotSpotAllowanceK: 10,
    description: 'Limite ΔT ≤ 80 K (amb. 40 °C) · Ponto quente máx. 130 °C',
  },
  F: {
    id: 'F',
    label: 'Classe F (155 °C)',
    maxTempC: 155,
    maxDeltaTK: 105,
    hotSpotAllowanceK: 10,
    description: 'Limite ΔT ≤ 105 K (amb. 40 °C) · Ponto quente máx. 155 °C',
  },
  H: {
    id: 'H',
    label: 'Classe H (180 °C)',
    maxTempC: 180,
    maxDeltaTK: 125,
    hotSpotAllowanceK: 15,
    description: 'Limite ΔT ≤ 125 K (amb. 40 °C) · Ponto quente máx. 180 °C',
  },
};

const COPPER_K = 234.5; // Constante térmica do cobre eletrolítico (°C) — ABNT NBR 17094 / IEC 60034-1

function resolveDefaultColdOhm(motor: MotorSpec): number {
  const savedU = Number(
    (motor.benchTestChecklist?.ohmPhaseU || '').replace(',', '.')
  );
  if (Number.isFinite(savedU) && savedU > 0) {
    return Number(savedU.toFixed(2));
  }
  if (motor.powerCv <= 0.5) return 14.5;
  if (motor.powerCv <= 1) return 7.8;
  if (motor.powerCv <= 3) return 2.85;
  if (motor.powerCv <= 7.5) return 1.15;
  if (motor.powerCv <= 15) return 0.54;
  return 0.24;
}

function resolveDefaultAmbientC(): number {
  return 25;
}

function normalizeInsulationClass(raw?: string): InsulationClassId {
  const upper = (raw || 'F').trim().toUpperCase();
  if (upper.includes('B')) return 'B';
  if (upper.includes('H')) return 'H';
  return 'F';
}

export const TemperatureRiseCalculator: React.FC<
  TemperatureRiseCalculatorProps
> = ({ motor }) => {
  const nominalClass = normalizeInsulationClass(motor.insulationClass);
  const defaultR1 = resolveDefaultColdOhm(motor);
  const defaultT1 = resolveDefaultAmbientC();
  // Simula elevação típica de ~68 K em regime nominal: R2 = R1 * (234.5 + T1 + 68) / (234.5 + T1)
  const defaultR2 = Number(
    (defaultR1 * ((COPPER_K + defaultT1 + 68) / (COPPER_K + defaultT1))).toFixed(
      2
    )
  );

  const [insulationClass, setInsulationClass] =
    useState<InsulationClassId>(nominalClass);
  const [coldOhmInput, setColdOhmInput] = useState<string>(
    defaultR1.toFixed(2).replace('.', ',')
  );
  const [hotOhmInput, setHotOhmInput] = useState<string>(
    defaultR2.toFixed(2).replace('.', ',')
  );
  const [coldTempInput, setColdTempInput] = useState<string>(
    String(defaultT1).replace('.', ',')
  );

  useEffect(() => {
    const r1 = resolveDefaultColdOhm(motor);
    const t1 = resolveDefaultAmbientC();
    const r2 = Number(
      (r1 * ((COPPER_K + t1 + 68) / (COPPER_K + t1))).toFixed(2)
    );
    setInsulationClass(normalizeInsulationClass(motor.insulationClass));
    setColdOhmInput(r1.toFixed(2).replace('.', ','));
    setHotOhmInput(r2.toFixed(2).replace('.', ','));
    setColdTempInput(String(t1).replace('.', ','));
  }, [
    motor.id,
    motor.insulationClass,
    motor.benchTestChecklist?.ohmPhaseU,
  ]);

  const handleReset = () => {
    setInsulationClass(nominalClass);
    setColdOhmInput(defaultR1.toFixed(2).replace('.', ','));
    setHotOhmInput(defaultR2.toFixed(2).replace('.', ','));
    setColdTempInput(String(defaultT1).replace('.', ','));
  };

  const calculation = useMemo(() => {
    const spec = INSULATION_SPECS[insulationClass];
    const r1 = Number(coldOhmInput.replace(',', '.'));
    const r2 = Number(hotOhmInput.replace(',', '.'));
    const t1 = Number(coldTempInput.replace(',', '.'));

    const valid =
      Number.isFinite(r1) &&
      r1 > 0 &&
      Number.isFinite(r2) &&
      r2 > 0 &&
      Number.isFinite(t1) &&
      t1 >= -20 &&
      t1 <= 80;

    if (!valid) {
      return {
        valid: false,
        spec,
        ratio: 0,
        operatingTempC: 0,
        deltaTK: 0,
        estimatedHotSpotC: 0,
        marginTempC: 0,
        marginDeltaTK: 0,
        statusTone: 'amber' as const,
        statusLabel: 'Aguardando Leituras Válidas (Ω)',
        statusDetail:
          'Informe a resistência ôhmica a frio (R1), a resistência a quente (R2) e a temperatura ambiente inicial (T1).',
      };
    }

    const ratio = r2 / r1;
    // Fórmula oficial ABNT NBR 17094 / IEC 60034-1: T2 = (R2 / R1) * (234,5 + T1) - 234,5
    const operatingTempC = ratio * (COPPER_K + t1) - COPPER_K;
    const deltaTK = operatingTempC - t1;
    const estimatedHotSpotC = operatingTempC + spec.hotSpotAllowanceK;
    const marginTempC = spec.maxTempC - estimatedHotSpotC;
    const marginDeltaTK = spec.maxDeltaTK - deltaTK;

    let statusTone: 'emerald' | 'amber' | 'rose' = 'emerald';
    let statusLabel = `Aprovado na ${spec.label}`;
    let statusDetail = `Elevação térmica ΔT = ${deltaTK
      .toFixed(1)
      .replace('.', ',')} K (limite ${
      spec.maxDeltaTK
    } K) e ponto quente estimado em ${estimatedHotSpotC
      .toFixed(1)
      .replace('.', ',')} °C (folga de ${marginTempC
      .toFixed(1)
      .replace('.', ',')} °C para o limite de ${spec.maxTempC} °C).`;

    if (r2 < r1) {
      statusTone = 'amber';
      statusLabel = 'Leitura Invertida (R2 < R1)';
      statusDetail =
        'A resistência a quente (R2) deve ser maior que a resistência a frio (R1), pois o cobre possui coeficiente térmico positivo.';
    } else if (
      estimatedHotSpotC > spec.maxTempC ||
      deltaTK > spec.maxDeltaTK
    ) {
      statusTone = 'rose';
      statusLabel = `Acima do Limite da ${spec.label}`;
      statusDetail = `Sobreaquecimento detectado: ΔT = ${deltaTK
        .toFixed(1)
        .replace('.', ',')} K (máx. ${
        spec.maxDeltaTK
      } K) e ponto quente em ${estimatedHotSpotC
        .toFixed(1)
        .replace('.', ',')} °C (limite ${
        spec.maxTempC
      } °C). Verifique ventilação, entreferro, sobrecarga ou considere isolamento superior.`;
    } else if (marginTempC <= 10 || marginDeltaTK <= 8) {
      statusTone = 'amber';
      statusLabel = `No Limite Térmico da ${spec.label}`;
      statusDetail = `Operando próximo ao teto da classe (folga térmica de apenas ${Math.min(
        marginTempC,
        marginDeltaTK
      )
        .toFixed(1)
        .replace(
          '.',
          ','
        )} °C). Recomenda-se conferir corrente de carga e limpeza das aletas/defletora.`;
    }

    return {
      valid: true,
      spec,
      ratio,
      operatingTempC,
      deltaTK,
      estimatedHotSpotC,
      marginTempC,
      marginDeltaTK,
      statusTone,
      statusLabel,
      statusDetail,
    };
  }, [coldOhmInput, hotOhmInput, coldTempInput, insulationClass]);

  return (
    <section
      aria-label="Calculadora de Elevação de Temperatura por Resistência Ôhmica"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Elevação de Temperatura por Resistência Ôhmica (ABNT NBR 17094)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Temperatura média (<span className="font-mono">T2</span>) e elevação térmica (<span className="font-mono">ΔT</span>) pela variação ôhmica a frio e a quente.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">
            Isolamento Original: Classe {nominalClass} (
            {INSULATION_SPECS[nominalClass].maxTempC} °C)
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Padrão</span>
          </button>
        </div>
      </div>

      {/* Inputs Row: R1 (Cold), R2 (Hot), T1 (Ambient), Insulation Class Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
        {/* Cold Resistance R1 */}
        <div className="lg:col-span-3 space-y-1.5">
          <label
            htmlFor={`temp-rise-r1-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Resistência Inicial Fria — R1 (Ω)
          </label>
          <div className="relative">
            <input
              id={`temp-rise-r1-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={coldOhmInput}
              onChange={(e) => setColdOhmInput(e.target.value)}
              placeholder="Ex: 2,85"
              className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              Ω
            </span>
          </div>
        </div>

        {/* Hot Resistance R2 */}
        <div className="lg:col-span-3 space-y-1.5">
          <label
            htmlFor={`temp-rise-r2-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Resistência Final Quente — R2 (Ω)
          </label>
          <div className="relative">
            <input
              id={`temp-rise-r2-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={hotOhmInput}
              onChange={(e) => setHotOhmInput(e.target.value)}
              placeholder="Ex: 3,60"
              className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              Ω
            </span>
          </div>
        </div>

        {/* Initial Cold Temperature T1 */}
        <div className="lg:col-span-2 space-y-1.5">
          <label
            htmlFor={`temp-rise-t1-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Temp. Inicial Fria — T1
          </label>
          <div className="relative">
            <input
              id={`temp-rise-t1-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={coldTempInput}
              onChange={(e) => setColdTempInput(e.target.value)}
              placeholder="25"
              className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              °C
            </span>
          </div>
        </div>

        {/* Thermal Insulation Class Selector */}
        <div className="lg:col-span-4 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Classe Térmica de Isolamento
          </span>
          <div
            role="group"
            aria-label="Selecionar classe térmica de isolamento"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
          >
            {(['B', 'F', 'H'] as const).map((cls) => {
              const active = insulationClass === cls;
              const spec = INSULATION_SPECS[cls];
              return (
                <button
                  key={cls}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setInsulationClass(cls)}
                  className={`min-h-[34px] px-2 py-1 text-xs font-mono font-bold rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-400 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {cls} ({spec.maxTempC}°C)
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4-Column Results Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50">
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Temp. de Operação (T2)
          </span>
          <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {calculation.valid
              ? `${calculation.operatingTempC.toFixed(1).replace('.', ',')} °C`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Relação R2/R1 ={' '}
            {calculation.valid
              ? `${calculation.ratio.toFixed(3).replace('.', ',')}×`
              : '—'}
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Elevação Térmica (ΔT)
          </span>
          <span
            className={`text-xl font-mono font-bold tabular-nums ${
              calculation.statusTone === 'emerald'
                ? 'text-emerald-700 dark:text-emerald-400'
                : calculation.statusTone === 'amber'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {calculation.valid
              ? `${calculation.deltaTK >= 0 ? '+' : ''}${calculation.deltaTK
                  .toFixed(1)
                  .replace('.', ',')} K`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Limite {calculation.spec.id}: ΔT ≤ {calculation.spec.maxDeltaTK} K
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Ponto Mais Quente (Hot-Spot)
          </span>
          <span
            className={`text-xl font-mono font-bold tabular-nums ${
              calculation.statusTone === 'emerald'
                ? 'text-slate-900 dark:text-zinc-100'
                : calculation.statusTone === 'amber'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {calculation.valid
              ? `${calculation.estimatedHotSpotC
                  .toFixed(1)
                  .replace('.', ',')} °C`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            T2 + {calculation.spec.hotSpotAllowanceK} °C (teto{' '}
            {calculation.spec.maxTempC} °C)
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Folga na Classe {calculation.spec.id}
          </span>
          <span
            className={`text-xl font-mono font-bold tabular-nums ${
              calculation.marginTempC >= 10
                ? 'text-emerald-700 dark:text-emerald-400'
                : calculation.marginTempC >= 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {calculation.valid
              ? `${calculation.marginTempC >= 0 ? '+' : ''}${calculation.marginTempC
                  .toFixed(1)
                  .replace('.', ',')} °C`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            {calculation.spec.maxTempC} °C − Hot-Spot
          </span>
        </div>
      </div>

      {/* Normative Conformity Diagnosis */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 pt-1 text-xs">
        <p className="text-slate-600 dark:text-zinc-300">
          <strong
            className={
              calculation.statusTone === 'emerald'
                ? 'text-emerald-700 dark:text-emerald-400'
                : calculation.statusTone === 'amber'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }
          >
            {calculation.statusLabel}:
          </strong>{' '}
          {calculation.statusDetail}
        </p>

        <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 shrink-0 tabular-nums">
          Limites NBR 17094: B=130°C (80K) · F=155°C (105K) · H=180°C (125K)
        </div>
      </div>
    </section>
  );
};

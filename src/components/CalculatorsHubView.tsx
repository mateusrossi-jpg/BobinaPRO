import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Cpu,
  HardDrive,
  Layers,
  Scale,
  Wrench,
  Zap,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { StockWireConverter } from './StockWireConverter';
import { VoltageFrequencyConverterCalculator } from './VoltageFrequencyConverterCalculator';
import { ShortPitchOptimizerCalculator } from './ShortPitchOptimizerCalculator';
import { CoreWindingEstimatorCalculator } from './CoreWindingEstimatorCalculator';
import { SlotFillCalculator } from './SlotFillCalculator';
import { CapacitorCalculator } from './CapacitorCalculator';
import { CopperWeightCalculator } from './CopperWeightCalculator';
import { EfficiencyCalculatorTab } from './EfficiencyCalculatorTab';
import { SynchronousSpeedSlipUtility } from './SynchronousSpeedSlipUtility';
import { TemperatureRiseCalculator } from './TemperatureRiseCalculator';
import { SlotPitchDistributionCalculator } from './SlotPitchDistributionCalculator';
import { PulleyDimensioningCalculator } from './PulleyDimensioningCalculator';
import { WireCrossSectionAwgCalculator } from './WireCrossSectionAwgCalculator';
import { PhaseOhmicResistanceCalculator } from './PhaseOhmicResistanceCalculator';

export type CalculatorToolId =
  | 'wire-stock'
  | 'volt-freq'
  | 'short-pitch'
  | 'core-estimator'
  | 'slot-fill'
  | 'capacitors'
  | 'copper-weight'
  | 'efficiency'
  | 'rpm-slip'
  | 'temp-rise'
  | 'slots-kw'
  | 'pulleys'
  | 'awg-mm2'
  | 'ohmic-res';

type CalculatorCategory = 'bobinagem' | 'fios' | 'eletrica';

export const CALCULATOR_OPTIONS: Array<{
  id: CalculatorToolId;
  category: CalculatorCategory;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'wire-stock',
    category: 'fios',
    label: 'Conversão de Bitola / Estoque',
    shortLabel: 'Bitola / Estoque',
    description: 'Substitua fios em falta por combinações equivalentes em paralelo com a mesma seção de cobre.',
  },
  {
    id: 'awg-mm2',
    category: 'fios',
    label: 'Seção mm² ↔ AWG',
    shortLabel: 'Seção mm² ↔ AWG',
    description: 'Converta área em mm², diâmetro em mm e padrão AWG com tabela rápida de bancada.',
  },
  {
    id: 'copper-weight',
    category: 'fios',
    label: 'Peso de Cobre (kg)',
    shortLabel: 'Peso de Cobre',
    description: 'Calcule o peso líquido de cobre esmaltado e a margem recomendada de compra (+6%).',
  },
  {
    id: 'slot-fill',
    category: 'fios',
    label: 'Enchimento da Ranhura (Slot Fill)',
    shortLabel: 'Enchimento Ranhura',
    description: 'Verifique geometricamente se as espiras e bitola escolhidas cabem na ranhura com isolação.',
  },
  {
    id: 'volt-freq',
    category: 'bobinagem',
    label: 'Conversão de Tensão / Frequência',
    shortLabel: 'Tensão / Freq.',
    description: 'Recalcule espiras e seção de fio para mudar tensão (ex: 220V→380V), ligação (Δ/Y) ou frequência.',
  },
  {
    id: 'core-estimator',
    category: 'bobinagem',
    label: 'Estimativa por Núcleo (Sem Ficha)',
    shortLabel: 'Cálculo por Núcleo',
    description: 'Estime espiras por bobina e bitola de fio a partir do pacote (L) e diâmetro interno (Di) do estator.',
  },
  {
    id: 'short-pitch',
    category: 'bobinagem',
    label: 'Passo Encurtado & Harmônicas',
    shortLabel: 'Passo & Harmônicas',
    description: 'Compare passos encurtados (kp1, 5ª e 7ª harmônicas) e o ajuste de espiras para manter o fluxo.',
  },
  {
    id: 'slots-kw',
    category: 'bobinagem',
    label: 'Ranhuras & Fator de Enrolamento (kw)',
    shortLabel: 'Ranhuras & kw',
    description: 'Calcule ranhuras por polo e fase (q), passo polar e fator de distribuição/passo.',
  },
  {
    id: 'capacitors',
    category: 'eletrica',
    label: 'Capacitores (Monofásico / Steinmetz)',
    shortLabel: 'Capacitores',
    description: 'Dimensione capacitores permanentes, de partida eletrolíticos ou conversão trifásico→monofásico.',
  },
  {
    id: 'ohmic-res',
    category: 'eletrica',
    label: 'Resistência Ôhmica por Fase (Ω)',
    shortLabel: 'Resistência (Ω)',
    description: 'Estime a resistência ôhmica esperada por fase a 20 °C e corrigida pela temperatura.',
  },
  {
    id: 'efficiency',
    category: 'eletrica',
    label: 'Eficiência e Corrente Nominal',
    shortLabel: 'Eficiência & In',
    description: 'Estime a corrente nominal de placa, fator de potência e carregamento em bancada.',
  },
  {
    id: 'rpm-slip',
    category: 'eletrica',
    label: 'Rotação Síncrona & Escorregamento',
    shortLabel: 'Rotação & Slip',
    description: 'Calcule RPM síncrono, escorregamento percentual (s%) e frequência sob carga.',
  },
  {
    id: 'temp-rise',
    category: 'eletrica',
    label: 'Elevação Térmica (ΔT)',
    shortLabel: 'Elevação Térmica ΔT',
    description: 'Verifique a elevação de temperatura pelo método da variação de resistência e classe térmica (B/F/H).',
  },
  {
    id: 'pulleys',
    category: 'eletrica',
    label: 'Dimensionamento de Polias & Correia',
    shortLabel: 'Polias & Correia',
    description: 'Calcule diâmetro de polia motora/movida, relação de transmissão e comprimento de correia.',
  },
];

const DEFAULT_WORKBENCH_MOTOR: MotorSpec = {
  id: 'bancada-padrao',
  brand: 'WEG',
  model: 'W22 Padrão Bancada',
  frame: '100L',
  powerCv: 3,
  powerKw: 2.2,
  poles: 4,
  rpm: 1730,
  frequencyHz: 60,
  phaseType: 'trifasico',
  voltage: '220/380 V',
  currentA: '8,4 / 4,9 A',
  slots: 36,
  coreLengthMm: 110,
  boreDiameterMm: 100,
  windingType: 'Concêntrico Camada Única',
  pitch: '1-8-10-12',
  turnsPerCoil: '38',
  wireAwg: '1x 20 AWG',
  wireMm: '0,81 mm',
  groupsPerPhase: 4,
  coilsPerGroup: 3,
  internalConnection: 'Série',
  leadsCount: 6,
  insulationClass: 'F',
  copperWeightKg: 1.85,
  source: 'validated',
};

interface CalculatorsHubViewProps {
  allMotors: MotorSpec[];
  selectedMotor: MotorSpec | null;
  activeCalculator: CalculatorToolId;
  onSelectCalculator: (toolId: CalculatorToolId) => void;
  onSelectMotorId: (motorId: string | null) => void;
  onSaveCopperWeight?: (motor: MotorSpec, copperWeightKg: number) => Promise<void>;
}

export const CalculatorsHubView: React.FC<CalculatorsHubViewProps> = ({
  allMotors,
  selectedMotor,
  activeCalculator,
  onSelectCalculator,
  onSelectMotorId,
  onSaveCopperWeight,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | CalculatorCategory>('all');

  const referenceMotor = selectedMotor ?? allMotors[0] ?? DEFAULT_WORKBENCH_MOTOR;

  const visibleTools = useMemo(() => {
    if (categoryFilter === 'all') return CALCULATOR_OPTIONS;
    return CALCULATOR_OPTIONS.filter((t) => t.category === categoryFilter);
  }, [categoryFilter]);

  const currentToolMeta = useMemo(
    () =>
      CALCULATOR_OPTIONS.find((t) => t.id === activeCalculator) ??
      CALCULATOR_OPTIONS[0],
    [activeCalculator]
  );

  return (
    <div className="space-y-4 md:space-y-5 min-w-0">
      {/* Top Header + Reference Motor Selector + Category Filter */}
      <section
        aria-label="Central de Calculadoras de Bancada"
        className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 md:p-5 space-y-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 pb-3.5 border-b border-zinc-200/90 dark:border-zinc-800">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Calculator className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <h1 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                Central de Calculadoras de Bancada
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              14 ferramentas 100% offline para conversão de fios, tensão, núcleo do zero, enchimento de ranhura e ensaios.
            </p>
          </div>

          {/* Reference Motor Base Selector (pre-fills calculator fields or uses standalone defaults) */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0 min-w-0">
            <label
              htmlFor="calc-ref-motor-select"
              className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 whitespace-nowrap"
            >
              Base de preenchimento:
            </label>
            <select
              id="calc-ref-motor-select"
              value={selectedMotor?.id ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                onSelectMotorId(val ? val : null);
              }}
              className="min-h-[40px] max-w-full sm:max-w-[320px] px-3 py-1.5 text-xs font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600 transition-colors duration-150 truncate"
            >
              <option value="">
                Padrão de Bancada ({referenceMotor.brand} {referenceMotor.powerCv} CV · {referenceMotor.poles}P)
              </option>
              {allMotors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.source === 'local' ? '[Oficina] ' : ''}
                  {m.brand} {m.model} — {m.powerCv} CV ({m.poles}P · Carc. {m.frame})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            role="group"
            aria-label="Filtrar calculadoras por categoria"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl"
          >
            {(
              [
                { id: 'all', label: 'Todas (14)', icon: Calculator },
                { id: 'fios', label: 'Fios & Cobre (4)', icon: Scale },
                { id: 'bobinagem', label: 'Bobinagem & Núcleo (4)', icon: Layers },
                { id: 'eletrica', label: 'Elétrica & Mecânica (6)', icon: Zap },
              ] as const
            ).map((cat) => {
              const Icon = cat.icon;
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-2xs border border-zinc-200/80 dark:border-zinc-700'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
            Fio ref.: <strong className="text-zinc-900 dark:text-zinc-100">{referenceMotor.wireAwg}</strong> · Passo{' '}
            <strong className="text-zinc-900 dark:text-zinc-100">{referenceMotor.pitch}</strong>
          </span>
        </div>

        {/* Mobile compact dropdown */}
        <div className="sm:hidden">
          <label
            htmlFor="mobile-calc-select"
            className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
          >
            Selecionar ferramenta:
          </label>
          <select
            id="mobile-calc-select"
            value={activeCalculator}
            onChange={(e) => onSelectCalculator(e.target.value as CalculatorToolId)}
            className="w-full min-h-[44px] px-3.5 text-sm font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600 transition-colors duration-150"
          >
            {CALCULATOR_OPTIONS.map((tool) => (
              <option key={tool.id} value={tool.id}>
                {tool.label}
              </option>
            ))}
          </select>
        </div>

        {/* Desktop/Tablet Selector Grid */}
        <div
          role="group"
          aria-label="Selecionar calculadora técnica"
          className="hidden sm:grid sm:grid-cols-3 lg:grid-cols-4 gap-2"
        >
          {visibleTools.map((tool) => {
            const isSelected = activeCalculator === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectCalculator(tool.id)}
                className={`min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border text-left transition-colors duration-150 cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-800 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="truncate">{tool.shortLabel}</span>
                {isSelected && (
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        {/* Active Tool Context Banner */}
        <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <span className="font-bold text-zinc-900 dark:text-zinc-100">
              {currentToolMeta.label}:
            </span>{' '}
            <span className="text-zinc-600 dark:text-zinc-400">
              {currentToolMeta.description}
            </span>
          </div>
          {referenceMotor.source === 'local' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100/80 dark:bg-amber-500/15 text-[11px] font-semibold text-amber-900 dark:text-amber-300 shrink-0">
              <HardDrive className="w-3 h-3" />
              Motor Local
            </span>
          )}
        </div>
      </section>

      {/* Active Calculator Workspace */}
      <div className="min-w-0">
        {activeCalculator === 'wire-stock' && (
          <StockWireConverter
            motorId={referenceMotor.id}
            wireAwg={referenceMotor.wireAwg}
            wireMm={referenceMotor.wireMm}
            auxWireAwg={referenceMotor.auxWireAwg}
          />
        )}
        {activeCalculator === 'volt-freq' && (
          <VoltageFrequencyConverterCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'short-pitch' && (
          <ShortPitchOptimizerCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'core-estimator' && (
          <CoreWindingEstimatorCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'slot-fill' && (
          <SlotFillCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'capacitors' && (
          <CapacitorCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'copper-weight' && (
          <CopperWeightCalculator
            motor={referenceMotor}
            onSaveCopperWeight={onSaveCopperWeight}
          />
        )}
        {activeCalculator === 'efficiency' && (
          <EfficiencyCalculatorTab motor={referenceMotor} />
        )}
        {activeCalculator === 'rpm-slip' && (
          <SynchronousSpeedSlipUtility motor={referenceMotor} />
        )}
        {activeCalculator === 'temp-rise' && (
          <TemperatureRiseCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'slots-kw' && (
          <SlotPitchDistributionCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'pulleys' && (
          <PulleyDimensioningCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'awg-mm2' && (
          <WireCrossSectionAwgCalculator motor={referenceMotor} />
        )}
        {activeCalculator === 'ohmic-res' && (
          <PhaseOhmicResistanceCalculator motor={referenceMotor} />
        )}
      </div>
    </div>
  );
};

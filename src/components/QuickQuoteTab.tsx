import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  DollarSign,
  Loader2,
  Printer,
  RotateCcw,
  Save,
  Share2,
  Square,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import type { WorkshopLogPatch } from './MotorDetailSheet';
import {
  calculateCopperWeight,
  getInitialCopperWeightDefaults,
} from '../lib/copperWeight';
import { formatPtNumber } from '../lib/wireGauge';

interface QuickQuoteTabProps {
  motor: MotorSpec;
  onSaveWorkshopLog?: (motor: MotorSpec, patch: WorkshopLogPatch) => Promise<void>;
}

const STORAGE_COPPER_RATE_KEY = 'bobinapro_copper_rate_brl_kg';

function parsePtMoney(raw: string): number {
  const cleaned = raw.trim().replace(',', '.').replace(/[^0-9.-]/g, '');
  if (!cleaned) return 0;
  const val = Number(cleaned);
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

function formatBrl(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function estimateDefaultLaborBrl(motor: MotorSpec): number {
  const cv = motor.powerCv || 1;
  const base =
    cv <= 0.5
      ? 145
      : cv <= 1
      ? 175
      : cv <= 2
      ? 210
      : cv <= 5
      ? 280
      : cv <= 10
      ? 390
      : cv <= 20
      ? 540
      : cv <= 40
      ? 780
      : 1100;
  const leadsBonus = motor.leadsCount >= 12 ? 35 : motor.leadsCount === 9 ? 25 : 0;
  const polesBonus = motor.poles >= 6 ? 30 : 0;
  return base + leadsBonus + polesBonus;
}

function estimateDefaultInsulationVarnishBrl(motor: MotorSpec): number {
  const cv = motor.powerCv || 1;
  if (cv <= 0.5) return 32;
  if (cv <= 1) return 40;
  if (cv <= 3) return 55;
  if (cv <= 7.5) return 85;
  if (cv <= 15) return 125;
  if (cv <= 30) return 180;
  return 260;
}

function estimateDefaultBearingsBrl(motor: MotorSpec): number {
  const cv = motor.powerCv || 1;
  if (cv <= 1) return 55;
  if (cv <= 3) return 75;
  if (cv <= 7.5) return 115;
  if (cv <= 15) return 165;
  return 240;
}

export const QuickQuoteTab: React.FC<QuickQuoteTabProps> = ({
  motor,
  onSaveWorkshopLog,
}) => {
  // Compute estimated copper weight from motor specs
  const copperDefaults = useMemo(
    () => getInitialCopperWeightDefaults(motor),
    [motor]
  );

  const calculatedCopper = useMemo(
    () =>
      calculateCopperWeight({
        slots: copperDefaults.slots,
        turnsPerCoil: copperDefaults.turnsPerCoil,
        diameterMm: copperDefaults.diameterMm,
        strands: copperDefaults.strands,
        layer: copperDefaults.layer,
        meanTurnLengthMm: copperDefaults.meanTurnLengthMm,
      }),
    [copperDefaults]
  );

  const netCalculatedKg = calculatedCopper?.copperWeightKg ?? 0.5;
  const recommendedStockKg = calculatedCopper?.recommendedPurchaseKg ?? 0.53;

  const initialCopperKg =
    motor.copperWeightKg && motor.copperWeightKg > 0
      ? motor.copperWeightKg
      : Number(recommendedStockKg.toFixed(2));

  const [copperWeightInput, setCopperWeightInput] = useState<string>(
    initialCopperKg.toFixed(2).replace('.', ',')
  );

  const [copperRateInput, setCopperRateInput] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_COPPER_RATE_KEY);
      if (saved && parsePtMoney(saved) > 0) return saved;
    } catch {
      // Ignore storage access errors
    }
    return '118,00';
  });

  const [laborInput, setLaborInput] = useState<string>(() =>
    estimateDefaultLaborBrl(motor).toFixed(2).replace('.', ',')
  );
  const [insulationInput, setInsulationInput] = useState<string>(() =>
    estimateDefaultInsulationVarnishBrl(motor).toFixed(2).replace('.', ',')
  );
  const [extraMaterialsInput, setExtraMaterialsInput] = useState<string>('0,00');

  // Optional Extra Workshop Items
  const [includeBearings, setIncludeBearings] = useState<boolean>(false);
  const [bearingsCostInput, setBearingsCostInput] = useState<string>(() =>
    estimateDefaultBearingsBrl(motor).toFixed(2).replace('.', ',')
  );

  const [includeCapacitor, setIncludeCapacitor] = useState<boolean>(
    motor.phaseType === 'monofasico'
  );
  const [capacitorCostInput, setCapacitorCostInput] = useState<string>(
    motor.phaseType === 'monofasico' ? '48,00' : '45,00'
  );

  const [includeMachining, setIncludeMachining] = useState<boolean>(false);
  const [machiningCostInput, setMachiningCostInput] = useState<string>('90,00');

  const [marginPercent, setMarginPercent] = useState<number>(10);
  const [customerInput, setCustomerInput] = useState<string>(motor.customerName || '');
  const [workOrderInput, setWorkOrderInput] = useState<string>(
    motor.workOrderNumber || motor.benchTestChecklist?.workOrderNumber || ''
  );
  const [warrantyDaysInput, setWarrantyDaysInput] = useState<string>(
    motor.benchTestChecklist?.warrantyDays || '90'
  );
  const [copiedQuote, setCopiedQuote] = useState<boolean>(false);
  const [savingQuote, setSavingQuote] = useState<boolean>(false);
  const [savedQuoteFeedback, setSavedQuoteFeedback] = useState<boolean>(false);

  useEffect(() => {
    const nextKg =
      motor.copperWeightKg && motor.copperWeightKg > 0
        ? motor.copperWeightKg
        : Number(recommendedStockKg.toFixed(2));
    setCopperWeightKgString(nextKg);
    setLaborInput(estimateDefaultLaborBrl(motor).toFixed(2).replace('.', ','));
    setInsulationInput(
      estimateDefaultInsulationVarnishBrl(motor).toFixed(2).replace('.', ',')
    );
    setExtraMaterialsInput('0,00');
    setIncludeBearings(false);
    setBearingsCostInput(
      estimateDefaultBearingsBrl(motor).toFixed(2).replace('.', ',')
    );
    setIncludeCapacitor(motor.phaseType === 'monofasico');
    setCapacitorCostInput(motor.phaseType === 'monofasico' ? '48,00' : '45,00');
    setIncludeMachining(false);
    setCustomerInput(motor.customerName || '');
    setWorkOrderInput(
      motor.workOrderNumber || motor.benchTestChecklist?.workOrderNumber || ''
    );
    setWarrantyDaysInput(motor.benchTestChecklist?.warrantyDays || '90');
    setCopiedQuote(false);
    setSavedQuoteFeedback(false);
  }, [
    motor.id,
    motor.copperWeightKg,
    motor.customerName,
    motor.workOrderNumber,
    motor.benchTestChecklist?.workOrderNumber,
    motor.benchTestChecklist?.warrantyDays,
    recommendedStockKg,
  ]);

  const setCopperWeightKgString = (kg: number) => {
    setCopperWeightInput(kg.toFixed(2).replace('.', ','));
  };

  const handleCopperRateChange = (val: string) => {
    setCopperRateInput(val);
    try {
      localStorage.setItem(STORAGE_COPPER_RATE_KEY, val);
    } catch {
      // Ignore
    }
  };

  const quote = useMemo(() => {
    const copperKg = parsePtMoney(copperWeightInput);
    const copperRateBrl = parsePtMoney(copperRateInput);
    const copperTotalBrl = copperKg * copperRateBrl;

    const laborBrl = parsePtMoney(laborInput);
    const insulationBrl = parsePtMoney(insulationInput);
    const extraCustomBrl = parsePtMoney(extraMaterialsInput);
    const bearingsBrl = includeBearings ? parsePtMoney(bearingsCostInput) : 0;
    const capacitorBrl = includeCapacitor ? parsePtMoney(capacitorCostInput) : 0;
    const machiningBrl = includeMachining ? parsePtMoney(machiningCostInput) : 0;

    const materialsAndExtrasBrl =
      insulationBrl +
      extraCustomBrl +
      bearingsBrl +
      capacitorBrl +
      machiningBrl;

    const directSubtotalBrl =
      copperTotalBrl + laborBrl + materialsAndExtrasBrl;
    const marginBrl = directSubtotalBrl * (marginPercent / 100);
    const suggestedFinalBrl = directSubtotalBrl + marginBrl;
    const pricePerCvBrl =
      motor.powerCv > 0 ? suggestedFinalBrl / motor.powerCv : suggestedFinalBrl;

    return {
      copperKg,
      copperRateBrl,
      copperTotalBrl,
      laborBrl,
      insulationBrl,
      extraCustomBrl,
      bearingsBrl,
      capacitorBrl,
      machiningBrl,
      materialsAndExtrasBrl,
      directSubtotalBrl,
      marginBrl,
      suggestedFinalBrl,
      pricePerCvBrl,
    };
  }, [
    copperWeightInput,
    copperRateInput,
    laborInput,
    insulationInput,
    extraMaterialsInput,
    includeBearings,
    bearingsCostInput,
    includeCapacitor,
    capacitorCostInput,
    includeMachining,
    machiningCostInput,
    marginPercent,
    motor.powerCv,
  ]);

  const handleReset = () => {
    setCopperWeightKgString(initialCopperKg);
    setLaborInput(estimateDefaultLaborBrl(motor).toFixed(2).replace('.', ','));
    setInsulationInput(
      estimateDefaultInsulationVarnishBrl(motor).toFixed(2).replace('.', ',')
    );
    setExtraMaterialsInput('0,00');
    setIncludeBearings(false);
    setIncludeCapacitor(motor.phaseType === 'monofasico');
    setIncludeMachining(false);
    setMarginPercent(10);
  };

  const buildQuoteLines = () => [
    `ORÇAMENTO / ORDEM DE SERVIÇO — BOBINAPRO`,
    ...(workOrderInput.trim() || customerInput.trim()
      ? [
          `${workOrderInput.trim() ? `OS: #${workOrderInput.trim()}` : ''}${
            workOrderInput.trim() && customerInput.trim() ? ' · ' : ''
          }${customerInput.trim() ? `Cliente: ${customerInput.trim()}` : ''}`,
        ]
      : []),
    `Motor: ${motor.brand} ${motor.model} (${motor.powerCv} CV · ${motor.poles} Polos · Carcaça ${motor.frame} · ${motor.voltage})`,
    `• Cobre Esmaltado: ${formatPtNumber(quote.copperKg, 2)} kg × ${formatBrl(quote.copperRateBrl)}/kg = ${formatBrl(quote.copperTotalBrl)}`,
    `• Isolação, Verniz, Cabos e Estufa: ${formatBrl(quote.insulationBrl)}`,
    ...(includeBearings
      ? [`• Substituição de Rolamentos: ${formatBrl(quote.bearingsBrl)}`]
      : []),
    ...(includeCapacitor
      ? [`• Capacitor / Partida: ${formatBrl(quote.capacitorBrl)}`]
      : []),
    ...(includeMachining
      ? [`• Usinagem / Tampa / Eixo: ${formatBrl(quote.machiningBrl)}`]
      : []),
    ...(quote.extraCustomBrl > 0
      ? [`• Materiais Extras: ${formatBrl(quote.extraCustomBrl)}`]
      : []),
    `• Mão de Obra Técnica: ${formatBrl(quote.laborBrl)}`,
    ...(marginPercent > 0
      ? [`• Margem Operacional / Garantia (${marginPercent}%): ${formatBrl(quote.marginBrl)}`]
      : []),
    `VALOR TOTAL DA OS: ${formatBrl(quote.suggestedFinalBrl)}${
      warrantyDaysInput.trim() ? ` · Garantia: ${warrantyDaysInput.trim()} dias` : ''
    }`,
  ];

  const handleCopySummary = async () => {
    const text = buildQuoteLines().join('\n');
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Orçamento / OS — ${motor.brand} ${motor.model}`,
          text,
        });
        return;
      }
    } catch {
      // Fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedQuote(true);
      setTimeout(() => setCopiedQuote(false), 2500);
    } catch {
      // Fallback ignored in restricted contexts
    }
  };

  const handleSaveQuoteToWorkshop = async () => {
    if (!onSaveWorkshopLog) return;
    setSavingQuote(true);
    try {
      const existingChecklist = motor.benchTestChecklist || {};
      await onSaveWorkshopLog(motor, {
        customerName: customerInput.trim() || motor.customerName,
        workOrderNumber: workOrderInput.trim() || motor.workOrderNumber,
        copperWeightKg:
          quote.copperKg > 0 ? Math.round(quote.copperKg * 100) / 100 : motor.copperWeightKg,
        benchTestChecklist: {
          ...existingChecklist,
          workOrderNumber:
            workOrderInput.trim() || existingChecklist.workOrderNumber || motor.workOrderNumber,
          quoteTotalBrl: formatBrl(quote.suggestedFinalBrl),
          warrantyDays: warrantyDaysInput.trim() || '90',
          quoteSummaryNote: buildQuoteLines().join('\n'),
        },
      });
      setSavedQuoteFeedback(true);
      setTimeout(() => setSavedQuoteFeedback(false), 2500);
    } finally {
      setSavingQuote(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Main Quote Card */}
      <section
        aria-label="Orçamento Rápido e Geração de Ordem de Serviço"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-5"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                Gerador de Orçamento e Ordem de Serviço (OS)
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Calcule cobre, mão de obra e peças, gere o orçamento/OS para o cliente e salve direto no registro da Minha Oficina.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 hover:bg-slate-200 dark:hover:bg-zinc-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedQuote ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Orçamento Copiado</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Enviar / Copiar OS</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar</span>
            </button>
          </div>
        </div>

        {/* OS Identification: Cliente, Nº da OS, Prazo de Garantia */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              Cliente / Empresa da OS
            </label>
            <input
              type="text"
              value={customerInput}
              onChange={(e) => setCustomerInput(e.target.value)}
              placeholder="Ex: Metalúrgica União"
              className="w-full min-h-[38px] px-3 text-xs bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              Nº da Ordem de Serviço (OS)
            </label>
            <input
              type="text"
              value={workOrderInput}
              onChange={(e) => setWorkOrderInput(e.target.value)}
              placeholder="Ex: OS-2026-0418"
              className="w-full min-h-[38px] px-3 text-xs font-mono bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
              Prazo de Garantia (dias)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={warrantyDaysInput}
              onChange={(e) => setWarrantyDaysInput(e.target.value)}
              placeholder="90"
              className="w-full min-h-[38px] px-3 text-xs font-mono bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md"
            />
          </div>
        </div>

        {/* 4-Column Financial Readout Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50">
          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Custo do Cobre ({formatPtNumber(quote.copperKg, 2)} kg)
            </span>
            <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {formatBrl(quote.copperTotalBrl)}
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              Tarifa: {formatBrl(quote.copperRateBrl)} / kg
            </span>
          </div>

          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Mão de Obra Técnica
            </span>
            <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {formatBrl(quote.laborBrl)}
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              {motor.powerCv} CV · {motor.poles}P · {motor.leadsCount} pontas
            </span>
          </div>

          <div className="p-3.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
              Isolação + Materiais Extras
            </span>
            <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {formatBrl(quote.materialsAndExtrasBrl)}
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              Verniz/estufa + opcionais marcados
            </span>
          </div>

          <div className="p-3.5 bg-amber-50/50 dark:bg-amber-950/20">
            <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 block">
              Valor Final Sugerido
            </span>
            <span className="text-2xl font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {formatBrl(quote.suggestedFinalBrl)}
            </span>
            <span className="text-[11px] font-mono text-slate-600 dark:text-zinc-400 block mt-0.5">
              Subtotal {formatBrl(quote.directSubtotalBrl)}{' '}
              {marginPercent > 0 ? `+ ${marginPercent}% margem` : '(sem margem)'}
            </span>
          </div>
        </div>

        {/* Step 1: Copper Weight & Current Copper Tariff */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
              1. Peso de Cobre e Tarifa Atual do Fio Esmaltado
            </h4>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                Preencher peso:
              </span>
              {motor.copperWeightKg && (
                <button
                  type="button"
                  onClick={() => setCopperWeightKgString(motor.copperWeightKg!)}
                  className="min-h-[26px] px-2 py-0.5 text-[11px] font-mono font-semibold text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  Ficha ({formatPtNumber(motor.copperWeightKg, 2)} kg)
                </button>
              )}
              <button
                type="button"
                onClick={() => setCopperWeightKgString(netCalculatedKg)}
                className="min-h-[26px] px-2 py-0.5 text-[11px] font-mono font-semibold text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Líquido ({formatPtNumber(netCalculatedKg, 2)} kg)
              </button>
              <button
                type="button"
                onClick={() => setCopperWeightKgString(recommendedStockKg)}
                className="min-h-[26px] px-2 py-0.5 text-[11px] font-mono font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
              >
                Com +6% Estoque ({formatPtNumber(recommendedStockKg, 2)} kg)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor={`quote-cu-kg-${motor.id}`}
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Peso Total de Cobre (kg)
              </label>
              <div className="relative flex items-center">
                <input
                  id={`quote-cu-kg-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={copperWeightInput}
                  onChange={(e) => setCopperWeightInput(e.target.value)}
                  className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
                <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                  kg
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor={`quote-cu-rate-${motor.id}`}
                className="block text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5"
              >
                Tarifa Atual do Cobre (R$ / kg)
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-mono font-bold text-amber-700 dark:text-amber-400 pointer-events-none">
                  R$
                </span>
                <input
                  id={`quote-cu-rate-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={copperRateInput}
                  onChange={(e) => handleCopperRateChange(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm font-mono font-bold tabular-nums bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-zinc-100 border border-amber-400/70 dark:border-amber-500/40 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
                <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                  /kg
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor={`quote-labor-${motor.id}`}
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Taxa de Mão de Obra (R$)
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                  R$
                </span>
                <input
                  id={`quote-labor-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={laborInput}
                  onChange={(e) => setLaborInput(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3.5 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor={`quote-insulation-${motor.id}`}
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Isolação, Verniz e Estufa (R$)
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                  R$
                </span>
                <input
                  id={`quote-insulation-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={insulationInput}
                  onChange={(e) => setInsulationInput(e.target.value)}
                  className="w-full min-h-[42px] pl-9 pr-3.5 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Step 2: Extra Materials & Workshop Services */}
        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-zinc-800">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
            2. Materiais Extras, Peças de Reposição e Margem Operacional
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Bearings toggle + cost */}
            <div
              className={`p-3 rounded-md border flex items-center justify-between gap-2 ${
                includeBearings
                  ? 'border-amber-500/70 bg-amber-50/30 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/40'
              }`}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={includeBearings}
                onClick={() => setIncludeBearings((v) => !v)}
                className="flex items-center gap-2 text-left text-xs font-semibold text-slate-800 dark:text-zinc-100 cursor-pointer"
              >
                {includeBearings ? (
                  <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                )}
                <span>Par de Rolamentos</span>
              </button>
              <div className="relative w-28 shrink-0">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 pointer-events-none">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Valor do par de rolamentos"
                  value={bearingsCostInput}
                  onChange={(e) => {
                    setBearingsCostInput(e.target.value);
                    if (!includeBearings) setIncludeBearings(true);
                  }}
                  className="w-full min-h-[34px] pl-7 pr-2 py-1 text-xs font-mono font-semibold text-right tabular-nums bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded"
                />
              </div>
            </div>

            {/* Capacitor / Centrifugal switch toggle + cost */}
            <div
              className={`p-3 rounded-md border flex items-center justify-between gap-2 ${
                includeCapacitor
                  ? 'border-amber-500/70 bg-amber-50/30 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/40'
              }`}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={includeCapacitor}
                onClick={() => setIncludeCapacitor((v) => !v)}
                className="flex items-center gap-2 text-left text-xs font-semibold text-slate-800 dark:text-zinc-100 cursor-pointer"
              >
                {includeCapacitor ? (
                  <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                )}
                <span>Capacitor / Platinado</span>
              </button>
              <div className="relative w-28 shrink-0">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 pointer-events-none">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Valor de capacitor ou platinado"
                  value={capacitorCostInput}
                  onChange={(e) => {
                    setCapacitorCostInput(e.target.value);
                    if (!includeCapacitor) setIncludeCapacitor(true);
                  }}
                  className="w-full min-h-[34px] pl-7 pr-2 py-1 text-xs font-mono font-semibold text-right tabular-nums bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded"
                />
              </div>
            </div>

            {/* Machining / Endbell / Shaft toggle + cost */}
            <div
              className={`p-3 rounded-md border flex items-center justify-between gap-2 ${
                includeMachining
                  ? 'border-amber-500/70 bg-amber-50/30 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/40'
              }`}
            >
              <button
                type="button"
                role="checkbox"
                aria-checked={includeMachining}
                onClick={() => setIncludeMachining((v) => !v)}
                className="flex items-center gap-2 text-left text-xs font-semibold text-slate-800 dark:text-zinc-100 cursor-pointer"
              >
                {includeMachining ? (
                  <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0" />
                )}
                <span>Usinagem / Tampa / Selo</span>
              </button>
              <div className="relative w-28 shrink-0">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 pointer-events-none">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Valor de usinagem, tampa ou selo mecânico"
                  value={machiningCostInput}
                  onChange={(e) => {
                    setMachiningCostInput(e.target.value);
                    if (!includeMachining) setIncludeMachining(true);
                  }}
                  className="w-full min-h-[34px] pl-7 pr-2 py-1 text-xs font-mono font-semibold text-right tabular-nums bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded"
                />
              </div>
            </div>
          </div>

          {/* Additional Custom Materials + Warranty/Markup Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 items-end">
            <div>
              <label
                htmlFor={`quote-extra-other-${motor.id}`}
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Outros Materiais Extras (Ventoinha, Caixa, Pintura, Frete — R$)
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                  R$
                </span>
                <input
                  id={`quote-extra-other-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={extraMaterialsInput}
                  onChange={(e) => setExtraMaterialsInput(e.target.value)}
                  placeholder="0,00"
                  className="w-full min-h-[42px] pl-9 pr-3.5 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
                Margem Operacional / Garantia / Impostos (%)
              </span>
              <div
                role="group"
                aria-label="Selecionar margem operacional"
                className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
              >
                {[0, 5, 10, 15, 20].map((pct) => {
                  const active = marginPercent === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMarginPercent(pct)}
                      className={`min-h-[34px] px-2 py-1 text-xs font-mono font-bold rounded cursor-pointer transition-colors ${
                        active
                          ? 'bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-400 shadow-xs'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      +{pct}%
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Breakdown + Save Quote/OS to Minha Oficina */}
        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-zinc-400 font-mono tabular-nums space-y-0.5">
            <span className="block">
              Composição: Cobre ({formatBrl(quote.copperTotalBrl)}) + Mão de Obra (
              {formatBrl(quote.laborBrl)}) + Materiais (
              {formatBrl(quote.materialsAndExtrasBrl)})
              {marginPercent > 0
                ? ` + Margem ${marginPercent}% (${formatBrl(quote.marginBrl)})`
                : ''}
            </span>
            <span className="font-bold text-slate-900 dark:text-zinc-100 block">
              Índice por Potência: {formatBrl(quote.pricePerCvBrl)} / CV
            </span>
          </div>

          {onSaveWorkshopLog && (
            <button
              type="button"
              disabled={savingQuote}
              onClick={handleSaveQuoteToWorkshop}
              className="min-h-[44px] px-5 py-2.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 shadow-xs transition-colors"
            >
              {savingQuote ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : savedQuoteFeedback ? (
                <Check className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {savedQuoteFeedback
                  ? 'Orçamento / OS Salvo na Oficina!'
                  : 'Salvar Orçamento / OS na Minha Oficina'}
              </span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
};

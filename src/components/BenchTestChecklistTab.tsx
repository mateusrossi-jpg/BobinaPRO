import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  DollarSign,
  FileText,
  HardDrive,
  Loader2,
  Printer,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import type {
  BenchTestChecklist,
  MechanicalConditionStatus,
  MotorSpec,
  TestOverallStatus,
} from '../types/motor';
import { getMeggerReference } from '../lib/meggerReference';
import { formatPtNumber } from '../lib/wireGauge';

interface BenchTestChecklistTabProps {
  motor: MotorSpec;
  onSaveChecklist: (motor: MotorSpec, checklist: BenchTestChecklist) => Promise<void>;
  onOpenQuoteTab?: () => void;
}

const PHYSICAL_CHECK_ITEMS: Array<{
  key: keyof Pick<
    BenchTestChecklist,
    | 'coreCleanedAndTested'
    | 'slotInsulationVerified'
    | 'leadsAndJumpersVerified'
    | 'surgeTestApproved'
    | 'varnishAndBakeCompleted'
    | 'bearingsAndMechanicalOk'
  >;
  label: string;
  detail: string;
}> = [
  {
    key: 'coreCleanedAndTested',
    label: 'Núcleo estator limpo e inspecionado',
    detail: 'Ranhuras sem rebarbas e sem curto entre chapas magnéticas',
  },
  {
    key: 'slotInsulationVerified',
    label: 'Isolação de ranhura e entre fases conferida',
    detail: 'Filme poliéster/Nomex, calços de fechamento e separadores de cabeças',
  },
  {
    key: 'leadsAndJumpersVerified',
    label: 'Fechamento interno e numeração das pontas',
    detail: 'Soldas isoladas com espaguete térmico e cabos marcados (ABNT/IEC)',
  },
  {
    key: 'surgeTestApproved',
    label: 'Comparação entre fases / Surge Test sem curto',
    detail: 'Ondas simétricas sem indício de curto entre espiras ou inversão polar',
  },
  {
    key: 'varnishAndBakeCompleted',
    label: 'Impregnação com verniz e cura em estufa',
    detail: 'Polimerização completa e limpeza do encaixe das tampas/estator',
  },
  {
    key: 'bearingsAndMechanicalOk',
    label: 'Rolamentos, mancais e giro livre do rotor',
    detail: 'Folga radial/axial conferida e eixo girando livremente sem atrito',
  },
];

function parsePtFloat(value?: string): number | null {
  if (!value) return null;
  const cleaned = value.trim().replace(',', '.').replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function getDefaultTestVoltage(motor: MotorSpec): string {
  const ref = getMeggerReference(motor);
  if (ref.testVoltageVdc.includes('1000')) return '1000 V CC';
  if (ref.testVoltageVdc.includes('2500')) return '2500 V CC';
  return '500 V CC';
}

function getDefaultSupplyVoltage(motor: MotorSpec): string {
  const nums = motor.voltage.match(/\d{3,4}/g);
  if (nums && nums.length > 0) return nums[0];
  return motor.phaseType === 'monofasico' ? '220' : '220';
}

function parseFirstNominalCurrent(currentA?: string): number | null {
  if (!currentA) return null;
  const match = currentA.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const val = Number(match[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function buildInitialChecklist(motor: MotorSpec): BenchTestChecklist {
  const existing = motor.benchTestChecklist;
  return {
    coreCleanedAndTested: existing?.coreCleanedAndTested ?? false,
    slotInsulationVerified: existing?.slotInsulationVerified ?? false,
    leadsAndJumpersVerified: existing?.leadsAndJumpersVerified ?? false,
    surgeTestApproved: existing?.surgeTestApproved ?? false,
    varnishAndBakeCompleted: existing?.varnishAndBakeCompleted ?? false,
    bearingsAndMechanicalOk: existing?.bearingsAndMechanicalOk ?? false,
    meggerTestVoltageV: existing?.meggerTestVoltageV || getDefaultTestVoltage(motor),
    meggerPhaseToGroundMohm: existing?.meggerPhaseToGroundMohm || '',
    meggerBetweenPhasesMohm: existing?.meggerBetweenPhasesMohm || '',
    meggerTempC: existing?.meggerTempC || '25',
    ohmPhaseU: existing?.ohmPhaseU || '',
    ohmPhaseV: existing?.ohmPhaseV || '',
    ohmPhaseW: existing?.ohmPhaseW || '',
    noLoadVoltageV: existing?.noLoadVoltageV || getDefaultSupplyVoltage(motor),
    noLoadCurrentU: existing?.noLoadCurrentU || '',
    noLoadCurrentV: existing?.noLoadCurrentV || '',
    noLoadCurrentW: existing?.noLoadCurrentW || '',
    noLoadRpm: existing?.noLoadRpm || '',
    bearingTempC: existing?.bearingTempC || '',
    noLoadVibrationTemp: existing?.noLoadVibrationTemp || 'normal',
    technicianName: existing?.technicianName || '',
    workOrderNumber: existing?.workOrderNumber || motor.workOrderNumber || '',
    overallStatus: existing?.overallStatus || 'pendente',
    observations: existing?.observations || '',
    testedAt: existing?.testedAt,
    quoteTotalBrl: existing?.quoteTotalBrl || '',
    warrantyDays: existing?.warrantyDays || '90',
    quoteSummaryNote: existing?.quoteSummaryNote || '',
  };
}

export const BenchTestChecklistTab: React.FC<BenchTestChecklistTabProps> = ({
  motor,
  onSaveChecklist,
  onOpenQuoteTab,
}) => {
  const [form, setForm] = useState<BenchTestChecklist>(() => buildInitialChecklist(motor));
  const [saving, setSaving] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setForm(buildInitialChecklist(motor));
  }, [motor.id, motor.updatedAt]);

  const meggerRef = useMemo(() => getMeggerReference(motor), [motor]);

  const completedPhysicalCount = useMemo(() => {
    return PHYSICAL_CHECK_ITEMS.filter((item) => Boolean(form[item.key])).length;
  }, [form]);

  // 1. Megger Evaluation & IEEE 43 Temperature Correction to 40°C
  const meggerAnalysis = useMemo(() => {
    const groundMohm = parsePtFloat(form.meggerPhaseToGroundMohm);
    const phasesMohm = parsePtFloat(form.meggerBetweenPhasesMohm);
    const parsedTemp = Number(
      (form.meggerTempC || '25').trim().replace(',', '.')
    );
    const tempC =
      Number.isFinite(parsedTemp) && parsedTemp >= -10 && parsedTemp <= 120
        ? parsedTemp
        : 25;

    // IEEE Std 43 temperature correction factor to 40°C base: Kt = 0.5^((40 - T) / 10)
    const ktFactor = Math.pow(0.5, (40 - tempC) / 10);
    const groundCorrected40C =
      groundMohm !== null ? groundMohm * ktFactor : null;
    const phasesCorrected40C =
      phasesMohm !== null ? phasesMohm * ktFactor : null;

    // Preview simulation when checklist fields are still empty (uses 200 MΩ default reading)
    const previewMeasuredMohm = groundMohm ?? phasesMohm ?? 200;
    const previewCorrected40CMohm = previewMeasuredMohm * ktFactor;

    if (groundMohm === null && phasesMohm === null) {
      return {
        status: 'pending' as const,
        tempC,
        ktFactor,
        groundMohm: null,
        phasesMohm: null,
        groundCorrected40C: null,
        phasesCorrected40C: null,
        previewMeasuredMohm,
        previewCorrected40CMohm,
        label: 'Aguardando leitura',
        detail: `Mínimo exigido a 40 °C (IEEE 43): ${meggerRef.minimumAcceptableMohm} · Ideal pós-estufa: ${meggerRef.idealRewoundMohm}`,
      };
    }

    const worstMeasuredMohm =
      groundMohm !== null && phasesMohm !== null
        ? Math.min(groundMohm, phasesMohm)
        : groundMohm ?? phasesMohm ?? 0;
    const worstCorrected40C = worstMeasuredMohm * ktFactor;

    if (worstCorrected40C < 5) {
      return {
        status: 'fail' as const,
        tempC,
        ktFactor,
        groundMohm,
        phasesMohm,
        groundCorrected40C,
        phasesCorrected40C,
        previewMeasuredMohm: worstMeasuredMohm,
        previewCorrected40CMohm: worstCorrected40C,
        label: `Reprovado (${formatPtNumber(worstCorrected40C, 1)} MΩ @ 40°C)`,
        detail: `Isolamento corrigido para 40 °C crítico (${formatPtNumber(
          worstCorrected40C,
          1
        )} MΩ < 5 MΩ). Não energizar: verificar contato à massa ou umidade.`,
      };
    }
    if (worstCorrected40C < 50) {
      return {
        status: 'warn' as const,
        tempC,
        ktFactor,
        groundMohm,
        phasesMohm,
        groundCorrected40C,
        phasesCorrected40C,
        previewMeasuredMohm: worstMeasuredMohm,
        previewCorrected40CMohm: worstCorrected40C,
        label: `Atenção (${formatPtNumber(worstCorrected40C, 1)} MΩ @ 40°C)`,
        detail: `Corrigido para 40 °C: ${formatPtNumber(
          worstCorrected40C,
          1
        )} MΩ (abaixo de 50 MΩ para estator recém-rebobinado). Recomenda-se secagem adicional em estufa.`,
      };
    }
    return {
      status: 'pass' as const,
      tempC,
      ktFactor,
      groundMohm,
      phasesMohm,
      groundCorrected40C,
      phasesCorrected40C,
      previewMeasuredMohm: worstMeasuredMohm,
      previewCorrected40CMohm: worstCorrected40C,
      label: `Aprovado (${formatPtNumber(worstCorrected40C, 0)} MΩ @ 40°C)`,
      detail: `Resistência corrigida a 40 °C íntegra (${formatPtNumber(
        worstCorrected40C,
        1
      )} MΩ · Kt = ${formatPtNumber(ktFactor, 3)}×) para fechamento e ensaio em vazio.`,
    };
  }, [
    form.meggerPhaseToGroundMohm,
    form.meggerBetweenPhasesMohm,
    form.meggerTempC,
    meggerRef,
  ]);

  // 2. Ohmic Resistance Balance Evaluation
  const ohmicAnalysis = useMemo(() => {
    const rU = parsePtFloat(form.ohmPhaseU);
    const rV = parsePtFloat(form.ohmPhaseV);
    const rW = parsePtFloat(form.ohmPhaseW);

    if (motor.phaseType === 'monofasico') {
      if (rU === null && rV === null) {
        return {
          status: 'pending' as const,
          summaryValue: '—',
          label: 'Aguardando leitura (Ω)',
          detail: 'Registre a resistência ôhmica da bobina principal e da bobina auxiliar.',
        };
      }
      return {
        status: 'pass' as const,
        summaryValue: `${rU !== null ? `${formatPtNumber(rU, 2)} Ω` : '—'} / ${
          rV !== null ? `${formatPtNumber(rV, 2)} Ω` : '—'
        }`,
        label: 'Leituras registradas',
        detail:
          rU !== null && rV !== null && rV < rU
            ? 'Atenção: resistência da auxiliar menor que a principal (verificar se os cabos principal/auxiliar não foram invertidos).'
            : 'Bobina principal e auxiliar medidas.',
      };
    }

    const values = [rU, rV, rW].filter((v): v is number => v !== null && v > 0);
    if (values.length < 3) {
      return {
        status: 'pending' as const,
        summaryValue: '—',
        label: 'Informe as 3 fases',
        detail: 'Preencha U, V e W para calcular automaticamente o desequilíbrio ôhmico (%).',
      };
    }

    const avg = (values[0] + values[1] + values[2]) / 3;
    const maxDev = Math.max(...values.map((v) => Math.abs(v - avg)));
    const imbalancePct = (maxDev / avg) * 100;

    if (imbalancePct <= 2.0) {
      return {
        status: 'pass' as const,
        summaryValue: `${formatPtNumber(avg, 2)} Ω (${formatPtNumber(imbalancePct, 1)}%)`,
        label: `Equilibrado (${formatPtNumber(imbalancePct, 2)}%)`,
        detail: `Média ${formatPtNumber(avg, 3)} Ω · Desvio dentro do limite de bancada (≤ 2,0%).`,
      };
    }
    if (imbalancePct <= 3.5) {
      return {
        status: 'warn' as const,
        summaryValue: `${formatPtNumber(avg, 2)} Ω (${formatPtNumber(imbalancePct, 1)}%)`,
        label: `Atenção (${formatPtNumber(imbalancePct, 2)}%)`,
        detail: `Média ${formatPtNumber(avg, 3)} Ω · Desequilíbrio entre 2,0% e 3,5%. Revisar qualidade das soldas e conexões.`,
      };
    }
    return {
      status: 'fail' as const,
      summaryValue: `${formatPtNumber(avg, 2)} Ω (${formatPtNumber(imbalancePct, 1)}%)`,
      label: `Desequilíbrio Alto (${formatPtNumber(imbalancePct, 2)}%)`,
      detail: `Média ${formatPtNumber(avg, 3)} Ω · Acima de 3,5%. Verificar erro de contagem de espiras ou mau contato em emenda.`,
    };
  }, [form.ohmPhaseU, form.ohmPhaseV, form.ohmPhaseW, motor.phaseType]);

  // 3. No-Load Running Test Evaluation
  const noLoadAnalysis = useMemo(() => {
    const iU = parsePtFloat(form.noLoadCurrentU);
    const iV = parsePtFloat(form.noLoadCurrentV);
    const iW = parsePtFloat(form.noLoadCurrentW);
    const nominalIn = parseFirstNominalCurrent(motor.currentA);

    if (motor.phaseType === 'monofasico') {
      if (iU === null || iU <= 0) {
        return {
          status: 'pending' as const,
          summaryValue: '—',
          label: 'Aguardando teste em vazio',
          detail: motor.currentA
            ? `Corrente nominal de placa: ${motor.currentA}`
            : 'Meça a corrente em vazio com o motor estabilizado.',
        };
      }
      const pctNominal = nominalIn ? (iU / nominalIn) * 100 : null;
      return {
        status:
          form.noLoadVibrationTemp === 'reprovado'
            ? ('fail' as const)
            : pctNominal && pctNominal > 75
            ? ('warn' as const)
            : ('pass' as const),
        summaryValue: `${formatPtNumber(iU, 2)} A`,
        label: pctNominal
          ? `${formatPtNumber(iU, 2)} A (${formatPtNumber(pctNominal, 0)}% de In)`
          : `${formatPtNumber(iU, 2)} A`,
        detail:
          pctNominal && pctNominal > 75
            ? 'Corrente em vazio elevada (> 75% da nominal). Verificar chave centrífuga, capacitor ou ligação.'
            : 'Corrente em vazio compatível para motor monofásico.',
      };
    }

    const currents = [iU, iV, iW].filter((v): v is number => v !== null && v > 0);
    if (currents.length === 0) {
      return {
        status: 'pending' as const,
        summaryValue: '—',
        label: 'Aguardando teste em vazio',
        detail: motor.currentA
          ? `Corrente nominal de placa: ${motor.currentA}`
          : 'Meça as correntes L1, L2 e L3 em vazio.',
      };
    }

    const avgI = currents.reduce((a, b) => a + b, 0) / currents.length;
    const maxIDev =
      currents.length === 3
        ? (Math.max(...currents.map((c) => Math.abs(c - avgI))) / avgI) * 100
        : 0;
    const pctNominal = nominalIn ? (avgI / nominalIn) * 100 : null;

    if (
      form.noLoadVibrationTemp === 'reprovado' ||
      maxIDev > 10 ||
      (pctNominal !== null && pctNominal > 70)
    ) {
      return {
        status: 'fail' as const,
        summaryValue: `${formatPtNumber(avgI, 2)} A`,
        label:
          maxIDev > 10
            ? `Desequilíbrio ${formatPtNumber(maxIDev, 1)}%`
            : `${formatPtNumber(avgI, 2)} A (Alerta)`,
        detail:
          maxIDev > 10
            ? `Média ${formatPtNumber(avgI, 2)} A · Desequilíbrio entre fases acima de 10%. Conferir fechamento dos grupos.`
            : `Média ${formatPtNumber(avgI, 2)} A (${pctNominal ? `${formatPtNumber(pctNominal, 0)}% de In` : ''}). Verificar saturação ou condição mecânica.`,
      };
    }

    if (form.noLoadVibrationTemp === 'atencao' || maxIDev > 5) {
      return {
        status: 'warn' as const,
        summaryValue: `${formatPtNumber(avgI, 2)} A`,
        label: `${formatPtNumber(avgI, 2)} A (Desvio ${formatPtNumber(maxIDev, 1)}%)`,
        detail: `Corrente média ${formatPtNumber(avgI, 2)} A${
          pctNominal ? ` (${formatPtNumber(pctNominal, 0)}% de In)` : ''
        }. Pequeno desvio entre fases ou atenção mecânica.`,
      };
    }

    return {
      status: 'pass' as const,
      summaryValue: `${formatPtNumber(avgI, 2)} A`,
      label: `${formatPtNumber(avgI, 2)} A${
        pctNominal ? ` (${formatPtNumber(pctNominal, 0)}% de In)` : ''
      }`,
      detail: `Fases balanceadas (desvio ${formatPtNumber(maxIDev, 1)}%) e funcionamento estável.`,
    };
  }, [
    form.noLoadCurrentU,
    form.noLoadCurrentV,
    form.noLoadCurrentW,
    form.noLoadVibrationTemp,
    motor.currentA,
    motor.phaseType,
  ]);

  const handleToggleAllPhysical = (checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      coreCleanedAndTested: checked,
      slotInsulationVerified: checked,
      leadsAndJumpersVerified: checked,
      surgeTestApproved: checked,
      varnishAndBakeCompleted: checked,
      bearingsAndMechanicalOk: checked,
    }));
  };

  const handleReset = () => {
    setForm(buildInitialChecklist({ ...motor, benchTestChecklist: undefined }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveChecklist(motor, form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {/* Top Overview & Status Card */}
      <section
        aria-label="Resumo dos Ensaios Pós-Rebobinamento"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Checklist de Testes Pós-Rebobinamento (Controle de Qualidade)
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Registre as leituras de Megômetro, equilíbrio ôhmico e corrente em vazio para liberar o motor e arquivar na ficha da oficina.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {form.testedAt && (
              <span className="text-xs font-mono text-slate-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                Salvo em {new Date(form.testedAt).toLocaleDateString('pt-BR')} às{' '}
                {new Date(form.testedAt).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[36px] px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-zinc-300 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Limpar Campos</span>
            </button>
          </div>
        </div>

        {/* 4-Column Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40">
          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Inspeção Física / Estufa
            </span>
            <span className="text-sm font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {completedPhysicalCount} / {PHYSICAL_CHECK_ITEMS.length} etapas
            </span>
          </div>

          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Megômetro (Isolamento)
            </span>
            <span
              className={`text-sm font-mono font-bold tabular-nums ${
                meggerAnalysis.status === 'pass'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : meggerAnalysis.status === 'warn'
                  ? 'text-amber-700 dark:text-amber-400'
                  : meggerAnalysis.status === 'fail'
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {meggerAnalysis.label}
            </span>
          </div>

          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Resistência Ôhmica
            </span>
            <span
              className={`text-sm font-mono font-bold tabular-nums ${
                ohmicAnalysis.status === 'pass'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : ohmicAnalysis.status === 'warn'
                  ? 'text-amber-700 dark:text-amber-400'
                  : ohmicAnalysis.status === 'fail'
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {ohmicAnalysis.summaryValue}
            </span>
          </div>

          <div className="px-3.5 py-2.5">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Teste em Vazio (I₀)
            </span>
            <span
              className={`text-sm font-mono font-bold tabular-nums ${
                noLoadAnalysis.status === 'pass'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : noLoadAnalysis.status === 'warn'
                  ? 'text-amber-700 dark:text-amber-400'
                  : noLoadAnalysis.status === 'fail'
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-600 dark:text-zinc-400'
              }`}
            >
              {noLoadAnalysis.label}
            </span>
          </div>
        </div>
      </section>

      {/* Section 1: Physical & Winding Preparation Checklist */}
      <section
        aria-label="Inspeção Visual e Etapas de Bancada"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-zinc-800">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Etapa 1 — Conferência Construtiva, Isolação e Impregnação
            </h4>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Itens obrigatórios de verificação antes de energizar o motor na bancada.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleAllPhysical(true)}
              className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 cursor-pointer"
            >
              Marcar Todas
            </button>
            <button
              type="button"
              onClick={() => handleToggleAllPhysical(false)}
              className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-zinc-400 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md hover:bg-slate-50 dark:hover:bg-zinc-700 cursor-pointer"
            >
              Desmarcar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {PHYSICAL_CHECK_ITEMS.map((item) => {
            const checked = Boolean(form[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    [item.key]: !prev[item.key],
                  }))
                }
                className={`w-full text-left p-3 rounded-md border transition-colors flex items-start gap-3 cursor-pointer ${
                  checked
                    ? 'border-amber-600/70 bg-amber-50/40 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/40 hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                }`}
              >
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 dark:text-zinc-500 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-900 dark:text-zinc-100">
                    {item.label}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                    {item.detail}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Megger Insulation Test */}
      <section
        aria-label="Medição de Isolamento com Megômetro"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
      >
        <div className="pb-2.5 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Etapa 2 — Medição de Isolamento com Megômetro (IEEE 43 / NBR 17094)
            </h4>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Aplicar tensão CC por 1 minuto entre massa e bobinas e entre fases distintas.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-zinc-300 tabular-nums shrink-0">
            Ref. mínima: {meggerRef.minimumAcceptableMohm}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
              Tensão de Ensaio Aplicada
            </span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md">
              {['500 V CC', '1000 V CC', '2500 V CC'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, meggerTestVoltageV: v }))}
                  className={`min-h-[36px] px-2 py-1 text-[11px] font-mono font-semibold rounded-sm whitespace-nowrap transition-colors cursor-pointer ${
                    form.meggerTestVoltageV === v
                      ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {v.replace(' CC', '')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor={`megger-ground-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Massa × Enrolamento (MΩ)
            </label>
            <div className="relative flex items-center">
              <input
                id={`megger-ground-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.meggerPhaseToGroundMohm || ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, meggerPhaseToGroundMohm: e.target.value }))
                }
                placeholder="Ex: 500"
                className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                MΩ
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`megger-phases-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              {motor.phaseType === 'monofasico'
                ? 'Principal × Auxiliar (MΩ)'
                : 'Entre Fases U×V×W (MΩ)'}
            </label>
            <div className="relative flex items-center">
              <input
                id={`megger-phases-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.meggerBetweenPhasesMohm || ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, meggerBetweenPhasesMohm: e.target.value }))
                }
                placeholder="Ex: 550"
                className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                MΩ
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`megger-temp-${motor.id}`}
              className="block text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5"
            >
              Temp. Ambiente / Estator no Teste (°C)
            </label>
            <div className="relative flex items-center">
              <input
                id={`megger-temp-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.meggerTempC || ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, meggerTempC: e.target.value }))
                }
                placeholder="25"
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-bold tabular-nums bg-amber-50/40 dark:bg-amber-950/20 text-slate-900 dark:text-zinc-100 border border-amber-400/70 dark:border-amber-500/40 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono font-bold text-amber-700 dark:text-amber-400 pointer-events-none">
                °C
              </span>
            </div>
          </div>
        </div>

        {/* Dedicated IEEE Std 43 Temperature Correction to 40°C Tool */}
        <div className="bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 rounded-lg p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                Calculadora de Resistência de Isolamento Corrigida para 40 °C (IEEE Std 43)
              </h5>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Normaliza a leitura real do megômetro (<span className="font-mono">Rt</span>) medida na temperatura ambiente (<span className="font-mono">T</span>) para a base de referência de 40 °C: <span className="font-mono">R40°C = Rt × 0,5^((40 − T)/10)</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 mr-1">
                Temp. rápida:
              </span>
              {[15, 20, 25, 30, 40, 50, 60].map((tPreset) => {
                const active = Math.round(meggerAnalysis.tempC) === tPreset;
                return (
                  <button
                    key={tPreset}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        meggerTempC: String(tPreset),
                      }))
                    }
                    className={`min-h-[26px] px-2 py-0.5 text-[11px] font-mono font-semibold rounded border cursor-pointer transition-colors ${
                      active
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {tPreset}°C
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="p-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Fator Térmico (Kt @ {formatPtNumber(meggerAnalysis.tempC, 0)} °C)
              </span>
              <span className="text-lg font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                {formatPtNumber(meggerAnalysis.ktFactor, 3)}×
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
                0,5^((40 − {formatPtNumber(meggerAnalysis.tempC, 0)}) ÷ 10)
              </span>
            </div>

            <div className="p-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Massa Corrigida (R40°C)
              </span>
              <span
                className={`text-lg font-mono font-bold tabular-nums ${
                  meggerAnalysis.groundCorrected40C !== null
                    ? meggerAnalysis.groundCorrected40C >= 50
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : meggerAnalysis.groundCorrected40C >= 5
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-900 dark:text-zinc-100'
                }`}
              >
                {meggerAnalysis.groundCorrected40C !== null
                  ? `${formatPtNumber(meggerAnalysis.groundCorrected40C, 1)} MΩ`
                  : `${formatPtNumber(meggerAnalysis.previewCorrected40CMohm, 1)} MΩ*`}
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
                {meggerAnalysis.groundMohm !== null
                  ? `Leitura real: ${formatPtNumber(meggerAnalysis.groundMohm, 1)} MΩ`
                  : `*Simulação p/ 200 MΩ @ ${formatPtNumber(meggerAnalysis.tempC, 0)}°C`}
              </span>
            </div>

            <div className="p-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Entre Fases Corrigida (R40°C)
              </span>
              <span
                className={`text-lg font-mono font-bold tabular-nums ${
                  meggerAnalysis.phasesCorrected40C !== null
                    ? meggerAnalysis.phasesCorrected40C >= 50
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : meggerAnalysis.phasesCorrected40C >= 5
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                {meggerAnalysis.phasesCorrected40C !== null
                  ? `${formatPtNumber(meggerAnalysis.phasesCorrected40C, 1)} MΩ`
                  : '—'}
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
                {meggerAnalysis.phasesMohm !== null
                  ? `Leitura real: ${formatPtNumber(meggerAnalysis.phasesMohm, 1)} MΩ`
                  : 'Preencha Entre Fases acima'}
              </span>
            </div>

            <div className="p-3">
              <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
                Referência IEEE 43 (@ 40 °C)
              </span>
              <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                ≥ 5,0 MΩ
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
                Novo pós-estufa: ≥ 100 MΩ
              </span>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-zinc-300">{meggerAnalysis.detail}</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              meggerAnalysis.status === 'pass'
                ? 'text-emerald-700 dark:text-emerald-400'
                : meggerAnalysis.status === 'warn'
                ? 'text-amber-700 dark:text-amber-400'
                : meggerAnalysis.status === 'fail'
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            {meggerAnalysis.label}
          </span>
        </div>
      </section>

      {/* Section 3: Ohmic Resistance of Phases */}
      <section
        aria-label="Resistência Ôhmica das Fases"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
      >
        <div className="pb-2.5 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Etapa 3 — Resistência Ôhmica das Fases (Equilíbrio de Bobinagem)
            </h4>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {motor.phaseType === 'monofasico'
                ? 'Meça a resistência ôhmica da bobina de trabalho (principal), da auxiliar e a capacitância do capacitor.'
                : 'Meça a resistência entre os terminais de cada fase com multímetro de precisão ou ponte Kelvin (desequilíbrio máximo ideal ≤ 2%).'}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-zinc-300 tabular-nums shrink-0">
            Fio: {motor.wireAwg} · {motor.turnsPerCoil} esp.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor={`ohm-u-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              {motor.phaseType === 'monofasico'
                ? 'Bobina Principal / 1–2 (Ω)'
                : 'Fase U / Pontas 1–4 (Ω)'}
            </label>
            <div className="relative flex items-center">
              <input
                id={`ohm-u-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.ohmPhaseU || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, ohmPhaseU: e.target.value }))}
                placeholder="Ex: 2,45"
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                Ω
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`ohm-v-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              {motor.phaseType === 'monofasico'
                ? 'Bobina Auxiliar / 5–6 (Ω)'
                : 'Fase V / Pontas 2–5 (Ω)'}
            </label>
            <div className="relative flex items-center">
              <input
                id={`ohm-v-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.ohmPhaseV || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, ohmPhaseV: e.target.value }))}
                placeholder={motor.phaseType === 'monofasico' ? 'Ex: 5,80' : 'Ex: 2,46'}
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                Ω
              </span>
            </div>
          </div>

          <div>
            <label
              htmlFor={`ohm-w-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              {motor.phaseType === 'monofasico'
                ? `Capacitor Medido (${motor.capacitorSpec || 'µF'})`
                : 'Fase W / Pontas 3–6 (Ω)'}
            </label>
            <div className="relative flex items-center">
              <input
                id={`ohm-w-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.ohmPhaseW || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, ohmPhaseW: e.target.value }))}
                placeholder={motor.phaseType === 'monofasico' ? 'Ex: 40 µF' : 'Ex: 2,44'}
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                {motor.phaseType === 'monofasico' ? 'µF' : 'Ω'}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-zinc-300">{ohmicAnalysis.detail}</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              ohmicAnalysis.status === 'pass'
                ? 'text-emerald-700 dark:text-emerald-400'
                : ohmicAnalysis.status === 'warn'
                ? 'text-amber-700 dark:text-amber-400'
                : ohmicAnalysis.status === 'fail'
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            {ohmicAnalysis.label}
          </span>
        </div>
      </section>

      {/* Section 4: No-Load Running Test */}
      <section
        aria-label="Teste de Funcionamento em Vazio"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
      >
        <div className="pb-2.5 border-b border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Etapa 4 — Teste de Funcionamento em Vazio (Bancada Energizada)
            </h4>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Meça a corrente em vazio sem carga acoplada ao eixo, a rotação com tacômetro e o comportamento mecânico.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-zinc-300 tabular-nums shrink-0">
            Placa: {motor.voltage} · {motor.currentA || 'In n/d'} · {motor.rpm} RPM
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
          <div>
            <label
              htmlFor={`noload-v-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Tensão de Teste (V)
            </label>
            <input
              id={`noload-v-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={form.noLoadVoltageV || ''}
              onChange={(e) => setForm((prev) => ({ ...prev, noLoadVoltageV: e.target.value }))}
              placeholder="220"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          <div>
            <label
              htmlFor={`noload-iu-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              {motor.phaseType === 'monofasico' ? 'Corrente I₀ (A)' : 'Corrente L1 / U (A)'}
            </label>
            <input
              id={`noload-iu-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={form.noLoadCurrentU || ''}
              onChange={(e) => setForm((prev) => ({ ...prev, noLoadCurrentU: e.target.value }))}
              placeholder="Ex: 3,2"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          {motor.phaseType === 'trifasico' ? (
            <>
              <div>
                <label
                  htmlFor={`noload-iv-${motor.id}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
                >
                  Corrente L2 / V (A)
                </label>
                <input
                  id={`noload-iv-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={form.noLoadCurrentV || ''}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, noLoadCurrentV: e.target.value }))
                  }
                  placeholder="Ex: 3,1"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>

              <div>
                <label
                  htmlFor={`noload-iw-${motor.id}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
                >
                  Corrente L3 / W (A)
                </label>
                <input
                  id={`noload-iw-${motor.id}`}
                  type="text"
                  inputMode="decimal"
                  value={form.noLoadCurrentW || ''}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, noLoadCurrentW: e.target.value }))
                  }
                  placeholder="Ex: 3,2"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
                />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <label
                htmlFor={`noload-iv-${motor.id}`}
                className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
              >
                Pico de Partida / Centrífugo (A, opcional)
              </label>
              <input
                id={`noload-iv-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.noLoadCurrentV || ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, noLoadCurrentV: e.target.value }))
                }
                placeholder="Ex: 24,0 A (abriu centrífugo em 1s)"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
            </div>
          )}

          <div>
            <label
              htmlFor={`noload-rpm-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Rotação em Vazio (RPM)
            </label>
            <input
              id={`noload-rpm-${motor.id}`}
              type="text"
              inputMode="numeric"
              value={form.noLoadRpm || ''}
              onChange={(e) => setForm((prev) => ({ ...prev, noLoadRpm: e.target.value }))}
              placeholder={String(Math.round((120 * motor.frequencyHz) / motor.poles - 5))}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>
        </div>

        {/* Bearing / Frame Temperature & Vibration Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-1 items-end">
          <div className="md:col-span-4">
            <label
              htmlFor={`bearing-temp-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Temperatura nos Mancais / Carcaça (°C)
            </label>
            <div className="relative flex items-center">
              <input
                id={`bearing-temp-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={form.bearingTempC || ''}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bearingTempC: e.target.value }))
                }
                placeholder="Ex: 48"
                className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-3 text-xs font-mono text-slate-500 dark:text-zinc-400 pointer-events-none">
                °C
              </span>
            </div>
          </div>

          <div className="md:col-span-8">
            <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5">
              Vibração, Ruído e Estabilidade Mecânica em Vazio
            </span>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-zinc-800 rounded-md">
              {(
                [
                  { id: 'normal', label: 'Normal (Estável)' },
                  { id: 'atencao', label: 'Com Ressalvas / Ruído' },
                  { id: 'reprovado', label: 'Reprovado (Vibração)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      noLoadVibrationTemp: opt.id as MechanicalConditionStatus,
                    }))
                  }
                  className={`min-h-[38px] px-2.5 py-1 text-xs font-semibold rounded-sm whitespace-nowrap transition-colors cursor-pointer ${
                    form.noLoadVibrationTemp === opt.id
                      ? 'bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-zinc-300">{noLoadAnalysis.detail}</span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              noLoadAnalysis.status === 'pass'
                ? 'text-emerald-700 dark:text-emerald-400'
                : noLoadAnalysis.status === 'warn'
                ? 'text-amber-700 dark:text-amber-400'
                : noLoadAnalysis.status === 'fail'
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-slate-500 dark:text-zinc-400'
            }`}
          >
            {noLoadAnalysis.label}
          </span>
        </div>
      </section>

      {/* Section 5: Final Result, Simple Report Generator, Quote/OS Link & Local Save */}
      <section
        aria-label="Resultado Final, Laudo Simples e Gravação na Minha Oficina"
        className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-zinc-800">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Etapa 5 — Resultado Final, Geração de Laudo Simples e Salvar na Minha Oficina
            </h4>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Defina o resultado dos ensaios, gere o laudo técnico simples para o cliente e salve tudo na Minha Oficina.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const hasFail =
                meggerAnalysis.status === 'fail' ||
                ohmicAnalysis.status === 'fail' ||
                noLoadAnalysis.status === 'fail' ||
                form.noLoadVibrationTemp === 'reprovado';
              const hasWarn =
                meggerAnalysis.status === 'warn' ||
                ohmicAnalysis.status === 'warn' ||
                noLoadAnalysis.status === 'warn' ||
                form.noLoadVibrationTemp === 'atencao' ||
                !form.surgeTestApproved;
              const suggested: TestOverallStatus = hasFail
                ? 'reprovado'
                : hasWarn
                ? 'ressalvas'
                : 'aprovado';
              setForm((prev) => ({ ...prev, overallStatus: suggested }));
            }}
            className="min-h-[34px] px-3 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Avaliar Resultado pelos Testes</span>
          </button>
        </div>

        {/* High-Contrast Result Selector: Aprovado / Com Ressalvas / Reprovado */}
        <div className="space-y-1.5">
          <span className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">
            Resultado Final da Bancada
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, overallStatus: 'aprovado' }))}
              className={`min-h-[54px] p-3 rounded-xl border-2 text-left flex items-center gap-3 cursor-pointer transition-colors ${
                form.overallStatus === 'aprovado'
                  ? 'border-emerald-600 bg-emerald-50/90 dark:bg-emerald-950/40 dark:border-emerald-500 text-emerald-950 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/50 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <CheckCircle2
                className={`w-5 h-5 shrink-0 ${
                  form.overallStatus === 'aprovado'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400'
                }`}
              />
              <div>
                <span className="block text-xs font-extrabold uppercase">Aprovado</span>
                <span className="block text-[11px] opacity-85">
                  Liberado para entrega (Status: Finalizado)
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, overallStatus: 'ressalvas' }))}
              className={`min-h-[54px] p-3 rounded-xl border-2 text-left flex items-center gap-3 cursor-pointer transition-colors ${
                form.overallStatus === 'ressalvas'
                  ? 'border-amber-600 bg-amber-50/90 dark:bg-amber-950/40 dark:border-amber-500 text-amber-950 dark:text-amber-200'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/50 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <AlertTriangle
                className={`w-5 h-5 shrink-0 ${
                  form.overallStatus === 'ressalvas'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-400'
                }`}
              />
              <div>
                <span className="block text-xs font-extrabold uppercase">Com Ressalvas</span>
                <span className="block text-[11px] opacity-85">
                  Liberado com observação técnica no laudo
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, overallStatus: 'reprovado' }))}
              className={`min-h-[54px] p-3 rounded-xl border-2 text-left flex items-center gap-3 cursor-pointer transition-colors ${
                form.overallStatus === 'reprovado'
                  ? 'border-rose-600 bg-rose-50/90 dark:bg-rose-950/40 dark:border-rose-500 text-rose-950 dark:text-rose-200'
                  : 'border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/50 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800/70'
              }`}
            >
              <XCircle
                className={`w-5 h-5 shrink-0 ${
                  form.overallStatus === 'reprovado'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400'
                }`}
              />
              <div>
                <span className="block text-xs font-extrabold uppercase">Reprovado</span>
                <span className="block text-[11px] opacity-85">
                  Retido na bancada para correção
                </span>
              </div>
            </button>
          </div>
        </div>

        {/* OS Number & Technician Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={`test-os-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Nº Ordem de Serviço (OS)
            </label>
            <input
              id={`test-os-${motor.id}`}
              type="text"
              value={form.workOrderNumber || ''}
              onChange={(e) => setForm((prev) => ({ ...prev, workOrderNumber: e.target.value }))}
              placeholder="Ex: OS-2026-0418"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm font-mono bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>

          <div>
            <label
              htmlFor={`test-tech-${motor.id}`}
              className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
            >
              Bobinador / Técnico Responsável
            </label>
            <input
              id={`test-tech-${motor.id}`}
              type="text"
              value={form.technicianName || ''}
              onChange={(e) => setForm((prev) => ({ ...prev, technicianName: e.target.value }))}
              placeholder="Nome do responsável pela bancada"
              className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor={`test-obs-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1.5"
          >
            Observações e Ressalvas para o Laudo (opcional)
          </label>
          <textarea
            id={`test-obs-${motor.id}`}
            rows={2}
            value={form.observations || ''}
            onChange={(e) => setForm((prev) => ({ ...prev, observations: e.target.value }))}
            placeholder="Ex: Rolamentos 6205-ZZ substituídos, fechado em 220V Triângulo, verniz poliéster curado a 130°C por 2h."
            className="w-full px-3.5 py-2 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
          />
        </div>

        {/* Geração de Laudo Técnico Simples */}
        {(() => {
          const statusBanner =
            form.overallStatus === 'aprovado'
              ? 'APROVADO PARA OPERAÇÃO'
              : form.overallStatus === 'ressalvas'
              ? 'APROVADO COM RESSALVAS TÉCNICAS'
              : form.overallStatus === 'reprovado'
              ? 'REPROVADO NOS ENSAIOS DE BANCADA'
              : 'EM ANÁLISE / PENDENTE';

          const reportLines = [
            `LAUDO TÉCNICO DE BANCADA — BOBINAPRO`,
            `Data: ${new Date().toLocaleDateString('pt-BR')}${
              form.workOrderNumber || motor.workOrderNumber
                ? ` · OS: #${form.workOrderNumber || motor.workOrderNumber}`
                : ''
            }${motor.customerName ? ` · Cliente: ${motor.customerName}` : ''}`,
            `Motor: ${motor.brand} ${motor.model} — ${motor.powerCv} CV · ${motor.poles} Polos (${motor.rpm} RPM) · Carcaça ${motor.frame} · ${motor.voltage}`,
            ...(motor.initialDiagnosis
              ? [`Diagnóstico de Entrada: ${motor.initialDiagnosis}`]
              : []),
            `Bobinagem: Passo ${motor.pitch} · ${motor.turnsPerCoil} esp. · Fio ${motor.wireUsedNote || motor.wireAwg}${
              motor.materialsUsedNote ? ` · Mat.: ${motor.materialsUsedNote}` : ''
            }`,
            `----------------------------------------`,
            `1. Inspeção & Surge Test: ${completedPhysicalCount}/${PHYSICAL_CHECK_ITEMS.length} itens OK · Surge Test: ${
              form.surgeTestApproved ? 'APROVADO (Sem curto)' : 'Não marcado'
            }`,
            `2. Megômetro (${form.meggerTestVoltageV || '500 V CC'}): Massa ${
              form.meggerPhaseToGroundMohm ? `${form.meggerPhaseToGroundMohm} MΩ` : '—'
            } / Fases ${
              form.meggerBetweenPhasesMohm ? `${form.meggerBetweenPhasesMohm} MΩ` : '—'
            } (${meggerAnalysis.label})`,
            `3. Equilíbrio Ôhmico: ${ohmicAnalysis.summaryValue} (${ohmicAnalysis.label})`,
            `4. Teste em Vazio (${form.noLoadVoltageV || '220'} V): ${noLoadAnalysis.label}${
              form.noLoadRpm ? ` · ${form.noLoadRpm} RPM` : ''
            }`,
            `5. Vibração e Temperatura: ${
              form.noLoadVibrationTemp === 'normal'
                ? 'Normal / Estável'
                : form.noLoadVibrationTemp === 'atencao'
                ? 'Com Atenção / Ruído Leve'
                : 'Reprovado (Vibração / Atrito)'
            }${form.bearingTempC ? ` · Mancais: ${form.bearingTempC} °C` : ''}`,
            ...(form.observations ? [`Obs. de Bancada: ${form.observations}`] : []),
            ...(form.quoteTotalBrl || motor.benchTestChecklist?.quoteTotalBrl
              ? [
                  `Orçamento / Valor OS: ${
                    form.quoteTotalBrl || motor.benchTestChecklist?.quoteTotalBrl
                  }${
                    form.warrantyDays || motor.benchTestChecklist?.warrantyDays
                      ? ` (Garantia: ${
                          form.warrantyDays || motor.benchTestChecklist?.warrantyDays
                        } dias)`
                      : ''
                  }`,
                ]
              : []),
            `----------------------------------------`,
            `RESULTADO FINAL: ${statusBanner}`,
            ...(form.technicianName ? [`Responsável Técnico: ${form.technicianName}`] : []),
          ];

          const reportText = reportLines.join('\n');

          const handleCopyOrShareReport = async () => {
            try {
              if (navigator.share) {
                await navigator.share({
                  title: `Laudo Técnico — ${motor.brand} ${motor.model} (${motor.powerCv} CV)`,
                  text: reportText,
                });
                return;
              }
            } catch {
              // Fallback to clipboard copy
            }
            try {
              await navigator.clipboard.writeText(reportText);
              setCopiedReport(true);
              setTimeout(() => setCopiedReport(false), 2500);
            } catch {
              // Ignore clipboard restrictions
            }
          };

          return (
            <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-zinc-950/80 border border-slate-200 dark:border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-zinc-100">
                    Laudo Técnico Simples de Entrega (Pronto para WhatsApp / Impressão)
                  </h5>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyOrShareReport}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedReport ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Laudo Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>Copiar / Enviar Laudo</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir Laudo</span>
                  </button>

                  {onOpenQuoteTab && (
                    <button
                      type="button"
                      onClick={onOpenQuoteTab}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/80 hover:bg-amber-200/80 dark:hover:bg-amber-900/70 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <DollarSign className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                      <span>Gerar Orçamento / OS</span>
                    </button>
                  )}
                </div>
              </div>

              <pre className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 text-[11px] sm:text-xs font-mono text-slate-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                {reportText}
              </pre>
            </div>
          );
        })()}

        {/* Final Save Action to Minha Oficina */}
        <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            {motor.source === 'local' ? (
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Tudo será salvo neste motor em <strong>Minha Oficina</strong> (se Aprovado, o status avança automaticamente para <strong>Finalizado ✓</strong> e fica registrado no histórico).
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Ao finalizar, o registro completo deste motor e o laudo serão arquivados em <strong>Minha Oficina</strong>.
                </span>
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            onClick={async () => {
              setSavedFeedback(true);
              setTimeout(() => setSavedFeedback(false), 2500);
            }}
            className="w-full sm:w-auto min-h-[50px] px-6 py-3 text-xs sm:text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 active:scale-[0.99] rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 shadow-sm transition-all"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : savedFeedback ? (
              <Check className="w-4 h-4" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {savedFeedback
                ? 'Salvo na Minha Oficina!'
                : 'Finalizar e Salvar na Minha Oficina'}
            </span>
          </button>
        </div>
      </section>
    </form>
  );
};

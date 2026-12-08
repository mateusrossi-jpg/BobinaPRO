import React, { useEffect, useMemo, useState } from 'react';
import { Grid, RotateCcw } from 'lucide-react';
import type { MotorSpec, PhaseType } from '../types/motor';
import {
  calculateCoilsPerGroup,
  detectLayerFromWindingType,
  type WindingLayer,
} from '../lib/windingCalculator';

interface SlotPitchDistributionCalculatorProps {
  motor: MotorSpec;
}

const POLE_OPTIONS = [2, 4, 6, 8, 10, 12] as const;

/**
 * Parses a workshop pitch string (e.g. "1-10-12", "1-8", "1-6-8-10", or "7")
 * into individual coil spans (in slots) and their effective average span.
 */
function parseWorkshopPitchSpans(
  pitchInput: string,
  polePitch: number
): { spans: number[]; avgSpan: number; formattedSpans: string } {
  const cleaned = pitchInput.trim();
  const nums =
    cleaned
      .match(/\d+/g)
      ?.map(Number)
      .filter((n) => Number.isFinite(n) && n > 0) ?? [];

  if (nums.length === 1) {
    const raw = nums[0];
    const span = raw > 2 ? raw - 1 : raw;
    return {
      spans: [span],
      avgSpan: span,
      formattedSpans: `1-${span + 1} (${span} ranh.)`,
    };
  }

  if (nums.length >= 2) {
    const first = nums[0];
    const rest = nums.slice(1).filter((n) => n > first);
    if (rest.length > 0) {
      const spans = rest.map((endSlot) => endSlot - first);
      const avgSpan =
        spans.reduce((acc, s) => acc + s, 0) / Math.max(1, spans.length);
      return {
        spans,
        avgSpan,
        formattedSpans: rest.map((e) => `1-${e - first + 1}`).join(' · '),
      };
    }
  }

  const fallback = Math.max(2, Math.round(polePitch * 0.83));
  return {
    spans: [fallback],
    avgSpan: fallback,
    formattedSpans: `1-${fallback + 1}`,
  };
}

export const SlotPitchDistributionCalculator: React.FC<
  SlotPitchDistributionCalculatorProps
> = ({ motor }) => {
  const defaultLayer = useMemo(
    () => detectLayerFromWindingType(motor.windingType),
    [motor.windingType]
  );

  const [slotsInput, setSlotsInput] = useState<string>(String(motor.slots));
  const [poles, setPoles] = useState<number>(motor.poles || 4);
  const [pitchInput, setPitchInput] = useState<string>(motor.pitch || '1-8');
  const [phaseCount, setPhaseCount] = useState<3 | 2>(
    motor.phaseType === 'monofasico' ? 2 : 3
  );
  const [layer, setLayer] = useState<WindingLayer>(defaultLayer);

  useEffect(() => {
    setSlotsInput(String(motor.slots));
    setPoles(motor.poles || 4);
    setPitchInput(motor.pitch || '1-8');
    setPhaseCount(motor.phaseType === 'monofasico' ? 2 : 3);
    setLayer(defaultLayer);
  }, [
    motor.id,
    motor.slots,
    motor.poles,
    motor.pitch,
    motor.phaseType,
    defaultLayer,
  ]);

  const handleReset = () => {
    setSlotsInput(String(motor.slots));
    setPoles(motor.poles || 4);
    setPitchInput(motor.pitch || '1-8');
    setPhaseCount(motor.phaseType === 'monofasico' ? 2 : 3);
    setLayer(defaultLayer);
  };

  const groupCalc = useMemo(() => {
    const Z = Math.round(Number(slotsInput.replace(',', '.')));
    const selectedPhase: PhaseType = phaseCount === 3 ? 'trifasico' : 'monofasico';
    return calculateCoilsPerGroup(Z, poles, selectedPhase, layer);
  }, [slotsInput, poles, phaseCount, layer]);

  const calc = useMemo(() => {
    const Z = Math.round(Number(slotsInput.replace(',', '.')));
    const P = Math.max(2, poles);
    const m = phaseCount;

    if (!Number.isFinite(Z) || Z < 6 || Z > 180) {
      return {
        valid: false,
        Z: 0,
        P,
        m,
        polePitch: 0,
        slotAngleDeg: 0,
        q: 0,
        avgSpan: 0,
        chordingRatio: 0,
        kd: 0,
        kp: 0,
        kw: 0,
        recommendedPitch: '—',
        statusTone: 'amber' as const,
        statusLabel: 'Informe um Número de Ranhuras Válido (Z)',
        statusDetail:
          'Digite a quantidade total de ranhuras do estator (ex: 24, 36, 48) para calcular bobinas por grupo e fatores kd, kp e kw.',
      };
    }

    const polePitch = Z / P; // Passo polar τp (ranhuras por polo)
    const slotAngleDeg = (180 * P) / Z; // Ângulo elétrico α entre ranhuras adjacentes (° elétricos)
    const slotAngleRad = (slotAngleDeg * Math.PI) / 180;
    const q = Z / (m * P); // Ranhuras por polo e por fase

    // Fator de distribuição fundamental: kd = sin(q * α / 2) / (q * sin(α / 2))
    const qEffective = Math.max(1, q);
    const halfAlpha = slotAngleRad / 2;
    const kdRaw =
      Math.sin(halfAlpha) > 1e-6
        ? Math.sin(qEffective * halfAlpha) / (qEffective * Math.sin(halfAlpha))
        : 1;
    const kd = Math.min(1, Math.max(0, Math.abs(kdRaw)));

    // Fator de passo / encurtamento (kp)
    const { spans, avgSpan } = parseWorkshopPitchSpans(pitchInput, polePitch);
    const kpPerCoil = spans.map((span) => {
      const ratio = span / polePitch;
      return Math.sin((ratio * Math.PI) / 2);
    });
    const kpRaw =
      kpPerCoil.reduce((acc, v) => acc + v, 0) /
      Math.max(1, kpPerCoil.length);
    const kp = Math.min(1, Math.max(0, kpRaw));

    // Fator de enrolamento resultante: kw = kd * kp
    const kw = kd * kp;
    const chordingRatio = avgSpan / polePitch; // β = y / τp

    // Passo ideal recomendado (~5/6 = 0.833 do passo polar para atenuar 5º e 7º harmônicos)
    const idealSpan = Math.max(2, Math.round(polePitch * 0.833));
    const fullSpan = Math.max(2, Math.round(polePitch));
    const recommendedPitch =
      idealSpan === fullSpan
        ? `1-${fullSpan + 1} (pleno)`
        : `1-${idealSpan + 1} (encurtado) ou 1-${fullSpan + 1} (pleno)`;

    const isSymmetrical = Z % m === 0;
    let statusTone: 'emerald' | 'amber' | 'rose' = 'emerald';
    let statusLabel = 'Dimensionamento e Fator de Distribuição Aceitáveis';
    let statusDetail = `Fator de distribuição kd = ${kd
      .toFixed(3)
      .replace('.', ',')}, fator de passo kp = ${kp
      .toFixed(3)
      .replace('.', ',')} e fator de enrolamento global kw = ${kw
      .toFixed(3)
      .replace(
        '.',
        ','
      )}. Excelente aproveitamento de fluxo e atenuação harmônica (passo sugerido: ${recommendedPitch}).`;

    if (!isSymmetrical) {
      statusTone = 'rose';
      statusLabel = 'Assimetria de Ranhuras por Fase';
      statusDetail = `Z = ${Z} ranhuras não é divisível por ${m} fases (Z/m = ${(
        Z / m
      )
        .toFixed(2)
        .replace(
          '.',
          ','
        )}). Isso causa desequilíbrio angular entre fases no estator.`;
    } else if (chordingRatio < 0.62 || chordingRatio > 1.25 || kw < 0.8) {
      statusTone = 'rose';
      statusLabel = `Passo Fora da Faixa Técnica (kw = ${kw
        .toFixed(3)
        .replace('.', ',')})`;
      statusDetail =
        chordingRatio < 0.62
          ? `Passo excessivamente curto (y/τp = ${(chordingRatio * 100).toFixed(
              0
            )}%). Reduz drasticamente o fator de enrolamento (kw < 0,80), exigindo mais espiras e elevando a corrente em vazio. Recomendado: ${recommendedPitch}.`
          : `Passo excessivamente longo (y/τp = ${(chordingRatio * 100).toFixed(
              0
            )}%) para ${Z} ranhuras e ${P} polos. Aumenta o cobre nas cabeças sem ganho magnético. Recomendado: ${recommendedPitch}.`;
    } else if (chordingRatio < 0.72 || chordingRatio > 1.08 || kw < 0.87) {
      statusTone = 'amber';
      statusLabel = `Fator de Enrolamento Moderado (kw = ${kw
        .toFixed(3)
        .replace('.', ',')})`;
      statusDetail = `Relação de passo β = ${(chordingRatio * 100).toFixed(
        0
      )}% do passo polar (${polePitch
        .toFixed(1)
        .replace(
          '.',
          ','
        )} ranh.). Operacional, porém passos próximos de ${recommendedPitch} maximizam o conjugado e reduzem perdas Joule.`;
    }

    return {
      valid: true,
      Z,
      P,
      m,
      polePitch,
      slotAngleDeg,
      q,
      avgSpan,
      chordingRatio,
      kd,
      kp,
      kw,
      recommendedPitch,
      statusTone,
      statusLabel,
      statusDetail,
    };
  }, [slotsInput, poles, pitchInput, phaseCount]);

  return (
    <section
      aria-label="Calculadora Unificada de Ranhuras, Bobinas por Grupo e Fatores de Enrolamento"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Grid className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Ranhuras, Bobinas por Grupo, Passo Polar e Fator de Distribuição (kd · kp · kw)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Dimensione a divisão de bobinas por grupo, grupos por fase, ângulo elétrico e fatores eletromagnéticos (<span className="font-mono">kd</span>, <span className="font-mono">kp</span> e <span className="font-mono">kw = kd·kp</span>).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">
            Ficha: {motor.slots}R · {motor.poles}P · Passo {motor.pitch}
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

      {/* Controls Grid: Row 1 (Ranhuras, Passo, Polos) + Row 2 (Fases, Camada) or clean 12-col */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        {/* Slots Input (Z) */}
        <div className="lg:col-span-2 space-y-1.5">
          <label
            htmlFor={`slot-dim-z-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap"
          >
            Ranhuras (Z)
          </label>
          <div className="relative">
            <input
              id={`slot-dim-z-${motor.id}`}
              type="text"
              inputMode="numeric"
              value={slotsInput}
              onChange={(e) => setSlotsInput(e.target.value)}
              placeholder="Ex: 24"
              className="w-full min-h-[40px] pl-3 pr-7 py-1.5 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              R
            </span>
          </div>
        </div>

        {/* Winding Pitch Input */}
        <div className="lg:col-span-2 space-y-1.5">
          <label
            htmlFor={`slot-dim-pitch-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap"
          >
            Passo Bobina
          </label>
          <input
            id={`slot-dim-pitch-${motor.id}`}
            type="text"
            value={pitchInput}
            onChange={(e) => setPitchInput(e.target.value)}
            placeholder="Ex: 1-10-12"
            className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
          />
        </div>

        {/* Poles Selector */}
        <div className="lg:col-span-4 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">
            Número de Polos (P)
          </span>
          <div
            role="group"
            aria-label="Selecionar polos para dimensionamento de ranhuras"
            className="grid grid-cols-6 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
          >
            {POLE_OPTIONS.map((p) => {
              const active = poles === p;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPoles(p)}
                  className={`min-h-[30px] px-1 py-1 text-xs font-mono font-bold rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-400 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {p}P
                </button>
              );
            })}
          </div>
        </div>

        {/* Phase System (3~ vs 1~/2~) */}
        <div className="lg:col-span-2 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">
            Fases (m)
          </span>
          <div
            role="group"
            aria-label="Selecionar sistema de fases"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
          >
            {(
              [
                { id: 3, label: '3~' },
                { id: 2, label: '1~/2~' },
              ] as const
            ).map((opt) => {
              const active = phaseCount === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPhaseCount(opt.id)}
                  className={`min-h-[30px] px-1.5 py-1 text-xs font-mono font-bold rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Layer Selector (Única vs Dupla) */}
        <div className="lg:col-span-2 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 whitespace-nowrap">
            Camada
          </span>
          <div
            role="group"
            aria-label="Selecionar camada do enrolamento"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
          >
            {(
              [
                { id: 'unica', label: 'Única' },
                { id: 'dupla', label: 'Dupla' },
              ] as const
            ).map((opt) => {
              const active = layer === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLayer(opt.id)}
                  className={`min-h-[30px] px-1.5 py-1 text-xs font-semibold rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 6-Cell Unified Readout Grid (2 rows x 3 columns on desktop for spacious legibility) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 border border-slate-200 dark:border-zinc-800 rounded-lg bg-slate-50/70 dark:bg-zinc-950/50 overflow-hidden">
        <div className="p-3.5 border-b border-r border-slate-200 dark:border-zinc-800">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Bobinas por Grupo
          </span>
          <span className="text-lg font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums block mt-0.5">
            {groupCalc
              ? groupCalc.coilsPerGroupLabel.replace('bobinas/grupo', 'bob./grupo')
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            Total no estator: {groupCalc ? `${groupCalc.totalPhysicalCoils} bobinas` : '—'}
          </span>
        </div>

        <div className="p-3.5 border-b sm:border-r border-slate-200 dark:border-zinc-800">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Grupos no Estator
          </span>
          <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums block mt-0.5">
            {groupCalc ? `${groupCalc.totalGroupsNormal} grupos` : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            {groupCalc
              ? `${groupCalc.groupsPerPhaseNormal} gr./fase · Defasagem ${groupCalc.phaseShiftSlots
                  .toFixed(1)
                  .replace('.0', '')
                  .replace('.', ',')} ran.`
              : '—'}
          </span>
        </div>

        <div className="p-3.5 border-b border-r sm:border-r-0 border-slate-200 dark:border-zinc-800">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Passo Polar (τp = Z/P)
          </span>
          <span className="text-lg font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums block mt-0.5">
            {calc.valid
              ? `${calc.polePitch.toFixed(1).replace('.0', '').replace('.', ',')} ranhuras`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Sugerido: {calc.recommendedPitch}
          </span>
        </div>

        <div className="p-3.5 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-zinc-800">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Fator de Distribuição (kd)
          </span>
          <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums block mt-0.5">
            {calc.valid ? calc.kd.toFixed(3).replace('.', ',') : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            q = {calc.valid ? calc.q.toFixed(2).replace('.00', '').replace('.', ',') : '—'} ranh./p/f · α ={' '}
            {calc.valid ? `${calc.slotAngleDeg.toFixed(1).replace('.0', '')}°` : '—'}
          </span>
        </div>

        <div className="p-3.5 border-r border-slate-200 dark:border-zinc-800">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Fator de Passo (kp)
          </span>
          <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums block mt-0.5">
            {calc.valid ? calc.kp.toFixed(3).replace('.', ',') : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5 tabular-nums">
            Alcance y/τp = {calc.valid ? `${Math.round(calc.chordingRatio * 100)}%` : '—'} ({calc.valid ? calc.avgSpan.toFixed(1).replace('.0', '') : '—'} ÷ {calc.valid ? calc.polePitch.toFixed(1).replace('.0', '') : '—'})
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Fator de Enrolamento (kw)
          </span>
          <span
            className={`text-lg font-mono font-bold tabular-nums block mt-0.5 ${
              calc.statusTone === 'emerald'
                ? 'text-emerald-700 dark:text-emerald-400'
                : calc.statusTone === 'amber'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {calc.valid ? calc.kw.toFixed(3).replace('.', ',') : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            kw = kd × kp (ideal ≥ 0,880)
          </span>
        </div>
      </div>

      {/* Diagnostic Footer */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 pt-1 text-xs">
        <p className="text-slate-600 dark:text-zinc-300">
          <strong
            className={
              calc.statusTone === 'emerald'
                ? 'text-emerald-700 dark:text-emerald-400'
                : calc.statusTone === 'amber'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }
          >
            {calc.statusLabel}:
          </strong>{' '}
          {calc.statusDetail}
        </p>

        <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 shrink-0 tabular-nums">
          Faixa Ideal: kd ≥ 0,955 · β (y/τp) = 80% a 100% · kw ≥ 0,880
        </div>
      </div>
    </section>
  );
};

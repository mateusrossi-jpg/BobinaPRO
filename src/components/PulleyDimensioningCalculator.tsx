import React, { useEffect, useMemo, useState } from 'react';
import { Disc, RotateCcw } from 'lucide-react';
import type { MotorSpec } from '../types/motor';

interface PulleyDimensioningCalculatorProps {
  motor: MotorSpec;
}

const COMMERCIAL_PULLEY_DIAMETERS_MM = [
  50, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110, 115, 120, 125, 130, 140, 150,
  160, 170, 180, 190, 200, 220, 250, 280, 300, 315, 350, 400, 450, 500, 600,
];

function getDefaultDriverDiameterMm(powerCv: number): number {
  if (powerCv <= 0.5) return 75;
  if (powerCv <= 1.5) return 90;
  if (powerCv <= 3) return 100;
  if (powerCv <= 7.5) return 125;
  if (powerCv <= 15) return 150;
  return 180;
}

function getDefaultTargetLoadRpm(motorRpm: number): number {
  if (motorRpm >= 3000) return 1750;
  if (motorRpm >= 1500) return 950;
  if (motorRpm >= 1000) return 600;
  return 450;
}

function findNearestCommercialDiameter(targetMm: number): number {
  let best = COMMERCIAL_PULLEY_DIAMETERS_MM[0];
  let bestDiff = Math.abs(targetMm - best);
  for (const d of COMMERCIAL_PULLEY_DIAMETERS_MM) {
    const diff = Math.abs(targetMm - d);
    if (diff < bestDiff) {
      best = d;
      bestDiff = diff;
    }
  }
  return best;
}

export const PulleyDimensioningCalculator: React.FC<
  PulleyDimensioningCalculatorProps
> = ({ motor }) => {
  const defaultD1 = getDefaultDriverDiameterMm(motor.powerCv);
  const defaultN2 = getDefaultTargetLoadRpm(motor.rpm);

  const [motorRpmInput, setMotorRpmInput] = useState<string>(
    String(motor.rpm)
  );
  const [driverDiameterInput, setDriverDiameterInput] = useState<string>(
    String(defaultD1)
  );
  const [targetLoadRpmInput, setTargetLoadRpmInput] = useState<string>(
    String(defaultN2)
  );
  const [centerDistanceInput, setCenterDistanceInput] = useState<string>('400');
  const [includeBeltSlip, setIncludeBeltSlip] = useState<boolean>(true);

  useEffect(() => {
    setMotorRpmInput(String(motor.rpm));
    setDriverDiameterInput(String(getDefaultDriverDiameterMm(motor.powerCv)));
    setTargetLoadRpmInput(String(getDefaultTargetLoadRpm(motor.rpm)));
    setCenterDistanceInput('400');
    setIncludeBeltSlip(true);
  }, [motor.id, motor.rpm, motor.powerCv]);

  const handleReset = () => {
    setMotorRpmInput(String(motor.rpm));
    setDriverDiameterInput(String(defaultD1));
    setTargetLoadRpmInput(String(defaultN2));
    setCenterDistanceInput('400');
    setIncludeBeltSlip(true);
  };

  const calc = useMemo(() => {
    const n1 = Number(motorRpmInput.replace(',', '.'));
    const d1 = Number(driverDiameterInput.replace(',', '.'));
    const n2Target = Number(targetLoadRpmInput.replace(',', '.'));
    const centerC = Number(centerDistanceInput.replace(',', '.'));

    const valid =
      Number.isFinite(n1) &&
      n1 > 0 &&
      Number.isFinite(d1) &&
      d1 > 10 &&
      Number.isFinite(n2Target) &&
      n2Target > 0;

    if (!valid) {
      return {
        valid: false,
        drivenDiameterExactMm: 0,
        commercialDiameterMm: 0,
        actualRpmWithCommercial: 0,
        transmissionRatio: 0,
        torqueMultiplier: 0,
        beltLinearSpeedMs: 0,
        beltLengthMm: 0,
        beltLengthInches: 0,
        wrapAngleSmallDeg: 0,
        statusTone: 'amber' as const,
        statusLabel: 'Aguardando Dados de Transmissão',
        statusDetail:
          'Informe a rotação do motor (N1), o diâmetro da polia motriz (D1) e a rotação desejada na carga (N2).',
      };
    }

    // Escorregamento elástico típico de correia em V (~1,5%)
    const slipFactor = includeBeltSlip ? 0.985 : 1.0;

    // D2 = (N1 * D1 * slipFactor) / N2
    const drivenDiameterExactMm = (n1 * d1 * slipFactor) / n2Target;
    const commercialDiameterMm = findNearestCommercialDiameter(
      drivenDiameterExactMm
    );
    const actualRpmWithCommercial = Math.round(
      (n1 * d1 * slipFactor) / commercialDiameterMm
    );

    const transmissionRatio = drivenDiameterExactMm / d1;
    const torqueMultiplier = transmissionRatio * 0.96; // considerando ~96% eficiência da transmissão

    // Velocidade periférica da correia: v = (π * D1 * N1) / (60 * 1000) m/s
    const beltLinearSpeedMs = (Math.PI * d1 * n1) / 60000;

    // Comprimento primitivo da correia Lp e ângulo de abraçamento na polia menor
    const effectiveC =
      Number.isFinite(centerC) && centerC >= (d1 + drivenDiameterExactMm) * 0.55
        ? centerC
        : Math.max(300, Math.round((d1 + drivenDiameterExactMm) * 1.2));

    const beltLengthMm =
      2 * effectiveC +
      (Math.PI / 2) * (d1 + drivenDiameterExactMm) +
      Math.pow(drivenDiameterExactMm - d1, 2) / (4 * effectiveC);
    const beltLengthInches = beltLengthMm / 25.4;

    const wrapAngleSmallDeg = Math.max(
      90,
      180 - 57.3 * (Math.abs(drivenDiameterExactMm - d1) / effectiveC)
    );

    let statusTone: 'emerald' | 'amber' | 'rose' = 'emerald';
    let statusLabel =
      transmissionRatio > 1.03
        ? `Transmissão Redutora (1 : ${transmissionRatio.toFixed(2).replace('.', ',')})`
        : transmissionRatio < 0.97
        ? `Transmissão Multiplicadora (${(1 / transmissionRatio)
            .toFixed(2)
            .replace('.', ',')} : 1)`
        : 'Relação Direta (1 : 1)';
    let statusDetail = `Polia comercial sugerida de Ø ${commercialDiameterMm} mm entrega ~${actualRpmWithCommercial} RPM no eixo da carga (conjugado multiplicado por ${torqueMultiplier
      .toFixed(2)
      .replace('.', ',')}× · abraçamento ${Math.round(wrapAngleSmallDeg)}°).`;

    if (beltLinearSpeedMs > 33) {
      statusTone = 'rose';
      statusLabel = `Velocidade Periférica Excessiva (${beltLinearSpeedMs
        .toFixed(1)
        .replace('.', ',')} m/s)`;
      statusDetail =
        'Velocidade linear da correia acima de 33 m/s (risco elevado de força centrífuga e vibração em polias de ferro fundido). Reduza o diâmetro da polia motriz (D1).';
    } else if (transmissionRatio > 6.5 || wrapAngleSmallDeg < 120) {
      statusTone = 'amber';
      statusLabel = `Relação Elevada em Estágio Único (${transmissionRatio
        .toFixed(1)
        .replace('.', ',')}:1)`;
      statusDetail = `Ângulo de abraçamento na polia menor de ${Math.round(
        wrapAngleSmallDeg
      )}° (< 120° pode causar patinação). Aumente a distância entre centros ou utilize polia esticadora.`;
    }

    return {
      valid: true,
      drivenDiameterExactMm,
      commercialDiameterMm,
      actualRpmWithCommercial,
      transmissionRatio,
      torqueMultiplier,
      beltLinearSpeedMs,
      beltLengthMm,
      beltLengthInches,
      wrapAngleSmallDeg,
      statusTone,
      statusLabel,
      statusDetail,
    };
  }, [
    motorRpmInput,
    driverDiameterInput,
    targetLoadRpmInput,
    centerDistanceInput,
    includeBeltSlip,
  ]);

  return (
    <section
      aria-label="Calculadora de Dimensionamento de Polias e Transmissão"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Disc className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Calculadora de Dimensionamento de Polias (Motriz × Movida) e Correia
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Calcule o diâmetro da polia movida (<span className="font-mono">D2 = N1·D1 / N2</span>) para atingir a rotação desejada no equipamento acionado, incluindo compensação de deslizamento de correia e diâmetro comercial.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={includeBeltSlip}
            onClick={() => setIncludeBeltSlip((v) => !v)}
            className={`min-h-[34px] px-2.5 py-1 text-xs font-mono font-semibold rounded-md border cursor-pointer transition-colors ${
              includeBeltSlip
                ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                : 'bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 border-slate-300 dark:border-zinc-700'
            }`}
            title="Considerar 1,5% de escorregamento elástico típico de correias em V"
          >
            <span>
              {includeBeltSlip
                ? 'Escorregamento Correia: 1,5%'
                : 'Sem Escorregamento (0%)'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar</span>
          </button>
        </div>
      </div>

      {/* Quick Target Load RPM Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
            Rotações típicas da carga (N2):
          </span>
          {[
            { rpm: 600, label: 'Misturador (600 RPM)' },
            { rpm: 950, label: 'Compressor (950 RPM)' },
            { rpm: 1200, label: 'Exaustor (1200 RPM)' },
            { rpm: 1750, label: 'Bomba (1750 RPM)' },
            { rpm: 2800, label: 'Serra (2800 RPM)' },
          ].map((preset) => {
            const active =
              Math.round(Number(targetLoadRpmInput.replace(',', '.'))) ===
              preset.rpm;
            return (
              <button
                key={preset.rpm}
                type="button"
                onClick={() => setTargetLoadRpmInput(String(preset.rpm))}
                className={`min-h-[26px] px-2 py-0.5 text-[11px] font-mono font-semibold rounded border cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-slate-50 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Input Controls: Motor RPM (N1), Driver Pulley (D1), Target Load RPM (N2), Center Distance (C) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
        {/* Motor RPM N1 */}
        <div className="space-y-1.5">
          <label
            htmlFor={`pulley-n1-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Rotação do Motor — N1 (RPM)
          </label>
          <div className="relative">
            <input
              id={`pulley-n1-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={motorRpmInput}
              onChange={(e) => setMotorRpmInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              RPM
            </span>
          </div>
        </div>

        {/* Driver Pulley Diameter D1 */}
        <div className="space-y-1.5">
          <label
            htmlFor={`pulley-d1-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Polia Motriz (Motor) — D1 (mm)
          </label>
          <div className="relative">
            <input
              id={`pulley-d1-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={driverDiameterInput}
              onChange={(e) => setDriverDiameterInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-11 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              mm
            </span>
          </div>
        </div>

        {/* Target Load RPM N2 */}
        <div className="space-y-1.5">
          <label
            htmlFor={`pulley-n2-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Rotação na Carga — N2 (RPM)
          </label>
          <div className="relative">
            <input
              id={`pulley-n2-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={targetLoadRpmInput}
              onChange={(e) => setTargetLoadRpmInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              RPM
            </span>
          </div>
        </div>

        {/* Center Distance C */}
        <div className="space-y-1.5">
          <label
            htmlFor={`pulley-c-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Distância entre Eixos — C (mm)
          </label>
          <div className="relative">
            <input
              id={`pulley-c-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={centerDistanceInput}
              onChange={(e) => setCenterDistanceInput(e.target.value)}
              className="w-full min-h-[42px] pl-3.5 pr-11 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              mm
            </span>
          </div>
        </div>
      </div>

      {/* 4-Column Results Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50">
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Polia Movida Calculada (D2)
          </span>
          <span className="text-xl font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {calc.valid
              ? `Ø ${calc.drivenDiameterExactMm.toFixed(1).replace('.', ',')} mm`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Comercial: Ø {calc.valid ? calc.commercialDiameterMm : '—'} mm (→{' '}
            {calc.valid ? calc.actualRpmWithCommercial : '—'} RPM)
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Relação de Transmissão (i)
          </span>
          <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {calc.valid
              ? `${calc.transmissionRatio.toFixed(2).replace('.', ',')} : 1`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Conjugado na carga: {calc.valid
              ? `${calc.torqueMultiplier.toFixed(2).replace('.', ',')}×`
              : '—'}{' '}
            do motor
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Velocidade Linear Correia
          </span>
          <span
            className={`text-xl font-mono font-bold tabular-nums ${
              calc.beltLinearSpeedMs <= 30
                ? 'text-emerald-700 dark:text-emerald-400'
                : calc.beltLinearSpeedMs <= 33
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {calc.valid
              ? `${calc.beltLinearSpeedMs.toFixed(1).replace('.', ',')} m/s`
              : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Recomendado ferro fundido ≤ 30 m/s
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Comprimento da Correia (Lp)
          </span>
          <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {calc.valid ? `${Math.round(calc.beltLengthMm)} mm` : '—'}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            Ref. polegadas: ~
            {calc.valid
              ? `${calc.beltLengthInches.toFixed(1).replace('.', ',')}"`
              : '—'}{' '}
            (A/B-{calc.valid ? Math.round(calc.beltLengthInches - 1.5) : '—'})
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
          Fórmula: D2 = (N1 × D1 ÷ N2) × {includeBeltSlip ? '0,985' : '1,000'}
        </div>
      </div>
    </section>
  );
};

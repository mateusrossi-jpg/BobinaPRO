import React, { useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, Gauge, RotateCcw } from 'lucide-react';
import type { MotorSpec } from '../types/motor';

interface SynchronousSpeedSlipUtilityProps {
  motor: MotorSpec;
}

const POLE_OPTIONS = [2, 4, 6, 8, 10, 12] as const;
const FREQUENCY_OPTIONS = [60, 50] as const;
const VOLTAGE_NOMINAL_OPTIONS = [127, 220, 380, 440, 760] as const;
const LOAD_REGIME_OPTIONS = [
  { id: 8, label: 'Vazio' },
  { id: 50, label: '50%' },
  { id: 100, label: '100%' },
  { id: 115, label: '115%' },
] as const;

/**
 * Returns the typical full-load slip percentage (s_nom %) for three-phase / single-phase
 * squirrel-cage induction motors according to power rating (CV) and pole count (ABNT NBR 17094).
 */
function getTypicalFullLoadSlipPercent(powerCv: number, poles: number): number {
  const cv = Math.max(0.16, powerCv);
  const basePercent =
    cv <= 0.33
      ? 5.6
      : cv <= 0.5
      ? 5.0
      : cv <= 1
      ? 4.4
      : cv <= 2
      ? 3.9
      : cv <= 5
      ? 3.2
      : cv <= 10
      ? 2.7
      : cv <= 20
      ? 2.3
      : cv <= 40
      ? 1.9
      : 1.5;

  const poleOffset = poles === 2 ? -0.2 : poles >= 6 ? 0.45 : 0;
  return Math.max(1.1, Number((basePercent + poleOffset).toFixed(2)));
}

function detectDefaultNominalVoltage(voltageStr?: string): number {
  if (!voltageStr) return 220;
  if (voltageStr.includes('127') || voltageStr.includes('110')) return 127;
  if (voltageStr.includes('220')) return 220;
  if (voltageStr.includes('380')) return 380;
  if (voltageStr.includes('440')) return 440;
  if (voltageStr.includes('760')) return 760;
  return 220;
}

function estimateTypicalNominalRpm(
  syncRpm: number,
  powerCv: number,
  poles: number
): number {
  const slipPct = getTypicalFullLoadSlipPercent(powerCv, poles);
  return Math.round((syncRpm * (1 - slipPct / 100)) / 5) * 5;
}

export const SynchronousSpeedSlipUtility: React.FC<
  SynchronousSpeedSlipUtilityProps
> = ({ motor }) => {
  const nominalFreq: 50 | 60 = motor.frequencyHz === 50 ? 50 : 60;
  const nominalPoles = POLE_OPTIONS.includes(
    motor.poles as (typeof POLE_OPTIONS)[number]
  )
    ? motor.poles
    : 4;
  const defaultNominalV = detectDefaultNominalVoltage(motor.voltage);

  const [frequencyHz, setFrequencyHz] = useState<50 | 60>(nominalFreq);
  const [poles, setPoles] = useState<number>(nominalPoles);
  const [rotorRpmInput, setRotorRpmInput] = useState<string>(String(motor.rpm));

  // Real Speed Validation Parameters (Power CV, Nominal V, Applied V, Load %)
  const [powerCvInput, setPowerCvInput] = useState<string>(
    String(motor.powerCv).replace('.', ',')
  );
  const [nominalVoltageV, setNominalVoltageV] =
    useState<number>(defaultNominalV);
  const [appliedVoltageInput, setAppliedVoltageInput] = useState<string>(
    String(defaultNominalV)
  );
  const [loadPercent, setLoadPercent] = useState<number>(100);

  useEffect(() => {
    const nextV = detectDefaultNominalVoltage(motor.voltage);
    setFrequencyHz(motor.frequencyHz === 50 ? 50 : 60);
    setPoles(motor.poles || 4);
    setRotorRpmInput(String(motor.rpm));
    setPowerCvInput(String(motor.powerCv).replace('.', ','));
    setNominalVoltageV(nextV);
    setAppliedVoltageInput(String(nextV));
    setLoadPercent(100);
  }, [
    motor.id,
    motor.frequencyHz,
    motor.poles,
    motor.rpm,
    motor.powerCv,
    motor.voltage,
  ]);

  const handleFrequencyChange = (nextFreq: 50 | 60) => {
    setFrequencyHz(nextFreq);
    const nextSync = (120 * nextFreq) / poles;
    if (nextFreq === nominalFreq && poles === motor.poles) {
      setRotorRpmInput(String(motor.rpm));
    } else {
      const nominalSync = (120 * nominalFreq) / motor.poles;
      const nominalSlipRatio =
        nominalSync > 0 && motor.rpm < nominalSync
          ? (nominalSync - motor.rpm) / nominalSync
          : 0.035;
      const scaledRpm = Math.round(nextSync * (1 - nominalSlipRatio));
      setRotorRpmInput(String(scaledRpm));
    }
  };

  const handlePolesChange = (nextPoles: number) => {
    setPoles(nextPoles);
    const nextSync = (120 * frequencyHz) / nextPoles;
    if (frequencyHz === nominalFreq && nextPoles === motor.poles) {
      setRotorRpmInput(String(motor.rpm));
    } else {
      setRotorRpmInput(
        String(estimateTypicalNominalRpm(nextSync, motor.powerCv, nextPoles))
      );
    }
  };

  const handleNominalVoltageChange = (nextNomV: number) => {
    setNominalVoltageV(nextNomV);
    setAppliedVoltageInput(String(nextNomV));
  };

  const handleResetToNameplate = () => {
    const nextV = detectDefaultNominalVoltage(motor.voltage);
    setFrequencyHz(nominalFreq);
    setPoles(motor.poles || 4);
    setRotorRpmInput(String(motor.rpm));
    setPowerCvInput(String(motor.powerCv).replace('.', ','));
    setNominalVoltageV(nextV);
    setAppliedVoltageInput(String(nextV));
    setLoadPercent(100);
  };

  const calculation = useMemo(() => {
    const syncRpm = Math.round((120 * frequencyHz) / poles);
    const parsedRotorRpm = Number(rotorRpmInput.replace(',', '.'));
    const validRotorRpm =
      Number.isFinite(parsedRotorRpm) && parsedRotorRpm > 0
        ? parsedRotorRpm
        : 0;

    const slipRpm = Math.max(0, syncRpm - validRotorRpm);
    const slipPercent =
      syncRpm > 0 && validRotorRpm > 0 && validRotorRpm <= syncRpm
        ? ((syncRpm - validRotorRpm) / syncRpm) * 100
        : 0;
    const rotorFrequencyHz = (slipPercent / 100) * frequencyHz;

    // Real Speed Calculation considering Power (CV) and Applied Voltage (V)
    const parsedCv = Number(powerCvInput.replace(',', '.'));
    const effectiveCv =
      Number.isFinite(parsedCv) && parsedCv > 0 ? parsedCv : motor.powerCv;

    const parsedAppliedV = Number(appliedVoltageInput.replace(',', '.'));
    const effectiveAppliedV =
      Number.isFinite(parsedAppliedV) && parsedAppliedV >= 50
        ? parsedAppliedV
        : nominalVoltageV;

    // If matching original motor power & poles, anchor nominal slip to nameplate or typical table
    const nameplateSync = (120 * nominalFreq) / motor.poles;
    const nameplateSlipPct =
      nameplateSync > 0 && motor.rpm > 0 && motor.rpm < nameplateSync
        ? ((nameplateSync - motor.rpm) / nameplateSync) * 100
        : getTypicalFullLoadSlipPercent(motor.powerCv, motor.poles);

    const typicalFullLoadSlipPct =
      Math.abs(effectiveCv - motor.powerCv) < 0.05 && poles === motor.poles
        ? nameplateSlipPct
        : getTypicalFullLoadSlipPercent(effectiveCv, poles);

    // Induction motor slip scales inversely with (V_applied / V_nominal)^2 and proportionally to load
    const voltageRatio = effectiveAppliedV / Math.max(1, nominalVoltageV);
    const clampedVoltageFactor = Math.min(
      2.2,
      Math.max(0.65, 1 / Math.pow(voltageRatio, 2))
    );
    const loadFraction = loadPercent / 100;

    const correctedSlipPct = Math.min(
      25,
      typicalFullLoadSlipPct * clampedVoltageFactor * loadFraction
    );
    const realEstimatedRpm = Math.round(syncRpm * (1 - correctedSlipPct / 100));
    const noLoadEstimatedRpm = Math.round(
      syncRpm * (1 - (typicalFullLoadSlipPct * 0.08) / 100)
    );
    const fullLoadAtAppliedVRpm = Math.round(
      syncRpm *
        (1 - Math.min(25, typicalFullLoadSlipPct * clampedVoltageFactor) / 100)
    );

    const rpmDeltaFromEstimated =
      validRotorRpm > 0 ? Math.round(validRotorRpm - realEstimatedRpm) : 0;

    let statusLabel = 'Deslizamento Normal (Regime Nominal)';
    let statusTone: 'emerald' | 'amber' | 'rose' = 'emerald';
    let statusNote =
      'Escorregamento compatível com motor de indução gaiola de esquilo (ABNT NBR 17094 / NEMA Design B).';

    if (validRotorRpm <= 0) {
      statusLabel = 'Informe a Rotação no Eixo (RPM)';
      statusTone = 'amber';
      statusNote =
        'Digite a rotação nominal de placa ou a rotação aferida por tacômetro óptico/contato.';
    } else if (validRotorRpm > syncRpm) {
      statusLabel = 'Acima da Rotação Síncrona (Regime Gerador)';
      statusTone = 'rose';
      statusNote = `Em operação como motor de indução, a rotação do rotor não pode superar ${syncRpm} RPM (${frequencyHz} Hz · ${poles}P).`;
    } else if (validRotorRpm === syncRpm || slipPercent < 0.8) {
      statusLabel = 'Rotação em Vazio (Sem Carga Mecânica)';
      statusTone = 'emerald';
      statusNote = `Deslizamento próximo de zero (< 0,8%), compatível com ensaio de bancada pós-rebobinamento (esperado em vazio: ~${noLoadEstimatedRpm} RPM).`;
    } else if (slipPercent <= 5.5) {
      statusLabel = 'Deslizamento Nominal Adequado (1,5% a 5,5%)';
      statusTone = 'emerald';
      statusNote =
        'Dentro da faixa de projeto para motores industriais de gaiola sob carga nominal.';
    } else if (slipPercent <= 8.5) {
      statusLabel = 'Escorregamento Elevado (5,5% a 8,5%)';
      statusTone = 'amber';
      statusNote =
        'Comum em motores fracionários (< 1 CV) ou alto conjugado (Design D). Em carcaças maiores, verifique subtensão ou excesso de carga.';
    } else {
      statusLabel = 'Deslizamento Excessivo (> 8,5%)';
      statusTone = 'rose';
      statusNote =
        'Alerta técnico: sobrecarga mecânica severa, subtensão na rede ou falha nas barras/anéis da gaiola do rotor.';
    }

    return {
      syncRpm,
      validRotorRpm,
      slipRpm,
      slipPercent,
      rotorFrequencyHz,
      effectiveCv,
      effectiveAppliedV,
      voltageDeviationPct: ((effectiveAppliedV - nominalVoltageV) / nominalVoltageV) * 100,
      typicalFullLoadSlipPct,
      correctedSlipPct,
      realEstimatedRpm,
      noLoadEstimatedRpm,
      fullLoadAtAppliedVRpm,
      rpmDeltaFromEstimated,
      statusLabel,
      statusTone,
      statusNote,
    };
  }, [
    frequencyHz,
    poles,
    rotorRpmInput,
    powerCvInput,
    nominalVoltageV,
    appliedVoltageInput,
    loadPercent,
    motor.powerCv,
    motor.poles,
    motor.rpm,
    nominalFreq,
  ]);

  const isModified =
    frequencyHz !== nominalFreq ||
    poles !== motor.poles ||
    Number(rotorRpmInput.replace(',', '.')) !== motor.rpm ||
    Number(powerCvInput.replace(',', '.')) !== motor.powerCv ||
    nominalVoltageV !== defaultNominalV ||
    Number(appliedVoltageInput.replace(',', '.')) !== defaultNominalV ||
    loadPercent !== 100;

  return (
    <section
      aria-label="Calculadora de Velocidade Síncrona, Velocidade Real e Deslizamento"
      className="no-print bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              Utilitário de Rotação Síncrona, Velocidade Real (RPM) e Deslizamento
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Velocidade síncrona (<span className="font-mono">Ns = 120·f / P</span>), deslizamento e rotação real corrigida por potência e tensão.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">
            Placa: {motor.powerCv} CV · {motor.poles}P · {motor.frequencyHz} Hz ·{' '}
            {motor.rpm} RPM
          </span>
          {isModified && (
            <button
              type="button"
              onClick={handleResetToNameplate}
              className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-zinc-200 bg-slate-50 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Placa</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls Row 1: Frequency (50/60Hz), Poles (2P-12P), Measured/Nameplate RPM */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        {/* Frequency Selector (50 / 60 Hz) */}
        <div className="md:col-span-3 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Frequência da Rede (Hz)
          </span>
          <div
            role="group"
            aria-label="Selecionar frequência em Hertz"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
          >
            {FREQUENCY_OPTIONS.map((freq) => {
              const active = frequencyHz === freq;
              return (
                <button
                  key={freq}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleFrequencyChange(freq)}
                  className={`min-h-[34px] px-2.5 py-1 text-xs font-mono font-bold rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-400 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {freq} Hz
                </button>
              );
            })}
          </div>
        </div>

        {/* Pole Count Selector (2P to 12P) */}
        <div className="md:col-span-6 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Número de Polos Selecionado (P)
          </span>
          <div
            role="group"
            aria-label="Selecionar número de polos"
            className="grid grid-cols-6 gap-1 p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-md"
          >
            {POLE_OPTIONS.map((poleOption) => {
              const active = poles === poleOption;
              return (
                <button
                  key={poleOption}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePolesChange(poleOption)}
                  className={`min-h-[34px] px-2 py-1 text-xs font-mono font-bold rounded cursor-pointer transition-colors ${
                    active
                      ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-xs'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {poleOption}P
                </button>
              );
            })}
          </div>
        </div>

        {/* Rotor / Nameplate RPM Input */}
        <div className="md:col-span-3 space-y-1.5">
          <label
            htmlFor={`sync-slip-rpm-${motor.id}`}
            className="block text-xs font-semibold text-slate-700 dark:text-zinc-300"
          >
            Rotação na Placa (RPM)
          </label>
          <div className="relative">
            <input
              id={`sync-slip-rpm-${motor.id}`}
              type="text"
              inputMode="decimal"
              value={rotorRpmInput}
              onChange={(e) => setRotorRpmInput(e.target.value)}
              placeholder={`Ex: ${motor.rpm}`}
              className="w-full min-h-[42px] pl-3.5 pr-12 py-2 text-sm font-mono font-semibold tabular-nums bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400 dark:text-zinc-500 pointer-events-none">
              RPM
            </span>
          </div>
        </div>
      </div>

      {/* Output Readout Strip 1: Synchronous Speed & Slip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50">
        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Rotação Síncrona (Ns)
          </span>
          <span className="text-xl font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {calculation.syncRpm} RPM
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            120 × {frequencyHz} Hz ÷ {poles} polos
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Deslizamento (s%)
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
            {calculation.slipPercent.toFixed(2).replace('.', ',')}%
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            (Ns − Nr) ÷ Ns × 100
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Queda de Rotação (Δn)
          </span>
          <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {Math.round(calculation.slipRpm)} RPM
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            {calculation.syncRpm} − {Math.round(calculation.validRotorRpm)} RPM
          </span>
        </div>

        <div className="p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 block">
            Frequência no Rotor (fr)
          </span>
          <span className="text-xl font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {calculation.rotorFrequencyHz.toFixed(2).replace('.', ',')} Hz
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
            fr = s × {frequencyHz} Hz
          </span>
        </div>
      </div>

      {/* Dedicated Real Speed Estimator by Power (CV) & Applied Voltage (V) */}
      <div className="bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 rounded-lg p-3.5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <h4 className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                Simulador de Velocidade Real Pós-Rebobinamento por Potência (CV) e Tensão (V)
              </h4>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
              Valide a rotação real esperada no tacômetro considerando o escorregamento nominal típico da potência e a variação quadrática com a tensão aplicada (<span className="font-mono">s_real = s_nom × (V_nom / V_rede)² × Carga</span>).
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              setRotorRpmInput(String(calculation.realEstimatedRpm))
            }
            className="min-h-[30px] px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              Usar Velocidade Real ({calculation.realEstimatedRpm} RPM)
            </span>
          </button>
        </div>

        {/* Controls for Power (CV), Nominal Voltage (V), Applied Voltage (V), and Load Regime */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          {/* Power CV */}
          <div className="lg:col-span-2 space-y-1">
            <label
              htmlFor={`real-rpm-cv-${motor.id}`}
              className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300"
            >
              Potência (CV)
            </label>
            <div className="relative">
              <input
                id={`real-rpm-cv-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={powerCvInput}
                onChange={(e) => setPowerCvInput(e.target.value)}
                className="w-full min-h-[36px] pl-3 pr-9 py-1 text-xs font-mono font-semibold tabular-nums bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 pointer-events-none">
                CV
              </span>
            </div>
          </div>

          {/* Nominal Voltage Selector */}
          <div className="lg:col-span-4 space-y-1">
            <span className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
              Tensão Nominal do Fechamento (Vnom)
            </span>
            <div
              role="group"
              aria-label="Selecionar tensão nominal do motor"
              className="grid grid-cols-5 gap-1 p-0.5 bg-slate-200/70 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded"
            >
              {VOLTAGE_NOMINAL_OPTIONS.map((vNom) => {
                const active = nominalVoltageV === vNom;
                return (
                  <button
                    key={vNom}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleNominalVoltageChange(vNom)}
                    className={`min-h-[30px] px-1.5 py-0.5 text-[11px] font-mono font-bold rounded cursor-pointer transition-colors ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-amber-700 dark:text-amber-400 shadow-xs'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {vNom}V
                  </button>
                );
              })}
            </div>
          </div>

          {/* Applied Supply Voltage Input */}
          <div className="lg:col-span-2 space-y-1">
            <label
              htmlFor={`real-rpm-vapp-${motor.id}`}
              className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300"
            >
              Tensão na Rede (V)
            </label>
            <div className="relative">
              <input
                id={`real-rpm-vapp-${motor.id}`}
                type="text"
                inputMode="decimal"
                value={appliedVoltageInput}
                onChange={(e) => setAppliedVoltageInput(e.target.value)}
                className="w-full min-h-[36px] pl-3 pr-7 py-1 text-xs font-mono font-semibold tabular-nums bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400 pointer-events-none">
                V
              </span>
            </div>
          </div>

          {/* Load Regime Selector */}
          <div className="lg:col-span-4 space-y-1">
            <span className="block text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
              Regime de Carga na Validação
            </span>
            <div
              role="group"
              aria-label="Selecionar regime de carga para cálculo da velocidade real"
              className="grid grid-cols-4 gap-1 p-0.5 bg-slate-200/70 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded"
            >
              {LOAD_REGIME_OPTIONS.map((reg) => {
                const active = loadPercent === reg.id;
                return (
                  <button
                    key={reg.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLoadPercent(reg.id)}
                    className={`min-h-[30px] px-1.5 py-0.5 text-[10px] font-semibold rounded truncate cursor-pointer transition-colors ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-xs'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {reg.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4-Column Real Speed Validation Readout */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-zinc-800 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="p-3">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Velocidade Real Estimada
            </span>
            <span className="text-lg font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {calculation.realEstimatedRpm} RPM
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              {calculation.effectiveCv} CV · {calculation.effectiveAppliedV}V (
              {loadPercent <= 10 ? 'Vazio' : `${loadPercent}% carga`})
            </span>
          </div>

          <div className="p-3">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Escorregamento Real (s_real)
            </span>
            <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {calculation.correctedSlipPct.toFixed(2).replace('.', ',')}%
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              Base nominal 100%: {calculation.typicalFullLoadSlipPct
                .toFixed(2)
                .replace('.', ',')}%
            </span>
          </div>

          <div className="p-3">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Faixa Esperada em Vazio
            </span>
            <span className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {calculation.noLoadEstimatedRpm} – {calculation.syncRpm - 2} RPM
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              Teste de bancada sem carga
            </span>
          </div>

          <div className="p-3">
            <span className="text-[11px] text-slate-500 dark:text-zinc-400 block">
              Em Plena Carga @ {calculation.effectiveAppliedV}V
            </span>
            <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
              {calculation.fullLoadAtAppliedVRpm} RPM
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block mt-0.5">
              Variação V:{' '}
              {calculation.voltageDeviationPct >= 0 ? '+' : ''}
              {calculation.voltageDeviationPct.toFixed(1).replace('.', ',')}%
            </span>
          </div>
        </div>
      </div>

      {/* Diagnostic Footer & Quick Reference */}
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
          {calculation.statusNote}
        </p>

        <div className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 shrink-0 tabular-nums">
          Ref. {frequencyHz} Hz: 2P={Math.round((120 * frequencyHz) / 2)} · 4P=
          {Math.round((120 * frequencyHz) / 4)} · 6P=
          {Math.round((120 * frequencyHz) / 6)} · 8P=
          {Math.round((120 * frequencyHz) / 8)} RPM
        </div>
      </div>
    </section>
  );
};

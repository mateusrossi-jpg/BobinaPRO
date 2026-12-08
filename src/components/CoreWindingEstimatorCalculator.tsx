import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Cpu, RotateCcw } from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { formatPtNumber } from '../lib/wireGauge';
import { parseInitialVoltageAndConnection } from '../lib/voltageFrequencyConverter';
import {
  estimateWindingFromCore,
  type CoreConnectionType,
  type CoreLayerType,
  type CorePhaseType,
  type SteelClassType,
} from '../lib/coreWindingEstimator';

interface CoreWindingEstimatorCalculatorProps {
  motor: MotorSpec;
}

function inferLayerType(windingType?: string): CoreLayerType {
  const txt = (windingType || '').toLowerCase();
  if (txt.includes('única') || txt.includes('unica') || txt.includes('concêntric') || txt.includes('concentric')) {
    return 'single';
  }
  return 'double';
}

function inferParallelBranches(internalConnection?: string): number {
  const txt = (internalConnection || '').toLowerCase();
  if (txt.includes('4 paralelo')) return 4;
  if (txt.includes('2 paralelo') || txt.includes('duplo')) return 2;
  return 1;
}

function parseFirstCurrent(currentA?: string): string {
  if (!currentA) return '';
  const match = currentA.replace(',', '.').match(/\d+(?:\.\d+)?/);
  return match ? match[0] : '';
}

export const CoreWindingEstimatorCalculator: React.FC<
  CoreWindingEstimatorCalculatorProps
> = ({ motor }) => {
  const initVoltageConn = useMemo(
    () => parseInitialVoltageAndConnection(motor),
    [motor]
  );

  const [phaseType, setPhaseType] = useState<CorePhaseType>(motor.phaseType);
  const [boreDiameterInput, setBoreDiameterInput] = useState<string>(
    String(motor.boreDiameterMm && motor.boreDiameterMm > 0 ? motor.boreDiameterMm : 90)
  );
  const [coreLengthInput, setCoreLengthInput] = useState<string>(
    String(motor.coreLengthMm && motor.coreLengthMm > 0 ? motor.coreLengthMm : 100)
  );
  const [slotsInput, setSlotsInput] = useState<string>(
    String(motor.slots > 0 ? motor.slots : 36)
  );
  const [polesInput, setPolesInput] = useState<string>(
    String(motor.poles >= 2 ? motor.poles : 4)
  );
  const [voltageInput, setVoltageInput] = useState<string>(String(initVoltageConn.v1));
  const [frequencyInput, setFrequencyInput] = useState<string>(
    String(motor.frequencyHz === 50 ? 50 : 60)
  );
  const [connection, setConnection] = useState<CoreConnectionType>(initVoltageConn.conn1);
  const [parallelBranchesInput, setParallelBranchesInput] = useState<string>(
    String(inferParallelBranches(motor.internalConnection))
  );
  const [layerType, setLayerType] = useState<CoreLayerType>(() =>
    inferLayerType(motor.windingType)
  );
  const [steelClass, setSteelClass] = useState<SteelClassType>('padrao');
  const [customBgInput, setCustomBgInput] = useState<string>('0.76');
  const [customKwInput, setCustomKwInput] = useState<string>('');
  const [powerCvInput, setPowerCvInput] = useState<string>(
    motor.powerCv > 0 ? String(motor.powerCv) : ''
  );
  const [currentAInput, setCurrentAInput] = useState<string>(() =>
    parseFirstCurrent(motor.currentA)
  );
  const [densityJInput, setDensityJInput] = useState<string>('5.5');

  const resetFromMotor = () => {
    const vc = parseInitialVoltageAndConnection(motor);
    setPhaseType(motor.phaseType);
    setBoreDiameterInput(
      String(motor.boreDiameterMm && motor.boreDiameterMm > 0 ? motor.boreDiameterMm : 90)
    );
    setCoreLengthInput(
      String(motor.coreLengthMm && motor.coreLengthMm > 0 ? motor.coreLengthMm : 100)
    );
    setSlotsInput(String(motor.slots > 0 ? motor.slots : 36));
    setPolesInput(String(motor.poles >= 2 ? motor.poles : 4));
    setVoltageInput(String(vc.v1));
    setFrequencyInput(String(motor.frequencyHz === 50 ? 50 : 60));
    setConnection(vc.conn1);
    setParallelBranchesInput(String(inferParallelBranches(motor.internalConnection)));
    setLayerType(inferLayerType(motor.windingType));
    setSteelClass('padrao');
    setCustomBgInput('0.76');
    setCustomKwInput('');
    setPowerCvInput(motor.powerCv > 0 ? String(motor.powerCv) : '');
    setCurrentAInput(parseFirstCurrent(motor.currentA));
    setDensityJInput('5.5');
  };

  useEffect(() => {
    resetFromMotor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motor.id]);

  const handlePhaseChange = (nextPhase: CorePhaseType) => {
    setPhaseType(nextPhase);
    if (nextPhase === 'monofasico') {
      setConnection('single');
    } else if (connection === 'single') {
      setConnection('delta');
    }
  };

  const result = useMemo(() => {
    const boreDiameterMm = Number(boreDiameterInput.replace(',', '.'));
    const coreLengthMm = Number(coreLengthInput.replace(',', '.'));
    const slots = Math.round(Number(slotsInput));
    const poles = Math.round(Number(polesInput));
    const voltageV = Number(voltageInput.replace(',', '.'));
    const frequencyHz = Number(frequencyInput);
    const parallelBranches = Math.round(Number(parallelBranchesInput)) || 1;
    const customBgTesla = Number(customBgInput.replace(',', '.'));
    const parsedKw = Number(customKwInput.replace(',', '.'));
    const parsedPowerCv = Number(powerCvInput.replace(',', '.'));
    const parsedCurrentA = Number(currentAInput.replace(',', '.'));
    const parsedJ = Number(densityJInput.replace(',', '.'));

    return estimateWindingFromCore({
      phaseType,
      boreDiameterMm,
      coreLengthMm,
      slots,
      poles,
      voltageV,
      frequencyHz,
      connection,
      parallelBranches,
      layerType,
      steelClass,
      customBgTesla:
        steelClass === 'manual' && Number.isFinite(customBgTesla)
          ? customBgTesla
          : undefined,
      windingFactorKw:
        customKwInput.trim() && Number.isFinite(parsedKw) && parsedKw > 0
          ? parsedKw
          : undefined,
      powerCv:
        powerCvInput.trim() && Number.isFinite(parsedPowerCv) && parsedPowerCv > 0
          ? parsedPowerCv
          : undefined,
      currentA:
        currentAInput.trim() && Number.isFinite(parsedCurrentA) && parsedCurrentA > 0
          ? parsedCurrentA
          : undefined,
      currentDensityJ:
        Number.isFinite(parsedJ) && parsedJ > 0 ? parsedJ : 5.5,
    });
  }, [
    phaseType,
    boreDiameterInput,
    coreLengthInput,
    slotsInput,
    polesInput,
    voltageInput,
    frequencyInput,
    connection,
    parallelBranchesInput,
    layerType,
    steelClass,
    customBgInput,
    customKwInput,
    powerCvInput,
    currentAInput,
    densityJInput,
  ]);

  const missingCoreDimensionsInSheet =
    !motor.boreDiameterMm || !motor.coreLengthMm;

  return (
    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xs min-w-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-tight">
              Estimativa de Enrolamento por Núcleo (Do Zero)
            </h3>
            <p className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 mt-0.5">
              Cálculo eletromagnético via medidas Di × L do pacote do estator
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetFromMotor}
          className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restaurar Ficha</span>
        </button>
      </div>

      <div className="p-4 space-y-4 min-w-0">
        {missingCoreDimensionsInSheet && (
          <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-300">
            Esta ficha não traz <span className="font-mono font-semibold">Di</span> ou <span className="font-mono font-semibold">L</span> cadastrados — ajuste as dimensões medidas com paquímetro/trena no estator abaixo.
          </div>
        )}

        {/* Group 1: Core Geometry & Topology */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Diâmetro Interno Di (mm)
            </label>
            <input
              type="number"
              min={15}
              step="any"
              value={boreDiameterInput}
              onChange={(e) => setBoreDiameterInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Pacote L (mm)
            </label>
            <input
              type="number"
              min={15}
              step="any"
              value={coreLengthInput}
              onChange={(e) => setCoreLengthInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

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
        </div>

        {/* Group 2: Electrical & Winding Settings */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Sistema
            </label>
            <select
              value={phaseType}
              onChange={(e) => handlePhaseChange(e.target.value as CorePhaseType)}
              className="w-full min-h-[38px] px-2.5 text-xs sm:text-sm font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value="trifasico">Trifásico (3~)</option>
              <option value="monofasico">Monofásico (1~)</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Tensão (V)
            </label>
            <input
              type="number"
              min={12}
              step="any"
              value={voltageInput}
              onChange={(e) => setVoltageInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Frequência
            </label>
            <select
              value={frequencyInput}
              onChange={(e) => setFrequencyInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value="60">60 Hz</option>
              <option value="50">50 Hz</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Ligação
            </label>
            <select
              value={connection}
              onChange={(e) => setConnection(e.target.value as CoreConnectionType)}
              className="w-full min-h-[38px] px-2.5 text-xs sm:text-sm font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              {phaseType === 'trifasico' ? (
                <>
                  <option value="delta">Triângulo (Δ)</option>
                  <option value="star">Estrela (Y)</option>
                </>
              ) : (
                <option value="single">Monofásico (1~)</option>
              )}
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Camadas
            </label>
            <select
              value={layerType}
              onChange={(e) => setLayerType(e.target.value as CoreLayerType)}
              className="w-full min-h-[38px] px-2.5 text-xs sm:text-sm font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value="double">Dupla Camada</option>
              <option value="single">Camada Única</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Ramos Paralelos (a)
            </label>
            <select
              value={parallelBranchesInput}
              onChange={(e) => setParallelBranchesInput(e.target.value)}
              className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              {[1, 2, 3, 4, 6].map((a) => (
                <option key={a} value={a}>
                  {a === 1 ? '1 (Série)' : `${a} Paralelos`}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Qualidade da Chapa
            </label>
            <select
              value={steelClass}
              onChange={(e) => setSteelClass(e.target.value as SteelClassType)}
              className="w-full min-h-[38px] px-2.5 text-xs sm:text-sm font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
            >
              <option value="antigo">Chapa Antiga</option>
              <option value="padrao">Chapa Padrão</option>
              <option value="alto_rendimento">Alto Rendimento (IR3)</option>
              <option value="manual">Bg Manual (T)</option>
            </select>
          </div>

          {steelClass === 'manual' ? (
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Bg Manual (0,50–0,95 T)
              </label>
              <input
                type="number"
                min={0.5}
                max={0.95}
                step={0.01}
                value={customBgInput}
                onChange={(e) => setCustomBgInput(e.target.value)}
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-amber-400 dark:border-amber-600 rounded-lg"
              />
            </div>
          ) : (
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Fator kw (opcional)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={customKwInput}
                onChange={(e) => setCustomKwInput(e.target.value)}
                placeholder={layerType === 'single' ? '0,955' : '0,920'}
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          )}
        </div>

        {/* Group 3: Wire Gauge Estimation Inputs (Optional Current / CV + Density J) */}
        <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
            Dimensionamento do Condutor (opcional: informe Corrente ou CV)
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Corrente In (A)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={currentAInput}
                onChange={(e) => setCurrentAInput(e.target.value)}
                placeholder="Ex: 8,35"
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Potência (CV)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={powerCvInput}
                onChange={(e) => setPowerCvInput(e.target.value)}
                placeholder="Ex: 3"
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Densidade J (A/mm²)
              </label>
              <input
                type="number"
                min={4}
                max={7}
                step={0.1}
                value={densityJInput}
                onChange={(e) => setDensityJInput(e.target.value)}
                className="w-full min-h-[38px] px-2.5 text-sm font-mono font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Results */}
        {!result ? (
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-xs text-zinc-600 dark:text-zinc-400 text-center">
            Informe medidas físicas válidas (Di, L, ranhuras, polos e tensão) para estimar o enrolamento.
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Highlighted Turns + Safety Band + Magnetic Flux */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-950 border border-zinc-800 text-white">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400 block">
                  Espiras / Bobina Estimadas
                </span>
                <span className="mt-1 text-2xl font-mono font-bold text-amber-400 tabular-nums block">
                  {result.turnsPerCoil} esp.
                </span>
                <span className="mt-0.5 text-[11px] font-mono text-zinc-400 block tabular-nums">
                  {result.coilsPerPhase} bobinas/fase · {Math.round(result.turnsPerPhase)} esp./fase
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Faixa de Segurança (±8% Bg)
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1 text-center font-mono tabular-nums">
                  <div className="p-1.5 rounded bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                    <span className="text-[10px] font-sans font-semibold text-sky-900 dark:text-sky-300 block">
                      Conserv.
                    </span>
                    <span className="text-sm font-bold text-sky-950 dark:text-sky-200">
                      {result.conservativeTurns}
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700">
                    <span className="text-[10px] font-sans font-semibold text-amber-900 dark:text-amber-300 block">
                      Nominal
                    </span>
                    <span className="text-sm font-bold text-amber-950 dark:text-amber-200">
                      {result.turnsPerCoil}
                    </span>
                  </div>
                  <div className="p-1.5 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800">
                    <span className="text-[10px] font-sans font-semibold text-rose-900 dark:text-rose-300 block">
                      Compacto
                    </span>
                    <span className="text-sm font-bold text-rose-950 dark:text-rose-200">
                      {result.aggressiveTurns}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-700">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                  Fluxo Polar Φp & Indução Bg
                </span>
                <span className="mt-1 text-xl font-mono font-bold text-zinc-950 dark:text-zinc-100 tabular-nums block">
                  {formatPtNumber(result.fluxMwb, 2)} mWb
                </span>
                <span className="mt-0.5 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 block tabular-nums">
                  Bg = {formatPtNumber(result.bgTesla, 2)} T · kw = {formatPtNumber(result.kw, 3)}
                </span>
              </div>
            </div>

            {/* Wire Gauge Suggestions */}
            {result.wireEstimate && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    Sugestão de Fio AWG (Seção alvo: {formatPtNumber(result.wireEstimate.requiredAreaMm2, 3)} mm²)
                  </h4>
                  <span className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                    In {formatPtNumber(result.wireEstimate.effectiveCurrentA, 2)} A (
                    {result.wireEstimate.currentSource === 'informed' ? 'informada' : 'estimada p/ CV'}) · Ifase{' '}
                    {formatPtNumber(result.wireEstimate.iPhaseA, 2)} A
                  </span>
                </div>

                <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
                  {result.wireEstimate.suggestions.map((sug, idx) => {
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
            )}

            {/* Mandatory Engineering Bench Warning */}
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Atenção obrigatória de bancada:</strong> este cálculo depende da qualidade e do fator de empilhamento da chapa siliciosa (<span className="font-mono font-semibold">Bg</span>). Ao rebobinar um motor sem ficha original, é obrigatório <strong>medir a corrente em vazio (I₀) na bancada</strong> (tipicamente 25%–50% da In em trifásicos) antes da impregnação definitiva e liberação do equipamento.
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

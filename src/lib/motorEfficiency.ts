import type { MotorSpec } from '../types/motor';

export interface VoltageCurrentPair {
  voltageV: number;
  currentA: number;
  label: string;
}

export interface EfficiencyInput {
  voltageV: number;
  nominalCurrentA: number;
  noLoadCurrentA: number;
  loadCurrentA: number;
  powerFactor: number;
  measuredLoadRpm: number;
}

export type NormalityStatus = 'normal' | 'atencao' | 'critico';

export interface EfficiencyAnalysisResult {
  // Reference benchmarks for this motor
  synchronousRpm: number;
  nominalPowerKw: number;
  nominalPowerCv: number;
  expectedNoLoadMinPct: number;
  expectedNoLoadMaxPct: number;
  expectedNoLoadTypicalA: number;
  referenceEfficiencyPct: number;
  referencePowerFactor: number;

  // Measured / Calculated metrics
  noLoadRatioPct: number;
  loadFactorPct: number;
  electricalInputKw: number;
  apparentPowerKva: number;
  estimatedLossesKw: number;
  estimatedOutputKw: number;
  estimatedOutputCv: number;
  estimatedEfficiencyPct: number;
  efficiencyDeltaPct: number;
  slipPct: number;
  nominalSlipPct: number;

  // Diagnostics
  noLoadStatus: NormalityStatus;
  noLoadDiagnosis: string;
  loadStatus: NormalityStatus;
  loadDiagnosis: string;
  efficiencyStatus: NormalityStatus;
  efficiencyDiagnosis: string;
  overallStatus: NormalityStatus;
  overallTitle: string;
  overallSummary: string;
}

/**
 * Extracts voltage/current pairs from strings like "220/380V" and "8.10 / 4.68 A"
 */
export function extractVoltageCurrentPairs(motor: MotorSpec): VoltageCurrentPair[] {
  const vMatches = motor.voltage.match(/\d{3}/g) || [];
  const voltages = Array.from(
    new Set(vMatches.map((v) => Number(v)).filter((v) => v >= 100 && v <= 1000))
  );

  if (voltages.length === 0) {
    voltages.push(220);
  }

  const cMatches = motor.currentA
    ? motor.currentA.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g) || []
    : [];
  const currents = cMatches.map((c) => Number(c)).filter((c) => c > 0 && c < 2000);

  const refBench = getReferenceMotorBenchmarks(motor);
  const kw = motor.powerKw && motor.powerKw > 0 ? motor.powerKw : motor.powerCv * 0.7355;

  return voltages.map((v, idx) => {
    let current = currents[idx];
    if (!current || !Number.isFinite(current)) {
      if (currents.length === 1 && idx > 0) {
        current = (currents[0] * voltages[0]) / v;
      } else {
        const phaseMultiplier = motor.phaseType === 'trifasico' ? Math.sqrt(3) : 1;
        current =
          (kw * 1000) /
          (phaseMultiplier * v * (refBench.referenceEfficiencyPct / 100) * refBench.referencePowerFactor);
      }
    }
    const roundedA = Math.round(current * 100) / 100;
    return {
      voltageV: v,
      currentA: roundedA,
      label: `${v} V (${roundedA.toFixed(2).replace('.', ',')} A)`,
    };
  });
}

export function getReferenceMotorBenchmarks(motor: MotorSpec): {
  expectedNoLoadMinPct: number;
  expectedNoLoadMaxPct: number;
  typicalNoLoadPct: number;
  referenceEfficiencyPct: number;
  referencePowerFactor: number;
} {
  const cv = Math.max(0.16, motor.powerCv || 1);
  const poles = motor.poles || 4;

  // Expected no-load current % (I0 / In) by polarity and phase type
  let expectedNoLoadMinPct = 30;
  let expectedNoLoadMaxPct = 55;
  let typicalNoLoadPct = 42;

  if (motor.phaseType === 'monofasico') {
    expectedNoLoadMinPct = 45;
    expectedNoLoadMaxPct = 72;
    typicalNoLoadPct = 56;
  } else if (poles <= 2) {
    expectedNoLoadMinPct = 24;
    expectedNoLoadMaxPct = 45;
    typicalNoLoadPct = 33;
  } else if (poles === 4) {
    expectedNoLoadMinPct = 30;
    expectedNoLoadMaxPct = 55;
    typicalNoLoadPct = 42;
  } else if (poles === 6) {
    expectedNoLoadMinPct = 38;
    expectedNoLoadMaxPct = 65;
    typicalNoLoadPct = 50;
  } else {
    expectedNoLoadMinPct = 45;
    expectedNoLoadMaxPct = 72;
    typicalNoLoadPct = 58;
  }

  // Small frame motors (< 1.5 CV) naturally have higher magnetizing current ratio
  if (cv <= 0.75 && motor.phaseType === 'trifasico') {
    expectedNoLoadMinPct += 5;
    expectedNoLoadMaxPct += 10;
    typicalNoLoadPct += 7;
  }

  // Expected nominal efficiency (%) per IEC / NBR 17094 typical induction motor curves
  let baseEta = 84.0;
  if (cv <= 0.33) baseEta = 68.0;
  else if (cv <= 0.5) baseEta = 73.0;
  else if (cv <= 0.75) baseEta = 76.5;
  else if (cv <= 1.0) baseEta = 79.5;
  else if (cv <= 1.5) baseEta = 81.5;
  else if (cv <= 2.0) baseEta = 83.5;
  else if (cv <= 3.0) baseEta = 85.5;
  else if (cv <= 5.0) baseEta = 87.5;
  else if (cv <= 7.5) baseEta = 89.0;
  else if (cv <= 10) baseEta = 90.2;
  else if (cv <= 15) baseEta = 91.0;
  else if (cv <= 25) baseEta = 92.2;
  else baseEta = 93.2;

  if (motor.phaseType === 'monofasico') {
    baseEta = Math.max(60, baseEta - 7.5);
  } else if (poles >= 6) {
    baseEta = Math.max(66, baseEta - 2.5);
  }

  // Expected nominal power factor (cos phi)
  let basePf = 0.82;
  if (poles <= 2) basePf = cv >= 5 ? 0.87 : 0.84;
  else if (poles === 4) basePf = cv >= 5 ? 0.83 : 0.79;
  else if (poles === 6) basePf = cv >= 5 ? 0.77 : 0.73;
  else basePf = 0.70;

  if (motor.phaseType === 'monofasico') {
    basePf = motor.capacitorSpec?.toLowerCase().includes('permanente') ? 0.88 : 0.76;
  }

  return {
    expectedNoLoadMinPct,
    expectedNoLoadMaxPct,
    typicalNoLoadPct,
    referenceEfficiencyPct: Math.round(baseEta * 10) / 10,
    referencePowerFactor: Math.round(basePf * 100) / 100,
  };
}

export function analyzeMotorEfficiency(
  motor: MotorSpec,
  input: EfficiencyInput
): EfficiencyAnalysisResult | null {
  const {
    voltageV,
    nominalCurrentA,
    noLoadCurrentA,
    loadCurrentA,
    powerFactor,
    measuredLoadRpm,
  } = input;

  if (
    !Number.isFinite(voltageV) ||
    voltageV <= 0 ||
    !Number.isFinite(nominalCurrentA) ||
    nominalCurrentA <= 0 ||
    !Number.isFinite(noLoadCurrentA) ||
    noLoadCurrentA < 0 ||
    !Number.isFinite(loadCurrentA) ||
    loadCurrentA <= 0 ||
    !Number.isFinite(powerFactor) ||
    powerFactor <= 0.1 ||
    powerFactor > 1
  ) {
    return null;
  }

  const benchmarks = getReferenceMotorBenchmarks(motor);
  const synchronousRpm = Math.round((120 * motor.frequencyHz) / motor.poles);
  const nominalPowerCv = motor.powerCv;
  const nominalPowerKw =
    motor.powerKw && motor.powerKw > 0
      ? motor.powerKw
      : Math.round(motor.powerCv * 0.7355 * 100) / 100;

  const expectedNoLoadTypicalA =
    Math.round(((nominalCurrentA * benchmarks.typicalNoLoadPct) / 100) * 100) / 100;

  const noLoadRatioPct = (noLoadCurrentA / nominalCurrentA) * 100;
  const loadFactorPct = (loadCurrentA / nominalCurrentA) * 100;

  const phaseSqrt = motor.phaseType === 'trifasico' ? Math.sqrt(3) : 1;
  const apparentPowerKva = (phaseSqrt * voltageV * loadCurrentA) / 1000;
  const electricalInputKw = apparentPowerKva * powerFactor;

  // Loss segregation estimation:
  // Nominal total losses at 100% load based on reference efficiency
  const refEta = benchmarks.referenceEfficiencyPct / 100;
  const nominalElectricalKw = nominalPowerKw / refEta;
  const nominalTotalLossesKw = Math.max(0.03, nominalElectricalKw - nominalPowerKw);

  // Split nominal losses into core/mechanical (~38%) and Joule I²R losses (~62%)
  // If no-load current is abnormally high, core/magnetizing losses increase proportionally
  const noLoadPenaltyRatio = Math.max(
    0.75,
    noLoadRatioPct / Math.max(20, benchmarks.typicalNoLoadPct)
  );
  const coreAndMechLossesKw =
    nominalTotalLossesKw * 0.38 * Math.pow(noLoadPenaltyRatio, 1.35);

  const copperLoadRatio = loadCurrentA / nominalCurrentA;
  const jouleLossesKw =
    nominalTotalLossesKw * 0.62 * Math.pow(copperLoadRatio, 2);

  const estimatedLossesKw = coreAndMechLossesKw + jouleLossesKw;
  const estimatedOutputKw = Math.max(0, electricalInputKw - estimatedLossesKw);
  const estimatedOutputCv = estimatedOutputKw / 0.7355;

  const rawEfficiencyPct =
    electricalInputKw > 0 ? (estimatedOutputKw / electricalInputKw) * 100 : 0;
  const estimatedEfficiencyPct = Math.min(96.5, Math.max(15, rawEfficiencyPct));
  const efficiencyDeltaPct = estimatedEfficiencyPct - benchmarks.referenceEfficiencyPct;

  const validRpm =
    Number.isFinite(measuredLoadRpm) &&
    measuredLoadRpm > 0 &&
    measuredLoadRpm <= synchronousRpm
      ? measuredLoadRpm
      : motor.rpm;
  const slipPct = ((synchronousRpm - validRpm) / synchronousRpm) * 100;
  const nominalSlipPct = ((synchronousRpm - motor.rpm) / synchronousRpm) * 100;

  // 1. No-load current diagnosis
  let noLoadStatus: NormalityStatus = 'normal';
  let noLoadDiagnosis = `Dentro da faixa normal (${benchmarks.expectedNoLoadMinPct}% a ${benchmarks.expectedNoLoadMaxPct}% de In) para ${motor.poles} polos.`;

  if (noLoadRatioPct < benchmarks.expectedNoLoadMinPct - 5) {
    noLoadStatus = 'atencao';
    noLoadDiagnosis =
      'Corrente em vazio abaixo do típico. Verifique se o motor foi fechado para tensão superior (ex: 380V ligado em 220V) ou se recebeu espiras acima do original.';
  } else if (noLoadRatioPct > benchmarks.expectedNoLoadMaxPct + 10) {
    noLoadStatus = 'critico';
    noLoadDiagnosis =
      'Corrente em vazio muito elevada (saturação magnética). Suspeita de menos espiras que o original, ligação incorreta, entreferro excessivo (rotor torneado) ou núcleo danificado.';
  } else if (noLoadRatioPct > benchmarks.expectedNoLoadMaxPct) {
    noLoadStatus = 'atencao';
    noLoadDiagnosis =
      'Corrente em vazio ligeiramente acima da faixa típica. Conferir tensão da rede de ensaio e temperatura do estator.';
  }

  // 2. Load current diagnosis
  let loadStatus: NormalityStatus = 'normal';
  let loadDiagnosis = 'Motor operando dentro do limite nominal de corrente de placa.';

  if (loadCurrentA <= noLoadCurrentA * 1.03) {
    loadStatus = 'atencao';
    loadDiagnosis =
      'Corrente de carga igual ou muito próxima da corrente em vazio (motor praticamente sem carga acoplada no eixo).';
  } else if (loadFactorPct > 115) {
    loadStatus = 'critico';
    loadDiagnosis =
      'Sobrecarga severa (> 115% de In). Risco de sobreaquecimento e queima do enrolamento; aliviar carga mecânica ou verificar travamento.';
  } else if (loadFactorPct > 100) {
    loadStatus = 'atencao';
    loadDiagnosis =
      'Operando acima da corrente nominal (faixa de Fator de Serviço 100%–115%). Monitorar elevação de temperatura.';
  } else if (loadFactorPct < 45) {
    loadStatus = 'normal';
    loadDiagnosis =
      'Motor operando com carga parcial leve (< 45% de In); o rendimento e o fator de potência ficam naturalmente menores que a plena carga.';
  }

  // 3. Efficiency diagnosis
  let efficiencyStatus: NormalityStatus = 'normal';
  let efficiencyDiagnosis = `Rendimento estimado compatível com o padrão da carcaça ${motor.frame} (${benchmarks.referenceEfficiencyPct.toFixed(1).replace('.', ',')}%).`;

  if (efficiencyDeltaPct < -6.5) {
    efficiencyStatus = 'critico';
    efficiencyDiagnosis =
      'Rendimento estimado bem abaixo do esperado. Perdas elevadas no ferro/cobre ou motor operando muito fora do ponto nominal.';
  } else if (efficiencyDeltaPct < -3.0) {
    efficiencyStatus = 'atencao';
    efficiencyDiagnosis =
      'Rendimento ligeiramente reduzido em relação ao catálogo (comum em carga parcial ou quando I₀ está elevada).';
  }

  // Overall normality synthesis
  let overallStatus: NormalityStatus = 'normal';
  if (
    noLoadStatus === 'critico' ||
    loadStatus === 'critico' ||
    efficiencyStatus === 'critico'
  ) {
    overallStatus = 'critico';
  } else if (
    noLoadStatus === 'atencao' ||
    loadStatus === 'atencao' ||
    efficiencyStatus === 'atencao'
  ) {
    overallStatus = 'atencao';
  }

  const overallTitle =
    overallStatus === 'normal'
      ? 'Motor Dentro da Normalidade Operacional'
      : overallStatus === 'atencao'
      ? 'Operação com Ressalvas — Verificar Parâmetros'
      : 'Fora da Normalidade — Investigar Antes de Liberar';

  const overallSummary =
    overallStatus === 'normal'
      ? `Relação vazio/nominal (${noLoadRatioPct.toFixed(1).replace('.', ',')}%) e carregamento (${loadFactorPct.toFixed(1).replace('.', ',')}%) compatíveis com motor ${motor.phaseType === 'trifasico' ? 'trifásico' : 'monofásico'} de ${motor.powerCv} CV (${motor.poles} polos).`
      : overallStatus === 'atencao'
      ? `${noLoadStatus !== 'normal' ? noLoadDiagnosis : loadStatus !== 'normal' ? loadDiagnosis : efficiencyDiagnosis}`
      : `${noLoadStatus === 'critico' ? noLoadDiagnosis : loadStatus === 'critico' ? loadDiagnosis : efficiencyDiagnosis}`;

  return {
    synchronousRpm,
    nominalPowerKw,
    nominalPowerCv,
    expectedNoLoadMinPct: benchmarks.expectedNoLoadMinPct,
    expectedNoLoadMaxPct: benchmarks.expectedNoLoadMaxPct,
    expectedNoLoadTypicalA,
    referenceEfficiencyPct: benchmarks.referenceEfficiencyPct,
    referencePowerFactor: benchmarks.referencePowerFactor,
    noLoadRatioPct,
    loadFactorPct,
    electricalInputKw,
    apparentPowerKva,
    estimatedLossesKw,
    estimatedOutputKw,
    estimatedOutputCv,
    estimatedEfficiencyPct,
    efficiencyDeltaPct,
    slipPct,
    nominalSlipPct,
    noLoadStatus,
    noLoadDiagnosis,
    loadStatus,
    loadDiagnosis,
    efficiencyStatus,
    efficiencyDiagnosis,
    overallStatus,
    overallTitle,
    overallSummary,
  };
}

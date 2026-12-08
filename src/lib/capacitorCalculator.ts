export type CapacitorMode = 'single_phase' | 'steinmetz';
export type SinglePhaseCapacitorRole = 'permanente' | 'partida';

export interface SinglePhaseCapacitorInput {
  powerCv: number;
  voltageV: number;
  frequencyHz: number;
  capacitorRole: SinglePhaseCapacitorRole;
}

export interface SinglePhaseCapacitorResult {
  mode: 'single_phase';
  powerCv: number;
  voltageV: number;
  frequencyHz: number;
  capacitorRole: SinglePhaseCapacitorRole;
  baseRunUf: number;
  minUf: number;
  maxUf: number;
  nominalUf: number;
  minVoltageRating: string;
  capacitorTypeLabel: string;
  warnings: string[];
}

export interface SteinmetzCapacitorInput {
  powerCv: number;
  voltageV: number;
  frequencyHz: number;
}

export interface SteinmetzCapacitorResult {
  mode: 'steinmetz';
  powerCv: number;
  powerKw: number;
  voltageV: number;
  frequencyHz: number;
  runUf: number;
  startMinUf: number;
  startMaxUf: number;
  effectiveCv: number;
  recommendedConnection: 'Triângulo (Δ)' | 'Estrela (Y)';
  minVoltageRating: string;
  warnings: string[];
}

/**
 * Estimates permanent (run) or start electrolytic capacitor range for single-phase motors.
 */
export function calculateSinglePhaseCapacitor(
  input: SinglePhaseCapacitorInput
): SinglePhaseCapacitorResult | null {
  const { powerCv, voltageV, frequencyHz, capacitorRole } = input;
  if (
    !Number.isFinite(powerCv) ||
    powerCv <= 0 ||
    !Number.isFinite(voltageV) ||
    voltageV <= 0 ||
    !Number.isFinite(frequencyHz) ||
    frequencyHz <= 0
  ) {
    return null;
  }

  const baseRunUf =
    powerCv * 28 * (60 / frequencyHz) * Math.pow(220 / voltageV, 2);

  if (capacitorRole === 'permanente') {
    const minUf = Math.max(1, Math.round(baseRunUf * 0.85));
    const maxUf = Math.max(minUf, Math.round(baseRunUf * 1.15));
    const nominalUf = Math.max(1, Math.round(baseRunUf));
    const minVoltageRating = voltageV <= 127 ? '250 VAC' : '400–450 VAC';

    return {
      mode: 'single_phase',
      powerCv,
      voltageV,
      frequencyHz,
      capacitorRole,
      baseRunUf,
      minUf,
      maxUf,
      nominalUf,
      minVoltageRating,
      capacitorTypeLabel: 'Capacitor Permanente (Óleo / Polipropileno)',
      warnings: [
        'Permanece ligado continuamente no enrolamento auxiliar durante o funcionamento; confira a corrente na fase auxiliar em vazio e em carga.',
      ],
    };
  }

  const minUf = Math.max(1, Math.round(baseRunUf * 3.5));
  const maxUf = Math.max(minUf, Math.round(baseRunUf * 5.0));
  const nominalUf = Math.max(1, Math.round(baseRunUf * 4.25));
  const minVoltageRating =
    voltageV <= 127 ? '110–125 VAC / 250 VAC' : '250–330 VAC';

  return {
    mode: 'single_phase',
    powerCv,
    voltageV,
    frequencyHz,
    capacitorRole,
    baseRunUf,
    minUf,
    maxUf,
    nominalUf,
    minVoltageRating,
    capacitorTypeLabel: 'Capacitor de Partida (Eletrolítico)',
    warnings: [
      'Uso estritamente intermitente: obrigatório desconectar pelo interruptor centrífugo ou relé de partida após o motor atingir ~75% da rotação nominal, sob risco de explosão ou queima do enrolamento auxiliar.',
    ],
  };
}

/**
 * Calculates Steinmetz capacitor sizing to run a 3-phase motor on a single-phase supply.
 */
export function calculateSteinmetzCapacitor(
  input: SteinmetzCapacitorInput
): SteinmetzCapacitorResult | null {
  const { powerCv, voltageV, frequencyHz } = input;
  if (
    !Number.isFinite(powerCv) ||
    powerCv <= 0 ||
    !Number.isFinite(voltageV) ||
    voltageV <= 0 ||
    !Number.isFinite(frequencyHz) ||
    frequencyHz <= 0
  ) {
    return null;
  }

  const powerKw = powerCv * 0.7355;
  const runUf = Math.max(
    1,
    Math.round(
      58 * powerKw * (60 / frequencyHz) * Math.pow(220 / voltageV, 2)
    )
  );
  const startMinUf = Math.max(1, Math.round(runUf * 2));
  const startMaxUf = Math.max(startMinUf, Math.round(runUf * 3));
  const effectiveCv = Number((powerCv * 0.7).toFixed(2));
  const recommendedConnection: 'Triângulo (Δ)' | 'Estrela (Y)' =
    voltageV <= 220 ? 'Triângulo (Δ)' : 'Estrela (Y)';
  const minVoltageRating =
    voltageV <= 127 ? '250 VAC' : voltageV <= 220 ? '400–450 VAC' : '500+ VAC';

  const warnings: string[] = [
    `Perda estimada de ~30% na potência útil (potência disponível ~${effectiveCv.toFixed(2).replace('.', ',')} CV para ${powerCv.toString().replace('.', ',')} CV nominais).`,
    'Torque de partida reduzido (~30% a 40% do nominal); para partida com carga, adicione capacitor auxiliar eletrolítico com relé/centrífugo ou inversor de frequência.',
    powerCv > 3
      ? 'Motor acima de 3 CV: evite ligação Steinmetz em cargas médias ou pesadas; utilize inversor de frequência monofásico → trifásico para preservar torque e corrente equilibrada.'
      : 'Recomendação prática: evite ligação Steinmetz acima de 3 CV ou em equipamentos de partida pesada (compressores, britadores, moinhos).',
  ];

  return {
    mode: 'steinmetz',
    powerCv,
    powerKw,
    voltageV,
    frequencyHz,
    runUf,
    startMinUf,
    startMaxUf,
    effectiveCv,
    recommendedConnection,
    minVoltageRating,
    warnings,
  };
}

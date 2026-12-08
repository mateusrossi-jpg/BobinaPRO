import { convertAreaMm2ToAwg } from './wireGauge';

export type CorePhaseType = 'trifasico' | 'monofasico';
export type CoreConnectionType = 'delta' | 'star' | 'single';
export type CoreLayerType = 'single' | 'double';
export type SteelClassType = 'antigo' | 'padrao' | 'alto_rendimento' | 'manual';

export interface CoreWindingEstimatorInput {
  phaseType: CorePhaseType;
  boreDiameterMm: number;
  coreLengthMm: number;
  slots: number;
  poles: number;
  voltageV: number;
  frequencyHz: number;
  connection: CoreConnectionType;
  parallelBranches?: number;
  layerType: CoreLayerType;
  steelClass: SteelClassType;
  customBgTesla?: number;
  windingFactorKw?: number;
  currentA?: number;
  powerCv?: number;
  currentDensityJ?: number;
}

export interface CoreWireSuggestion {
  strands: 1 | 2 | 3;
  awg: number;
  label: string;
  diameterMm: number;
  totalAreaMm2: number;
  errorPercent: number;
}

export interface CoreWindingEstimationResult {
  bgTesla: number;
  fluxWb: number;
  fluxMwb: number;
  vPhase: number;
  ke: number;
  ePhase: number;
  kw: number;
  turnsPerPhase: number;
  coilsPerPhase: number;
  parallelBranches: number;
  rawTurnsPerCoil: number;
  turnsPerCoil: number;
  conservativeTurns: number;
  aggressiveTurns: number;
  wireEstimate: {
    effectiveCurrentA: number;
    currentSource: 'informed' | 'estimated';
    iPhaseA: number;
    currentDensityJ: number;
    requiredAreaMm2: number;
    suggestions: CoreWireSuggestion[];
  } | null;
}

export const AIR_GAP_BG_TABLE: Record<
  '2P' | '4P' | '6P+',
  Record<Exclude<SteelClassType, 'manual'>, number>
> = {
  '2P': { antigo: 0.62, padrao: 0.68, alto_rendimento: 0.74 },
  '4P': { antigo: 0.68, padrao: 0.76, alto_rendimento: 0.84 },
  '6P+': { antigo: 0.70, padrao: 0.78, alto_rendimento: 0.86 },
};

/**
 * Returns realistic air-gap flux density Bg (Tesla) based on steel lamination class and polarity.
 */
export function getAirGapFluxDensityTesla(
  poles: number,
  steelClass: SteelClassType,
  customBgTesla?: number
): number {
  if (steelClass === 'manual') {
    if (typeof customBgTesla === 'number' && Number.isFinite(customBgTesla)) {
      return Math.min(0.95, Math.max(0.5, customBgTesla));
    }
    return 0.76;
  }

  const poleGroup: '2P' | '4P' | '6P+' =
    poles <= 2 ? '2P' : poles === 4 ? '4P' : '6P+';

  return AIR_GAP_BG_TABLE[poleGroup][steelClass];
}

/**
 * Estimates nominal line current (A) from shaft power (CV), voltage, polarity, and phase type.
 */
export function estimateNominalCurrentFromCv(
  powerCv: number,
  voltageV: number,
  poles: number,
  phaseType: CorePhaseType
): number {
  const kw = powerCv * 0.7355;
  let eta: number;
  if (phaseType === 'monofasico') {
    eta = powerCv < 1 ? 0.70 : powerCv < 2 ? 0.76 : 0.81;
  } else {
    eta =
      powerCv < 1
        ? 0.78
        : powerCv < 3
        ? 0.83
        : powerCv < 10
        ? 0.87
        : powerCv < 30
        ? 0.90
        : 0.92;
  }

  const pf =
    phaseType === 'monofasico'
      ? 0.82
      : poles <= 2
      ? 0.86
      : poles <= 4
      ? 0.83
      : 0.78;

  const phaseMult = phaseType === 'trifasico' ? Math.sqrt(3) : 1;
  return (kw * 1000) / (phaseMult * voltageV * eta * pf);
}

/**
 * Deterministic from-scratch stator winding estimator based on physical core dimensions (Di, L).
 */
export function estimateWindingFromCore(
  input: CoreWindingEstimatorInput
): CoreWindingEstimationResult | null {
  const {
    phaseType,
    boreDiameterMm,
    coreLengthMm,
    slots,
    poles,
    voltageV,
    frequencyHz,
    connection,
    layerType,
    steelClass,
    customBgTesla,
    windingFactorKw,
    currentA,
    powerCv,
    currentDensityJ = 5.5,
  } = input;

  const parallelBranches =
    typeof input.parallelBranches === 'number' &&
    Number.isFinite(input.parallelBranches) &&
    input.parallelBranches >= 1
      ? Math.round(input.parallelBranches)
      : 1;

  if (
    !Number.isFinite(boreDiameterMm) ||
    boreDiameterMm <= 10 ||
    !Number.isFinite(coreLengthMm) ||
    coreLengthMm <= 10 ||
    !Number.isFinite(slots) ||
    slots < 6 ||
    !Number.isFinite(poles) ||
    poles < 2 ||
    !Number.isFinite(voltageV) ||
    voltageV <= 0 ||
    !Number.isFinite(frequencyHz) ||
    frequencyHz <= 0
  ) {
    return null;
  }

  const bgTesla = getAirGapFluxDensityTesla(poles, steelClass, customBgTesla);
  const fluxWb = (2 * bgTesla * boreDiameterMm * coreLengthMm) / (poles * 1_000_000);
  if (!Number.isFinite(fluxWb) || fluxWb <= 0) {
    return null;
  }

  const kw =
    typeof windingFactorKw === 'number' &&
    Number.isFinite(windingFactorKw) &&
    windingFactorKw > 0 &&
    windingFactorKw <= 1
      ? windingFactorKw
      : layerType === 'single'
      ? 0.955
      : 0.92;

  const vPhase = connection === 'star' ? voltageV / Math.sqrt(3) : voltageV;
  const ke =
    phaseType === 'monofasico'
      ? 0.92
      : powerCv && Number.isFinite(powerCv) && powerCv >= 5
      ? 0.95
      : 0.935;
  const ePhase = vPhase * ke;

  const turnsPerPhase = ePhase / (4.44 * frequencyHz * kw * fluxWb);

  const coilsPerPhase =
    phaseType === 'trifasico'
      ? layerType === 'single'
        ? slots / 6
        : slots / 3
      : layerType === 'single'
      ? slots / 3
      : (2 * slots) / 3;

  if (!Number.isFinite(coilsPerPhase) || coilsPerPhase <= 0) {
    return null;
  }

  const rawTurnsPerCoil = (turnsPerPhase * parallelBranches) / coilsPerPhase;
  const turnsPerCoil = Math.max(1, Math.round(rawTurnsPerCoil));

  // Conservative uses Bg * 0.92 (more turns, lower no-load current)
  const conservativeTurns = Math.max(
    1,
    Math.round(rawTurnsPerCoil / 0.92)
  );
  // Aggressive uses Bg * 1.08 (fewer turns, higher torque / heating risk)
  const aggressiveTurns = Math.max(
    1,
    Math.round(rawTurnsPerCoil / 1.08)
  );

  // Optional wire gauge estimate when currentA > 0 or powerCv > 0
  let wireEstimate: CoreWindingEstimationResult['wireEstimate'] = null;
  const safeJ =
    Number.isFinite(currentDensityJ) && currentDensityJ > 0
      ? Math.min(7.0, Math.max(4.0, currentDensityJ))
      : 5.5;

  const hasCurrent = typeof currentA === 'number' && Number.isFinite(currentA) && currentA > 0;
  const hasPower = typeof powerCv === 'number' && Number.isFinite(powerCv) && powerCv > 0;

  if (hasCurrent || hasPower) {
    const effectiveCurrentA = hasCurrent
      ? (currentA as number)
      : estimateNominalCurrentFromCv(powerCv as number, voltageV, poles, phaseType);
    const currentSource: 'informed' | 'estimated' = hasCurrent ? 'informed' : 'estimated';

    const iPhaseA =
      connection === 'delta' ? effectiveCurrentA / Math.sqrt(3) : effectiveCurrentA;
    const requiredAreaMm2 = iPhaseA / parallelBranches / safeJ;

    const awgResult = convertAreaMm2ToAwg(requiredAreaMm2, 1);
    const suggestions: CoreWireSuggestion[] = awgResult
      ? awgResult.parallelSuggestions
          .filter((s): s is typeof s & { strands: 1 | 2 | 3 } =>
            s.strands === 1 || s.strands === 2 || s.strands === 3
          )
          .map((s) => ({
            strands: s.strands,
            awg: s.entry.awg,
            label: `${s.strands} × ${s.entry.label}`,
            diameterMm: s.entry.diameterMm,
            totalAreaMm2: s.totalAreaMm2,
            errorPercent: s.diffPercent,
          }))
          .sort((a, b) => {
            const delta = Math.abs(a.errorPercent) - Math.abs(b.errorPercent);
            if (Math.abs(delta) > 0.05) return delta;
            return a.strands - b.strands;
          })
      : [];

    wireEstimate = {
      effectiveCurrentA,
      currentSource,
      iPhaseA,
      currentDensityJ: safeJ,
      requiredAreaMm2,
      suggestions,
    };
  }

  return {
    bgTesla,
    fluxWb,
    fluxMwb: fluxWb * 1000,
    vPhase,
    ke,
    ePhase,
    kw,
    turnsPerPhase,
    coilsPerPhase,
    parallelBranches,
    rawTurnsPerCoil,
    turnsPerCoil,
    conservativeTurns,
    aggressiveTurns,
    wireEstimate,
  };
}

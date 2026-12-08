import type { MotorSpec } from '../types/motor';

export type ShortPitchZone =
  | 'diametral'
  | 'optimal'
  | 'mild'
  | 'strong'
  | 'excessive';

export interface ShortPitchCandidate {
  pitchSpan: number;
  notation: string;
  ratio: number;
  ratioPercent: number;
  kp1: number;
  kp5: number;
  kp7: number;
  adjustedTurns: number;
  turnsFactor: number;
  endWindingSavingPercent: number;
  turnsIncreasePercent: number;
  zone: ShortPitchZone;
  classification: string;
  isOriginal: boolean;
  isRecommended: boolean;
}

export interface ShortPitchOptimizationInput {
  slots: number;
  poles: number;
  originalPitchSpan?: number;
  originalTurns: number;
}

export interface ShortPitchOptimizationResult {
  slots: number;
  poles: number;
  tauP: number;
  originalPitchSpan: number;
  originalNotation: string;
  originalTurns: number;
  kp1Original: number;
  candidates: ShortPitchCandidate[];
  recommendedCandidate: ShortPitchCandidate | null;
}

/**
 * Computes pitch factor for harmonic order `nu`:
 * kp_nu = |sin(nu * (y / tauP) * (pi / 2))|
 */
export function computePitchFactor(
  pitchSpan: number,
  tauP: number,
  harmonicOrder = 1
): number {
  if (!Number.isFinite(pitchSpan) || !Number.isFinite(tauP) || tauP <= 0 || pitchSpan <= 0) {
    return 0;
  }
  const value = Math.abs(
    Math.sin(harmonicOrder * (pitchSpan / tauP) * (Math.PI / 2))
  );
  // Clamp floating-point artifacts near 0 or 1
  if (value < 1e-12) return 0;
  if (Math.abs(value - 1) < 1e-12) return 1;
  return value;
}

/**
 * Classifies a pitch ratio y / tauP into technical workshop guidance.
 */
export function classifyShortPitch(ratio: number): {
  zone: ShortPitchZone;
  classification: string;
} {
  if (Math.abs(ratio - 1) < 1e-6) {
    return {
      zone: 'diametral',
      classification: 'Diametral (máximo fluxo, sem atenuação de harmônicas)',
    };
  }
  if (ratio >= 0.78 && ratio <= 0.86) {
    return {
      zone: 'optimal',
      classification: 'Zona Ótima (forte redução de 5ª/7ª harmônicas)',
    };
  }
  if (ratio < 0.7) {
    return {
      zone: 'excessive',
      classification: 'Atenção: encurtamento excessivo (exige muitas espiras extras)',
    };
  }
  if (ratio > 0.86 && ratio < 1) {
    return {
      zone: 'mild',
      classification: 'Encurtamento leve (fluxo alto, atenuação moderada de harmônicas)',
    };
  }
  return {
    zone: 'strong',
    classification: 'Encurtamento acentuado (forte atenuação de 5ª harmônica; conferir espiras extras)',
  };
}

/**
 * Extracts a representative coil span `y` from a motor's pitch notation
 * (e.g., "1-10" -> 9, "1-8" -> 7, "1-6-8" -> 7).
 */
export function parseOriginalPitchSpanFromMotor(
  motor: Pick<MotorSpec, 'pitch' | 'slots' | 'poles'>
): number {
  const tauP = motor.slots > 0 && motor.poles > 0 ? motor.slots / motor.poles : 9;
  const fallbackSpan = Math.max(1, Math.floor(tauP));
  const raw = (motor.pitch || '').trim();
  if (!raw) return fallbackSpan;

  // Match standard dash notation starting with "1-X" (or "1-X-Y")
  const chainMatch = raw.match(/\b1\s*[-–]\s*(\d+(?:\s*[-–]\s*\d+)*)/);
  if (chainMatch) {
    const ends = chainMatch[1]
      .split(/[-–]/)
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isFinite(n) && n >= 2);
    if (ends.length > 0) {
      // Single pitch (e.g. 1-8 -> span 7); concentric (e.g. 1-6-8 -> outer span 7 capped to tauP)
      const outerSpan = ends[ends.length - 1] - 1;
      if (outerSpan >= 1 && outerSpan <= Math.ceil(tauP) + 2) {
        return outerSpan;
      }
    }
  }

  const singleNum = raw.match(/^\d+$/);
  if (singleNum) {
    const val = Number(singleNum[0]);
    if (val >= 2 && val <= motor.slots) return val - 1;
  }

  return fallbackSpan;
}

/**
 * Extracts a positive representative turn count per coil from a motor spec.
 */
export function parseOriginalTurnsFromMotor(
  motor: Pick<MotorSpec, 'turnsPerCoil'>
): number {
  const matches = (motor.turnsPerCoil || '').match(/\d+/g);
  if (!matches || matches.length === 0) return 40;
  const nums = matches
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 20000);
  if (nums.length === 0) return 40;
  return nums[0];
}

/**
 * Deterministic short-pitch (chording) and 5th/7th harmonic suppression comparison
 * for three-phase double-layer stators.
 */
export function analyzeShortPitchOptions(
  input: ShortPitchOptimizationInput
): ShortPitchOptimizationResult | null {
  const { slots, poles, originalTurns } = input;
  if (
    !Number.isFinite(slots) ||
    slots < 6 ||
    !Number.isFinite(poles) ||
    poles < 2 ||
    !Number.isFinite(originalTurns) ||
    originalTurns <= 0
  ) {
    return null;
  }

  const tauP = slots / poles;
  if (!Number.isFinite(tauP) || tauP < 1.5) return null;

  const maxSpan = Math.max(1, Math.floor(tauP));
  const minSpan = Math.max(1, Math.floor(tauP * 0.65));

  const originalPitchSpan =
    input.originalPitchSpan &&
    Number.isFinite(input.originalPitchSpan) &&
    input.originalPitchSpan >= 1 &&
    input.originalPitchSpan <= Math.ceil(tauP) + 2
      ? Math.round(input.originalPitchSpan)
      : maxSpan;

  const kp1Original = computePitchFactor(originalPitchSpan, tauP, 1);
  if (kp1Original <= 0) return null;

  const rawCandidates: Omit<ShortPitchCandidate, 'isRecommended'>[] = [];

  for (let y = maxSpan; y >= minSpan; y--) {
    const ratio = y / tauP;
    const kp1 = computePitchFactor(y, tauP, 1);
    if (kp1 <= 0) continue;

    const kp5 = computePitchFactor(y, tauP, 5);
    const kp7 = computePitchFactor(y, tauP, 7);
    const turnsFactor = kp1Original / kp1;
    const adjustedTurns = Math.max(1, Math.round(originalTurns * turnsFactor));
    const endWindingSavingPercent = Math.max(0, (1 - ratio) * 100);
    const turnsIncreasePercent = (turnsFactor - 1) * 100;
    const { zone, classification } = classifyShortPitch(ratio);

    rawCandidates.push({
      pitchSpan: y,
      notation: `1-${y + 1}`,
      ratio,
      ratioPercent: ratio * 100,
      kp1,
      kp5,
      kp7,
      adjustedTurns,
      turnsFactor,
      endWindingSavingPercent,
      turnsIncreasePercent,
      zone,
      classification,
      isOriginal: y === originalPitchSpan,
    });
  }

  if (rawCandidates.length === 0) return null;

  // Determine the best harmonic suppression candidate:
  // 1) Prefer candidates inside the optimal zone (0.78..0.86) minimizing combined 5th/7th harmonics.
  // 2) Fallback: best chorded pitch with ratio in [0.75, 0.99) and kp1 >= 0.92 minimizing 5th/7th harmonics.
  const optimalPool = rawCandidates.filter((c) => c.zone === 'optimal');
  const fallbackPool = rawCandidates.filter(
    (c) => c.ratio >= 0.75 && c.ratio < 0.999 && c.kp1 >= 0.92
  );
  const scoringPool = optimalPool.length > 0 ? optimalPool : fallbackPool;

  let recommendedSpan: number | null = null;
  if (scoringPool.length > 0) {
    const best = [...scoringPool].sort((a, b) => {
      const harmA = Math.hypot(a.kp5, a.kp7);
      const harmB = Math.hypot(b.kp5, b.kp7);
      return harmA - harmB;
    })[0];
    recommendedSpan = best.pitchSpan;
  }

  const candidates: ShortPitchCandidate[] = rawCandidates.map((c) => ({
    ...c,
    isRecommended: recommendedSpan !== null && c.pitchSpan === recommendedSpan,
  }));

  const recommendedCandidate =
    candidates.find((c) => c.isRecommended) ?? null;

  return {
    slots,
    poles,
    tauP,
    originalPitchSpan,
    originalNotation: `1-${originalPitchSpan + 1}`,
    originalTurns,
    kp1Original,
    candidates,
    recommendedCandidate,
  };
}

import type { MotorSpec } from '../types/motor';
import {
  awgToDiameterMm,
  parseMotorWireAreaMm2,
  WIRE_MULTIPLIER_REGEX,
} from './wireGauge';
import { detectLayerFromWindingType, type WindingLayer } from './windingCalculator';

const COPPER_DENSITY_KG_PER_M_MM2 = 0.00896;

export interface ParsedWireSpec {
  diameterMm: number;
  strands: number;
  isEquivalentMixed: boolean;
}

export function parseWireDiameterAndStrands(
  wireAwg?: string,
  wireMm?: string
): ParsedWireSpec | null {
  if (wireAwg) {
    const cleaned = wireAwg.trim();
    // Single uniform gauge like "2 x 21 AWG", "2 fios 21", "2/21", "1x AWG 27" or "19 AWG"
    if (!cleaned.includes('+')) {
      const multMatch = cleaned.match(WIRE_MULTIPLIER_REGEX);
      if (multMatch) {
        const strands = Number(multMatch[1]);
        const awg = Number(multMatch[2]);
        if (strands > 0 && strands <= 16 && awg >= 0 && awg <= 40) {
          return {
            diameterMm: awgToDiameterMm(awg),
            strands,
            isEquivalentMixed: false,
          };
        }
      }

      const singleMatch = cleaned.match(/\b(\d{1,2})\b/);
      if (singleMatch) {
        const awg = Number(singleMatch[1]);
        if (awg >= 0 && awg <= 40) {
          return {
            diameterMm: awgToDiameterMm(awg),
            strands: 1,
            isEquivalentMixed: false,
          };
        }
      }
    }

    // Mixed gauges like "1 x 17 + 1 x 18 AWG" -> compute equivalent single diameter
    const parsedArea = parseMotorWireAreaMm2(wireAwg, wireMm);
    if (parsedArea) {
      return {
        diameterMm: Math.sqrt((4 * parsedArea.totalMm2) / Math.PI),
        strands: 1,
        isEquivalentMixed: true,
      };
    }
  }

  if (wireMm) {
    const normalized = wireMm.replace(',', '.');
    const multDiaMatch = normalized.match(/(\d+)\s*(?:[xX×]|fios?|\/)\s*(\d+(?:\.\d+)?)\s*mm/i);
    if (multDiaMatch) {
      const strands = Number(multDiaMatch[1]);
      const d = Number(multDiaMatch[2]);
      if (strands > 0 && d > 0) {
        return { diameterMm: d, strands, isEquivalentMixed: false };
      }
    }
    const diaMatch = normalized.match(/(\d+(?:\.\d+)?)\s*mm/i);
    if (diaMatch) {
      const d = Number(diaMatch[1]);
      if (d > 0) {
        return { diameterMm: d, strands: 1, isEquivalentMixed: false };
      }
    }
  }

  return null;
}

export function parseAverageTurnsPerCoil(turnsPerCoil?: string): number {
  if (!turnsPerCoil) return 40;
  const nums = turnsPerCoil
    .replace(',', '.')
    .match(/\d+(?:\.\d+)?/g)
    ?.map(Number)
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 2000);

  if (!nums || nums.length === 0) return 40;
  const sum = nums.reduce((acc, n) => acc + n, 0);
  return Math.round((sum / nums.length) * 10) / 10;
}

function parseAveragePitchSpan(pitch: string, slots: number, poles: number): number {
  const nums = pitch
    .match(/\d+/g)
    ?.map(Number)
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= slots);
  if (!nums || nums.length < 2) {
    return slots / poles;
  }
  const start = nums[0];
  const throws = nums.slice(1).map((end) => Math.max(1, end - start));
  return throws.reduce((a, b) => a + b, 0) / throws.length;
}

export function estimateMeanTurnLengthMm(motor: MotorSpec): number {
  const frameDigits = Number(motor.frame.match(/\d{2,3}/)?.[0] || 90);
  const clampedFrame = Math.min(355, Math.max(56, frameDigits));

  const coreL = motor.coreLengthMm && motor.coreLengthMm > 0
    ? motor.coreLengthMm
    : Math.round(clampedFrame * 0.95);

  const boreD = motor.boreDiameterMm && motor.boreDiameterMm > 0
    ? motor.boreDiameterMm
    : Math.round(clampedFrame * 0.92);

  const poles = Math.max(2, motor.poles || 4);
  const slots = Math.max(6, motor.slots || 24);
  const slotsPerPole = slots / poles;
  const avgSpan = parseAveragePitchSpan(motor.pitch || '', slots, poles);
  const pitchFactor = Math.min(1.15, Math.max(0.65, avgSpan / slotsPerPole));

  const slotMeanDiameter = boreD + Math.max(14, boreD * 0.18);
  const poleArcMm = (Math.PI * slotMeanDiameter) / poles;

  return Math.round(2 * coreL + 2.2 * poleArcMm * pitchFactor + 35);
}

export interface CopperWeightInput {
  diameterMm: number;
  strands: number;
  turnsPerCoil: number;
  slots: number;
  layer: WindingLayer;
  meanTurnLengthMm: number;
}

export interface CopperWeightResult {
  coilsCount: number;
  totalTurns: number;
  areaPerStrandMm2: number;
  totalCopperAreaMm2: number;
  windingPathLengthM: number;
  totalWireLengthM: number;
  copperWeightKg: number;
  recommendedPurchaseKg: number;
}

export function calculateCopperWeight(
  input: CopperWeightInput
): CopperWeightResult | null {
  const { diameterMm, strands, turnsPerCoil, slots, layer, meanTurnLengthMm } = input;
  if (
    !Number.isFinite(diameterMm) ||
    diameterMm <= 0 ||
    !Number.isFinite(strands) ||
    strands < 1 ||
    !Number.isFinite(turnsPerCoil) ||
    turnsPerCoil <= 0 ||
    !Number.isFinite(slots) ||
    slots < 6 ||
    !Number.isFinite(meanTurnLengthMm) ||
    meanTurnLengthMm <= 0
  ) {
    return null;
  }

  const safeStrands = Math.round(strands);
  const coilsCount = layer === 'dupla' ? slots : slots / 2;
  const totalTurns = coilsCount * turnsPerCoil;
  const areaPerStrandMm2 = (Math.PI / 4) * diameterMm * diameterMm;
  const totalCopperAreaMm2 = areaPerStrandMm2 * safeStrands;
  const windingPathLengthM = (totalTurns * meanTurnLengthMm) / 1000;
  const totalWireLengthM = windingPathLengthM * safeStrands;
  const copperWeightKg = windingPathLengthM * totalCopperAreaMm2 * COPPER_DENSITY_KG_PER_M_MM2;
  const recommendedPurchaseKg = copperWeightKg * 1.06;

  return {
    coilsCount,
    totalTurns,
    areaPerStrandMm2,
    totalCopperAreaMm2,
    windingPathLengthM,
    totalWireLengthM,
    copperWeightKg,
    recommendedPurchaseKg,
  };
}

export type WeightComparisonStatus = 'compativel' | 'atencao' | 'divergente';

export interface CopperWeightComparison {
  estimatedKg: number;
  measuredKg: number;
  deltaKg: number;
  deltaGrams: number;
  deltaPercent: number;
  impliedMeanTurnLengthMm: number;
  status: WeightComparisonStatus;
  statusLabel: string;
  diagnosis: string;
}

export function compareCopperWeightWithMeasured(
  result: CopperWeightResult,
  measuredKg: number,
  currentMeanTurnMm: number
): CopperWeightComparison | null {
  if (
    !Number.isFinite(measuredKg) ||
    measuredKg <= 0 ||
    !Number.isFinite(result.copperWeightKg) ||
    result.copperWeightKg <= 0
  ) {
    return null;
  }

  const estimatedKg = result.copperWeightKg;
  const deltaKg = measuredKg - estimatedKg;
  const deltaGrams = Math.round(deltaKg * 1000);
  const deltaPercent = ((measuredKg - estimatedKg) / estimatedKg) * 100;
  const absDelta = Math.abs(deltaPercent);

  const impliedMeanTurnLengthMm = Math.max(
    60,
    Math.min(3500, Math.round((currentMeanTurnMm * measuredKg) / estimatedKg))
  );

  let status: WeightComparisonStatus = 'compativel';
  let statusLabel = 'Compatível com o Original (±6%)';
  let diagnosis =
    'O peso estimado pelo cálculo (fios × ranhuras × diâmetro × espiras) confere com o peso medido na balança.';

  if (absDelta > 14) {
    status = 'divergente';
    statusLabel =
      deltaPercent > 0
        ? 'Divergência Alta — Medido Bem Acima'
        : 'Divergência Alta — Medido Bem Abaixo';
    diagnosis =
      deltaPercent > 0
        ? 'O peso real medido é mais de 14% superior ao estimado. Confira se há fios adicionais em paralelo, bitola mais grossa, maior número de espiras ou se o motor possui enrolamento auxiliar incluso na pesagem.'
        : 'O peso real medido é mais de 14% inferior ao estimado. Confira se todas as bobinas/fases foram pesadas na balança, se a camada é única (Z/2 bobinas) ou se o diâmetro do fio nu é menor.';
  } else if (absDelta > 6) {
    status = 'atencao';
    statusLabel =
      deltaPercent > 0
        ? 'Atenção — Peso Real Maior (+6% a +14%)'
        : 'Atenção — Peso Real Menor (-6% a -14%)';
    diagnosis =
      deltaPercent > 0
        ? `O cobre pesado na balança está ${Math.abs(deltaGrams)} g acima do estimado. Pode indicar cabeça de bobina mais longa (espira média ~${impliedMeanTurnLengthMm} mm) ou verniz impregnado na sucata.`
        : `O cobre pesado na balança está ${Math.abs(deltaGrams)} g abaixo do estimado. Pode indicar forma de bobina mais justa (espira média ~${impliedMeanTurnLengthMm} mm). Use "Calibrar Espira pelo Peso Real" se desejar ajustar.`;
  }

  return {
    estimatedKg,
    measuredKg,
    deltaKg,
    deltaGrams,
    deltaPercent,
    impliedMeanTurnLengthMm,
    status,
    statusLabel,
    diagnosis,
  };
}

export function getInitialCopperWeightDefaults(motor: MotorSpec) {
  const wire = parseWireDiameterAndStrands(motor.wireAwg, motor.wireMm);
  return {
    diameterMm: wire ? wire.diameterMm : 0.723,
    strands: wire ? wire.strands : 1,
    isEquivalentMixed: wire ? wire.isEquivalentMixed : false,
    turnsPerCoil: parseAverageTurnsPerCoil(motor.turnsPerCoil),
    slots: motor.slots,
    layer: detectLayerFromWindingType(motor.windingType),
    meanTurnLengthMm: estimateMeanTurnLengthMm(motor),
    initialMeasuredKg: motor.copperWeightKg,
  };
}


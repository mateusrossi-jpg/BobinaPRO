import type { MotorSpec } from '../types/motor';
import { parseMotorWireAreaMm2 } from './wireGauge';

export type SlotFillStatus = 'folgado' | 'ideal' | 'apertado' | 'critico';

export interface SlotFillInput {
  slotTopWidthMm: number;
  slotBottomWidthMm: number;
  slotHeightMm: number;
  linerThicknessMm?: number;
  wedgeAllowanceMm?: number;
  separatorThicknessMm?: number;
  turnsPerCoil: number;
  layersInSlot: 1 | 2;
  wireSpec: string;
}

export interface SlotFillResult {
  grossAreaMm2: number;
  netTopWidthMm: number;
  netBottomWidthMm: number;
  netHeightMm: number;
  netSlotAreaMm2: number;
  wireAreaMm2: number;
  wireDescription: string;
  copperAreaMm2: number;
  insulatedCopperAreaMm2: number;
  bareFillPercent: number;
  insulatedFillPercent: number;
  status: SlotFillStatus;
  classification: string;
}

export function classifySlotFill(bareFillPercent: number): {
  status: SlotFillStatus;
  classification: string;
} {
  if (bareFillPercent < 35) {
    return {
      status: 'folgado',
      classification: 'Folgado (inserção manual muito fácil)',
    };
  }
  if (bareFillPercent <= 42) {
    return {
      status: 'ideal',
      classification: 'Ideal para rebobinamento manual',
    };
  }
  if (bareFillPercent <= 46) {
    return {
      status: 'apertado',
      classification: 'Apertado (exige bom acamamento dos fios)',
    };
  }
  return {
    status: 'critico',
    classification:
      'Crítico (alto risco de não caber manualmente; revisar bitola ou espiras)',
  };
}

/**
 * Infers default layers in slot (1 or 2) from motor winding type description.
 */
export function inferLayersInSlotFromMotor(
  motor: Pick<MotorSpec, 'windingType'>
): 1 | 2 {
  const text = (motor.windingType || '').toLowerCase();
  if (
    text.includes('única') ||
    text.includes('unica') ||
    text.includes('concêntric') ||
    text.includes('concentric')
  ) {
    return 1;
  }
  return 2;
}

/**
 * Infers representative turns per coil from MotorSpec.
 */
export function inferTurnsPerCoilFromMotor(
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
 * Geometric slot-fill calculator for trapezoidal stator slots.
 */
export function calculateSlotFill(input: SlotFillInput): SlotFillResult | null {
  const b1 = input.slotTopWidthMm;
  const b2 = input.slotBottomWidthMm;
  const h = input.slotHeightMm;
  const liner =
    typeof input.linerThicknessMm === 'number' &&
    Number.isFinite(input.linerThicknessMm) &&
    input.linerThicknessMm >= 0
      ? input.linerThicknessMm
      : 0.25;
  const wedge =
    typeof input.wedgeAllowanceMm === 'number' &&
    Number.isFinite(input.wedgeAllowanceMm) &&
    input.wedgeAllowanceMm >= 0
      ? input.wedgeAllowanceMm
      : 1.8;
  const separator =
    typeof input.separatorThicknessMm === 'number' &&
    Number.isFinite(input.separatorThicknessMm) &&
    input.separatorThicknessMm >= 0
      ? input.separatorThicknessMm
      : 0.25;

  const layersInSlot: 1 | 2 = input.layersInSlot === 1 ? 1 : 2;
  const turns = input.turnsPerCoil;

  if (
    !Number.isFinite(b1) ||
    b1 <= 0 ||
    !Number.isFinite(b2) ||
    b2 <= 0 ||
    !Number.isFinite(h) ||
    h <= 0 ||
    !Number.isFinite(turns) ||
    turns <= 0
  ) {
    return null;
  }

  const parsedWire = parseMotorWireAreaMm2(input.wireSpec);
  if (!parsedWire || parsedWire.totalMm2 <= 0) {
    return null;
  }

  const grossAreaMm2 = ((b1 + b2) / 2) * h;
  const netTopWidthMm = Math.max(0.5, b1 - 2 * liner);
  const netBottomWidthMm = Math.max(0.5, b2 - 2 * liner);
  const netHeightMm = Math.max(
    0.5,
    h - liner - wedge - (layersInSlot === 2 ? separator : 0)
  );
  const netSlotAreaMm2 = ((netTopWidthMm + netBottomWidthMm) / 2) * netHeightMm;

  const copperAreaMm2 = turns * layersInSlot * parsedWire.totalMm2;
  const insulatedCopperAreaMm2 = copperAreaMm2 * 1.18;
  const bareFillPercent = (copperAreaMm2 / netSlotAreaMm2) * 100;
  const insulatedFillPercent = bareFillPercent * 1.18;

  const { status, classification } = classifySlotFill(bareFillPercent);

  return {
    grossAreaMm2,
    netTopWidthMm,
    netBottomWidthMm,
    netHeightMm,
    netSlotAreaMm2,
    wireAreaMm2: parsedWire.totalMm2,
    wireDescription: parsedWire.description,
    copperAreaMm2,
    insulatedCopperAreaMm2,
    bareFillPercent,
    insulatedFillPercent,
    status,
    classification,
  };
}

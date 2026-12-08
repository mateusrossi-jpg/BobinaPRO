import type { MotorSpec } from '../types/motor';
import { convertAreaMm2ToAwg } from './wireGauge';

export type WindingConnectionType = 'delta' | 'star' | 'single';

export interface VoltageFrequencyConversionInput {
  originalTurns: number | number[];
  originalWireAreaMm2: number;
  v1: number;
  f1?: number;
  conn1: WindingConnectionType;
  v2: number;
  f2?: number;
  conn2: WindingConnectionType;
  poles?: number;
}

export interface AwgWireSuggestion {
  strands: 1 | 2 | 3;
  awg: number;
  label: string;
  diameterMm: number;
  totalAreaMm2: number;
  errorPercent: number;
}

export interface ConversionWarning {
  code: 'HIGH_RATIO_SLOT_FILL' | 'LOW_RATIO_SLOT_FILL' | 'FREQUENCY_RPM_CHANGE';
  severity: 'warning' | 'info';
  message: string;
}

export interface VoltageFrequencyConversionResult {
  vPhase1: number;
  vPhase2: number;
  f1: number;
  f2: number;
  conn1: WindingConnectionType;
  conn2: WindingConnectionType;
  turnsRatio: number;
  originalTurns: number[];
  newTurns: number[];
  originalWireAreaMm2: number;
  newAreaMm2: number;
  wireSuggestions: AwgWireSuggestion[];
  warnings: ConversionWarning[];
  syncRpm1: number | null;
  syncRpm2: number | null;
}

const SQRT_3 = Math.sqrt(3);

/**
 * Computes effective phase winding voltage (V_fase) from line voltage and connection type.
 * - Star (Y): V_fase = V_linha / √3
 * - Delta (Δ) or Single-Phase: V_fase = V_linha
 */
export function getPhaseVoltage(
  lineVoltage: number,
  conn: WindingConnectionType
): number {
  if (!Number.isFinite(lineVoltage) || lineVoltage <= 0) return NaN;
  return conn === 'star' ? lineVoltage / SQRT_3 : lineVoltage;
}

/**
 * Parses workshop turns strings such as "45", "48-74", "32/46/58", or "40 espiras"
 * into an ordered list of positive turn counts per coil.
 */
export function parseTurnsList(turnsText?: string): number[] {
  if (!turnsText) return [];
  const matches = turnsText.match(/\d+/g);
  if (!matches) return [];
  return matches
    .map((m) => Number(m))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 20000);
}

/**
 * Formats an array of coil turns into workshop notation (e.g. [48, 74] -> "48-74").
 */
export function formatTurnsList(turns: number[]): string {
  return turns.join('-');
}

/**
 * Extracts default original voltage (V1) and winding connection from a MotorSpec record.
 */
export function parseInitialVoltageAndConnection(
  motor: Pick<MotorSpec, 'voltage' | 'phaseType' | 'internalConnection'>
): { v1: number; conn1: WindingConnectionType } {
  const voltageMatches = (motor.voltage || '').match(/\d{2,4}/g);
  const parsedVoltages = (voltageMatches || [])
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v >= 12 && v <= 15000);

  const isMono = motor.phaseType === 'monofasico';
  const defaultV1 = parsedVoltages[0] || (isMono ? 127 : 220);

  if (isMono) {
    return { v1: defaultV1, conn1: 'single' };
  }

  const connText = (motor.internalConnection || '').toLowerCase();
  const hasMultipleVoltages = parsedVoltages.length >= 2;

  // Standard 3-phase multi-voltage plates (e.g. 220/380V or 380/660V) operate in Delta at the lowest voltage.
  if (hasMultipleVoltages) {
    return { v1: parsedVoltages[0], conn1: 'delta' };
  }

  if (
    (connText.includes('estrela') || /\by\b/.test(connText)) &&
    !connText.includes('triângulo') &&
    !connText.includes('triangulo') &&
    !connText.includes('delta')
  ) {
    return { v1: defaultV1, conn1: 'star' };
  }

  return { v1: defaultV1, conn1: 'delta' };
}

/**
 * Deterministic voltage, frequency, and winding connection converter.
 * Keeps magnetic flux (Φ ∝ V_fase / f) and copper current density (J = I / A) constant.
 */
export function convertVoltageFrequency(
  input: VoltageFrequencyConversionInput
): VoltageFrequencyConversionResult | null {
  const f1 = input.f1 ?? 60;
  const f2 = input.f2 ?? 60;

  if (
    !Number.isFinite(input.v1) ||
    input.v1 <= 0 ||
    !Number.isFinite(input.v2) ||
    input.v2 <= 0 ||
    !Number.isFinite(f1) ||
    f1 <= 0 ||
    !Number.isFinite(f2) ||
    f2 <= 0 ||
    !Number.isFinite(input.originalWireAreaMm2) ||
    input.originalWireAreaMm2 <= 0
  ) {
    return null;
  }

  const normalizedTurns = (
    Array.isArray(input.originalTurns)
      ? input.originalTurns
      : [input.originalTurns]
  ).filter((n) => Number.isFinite(n) && n > 0);

  if (normalizedTurns.length === 0) {
    return null;
  }

  const vPhase1 = getPhaseVoltage(input.v1, input.conn1);
  const vPhase2 = getPhaseVoltage(input.v2, input.conn2);
  if (!Number.isFinite(vPhase1) || vPhase1 <= 0 || !Number.isFinite(vPhase2) || vPhase2 <= 0) {
    return null;
  }

  const turnsRatio = (vPhase2 / vPhase1) * (f1 / f2);
  const newTurns = normalizedTurns.map((n) => Math.max(1, Math.round(n * turnsRatio)));
  const newAreaMm2 = input.originalWireAreaMm2 / turnsRatio;

  const awgResult = convertAreaMm2ToAwg(newAreaMm2, 1);
  const wireSuggestions: AwgWireSuggestion[] = awgResult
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
          const diffDelta = Math.abs(a.errorPercent) - Math.abs(b.errorPercent);
          if (Math.abs(diffDelta) > 0.05) return diffDelta;
          return a.strands - b.strands;
        })
    : [];

  const warnings: ConversionWarning[] = [];

  if (turnsRatio > 1.35) {
    warnings.push({
      code: 'HIGH_RATIO_SLOT_FILL',
      severity: 'warning',
      message:
        'Atenção: fator de conversão acima de 1,35× aumenta significativamente o número de espiras e a tensão por bobina. Confira o fator de enchimento da ranhura e reforce o isolamento entre fases e carcaça.',
    });
  } else if (turnsRatio < 0.7) {
    warnings.push({
      code: 'LOW_RATIO_SLOT_FILL',
      severity: 'warning',
      message:
        'Atenção: fator de conversão abaixo de 0,70× exige condutor bem mais grosso (ou mais fios em paralelo). Confira o fator de enchimento da ranhura, acomodação nas cabeças de bobina e isolamento entre fases.',
    });
  }

  const safePoles =
    input.poles && Number.isFinite(input.poles) && input.poles >= 2
      ? input.poles
      : null;
  const syncRpm1 = safePoles ? Math.round((120 * f1) / safePoles) : null;
  const syncRpm2 = safePoles ? Math.round((120 * f2) / safePoles) : null;

  if (Math.abs(f1 - f2) > 1e-6) {
    const rpmDetail =
      syncRpm1 && syncRpm2 && safePoles
        ? ` Em ${safePoles} polos, a rotação síncrona (120 × f / P) passa de ${syncRpm1} RPM para ${syncRpm2} RPM.`
        : ' Lembre-se de que a rotação síncrona varia proporcionalmente à frequência (120 × f2 / P).';
    warnings.push({
      code: 'FREQUENCY_RPM_CHANGE',
      severity: 'info',
      message: `Alteração de frequência detectada (${f1} Hz → ${f2} Hz).${rpmDetail}`,
    });
  }

  return {
    vPhase1,
    vPhase2,
    f1,
    f2,
    conn1: input.conn1,
    conn2: input.conn2,
    turnsRatio,
    originalTurns: normalizedTurns,
    newTurns,
    originalWireAreaMm2: input.originalWireAreaMm2,
    newAreaMm2,
    wireSuggestions,
    warnings,
    syncRpm1,
    syncRpm2,
  };
}

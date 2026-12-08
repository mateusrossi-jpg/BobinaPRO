import type { MotorSpec } from '../types/motor';
import { detectLayerFromWindingType } from './windingCalculator';

export type WindingPhaseId = 'U' | 'V' | 'W' | 'AUX';
export type SlotLayerSide = 'top' | 'bottom' | 'single';

export type WindingTopologyKind =
  | 'trifasico-dupla-camada-imbricado'
  | 'trifasico-dupla-camada-concentrico'
  | 'trifasico-camada-unica-polos-alternados'
  | 'trifasico-camada-unica-polos-consequentes'
  | 'monofasico-quadratura-90'
  | 'unsupported';

export interface SlotTerminal {
  slot: number; // 1-indexed
  side: SlotLayerSide;
}

export interface SlotLayerOccupancy {
  coilId: string;
  phase: WindingPhaseId;
  groupIndex: number;
  orderGroupIndex: number;
  direction: '+' | '-'; // '+' = corrente entra/sobe (↑), '-' = corrente sai/desce (↓)
  role: 'entry' | 'exit';
}

export interface SlotOccupation {
  slot: number; // 1-indexed
  electricalAngleDeg: number; // 0 <= angle < 360
  slotStarPhase: 'U' | 'V' | 'W' | 'PRINCIPAL' | 'AUXILIAR';
  slotStarPolarity: '+' | '-';
  poleNumber: number; // 1..P
  topLayer: SlotLayerOccupancy | null;
  bottomLayer: SlotLayerOccupancy | null;
  sidesCount: number; // total sides assigned to this slot (detects empty / >=3 overload)
}

export interface PhysicalCoil {
  id: string;
  fromSlot: number;
  toSlot: number;
  fromSide: SlotLayerSide;
  toSide: SlotLayerSide;
  phase: WindingPhaseId;
  groupIdx: number; // physical group index 0..G-1
  orderGroupIdx: number; // traversal order index 0..G-1
  polarity: 1 | -1; // +1: current flows fromSlot -> toSlot; -1: current flows toSlot -> fromSlot
  spanSlots: number;
  electricalSpanDeg: number;
}

export interface InternalLoop {
  from: SlotTerminal;
  to: SlotTerminal;
  phase: WindingPhaseId;
  orderGroupIdx: number;
  color: string;
}

export interface JumperArc {
  id: string;
  from: SlotTerminal;
  to: SlotTerminal;
  color: string;
  phase: WindingPhaseId;
  fromGroupIdx: number;
  toGroupIdx: number;
  kind: 'series' | 'parallel';
  label: string;
  lane: number;
}

export interface LeadExit {
  id: string;
  terminal: SlotTerminal;
  label: string;
  subLabel: string;
  direction: 'in' | 'out';
  color: string;
  phase: WindingPhaseId;
  orderGroupIdx: number;
  circuitId: string;
}

export interface PhaseTraceStep {
  phase: WindingPhaseId;
  title: string;
  color: string;
  leadStart: string;
  leadEnd: string;
  groupsSummary: string[];
  jumpersSummary: string[];
  leadsSummary: string[];
}

export interface PhasePhasorResult {
  phase: WindingPhaseId;
  coilCount: number;
  real: number;
  imag: number;
  magnitude: number;
  angleDeg: number; // normalized [0, 360)
  kd: number; // distribution factor
  kp: number; // pitch factor
  kw: number; // winding factor (kd * kp)
}

export interface WindingValidationIssue {
  code: string;
  parameter: string;
  message: string;
}

export interface WindingValidationResult {
  status: 'valid' | 'invalid' | 'unsupported';
  topology: WindingTopologyKind;
  topologyLabel: string;
  isDoubleLayer: boolean;
  isConsequentPoles: boolean;
  isFractionalQ: boolean;
  qValue: number;
  polePitchSlots: number;
  expectedSidesPerSlot: 1 | 2;
  emptySlots: number[];
  overloadedSlots: number[];
  phaseSeparationDeg: number | null; // 120° for 3-phase, 90° for 1-phase
  phaseAngleErrorDeg: number | null;
  windingFactorKw: number | null;
  phasors: PhasePhasorResult[];
  errors: WindingValidationIssue[];
  warnings: WindingValidationIssue[];
  unsupportedReason?: string;
}

export interface WindingPlan {
  slots: number;
  poles: number;
  isDoubleLayer: boolean;
  isConsequentPoles: boolean;
  topology: WindingTopologyKind;
  slotOccupations: SlotOccupation[];
  slotDirections: ('up' | 'down')[];
  coils: PhysicalCoil[];
  internalLoops: InternalLoop[];
  jumpers: JumperArc[];
  leads: LeadExit[];
  traces: PhaseTraceStep[];
  subtitle: string;
  validation: WindingValidationResult;
}

export const PHASE_COLORS: Record<WindingPhaseId, string> = {
  U: 'var(--svg-phase-u)',
  V: 'var(--svg-phase-v)',
  W: 'var(--svg-phase-w)',
  AUX: 'var(--svg-phase-aux)',
};

const IEC_6_LABELS: Record<string, string> = {
  '1': 'U1',
  '2': 'V1',
  '3': 'W1',
  '4': 'U2',
  '5': 'V2',
  '6': 'W2',
};

const IEC_12_LABELS: Record<string, string> = {
  '1': 'U1',
  '2': 'V1',
  '3': 'W1',
  '4': 'U2',
  '5': 'V2',
  '6': 'W2',
  '7': 'U3',
  '8': 'V3',
  '9': 'W3',
  '10': 'U4',
  '11': 'V4',
  '12': 'W4',
};

// ============================================================================
// Pure Mathematical Helpers
// ============================================================================

export function modSlot(n: number, total: number): number {
  return ((((n - 1) % total) + total) % total) + 1;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function normalizeDeg(deg: number): number {
  const n = ((deg % 360) + 360) % 360;
  return n >= 359.9999 ? 0 : n;
}

function angularDiffDeg(a: number, b: number): number {
  const d = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return d > 180 ? 360 - d : d;
}

export function computeSlotElectricalAngle(slotNumber: number, slots: number, poles: number): number {
  const raw = ((slotNumber - 1) * 180 * poles) / slots;
  return normalizeDeg(raw);
}

/**
 * Classifies a slot electrical angle [0, 360) into the 6 standard 60° phase belts:
 * [0,60): U+ | [60,120): W- | [120,180): V+ | [180,240): U- | [240,300): W+ | [300,360): V-
 */
export function classifySlotStarBelt(angleDeg: number): {
  phase: 'U' | 'V' | 'W';
  polarity: 1 | -1;
  beltIndex: number;
} {
  const eps = 1e-6;
  const shifted = (((angleDeg % 360) + 360 + eps) % 360);
  const beltIndex = Math.floor(shifted / 60) % 6;
  const table: Array<{ phase: 'U' | 'V' | 'W'; polarity: 1 | -1 }> = [
    { phase: 'U', polarity: 1 },
    { phase: 'W', polarity: -1 },
    { phase: 'V', polarity: 1 },
    { phase: 'U', polarity: -1 },
    { phase: 'W', polarity: 1 },
    { phase: 'V', polarity: -1 },
  ];
  return { ...table[beltIndex], beltIndex };
}

/**
 * Parses workshop pitch notation into sorted coil spans (distance in slots between entry and exit):
 * - "1-8" -> [7]
 * - "1-6-8" -> [5, 7]
 * - "1-8-10-12" -> [7, 9, 11]
 * - "1-8-10-12-14" -> [7, 9, 11, 13]
 * - "6-8-10-12" -> [5, 7, 9, 11]
 * - "1:8:10:12" -> [7, 9, 11]
 */
export function parsePitchSpans(pitchStr: string | undefined, defaultSpan: number): number[] {
  if (!pitchStr || !pitchStr.trim()) return [Math.max(1, Math.round(defaultSpan))];
  // Strip parenthetical annotations like "(defasado 90°)" or "(4 bobinas série)"
  const cleaned = pitchStr.replace(/\([^)]*\)/g, ' ').trim();
  if (!cleaned) return [Math.max(1, Math.round(defaultSpan))];

  // Extract explicit pitch sequence (e.g. "1-8-10", "1:10:12", "6-8-10-12") ignoring loose tokens like "2x", "60Hz", "4 bobinas"
  const seqMatch = cleaned.match(/\d+(?:\s*[-:]\s*\d+)+/);
  let nums: number[] = [];
  if (seqMatch) {
    nums = seqMatch[0].match(/\d+/g)?.map(Number).filter((n) => Number.isFinite(n) && n > 0) ?? [];
  } else if (/^\d+$/.test(cleaned)) {
    const singleNum = Number(cleaned);
    if (Number.isFinite(singleNum) && singleNum > 0) {
      nums = [singleNum];
    }
  }

  if (nums.length === 0) return [Math.max(1, Math.round(defaultSpan))];

  if (nums.length === 1) {
    // e.g. "8" meaning pitch 1-8 -> span 7
    const span = nums[0] > 1 ? nums[0] - 1 : Math.max(1, Math.round(defaultSpan));
    return [span];
  }

  let spans: number[];
  if (nums[0] === 1) {
    spans = nums.slice(1).map((n) => n - 1).filter((s) => s >= 1);
  } else if (nums.length === 2 && nums[1] > nums[0]) {
    spans = [nums[1] - nums[0]];
  } else {
    // e.g. "6-8-10-12" -> pitches 1-6, 1-8, 1-10, 1-12
    spans = nums.map((n) => n - 1).filter((s) => s >= 1);
  }

  if (spans.length === 0) return [Math.max(1, Math.round(defaultSpan))];
  // Deduplicate & sort ascending (innermost coil -> outermost coil)
  return Array.from(new Set(spans)).sort((a, b) => a - b);
}

export type NineLeadTopology = 'delta' | 'star' | 'assumed-star';

export function detectNineLeadTopology(motor: MotorSpec): NineLeadTopology {
  const txt = `${motor.internalConnection || ''} ${motor.notes || ''}`.toLowerCase();
  const mentionsDelta =
    txt.includes('triâng') ||
    txt.includes('triang') ||
    txt.includes('delta') ||
    txt.includes('Δ') ||
    txt.includes('δ');
  const mentionsStar =
    txt.includes('estrela') ||
    txt.includes('yy') ||
    txt.includes('10-11-12') ||
    /\by\b/.test(txt);

  if (mentionsDelta && !mentionsStar) return 'delta';
  if (mentionsStar && !mentionsDelta) return 'star';
  return 'assumed-star';
}

export function detectNineLeadInternalDelta(motor: MotorSpec): boolean {
  return detectNineLeadTopology(motor) === 'delta';
}

function detectUnsupportedTopology(motor: MotorSpec): string | null {
  const combined = `${motor.windingType || ''} ${motor.internalConnection || ''} ${motor.model || ''} ${motor.notes || ''}`.toLowerCase();

  if (combined.includes('dahlander')) {
    return 'Enrolamento Dahlander (comutação de polos / dupla velocidade) requer matriz específica de derivação média não coberta pelo gerador automático.';
  }
  if (
    combined.includes('dupla velocidade') ||
    combined.includes('duas velocidades') ||
    combined.includes('2 velocidades') ||
    combined.includes('multi velocidade') ||
    combined.includes('multivelocidade') ||
    combined.includes('enrolamentos independentes') ||
    combined.includes('polos comut')
  ) {
    return 'Motores de múltiplas velocidades / polos comutáveis possuem topologia dedicada fora do escopo automático de bancada.';
  }
  if (combined.includes('pam') && combined.includes('polo')) {
    return 'Enrolamento PAM (modulação de amplitude de polos) está fora do escopo do gerador automático.';
  }
  if (combined.includes('bifásic') || combined.includes('bifasic')) {
    return 'Motores bifásicos puros estão fora do escopo (suporte verificado para trifásicos e monofásicos com auxiliar em 90°).';
  }
  if (!Number.isInteger(motor.poles) || motor.poles < 2 || motor.poles % 2 !== 0) {
    return `Número de polos inválido (${motor.poles}). Motores de indução exigem número par de polos (2, 4, 6, 8...).`;
  }
  if (motor.phaseType === 'monofasico' && motor.poles > 6) {
    return `Monofásico de ${motor.poles} polos fora do escopo verificado (suporte focado em 2, 4 e 6 polos com quadratura elétrica de 90°).`;
  }
  return null;
}

// ============================================================================
// Group Endpoint & Jumper Routing Helpers
// ============================================================================

function getGroupEndpoints(groupCoils: PhysicalCoil[], traverseSign: 1 | -1) {
  if (groupCoils.length === 0) {
    return {
      entry: { slot: 1, side: 'single' as SlotLayerSide },
      exit: { slot: 1, side: 'single' as SlotLayerSide },
      loops: [] as { from: SlotTerminal; to: SlotTerminal }[],
      slotsChain: [] as string[],
    };
  }

  const ordered = traverseSign === 1 ? groupCoils : [...groupCoils].reverse();
  const segments = ordered.map((c) =>
    traverseSign === 1
      ? {
          inT: { slot: c.fromSlot, side: c.fromSide },
          outT: { slot: c.toSlot, side: c.toSide },
        }
      : {
          inT: { slot: c.toSlot, side: c.toSide },
          outT: { slot: c.fromSlot, side: c.fromSide },
        }
  );

  const loops: { from: SlotTerminal; to: SlotTerminal }[] = [];
  for (let i = 0; i < segments.length - 1; i++) {
    loops.push({
      from: segments[i].outT,
      to: segments[i + 1].inT,
    });
  }

  return {
    entry: segments[0].inT,
    exit: segments[segments.length - 1].outT,
    loops,
    slotsChain: segments.map((s) => `${s.inT.slot}→${s.outT.slot}`),
  };
}

function assignJumperLanes(
  rawJumpers: Omit<JumperArc, 'lane'>[],
  slots: number
): JumperArc[] {
  const occupied: Array<{ min: number; max: number }[]> = [];
  const result: JumperArc[] = [];

  const withSpan = rawJumpers.map((j) => {
    const a = j.from.slot + (j.from.side === 'bottom' ? 0.25 : 0);
    const b = j.to.slot + (j.to.side === 'bottom' ? 0.25 : 0);
    return { j, min: Math.min(a, b), max: Math.max(a, b), span: Math.abs(b - a) };
  });

  withSpan.sort((x, y) => x.span - y.span || x.min - y.min);

  const pad = slots <= 24 ? 0.45 : 0.35;
  for (const item of withSpan) {
    let laneIdx = 0;
    while (true) {
      if (!occupied[laneIdx]) occupied[laneIdx] = [];
      const collides = occupied[laneIdx].some(
        (seg) => !(item.max + pad < seg.min || item.min - pad > seg.max)
      );
      if (!collides) {
        occupied[laneIdx].push({ min: item.min, max: item.max });
        result.push({ ...item.j, lane: laneIdx });
        break;
      }
      laneIdx++;
    }
  }

  return result;
}

// ============================================================================
// Slot Occupation Builder & Electromagnetic Validator
// ============================================================================

function buildSlotOccupations(
  slots: number,
  poles: number,
  phaseType: MotorSpec['phaseType'],
  coils: PhysicalCoil[]
): { occupations: SlotOccupation[]; overflowSlots: number[] } {
  const occupations: SlotOccupation[] = Array.from({ length: slots }, (_, idx) => {
    const slot = idx + 1;
    const angle = computeSlotElectricalAngle(slot, slots, poles);
    const poleNumber = Math.min(poles, Math.floor(((slot - 1) * poles) / slots) + 1);
    if (phaseType === 'trifasico') {
      const belt = classifySlotStarBelt(angle);
      return {
        slot,
        electricalAngleDeg: Number(angle.toFixed(2)),
        slotStarPhase: belt.phase,
        slotStarPolarity: belt.polarity === 1 ? '+' : '-',
        poleNumber,
        topLayer: null,
        bottomLayer: null,
        sidesCount: 0,
      };
    }
    return {
      slot,
      electricalAngleDeg: Number(angle.toFixed(2)),
      slotStarPhase: 'PRINCIPAL',
      slotStarPolarity: poleNumber % 2 === 1 ? '+' : '-',
      poleNumber,
      topLayer: null,
      bottomLayer: null,
      sidesCount: 0,
    };
  });

  const overflowSet = new Set<number>();

  const placeSide = (
    slot: number,
    preferredSide: SlotLayerSide,
    occ: SlotLayerOccupancy
  ) => {
    const entry = occupations[slot - 1];
    if (!entry) return;
    entry.sidesCount += 1;

    if (preferredSide === 'top' || preferredSide === 'single') {
      if (!entry.topLayer) {
        entry.topLayer = occ;
      } else if (!entry.bottomLayer) {
        entry.bottomLayer = occ;
      } else {
        overflowSet.add(slot);
      }
    } else {
      if (!entry.bottomLayer) {
        entry.bottomLayer = occ;
      } else if (!entry.topLayer) {
        entry.topLayer = occ;
      } else {
        overflowSet.add(slot);
      }
    }
  };

  for (const coil of coils) {
    const entryDir: '+' | '-' = coil.polarity === 1 ? '+' : '-';
    const exitDir: '+' | '-' = coil.polarity === 1 ? '-' : '+';

    placeSide(coil.fromSlot, coil.fromSide, {
      coilId: coil.id,
      phase: coil.phase,
      groupIndex: coil.groupIdx,
      orderGroupIndex: coil.orderGroupIdx,
      direction: entryDir,
      role: 'entry',
    });

    placeSide(coil.toSlot, coil.toSide, {
      coilId: coil.id,
      phase: coil.phase,
      groupIndex: coil.groupIdx,
      orderGroupIndex: coil.orderGroupIdx,
      direction: exitDir,
      role: 'exit',
    });
  }

  // Update monofásico slotStarPhase from actual occupancy so JSON consumers see accurate primary/aux placement
  if (phaseType === 'monofasico') {
    for (const occ of occupations) {
      const primarySide = occ.topLayer || occ.bottomLayer;
      if (primarySide) {
        occ.slotStarPhase = primarySide.phase === 'AUX' ? 'AUXILIAR' : 'PRINCIPAL';
        occ.slotStarPolarity = primarySide.direction;
      }
    }
  }

  return {
    occupations,
    overflowSlots: Array.from(overflowSet).sort((a, b) => a - b),
  };
}

function computePhasePhasors(
  coils: PhysicalCoil[],
  slots: number,
  poles: number,
  phases: WindingPhaseId[]
): PhasePhasorResult[] {
  const gammaRad = ((180 * poles) / slots) * (Math.PI / 180);

  return phases.map((phase) => {
    const phaseCoils = coils.filter((c) => c.phase === phase);
    let sumRe = 0;
    let sumIm = 0;
    let sumScalarCoilEmf = 0;
    let sumKp = 0;

    for (const c of phaseCoils) {
      const alphaFrom = ((c.fromSlot - 1) * gammaRad);
      const alphaTo = ((c.toSlot - 1) * gammaRad);
      // Coil EMF vector along its polarity: polarity * (e^{j*alphaFrom} - e^{j*alphaTo})
      const re = c.polarity * (Math.cos(alphaFrom) - Math.cos(alphaTo));
      const im = c.polarity * (Math.sin(alphaFrom) - Math.sin(alphaTo));
      const mag = Math.hypot(re, im);
      sumRe += re;
      sumIm += im;
      sumScalarCoilEmf += mag;

      const spanElecRad = (c.spanSlots * gammaRad) / 2;
      sumKp += Math.abs(Math.sin(spanElecRad));
    }

    const magnitude = Math.hypot(sumRe, sumIm);
    const angleDeg =
      magnitude > 1e-6 ? normalizeDeg((Math.atan2(sumIm, sumRe) * 180) / Math.PI) : 0;
    const n = phaseCoils.length;
    const kw = n > 0 ? magnitude / (2 * n) : 0;
    const kp = n > 0 ? sumKp / n : 0;
    const kd = sumScalarCoilEmf > 1e-6 ? magnitude / sumScalarCoilEmf : 0;

    return {
      phase,
      coilCount: n,
      real: Number(sumRe.toFixed(4)),
      imag: Number(sumIm.toFixed(4)),
      magnitude: Number(magnitude.toFixed(4)),
      angleDeg: Number(angleDeg.toFixed(2)),
      kd: Number(kd.toFixed(4)),
      kp: Number(kp.toFixed(4)),
      kw: Number(kw.toFixed(4)),
    };
  });
}

// ============================================================================
// Three-Phase Winding Engine (Layers 1, 2, 3)
// ============================================================================

interface PhaseGroupSpec {
  phase: 'U' | 'V' | 'W';
  groupIdx: number; // physical group index 0..G-1
  polarity: 1 | -1; // +1 for North/U+, -1 for South/U-
  coils: PhysicalCoil[];
}

function groupSlotsIntoBelts(
  slots: number,
  poles: number,
  targetPhase: 'U' | 'V' | 'W'
): Array<{ polarity: 1 | -1; slots: number[] }> {
  // Collect all slots belonging to targetPhase via the exact Slot-Star angle formula
  const slotEntries: Array<{ slot: number; polarity: 1 | -1 }> = [];
  for (let s = 1; s <= slots; s++) {
    const angle = computeSlotElectricalAngle(s, slots, poles);
    const belt = classifySlotStarBelt(angle);
    if (belt.phase === targetPhase) {
      slotEntries.push({ slot: s, polarity: belt.polarity });
    }
  }

  if (slotEntries.length === 0) return [];

  // Merge consecutive slots with identical polarity into pole groups (handling wrap-around)
  const groups: Array<{ polarity: 1 | -1; slots: number[] }> = [];
  for (const entry of slotEntries) {
    const last = groups[groups.length - 1];
    if (last && last.polarity === entry.polarity && entry.slot === last.slots[last.slots.length - 1] + 1) {
      last.slots.push(entry.slot);
    } else {
      groups.push({ polarity: entry.polarity, slots: [entry.slot] });
    }
  }

  // Merge wrap-around group if last slot === slots and first slot === 1 with same polarity
  if (
    groups.length > 1 &&
    groups[0].polarity === groups[groups.length - 1].polarity &&
    groups[0].slots[0] === 1 &&
    groups[groups.length - 1].slots[groups[groups.length - 1].slots.length - 1] === slots
  ) {
    const wrapped = groups.pop()!;
    groups[0].slots = [...wrapped.slots, ...groups[0].slots];
  }

  // Order groups so the first positive belt (U+ / V+ / W+) comes first
  const firstPosIdx = groups.findIndex((g) => g.polarity === 1);
  if (firstPosIdx > 0) {
    return [...groups.slice(firstPosIdx), ...groups.slice(0, firstPosIdx)];
  }
  return groups;
}

function buildTrifasicoPlan(motor: MotorSpec): WindingPlan {
  const S = Math.round(motor.slots || 0);
  const P = Math.round(motor.poles || 0);
  const pPairs = P / 2;
  const polePitch = P > 0 ? S / P : 0;
  const qExact = P > 0 ? S / (P * 3) : 0;
  const isFractionalQ = Math.abs(qExact - Math.round(qExact)) > 1e-4;
  const isDoubleLayer = detectLayerFromWindingType(motor.windingType) === 'dupla';

  const errors: WindingValidationIssue[] = [];
  const warnings: WindingValidationIssue[] = [];

  // Structural pre-checks
  if (S < 6 || S % 3 !== 0) {
    errors.push({
      code: 'SLOTS_NOT_DIVISIBLE_BY_3',
      parameter: 'ranhuras',
      message: `Estator trifásico com ${S} ranhuras é fisicamente impossível: o número de ranhuras (Z) deve ser múltiplo de 3 e ≥ 6.`,
    });
  }

  const symmetryT = gcd(S, pPairs);
  if (S >= 6 && S % 3 === 0 && (S / symmetryT) % 3 !== 0) {
    errors.push({
      code: 'ASYMMETRIC_FRACTIONAL_SLOTS',
      parameter: 'ranhuras / polos',
      message: `A combinação Z=${S} ranhuras e P=${P} polos (q=${qExact.toFixed(2)}) não admite enrolamento trifásico simétrico de 120° (Z / mdc(Z, p) = ${S / symmetryT} não é múltiplo de 3).`,
    });
  }

  if (!isDoubleLayer && S % 2 !== 0) {
    errors.push({
      code: 'ODD_SLOTS_SINGLE_LAYER',
      parameter: 'ranhuras / tipo_enrolamento',
      message: `Enrolamento de camada única exige número par de ranhuras (Z=${S} é ímpar).`,
    });
  }

  if (!isDoubleLayer && isFractionalQ) {
    errors.push({
      code: 'FRACTIONAL_SINGLE_LAYER_UNSUPPORTED',
      parameter: 'tipo_enrolamento / ranhuras',
      message: `Enrolamento fracionário (q=${qExact.toFixed(2)}) em camada única não fecha simetricamente com 1 lado/ranhura; altere para Dupla Camada.`,
    });
  }

  const defaultSpan = Math.max(1, Math.round(polePitch));
  const pitchSpans = parsePitchSpans(motor.pitch, defaultSpan);
  const maxSpan = Math.max(...pitchSpans);
  const minSpan = Math.min(...pitchSpans);

  if (minSpan < 1 || maxSpan >= S) {
    errors.push({
      code: 'INVALID_PITCH_SPAN',
      parameter: 'passo_de_bobina',
      message: `Passo "${motor.pitch}" produz abertura de ${minSpan}..${maxSpan} ranhuras, incompatível com estator de ${S} ranhuras.`,
    });
  }

  // Bail early if fundamental geometry is impossible
  if (errors.length > 0) {
    return buildInvalidPlan(motor, S, P, isDoubleLayer, false, isFractionalQ, qExact, polePitch, errors, warnings);
  }

  const connStr = (motor.internalConnection || 'Série').toLowerCase();
  const isFourParallel = connStr.includes('4 paral');
  const isTwoParallel =
    !isFourParallel &&
    (connStr.includes('2 paral') ||
      connStr.includes('paralelo') ||
      motor.leadsCount === 12 ||
      motor.leadsCount === 9);
  const isNineLead = motor.leadsCount === 9;
  const isTwelveLead = motor.leadsCount === 12;

  const coils: PhysicalCoil[] = [];
  const phaseGroupsMap: Record<'U' | 'V' | 'W', PhaseGroupSpec[]> = { U: [], V: [], W: [] };
  let topology: WindingTopologyKind = 'trifasico-dupla-camada-imbricado';
  let isConsequentPoles = false;

  const phaseOrder: Array<'U' | 'V' | 'W'> = ['U', 'V', 'W'];

  if (isDoubleLayer) {
    // =========================================================================
    // LAYER 1 + 2: DOUBLE-LAYER THREE-PHASE VIA EXACT SLOT-STAR PHASOR ALLOCATION
    // Supports: integer q, short-pitched lap (e.g. 36R 4P 1-8), concentric
    // double-layer (e.g. 48R 4P 1-8-10-12-14), and symmetric fractional q (e.g. 36R 8P q=1.5)
    // =========================================================================
    const qInt = Math.round(qExact);
    const isConcentricDoubleLayer =
      !isFractionalQ &&
      pitchSpans.length === qInt &&
      qInt >= 2 &&
      pitchSpans.every((sp, i) => i === 0 || sp - pitchSpans[i - 1] === 2);

    if (pitchSpans.length > 1 && !isConcentricDoubleLayer) {
      errors.push({
        code: 'INVALID_DOUBLE_LAYER_PITCH',
        parameter: 'passo_de_bobina',
        message: `Passo "${motor.pitch}" (${pitchSpans.length} aberturas) é inválido para dupla camada em ${S}R/${P}P (q=${Number(qExact.toFixed(2))}). Informe passo único imbricado (ex: 1-${Math.round(polePitch) + 1} ou encurtado) ou passo concêntrico completo com ${qInt} bobinas por grupo.`,
      });
      return buildInvalidPlan(motor, S, P, isDoubleLayer, false, isFractionalQ, qExact, polePitch, errors, warnings);
    }

    topology = isConcentricDoubleLayer
      ? 'trifasico-dupla-camada-concentrico'
      : 'trifasico-dupla-camada-imbricado';

    const lapSpan = pitchSpans[0];

    // Concentric spans descending from outermost to innermost so slot s0 gets largest span
    const concentricDesc = [...pitchSpans].sort((a, b) => b - a);
    const gammaDeg = (180 * P) / S;

    for (const phase of phaseOrder) {
      const belts = groupSlotsIntoBelts(S, P, phase);
      belts.forEach((belt, gIdx) => {
        const groupCoils: PhysicalCoil[] = [];
        belt.slots.forEach((fromSlot, cIdx) => {
          const span = isConcentricDoubleLayer ? concentricDesc[cIdx] : lapSpan;
          const toSlot = modSlot(fromSlot + span, S);
          const coil: PhysicalCoil = {
            id: `${phase}-G${gIdx + 1}-C${cIdx + 1}`,
            fromSlot,
            toSlot,
            fromSide: 'top',
            toSide: 'bottom',
            phase,
            groupIdx: gIdx,
            orderGroupIdx: gIdx,
            polarity: belt.polarity,
            spanSlots: span,
            electricalSpanDeg: Number((span * gammaDeg).toFixed(2)),
          };
          coils.push(coil);
          groupCoils.push(coil);
        });
        phaseGroupsMap[phase].push({
          phase,
          groupIdx: gIdx,
          polarity: belt.polarity,
          coils: groupCoils,
        });
      });
    }
  } else {
    // =========================================================================
    // LAYER 1 + 2: SINGLE-LAYER THREE-PHASE
    // Supports:
    //  A) Consequent Poles (P/2 groups/phase, e.g. 24R/4P 1-6-8, 36R/4P 1-8-10-12)
    //  B) Alternating Poles (P groups/phase):
    //     - Even q (e.g. 24R/2P 1-10-12: 2 coils/group)
    //     - Odd q >= 3 (e.g. 36R/4P 1-8-10: split groups 2-1-2-1 or chain)
    // =========================================================================
    const qInt = Math.round(qExact);
    const totalCoilsPerPhase = S / 6; // single layer = S/2 total coils = S/6 per phase
    const gammaDeg = (180 * P) / S;

    const declaredGroups = motor.groupsPerPhase;
    const wantsConsequentByGroups =
      declaredGroups !== undefined && declaredGroups === pPairs && pPairs >= 2;
    const wantsConsequentByPitch =
      qInt >= 2 &&
      pitchSpans.length === qInt &&
      pPairs >= 2 &&
      pitchSpans.every((sp, i) => i === 0 || sp - pitchSpans[i - 1] === 2) &&
      (declaredGroups === undefined || declaredGroups === pPairs);
    const forcedConsequentForOddQ = qInt === 1 && pPairs >= 2;

    isConsequentPoles =
      wantsConsequentByGroups || wantsConsequentByPitch || forcedConsequentForOddQ;

    if (isConsequentPoles) {
      topology = 'trifasico-camada-unica-polos-consequentes';
      const tauP = Math.round(polePitch);
      // Exact concentric spans for qInt coils in pole pitch tau_p:
      //   outermost = tau_p + qInt - 1, ..., innermost = tau_p - qInt + 1 (step -2)
      const expectedConcentricDesc: number[] = [];
      for (let i = 0; i < qInt; i++) {
        expectedConcentricDesc.push(tauP + (qInt - 1) - 2 * i);
      }
      const expectedConcentricLabel = `1-${expectedConcentricDesc
        .slice()
        .reverse()
        .map((s) => s + 1)
        .join('-')}`;

      // Verify if user's pitchSpans match either exact concentric OR full-pitch lap (span = polePitch)
      const userDesc = [...pitchSpans].sort((a, b) => b - a);
      const isExactConcentric =
        userDesc.length === qInt &&
        userDesc.every((v, i) => v === expectedConcentricDesc[i]);
      const isFullPitchLap =
        pitchSpans.length === 1 && pitchSpans[0] === tauP;

      if (!isExactConcentric && !isFullPitchLap) {
        errors.push({
          code: 'INVALID_CONSEQUENT_PITCH',
          parameter: 'passo_de_bobina',
          message: `Passo "${motor.pitch}" incompatível com camada única em polos consequentes (${S}R/${P}P). Esperado passo concêntrico ${expectedConcentricLabel} ou passo pleno 1-${tauP + 1}.`,
        });
        return buildInvalidPlan(motor, S, P, isDoubleLayer, true, isFractionalQ, qExact, polePitch, errors, warnings);
      }

      const useSpans = isFullPitchLap ? Array(qInt).fill(tauP) : userDesc;

      for (const phase of phaseOrder) {
        const posBelts = groupSlotsIntoBelts(S, P, phase).filter((b) => b.polarity === 1);
        posBelts.forEach((belt, gIdx) => {
          const groupCoils: PhysicalCoil[] = [];
          belt.slots.forEach((fromSlot, cIdx) => {
            const span = useSpans[cIdx % useSpans.length];
            const toSlot = modSlot(fromSlot + span, S);
            const coil: PhysicalCoil = {
              id: `${phase}-G${gIdx + 1}-C${cIdx + 1}`,
              fromSlot,
              toSlot,
              fromSide: 'single',
              toSide: 'single',
              phase,
              groupIdx: gIdx,
              orderGroupIdx: gIdx,
              polarity: 1, // All groups traversed in the SAME direction (Fim-com-Início = Polos Consequentes!)
              spanSlots: span,
              electricalSpanDeg: Number((span * gammaDeg).toFixed(2)),
            };
            coils.push(coil);
            groupCoils.push(coil);
          });
          phaseGroupsMap[phase].push({
            phase,
            groupIdx: gIdx,
            polarity: 1,
            coils: groupCoils,
          });
        });
      }
    } else {
      // Alternating Poles Single-Layer (P groups per phase, Fim-com-Fim / Início-com-Início)
      topology = 'trifasico-camada-unica-polos-alternados';
      const tauP = Math.round(polePitch);

      if (qInt % 2 === 0) {
        // Even q (e.g. 24R/2P q=4 -> 2 coils/group; 48R/4P q=4 -> 2 coils/group; 24R/4P q=2 -> 1 coil/group)
        const coilsPerGroup = qInt / 2;
        const userDesc = [...pitchSpans].sort((a, b) => b - a);
        const idealConcentricDesc = Array.from(
          { length: coilsPerGroup },
          (_, c) => tauP - 1 - 2 * c
        );
        const matchesUserSpans =
          userDesc.length === coilsPerGroup &&
          userDesc.every((v, i) => v === idealConcentricDesc[i]);
        const isLapValid =
          pitchSpans.length === 1 &&
          pitchSpans[0] === tauP - coilsPerGroup;

        if (!matchesUserSpans && !isLapValid) {
          const expectedConcLabel = `1-${idealConcentricDesc
            .slice()
            .reverse()
            .map((s) => s + 1)
            .join('-')}`;
          errors.push({
            code: 'INVALID_SINGLE_LAYER_PITCH',
            parameter: 'passo_de_bobina',
            message: `Passo "${motor.pitch}" incompatível com camada única de polos alternados em ${S}R/${P}P (q=${qInt}). Esperado passo concêntrico ${expectedConcLabel} ou passo imbricado 1-${tauP - coilsPerGroup + 1}.`,
          });
          return buildInvalidPlan(motor, S, P, isDoubleLayer, false, isFractionalQ, qExact, polePitch, errors, warnings);
        }

        const chosenSpans = matchesUserSpans
          ? userDesc
          : Array(coilsPerGroup).fill(pitchSpans[0]);

        for (const phase of phaseOrder) {
          const belts = groupSlotsIntoBelts(S, P, phase);
          belts.forEach((belt, gIdx) => {
            const entrySlots = belt.slots.slice(0, coilsPerGroup);
            const groupCoils: PhysicalCoil[] = [];
            entrySlots.forEach((fromSlot, cIdx) => {
              const span = chosenSpans[cIdx % chosenSpans.length];
              const toSlot = modSlot(fromSlot + span, S);
              const coil: PhysicalCoil = {
                id: `${phase}-G${gIdx + 1}-C${cIdx + 1}`,
                fromSlot,
                toSlot,
                fromSide: 'single',
                toSide: 'single',
                phase,
                groupIdx: gIdx,
                orderGroupIdx: gIdx,
                polarity: belt.polarity,
                spanSlots: span,
                electricalSpanDeg: Number((span * gammaDeg).toFixed(2)),
              };
              coils.push(coil);
              groupCoils.push(coil);
            });
            phaseGroupsMap[phase].push({
              phase,
              groupIdx: gIdx,
              polarity: belt.polarity,
              coils: groupCoils,
            });
          });
        }
      } else {
        // Odd q >= 3 in alternating-pole single-layer (e.g. 36R/4P q=3 -> split groups 2-1-2-1, pitch 1-8-10 or full-pitch 1-10)
        const k = Math.floor(qInt / 2);
        const bigSize = k + 1;
        const smallSize = k;
        const expectedSplitConcentricAsc = Array.from(
          { length: bigSize },
          (_, idx) => tauP - 2 * k + 2 * idx
        );
        const useFullPitchChain =
          pitchSpans.length === 1 && pitchSpans[0] === tauP;
        const useSplitConcentric =
          pitchSpans.length === expectedSplitConcentricAsc.length &&
          pitchSpans.every((v, i) => v === expectedSplitConcentricAsc[i]);

        if (!useFullPitchChain && !useSplitConcentric) {
          const expectedSplitLabel = `1-${expectedSplitConcentricAsc.map((s) => s + 1).join('-')}`;
          errors.push({
            code: 'INVALID_SINGLE_LAYER_PITCH',
            parameter: 'passo_de_bobina',
            message: `Passo "${motor.pitch}" incompatível com camada única de polos alternados em ${S}R/${P}P (q=${qInt}). Esperado passo concêntrico ${expectedSplitLabel} ou passo pleno 1-${tauP + 1}.`,
          });
          return buildInvalidPlan(motor, S, P, isDoubleLayer, false, isFractionalQ, qExact, polePitch, errors, warnings);
        }

        for (const phase of phaseOrder) {
          const belts = groupSlotsIntoBelts(S, P, phase);
          belts.forEach((belt, gIdx) => {
            const isBig = belt.polarity === 1;
            const groupCoils: PhysicalCoil[] = [];

            if (useFullPitchChain) {
              const entrySlots = isBig
                ? belt.slots.slice(0, bigSize)
                : belt.slots.slice(bigSize, qInt);
              entrySlots.forEach((fromSlot, cIdx) => {
                const toSlot = modSlot(fromSlot + tauP, S);
                const coil: PhysicalCoil = {
                  id: `${phase}-G${gIdx + 1}-C${cIdx + 1}`,
                  fromSlot,
                  toSlot,
                  fromSide: 'single',
                  toSide: 'single',
                  phase,
                  groupIdx: gIdx,
                  orderGroupIdx: gIdx,
                  polarity: belt.polarity,
                  spanSlots: tauP,
                  electricalSpanDeg: Number((tauP * gammaDeg).toFixed(2)),
                };
                coils.push(coil);
                groupCoils.push(coil);
              });
            } else {
              // Concentric split alternating (e.g. 36R/4P 1-8-10: spans 9 & 7 on big group, span 7 on small group)
              const entrySlots = isBig
                ? belt.slots.slice(smallSize, qInt)
                : belt.slots.slice(bigSize, qInt);

              entrySlots.forEach((fromSlot, cIdx) => {
                const span = isBig
                  ? tauP - 2 * cIdx
                  : tauP - 2 - 2 * cIdx;
                const toSlot = modSlot(fromSlot + span, S);
                const coil: PhysicalCoil = {
                  id: `${phase}-G${gIdx + 1}-C${cIdx + 1}`,
                  fromSlot,
                  toSlot,
                  fromSide: 'single',
                  toSide: 'single',
                  phase,
                  groupIdx: gIdx,
                  orderGroupIdx: gIdx,
                  polarity: belt.polarity,
                  spanSlots: span,
                  electricalSpanDeg: Number((span * gammaDeg).toFixed(2)),
                };
                coils.push(coil);
                groupCoils.push(coil);
              });
            }

            phaseGroupsMap[phase].push({
              phase,
              groupIdx: gIdx,
              polarity: belt.polarity,
              coils: groupCoils,
            });
          });
        }
      }
    }

    // Check total coils sanity
    if (coils.length !== totalCoilsPerPhase * 3) {
      errors.push({
        code: 'COIL_COUNT_MISMATCH',
        parameter: 'ranhuras / grupos_por_fase',
        message: `Número de bobinas geradas (${coils.length}) diverge do esperado para camada única (${totalCoilsPerPhase * 3}).`,
      });
    }
  }

  // ===========================================================================
  // LAYER 3: REAL BRIDGES (JUMPERS), INTERNAL LOOPS & TERMINAL LEADS
  // ===========================================================================
  const requestedBranches = isFourParallel
    ? 4
    : isTwelveLead || isNineLead || isTwoParallel
    ? 2
    : 1;

  if (requestedBranches > 1) {
    let branchErrorAdded = false;
    for (const phase of phaseOrder) {
      const groups = phaseGroupsMap[phase];
      const G = groups.length;
      if (G < requestedBranches || G % requestedBranches !== 0) {
        if (!branchErrorAdded) {
          errors.push({
            code: 'UNBALANCED_PARALLEL_BRANCHES',
            parameter: 'tipo_ligacao / grupos_por_fase',
            message: `Ligação com ${requestedBranches} ramos paralelos (ou ${motor.leadsCount} pontas) é fisicamente incompatível com ${G} grupo(s) por fase: ${G} não é divisível por ${requestedBranches} e geraria corrente circulante desequilibrada.`,
          });
          branchErrorAdded = true;
        }
        continue;
      }

      const step = G / requestedBranches;
      const branchCoilCounts: number[] = [];
      for (let b = 0; b < requestedBranches; b++) {
        const slice = groups.slice(b * step, (b + 1) * step);
        branchCoilCounts.push(slice.reduce((acc, g) => acc + g.coils.length, 0));
      }
      const allEqual = branchCoilCounts.every((c) => c === branchCoilCounts[0]);
      if (!allEqual && !branchErrorAdded) {
        errors.push({
          code: 'UNBALANCED_PARALLEL_BRANCHES',
          parameter: 'tipo_ligacao / grupos_por_fase',
          message: `Desequilíbrio físico nos ${requestedBranches} ramos paralelos da Fase ${phase}: distribuição de bobinas por ramo [${branchCoilCounts.join(', ')}] não é idêntica.`,
        });
        branchErrorAdded = true;
      }
    }

    if (branchErrorAdded) {
      return buildInvalidPlan(
        motor,
        S,
        P,
        isDoubleLayer,
        isConsequentPoles,
        isFractionalQ,
        qExact,
        polePitch,
        errors,
        warnings
      );
    }
  }

  const nineLeadTopo = isNineLead ? detectNineLeadTopology(motor) : null;
  if (isNineLead && nineLeadTopo === 'assumed-star') {
    warnings.push({
      code: 'NINE_LEAD_TOPOLOGY_ASSUMED',
      parameter: 'tipo_ligacao',
      message:
        'Motor 9 pontas sem fechamento interno declarado: topologia Estrela Interna (Y/YY) foi presumida. Confirme na placa ou na cabeça de bobina antes de fechar 4-5-6 (nunca unir 4-5-6 em 9 pontas Triângulo interno).',
    });
  }

  const internalLoops: InternalLoop[] = [];
  const rawJumpers: Omit<JumperArc, 'lane'>[] = [];
  const leads: LeadExit[] = [];
  const traces: PhaseTraceStep[] = [];

  const phaseMeta: Record<
    'U' | 'V' | 'W',
    {
      title: string;
      s6: string;
      e6: string;
      s12: [string, string];
      e12: [string, string];
    }
  > = {
    U: { title: 'Fase U (L1)', s6: '1', e6: '4', s12: ['1', '7'], e12: ['4', '10'] },
    V: { title: 'Fase V (L2)', s6: '2', e6: '5', s12: ['2', '8'], e12: ['5', '11'] },
    W: { title: 'Fase W (L3)', s6: '3', e6: '6', s12: ['3', '9'], e12: ['6', '12'] },
  };

  for (const phase of phaseOrder) {
    const color = PHASE_COLORS[phase];
    const meta = phaseMeta[phase];
    const groups = phaseGroupsMap[phase];
    const G = groups.length;

    const endpoints = groups.map((g, idx) => {
      // Consequent poles: ALL groups traverse with sign +1 (Fim-com-Início)!
      // Alternating poles: groups alternate +1, -1, +1, -1 (Fim-com-Fim / Início-com-Início)!
      const traverseSign: 1 | -1 = isConsequentPoles ? 1 : g.polarity;
      const ep = getGroupEndpoints(g.coils, traverseSign);
      ep.loops.forEach((lp) => {
        internalLoops.push({
          from: lp.from,
          to: lp.to,
          phase,
          orderGroupIdx: idx,
          color,
        });
      });
      return {
        idx,
        traverseSign,
        ...ep,
      };
    });

    const groupsSummary = endpoints.map((g, idx) => {
      const polLabel = isConsequentPoles
        ? 'N (Conseq.)'
        : g.traverseSign === 1
        ? 'N (↑)'
        : 'S (↓)';
      return `G${idx + 1} [${polLabel}]: ${g.slotsChain.join(', ')}`;
    });
    const jumpersSummary: string[] = [];
    const leadsSummary: string[] = [];

    if (G === 0) continue;

    if (isTwelveLead || isNineLead) {
      const half = G / 2;
      const circuitA = endpoints.slice(0, half);
      const circuitB = endpoints.slice(half);

      for (let i = 0; i < circuitA.length - 1; i++) {
        const fromG = circuitA[i];
        const toG = circuitA[i + 1];
        const jLabel = isConsequentPoles
          ? `F→I G${i + 1}-G${i + 2}`
          : fromG.traverseSign === 1
          ? `F→F G${i + 1}-G${i + 2}`
          : `I→I G${i + 1}-G${i + 2}`;
        rawJumpers.push({
          id: `${phase}-A-${i}`,
          from: fromG.exit,
          to: toG.entry,
          color,
          phase,
          fromGroupIdx: fromG.idx,
          toGroupIdx: toG.idx,
          kind: 'series',
          label: jLabel,
        });
        jumpersSummary.push(
          `Ramo A (${jLabel}): R${fromG.exit.slot} → R${toG.entry.slot}`
        );
      }

      for (let i = 0; i < circuitB.length - 1; i++) {
        const fromG = circuitB[i];
        const toG = circuitB[i + 1];
        const gNum = half + i + 1;
        const jLabel = isConsequentPoles
          ? `F→I G${gNum}-G${gNum + 1}`
          : fromG.traverseSign === 1
          ? `F→F G${gNum}-G${gNum + 1}`
          : `I→I G${gNum}-G${gNum + 1}`;
        rawJumpers.push({
          id: `${phase}-B-${i}`,
          from: fromG.exit,
          to: toG.entry,
          color,
          phase,
          fromGroupIdx: fromG.idx,
          toGroupIdx: toG.idx,
          kind: 'series',
          label: jLabel,
        });
        jumpersSummary.push(
          `Ramo B (${jLabel}): R${fromG.exit.slot} → R${toG.entry.slot}`
        );
      }

      const isNineInternalDelta = isNineLead && nineLeadTopo === 'delta';
      const leadEndB = isNineLead
        ? isNineInternalDelta
          ? `${meta.e12[1]}Δ`
          : `${meta.e12[1]}*`
        : meta.e12[1];
      const leadEndBSub = isNineLead
        ? isNineInternalDelta
          ? 'Δ Int.'
          : 'Y Int.'
        : IEC_12_LABELS[meta.e12[1]];

      leads.push(
        {
          id: `lead-${meta.s12[0]}`,
          terminal: circuitA[0].entry,
          label: meta.s12[0],
          subLabel: IEC_12_LABELS[meta.s12[0]],
          direction: 'in',
          color,
          phase,
          orderGroupIdx: circuitA[0].idx,
          circuitId: `${phase}-A`,
        },
        {
          id: `lead-${meta.e12[0]}`,
          terminal: circuitA[circuitA.length - 1].exit,
          label: meta.e12[0],
          subLabel: IEC_12_LABELS[meta.e12[0]],
          direction: 'out',
          color,
          phase,
          orderGroupIdx: circuitA[circuitA.length - 1].idx,
          circuitId: `${phase}-A`,
        },
        {
          id: `lead-${meta.s12[1]}`,
          terminal: circuitB[0].entry,
          label: meta.s12[1],
          subLabel: IEC_12_LABELS[meta.s12[1]],
          direction: 'in',
          color,
          phase,
          orderGroupIdx: circuitB[0].idx,
          circuitId: `${phase}-B`,
        },
        {
          id: `lead-${meta.e12[1]}`,
          terminal: circuitB[circuitB.length - 1].exit,
          label: leadEndB,
          subLabel: leadEndBSub,
          direction: 'out',
          color,
          phase,
          orderGroupIdx: circuitB[circuitB.length - 1].idx,
          circuitId: `${phase}-B`,
        }
      );

      leadsSummary.push(
        `Ramo A: Ponta ${meta.s12[0]} (${IEC_12_LABELS[meta.s12[0]]}) entra em R${circuitA[0].entry.slot} · Ponta ${meta.e12[0]} (${IEC_12_LABELS[meta.e12[0]]}) sai de R${circuitA[circuitA.length - 1].exit.slot}`
      );
      leadsSummary.push(
        isNineLead
          ? isNineInternalDelta
            ? `Ramo B: Ponta ${meta.s12[1]} entra em R${circuitB[0].entry.slot} · Saída R${circuitB[circuitB.length - 1].exit.slot} fechada no Triângulo interno (Δ)`
            : `Ramo B: Ponta ${meta.s12[1]} entra em R${circuitB[0].entry.slot} · Saída R${circuitB[circuitB.length - 1].exit.slot} fechada no Centro Estrela interno (10-11-12)`
          : `Ramo B: Ponta ${meta.s12[1]} (${IEC_12_LABELS[meta.s12[1]]}) entra em R${circuitB[0].entry.slot} · Ponta ${meta.e12[1]} (${IEC_12_LABELS[meta.e12[1]]}) sai de R${circuitB[circuitB.length - 1].exit.slot}`
      );
    } else if (isFourParallel) {
      const step = G / 4;
      const branches = [0, 1, 2, 3].map((b) => endpoints.slice(b * step, (b + 1) * step));
      branches.forEach((branch, bIdx) => {
        for (let i = 0; i < branch.length - 1; i++) {
          const fromG = branch[i];
          const toG = branch[i + 1];
          const gNum = bIdx * step + i + 1;
          const jLabel = isConsequentPoles
            ? `F→I G${gNum}-G${gNum + 1}`
            : fromG.traverseSign === 1
            ? `F→F G${gNum}-G${gNum + 1}`
            : `I→I G${gNum}-G${gNum + 1}`;
          rawJumpers.push({
            id: `${phase}-4P-S-${bIdx}-${i}`,
            from: fromG.exit,
            to: toG.entry,
            color,
            phase,
            fromGroupIdx: fromG.idx,
            toGroupIdx: toG.idx,
            kind: 'series',
            label: jLabel,
          });
        }
        if (bIdx > 0) {
          rawJumpers.push({
            id: `${phase}-4P-IN-${bIdx}`,
            from: branches[0][0].entry,
            to: branch[0].entry,
            color,
            phase,
            fromGroupIdx: branches[0][0].idx,
            toGroupIdx: branch[0].idx,
            kind: 'parallel',
            label: `Paralelo Início (Ramo ${bIdx + 1})`,
          });
          rawJumpers.push({
            id: `${phase}-4P-OUT-${bIdx}`,
            from: branches[0][branches[0].length - 1].exit,
            to: branch[branch.length - 1].exit,
            color,
            phase,
            fromGroupIdx: branches[0][branches[0].length - 1].idx,
            toGroupIdx: branch[branch.length - 1].idx,
            kind: 'parallel',
            label: `Paralelo Fim (Ramo ${bIdx + 1})`,
          });
        }
      });

      leads.push(
        {
          id: `lead-${meta.s6}`,
          terminal: branches[0][0].entry,
          label: meta.s6,
          subLabel: IEC_6_LABELS[meta.s6],
          direction: 'in',
          color,
          phase,
          orderGroupIdx: branches[0][0].idx,
          circuitId: `${phase}-4P`,
        },
        {
          id: `lead-${meta.e6}`,
          terminal: branches[0][branches[0].length - 1].exit,
          label: meta.e6,
          subLabel: IEC_6_LABELS[meta.e6],
          direction: 'out',
          color,
          phase,
          orderGroupIdx: branches[0][branches[0].length - 1].idx,
          circuitId: `${phase}-4P`,
        }
      );

      jumpersSummary.push(
        `4 Ramos em paralelo: entradas unidas [${branches.map((b) => `R${b[0].entry.slot}`).join(' + ')}] e saídas unidas [${branches.map((b) => `R${b[b.length - 1].exit.slot}`).join(' + ')}]`
      );
      leadsSummary.push(
        `Ponta ${meta.s6} (${IEC_6_LABELS[meta.s6]}) entra em R${branches[0][0].entry.slot} · Ponta ${meta.e6} (${IEC_6_LABELS[meta.e6]}) sai de R${branches[0][branches[0].length - 1].exit.slot}`
      );
    } else if (isTwoParallel) {
      const half = G / 2;
      const branchA = endpoints.slice(0, half);
      const branchB = endpoints.slice(half);

      for (let i = 0; i < branchA.length - 1; i++) {
        const fromG = branchA[i];
        const toG = branchA[i + 1];
        const jLabel = isConsequentPoles
          ? `F→I G${i + 1}-G${i + 2}`
          : fromG.traverseSign === 1
          ? `F→F G${i + 1}-G${i + 2}`
          : `I→I G${i + 1}-G${i + 2}`;
        rawJumpers.push({
          id: `${phase}-PA-${i}`,
          from: fromG.exit,
          to: toG.entry,
          color,
          phase,
          fromGroupIdx: fromG.idx,
          toGroupIdx: toG.idx,
          kind: 'series',
          label: jLabel,
        });
        jumpersSummary.push(
          `Ramo A (${jLabel}): R${fromG.exit.slot} → R${toG.entry.slot}`
        );
      }

      for (let i = 0; i < branchB.length - 1; i++) {
        const fromG = branchB[i];
        const toG = branchB[i + 1];
        const gNum = half + i + 1;
        const jLabel = isConsequentPoles
          ? `F→I G${gNum}-G${gNum + 1}`
          : fromG.traverseSign === 1
          ? `F→F G${gNum}-G${gNum + 1}`
          : `I→I G${gNum}-G${gNum + 1}`;
        rawJumpers.push({
          id: `${phase}-PB-${i}`,
          from: fromG.exit,
          to: toG.entry,
          color,
          phase,
          fromGroupIdx: fromG.idx,
          toGroupIdx: toG.idx,
          kind: 'series',
          label: jLabel,
        });
        jumpersSummary.push(
          `Ramo B (${jLabel}): R${fromG.exit.slot} → R${toG.entry.slot}`
        );
      }

      rawJumpers.push(
        {
          id: `${phase}-PAR-IN`,
          from: branchA[0].entry,
          to: branchB[0].entry,
          color,
          phase,
          fromGroupIdx: branchA[0].idx,
          toGroupIdx: branchB[0].idx,
          kind: 'parallel',
          label: `Paralelo Ponta ${meta.s6}`,
        },
        {
          id: `${phase}-PAR-OUT`,
          from: branchA[branchA.length - 1].exit,
          to: branchB[branchB.length - 1].exit,
          color,
          phase,
          fromGroupIdx: branchA[branchA.length - 1].idx,
          toGroupIdx: branchB[branchB.length - 1].idx,
          kind: 'parallel',
          label: `Paralelo Ponta ${meta.e6}`,
        }
      );

      jumpersSummary.push(
        `Paralelo Entrada: unir R${branchA[0].entry.slot} + R${branchB[0].entry.slot} → Ponta ${meta.s6}`
      );
      jumpersSummary.push(
        `Paralelo Saída: unir R${branchA[branchA.length - 1].exit.slot} + R${branchB[branchB.length - 1].exit.slot} → Ponta ${meta.e6}`
      );

      leads.push(
        {
          id: `lead-${meta.s6}`,
          terminal: branchA[0].entry,
          label: meta.s6,
          subLabel: IEC_6_LABELS[meta.s6],
          direction: 'in',
          color,
          phase,
          orderGroupIdx: branchA[0].idx,
          circuitId: `${phase}-PAR`,
        },
        {
          id: `lead-${meta.e6}`,
          terminal: branchA[branchA.length - 1].exit,
          label: meta.e6,
          subLabel: IEC_6_LABELS[meta.e6],
          direction: 'out',
          color,
          phase,
          orderGroupIdx: branchA[branchA.length - 1].idx,
          circuitId: `${phase}-PAR`,
        }
      );
      leadsSummary.push(
        `Ponta ${meta.s6} (${IEC_6_LABELS[meta.s6]}) entra em R${branchA[0].entry.slot}+R${branchB[0].entry.slot} · Ponta ${meta.e6} (${IEC_6_LABELS[meta.e6]}) sai de R${branchA[branchA.length - 1].exit.slot}+R${branchB[branchB.length - 1].exit.slot}`
      );
    } else {
      // Pure Series Connection
      for (let i = 0; i < endpoints.length - 1; i++) {
        const fromG = endpoints[i];
        const toG = endpoints[i + 1];
        const jLabel = isConsequentPoles
          ? `F→I G${i + 1}-G${i + 2}`
          : fromG.traverseSign === 1
          ? `F→F G${i + 1}-G${i + 2}`
          : `I→I G${i + 1}-G${i + 2}`;
        rawJumpers.push({
          id: `${phase}-SER-${i}`,
          from: fromG.exit,
          to: toG.entry,
          color,
          phase,
          fromGroupIdx: fromG.idx,
          toGroupIdx: toG.idx,
          kind: 'series',
          label: jLabel,
        });
        jumpersSummary.push(
          `${jLabel}: R${fromG.exit.slot} → R${toG.entry.slot}`
        );
      }

      const endLabel = motor.leadsCount === 3 ? '★' : meta.e6;
      const endSub = motor.leadsCount === 3 ? 'Fech. Int.' : IEC_6_LABELS[meta.e6];

      leads.push(
        {
          id: `lead-${meta.s6}`,
          terminal: endpoints[0].entry,
          label: meta.s6,
          subLabel: IEC_6_LABELS[meta.s6],
          direction: 'in',
          color,
          phase,
          orderGroupIdx: endpoints[0].idx,
          circuitId: `${phase}-SER`,
        },
        {
          id: `lead-${meta.e6}`,
          terminal: endpoints[endpoints.length - 1].exit,
          label: endLabel,
          subLabel: endSub,
          direction: 'out',
          color,
          phase,
          orderGroupIdx: endpoints[endpoints.length - 1].idx,
          circuitId: `${phase}-SER`,
        }
      );

      leadsSummary.push(
        motor.leadsCount === 3
          ? `Ponta ${meta.s6} (${IEC_6_LABELS[meta.s6]}) entra em R${endpoints[0].entry.slot} · Saída em R${endpoints[endpoints.length - 1].exit.slot} fechada internamente`
          : `Ponta ${meta.s6} (${IEC_6_LABELS[meta.s6]}) entra em R${endpoints[0].entry.slot} · Ponta ${meta.e6} (${IEC_6_LABELS[meta.e6]}) sai de R${endpoints[endpoints.length - 1].exit.slot}`
      );
    }

    traces.push({
      phase,
      title: meta.title,
      color,
      leadStart: meta.s6,
      leadEnd: meta.e6,
      groupsSummary,
      jumpersSummary:
        jumpersSummary.length > 0 ? jumpersSummary : ['Sem jumpers externos (grupo único por fase)'],
      leadsSummary,
    });
  }

  // ===========================================================================
  // LAYER 4: ELECTROMAGNETIC VALIDATION
  // ===========================================================================
  const { occupations, overflowSlots } = buildSlotOccupations(S, P, 'trifasico', coils);
  const expectedSides: 1 | 2 = isDoubleLayer ? 2 : 1;

  const emptySlots = occupations.filter((o) => o.sidesCount < expectedSides).map((o) => o.slot);
  const overloadedSlots = Array.from(
    new Set([
      ...overflowSlots,
      ...occupations.filter((o) => o.sidesCount > expectedSides).map((o) => o.slot),
    ])
  ).sort((a, b) => a - b);

  if (emptySlots.length > 0) {
    errors.push({
      code: 'INCOMPLETE_SLOT_OCCUPANCY',
      parameter: 'passo_de_bobina / ranhuras',
      message: `Ocupação incompleta: ${emptySlots.length} ranhura(s) com menos de ${expectedSides} lado(s) de bobina (ex: R${emptySlots.slice(0, 6).join(', R')}). Verifique o passo "${motor.pitch}".`,
    });
  }

  if (overloadedSlots.length > 0) {
    errors.push({
      code: 'OVERLOADED_SLOT_OCCUPANCY',
      parameter: 'passo_de_bobina / tipo_enrolamento',
      message: `Colisão de lados de bobina: ${overloadedSlots.length} ranhura(s) excederam ${expectedSides} lado(s) por ranhura (ex: R${overloadedSlots.slice(0, 6).join(', R')}). Verifique o passo "${motor.pitch}" e a camada.`,
    });
  }

  const phasors = computePhasePhasors(coils, S, P, ['U', 'V', 'W']);
  const [pU, pV, pW] = phasors;

  if (pU.coilCount !== pV.coilCount || pV.coilCount !== pW.coilCount || pU.coilCount === 0) {
    errors.push({
      code: 'UNBALANCED_PHASE_COILS',
      parameter: 'ranhuras / polos',
      message: `Desequilíbrio no número de bobinas entre fases (U=${pU.coilCount}, V=${pV.coilCount}, W=${pW.coilCount}).`,
    });
  }

  const dUV = angularDiffDeg(pV.angleDeg, pU.angleDeg);
  const dVW = angularDiffDeg(pW.angleDeg, pV.angleDeg);
  const dWU = angularDiffDeg(pU.angleDeg, pW.angleDeg);
  const maxPhaseErr = Math.max(Math.abs(dUV - 120), Math.abs(dVW - 120), Math.abs(dWU - 120));
  const avgSep = (dUV + dVW + dWU) / 3;

  if (maxPhaseErr > 0.5) {
    errors.push({
      code: 'PHASE_ANGLE_ASYMMETRY',
      parameter: 'ranhuras / polos / passo_de_bobina',
      message: `Simetria fasorial fora da tolerância de 120° ± 0,5° (ΔUV=${dUV.toFixed(1)}°, ΔVW=${dVW.toFixed(1)}°, ΔWU=${dWU.toFixed(1)}°).`,
    });
  }

  const avgMag = (pU.magnitude + pV.magnitude + pW.magnitude) / 3;
  const maxMagErr =
    avgMag > 1e-6
      ? Math.max(
          Math.abs(pU.magnitude - avgMag),
          Math.abs(pV.magnitude - avgMag),
          Math.abs(pW.magnitude - avgMag)
        ) / avgMag
      : 1;
  if (maxMagErr > 0.01 || avgMag < 1e-3) {
    errors.push({
      code: 'PHASE_MAGNITUDE_ASYMMETRY',
      parameter: 'passo_de_bobina',
      message: `Assimetria de força eletromotriz entre fases (${(maxMagErr * 100).toFixed(1)}% de desvio) ou cancelamento de passo.`,
    });
  }

  const avgKw = Number(((pU.kw + pV.kw + pW.kw) / 3).toFixed(4));
  if (avgKw < 0.5) {
    errors.push({
      code: 'LOW_WINDING_FACTOR',
      parameter: 'passo_de_bobina',
      message: `Fator de enrolamento crítico (kw=${avgKw.toFixed(3)} < 0,50). O passo "${motor.pitch}" cancela o fluxo magnético principal.`,
    });
  } else if (avgKw < 0.78) {
    warnings.push({
      code: 'SHORT_PITCH_LOW_KW',
      parameter: 'passo_de_bobina',
      message: `Passo muito encurtado (kw=${avgKw.toFixed(3)}). Confira se o passo "${motor.pitch}" corresponde ao estator original.`,
    });
  }

  if (isConsequentPoles && motor.groupsPerPhase && motor.groupsPerPhase !== pPairs) {
    warnings.push({
      code: 'CONSEQUENT_GROUPS_NOTE',
      parameter: 'grupos_por_fase',
      message: `Topologia física de polos consequentes opera com ${pPairs} grupos por fase (ligação Fim-com-Início).`,
    });
  }

  const slotDirections: ('up' | 'down')[] = occupations.map((o) =>
    (o.topLayer?.direction ?? o.bottomLayer?.direction ?? '+') === '+' ? 'up' : 'down'
  );
  const jumpers = assignJumperLanes(rawJumpers, S);

  const topologyLabel =
    topology === 'trifasico-dupla-camada-imbricado'
      ? isFractionalQ
        ? 'Trifásico Imbricado Dupla Camada (Fracionário)'
        : 'Trifásico Imbricado Dupla Camada'
      : topology === 'trifasico-dupla-camada-concentrico'
      ? 'Trifásico Concêntrico Dupla Camada'
      : topology === 'trifasico-camada-unica-polos-consequentes'
      ? 'Trifásico Camada Única · Polos Consequentes'
      : 'Trifásico Camada Única · Polos Alternados';

  const connLabel = isTwelveLead
    ? '12 PONTAS'
    : isNineLead
    ? detectNineLeadInternalDelta(motor)
      ? '9 PONTAS (Δ INT.)'
      : '9 PONTAS (Y INT.)'
    : isFourParallel
    ? '4 PARALELOS'
    : isTwoParallel
    ? '2 PARALELOS'
    : 'SÉRIE';

  const subtitle = `${S} RANHURAS · ${P} POLOS · q=${Number(qExact.toFixed(2))} · ${
    isDoubleLayer ? 'DUPLA CAMADA' : isConsequentPoles ? 'CAMADA ÚNICA (POLOS CONSEQUENTES)' : 'CAMADA ÚNICA'
  } · ${connLabel} · PASSO ${motor.pitch}`;

  return {
    slots: S,
    poles: P,
    isDoubleLayer,
    isConsequentPoles,
    topology,
    slotOccupations: occupations,
    slotDirections,
    coils,
    internalLoops,
    jumpers,
    leads,
    traces,
    subtitle,
    validation: {
      status: errors.length === 0 ? 'valid' : 'invalid',
      topology,
      topologyLabel,
      isDoubleLayer,
      isConsequentPoles,
      isFractionalQ,
      qValue: Number(qExact.toFixed(3)),
      polePitchSlots: Number(polePitch.toFixed(2)),
      expectedSidesPerSlot: expectedSides,
      emptySlots,
      overloadedSlots,
      phaseSeparationDeg: Number(avgSep.toFixed(2)),
      phaseAngleErrorDeg: Number(maxPhaseErr.toFixed(2)),
      windingFactorKw: avgKw,
      phasors,
      errors,
      warnings,
    },
  };
}

// ============================================================================
// Single-Phase Winding Engine with True 90° Electrical Quadrature
// ============================================================================

function buildMonofasicoPlan(motor: MotorSpec): WindingPlan {
  const S = Math.round(motor.slots || 0);
  const P = Math.round(motor.poles || 0);
  const polePitch = P > 0 ? S / P : 0;
  const gammaDeg = P > 0 && S > 0 ? (180 * P) / S : 0;

  const errors: WindingValidationIssue[] = [];
  const warnings: WindingValidationIssue[] = [];

  if (S < 8 || S % P !== 0) {
    errors.push({
      code: 'MONO_SLOTS_NOT_DIVISIBLE_BY_POLES',
      parameter: 'ranhuras / polos',
      message: `Motor monofásico com ${S} ranhuras em ${P} polos não possui passo polar inteiro (τp=${polePitch.toFixed(2)}).`,
    });
  }

  const defaultMainSpans =
    polePitch >= 12
      ? [polePitch - 5, polePitch - 3, polePitch - 1]
      : polePitch >= 8
      ? [polePitch - 5, polePitch - 3, polePitch - 1]
      : polePitch >= 6
      ? [polePitch - 3, polePitch - 1]
      : [Math.max(1, polePitch - 1)];

  const defaultAuxSpans =
    polePitch >= 10
      ? [polePitch - 3, polePitch - 1]
      : polePitch >= 6
      ? [polePitch - 3, polePitch - 1]
      : [Math.max(1, polePitch - 1)];

  const mainSpans = parsePitchSpans(motor.pitch, defaultMainSpans[defaultMainSpans.length - 1]);
  const auxSpans = motor.auxPitch
    ? parsePitchSpans(motor.auxPitch, defaultAuxSpans[defaultAuxSpans.length - 1])
    : mainSpans.length > 1
    ? mainSpans.slice(-Math.max(1, mainSpans.length - 1))
    : mainSpans;

  if (
    Math.min(...mainSpans) < 1 ||
    Math.max(...mainSpans) >= S ||
    Math.min(...auxSpans) < 1 ||
    Math.max(...auxSpans) >= S
  ) {
    errors.push({
      code: 'MONO_INVALID_PITCH',
      parameter: 'passo_de_bobina / passo_auxiliar',
      message: `Passo principal ("${motor.pitch}") ou auxiliar ("${motor.auxPitch || 'padrão'}") excede os limites do estator de ${S} ranhuras.`,
    });
  }

  if (errors.length > 0) {
    return buildInvalidPlan(motor, S, P, true, false, false, polePitch / 2, polePitch, errors, warnings);
  }

  // Exact pole-center alignment for concentric coils:
  // If coil span `sp` is odd, its center (fromSlot + toSlot)/2 is a half-integer (X.5).
  // If coil span `sp` is even, its center is an integer (X.0).
  const tauP = Math.round(polePitch);
  const mainIsOddSpan = mainSpans[0] % 2 === 1;
  const auxIsOddSpan = auxSpans[0] % 2 === 1;

  // Pole 0 center for Main:
  // For even tauP (e.g. 6, 8, 12) and odd spans (e.g. 3,5): center = (tauP + 1)/2 = 3.5, 4.5, 6.5 (half-integer!).
  // For odd tauP (e.g. 9) and odd spans (5,7): center = (tauP)/2 = 4.5 (half-integer!).
  // For even spans: center = Math.floor(tauP / 2) + 1 (integer!).
  const mainCenter0 = mainIsOddSpan
    ? Math.floor(tauP / 2) + 0.5
    : Math.floor(tauP / 2) + 1;

  // True 90° electrical quadrature shift = +tauP / 2 slots!
  const idealAuxCenter0 = mainCenter0 + tauP / 2;
  // Snap Aux center to match the parity required by auxSpans (half-integer for odd spans, integer for even spans)
  const auxCenter0 = auxIsOddSpan
    ? Math.floor(idealAuxCenter0) + 0.5
    : Math.round(idealAuxCenter0);

  // Verify parity consistency within each group's spans
  const mainHasMixedParity = mainSpans.some((sp) => (sp % 2 === 1) !== mainIsOddSpan);
  const auxHasMixedParity = auxSpans.some((sp) => (sp % 2 === 1) !== auxIsOddSpan);
  if (mainHasMixedParity || auxHasMixedParity) {
    errors.push({
      code: 'MONO_ASYMMETRIC_CONCENTRIC_SPANS',
      parameter: 'passo_de_bobina / passo_auxiliar',
      message: `Os passos concêntricos devem manter paridade simétrica em torno do eixo do polo (ex: 1-4-6 ou 1-8-10-12).`,
    });
    return buildInvalidPlan(motor, S, P, true, false, false, polePitch / 2, polePitch, errors, warnings);
  }

  const coils: PhysicalCoil[] = [];
  const mainGroupsRaw: Array<{ idx: number; polarity: 1 | -1; coils: PhysicalCoil[] }> = [];
  const auxGroupsRaw: Array<{ idx: number; polarity: 1 | -1; coils: PhysicalCoil[] }> = [];

  // Sort spans descending (outermost -> innermost) for tidy concentric winding sequence
  const mainDesc = [...mainSpans].sort((a, b) => b - a);
  const auxDesc = [...auxSpans].sort((a, b) => b - a);

  for (let p = 0; p < P; p++) {
    const pol: 1 | -1 = p % 2 === 0 ? 1 : -1;
    const poleCenterMain = mainCenter0 + p * tauP;
    const gMain: PhysicalCoil[] = [];

    mainDesc.forEach((span, cIdx) => {
      const fromSlot = modSlot(Math.round(poleCenterMain - span / 2), S);
      const toSlot = modSlot(fromSlot + span, S);
      const coil: PhysicalCoil = {
        id: `MAIN-P${p + 1}-C${cIdx + 1}`,
        fromSlot,
        toSlot,
        fromSide: 'top', // Main occupies left/top track in shared slots
        toSide: 'top',
        phase: 'U',
        groupIdx: p,
        orderGroupIdx: p,
        polarity: pol,
        spanSlots: span,
        electricalSpanDeg: Number((span * gammaDeg).toFixed(2)),
      };
      coils.push(coil);
      gMain.push(coil);
    });
    mainGroupsRaw.push({ idx: p, polarity: pol, coils: gMain });

    const poleCenterAux = auxCenter0 + p * tauP;
    const gAux: PhysicalCoil[] = [];
    auxDesc.forEach((span, cIdx) => {
      const fromSlot = modSlot(Math.round(poleCenterAux - span / 2), S);
      const toSlot = modSlot(fromSlot + span, S);
      const coil: PhysicalCoil = {
        id: `AUX-P${p + 1}-C${cIdx + 1}`,
        fromSlot,
        toSlot,
        fromSide: 'bottom', // Aux occupies right/bottom track in shared slots
        toSide: 'bottom',
        phase: 'AUX',
        groupIdx: p,
        orderGroupIdx: p,
        polarity: pol,
        spanSlots: span,
        electricalSpanDeg: Number((span * gammaDeg).toFixed(2)),
      };
      coils.push(coil);
      gAux.push(coil);
    });
    auxGroupsRaw.push({ idx: p, polarity: pol, coils: gAux });
  }

  // Check if any slot is actually shared (2 sides) so we know whether to display dual-track slot legs
  const { occupations, overflowSlots } = buildSlotOccupations(S, P, 'monofasico', coils);
  const hasSharedSlots = occupations.some((o) => o.sidesCount >= 2);
  const overloadedSlots = Array.from(
    new Set([
      ...overflowSlots,
      ...occupations.filter((o) => o.sidesCount > 2).map((o) => o.slot),
    ])
  ).sort((a, b) => a - b);

  // If no slot is shared (like 24R 2P 1-6-8-10-12 + 1-10-12), normalize sides to 'single' for cleaner alignment
  if (!hasSharedSlots) {
    coils.forEach((c) => {
      c.fromSide = 'single';
      c.toSide = 'single';
    });
  }

  // Build bridges & leads respecting actual motor.leadsCount (3, 4, or 6)
  const internalLoops: InternalLoop[] = [];
  const rawJumpers: Omit<JumperArc, 'lane'>[] = [];
  const leads: LeadExit[] = [];
  const traces: PhaseTraceStep[] = [];

  const mainEndpoints = mainGroupsRaw.map((g) => {
    const ep = getGroupEndpoints(g.coils, g.polarity);
    ep.loops.forEach((lp) => {
      internalLoops.push({
        from: lp.from,
        to: lp.to,
        phase: 'U',
        orderGroupIdx: g.idx,
        color: PHASE_COLORS.U,
      });
    });
    return { ...g, ...ep };
  });

  const auxEndpoints = auxGroupsRaw.map((g) => {
    const ep = getGroupEndpoints(g.coils, g.polarity);
    ep.loops.forEach((lp) => {
      internalLoops.push({
        from: lp.from,
        to: lp.to,
        phase: 'AUX',
        orderGroupIdx: g.idx,
        color: PHASE_COLORS.AUX,
      });
    });
    return { ...g, ...ep };
  });

  const halfP = Math.max(1, Math.floor(P / 2));
  const mainJumpersSummary: string[] = [];
  const mainLeadsSummary: string[] = [];

  if (motor.leadsCount === 3) {
    // 3 Pontas: all Main poles in series (Comum 1 -> Trabalho 2), all Aux poles in series (Comum 1 -> Auxiliar 3)
    for (let i = 0; i < mainEndpoints.length - 1; i++) {
      const fromG = mainEndpoints[i];
      const lbl = fromG.polarity === 1 ? `F→F P${i + 1}-P${i + 2}` : `I→I P${i + 1}-P${i + 2}`;
      rawJumpers.push({
        id: `MAIN-SER-${i}`,
        from: fromG.exit,
        to: mainEndpoints[i + 1].entry,
        color: PHASE_COLORS.U,
        phase: 'U',
        fromGroupIdx: i,
        toGroupIdx: i + 1,
        kind: 'series',
        label: lbl,
      });
      mainJumpersSummary.push(
        `Principal (${lbl}): R${fromG.exit.slot} → R${mainEndpoints[i + 1].entry.slot}`
      );
    }

    // Common internal tie between Main start and Aux start -> Ponta 1 (Comum)
    rawJumpers.push({
      id: 'MONO-3P-COMUM',
      from: mainEndpoints[0].entry,
      to: auxEndpoints[0].entry,
      color: PHASE_COLORS.U,
      phase: 'U',
      fromGroupIdx: 0,
      toGroupIdx: 0,
      kind: 'parallel',
      label: 'Nó Comum Interno (Ponta 1)',
    });

    leads.push(
      {
        id: 'lead-1',
        terminal: mainEndpoints[0].entry,
        label: '1',
        subLabel: 'Comum',
        direction: 'in',
        color: PHASE_COLORS.U,
        phase: 'U',
        orderGroupIdx: 0,
        circuitId: 'MAIN-3P',
      },
      {
        id: 'lead-2',
        terminal: mainEndpoints[mainEndpoints.length - 1].exit,
        label: '2',
        subLabel: 'Trabalho',
        direction: 'out',
        color: PHASE_COLORS.U,
        phase: 'U',
        orderGroupIdx: mainEndpoints.length - 1,
        circuitId: 'MAIN-3P',
      }
    );
    mainJumpersSummary.push(
      `Nó Comum (Ponta 1): unir entrada Principal (R${mainEndpoints[0].entry.slot}) + entrada Auxiliar (R${auxEndpoints[0].entry.slot})`
    );
    mainLeadsSummary.push(
      `Ponta 1 (Comum) sai de R${mainEndpoints[0].entry.slot}+R${auxEndpoints[0].entry.slot} · Ponta 2 (Trabalho/Marcha) sai de R${mainEndpoints[mainEndpoints.length - 1].exit.slot}`
    );
  } else {
    // 4 Pontas or 6 Pontas (Bivolt): Split Main into Section A (1-2) and Section B (3-4)
    const secA = mainEndpoints.slice(0, halfP);
    const secB = mainEndpoints.slice(halfP);

    for (let i = 0; i < secA.length - 1; i++) {
      const fromG = secA[i];
      const lbl = fromG.polarity === 1 ? `F→F P${i + 1}-P${i + 2}` : `I→I P${i + 1}-P${i + 2}`;
      rawJumpers.push({
        id: `MAIN-A-${i}`,
        from: fromG.exit,
        to: secA[i + 1].entry,
        color: PHASE_COLORS.U,
        phase: 'U',
        fromGroupIdx: fromG.idx,
        toGroupIdx: secA[i + 1].idx,
        kind: 'series',
        label: lbl,
      });
      mainJumpersSummary.push(`Seção A (${lbl}): R${fromG.exit.slot} → R${secA[i + 1].entry.slot}`);
    }

    for (let i = 0; i < secB.length - 1; i++) {
      const fromG = secB[i];
      const pNum = halfP + i + 1;
      const lbl = fromG.polarity === 1 ? `F→F P${pNum}-P${pNum + 1}` : `I→I P${pNum}-P${pNum + 1}`;
      rawJumpers.push({
        id: `MAIN-B-${i}`,
        from: fromG.exit,
        to: secB[i + 1].entry,
        color: PHASE_COLORS.U,
        phase: 'U',
        fromGroupIdx: fromG.idx,
        toGroupIdx: secB[i + 1].idx,
        kind: 'series',
        label: lbl,
      });
      mainJumpersSummary.push(`Seção B (${lbl}): R${fromG.exit.slot} → R${secB[i + 1].entry.slot}`);
    }

    leads.push(
      {
        id: 'lead-1',
        terminal: secA[0].entry,
        label: '1',
        subLabel: 'Princ. A+',
        direction: 'in',
        color: PHASE_COLORS.U,
        phase: 'U',
        orderGroupIdx: secA[0].idx,
        circuitId: 'MAIN-A',
      },
      {
        id: 'lead-2',
        terminal: secA[secA.length - 1].exit,
        label: '2',
        subLabel: 'Princ. A-',
        direction: 'out',
        color: PHASE_COLORS.U,
        phase: 'U',
        orderGroupIdx: secA[secA.length - 1].idx,
        circuitId: 'MAIN-A',
      },
      {
        id: 'lead-3',
        terminal: secB[0].entry,
        label: '3',
        subLabel: 'Princ. B+',
        direction: 'in',
        color: PHASE_COLORS.U,
        phase: 'U',
        orderGroupIdx: secB[0].idx,
        circuitId: 'MAIN-B',
      },
      {
        id: 'lead-4',
        terminal: secB[secB.length - 1].exit,
        label: '4',
        subLabel: 'Princ. B-',
        direction: 'out',
        color: PHASE_COLORS.U,
        phase: 'U',
        orderGroupIdx: secB[secB.length - 1].idx,
        circuitId: 'MAIN-B',
      }
    );

    mainLeadsSummary.push(
      `Seção A: Ponta 1 em R${secA[0].entry.slot} → Ponta 2 em R${secA[secA.length - 1].exit.slot}`
    );
    mainLeadsSummary.push(
      `Seção B: Ponta 3 em R${secB[0].entry.slot} → Ponta 4 em R${secB[secB.length - 1].exit.slot}`
    );
  }

  // Auxiliary series jumpers across all P poles
  const auxJumpersSummary: string[] = [];
  for (let i = 0; i < auxEndpoints.length - 1; i++) {
    const fromG = auxEndpoints[i];
    const lbl = fromG.polarity === 1 ? `F→F Aux${i + 1}-Aux${i + 2}` : `I→I Aux${i + 1}-Aux${i + 2}`;
    rawJumpers.push({
      id: `AUX-SER-${i}`,
      from: fromG.exit,
      to: auxEndpoints[i + 1].entry,
      color: PHASE_COLORS.AUX,
      phase: 'AUX',
      fromGroupIdx: i,
      toGroupIdx: i + 1,
      kind: 'series',
      label: lbl,
    });
    auxJumpersSummary.push(
      `Auxiliar (${lbl}): R${fromG.exit.slot} → R${auxEndpoints[i + 1].entry.slot}`
    );
  }

  const auxLeadsSummary: string[] = [];
  if (motor.leadsCount === 3) {
    leads.push({
      id: 'lead-3',
      terminal: auxEndpoints[auxEndpoints.length - 1].exit,
      label: '3',
      subLabel: 'Auxiliar',
      direction: 'out',
      color: PHASE_COLORS.AUX,
      phase: 'AUX',
      orderGroupIdx: auxEndpoints.length - 1,
      circuitId: 'AUX-3P',
    });
    auxLeadsSummary.push(
      `Entrada ligada ao Comum interno (Ponta 1) em R${auxEndpoints[0].entry.slot} · Ponta 3 (Auxiliar/Capacitor) sai de R${auxEndpoints[auxEndpoints.length - 1].exit.slot}`
    );
  } else if (motor.leadsCount === 4) {
    // 4 Pontas: Auxiliar + capacitor internally wired across Section A (1-2)
    leads.push(
      {
        id: 'lead-aux-a',
        terminal: auxEndpoints[0].entry,
        label: 'A1',
        subLabel: 'Int. P1',
        direction: 'in',
        color: PHASE_COLORS.AUX,
        phase: 'AUX',
        orderGroupIdx: 0,
        circuitId: 'AUX-4P',
      },
      {
        id: 'lead-aux-b',
        terminal: auxEndpoints[auxEndpoints.length - 1].exit,
        label: 'A2',
        subLabel: 'Cap→P2',
        direction: 'out',
        color: PHASE_COLORS.AUX,
        phase: 'AUX',
        orderGroupIdx: auxEndpoints.length - 1,
        circuitId: 'AUX-4P',
      }
    );
    auxLeadsSummary.push(
      `4 Pontas: Auxiliar ligado internamente em paralelo à Seção A (R${auxEndpoints[0].entry.slot} → Ponta 1 e R${auxEndpoints[auxEndpoints.length - 1].exit.slot} via capacitor/centrífugo → Ponta 2)`
    );
  } else {
    // 6 Pontas: external leads 5 and 6 for rotation reversal
    leads.push(
      {
        id: 'lead-5',
        terminal: auxEndpoints[0].entry,
        label: '5',
        subLabel: 'Aux +',
        direction: 'in',
        color: PHASE_COLORS.AUX,
        phase: 'AUX',
        orderGroupIdx: 0,
        circuitId: 'AUX-6P',
      },
      {
        id: 'lead-6',
        terminal: auxEndpoints[auxEndpoints.length - 1].exit,
        label: '6',
        subLabel: 'Aux -',
        direction: 'out',
        color: PHASE_COLORS.AUX,
        phase: 'AUX',
        orderGroupIdx: auxEndpoints.length - 1,
        circuitId: 'AUX-6P',
      }
    );
    auxLeadsSummary.push(
      `Ponta 5 sai de R${auxEndpoints[0].entry.slot} · Ponta 6 (via capacitor/centrífugo) sai de R${auxEndpoints[auxEndpoints.length - 1].exit.slot} (trocar 5↔6 inverte rotação)`
    );
  }

  traces.push({
    phase: 'U',
    title: 'Enrolamento Principal (Trabalho)',
    color: PHASE_COLORS.U,
    leadStart: '1',
    leadEnd: motor.leadsCount === 3 ? '2' : '4',
    groupsSummary: mainEndpoints.map(
      (g, i) => `Polo ${i + 1} [${g.polarity === 1 ? 'N' : 'S'}]: ${g.slotsChain.join(', ')}`
    ),
    jumpersSummary:
      mainJumpersSummary.length > 0 ? mainJumpersSummary : ['Polos independentes para fechamento bivolt na caixa'],
    leadsSummary: mainLeadsSummary,
  });

  traces.push({
    phase: 'AUX',
    title: 'Enrolamento Auxiliar (Partida · Quadratura 90°)',
    color: PHASE_COLORS.AUX,
    leadStart: motor.leadsCount === 6 ? '5' : motor.leadsCount === 3 ? '1' : 'A1',
    leadEnd: motor.leadsCount === 6 ? '6' : motor.leadsCount === 3 ? '3' : 'A2',
    groupsSummary: auxEndpoints.map(
      (g, i) => `Polo ${i + 1} [${g.polarity === 1 ? 'N' : 'S'}]: ${g.slotsChain.join(', ')}`
    ),
    jumpersSummary: auxJumpersSummary,
    leadsSummary: auxLeadsSummary,
  });

  // Layer 4: Validation for Single-Phase Quadrature & Slot Occupancy
  const emptySlots = occupations.filter((o) => o.sidesCount === 0).map((o) => o.slot);
  if (emptySlots.length > S / 2) {
    errors.push({
      code: 'MONO_EXCESSIVE_EMPTY_SLOTS',
      parameter: 'passo_de_bobina / passo_auxiliar',
      message: `Mais de 50% das ranhuras ficaram vazias (${emptySlots.length}/${S}: R${emptySlots.slice(0, 8).join(', R')}). Verifique os passos principal e auxiliar.`,
    });
  } else if (emptySlots.length > 0) {
    warnings.push({
      code: 'MONO_EMPTY_SLOTS',
      parameter: 'passo_de_bobina / passo_auxiliar',
      message: `${emptySlots.length} ranhura(s) sem bobina nesta combinação de passos (R${emptySlots.join(', R')}). Confirme no estator original se essas ranhuras permanecem livres.`,
    });
  }

  const phasors = computePhasePhasors(coils, S, P, ['U', 'AUX']);
  const [pMain, pAux] = phasors;
  const quadDeg = angularDiffDeg(pAux.angleDeg, pMain.angleDeg);
  const quadErr = Math.abs(quadDeg - 90);

  if (overloadedSlots.length > 0) {
    errors.push({
      code: 'MONO_SLOT_OVERLOAD',
      parameter: 'passo_de_bobina / passo_auxiliar',
      message: `Sobrecarga em ${overloadedSlots.length} ranhura(s) (>2 lados/ranhura: R${overloadedSlots.slice(0, 6).join(', R')}). Verifique os passos principal e auxiliar.`,
    });
  }

  // Exact 90° on even tauP; on odd tauP with identical-parity spans, half-slot quantization is gammaDeg/2 (e.g. 10° in 36R/4P)
  const maxAllowedQuadErr = tauP % 2 === 1 ? Math.max(1.5, gammaDeg / 2 + 0.5) : 1.0;
  if (quadErr > maxAllowedQuadErr) {
    errors.push({
      code: 'MONO_QUADRATURE_ERROR',
      parameter: 'passo_auxiliar',
      message: `Defasagem elétrica Principal↔Auxiliar (${quadDeg.toFixed(1)}°) fora da quadratura de 90°. O motor não terá conjugado de partida adequado.`,
    });
  } else if (quadErr > 1.0) {
    warnings.push({
      code: 'MONO_ODD_POLE_PITCH_QUANTIZATION',
      parameter: 'passo_auxiliar',
      message: `Com passo polar ímpar (τp=${tauP}) e passos de mesma paridade, a quadratura física fica em ${quadDeg.toFixed(1)}° (discretização de ±${(gammaDeg / 2).toFixed(1)}°). Para 90,0° exatos, usa-se passo de paridade alternada no auxiliar.`,
    });
  }

  const slotDirections: ('up' | 'down')[] = occupations.map((o) =>
    (o.topLayer?.direction ?? o.bottomLayer?.direction ?? '+') === '+' ? 'up' : 'down'
  );
  const jumpers = assignJumperLanes(rawJumpers, S);
  const sharedCount = occupations.filter((o) => o.sidesCount === 2).length;
  const subtitle = `MONOFÁSICO · ${S} RANHURAS · ${P} POLOS · QUADRATURA ${quadDeg.toFixed(1)}° · PRINCIPAL ${motor.pitch}${
    motor.auxPitch ? ` / AUX ${motor.auxPitch.replace(/\([^)]*\)/g, '').trim()}` : ''
  }${sharedCount > 0 ? ` · ${sharedCount} RANHURAS COMPARTILHADAS` : ''}`;

  return {
    slots: S,
    poles: P,
    isDoubleLayer: hasSharedSlots,
    isConsequentPoles: false,
    topology: 'monofasico-quadratura-90',
    slotOccupations: occupations,
    slotDirections,
    coils,
    internalLoops,
    jumpers,
    leads,
    traces,
    subtitle,
    validation: {
      status: errors.length === 0 ? 'valid' : 'invalid',
      topology: 'monofasico-quadratura-90',
      topologyLabel: 'Monofásico com Auxiliar em Quadratura 90°',
      isDoubleLayer: hasSharedSlots,
      isConsequentPoles: false,
      isFractionalQ: false,
      qValue: Number((polePitch / 2).toFixed(2)),
      polePitchSlots: Number(polePitch.toFixed(2)),
      expectedSidesPerSlot: hasSharedSlots ? 2 : 1,
      emptySlots,
      overloadedSlots,
      phaseSeparationDeg: Number(quadDeg.toFixed(2)),
      phaseAngleErrorDeg: Number(quadErr.toFixed(2)),
      windingFactorKw: pMain.kw,
      phasors,
      errors,
      warnings,
    },
  };
}

function buildInvalidPlan(
  motor: MotorSpec,
  slots: number,
  poles: number,
  isDoubleLayer: boolean,
  isConsequentPoles: boolean,
  isFractionalQ: boolean,
  qValue: number,
  polePitch: number,
  errors: WindingValidationIssue[],
  warnings: WindingValidationIssue[],
  unsupportedReason?: string
): WindingPlan {
  const status = unsupportedReason ? 'unsupported' : 'invalid';
  return {
    slots,
    poles,
    isDoubleLayer,
    isConsequentPoles,
    topology: unsupportedReason
      ? 'unsupported'
      : motor.phaseType === 'monofasico'
      ? 'monofasico-quadratura-90'
      : isDoubleLayer
      ? 'trifasico-dupla-camada-imbricado'
      : 'trifasico-camada-unica-polos-alternados',
    slotOccupations: [],
    slotDirections: [],
    coils: [],
    internalLoops: [],
    jumpers: [],
    leads: [],
    traces: [],
    subtitle: `${slots} RANHURAS · ${poles} POLOS · ${unsupportedReason ? 'TOPOLOGIA FORA DO ESCOPO' : 'VALIDAÇÃO BLOQUEADA'}`,
    validation: {
      status,
      topology: 'unsupported',
      topologyLabel: unsupportedReason
        ? 'Topologia não suportada automaticamente'
        : 'Parâmetros inconsistentes',
      isDoubleLayer,
      isConsequentPoles,
      isFractionalQ,
      qValue: Number.isFinite(qValue) ? Number(qValue.toFixed(3)) : 0,
      polePitchSlots: Number.isFinite(polePitch) ? Number(polePitch.toFixed(2)) : 0,
      expectedSidesPerSlot: isDoubleLayer ? 2 : 1,
      emptySlots: [],
      overloadedSlots: [],
      phaseSeparationDeg: null,
      phaseAngleErrorDeg: null,
      windingFactorKw: null,
      phasors: [],
      errors,
      warnings,
      unsupportedReason,
    },
  };
}

// ============================================================================
// Public Entry Points
// ============================================================================

export function buildWindingPlan(motor: MotorSpec): WindingPlan {
  const unsupportedReason = detectUnsupportedTopology(motor);
  if (unsupportedReason) {
    const S = Math.round(motor.slots || 0);
    const P = Math.round(motor.poles || 0);
    const isDoubleLayer = detectLayerFromWindingType(motor.windingType) === 'dupla';
    return buildInvalidPlan(
      motor,
      S,
      P,
      isDoubleLayer,
      false,
      false,
      P > 0 ? S / (P * (motor.phaseType === 'trifasico' ? 3 : 2)) : 0,
      P > 0 ? S / P : 0,
      [],
      [],
      unsupportedReason
    );
  }

  return motor.phaseType === 'monofasico'
    ? buildMonofasicoPlan(motor)
    : buildTrifasicoPlan(motor);
}

export function validateWinding(motor: MotorSpec): WindingValidationResult {
  return buildWindingPlan(motor).validation;
}

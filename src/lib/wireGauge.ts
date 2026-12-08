export interface AwgEntry {
  awg: number;
  label: string;
  diameterMm: number;
  areaMm2: number;
}

// Standard ASTM B258 formula:
// d(mm) = 0.127 * 92^((36 - awg) / 39)
// A(mm²) = (pi / 4) * d^2
export function awgToDiameterMm(awg: number): number {
  return 0.127 * Math.pow(92, (36 - awg) / 39);
}

export function awgToAreaMm2(awg: number): number {
  const d = awgToDiameterMm(awg);
  return (Math.PI / 4) * d * d;
}

export function areaMm2ToExactAwg(areaMm2: number): number {
  if (areaMm2 <= 0) return NaN;
  const diameterMm = Math.sqrt((4 * areaMm2) / Math.PI);
  return 36 - 39 * (Math.log(diameterMm / 0.127) / Math.log(92));
}

// Complete standard AWG table used in electric motor winding (AWG 0 to AWG 38)
export const AWG_TABLE: AwgEntry[] = Array.from({ length: 39 }, (_, awg) => {
  const diameterMm = awgToDiameterMm(awg);
  const areaMm2 = (Math.PI / 4) * diameterMm * diameterMm;
  return {
    awg,
    label: `AWG ${awg}`,
    diameterMm,
    areaMm2,
  };
});

export interface ParallelSuggestion {
  strands: number;
  entry: AwgEntry;
  totalAreaMm2: number;
  diffPercent: number;
}

export interface WireConversionResult {
  targetTotalMm2: number;
  strands: number;
  targetPerStrandMm2: number;
  exactAwg: number;
  nearest: AwgEntry;
  diffPercent: number;
  thicker: AwgEntry | null;
  thinner: AwgEntry | null;
  parallelSuggestions: ParallelSuggestion[];
}

export function convertAreaMm2ToAwg(
  totalAreaMm2: number,
  strands = 1
): WireConversionResult | null {
  if (!Number.isFinite(totalAreaMm2) || totalAreaMm2 <= 0) {
    return null;
  }

  const safeStrands = Math.max(1, Math.min(8, Math.round(strands)));
  const targetPerStrandMm2 = totalAreaMm2 / safeStrands;
  const exactAwg = areaMm2ToExactAwg(targetPerStrandMm2);

  // Find closest AWG in table by relative area difference (log-scale distance)
  let nearestIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < AWG_TABLE.length; i++) {
    const dist = Math.abs(Math.log(AWG_TABLE[i].areaMm2 / targetPerStrandMm2));
    if (dist < bestDist) {
      bestDist = dist;
      nearestIndex = i;
    }
  }

  const nearest = AWG_TABLE[nearestIndex];
  const diffPercent = ((nearest.areaMm2 - targetPerStrandMm2) / targetPerStrandMm2) * 100;
  const thicker = nearestIndex > 0 ? AWG_TABLE[nearestIndex - 1] : null;
  const thinner = nearestIndex < AWG_TABLE.length - 1 ? AWG_TABLE[nearestIndex + 1] : null;

  // Suggest practical 1x, 2x, 3x, 4x parallel copper combinations matching totalAreaMm2
  const parallelSuggestions: ParallelSuggestion[] = [];
  for (const count of [1, 2, 3, 4]) {
    const perStrand = totalAreaMm2 / count;
    let bestEntry = AWG_TABLE[0];
    let minRel = Infinity;
    for (const entry of AWG_TABLE) {
      const rel = Math.abs(Math.log(entry.areaMm2 / perStrand));
      if (rel < minRel) {
        minRel = rel;
        bestEntry = entry;
      }
    }
    const comboArea = bestEntry.areaMm2 * count;
    const comboDiff = ((comboArea - totalAreaMm2) / totalAreaMm2) * 100;
    parallelSuggestions.push({
      strands: count,
      entry: bestEntry,
      totalAreaMm2: comboArea,
      diffPercent: comboDiff,
    });
  }

  return {
    targetTotalMm2: totalAreaMm2,
    strands: safeStrands,
    targetPerStrandMm2,
    exactAwg,
    nearest,
    diffPercent,
    thicker,
    thinner,
    parallelSuggestions,
  };
}

/**
 * Parses workshop wire notation such as:
 * - "2 x 21 AWG", "2x21", "2 fio 21", "2 fios 21", "2/21"
 * - "19 AWG"
 * - "1 x 17 + 1 x 18 AWG"
 * - "3 x 18"
 * and computes total copper cross-section in mm².
 */
export const WIRE_MULTIPLIER_REGEX =
  /(\d+)\s*(?:[xX×]|fios?|\/)\s*(?:AWG\s*)?(\d{1,2})\b/i;

export function parsePrimaryAwgAndStrands(
  wireAwg?: string,
  maxStrands = 12
): { awg: number; strands: number } {
  if (!wireAwg) return { awg: 21, strands: 1 };
  const multMatch = wireAwg.match(WIRE_MULTIPLIER_REGEX);
  if (multMatch) {
    return {
      strands: Math.max(1, Math.min(maxStrands, Number(multMatch[1]) || 1)),
      awg: Math.max(0, Math.min(38, Number(multMatch[2]) || 21)),
    };
  }
  const singleMatch = wireAwg.match(/(?:AWG\s*)?\b(\d{1,2})\b/i);
  if (singleMatch) {
    return {
      strands: 1,
      awg: Math.max(0, Math.min(38, Number(singleMatch[1]) || 21)),
    };
  }
  return { awg: 21, strands: 1 };
}

export function parseMotorWireAreaMm2(
  wireAwg?: string,
  wireMm?: string
): { totalMm2: number; description: string } | null {
  if (wireAwg) {
    const cleaned = wireAwg.trim();
    // Match multi-term expressions like "1 x 17 + 1 x 18 AWG", "2 fios 21", "2/21", "2x21 AWG" or "20 AWG"
    const parts = cleaned.split('+');
    let sumMm2 = 0;
    let matchedAny = false;

    for (const part of parts) {
      const multMatch = part.match(WIRE_MULTIPLIER_REGEX);
      if (multMatch) {
        const count = Number(multMatch[1]);
        const awg = Number(multMatch[2]);
        if (count > 0 && count <= 16 && awg >= 0 && awg <= 40) {
          sumMm2 += count * awgToAreaMm2(awg);
          matchedAny = true;
          continue;
        }
      }

      const singleMatch = part.match(/(?:AWG\s*)?\b(\d{1,2})\b/i);
      if (singleMatch) {
        const awg = Number(singleMatch[1]);
        if (awg >= 0 && awg <= 40) {
          sumMm2 += awgToAreaMm2(awg);
          matchedAny = true;
        }
      }
    }

    if (matchedAny && sumMm2 > 0) {
      return { totalMm2: sumMm2, description: cleaned };
    }
  }

  if (wireMm) {
    const normalized = wireMm.replace(',', '.');
    const areaMatch = normalized.match(/(\d+(?:\.\d+)?)\s*mm²/i);
    if (areaMatch) {
      const val = Number(areaMatch[1]);
      if (val > 0) return { totalMm2: val, description: wireMm };
    }
    const multDiaMatch = normalized.match(
      /(\d+)\s*(?:[xX×]|fios?|\/)\s*(\d+(?:\.\d+)?)\s*mm/i
    );
    if (multDiaMatch) {
      const count = Number(multDiaMatch[1]);
      const d = Number(multDiaMatch[2]);
      if (count > 0 && d > 0) {
        return {
          totalMm2: count * (Math.PI / 4) * d * d,
          description: wireMm,
        };
      }
    }
    const diaMatch = normalized.match(/(\d+(?:\.\d+)?)\s*mm/i);
    if (diaMatch) {
      const d = Number(diaMatch[1]);
      if (d > 0) {
        return {
          totalMm2: (Math.PI / 4) * d * d,
          description: wireMm,
        };
      }
    }
  }

  return null;
}

export function formatPtNumber(value: number, decimals = 2): string {
  return value.toFixed(decimals).replace('.', ',');
}

export const STOCK_AWG_RANGE: AwgEntry[] = AWG_TABLE.filter(
  (entry) => entry.awg >= 10 && entry.awg <= 32
);

export const DEFAULT_LOCAL_STOCK_AWGS: number[] = [
  14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30,
];

export interface StockWireSubstitution {
  id: string;
  label: string;
  parts: Array<{ count: number; entry: AwgEntry }>;
  totalStrands: number;
  totalAreaMm2: number;
  diffPercent: number;
  isMixed: boolean;
  status: 'ideal' | 'folga' | 'atencao';
}

export function findStockWireSubstitutions(
  targetAreaMm2: number,
  availableAwgs: number[],
  maxStrands = 4
): StockWireSubstitution[] {
  if (!Number.isFinite(targetAreaMm2) || targetAreaMm2 <= 0) return [];

  const uniqueAwgs = Array.from(new Set(availableAwgs))
    .filter((a) => a >= 0 && a <= 38)
    .sort((a, b) => a - b);

  if (uniqueAwgs.length === 0) return [];

  const entries = uniqueAwgs
    .map((awg) => AWG_TABLE[awg])
    .filter((e): e is AwgEntry => Boolean(e));

  const candidates = new Map<string, StockWireSubstitution>();

  const registerCandidate = (parts: Array<{ count: number; entry: AwgEntry }>) => {
    const totalStrands = parts.reduce((acc, p) => acc + p.count, 0);
    if (totalStrands < 1 || totalStrands > maxStrands) return;

    const totalAreaMm2 = parts.reduce(
      (acc, p) => acc + p.count * p.entry.areaMm2,
      0
    );
    const diffPercent = ((totalAreaMm2 - targetAreaMm2) / targetAreaMm2) * 100;

    // Keep candidates within reasonable workshop bounds (-18% to +25%)
    if (diffPercent < -18 || diffPercent > 25) return;

    const sortedParts = [...parts].sort((a, b) => a.entry.awg - b.entry.awg);
    const id = sortedParts.map((p) => `${p.count}x${p.entry.awg}`).join('+');
    if (candidates.has(id)) return;

    const label = sortedParts
      .map((p) => `${p.count} × ${p.entry.label}`)
      .join(' + ');

    let status: StockWireSubstitution['status'] = 'atencao';
    if (diffPercent >= -3 && diffPercent <= 5) {
      status = 'ideal';
    } else if (diffPercent > 5 && diffPercent <= 15) {
      status = 'folga';
    }

    candidates.set(id, {
      id,
      label,
      parts: sortedParts,
      totalStrands,
      totalAreaMm2,
      diffPercent,
      isMixed: sortedParts.length > 1,
      status,
    });
  };

  // 1. Uniform parallel strands (1x up to maxStrands)
  for (const entry of entries) {
    for (let count = 1; count <= maxStrands; count++) {
      registerCandidate([{ count, entry }]);
    }
  }

  // 2. Mixed 2-gauge combinations (e.g. 1x AWG 20 + 1x AWG 22, or 2x AWG 22 + 1x AWG 23)
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      // Avoid mixing gauges more than 4 AWG sizes apart (unbalanced current density / winding geometry)
      if (Math.abs(a.awg - b.awg) > 4) continue;

      for (let countA = 1; countA < maxStrands; countA++) {
        for (let countB = 1; countA + countB <= maxStrands; countB++) {
          registerCandidate([
            { count: countA, entry: a },
            { count: countB, entry: b },
          ]);
        }
      }
    }
  }

  const score = (sub: StockWireSubstitution): number => {
    const absDiff = Math.abs(sub.diffPercent);
    // Slight preference for positive/neutral tolerance over under-sizing copper
    const underSizePenalty = sub.diffPercent < -3 ? 12 : sub.diffPercent < 0 ? 1.5 : 0;
    const mixedPenalty = sub.isMixed ? 1.2 : 0;
    const strandPenalty = (sub.totalStrands - 1) * 0.2;
    return absDiff + underSizePenalty + mixedPenalty + strandPenalty;
  };

  return Array.from(candidates.values())
    .sort((a, b) => score(a) - score(b))
    .slice(0, 10);
}


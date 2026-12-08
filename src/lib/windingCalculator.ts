import type { PhaseType } from '../types/motor';

export type WindingLayer = 'unica' | 'dupla';

export interface GroupCalculationResult {
  slots: number;
  poles: number;
  phaseType: PhaseType;
  layer: WindingLayer;
  slotsPerPole: number;
  electricalAnglePerSlotDeg: number;
  phaseShiftSlots: number;
  isSymmetricThreePhase: boolean;
  totalGroupsNormal: number;
  groupsPerPhaseNormal: number;
  totalGroupsConsequent: number | null;
  coilsPerGroupSuggested: number;
  coilsPerGroupLabel: string;
  consequentCoilsPerGroup: number | null;
  totalPhysicalCoils: number;
  diametralPitch: string;
  shortenedPitchSuggestion: string;
  windingNote: string;
}

function formatPitch(span: number): string {
  const rounded = Math.max(2, Math.round(span));
  return `1-${1 + rounded}`;
}

export function detectLayerFromWindingType(windingType?: string): WindingLayer {
  if (!windingType) return 'unica';
  if (/camada\s*[uú]nica|1\s*camada|camada\s*simples/i.test(windingType)) {
    return 'unica';
  }
  return /dupla|2\s*camada|imbricad/i.test(windingType) ? 'dupla' : 'unica';
}

export function calculateCoilsPerGroup(
  slots: number,
  poles: number,
  phaseType: PhaseType,
  layer: WindingLayer
): GroupCalculationResult | null {
  if (
    !Number.isFinite(slots) ||
    !Number.isFinite(poles) ||
    slots < 6 ||
    poles < 2 ||
    poles % 2 !== 0
  ) {
    return null;
  }

  const slotsPerPole = slots / poles;
  const electricalAnglePerSlotDeg = (180 * poles) / slots;
  const phaseShiftSlots = 120 / electricalAnglePerSlotDeg;
  const isSymmetricThreePhase =
    phaseType === 'trifasico'
      ? Math.abs(phaseShiftSlots - Math.round(phaseShiftSlots)) < 0.001
      : true;

  const diametralSpan = Math.max(2, Math.round(slotsPerPole));
  const diametralPitch = formatPitch(diametralSpan);
  const shortenedSpan = Math.max(2, Math.round(slotsPerPole * 0.8));
  const shortenedPitchSuggestion =
    shortenedSpan < diametralSpan
      ? `${formatPitch(shortenedSpan)} (~${Math.round((shortenedSpan / diametralSpan) * 100)}% do passo polar)`
      : diametralPitch;

  if (phaseType === 'monofasico') {
    const totalPhysicalCoils = layer === 'dupla' ? slots : slots / 2;
    const groupsPerPhaseNormal = poles;
    const totalGroupsNormal = poles * 2; // Principal + Auxiliar
    // Em monofásico clássico, o principal ocupa ~2/3 das ranhuras por polo (ex: 24R 4P -> 6 ranhuras/polo -> 2 a 3 bob/grupo)
    const rawMainCoilsPerGroup =
      layer === 'dupla'
        ? (slots * (2 / 3)) / poles
        : slots / (3 * poles);
    const roundedMain = Math.max(1, Math.round(rawMainCoilsPerGroup));
    const isExactInt = Math.abs(rawMainCoilsPerGroup - Math.round(rawMainCoilsPerGroup)) < 0.05;

    return {
      slots,
      poles,
      phaseType,
      layer,
      slotsPerPole,
      electricalAnglePerSlotDeg,
      phaseShiftSlots: 90 / electricalAnglePerSlotDeg,
      isSymmetricThreePhase: true,
      totalGroupsNormal,
      groupsPerPhaseNormal,
      totalGroupsConsequent: poles >= 4 ? poles : null,
      coilsPerGroupSuggested: rawMainCoilsPerGroup,
      coilsPerGroupLabel: isExactInt
        ? `${roundedMain} ${roundedMain === 1 ? 'bobina' : 'bobinas'}/grupo (Principal)`
        : `~${rawMainCoilsPerGroup.toFixed(1).replace('.', ',')} (${Math.floor(rawMainCoilsPerGroup)} a ${Math.ceil(rawMainCoilsPerGroup)} bob./grupo)`,
      consequentCoilsPerGroup: null,
      totalPhysicalCoils,
      diametralPitch,
      shortenedPitchSuggestion,
      windingNote: `Motor monofásico com ${slotsPerPole.toFixed(1).replace('.0', '').replace('.', ',')} ranhuras/polo. Em regra prática (WEG/Kohlbach), o enrolamento principal ocupa cerca de 2/3 das ranhuras e o auxiliar 1/3 (ou ranhuras compartilhadas em dupla camada).`,
    };
  }

  // Trifásico (m = 3)
  const q = slots / (poles * 3); // Ranhuras por polo e por fase
  const totalGroupsNormal = poles * 3;
  const groupsPerPhaseNormal = poles;
  const totalGroupsConsequent = (poles / 2) * 3;
  const totalPhysicalCoils = layer === 'dupla' ? slots : slots / 2;

  if (layer === 'dupla') {
    const isInt = Math.abs(q - Math.round(q)) < 0.001;
    const rounded = Math.round(q);
    let label = '';
    let note = '';

    if (isInt) {
      label = `${rounded} ${rounded === 1 ? 'bobina' : 'bobinas'}/grupo`;
      note = `Distribuição inteira em dupla camada: ${totalGroupsNormal} grupos no total (${groupsPerPhaseNormal} por fase) com ${rounded} bobinas iguais em cada grupo.`;
    } else {
      const floorVal = Math.floor(q);
      const ceilVal = Math.ceil(q);
      label = `${q.toFixed(2).replace('.', ',')} média (${floorVal} e ${ceilVal} alternadas)`;
      note = `Enrolamento fracionário em dupla camada (q = ${q.toFixed(2).replace('.', ',')}). Os grupos alternam entre ${floorVal} e ${ceilVal} bobinas por grupo para manter o equilíbrio das 3 fases.`;
    }

    return {
      slots,
      poles,
      phaseType,
      layer,
      slotsPerPole,
      electricalAnglePerSlotDeg,
      phaseShiftSlots,
      isSymmetricThreePhase,
      totalGroupsNormal,
      groupsPerPhaseNormal,
      totalGroupsConsequent,
      coilsPerGroupSuggested: q,
      coilsPerGroupLabel: label,
      consequentCoilsPerGroup: null,
      totalPhysicalCoils,
      diametralPitch,
      shortenedPitchSuggestion,
      windingNote: note,
    };
  }

  // Camada única (1 lado por ranhura -> Z/2 bobinas totais)
  const coilsPerGroupSingle = q / 2;
  const isHalfStepInt = Math.abs(coilsPerGroupSingle - Math.round(coilsPerGroupSingle)) < 0.001;
  const isOddQ = Math.abs(q - Math.round(q)) < 0.001 && Math.round(q) % 2 === 1;

  let label = '';
  let note = '';
  let consequentCoils: number | null = null;

  if (isHalfStepInt) {
    const exact = Math.round(coilsPerGroupSingle);
    label = `${exact} ${exact === 1 ? 'bobina' : 'bobinas'}/grupo`;
    note = `Camada única simétrica: ${totalGroupsNormal} grupos (${groupsPerPhaseNormal} por fase) com ${exact} ${exact === 1 ? 'bobina' : 'bobinas'} por grupo, ligados normalmente em P-P ou P-C.`;
  } else if (isOddQ) {
    const qInt = Math.round(q);
    const low = Math.floor(coilsPerGroupSingle);
    const high = Math.ceil(coilsPerGroupSingle);
    consequentCoils = qInt;
    label = `${low} e ${high} alternadas (ou ${qInt} p/ polos consequentes)`;
    note = `Como q = ${qInt} é ímpar em camada única, há duas opções clássicas de bancada: ${totalGroupsNormal} grupos alternando ${low} e ${high} bobinas (média ${coilsPerGroupSingle.toFixed(1).replace('.', ',')}), ou ${totalGroupsConsequent} grupos de ${qInt} bobinas em ligação por polos consequentes (${groupsPerPhaseNormal / 2} grupos/fase).`;
  } else {
    const low = Math.floor(coilsPerGroupSingle);
    const high = Math.ceil(coilsPerGroupSingle);
    label = `~${coilsPerGroupSingle.toFixed(2).replace('.', ',')} (${low} a ${high} bob./grupo)`;
    note = `Enrolamento fracionário em camada única: distribua grupos de ${low} e ${high} bobinas conforme a simetria de fases (${slots} ranhuras ÷ ${poles} polos).`;
  }

  return {
    slots,
    poles,
    phaseType,
    layer,
    slotsPerPole,
    electricalAnglePerSlotDeg,
    phaseShiftSlots,
    isSymmetricThreePhase,
    totalGroupsNormal,
    groupsPerPhaseNormal,
    totalGroupsConsequent,
    coilsPerGroupSuggested: coilsPerGroupSingle,
    coilsPerGroupLabel: label,
    consequentCoilsPerGroup: consequentCoils,
    totalPhysicalCoils,
    diametralPitch,
    shortenedPitchSuggestion,
    windingNote: note,
  };
}

import type { MotorSpec, PhaseType } from '../types/motor';
import { calculateCoilsPerGroup, detectLayerFromWindingType } from './windingCalculator';
import {
  buildWindingPlan,
  detectNineLeadInternalDelta,
  type SlotLayerOccupancy,
} from './windingEngine';

export interface SimplificadoFechamento {
  tensao: string;
  configuracao: string;
  instrucoes_fechamento: string;
  grupos_terminais: string[];
}

export interface UnifilarCamadaItem {
  fase: 'U' | 'V' | 'W' | 'PRINCIPAL' | 'AUXILIAR';
  polaridade: '+' | '-';
  bobina_id: string;
  papel: 'entrada' | 'saida';
}

export interface UnifilarRanhuraItem {
  ranhura: number;
  angulo_eletrico_graus: number;
  fase: 'U' | 'V' | 'W' | 'PRINCIPAL' | 'AUXILIAR';
  polaridade: '+' | '-';
  polo: number;
  camada_superior: UnifilarCamadaItem | null;
  camada_inferior: UnifilarCamadaItem | null;
}

export interface MotorTechnicalJsonSpec {
  parametros_fisicos_bobinagem: {
    fabricante: string;
    modelo: string;
    carcaca: string;
    potencia_cv: number;
    potencia_kw: number | null;
    polos: number;
    rpm: number;
    frequencia_hz: 50 | 60;
    tipo_fase: PhaseType;
    tensao_nominal: string;
    corrente_nominal: string | null;
    ranhuras: number;
    comprimento_pacote_mm: number | null;
    diametro_interno_mm: number | null;
    tipo_enrolamento: string;
    passo_de_bobina: string;
    espiras_por_bobina: string;
    bitola_fio_awg: string;
    bitola_fio_mm: string | null;
    grupos_por_fase: number | null;
    bobinas_por_grupo: number | null;
    tipo_ligacao: string;
    pontas_saida: number;
    classe_isolacao: string;
    peso_cobre_estimado_kg: number | null;
    enrolamento_auxiliar?: {
      passo_auxiliar: string | null;
      espiras_auxiliar: string | null;
      bitola_fio_auxiliar_awg: string | null;
      capacitor_especificacao: string | null;
    };
    observacoes_tecnicas: string | null;
  };
  diagrama_simplificado: {
    pontas_saida: number;
    tipo_ligacao_padrao: string;
    fechamentos: SimplificadoFechamento[];
  };
  logica_diagrama_unifilar: {
    ranhuras_totais: number;
    polos: number;
    passo_polar_ranhuras: number;
    ranhuras_por_polo_por_fase: number;
    camadas: 1 | 2;
    validacao_eletromagnetica: {
      status: 'valid' | 'invalid' | 'unsupported';
      topologia: string;
      polos_consequentes: boolean;
      enrolamento_fracionario: boolean;
      defasagem_eletrica_graus: number | null;
      fator_enrolamento_kw: number | null;
      erros: string[];
      avisos: string[];
    };
    distribuicao_planar_ranhuras: UnifilarRanhuraItem[];
    logica_sequencial_texto: string;
  };
}

function buildFechamentosByLeads(motor: MotorSpec): SimplificadoFechamento[] {
  if (motor.phaseType === 'monofasico') {
    if (motor.leadsCount === 3) {
      return [
        {
          tensao: motor.voltage || 'Tensão Única',
          configuracao: '3 Pontas (Comum, Trabalho, Auxiliar)',
          instrucoes_fechamento:
            'Alimentar o Comum e o terminal de Trabalho. O capacitor vai em série entre Trabalho e Auxiliar.',
          grupos_terminais: [
            'Comum: 1',
            'Trabalho (Marcha): 2',
            'Auxiliar (Partida): 3',
          ],
        },
      ];
    }
    if (motor.leadsCount === 4) {
      return [
        {
          tensao: '110V / 127V',
          configuracao: 'Paralelo (Baixa Tensão Monofásica)',
          instrucoes_fechamento:
            'Juntar as seções principais em paralelo (1-3 na Linha 1; 2-4 na Linha 2). O enrolamento auxiliar permanece ligado internamente sobre uma das seções.',
          grupos_terminais: ['Linha 1 (L1): 1 + 3', 'Linha 2 (L2): 2 + 4'],
        },
        {
          tensao: '220V',
          configuracao: 'Série (Alta Tensão Monofásica)',
          instrucoes_fechamento:
            'Ligar o enrolamento principal em série (unir 2-3 isolados) e alimentar 1 e 4; o auxiliar interno fica alimentado em metade da tensão.',
          grupos_terminais: ['Linha 1 (L1): 1', 'Linha 2 (L2): 4', 'Isolados juntos: 2 + 3'],
        },
      ];
    }
    return [
      {
        tensao: motor.voltage.includes('440') ? '220V (Paralelo)' : '110V / 127V (Paralelo)',
        configuracao: 'Monofásico Bivolt 6 Pontas — Baixa Tensão',
        instrucoes_fechamento:
          'Ligar as seções principais em paralelo (1+3 e 2+4) com o auxiliar (5 e 6) em paralelo. Inverter 5 e 6 para reverter o sentido de giro.',
        grupos_terminais: ['Linha 1 (L1): 1 + 3 + 5', 'Linha 2 (L2): 2 + 4 + 6'],
      },
      {
        tensao: motor.voltage.includes('440') ? '440V (Série)' : '220V (Série)',
        configuracao: 'Monofásico Bivolt 6 Pontas — Alta Tensão',
        instrucoes_fechamento:
          'Ligar o enrolamento principal em série unindo 2-3-6 isolados e alimentar 1+5 e 4. Inverter 5 e 6 para reverter o sentido de giro.',
        grupos_terminais: ['Linha 1 (L1): 1 + 5', 'Linha 2 (L2): 4', 'Isolados juntos: 2 + 3 + 6'],
      },
    ];
  }

  switch (motor.leadsCount) {
    case 3:
      return [
        {
          tensao: motor.voltage || '220V ou 380V (Tensão Única)',
          configuracao: 'Fechamento Interno Fixo (3 Pontas)',
          instrucoes_fechamento:
            'Fechamento estrela ou triângulo executado internamente na cabeça de bobina. Alimentar diretamente L1, L2 e L3.',
          grupos_terminais: ['L1 (R): 1', 'L2 (S): 2', 'L3 (T): 3'],
        },
      ];
    case 9:
      if (detectNineLeadInternalDelta(motor)) {
        return [
          {
            tensao: '220V (Menor Tensão)',
            configuracao: 'Duplo Triângulo (ΔΔ — Motor 9 Pontas Triângulo Interno)',
            instrucoes_fechamento:
              'Fechar em Duplo Triângulo conectando os pares em paralelo na rede (1+6+7, 2+4+8, 3+5+9). ATENÇÃO: NUNCA unir 4-5-6 em motor 9 pontas Triângulo interno (curto-circuito direto).',
            grupos_terminais: ['L1: 1 + 6 + 7', 'L2: 2 + 4 + 8', 'L3: 3 + 5 + 9'],
          },
          {
            tensao: '440V (Maior Tensão)',
            configuracao: 'Triângulo Série (Δ — Motor 9 Pontas Triângulo Interno)',
            instrucoes_fechamento:
              'Ligar os dois ramos de cada fase em série unindo (4-7), (5-8) e (6-9) isolados; alimentar a rede diretamente em 1, 2 e 3.',
            grupos_terminais: ['L1: 1', 'L2: 2', 'L3: 3', 'Série Isolados: (4-7), (5-8), (6-9)'],
          },
        ];
      }
      return [
        {
          tensao: '220V (Menor Tensão)',
          configuracao: 'Dupla Estrela (YY — Motor 9 Pontas Estrela Interna NEMA)',
          instrucoes_fechamento:
            'Válido EXCLUSIVAMENTE para motor 9 pontas com ponto estrela (10-11-12) fechado internamente: unir 4-5-6 formando o segundo centro estrela e alimentar em paralelo (1+7, 2+8, 3+9). Nunca aplicar esta ponte em motor 9 pontas Triângulo interno.',
          grupos_terminais: ['L1: 1 + 7', 'L2: 2 + 8', 'L3: 3 + 9', 'Centro Estrela Y1: 4 + 5 + 6'],
        },
        {
          tensao: '440V (Maior Tensão)',
          configuracao: 'Estrela Série (Y — Motor 9 Pontas Estrela Interna NEMA)',
          instrucoes_fechamento:
            'Ligar cada fase em série unindo (4-7), (5-8) e (6-9) isolados e alimentar 1, 2 e 3 (o ponto estrela 10-11-12 permanece fechado internamente).',
          grupos_terminais: ['L1: 1', 'L2: 2', 'L3: 3', 'Série Isolados: (4-7), (5-8), (6-9)'],
        },
      ];
    case 12:
      return [
        {
          tensao: '220V',
          configuracao: 'Duplo Triângulo (ΔΔ)',
          instrucoes_fechamento:
            'Colocar os dois grupos de cada fase em paralelo e fechar em triângulo nas pontas de linha.',
          grupos_terminais: [
            'L1: 1 + 6 + 7 + 12',
            'L2: 2 + 4 + 8 + 10',
            'L3: 3 + 5 + 9 + 11',
          ],
        },
        {
          tensao: '380V',
          configuracao: 'Dupla Estrela (YY)',
          instrucoes_fechamento:
            'Colocar os dois grupos de cada fase em paralelo formando dois centros estrela independentes.',
          grupos_terminais: [
            'L1: 1 + 7',
            'L2: 2 + 8',
            'L3: 3 + 9',
            'Centro Y1: 4 + 5 + 6',
            'Centro Y2: 10 + 11 + 12',
          ],
        },
        {
          tensao: '440V',
          configuracao: 'Triângulo Série (Δ)',
          instrucoes_fechamento:
            'Ligar as bobinas de cada fase em série (4-7, 5-8, 6-9) e fechar em triângulo simples.',
          grupos_terminais: [
            'L1: 1 + 12',
            'L2: 2 + 10',
            'L3: 3 + 11',
            'Série Isolados: (4-7), (5-8), (6-9)',
          ],
        },
        {
          tensao: '760V (ou Partida Y-Δ em 440V)',
          configuracao: 'Estrela Série (Y)',
          instrucoes_fechamento:
            'Ligar em série (4-7, 5-8, 6-9) e fechar centro estrela em 10-11-12.',
          grupos_terminais: [
            'L1: 1',
            'L2: 2',
            'L3: 3',
            'Série Isolados: (4-7), (5-8), (6-9)',
            'Centro Y: 10 + 11 + 12',
          ],
        },
      ];
    case 6:
    default:
      return [
        {
          tensao: '220V (Menor Tensão)',
          configuracao: 'Triângulo (Δ)',
          instrucoes_fechamento:
            'Fechar os pares de fase em triângulo conectando final de uma fase ao início da seguinte.',
          grupos_terminais: ['L1 (R): 1 + 6', 'L2 (S): 2 + 4', 'L3 (T): 3 + 5'],
        },
        {
          tensao: '380V (Maior Tensão)',
          configuracao: 'Estrela (Y)',
          instrucoes_fechamento:
            'Unir os três finais de fase (4-5-6) formando o centro estrela isolado e alimentar 1, 2 e 3.',
          grupos_terminais: ['L1 (R): 1', 'L2 (S): 2', 'L3 (T): 3', 'Centro Estrela: 4 + 5 + 6'],
        },
      ];
  }
}

function mapLayerToJson(
  occ: SlotLayerOccupancy | null,
  phaseType: PhaseType
): UnifilarCamadaItem | null {
  if (!occ) return null;
  const fase: UnifilarCamadaItem['fase'] =
    phaseType === 'monofasico'
      ? occ.phase === 'AUX'
        ? 'AUXILIAR'
        : 'PRINCIPAL'
      : (occ.phase as 'U' | 'V' | 'W');
  return {
    fase,
    polaridade: occ.direction,
    bobina_id: occ.coilId,
    papel: occ.role === 'entry' ? 'entrada' : 'saida',
  };
}

export function buildMotorTechnicalJson(motor: MotorSpec): MotorTechnicalJsonSpec {
  const layer = detectLayerFromWindingType(motor.windingType);
  const calc = calculateCoilsPerGroup(motor.slots, motor.poles, motor.phaseType, layer);
  const plan = buildWindingPlan(motor);
  const v = plan.validation;

  const slotsPerPole = Number((motor.slots / Math.max(2, motor.poles)).toFixed(2));
  const qValue =
    motor.phaseType === 'trifasico'
      ? Number((motor.slots / (Math.max(2, motor.poles) * 3)).toFixed(2))
      : Number((motor.slots / (Math.max(2, motor.poles) * 2)).toFixed(2));

  const distribuicao: UnifilarRanhuraItem[] =
    v.status === 'valid'
      ? plan.slotOccupations.map((s) => {
          const top = mapLayerToJson(s.topLayer, motor.phaseType);
          const bottom = mapLayerToJson(s.bottomLayer, motor.phaseType);
          const primary = top || bottom;
          return {
            ranhura: s.slot,
            angulo_eletrico_graus: s.electricalAngleDeg,
            fase: primary ? primary.fase : s.slotStarPhase,
            polaridade: primary ? primary.polaridade : s.slotStarPolarity,
            polo: s.poleNumber,
            camada_superior: top,
            camada_inferior: bottom,
          };
        })
      : [];

  const logicaTexto =
    v.status === 'unsupported'
      ? `Diagrama automático indisponível para esta topologia: ${v.unsupportedReason || 'topologia fora do escopo padrão'}.`
      : v.status === 'invalid'
      ? `Validação eletromagnética bloqueada (${v.errors.map((e) => e.message).join(' | ')}).`
      : motor.phaseType === 'trifasico'
      ? `${v.topologyLabel} — ${motor.slots} ranhuras em ${motor.poles} polos (τp=${slotsPerPole}, q=${qValue}, Δφ=${v.phaseSeparationDeg?.toFixed(1)}°, kw=${v.windingFactorKw?.toFixed(3)}). Passo ${motor.pitch} com ligação ${motor.internalConnection || 'Série'}${v.isConsequentPoles ? ' (polos consequentes: Fim-com-Início)' : ''}.`
      : `${v.topologyLabel} — ${motor.slots} ranhuras em ${motor.poles} polos (τp=${slotsPerPole}, defasagem elétrica Principal↔Auxiliar = ${v.phaseSeparationDeg?.toFixed(1)}°). Principal no passo ${motor.pitch} e auxiliar no passo ${motor.auxPitch || 'padrão'}.`;

  const spec: MotorTechnicalJsonSpec = {
    parametros_fisicos_bobinagem: {
      fabricante: motor.brand,
      modelo: motor.model,
      carcaca: motor.frame,
      potencia_cv: motor.powerCv,
      potencia_kw:
        motor.powerKw ?? Number((motor.powerCv * 0.7355).toFixed(2)),
      polos: motor.poles,
      rpm: motor.rpm,
      frequencia_hz: motor.frequencyHz,
      tipo_fase: motor.phaseType,
      tensao_nominal: motor.voltage,
      corrente_nominal: motor.currentA || null,
      ranhuras: motor.slots,
      comprimento_pacote_mm: motor.coreLengthMm ?? null,
      diametro_interno_mm: motor.boreDiameterMm ?? null,
      tipo_enrolamento: motor.windingType || (layer === 'dupla' ? 'Imbricado Dupla Camada' : 'Concêntrico Camada Única'),
      passo_de_bobina: motor.pitch,
      espiras_por_bobina: motor.turnsPerCoil,
      bitola_fio_awg: motor.wireAwg,
      bitola_fio_mm: motor.wireMm || null,
      grupos_por_fase: motor.groupsPerPhase ?? calc?.groupsPerPhaseNormal ?? motor.poles,
      bobinas_por_grupo:
        motor.coilsPerGroup ??
        (calc ? Math.max(1, Math.round(calc.coilsPerGroupSuggested)) : null),
      tipo_ligacao: motor.internalConnection || 'Série',
      pontas_saida: motor.leadsCount,
      classe_isolacao: motor.insulationClass || 'F',
      peso_cobre_estimado_kg: motor.copperWeightKg ?? null,
      observacoes_tecnicas: motor.notes || null,
    },
    diagrama_simplificado: {
      pontas_saida: motor.leadsCount,
      tipo_ligacao_padrao: motor.internalConnection || 'Série',
      fechamentos: buildFechamentosByLeads(motor),
    },
    logica_diagrama_unifilar: {
      ranhuras_totais: motor.slots,
      polos: motor.poles,
      passo_polar_ranhuras: slotsPerPole,
      ranhuras_por_polo_por_fase: qValue,
      camadas: plan.isDoubleLayer ? 2 : 1,
      validacao_eletromagnetica: {
        status: v.status,
        topologia: v.topologyLabel,
        polos_consequentes: v.isConsequentPoles,
        enrolamento_fracionario: v.isFractionalQ,
        defasagem_eletrica_graus: v.phaseSeparationDeg,
        fator_enrolamento_kw: v.windingFactorKw,
        erros: v.errors.map((e) => e.message),
        avisos: v.warnings.map((w) => w.message),
      },
      distribuicao_planar_ranhuras: distribuicao,
      logica_sequencial_texto: logicaTexto,
    },
  };

  if (motor.phaseType === 'monofasico') {
    spec.parametros_fisicos_bobinagem.enrolamento_auxiliar = {
      passo_auxiliar: motor.auxPitch || null,
      espiras_auxiliar: motor.auxTurns || null,
      bitola_fio_auxiliar_awg: motor.auxWireAwg || null,
      capacitor_especificacao: motor.capacitorSpec || null,
    };
  }

  return spec;
}

export function technicalJsonToMotorPayload(
  spec: MotorTechnicalJsonSpec
): Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'> {
  const p = spec.parametros_fisicos_bobinagem;
  const leadsRaw = Number(p.pontas_saida);
  const validLeads = [3, 4, 6, 9, 12].includes(leadsRaw)
    ? (leadsRaw as 3 | 4 | 6 | 9 | 12)
    : p.tipo_fase === 'monofasico'
    ? 4
    : 6;

  const fechamentoSummary = spec.diagrama_simplificado?.fechamentos?.length
    ? spec.diagrama_simplificado.fechamentos
        .map((f) => `${f.tensao} (${f.configuracao}): ${f.grupos_terminais.join(' | ')}`)
        .join(' ; ')
    : '';

  const combinedNotes = [
    p.observacoes_tecnicas,
    spec.logica_diagrama_unifilar?.logica_sequencial_texto,
    fechamentoSummary ? `Fechamentos: ${fechamentoSummary}` : '',
  ]
    .filter(Boolean)
    .join(' — ')
    .slice(0, 1000);

  return {
    brand: p.fabricante || 'Padrão IEC/ABNT',
    model: p.modelo || 'Motor Trifásico',
    frame: p.carcaca || '100L',
    powerCv: p.potencia_cv > 0 ? p.potencia_cv : 3,
    powerKw: p.potencia_kw ?? undefined,
    poles: p.polos >= 2 ? p.polos : 4,
    rpm: p.rpm >= 100 ? p.rpm : 1740,
    frequencyHz: p.frequencia_hz === 50 ? 50 : 60,
    phaseType: p.tipo_fase === 'monofasico' ? 'monofasico' : 'trifasico',
    voltage: p.tensao_nominal || '220/380V',
    currentA: p.corrente_nominal || undefined,
    slots: p.ranhuras >= 6 ? p.ranhuras : 36,
    coreLengthMm: p.comprimento_pacote_mm ?? undefined,
    boreDiameterMm: p.diametro_interno_mm ?? undefined,
    windingType: p.tipo_enrolamento || 'Imbricado Dupla Camada',
    pitch: p.passo_de_bobina || '1-8-10',
    turnsPerCoil: p.espiras_por_bobina || '34',
    wireAwg: p.bitola_fio_awg || '1x AWG 20',
    wireMm: p.bitola_fio_mm || undefined,
    groupsPerPhase: p.grupos_por_fase ?? undefined,
    coilsPerGroup: p.bobinas_por_grupo ?? undefined,
    internalConnection: p.tipo_ligacao || 'Série',
    leadsCount: validLeads,
    insulationClass: p.classe_isolacao || 'F',
    copperWeightKg: p.peso_cobre_estimado_kg ?? undefined,
    auxPitch: p.enrolamento_auxiliar?.passo_auxiliar || undefined,
    auxTurns: p.enrolamento_auxiliar?.espiras_auxiliar || undefined,
    auxWireAwg: p.enrolamento_auxiliar?.bitola_fio_auxiliar_awg || undefined,
    capacitorSpec: p.enrolamento_auxiliar?.capacitor_especificacao || undefined,
    notes: combinedNotes || undefined,
  };
}

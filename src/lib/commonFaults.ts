import type { MotorSpec } from '../types/motor';
import { detectLayerFromWindingType } from './windingCalculator';

export type FaultSeverity = 'critica' | 'alta' | 'preventiva';

export interface CommonFaultDiagnostic {
  id: string;
  titulo: string;
  categoria: 'Elétrica / Bobinagem' | 'Mecânica / Carcaça' | 'Partida / Fechamento';
  severidade: FaultSeverity;
  sintoma: string;
  causaProvavel: string;
  verificacaoBancada: string;
}

export interface MotorFaultProfile {
  frameClassLabel: string;
  bearingHint: string;
  motorTypeSummary: string;
  diagnostics: CommonFaultDiagnostic[];
}

function parseIecFrameNumber(frame: string): number | null {
  const match = frame.match(/\d{2,3}/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

function getFrameProfile(frame: string, powerCv: number): {
  label: string;
  tier: 'pequena' | 'media' | 'grande';
  bearingHint: string;
} {
  const num = parseIecFrameNumber(frame);
  const normalized = frame.toUpperCase();

  // NEMA frames (e.g. 48, 56, 143T, 182T, 215T) vs IEC
  const isNemaSmall = /\b(42|48|56)\b/.test(normalized);
  if (isNemaSmall || (num !== null && num <= 80 && powerCv <= 2)) {
    return {
      label: `Carcaça Compacta (${frame})`,
      tier: 'pequena',
      bearingHint: 'Rolamentos típicos série 6201 a 6205 (conferir folga no alojamento da tampa).',
    };
  }

  if (num !== null && num >= 160) {
    return {
      label: `Carcaça Pesada / Industrial (${frame})`,
      tier: 'grande',
      bearingHint: 'Rolamentos série 6309 a 6314 (verificar isolamento de mancal se usar inversor).',
    };
  }

  return {
    label: `Carcaça Média (${frame})`,
    tier: 'media',
    bearingHint: 'Rolamentos típicos série 6205 a 6308 (alinhamento de polia/acoplamento crítico).',
  };
}

export function getCommonFaultsForMotor(motor: MotorSpec): MotorFaultProfile {
  const frameProfile = getFrameProfile(motor.frame || '—', motor.powerCv);
  const layer = detectLayerFromWindingType(motor.windingType);
  const diagnostics: CommonFaultDiagnostic[] = [];

  // 1. Diagnósticos específicos pelo tipo de motor (Monofásico vs Trifásico)
  if (motor.phaseType === 'monofasico') {
    diagnostics.push({
      id: 'mono-centrifugal-capacitor',
      titulo: 'Falha no conjunto centrífugo / capacitor de partida',
      categoria: 'Partida / Fechamento',
      severidade: 'critica',
      sintoma: 'Motor ronca na partida sem girar, desarma disjuntor ou queima o enrolamento auxiliar em poucos segundos.',
      causaProvavel: motor.capacitorSpec
        ? `Platinado/chave centrífuga travada (aberta impede partida; colada mantém o capacitor ${motor.capacitorSpec} e o auxiliar energizados) ou capacitor seco/estufado.`
        : 'Chave centrífuga travada ou capacitor de partida/permanente com perda de capacitância (>10% abaixo do nominal).',
      verificacaoBancada: 'Medir capacitância real com capacímetro, testar abertura mecânica do centrífugo (~75% da rotação) e continuidade limpa do platinado.',
    });

    diagnostics.push({
      id: 'mono-bivolt-wiring',
      titulo: 'Erro de fechamento bivolt (110/220V) ou polaridade auxiliar',
      categoria: 'Elétrica / Bobinagem',
      severidade: 'alta',
      sintoma: 'Aquecimento rápido em vazio, rotação invertida ou corrente acima da placa logo após ligar.',
      causaProvavel: `Ligação trocada entre as ${motor.leadsCount} pontas (série para 220V vs paralelo para 110/127V) ou inversão das pontas 5-6.`,
      verificacaoBancada: 'Conferir resistência ôhmica separada do enrolamento principal (1-2 / 3-4) e auxiliar (5-6) antes de energizar em tensão reduzida.',
    });
  } else {
    diagnostics.push({
      id: 'tri-phase-loss',
      titulo: 'Queima por falta de fase ou desequilíbrio na rede',
      categoria: 'Elétrica / Bobinagem',
      severidade: 'critica',
      sintoma: 'Em Triângulo (Δ): uma ou duas fases carbonizadas; em Estrela (Y): exatamente duas fases queimadas e uma intacta.',
      causaProvavel: 'Fusível queimado, contato de contator oxidado/faiscando ou borne frouxo na caixa de ligação.',
      verificacaoBancada: 'Registrar o padrão de queima antes de desmontar para orientar o cliente e conferir equilíbrio de corrente nas 3 fases em vazio (<5% de desvio).',
    });

    if (motor.leadsCount >= 9) {
      diagnostics.push({
        id: 'tri-multilead-closure',
        titulo: `Fechamento incorreto na caixa de ${motor.leadsCount} pontas`,
        categoria: 'Partida / Fechamento',
        severidade: 'alta',
        sintoma: 'Corrente em vazio disparada, queda brusca de torque ou desarme imediato da proteção.',
        causaProvavel: `Confusão entre ligação paralelo (Duplo Triângulo / Dupla Estrela) e série (Triângulo / Estrela) para a tensão ${motor.voltage}.`,
        verificacaoBancada: 'Testar continuidade de cada grupo independente (U1/U2, V1/V2, W1/W2) e conferir anilhas numeradas antes do fechamento.',
      });
    } else {
      diagnostics.push({
        id: 'tri-turn-to-turn',
        titulo: 'Curto entre espiras ou falha fase-fase na cabeça de bobina',
        categoria: 'Elétrica / Bobinagem',
        severidade: 'alta',
        sintoma: 'Ponto carbonizado localizado em apenas uma bobina ou entre duas fases adjacentes fora da ranhura.',
        causaProvavel: layer === 'dupla'
          ? 'Falta de separador isolante entre camadas/fases na cabeça de bobina (enrolamento dupla camada) ou surto de inversor de frequência.'
          : 'Contato entre cabeças de bobina de grupos vizinhos durante amarração ou picos de tensão de manobra.',
        verificacaoBancada: 'Inserir separador Nomex/Mylar entre todas as fases na cabeça de bobina e aplicar verniz classe F/H com cura completa em estufa.',
      });
    }
  }

  // 2. Diagnósticos específicos pelo porte da Carcaça
  if (frameProfile.tier === 'pequena') {
    diagnostics.push({
      id: 'frame-small-slot-fill',
      titulo: `Esmagamento de esmalte e folga de tampa (${motor.frame})`,
      categoria: 'Mecânica / Carcaça',
      severidade: 'alta',
      sintoma: 'Fuga à massa no megômetro após fechamento da carcaça ou fio rompido na transição ranhura/cabeça.',
      causaProvavel: `Carcaça ${motor.frame} possui ranhuras estreitas com fio fino (${motor.wireAwg}); excesso de pressão na cunha ou cabeça de bobina alta raspando na tampa.`,
      verificacaoBancada: 'Garantir sobra de filme isolante na boca da ranhura, conformar cabeça de bobina compacta e medir folga axial/radial dos rolamentos na tampa.',
    });
  } else if (frameProfile.tier === 'media') {
    diagnostics.push({
      id: 'frame-medium-mechanical',
      titulo: `Desalinhamento de mancais e aquecimento do pacote (${motor.frame})`,
      categoria: 'Mecânica / Carcaça',
      severidade: 'preventiva',
      sintoma: 'Vibração excessiva, ruído de rolamento e elevação de temperatura mesmo com corrente nominal.',
      causaProvavel: 'Tensão excessiva em correias, desgaste no encaixe dos rolamentos ou aletas de refrigeração da carcaça obstruídas.',
      verificacaoBancada: 'Inspecionar pistas/folga do alojamento nas tampas, testar concentricidade do eixo e limpar canaletas de ventilação externa.',
    });
  } else {
    diagnostics.push({
      id: 'frame-large-bearing-currents',
      titulo: `Correntes de eixo / vibração de cabeças em carcaça ${motor.frame}`,
      categoria: 'Mecânica / Carcaça',
      severidade: 'critica',
      sintoma: 'Ruído metálico cíclico nos rolamentos (estrias na pista) ou afrouxamento da amarração das cabeças de bobina.',
      causaProvavel: 'Motor de alta potência acionado por inversor sem aterramento de eixo/mancal isolado ou esforços eletrodinâmicos de partida pesada.',
      verificacaoBancada: 'Reforçar amarração com cadarço de fibra de vidro/poliéster, checar integridade entre chapas do pacote estatórico e verificar necessidade de rolamento isolado.',
    });
  }

  // 3. Diagnósticos específicos pela polaridade / tipo de enrolamento
  if (motor.poles === 2) {
    diagnostics.push({
      id: 'poles-2-long-pitch',
      titulo: `Atrito da cabeça de bobina longa (Motor 2 Polos · passo ${motor.pitch})`,
      categoria: 'Elétrica / Bobinagem',
      severidade: 'preventiva',
      sintoma: 'Raspagem mecânica no giro manual do rotor ou marca de desgaste no cadarço da bobina.',
      causaProvavel: 'Motores de 2 polos têm passo largo e cabeça de bobina volumosa próxima ao rotor e às tampas.',
      verificacaoBancada: 'Prensar e modelar a cabeça de bobina em formato cônico antes da impregnação e conferir giro livre após torque nos parafusos das tampas.',
    });
  } else if (motor.poles >= 6) {
    diagnostics.push({
      id: 'poles-high-polarity-bridge',
      titulo: `Inversão de ponte entre grupos (${motor.poles} Polos)`,
      categoria: 'Elétrica / Bobinagem',
      severidade: 'alta',
      sintoma: 'Ronco grave anormal, corrente em vazio alta e rotor sem força ou girando em rotação errada.',
      causaProvavel: `Com ${motor.groupsPerPhase ?? motor.poles} grupos por fase, é comum inverter uma ligação série (saída com entrada) ao fechar o anel polar.`,
      verificacaoBancada: 'Executar teste da bússola / esfera interna com baixa tensão CC em cada fase para confirmar alternância exata Norte-Sul.',
    });
  }

  return {
    frameClassLabel: frameProfile.label,
    bearingHint: frameProfile.bearingHint,
    motorTypeSummary: `${motor.phaseType === 'monofasico' ? 'Monofásico' : 'Trifásico'} · ${motor.poles} Polos · ${motor.leadsCount} Pontas`,
    diagnostics,
  };
}

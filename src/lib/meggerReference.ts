import type { MotorSpec } from '../types/motor';

export interface MeggerThresholds {
  highestRatedVoltageV: number;
  voltageLabel: string;
  testVoltageVdc: string;
  testDuration: string;
  minimumAcceptableMohm: string;
  attentionRangeMohm: string;
  idealRewoundMohm: string;
  polarizationIndexMin: string;
  darMin: string;
  measurementPairs: string[];
  safetyChecklist: string[];
  insulationClassNote: string;
}

function extractMaxVoltage(voltageStr: string): number {
  const matches = voltageStr.match(/\d{2,5}/g);
  if (!matches || matches.length === 0) return 380;
  const numbers = matches
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n >= 12 && n <= 15000);
  if (numbers.length === 0) return 380;
  return Math.max(...numbers);
}

export function getMeggerReference(motor: MotorSpec): MeggerThresholds {
  const maxV = extractMaxVoltage(motor.voltage || '');
  const insClass = (motor.insulationClass || 'F').toUpperCase();

  let testVoltageVdc = '500 V CC';
  if (maxV <= 250) {
    testVoltageVdc = '500 V CC (ou 250 V CC em estator antigo)';
  } else if (maxV <= 600) {
    testVoltageVdc = '500 V CC';
  } else if (maxV <= 1000) {
    testVoltageVdc = '500 V CC a 1.000 V CC';
  } else if (maxV <= 2500) {
    testVoltageVdc = '1.000 V CC a 2.500 V CC';
  } else {
    testVoltageVdc = '2.500 V CC a 5.000 V CC';
  }

  const isHighLowVoltage = maxV > 1000;
  const minimumAcceptableMohm = isHighLowVoltage
    ? `${Math.max(100, Math.round(maxV / 1000) + 1)} MΩ`
    : '≥ 5 MΩ (piso IEEE 43)';
  const attentionRangeMohm = isHighLowVoltage ? '100 a 500 MΩ' : '5 a 50 MΩ';
  const idealRewoundMohm = isHighLowVoltage ? '≥ 500 MΩ' : '≥ 100 MΩ';

  const measurementPairs: string[] = [];
  if (motor.phaseType === 'monofasico') {
    measurementPairs.push('Principal (1-2 / 3-4) × Carcaça (Massa)');
    measurementPairs.push('Auxiliar (5-6) × Carcaça (com capacitor desconectado)');
    measurementPairs.push('Entre Principal × Auxiliar (com todas as pontas abertas)');
  } else if (motor.leadsCount >= 6) {
    measurementPairs.push('Fase U (1-4) × Carcaça, Fase V (2-5) × Carcaça, Fase W (3-6) × Carcaça');
    measurementPairs.push('Entre Fases com pontas abertas: U × V, U × W e V × W');
    if (motor.leadsCount === 12) {
      measurementPairs.push('Em 12 pontas: testar também entre os dois conjuntos da mesma fase (ex: 1-4 × 7-10)');
    }
  } else {
    measurementPairs.push('Enrolamentos (1-2-3 unidos) × Carcaça (Ponto de aterramento raspado)');
  }

  const safetyChecklist: string[] = [
    'Desenergize completamente o motor e desconecte cabos de alimentação, inversores de frequência e soft-starters antes de conectar o megômetro.',
    'Desconecte e aterre eventuais sensores térmicos (PTC, PT100, termostato bimetálico) ou resistências de aquecimento para evitar ruptura por alta tensão CC.',
    'Faça contato firme da garra terra em metal nu da carcaça (parafuso de aterramento ou flange sem tinta/verniz).',
    'Após cada leitura, descarregue a carga capacitiva acumulada nos enrolamentos aterrando as pontas contra a carcaça por pelo menos o dobro do tempo do ensaio.',
  ];

  if (motor.phaseType === 'monofasico') {
    safetyChecklist.splice(
      1,
      0,
      'Desligue o capacitor de partida/permanente e isole o conjunto centrífugo antes de aplicar 500 V CC no enrolamento auxiliar.'
    );
  }

  const classTempMap: Record<string, string> = {
    A: 'Classe A (105 °C)',
    E: 'Classe E (120 °C)',
    B: 'Classe B (130 °C)',
    F: 'Classe F (155 °C)',
    H: 'Classe H (180 °C)',
  };

  const classDesc = classTempMap[insClass] || `Classe ${insClass}`;

  return {
    highestRatedVoltageV: maxV,
    voltageLabel: motor.voltage || `${maxV}V`,
    testVoltageVdc,
    testDuration: '60 s (padrão) · 10 min (para IP)',
    minimumAcceptableMohm,
    attentionRangeMohm,
    idealRewoundMohm,
    polarizationIndexMin: '≥ 2,0 (10 min / 1 min)',
    darMin: '≥ 1,25 (60 s / 30 s)',
    measurementPairs,
    safetyChecklist,
    insulationClassNote: `${classDesc} · Leituras devem ser avaliadas com o estator próximo à temperatura ambiente (≤ 40 °C) após resfriamento da estufa; a cada +10 °C a resistência cai aproximadamente pela metade.`,
  };
}

import assert from 'node:assert/strict';
import { SEED_VALIDATED_MOTORS } from '../src/data/seedMotors';
import {
  buildWindingPlan,
  detectNineLeadTopology,
  parsePitchSpans,
} from '../src/lib/windingEngine';
import {
  awgToAreaMm2,
  awgToDiameterMm,
  parseMotorWireAreaMm2,
} from '../src/lib/wireGauge';
import { parseWireDiameterAndStrands } from '../src/lib/copperWeight';
import { convertVoltageFrequency } from '../src/lib/voltageFrequencyConverter';
import { analyzeShortPitchOptions } from '../src/lib/shortPitchOptimizer';
import { estimateWindingFromCore } from '../src/lib/coreWindingEstimator';
import { calculateSlotFill } from '../src/lib/slotFillCalculator';
import {
  calculateSinglePhaseCapacitor,
  calculateSteinmetzCapacitor,
} from '../src/lib/capacitorCalculator';
import type { MotorSpec } from '../src/types/motor';

function makeSyntheticMotor(overrides: Partial<MotorSpec>): MotorSpec {
  return {
    id: 'synthetic-test',
    brand: 'TESTE',
    model: 'SINTÉTICO',
    frame: '90S',
    powerCv: 2,
    poles: 4,
    rpm: 1750,
    frequencyHz: 60,
    phaseType: 'trifasico',
    voltage: '220/380V',
    slots: 36,
    windingType: 'Imbricado Dupla Camada',
    pitch: '1-10',
    turnsPerCoil: '40',
    wireAwg: '1x20 AWG',
    internalConnection: 'Série',
    leadsCount: 6,
    source: 'local',
    ...overrides,
  };
}

function runCatalogAudit(): void {
  console.log('====================================================================');
  console.log('1. AUDITORIA DO CATÁLOGO (src/data/seedMotors.ts)');
  console.log('====================================================================');

  let validClean = 0;
  let validWithWarnings = 0;
  let invalidCount = 0;
  let unsupportedCount = 0;

  const flagged: Array<{
    motor: MotorSpec;
    plan: ReturnType<typeof buildWindingPlan>;
  }> = [];

  for (const motor of SEED_VALIDATED_MOTORS) {
    const plan = buildWindingPlan(motor);
    const { validation } = plan;

    if (validation.status === 'valid') {
      if (validation.warnings.length > 0) {
        validWithWarnings += 1;
        flagged.push({ motor, plan });
      } else {
        validClean += 1;
      }
    } else if (validation.status === 'invalid') {
      invalidCount += 1;
      flagged.push({ motor, plan });
    } else {
      unsupportedCount += 1;
      flagged.push({ motor, plan });
    }
  }

  console.log(`Total de motores auditados : ${SEED_VALIDATED_MOTORS.length}`);
  console.log(`  - valid (sem avisos)     : ${validClean}`);
  console.log(`  - valid (com avisos)     : ${validWithWarnings}`);
  console.log(`  - invalid                : ${invalidCount}`);
  console.log(`  - unsupported            : ${unsupportedCount}`);
  console.log('');

  if (flagged.length === 0) {
    console.log('Nenhum erro ou aviso encontrado no catálogo seedMotors.ts.');
  } else {
    console.log(`Motores com erros, avisos ou não suportados (${flagged.length}):`);
    for (const { motor, plan } of flagged) {
      const v = plan.validation;
      console.log('--------------------------------------------------------------------');
      console.log(
        `[${v.status.toUpperCase()}] ${motor.id} | ${motor.brand} ${motor.model} ` +
          `(${motor.phaseType}, ${motor.slots}R/${motor.poles}P, ${motor.leadsCount} pontas)`
      );
      console.log(
        `  Tipo: ${motor.windingType ?? '-'} | Passo: ${motor.pitch} | Aux: ${motor.auxPitch ?? '-'} | ` +
          `Ligação: ${motor.internalConnection ?? '-'} | Grupos/fase: ${motor.groupsPerPhase ?? 'auto'}`
      );
      console.log(
        `  Topologia: ${v.topology} | q=${v.qValue} | kw=${v.windingFactorKw ?? '-'} | ` +
          `sep=${v.phaseSeparationDeg ?? '-'}° | erroAng=${v.phaseAngleErrorDeg ?? '-'}° | ` +
          `vazias=[${v.emptySlots.join(',')}] | sobrecarregadas=[${v.overloadedSlots.join(',')}]`
      );
      if (v.unsupportedReason) {
        console.log(`  UNSUPPORTED: ${v.unsupportedReason}`);
      }
      for (const err of v.errors) {
        console.log(`  ERROR [${err.code}] (${err.parameter}): ${err.message}`);
      }
      for (const warn of v.warnings) {
        console.log(`  WARN  [${warn.code}] (${warn.parameter}): ${warn.message}`);
      }
    }
  }

  console.log('');
}

function runSyntheticTests(): void {
  console.log('====================================================================');
  console.log('2. TESTES SINTÉTICOS DE ENGENHARIA (ASSERTIONS)');
  console.log('====================================================================');

  const cases: Array<{ name: string; fn: () => void }> = [
    {
      name: 'Caso 1: Trifásico 24R 4P Camada Única Consequente (pitch 1-6-8)',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c1-24r-4p-consequente',
          slots: 24,
          poles: 4,
          windingType: 'Concêntrico Camada Única',
          pitch: '1-6-8',
          groupsPerPhase: 2,
          coilsPerGroup: 2,
          internalConnection: 'Série',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'valid', `Esperado valid, obtido ${plan.validation.status}`);
        assert.equal(plan.isConsequentPoles, true, 'Deve ser polos consequentes');
        assert.equal(plan.coils.length, 12, `Esperado 12 bobinas, obtido ${plan.coils.length}`);
        assert.equal(plan.validation.emptySlots.length, 0, 'Não pode haver ranhuras vazias');
        assert.equal(plan.validation.overloadedSlots.length, 0, 'Não pode haver ranhuras sobrecarregadas');
        assert.ok(
          plan.validation.phaseAngleErrorDeg !== null && plan.validation.phaseAngleErrorDeg <= 0.5,
          `Erro angular esperado <= 0.5°, obtido ${plan.validation.phaseAngleErrorDeg}`
        );
      },
    },
    {
      name: 'Caso 2: Trifásico 36R 4P Dupla Camada Encurtado (pitch 1-8)',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c2-36r-4p-dupla-encurtado',
          slots: 36,
          poles: 4,
          windingType: 'Imbricado Dupla Camada',
          pitch: '1-8',
          internalConnection: 'Série',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'valid', `Esperado valid, obtido ${plan.validation.status}`);
        assert.equal(plan.coils.length, 36, `Esperado 36 bobinas, obtido ${plan.coils.length}`);
        assert.ok(
          plan.slotOccupations.every((s) => s.sidesCount === 2),
          'Todas as 36 ranhuras devem ter exatamente 2 lados'
        );
        const mixedSlots = plan.slotOccupations.filter(
          (s) => s.topLayer && s.bottomLayer && s.topLayer.phase !== s.bottomLayer.phase
        );
        assert.ok(
          mixedSlots.length > 0,
          'Passo encurtado em dupla camada deve produzir ranhuras com fases distintas entre camadas'
        );
      },
    },
    {
      name: 'Caso 3: Trifásico 36R 8P Fracionário Dupla Camada (q=1.5, pitch 1-5)',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c3-36r-8p-fracionario',
          slots: 36,
          poles: 8,
          rpm: 870,
          windingType: 'Imbricado Dupla Camada',
          pitch: '1-5',
          internalConnection: 'Série',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'valid', `Esperado valid, obtido ${plan.validation.status}`);
        assert.equal(plan.validation.isFractionalQ, true, 'Deve identificar q fracionário');
        assert.equal(plan.validation.qValue, 1.5, `q esperado 1.5, obtido ${plan.validation.qValue}`);
        assert.ok(
          plan.validation.phaseAngleErrorDeg !== null && plan.validation.phaseAngleErrorDeg <= 0.5,
          `Erro angular esperado <= 0.5°, obtido ${plan.validation.phaseAngleErrorDeg}`
        );
      },
    },
    {
      name: 'Caso 4: Trifásico 36R 6P Polos Consequentes (G=3) com 2 Paralelos -> UNBALANCED_PARALLEL_BRANCHES',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c4-36r-6p-consequente-2p',
          slots: 36,
          poles: 6,
          rpm: 1160,
          windingType: 'Concêntrico Camada Única',
          pitch: '1-6-8',
          groupsPerPhase: 3,
          coilsPerGroup: 2,
          internalConnection: '2 Paralelos',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'invalid', `Esperado invalid, obtido ${plan.validation.status}`);
        assert.ok(
          plan.validation.errors.some((e) => e.code === 'UNBALANCED_PARALLEL_BRANCHES'),
          `Esperado erro UNBALANCED_PARALLEL_BRANCHES, obtidos: ${plan.validation.errors.map((e) => e.code).join(', ')}`
        );
      },
    },
    {
      name: 'Caso 5: Monofásico 24R 4P Quadratura 90° (pitch 1-4-6, aux 1-4-6)',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c5-mono-24r-4p',
          phaseType: 'monofasico',
          voltage: '127/220V',
          slots: 24,
          poles: 4,
          windingType: 'Concêntrico Camada Única',
          pitch: '1-4-6',
          auxPitch: '1-4-6',
          auxTurns: '35-50',
          auxWireAwg: '1x22 AWG',
          internalConnection: 'Série',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'valid', `Esperado valid, obtido ${plan.validation.status}`);
        assert.ok(
          plan.validation.phaseSeparationDeg !== null &&
            Math.abs(plan.validation.phaseSeparationDeg - 90) <= 1.0,
          `Separação elétrica esperada 90° ± 1°, obtida ${plan.validation.phaseSeparationDeg}°`
        );
      },
    },
    {
      name: 'Caso 6a: Motor Dahlander -> unsupported',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c6a-dahlander',
          slots: 36,
          poles: 4,
          windingType: 'Dahlander 2 Velocidades (4/2 polos)',
          pitch: '1-10',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(
          plan.validation.status,
          'unsupported',
          `Esperado unsupported, obtido ${plan.validation.status}`
        );
      },
    },
    {
      name: 'Caso 6b: Trifásico 36R 4P Camada Única com passo 1-5 -> invalid (INVALID_SINGLE_LAYER_PITCH)',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c6b-36r-4p-pitch-1-5',
          slots: 36,
          poles: 4,
          windingType: 'Imbricado Camada Única',
          pitch: '1-5',
          groupsPerPhase: 4,
          internalConnection: 'Série',
          leadsCount: 6,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'invalid', `Esperado invalid, obtido ${plan.validation.status}`);
        assert.ok(
          plan.validation.errors.some((e) => e.code === 'INVALID_SINGLE_LAYER_PITCH'),
          `Esperado erro INVALID_SINGLE_LAYER_PITCH, obtidos: ${plan.validation.errors.map((e) => e.code).join(', ')}`
        );
      },
    },
    {
      name: 'Caso 7a (Regressão): parsePitchSpans ignora sufixos numéricos soltos (2x, 60Hz, bobinas)',
      fn: () => {
        assert.deepEqual(parsePitchSpans('1-8-10 2x 60Hz 4 bobinas', 6), [7, 9]);
        assert.deepEqual(parsePitchSpans('1-8 (2x fio 18)', 6), [7]);
        assert.deepEqual(parsePitchSpans('passo 1-7 em 60Hz', 6), [6]);
        assert.deepEqual(parsePitchSpans('9', 6), [8]);
        assert.deepEqual(parsePitchSpans('60Hz', 6), [6]);
      },
    },
    {
      name: 'Caso 7b (Regressão): Rótulos de ponte I→I no ramo B de motor 6P 12 pontas (half=3)',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c7b-36r-6p-12p-jumpers',
          slots: 36,
          poles: 6,
          rpm: 1160,
          windingType: 'Imbricado Dupla Camada',
          pitch: '1-6',
          internalConnection: 'Dupla Estrela / Duplo Triângulo',
          leadsCount: 12,
        });
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'valid', `Esperado valid, obtido ${plan.validation.status}`);
        // Fase U tem 6 grupos (0..5): circuito A = [0(+), 1(-), 2(+)], circuito B = [3(-), 4(+), 5(-)].
        // No circuito B, o primeiro jumper sai do grupo 3 (traverseSign = -1) -> deve ser 'I→I', não 'F→F'.
        const jumperB0 = plan.jumpers.find((j) => j.id === 'U-B-0');
        assert.ok(jumperB0, 'Jumper U-B-0 deve existir');
        assert.ok(
          jumperB0.label.startsWith('I→I'),
          `Esperado rótulo iniciando com I→I para o primeiro jumper do ramo B em 6 polos, obtido ${jumperB0.label}`
        );
      },
    },
    {
      name: 'Caso 7c (Regressão): Motor 9 pontas ambíguo emite NINE_LEAD_TOPOLOGY_ASSUMED',
      fn: () => {
        const motor = makeSyntheticMotor({
          id: 'test-c7c-9p-ambiguo',
          slots: 36,
          poles: 4,
          windingType: 'Imbricado Dupla Camada',
          pitch: '1-8',
          internalConnection: '2 Paralelos',
          leadsCount: 9,
          notes: 'Motor importado sem placa de fechamento',
        });
        assert.equal(detectNineLeadTopology(motor), 'assumed-star');
        const plan = buildWindingPlan(motor);
        assert.equal(plan.validation.status, 'valid');
        assert.ok(
          plan.validation.warnings.some((w) => w.code === 'NINE_LEAD_TOPOLOGY_ASSUMED'),
          'Deve emitir aviso NINE_LEAD_TOPOLOGY_ASSUMED quando 9 pontas não especifica Estrela/Triângulo'
        );
      },
    },
    {
      name: 'Caso 7d (Regressão): Notação de fios BR ("2 fios 21", "2 fio 21", "2/21", "2 x 21 AWG") -> totalMm2 idêntico e strands=2',
      fn: () => {
        const notations = ['2 fios 21', '2 fio 21', '2/21', '2 x 21 AWG'];
        const expectedArea = 2 * awgToAreaMm2(21);
        const expectedDia = awgToDiameterMm(21);

        const areas = notations.map((n) => {
          const res = parseMotorWireAreaMm2(n);
          assert.ok(res, `parseMotorWireAreaMm2("${n}") retornou null`);
          assert.ok(
            Math.abs(res.totalMm2 - expectedArea) < 1e-9,
            `Área inesperada para "${n}": obtido ${res.totalMm2}, esperado ${expectedArea}`
          );
          return res.totalMm2;
        });

        // Garante igualdade exata entre todas as 4 variantes
        for (let i = 1; i < areas.length; i++) {
          assert.equal(areas[i], areas[0], `totalMm2 divergiu entre "${notations[0]}" e "${notations[i]}"`);
        }

        for (const n of notations) {
          const parsed = parseWireDiameterAndStrands(n);
          assert.ok(parsed, `parseWireDiameterAndStrands("${n}") retornou null`);
          assert.equal(parsed.strands, 2, `strands esperado 2 para "${n}", obtido ${parsed.strands}`);
          assert.equal(parsed.isEquivalentMixed, false, `Não deve marcar "${n}" como fio misto`);
          assert.ok(
            Math.abs(parsed.diameterMm - expectedDia) < 1e-9,
            `Diâmetro inesperado para "${n}": obtido ${parsed.diameterMm}, esperado ${expectedDia}`
          );
        }
      },
    },
    {
      name: 'Caso 8 (Regressão): Conversão Tensão/Frequência/Ligação (220V→380V mesma ligação e 220V Δ→380V Y)',
      fn: () => {
        // 1) 220V/60Hz -> 380V/60Hz na mesma ligação (delta -> delta): turnsRatio = 380/220 ≈ 1.7273
        const sameConn = convertVoltageFrequency({
          originalTurns: [48, 74],
          originalWireAreaMm2: 1.0,
          v1: 220,
          f1: 60,
          conn1: 'delta',
          v2: 380,
          f2: 60,
          conn2: 'delta',
          poles: 4,
        });
        assert.ok(sameConn, 'Conversão 220V→380V retornou null');
        const expectedRatio = 380 / 220;
        assert.ok(
          Math.abs(sameConn.turnsRatio - expectedRatio) < 1e-6,
          `turnsRatio esperado ≈ ${expectedRatio.toFixed(4)}, obtido ${sameConn.turnsRatio}`
        );
        assert.deepEqual(
          sameConn.newTurns,
          [Math.round(48 * expectedRatio), Math.round(74 * expectedRatio)],
          `Novas espiras esperadas [83, 128], obtidas [${sameConn.newTurns.join(', ')}]`
        );
        assert.ok(
          Math.abs(sameConn.newAreaMm2 - 1.0 / expectedRatio) < 1e-6,
          `Nova seção esperada ≈ ${(1.0 / expectedRatio).toFixed(4)}, obtida ${sameConn.newAreaMm2}`
        );
        assert.equal(sameConn.wireSuggestions.length, 3, 'Deve retornar 3 sugestões AWG (1x, 2x, 3x)');
        assert.ok(
          sameConn.warnings.some((w) => w.code === 'HIGH_RATIO_SLOT_FILL'),
          'Deve emitir aviso HIGH_RATIO_SLOT_FILL quando turnsRatio > 1.35'
        );

        // 2) 220V Triângulo -> 380V Estrela (mesma frequência): V_fase idêntica (~220V vs 380/√3 ≈ 219.39V) -> turnsRatio ≈ 1.000
        const deltaToStar = convertVoltageFrequency({
          originalTurns: 40,
          originalWireAreaMm2: 0.823,
          v1: 220,
          f1: 60,
          conn1: 'delta',
          v2: 380,
          f2: 60,
          conn2: 'star',
          poles: 4,
        });
        assert.ok(deltaToStar, 'Conversão 220V Δ→380V Y retornou null');
        assert.ok(
          Math.abs(deltaToStar.turnsRatio - 1.0) < 0.005,
          `turnsRatio esperado ≈ 1.000 para 220V Δ→380V Y, obtido ${deltaToStar.turnsRatio}`
        );
        assert.deepEqual(
          deltaToStar.newTurns,
          [40],
          `Espiras devem permanecer iguais (40), obtido [${deltaToStar.newTurns.join(', ')}]`
        );
        assert.ok(
          Math.abs(deltaToStar.newAreaMm2 - 0.823) / 0.823 < 0.005,
          `Seção deve permanecer praticamente igual a 0.823 mm², obtido ${deltaToStar.newAreaMm2}`
        );
        assert.equal(
          deltaToStar.warnings.length,
          0,
          'Não deve emitir avisos de fator extremo nem frequência em 220V Δ→380V Y 60Hz'
        );

        // 3) Alteração de frequência 60Hz -> 50Hz emite aviso de rotação síncrona
        const freqChange = convertVoltageFrequency({
          originalTurns: 50,
          originalWireAreaMm2: 0.518,
          v1: 220,
          f1: 60,
          conn1: 'delta',
          v2: 220,
          f2: 50,
          conn2: 'delta',
          poles: 4,
        });
        assert.ok(freqChange, 'Conversão 60Hz→50Hz retornou null');
        assert.ok(
          Math.abs(freqChange.turnsRatio - 1.2) < 1e-6,
          `turnsRatio esperado 1.2 para 60Hz→50Hz, obtido ${freqChange.turnsRatio}`
        );
        assert.equal(freqChange.syncRpm1, 1800);
        assert.equal(freqChange.syncRpm2, 1500);
        assert.ok(
          freqChange.warnings.some((w) => w.code === 'FREQUENCY_RPM_CHANGE'),
          'Deve emitir aviso FREQUENCY_RPM_CHANGE ao alterar frequência'
        );
      },
    },
    {
      name: 'Caso 9 (Regressão): Passo Encurtado & Harmônicas 36R/4P (1-10 kp1=1.0 e 1-8 kp1≈0.9397, kp5<0.35)',
      fn: () => {
        const res = analyzeShortPitchOptions({
          slots: 36,
          poles: 4,
          originalPitchSpan: 9,
          originalTurns: 40,
        });
        assert.ok(res, 'analyzeShortPitchOptions(36R/4P) retornou null');
        assert.equal(res.tauP, 9, `tauP esperado 9, obtido ${res.tauP}`);

        const diametral = res.candidates.find((c) => c.pitchSpan === 9);
        assert.ok(diametral, 'Candidato diametral y=9 (1-10) deve existir');
        assert.equal(diametral.notation, '1-10');
        assert.equal(diametral.kp1, 1.0, `kp1 diametral esperado 1.0, obtido ${diametral.kp1}`);
        assert.equal(diametral.adjustedTurns, 40, 'Espiras equivalentes no passo original devem permanecer 40');

        const chorded7 = res.candidates.find((c) => c.pitchSpan === 7);
        assert.ok(chorded7, 'Candidato encurtado y=7 (1-8) deve existir');
        assert.equal(chorded7.notation, '1-8');
        assert.ok(
          Math.abs(chorded7.ratioPercent - 77.7777) < 0.05,
          `% tauP esperado ~77.8%, obtido ${chorded7.ratioPercent}`
        );
        assert.ok(
          Math.abs(chorded7.kp1 - 0.9397) < 0.0005,
          `kp1 esperado ≈ 0.9397 para y=7 em 36R/4P, obtido ${chorded7.kp1}`
        );
        assert.ok(
          chorded7.kp5 < 0.35,
          `kp5 esperado < 0.35 para y=7 em 36R/4P, obtido ${chorded7.kp5}`
        );
        assert.equal(
          chorded7.adjustedTurns,
          Math.round(40 * (1.0 / chorded7.kp1)),
          `Espiras equivalentes esperadas ${Math.round(40 / chorded7.kp1)}, obtidas ${chorded7.adjustedTurns}`
        );
      },
    },
    {
      name: 'Caso 10 (Regressão): Estimativa por Núcleo 36R/4P (Di=100mm, L=110mm, 220V Δ, 60Hz, dupla camada, padrão)',
      fn: () => {
        // Estator 36R/4P dupla camada 220V Δ com 2 ramos em paralelo (padrão construtivo 3-5 CV 4P 36R)
        const est2P = estimateWindingFromCore({
          phaseType: 'trifasico',
          boreDiameterMm: 100,
          coreLengthMm: 110,
          slots: 36,
          poles: 4,
          voltageV: 220,
          frequencyHz: 60,
          connection: 'delta',
          parallelBranches: 2,
          layerType: 'double',
          steelClass: 'padrao',
          powerCv: 4,
        });
        assert.ok(est2P, 'estimateWindingFromCore retornou null');
        assert.ok(est2P.fluxWb > 0, `fluxWb deve ser > 0, obtido ${est2P.fluxWb}`);
        assert.ok(
          est2P.turnsPerCoil >= 20 && est2P.turnsPerCoil <= 60,
          `turnsPerCoil esperado em [20, 60], obtido ${est2P.turnsPerCoil}`
        );
        assert.ok(
          est2P.conservativeTurns > est2P.turnsPerCoil &&
            est2P.turnsPerCoil > est2P.aggressiveTurns,
          `Esperado conservativeTurns (${est2P.conservativeTurns}) > turnsPerCoil (${est2P.turnsPerCoil}) > aggressiveTurns (${est2P.aggressiveTurns})`
        );
        assert.ok(
          est2P.wireEstimate && est2P.wireEstimate.suggestions.length === 3,
          'Deve gerar 3 sugestões AWG quando powerCv for informado'
        );

        // Valida também em ligação Série (a=1) que mantém monotonicidade da faixa de segurança
        const est1P = estimateWindingFromCore({
          phaseType: 'trifasico',
          boreDiameterMm: 100,
          coreLengthMm: 110,
          slots: 36,
          poles: 4,
          voltageV: 220,
          frequencyHz: 60,
          connection: 'delta',
          parallelBranches: 1,
          layerType: 'double',
          steelClass: 'padrao',
        });
        assert.ok(est1P, 'estimateWindingFromCore (a=1) retornou null');
        assert.ok(est1P.fluxWb > 0);
        assert.ok(
          est1P.conservativeTurns > est1P.turnsPerCoil &&
            est1P.turnsPerCoil > est1P.aggressiveTurns,
          `Esperado conservativeTurns (${est1P.conservativeTurns}) > turnsPerCoil (${est1P.turnsPerCoil}) > aggressiveTurns (${est1P.aggressiveTurns})`
        );
      },
    },
    {
      name: 'Caso 11 (Regressão): Fator de Enchimento da Ranhura (Slot Fill b1=5.5, b2=7.5, h=14, 45 esp., 2 cam., 1x AWG 21)',
      fn: () => {
        const res = calculateSlotFill({
          slotTopWidthMm: 5.5,
          slotBottomWidthMm: 7.5,
          slotHeightMm: 14,
          linerThicknessMm: 0.25,
          wedgeAllowanceMm: 1.8,
          turnsPerCoil: 45,
          layersInSlot: 2,
          wireSpec: '1x AWG 21',
        });
        assert.ok(res, 'calculateSlotFill retornou null');
        assert.equal(res.grossAreaMm2, 91, `grossAreaMm2 esperado 91, obtido ${res.grossAreaMm2}`);
        assert.ok(res.netSlotAreaMm2 > 0, 'netSlotAreaMm2 deve ser > 0');
        assert.ok(
          res.netSlotAreaMm2 < res.grossAreaMm2,
          `netSlotAreaMm2 (${res.netSlotAreaMm2}) deve ser menor que grossAreaMm2 (${res.grossAreaMm2})`
        );
        assert.ok(res.bareFillPercent > 0, 'bareFillPercent deve ser > 0');
        assert.ok(
          Math.abs(res.insulatedFillPercent - res.bareFillPercent * 1.18) < 1e-9,
          'insulatedFillPercent deve ser bareFillPercent * 1.18'
        );
        assert.equal(
          res.status,
          'critico',
          `Para ~52.6% nu esperado status critico, obtido ${res.status}`
        );

        // Verifica também faixa ideal (32 espiras no mesmo estator -> ~37.4% nu)
        const idealRes = calculateSlotFill({
          slotTopWidthMm: 5.5,
          slotBottomWidthMm: 7.5,
          slotHeightMm: 14,
          linerThicknessMm: 0.25,
          wedgeAllowanceMm: 1.8,
          turnsPerCoil: 32,
          layersInSlot: 2,
          wireSpec: '1x AWG 21',
        });
        assert.ok(idealRes, 'calculateSlotFill (32 espiras) retornou null');
        assert.equal(
          idealRes.status,
          'ideal',
          `Para 32 espiras esperado status ideal, obtido ${idealRes.status}`
        );
      },
    },
    {
      name: 'Caso 12 (Regressão): Capacitores (Steinmetz 1.0kW 220V/60Hz≈58µF, 50Hz≈70µF e Monofásico)',
      fn: () => {
        const s60 = calculateSteinmetzCapacitor({
          powerCv: 1.36,
          voltageV: 220,
          frequencyHz: 60,
        });
        assert.ok(s60, 'calculateSteinmetzCapacitor(60Hz) retornou null');
        assert.ok(
          Math.abs(s60.runUf - 58) <= 1,
          `Steinmetz 1.0kW/220V/60Hz esperado ≈ 58 µF, obtido ${s60.runUf} µF`
        );
        assert.ok(
          s60.effectiveCv < s60.powerCv,
          `effectiveCv (${s60.effectiveCv}) deve ser menor que powerCv (${s60.powerCv})`
        );
        assert.equal(s60.recommendedConnection, 'Triângulo (Δ)');

        const s50 = calculateSteinmetzCapacitor({
          powerCv: 1.36,
          voltageV: 220,
          frequencyHz: 50,
        });
        assert.ok(s50, 'calculateSteinmetzCapacitor(50Hz) retornou null');
        assert.ok(
          Math.abs(s50.runUf - 70) <= 1,
          `Steinmetz 1.0kW/220V/50Hz esperado ≈ 70 µF, obtido ${s50.runUf} µF`
        );

        const monoStart = calculateSinglePhaseCapacitor({
          powerCv: 1,
          voltageV: 220,
          frequencyHz: 60,
          capacitorRole: 'partida',
        });
        assert.ok(monoStart, 'calculateSinglePhaseCapacitor(partida) retornou null');
        assert.ok(monoStart.minUf >= 90 && monoStart.maxUf <= 150);
      },
    },
  ];

  let passed = 0;
  let failed = 0;

  for (const testCase of cases) {
    try {
      testCase.fn();
      passed += 1;
      console.log(`  [PASS] ${testCase.name}`);
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  [FAIL] ${testCase.name}`);
      console.error(`         -> ${message}`);
    }
  }

  console.log('');
  console.log(`Resumo dos testes sintéticos: ${passed}/${cases.length} passaram, ${failed} falharam.`);

  if (failed > 0) {
    process.exit(1);
  }
}

runCatalogAudit();
runSyntheticTests();

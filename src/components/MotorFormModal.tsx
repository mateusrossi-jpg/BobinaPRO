import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Braces,
  Calculator,
  CheckCircle2,
  Cpu,
  HardDrive,
  Info,
  Loader2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  MotorSpec,
  NameplateOcrResult,
  PhaseType,
  WorkshopStatus,
} from '../types/motor';
import {
  calculateCoilsPerGroup,
  detectLayerFromWindingType,
} from '../lib/windingCalculator';
import { buildWindingPlan, validateWinding } from '../lib/windingEngine';
import {
  calculateCopperWeight,
  estimateMeanTurnLengthMm,
  parseAverageTurnsPerCoil,
  parseWireDiameterAndStrands,
} from '../lib/copperWeight';
import { extractVoltageCurrentPairs } from '../lib/motorEfficiency';
import { parseMotorWireAreaMm2 } from '../lib/wireGauge';
import {
  buildMotorTechnicalJson,
  type MotorTechnicalJsonSpec,
} from '../lib/motorJsonSpec';
import { MotorTechnicalJsonModal } from './MotorTechnicalJsonModal';

function estimateInductionRpm(polesNum: number, freq: 50 | 60): number | null {
  if (!Number.isFinite(polesNum) || polesNum < 2 || polesNum % 2 !== 0) return null;
  const syncRpm = (120 * freq) / polesNum;
  return Math.round(syncRpm * 0.97);
}

interface MotorFormModalProps {
  open: boolean;
  initialMotor?: MotorSpec | null;
  prefillOcr?: NameplateOcrResult | null;
  isSignedIn: boolean;
  onRequestSignIn: () => Promise<void>;
  onClose: () => void;
  onSaveLocalOnly: (
    data: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onSaveAndSubmit: (
    data: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
}

export const MotorFormModal: React.FC<MotorFormModalProps> = ({
  open,
  initialMotor,
  prefillOcr,
  isSignedIn,
  onRequestSignIn,
  onClose,
  onSaveLocalOnly,
  onSaveAndSubmit,
}) => {
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [frame, setFrame] = useState('');
  const [powerCv, setPowerCv] = useState('3');
  const [powerKw, setPowerKw] = useState('2.2');
  const [poles, setPoles] = useState('4');
  const [rpm, setRpm] = useState('1740');
  const [frequencyHz, setFrequencyHz] = useState<50 | 60>(60);
  const [phaseType, setPhaseType] = useState<PhaseType>('trifasico');
  const [voltage, setVoltage] = useState('220/380V');
  const [currentA, setCurrentA] = useState('');
  const [slots, setSlots] = useState('36');
  const [coreLengthMm, setCoreLengthMm] = useState('');
  const [boreDiameterMm, setBoreDiameterMm] = useState('');
  const [windingType, setWindingType] = useState('Imbricado Dupla Camada');
  const [pitch, setPitch] = useState('1-8');
  const [turnsPerCoil, setTurnsPerCoil] = useState('34');
  const [wireAwg, setWireAwg] = useState('2x AWG 21');
  const [wireMm, setWireMm] = useState('');
  const [groupsPerPhase, setGroupsPerPhase] = useState('4');
  const [coilsPerGroup, setCoilsPerGroup] = useState('3');
  const [internalConnection, setInternalConnection] = useState('Série');
  const [leadsCount, setLeadsCount] = useState<3 | 4 | 6 | 9 | 12>(6);
  const [insulationClass, setInsulationClass] = useState('F');
  const [copperWeightKg, setCopperWeightKg] = useState('');
  const [auxPitch, setAuxPitch] = useState('');
  const [auxTurns, setAuxTurns] = useState('');
  const [auxWireAwg, setAuxWireAwg] = useState('');
  const [capacitorSpec, setCapacitorSpec] = useState('');
  const [notes, setNotes] = useState('');
  const [personalNotes, setPersonalNotes] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [workOrderNumber, setWorkOrderNumber] = useState('');
  const [rewoundDate, setRewoundDate] = useState('');
  const [workshopStatus, setWorkshopStatus] = useState<WorkshopStatus>('em_bancada');
  const [wireUsedNote, setWireUsedNote] = useState('');
  const [materialsUsedNote, setMaterialsUsedNote] = useState('');

  const [submitting, setSubmitting] = useState<'local' | 'submit' | null>(null);
  const [generatedJsonSpec, setGeneratedJsonSpec] = useState<MotorTechnicalJsonSpec | null>(null);
  const [jsonPreviewOpen, setJsonPreviewOpen] = useState(false);
  const [calcFeedback, setCalcFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allowInvalidLocalSave, setAllowInvalidLocalSave] = useState(false);
  const [kwManuallyEdited, setKwManuallyEdited] = useState(false);
  const [rpmManuallyEdited, setRpmManuallyEdited] = useState(false);
  const isEditingLocal = initialMotor?.source === 'local';

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCalcFeedback(null);
    setAllowInvalidLocalSave(false);
    setGeneratedJsonSpec(null);
    setJsonPreviewOpen(false);
    setKwManuallyEdited(Boolean(initialMotor));
    setRpmManuallyEdited(Boolean(initialMotor));
    if (initialMotor) {
      setBrand(initialMotor.brand);
      setModel(initialMotor.model);
      setFrame(initialMotor.frame);
      setPowerCv(String(initialMotor.powerCv));
      setPowerKw(initialMotor.powerKw ? String(initialMotor.powerKw) : '');
      setPoles(String(initialMotor.poles));
      setRpm(String(initialMotor.rpm));
      setFrequencyHz(initialMotor.frequencyHz);
      setPhaseType(initialMotor.phaseType);
      setVoltage(initialMotor.voltage);
      setCurrentA(initialMotor.currentA || '');
      setSlots(String(initialMotor.slots));
      setCoreLengthMm(initialMotor.coreLengthMm ? String(initialMotor.coreLengthMm) : '');
      setBoreDiameterMm(initialMotor.boreDiameterMm ? String(initialMotor.boreDiameterMm) : '');
      setWindingType(initialMotor.windingType || '');
      setPitch(initialMotor.pitch);
      setTurnsPerCoil(initialMotor.turnsPerCoil);
      setWireAwg(initialMotor.wireAwg);
      setWireMm(initialMotor.wireMm || '');
      setGroupsPerPhase(initialMotor.groupsPerPhase ? String(initialMotor.groupsPerPhase) : '4');
      setCoilsPerGroup(initialMotor.coilsPerGroup ? String(initialMotor.coilsPerGroup) : '3');
      setInternalConnection(initialMotor.internalConnection || 'Série');
      setLeadsCount(initialMotor.leadsCount);
      setInsulationClass(initialMotor.insulationClass || 'F');
      setCopperWeightKg(initialMotor.copperWeightKg ? String(initialMotor.copperWeightKg) : '');
      setAuxPitch(initialMotor.auxPitch || '');
      setAuxTurns(initialMotor.auxTurns || '');
      setAuxWireAwg(initialMotor.auxWireAwg || '');
      setCapacitorSpec(initialMotor.capacitorSpec || '');
      setNotes(initialMotor.notes || '');
      setPersonalNotes(initialMotor.personalNotes || '');
      setCustomerName(initialMotor.customerName || '');
      setWorkOrderNumber(initialMotor.workOrderNumber || '');
      setRewoundDate(initialMotor.rewoundDate || new Date().toISOString().slice(0, 10));
      setWorkshopStatus(initialMotor.workshopStatus || 'em_bancada');
      setWireUsedNote(initialMotor.wireUsedNote || '');
      setMaterialsUsedNote(initialMotor.materialsUsedNote || '');
      return;
    }

    setNotes('');
    setPersonalNotes('');
    setCustomerName('');
    setWorkOrderNumber('');
    setRewoundDate(new Date().toISOString().slice(0, 10));
    setWorkshopStatus('em_bancada');
    setWireUsedNote('');
    setMaterialsUsedNote('');

    if (prefillOcr) {
      setBrand(prefillOcr.brand || '');
      setModel(prefillOcr.model || '');
      setFrame(prefillOcr.frame || '');
      setPowerCv(prefillOcr.powerCv ? String(prefillOcr.powerCv) : '');
      setPowerKw(prefillOcr.powerKw ? String(prefillOcr.powerKw) : '');
      setPoles(prefillOcr.poles ? String(prefillOcr.poles) : '');
      setRpm(prefillOcr.rpm ? String(prefillOcr.rpm) : '');
      setFrequencyHz(prefillOcr.frequencyHz === 50 ? 50 : 60);
      setPhaseType(prefillOcr.phaseType === 'monofasico' ? 'monofasico' : 'trifasico');
      setVoltage(prefillOcr.voltage || '');
      setCurrentA(prefillOcr.currentA || '');
      setLeadsCount(
        prefillOcr.leadsCount && [3, 4, 6, 9, 12].includes(prefillOcr.leadsCount)
          ? (prefillOcr.leadsCount as 3 | 4 | 6 | 9 | 12)
          : 6
      );
      setInsulationClass(prefillOcr.insulationClass || 'F');

      // Internal stator winding fields MUST start empty when prefilled from a nameplate photo
      setSlots('');
      setCoreLengthMm('');
      setBoreDiameterMm('');
      setWindingType('');
      setPitch('');
      setTurnsPerCoil('');
      setWireAwg('');
      setWireMm('');
      setGroupsPerPhase('');
      setCoilsPerGroup('');
      setInternalConnection('Série');
      setCopperWeightKg('');
      setAuxPitch('');
      setAuxTurns('');
      setAuxWireAwg('');
      setCapacitorSpec('');
      return;
    }

    // Manual new registration without OCR prefill
    setBrand('');
    setModel('');
    setFrame('');
    setPowerCv('3');
    setPowerKw('2.2');
    setPoles('4');
    setRpm('1740');
    setFrequencyHz(60);
    setPhaseType('trifasico');
    setVoltage('220/380V');
    setCurrentA('');
    setSlots('36');
    setCoreLengthMm('');
    setBoreDiameterMm('');
    setWindingType('Imbricado Dupla Camada');
    setPitch('1-8');
    setTurnsPerCoil('34');
    setWireAwg('2x AWG 21');
    setWireMm('');
    setGroupsPerPhase('4');
    setCoilsPerGroup('3');
    setInternalConnection('Série');
    setLeadsCount(6);
    setInsulationClass('F');
    setCopperWeightKg('');
    setAuxPitch('');
    setAuxTurns('');
    setAuxWireAwg('');
    setCapacitorSpec('');
  }, [open, initialMotor, prefillOcr]);

  const windingSuggestion = useMemo(() => {
    const s = Number(slots);
    const p = Number(poles);
    const layer = detectLayerFromWindingType(windingType);
    return calculateCoilsPerGroup(s, p, phaseType, layer);
  }, [slots, poles, phaseType, windingType]);

  const liveValidation = useMemo(() => {
    const s = Number(slots);
    const p = Number(poles);
    const gp = groupsPerPhase.trim() ? Number(groupsPerPhase) : undefined;
    const draftSpec: MotorSpec = {
      id: 'form-draft',
      brand: brand || 'Rascunho',
      model: model || 'Rascunho',
      frame: frame || '90S',
      powerCv: Number(powerCv.replace(',', '.')) || 1,
      poles: Number.isFinite(p) ? p : 0,
      rpm: Number(rpm) || 1750,
      frequencyHz,
      phaseType,
      voltage: voltage || '220/380V',
      slots: Number.isFinite(s) ? s : 0,
      windingType: windingType.trim() || undefined,
      pitch: pitch.trim(),
      turnsPerCoil: turnsPerCoil.trim() || '1',
      wireAwg: wireAwg.trim() || '1x20 AWG',
      groupsPerPhase: gp !== undefined && Number.isFinite(gp) && gp > 0 ? gp : undefined,
      internalConnection: internalConnection.trim() || undefined,
      leadsCount,
      auxPitch: auxPitch.trim() || undefined,
      notes: notes.trim() || undefined,
      source: 'local',
    };
    return validateWinding(draftSpec);
  }, [
    phaseType,
    slots,
    poles,
    windingType,
    pitch,
    auxPitch,
    groupsPerPhase,
    internalConnection,
    leadsCount,
    notes,
  ]);

  const isInvalidWinding = liveValidation.status === 'invalid';

  useEffect(() => {
    if (!isInvalidWinding) {
      setAllowInvalidLocalSave(false);
    }
  }, [isInvalidWinding]);

  if (!open) return null;

  const buildPayload = (): Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'> | null => {
    const cv = Number(powerCv.replace(',', '.'));
    const p = Number(poles);
    const r = Number(rpm);
    const s = Number(slots);

    if (!brand.trim() || !model.trim() || !frame.trim()) {
      setError('Preencha Fabricante, Modelo e Carcaça.');
      return null;
    }
    if (!cv || cv <= 0 || !p || p < 2 || !r || r < 100 || !s || s < 6) {
      setError('Verifique os valores numéricos de CV, Polos, RPM e Ranhuras.');
      return null;
    }
    if (!pitch.trim() || !turnsPerCoil.trim() || !wireAwg.trim()) {
      setError('Informe Passo, Espiras e Bitola do Fio para gerar a ficha técnica.');
      return null;
    }

    return {
      brand: brand.trim(),
      model: model.trim(),
      frame: frame.trim(),
      powerCv: cv,
      powerKw: powerKw ? Number(powerKw.replace(',', '.')) : undefined,
      poles: p,
      rpm: r,
      frequencyHz,
      phaseType,
      voltage: voltage.trim() || '220/380V',
      currentA: currentA.trim() || undefined,
      slots: s,
      coreLengthMm: coreLengthMm ? Number(coreLengthMm.replace(',', '.')) : undefined,
      boreDiameterMm: boreDiameterMm ? Number(boreDiameterMm.replace(',', '.')) : undefined,
      windingType: windingType.trim() || undefined,
      pitch: pitch.trim(),
      turnsPerCoil: turnsPerCoil.trim(),
      wireAwg: wireAwg.trim(),
      wireMm: wireMm.trim() || undefined,
      groupsPerPhase: groupsPerPhase ? Number(groupsPerPhase) : undefined,
      coilsPerGroup: coilsPerGroup ? Number(coilsPerGroup) : undefined,
      internalConnection: internalConnection.trim() || undefined,
      leadsCount,
      insulationClass: insulationClass.trim() || 'F',
      copperWeightKg: copperWeightKg ? Number(copperWeightKg.replace(',', '.')) : undefined,
      auxPitch: auxPitch.trim() || undefined,
      auxTurns: auxTurns.trim() || undefined,
      auxWireAwg: auxWireAwg.trim() || undefined,
      capacitorSpec: capacitorSpec.trim() || undefined,
      notes: notes.trim() || undefined,
      personalNotes: personalNotes.trim() ? personalNotes.trim().slice(0, 2000) : undefined,
      customerName: customerName.trim() ? customerName.trim().slice(0, 100) : undefined,
      workOrderNumber: workOrderNumber.trim() ? workOrderNumber.trim().slice(0, 60) : undefined,
      rewoundDate: rewoundDate.trim() ? rewoundDate.trim().slice(0, 30) : undefined,
      workshopStatus,
      wireUsedNote: wireUsedNote.trim() ? wireUsedNote.trim().slice(0, 120) : undefined,
      materialsUsedNote: materialsUsedNote.trim() ? materialsUsedNote.trim().slice(0, 500) : undefined,
    };
  };

  const handleSaveLocal = async () => {
    setError(null);
    if (isInvalidWinding && !allowInvalidLocalSave) {
      setError(
        'Marque a confirmação explícita de inconsistência de bobinagem para salvar este rascunho no seu caderno local.'
      );
      return;
    }
    const payload = buildPayload();
    if (!payload) return;
    setSubmitting('local');
    try {
      await onSaveLocalOnly(payload, isEditingLocal ? initialMotor?.id : undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar localmente.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleSaveAndSubmit = async () => {
    setError(null);
    if (isInvalidWinding) {
      setError(
        'Corrija os erros eletromagnéticos apontados antes de enviar para o banco global validado.'
      );
      return;
    }
    const payload = buildPayload();
    if (!payload) return;
    setSubmitting('submit');
    try {
      if (!isSignedIn) {
        await onRequestSignIn();
      }
      await onSaveAndSubmit(payload, isEditingLocal ? initialMotor?.id : undefined);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao enviar para avaliação. O registro foi mantido localmente.'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleGenerateTechnicalSpec = () => {
    setError(null);
    setCalcFeedback(null);

    const updatedLabels: string[] = [];
    const cvNum = Number(powerCv.replace(',', '.'));
    const validCv = Number.isFinite(cvNum) && cvNum > 0 ? cvNum : null;

    const existingKwNum = Number(powerKw.replace(',', '.'));
    let nextKwNum = Number.isFinite(existingKwNum) && existingKwNum > 0 ? existingKwNum : null;
    if (!powerKw.trim() && validCv !== null) {
      nextKwNum = Number((validCv * 0.7355).toFixed(2));
      setPowerKw(String(nextKwNum));
      updatedLabels.push('Potência (kW)');
    }

    const polesNum = Math.round(Number(poles));
    const validPoles =
      Number.isFinite(polesNum) && polesNum >= 2 && polesNum <= 24 && polesNum % 2 === 0
        ? polesNum
        : null;

    const existingRpmNum = Math.round(Number(rpm));
    let nextRpmNum =
      Number.isFinite(existingRpmNum) && existingRpmNum >= 100 ? existingRpmNum : null;
    if (!rpm.trim() && validPoles !== null) {
      const estRpm = estimateInductionRpm(validPoles, frequencyHz);
      if (estRpm !== null) {
        nextRpmNum = estRpm;
        setRpm(String(estRpm));
        updatedLabels.push('RPM nominal');
      }
    }

    const slotsNum = Math.round(Number(slots));
    const validSlots =
      Number.isFinite(slotsNum) && slotsNum >= 6 && slotsNum <= 144 ? slotsNum : null;
    const layer = detectLayerFromWindingType(windingType);

    let nextCurrentA = currentA.trim();
    if (!nextCurrentA && validCv !== null && voltage.trim()) {
      const draftForCurrent: MotorSpec = {
        id: 'calc-draft',
        brand: brand.trim() || 'Motor',
        model: model.trim() || 'Padrão',
        frame: frame.trim() || '90S',
        powerCv: validCv,
        powerKw: nextKwNum ?? undefined,
        poles: validPoles ?? 4,
        rpm: nextRpmNum ?? estimateInductionRpm(validPoles ?? 4, frequencyHz) ?? 1740,
        frequencyHz,
        phaseType,
        voltage: voltage.trim(),
        slots: validSlots ?? 36,
        pitch: pitch.trim() || '',
        turnsPerCoil: turnsPerCoil.trim() || '',
        wireAwg: wireAwg.trim() || '',
        leadsCount,
        capacitorSpec: capacitorSpec.trim() || undefined,
        source: 'local',
      };
      const pairs = extractVoltageCurrentPairs(draftForCurrent);
      if (pairs.length > 0) {
        nextCurrentA = `${pairs.map((p) => p.currentA.toFixed(2)).join(' / ')} A`;
        setCurrentA(nextCurrentA);
        updatedLabels.push('Corrente nominal (A)');
      }
    }

    let nextWireMm = wireMm.trim();
    if (wireAwg.trim() && !nextWireMm) {
      const parsedWire = parseWireDiameterAndStrands(wireAwg.trim());
      const parsedArea = parseMotorWireAreaMm2(wireAwg.trim());
      if (parsedWire && !parsedWire.isEquivalentMixed) {
        const diaStr =
          parsedWire.strands > 1
            ? `${parsedWire.strands}x ${parsedWire.diameterMm.toFixed(3)} mm`
            : `${parsedWire.diameterMm.toFixed(3)} mm`;
        nextWireMm = parsedArea
          ? `${diaStr} (${parsedArea.totalMm2.toFixed(2)} mm²)`
          : diaStr;
        setWireMm(nextWireMm);
        updatedLabels.push('Bitola em mm / mm²');
      } else if (parsedArea) {
        const eqDia = Math.sqrt((4 * parsedArea.totalMm2) / Math.PI);
        nextWireMm = `Ø eq. ${eqDia.toFixed(3)} mm (${parsedArea.totalMm2.toFixed(2)} mm²)`;
        setWireMm(nextWireMm);
        updatedLabels.push('Bitola em mm / mm²');
      }
    }

    let nextGroupsPerPhase = groupsPerPhase.trim() ? Math.round(Number(groupsPerPhase)) : null;
    let nextCoilsPerGroup = coilsPerGroup.trim() ? Math.round(Number(coilsPerGroup)) : null;
    if (validSlots !== null && validPoles !== null) {
      const calc = calculateCoilsPerGroup(validSlots, validPoles, phaseType, layer);
      const plan = pitch.trim()
        ? buildWindingPlan({
            id: 'calc-draft',
            brand: brand.trim() || 'Motor',
            model: model.trim() || 'Padrão',
            frame: frame.trim() || '90S',
            powerCv: validCv ?? 1,
            poles: validPoles,
            rpm: nextRpmNum ?? 1740,
            frequencyHz,
            phaseType,
            voltage: voltage.trim() || '220/380V',
            slots: validSlots,
            windingType: windingType.trim() || undefined,
            pitch: pitch.trim(),
            turnsPerCoil: turnsPerCoil.trim() || '1',
            wireAwg: wireAwg.trim() || '1x20 AWG',
            groupsPerPhase: nextGroupsPerPhase && nextGroupsPerPhase > 0 ? nextGroupsPerPhase : undefined,
            internalConnection: internalConnection.trim() || undefined,
            leadsCount,
            auxPitch: auxPitch.trim() || undefined,
            notes: notes.trim() || undefined,
            source: 'local',
          })
        : null;

      const uCoils =
        plan?.validation.status === 'valid'
          ? plan.coils.filter((c) => c.phase === 'U')
          : [];
      const planGroups = new Set(uCoils.map((c) => c.groupIdx)).size;

      if (!groupsPerPhase.trim()) {
        const suggestedGroups = planGroups > 0 ? planGroups : calc?.groupsPerPhaseNormal ?? null;
        if (suggestedGroups && suggestedGroups > 0) {
          nextGroupsPerPhase = suggestedGroups;
          setGroupsPerPhase(String(suggestedGroups));
          updatedLabels.push('Grupos/fase');
        }
      }

      if (!coilsPerGroup.trim()) {
        const planCoils =
          planGroups > 0 ? Math.max(1, Math.round(uCoils.length / planGroups)) : 0;
        const suggestedCoils =
          planCoils > 0
            ? planCoils
            : calc
            ? Math.max(1, Math.round(calc.coilsPerGroupSuggested))
            : null;
        if (suggestedCoils && suggestedCoils > 0) {
          nextCoilsPerGroup = suggestedCoils;
          setCoilsPerGroup(String(suggestedCoils));
          updatedLabels.push('Bobinas/grupo');
        }
      }
    }

    const coreLenNum = Number(coreLengthMm.replace(',', '.'));
    const boreDiaNum = Number(boreDiameterMm.replace(',', '.'));
    let nextCopperWeightKg = copperWeightKg.trim()
      ? Number(copperWeightKg.replace(',', '.'))
      : null;

    if (
      !copperWeightKg.trim() &&
      validSlots !== null &&
      pitch.trim() &&
      turnsPerCoil.trim() &&
      wireAwg.trim()
    ) {
      const wireSpec = parseWireDiameterAndStrands(wireAwg.trim(), nextWireMm || undefined);
      const avgTurns = parseAverageTurnsPerCoil(turnsPerCoil.trim());
      if (wireSpec && avgTurns > 0) {
        const draftForCopper: MotorSpec = {
          id: 'calc-draft',
          brand: brand.trim() || 'Motor',
          model: model.trim() || 'Padrão',
          frame: frame.trim() || '90S',
          powerCv: validCv ?? 1,
          poles: validPoles ?? 4,
          rpm: nextRpmNum ?? 1740,
          frequencyHz,
          phaseType,
          voltage: voltage.trim() || '220/380V',
          slots: validSlots,
          coreLengthMm: Number.isFinite(coreLenNum) && coreLenNum > 0 ? coreLenNum : undefined,
          boreDiameterMm: Number.isFinite(boreDiaNum) && boreDiaNum > 0 ? boreDiaNum : undefined,
          windingType: windingType.trim() || undefined,
          pitch: pitch.trim(),
          turnsPerCoil: turnsPerCoil.trim(),
          wireAwg: wireAwg.trim(),
          wireMm: nextWireMm || undefined,
          leadsCount,
          source: 'local',
        };
        const meanTurnMm = estimateMeanTurnLengthMm(draftForCopper);
        const copperRes = calculateCopperWeight({
          diameterMm: wireSpec.diameterMm,
          strands: wireSpec.strands,
          turnsPerCoil: avgTurns,
          slots: validSlots,
          layer,
          meanTurnLengthMm: meanTurnMm,
        });
        if (copperRes && copperRes.copperWeightKg > 0) {
          nextCopperWeightKg = Number(copperRes.copperWeightKg.toFixed(2));
          setCopperWeightKg(nextCopperWeightKg.toFixed(2));
          updatedLabels.push('Peso de cobre (kg)');
        }
      }
    }

    if (validSlots !== null && validPoles !== null && pitch.trim()) {
      const jsonDraft: MotorSpec = {
        id: 'calc-draft',
        brand: brand.trim() || 'Rascunho',
        model: model.trim() || 'Rascunho',
        frame: frame.trim() || '—',
        powerCv: validCv ?? 1,
        powerKw: nextKwNum ?? undefined,
        poles: validPoles,
        rpm: nextRpmNum ?? estimateInductionRpm(validPoles, frequencyHz) ?? 1740,
        frequencyHz,
        phaseType,
        voltage: voltage.trim() || (phaseType === 'monofasico' ? '110/220V' : '220/380V'),
        currentA: nextCurrentA || undefined,
        slots: validSlots,
        coreLengthMm: Number.isFinite(coreLenNum) && coreLenNum > 0 ? coreLenNum : undefined,
        boreDiameterMm: Number.isFinite(boreDiaNum) && boreDiaNum > 0 ? boreDiaNum : undefined,
        windingType: windingType.trim() || undefined,
        pitch: pitch.trim(),
        turnsPerCoil: turnsPerCoil.trim() || '—',
        wireAwg: wireAwg.trim() || '—',
        wireMm: nextWireMm || undefined,
        groupsPerPhase: nextGroupsPerPhase && nextGroupsPerPhase > 0 ? nextGroupsPerPhase : undefined,
        coilsPerGroup: nextCoilsPerGroup && nextCoilsPerGroup > 0 ? nextCoilsPerGroup : undefined,
        internalConnection: internalConnection.trim() || undefined,
        leadsCount,
        insulationClass: insulationClass.trim() || 'F',
        copperWeightKg:
          nextCopperWeightKg !== null && Number.isFinite(nextCopperWeightKg) && nextCopperWeightKg > 0
            ? nextCopperWeightKg
            : undefined,
        auxPitch: auxPitch.trim() || undefined,
        auxTurns: auxTurns.trim() || undefined,
        auxWireAwg: auxWireAwg.trim() || undefined,
        capacitorSpec: capacitorSpec.trim() || undefined,
        notes: notes.trim() || undefined,
        source: 'local',
      };
      setGeneratedJsonSpec(buildMotorTechnicalJson(jsonDraft));
    }

    if (updatedLabels.length > 0) {
      setCalcFeedback(
        `Cálculo offline concluído instantaneamente: ${updatedLabels.join(', ')}. Campos internos não informados (ranhuras, passo, espiras e fio) permanecem sob controle manual.`
      );
    } else {
      setCalcFeedback(
        'Nenhum campo derivado vazio para calcular agora. Preencha os dados base da placa ou do estator (CV, polos, ranhuras, passo, espiras ou fio AWG) para recalcular offline.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-zinc-100">
              {isEditingLocal
                ? 'Editar Motor Local'
                : initialMotor
                ? 'Salvar Cópia na Oficina'
                : 'Cadastrar Equipamento Não Encontrado'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Salve na sua oficina offline e, se desejar, envie para avaliação no banco validado.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {prefillOcr && !initialMotor && (
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Pré-preenchido com os dados reais lidos da foto da placa (
                  {[
                    prefillOcr.brand && 'Fabricante',
                    prefillOcr.model && 'Modelo',
                    prefillOcr.frame && 'Carcaça',
                    prefillOcr.powerCv && 'CV',
                    prefillOcr.powerKw && 'kW',
                    prefillOcr.poles && 'Polos',
                    prefillOcr.rpm && 'RPM',
                    prefillOcr.phaseType && 'Fase',
                    prefillOcr.voltage && 'Tensão',
                    prefillOcr.currentA && 'Corrente',
                    prefillOcr.leadsCount && 'Pontas',
                    prefillOcr.insulationClass && 'Isolação',
                  ]
                    .filter(Boolean)
                    .join(', ') || 'nenhum campo legível'}
                  ).
                </p>
                <p className="text-amber-800 dark:text-amber-300/90 leading-relaxed">
                  Os campos de bobinagem interna (ranhuras, passo, espiras e fio) foram mantidos vazios de propósito para conferência física no estator e validação eletromagnética em tempo real antes de salvar.
                </p>
              </div>
            </div>
          )}

          {/* Local Offline Deterministic Calculation Bar */}
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-slate-900 dark:text-zinc-100 block">
                  Cálculo Técnico Determinístico (Instantâneo e Offline)
                </span>
                <span className="text-xs text-slate-500 dark:text-zinc-400 block">
                  Deriva kW, RPM, corrente nominal, diâmetro do fio, grupos/bobinas e peso de cobre a partir dos dados já informados — sem internet e sem inventar ranhuras, passo, espiras ou fio.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {generatedJsonSpec && (
                  <button
                    type="button"
                    onClick={() => setJsonPreviewOpen(true)}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Braces className="w-3.5 h-3.5" />
                    <span>Ver JSON Local</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGenerateTechnicalSpec}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Calcular Padrão Técnico</span>
                </button>
              </div>
            </div>
            {calcFeedback && (
              <div className="pt-2 border-t border-slate-200 dark:border-zinc-700 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>{calcFeedback}</span>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Section 1: Placa */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-bold text-slate-700 dark:text-zinc-200 pb-1 border-b border-slate-100 dark:border-zinc-800 w-full">
              1. Identificação da Placa
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <InputField label="Fabricante *" value={brand} onChange={setBrand} placeholder="Ex: WEG, Eberle" />
              <InputField label="Modelo / Série *" value={model} onChange={setModel} placeholder="Ex: W22 Plus" />
              <InputField label="Carcaça *" value={frame} onChange={setFrame} placeholder="Ex: 112M" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <InputField
                label="Potência (CV) *"
                value={powerCv}
                onChange={(val) => {
                  setPowerCv(val);
                  if (!initialMotor && !kwManuallyEdited) {
                    const cvNum = Number(val.replace(',', '.'));
                    if (Number.isFinite(cvNum) && cvNum > 0) {
                      setPowerKw((cvNum * 0.7355).toFixed(2));
                    }
                  }
                }}
                type="number"
                step="0.25"
              />
              <InputField
                label="Potência (kW)"
                value={powerKw}
                onChange={(val) => {
                  setKwManuallyEdited(true);
                  setPowerKw(val);
                }}
                type="number"
                step="0.05"
              />
              <InputField
                label="Polos *"
                value={poles}
                onChange={(val) => {
                  setPoles(val);
                  const pNum = Math.round(Number(val));
                  if (!initialMotor && Number.isFinite(pNum) && pNum >= 2 && pNum % 2 === 0) {
                    setGroupsPerPhase(String(pNum));
                    if (!rpmManuallyEdited) {
                      const est = estimateInductionRpm(pNum, frequencyHz);
                      if (est) setRpm(String(est));
                    }
                  }
                }}
                type="number"
              />
              <InputField
                label="RPM Nominal *"
                value={rpm}
                onChange={(val) => {
                  setRpmManuallyEdited(true);
                  setRpm(val);
                }}
                type="number"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">Fase *</label>
                <select
                  value={phaseType}
                  onChange={(e) => {
                    const val = e.target.value as PhaseType;
                    setPhaseType(val);
                    if (val === 'monofasico' && leadsCount > 6) setLeadsCount(4);
                  }}
                  className="w-full min-h-[42px] px-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="trifasico">Trifásico (3~)</option>
                  <option value="monofasico">Monofásico (1~)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">Frequência *</label>
                <select
                  value={frequencyHz}
                  onChange={(e) => {
                    const nextFreq = Number(e.target.value) as 50 | 60;
                    setFrequencyHz(nextFreq);
                    if (!initialMotor && !rpmManuallyEdited) {
                      const est = estimateInductionRpm(Math.round(Number(poles)), nextFreq);
                      if (est) setRpm(String(est));
                    }
                  }}
                  className="w-full min-h-[42px] px-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value={60}>60 Hz</option>
                  <option value={50}>50 Hz</option>
                </select>
              </div>
              <InputField label="Tensão *" value={voltage} onChange={setVoltage} placeholder="220/380V" />
              <InputField label="Corrente (A)" value={currentA} onChange={setCurrentA} placeholder="13.4 / 7.7 A" />
            </div>
          </fieldset>

          {/* Section 2: Estator & Bobinagem */}
          <fieldset className="space-y-3">
            <legend className="text-xs font-bold text-slate-700 dark:text-zinc-200 pb-1 border-b border-slate-100 dark:border-zinc-800 w-full">
              2. Núcleo e Dados de Rebobinamento
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <InputField label="Ranhuras *" value={slots} onChange={setSlots} type="number" />
              <InputField label="Pacote (mm)" value={coreLengthMm} onChange={setCoreLengthMm} type="number" />
              <InputField label="Diâmetro Int. (mm)" value={boreDiameterMm} onChange={setBoreDiameterMm} type="number" />
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">Pontas na Caixa *</label>
                <select
                  value={leadsCount}
                  onChange={(e) => setLeadsCount(Number(e.target.value) as MotorSpec['leadsCount'])}
                  className="w-full min-h-[42px] px-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value={3}>3 Pontas</option>
                  <option value={4}>4 Pontas</option>
                  <option value={6}>6 Pontas</option>
                  <option value={9}>9 Pontas</option>
                  <option value={12}>12 Pontas</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <InputField label="Passo Principal *" value={pitch} onChange={setPitch} placeholder="Ex: 1-8-10" />
              <InputField label="Espiras / Bobina *" value={turnsPerCoil} onChange={setTurnsPerCoil} placeholder="Ex: 34 ou 20/30" />
              <InputField label="Fio AWG *" value={wireAwg} onChange={setWireAwg} placeholder="Ex: 2x AWG 21" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <InputField label="Fio em mm" value={wireMm} onChange={setWireMm} placeholder="Ex: 2x 0.72 mm" />
              <InputField label="Grupos / Fase" value={groupsPerPhase} onChange={setGroupsPerPhase} type="number" />
              <InputField label="Bobinas / Grupo" value={coilsPerGroup} onChange={setCoilsPerGroup} type="number" />
              <InputField label="Peso Cobre (kg)" value={copperWeightKg} onChange={setCopperWeightKg} type="number" step="0.1" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <InputField label="Tipo de Enrolamento" value={windingType} onChange={setWindingType} placeholder="Imbricado / Concêntrico" />
              <InputField label="Ligação Interna" value={internalConnection} onChange={setInternalConnection} placeholder="Série / 2 Paralelos" />
              <InputField label="Classe Isolação" value={insulationClass} onChange={setInsulationClass} placeholder="F" />
            </div>

            {windingSuggestion && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="text-xs text-slate-600 dark:text-zinc-300 space-y-0.5">
                  <span className="font-semibold text-slate-900 dark:text-zinc-100 block">
                    Sugestão para {windingSuggestion.slots}R · {windingSuggestion.poles}P ({windingSuggestion.layer === 'dupla' ? 'Camada Dupla' : 'Camada Única'})
                  </span>
                  <span className="font-mono">
                    {windingSuggestion.coilsPerGroupLabel} · {windingSuggestion.groupsPerPhaseNormal} grupos/fase · Passo polar {windingSuggestion.diametralPitch}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGroupsPerPhase(String(windingSuggestion.groupsPerPhaseNormal));
                    setCoilsPerGroup(
                      String(Math.max(1, Math.round(windingSuggestion.coilsPerGroupSuggested)))
                    );
                  }}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Aplicar Grupos/Bobinas</span>
                </button>
              </div>
            )}
          </fieldset>

          {/* Section 3: Monofásico Auxiliar */}
          {phaseType === 'monofasico' && (
            <fieldset className="space-y-3 p-3.5 rounded-lg bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/50">
              <legend className="text-xs font-bold text-amber-900 dark:text-amber-300 px-1">
                3. Enrolamento Auxiliar e Capacitor (Monofásico)
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InputField label="Passo Auxiliar" value={auxPitch} onChange={setAuxPitch} placeholder="Ex: 1-6-8" />
                <InputField label="Espiras Auxiliar" value={auxTurns} onChange={setAuxTurns} placeholder="Ex: 40 / 65" />
                <InputField label="Fio Auxiliar (AWG)" value={auxWireAwg} onChange={setAuxWireAwg} placeholder="Ex: 1x AWG 23" />
                <InputField label="Capacitor / Centrífugo" value={capacitorSpec} onChange={setCapacitorSpec} placeholder="Ex: 189-227 µF 250V" />
              </div>
            </fieldset>
          )}

          {/* Real-Time Electromagnetic Validation Card */}
          <div
            className={`p-3.5 rounded-lg border text-xs space-y-2 ${
              liveValidation.status === 'valid' && liveValidation.warnings.length === 0
                ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                : liveValidation.status === 'valid'
                ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                : liveValidation.status === 'invalid'
                ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
                : 'bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-bold">
                {liveValidation.status === 'valid' && liveValidation.warnings.length === 0 && (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Bobinagem Eletromagneticamente Válida</span>
                  </>
                )}
                {liveValidation.status === 'valid' && liveValidation.warnings.length > 0 && (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Bobinagem Válida com Avisos ({liveValidation.warnings.length})</span>
                  </>
                )}
                {liveValidation.status === 'invalid' && (
                  <>
                    <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Inconsistência Eletromagnética Detectada ({liveValidation.errors.length})</span>
                  </>
                )}
                {liveValidation.status === 'unsupported' && (
                  <>
                    <Info className="w-4 h-4 text-slate-600 dark:text-zinc-400 shrink-0" />
                    <span>Topologia Especial / Fora do Escopo Automático</span>
                  </>
                )}
              </div>

              {liveValidation.status === 'valid' && (
                <div className="font-mono text-[11px] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{liveValidation.topologyLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>q={liveValidation.qValue}</span>
                  {liveValidation.windingFactorKw !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>kw={liveValidation.windingFactorKw.toFixed(3)}</span>
                    </>
                  )}
                  {liveValidation.phaseSeparationDeg !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {phaseType === 'monofasico'
                          ? `Quadratura ${liveValidation.phaseSeparationDeg.toFixed(1)}°`
                          : `Δφ=${liveValidation.phaseSeparationDeg.toFixed(1)}°`}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {liveValidation.status === 'valid' && liveValidation.warnings.length > 0 && (
              <ul className="space-y-1 pl-1">
                {liveValidation.warnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`} className="leading-relaxed">
                    <span className="font-mono font-semibold mr-1.5">[{w.code}]</span>
                    <span>{w.message}</span>
                  </li>
                ))}
              </ul>
            )}

            {liveValidation.status === 'invalid' && (
              <div className="space-y-2.5">
                <ul className="space-y-1.5 pl-1">
                  {liveValidation.errors.map((err, idx) => (
                    <li key={`${err.code}-${idx}`} className="leading-relaxed">
                      <span className="font-mono font-bold mr-1">[{err.code}]</span>
                      <span className="font-mono font-semibold mr-1">({err.parameter}):</span>
                      <span>{err.message}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 border-t border-rose-200/80 dark:border-rose-900/60 space-y-1.5">
                  <label className="flex items-start gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allowInvalidLocalSave}
                      onChange={(e) => setAllowInvalidLocalSave(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-rose-400 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <span className="font-semibold text-rose-950 dark:text-rose-100">
                      Salvar no meu caderno mesmo com inconsistência de bobinagem
                    </span>
                  </label>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 pl-6">
                    O envio para o banco global validado fica bloqueado até corrigir os parâmetros acima.
                  </p>
                </div>
              </div>
            )}

            {liveValidation.status === 'unsupported' && (
              <p className="leading-relaxed">
                {liveValidation.unsupportedReason ||
                  'Esta configuração especial (ex.: Dahlander ou velocidade dupla) não possui diagrama planificado automático, mas pode ser salva normalmente no caderno local e enviada para curadoria.'}
              </p>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                Observações Técnicas de Oficina (Calço, Verniz, Sentido)
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes da desmontagem, isolação de ranhura, ligação P-C ou P-P..."
                className="w-full p-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/40 focus:border-amber-600"
              />
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-zinc-700 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-zinc-100">
                  Histórico na Minha Oficina (Status, Cliente, Bitola e Materiais Usados)
                </label>
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                  {personalNotes.length}/2000
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <InputField
                  label="Cliente (Opcional)"
                  value={customerName}
                  onChange={setCustomerName}
                  placeholder="Ex: Fazenda Boa Vista"
                />
                <InputField
                  label="Nº OS (Opcional)"
                  value={workOrderNumber}
                  onChange={setWorkOrderNumber}
                  placeholder="Ex: 2026-0418"
                />
                <InputField
                  label="Data do Serviço"
                  value={rewoundDate}
                  onChange={setRewoundDate}
                  type="date"
                />
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                    Status na Oficina
                  </label>
                  <select
                    value={workshopStatus}
                    onChange={(e) => setWorkshopStatus(e.target.value as WorkshopStatus)}
                    className="w-full min-h-[42px] px-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="em_bancada">Em Andamento</option>
                    <option value="pronto">Em Teste / Pronto</option>
                    <option value="entregue">Finalizado</option>
                    <option value="garantia">Garantia</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <InputField
                  label="Bitola Realmente Usada (Estoque)"
                  value={wireUsedNote}
                  onChange={setWireUsedNote}
                  placeholder="Ex: 2x AWG 22 em paralelo"
                />
                <InputField
                  label="Materiais Usados (Isolação, Verniz, Rolamentos)"
                  value={materialsUsedNote}
                  onChange={setMaterialsUsedNote}
                  placeholder="Ex: Poliéster + Nomex · Rolamentos 6205-2RS"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">
                  Anotações Livres do Rebobinador
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={personalNotes}
                  onChange={(e) => setPersonalNotes(e.target.value)}
                  placeholder="Registre o estado real do motor (ex: pacote oxidado, tampa com folga no rolamento 6205, eixo empenado) ou dicas específicas de montagem para este equipamento..."
                  className="w-full p-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Visível apenas no seu histórico local em Minha Oficina (não é publicado no catálogo geral).
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/95 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={submitting !== null || (isInvalidWinding && !allowInvalidLocalSave)}
            onClick={handleSaveLocal}
            title={
              isInvalidWinding && !allowInvalidLocalSave
                ? 'Marque a confirmação de inconsistência acima para salvar localmente'
                : undefined
            }
            className="min-h-[42px] px-4 py-2 text-sm font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting === 'local' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <HardDrive className="w-4 h-4 text-slate-600 dark:text-zinc-300" />
            )}
            <span>Salvar Apenas Localmente</span>
          </button>

          <button
            type="button"
            disabled={submitting !== null || isInvalidWinding}
            onClick={handleSaveAndSubmit}
            title={
              isInvalidWinding
                ? 'Corrija os erros eletromagnéticos antes de enviar para validação global'
                : undefined
            }
            className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-amber-700 rounded-md hover:bg-amber-800 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting === 'submit' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>
              {isInvalidWinding
                ? 'Corrija Erros para Enviar à Validação'
                : isSignedIn
                ? 'Salvar Local e Enviar para Avaliação'
                : 'Entrar e Enviar para Avaliação'}
            </span>
          </button>
        </div>
      </div>

      <MotorTechnicalJsonModal
        open={jsonPreviewOpen}
        title={`${brand || 'Motor'} ${model || ''} — ${powerCv || ''} CV`}
        spec={generatedJsonSpec}
        onClose={() => setJsonPreviewOpen(false)}
      />
    </div>
  );
};

function InputField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  step,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  step?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1">{label}</label>
      <input
        type={type}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[42px] px-3 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
      />
    </div>
  );
}

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { SEED_VALIDATED_MOTORS } from '../data/seedMotors';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { localDb, type LocalMotorRecord, type PinnedDriveBook } from '../lib/localDb';
import type {
  BenchTestChecklist,
  MechanicalConditionStatus,
  MotorSpec,
  MotorSubmission,
  SearchFilters,
  SubmissionStatus,
  TestOverallStatus,
  WorkshopPhoto,
  WorkshopPhotoStage,
  WorkshopStatus,
  WorkshopStatusHistoryEntry,
} from '../types/motor';

export const LAST_BACKUP_STORAGE_KEY = 'bobinapro_last_backup_at_v1';

const VALID_WORKSHOP_STATUSES: ReadonlySet<WorkshopStatus> = new Set([
  'em_bancada',
  'pronto',
  'entregue',
  'garantia',
]);

function sanitizeStatusHistory(raw: unknown): WorkshopStatusHistoryEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries: WorkshopStatusHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const st = obj.status as WorkshopStatus;
    if (!VALID_WORKSHOP_STATUSES.has(st)) continue;
    const changedAt =
      typeof obj.changedAt === 'string' && obj.changedAt.trim()
        ? obj.changedAt.trim().slice(0, 40)
        : new Date().toISOString();
    const note =
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim().slice(0, 120)
        : undefined;
    entries.push({ status: st, changedAt, ...(note ? { note } : {}) });
    if (entries.length >= 16) break;
  }
  return entries.length > 0 ? entries : undefined;
}

function appendStatusHistoryIfChanged(
  existingHistory: WorkshopStatusHistoryEntry[] | undefined,
  previousStatus: WorkshopStatus | undefined,
  nextStatus: WorkshopStatus | undefined,
  nowIso: string,
  note?: string
): WorkshopStatusHistoryEntry[] {
  const effectiveNext: WorkshopStatus = nextStatus || previousStatus || 'em_bancada';
  const base = existingHistory ? [...existingHistory] : [];
  if (base.length === 0) {
    if (previousStatus && previousStatus !== effectiveNext) {
      base.push({ status: previousStatus, changedAt: nowIso });
    }
    base.push({
      status: effectiveNext,
      changedAt: nowIso,
      ...(note ? { note } : {}),
    });
    return base;
  }
  const lastEntry = base[base.length - 1];
  if (lastEntry.status !== effectiveNext) {
    base.push({
      status: effectiveNext,
      changedAt: nowIso,
      ...(note ? { note } : {}),
    });
  }
  return base.slice(-16);
}

function formatTimestamp(ts: unknown): string | undefined {
  if (!ts) return undefined;
  if (typeof ts === 'string') return ts;
  if (typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  return undefined;
}

export function slugifyId(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function isUserAdmin(): boolean {
  const user = auth.currentUser;
  return Boolean(
    user &&
      user.email === ADMIN_EMAIL &&
      user.emailVerified
  );
}

export function sanitizeBenchTestChecklist(raw: unknown): BenchTestChecklist | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const item = raw as Record<string, unknown>;
  const cleanStr = (val: unknown, maxLen: number): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
  };

  const overallRaw = item.overallStatus;
  const overallStatus: TestOverallStatus | undefined =
    overallRaw === 'aprovado' ||
    overallRaw === 'ressalvas' ||
    overallRaw === 'reprovado' ||
    overallRaw === 'pendente'
      ? overallRaw
      : undefined;

  const vibRaw = item.noLoadVibrationTemp;
  const noLoadVibrationTemp: MechanicalConditionStatus | undefined =
    vibRaw === 'normal' || vibRaw === 'atencao' || vibRaw === 'reprovado'
      ? vibRaw
      : undefined;

  const result: BenchTestChecklist = {};
  if (typeof item.coreCleanedAndTested === 'boolean') {
    result.coreCleanedAndTested = item.coreCleanedAndTested;
  }
  if (typeof item.slotInsulationVerified === 'boolean') {
    result.slotInsulationVerified = item.slotInsulationVerified;
  }
  if (typeof item.leadsAndJumpersVerified === 'boolean') {
    result.leadsAndJumpersVerified = item.leadsAndJumpersVerified;
  }
  if (typeof item.surgeTestApproved === 'boolean') {
    result.surgeTestApproved = item.surgeTestApproved;
  }
  if (typeof item.varnishAndBakeCompleted === 'boolean') {
    result.varnishAndBakeCompleted = item.varnishAndBakeCompleted;
  }
  if (typeof item.bearingsAndMechanicalOk === 'boolean') {
    result.bearingsAndMechanicalOk = item.bearingsAndMechanicalOk;
  }

  const meggerTestVoltageV = cleanStr(item.meggerTestVoltageV, 20);
  if (meggerTestVoltageV) result.meggerTestVoltageV = meggerTestVoltageV;

  const meggerPhaseToGroundMohm = cleanStr(item.meggerPhaseToGroundMohm, 30);
  if (meggerPhaseToGroundMohm) result.meggerPhaseToGroundMohm = meggerPhaseToGroundMohm;

  const meggerBetweenPhasesMohm = cleanStr(item.meggerBetweenPhasesMohm, 30);
  if (meggerBetweenPhasesMohm) result.meggerBetweenPhasesMohm = meggerBetweenPhasesMohm;

  const meggerTempC = cleanStr(item.meggerTempC, 20);
  if (meggerTempC) result.meggerTempC = meggerTempC;

  const ohmPhaseU = cleanStr(item.ohmPhaseU, 30);
  if (ohmPhaseU) result.ohmPhaseU = ohmPhaseU;

  const ohmPhaseV = cleanStr(item.ohmPhaseV, 30);
  if (ohmPhaseV) result.ohmPhaseV = ohmPhaseV;

  const ohmPhaseW = cleanStr(item.ohmPhaseW, 30);
  if (ohmPhaseW) result.ohmPhaseW = ohmPhaseW;

  const noLoadVoltageV = cleanStr(item.noLoadVoltageV, 30);
  if (noLoadVoltageV) result.noLoadVoltageV = noLoadVoltageV;

  const noLoadCurrentU = cleanStr(item.noLoadCurrentU, 30);
  if (noLoadCurrentU) result.noLoadCurrentU = noLoadCurrentU;

  const noLoadCurrentV = cleanStr(item.noLoadCurrentV, 30);
  if (noLoadCurrentV) result.noLoadCurrentV = noLoadCurrentV;

  const noLoadCurrentW = cleanStr(item.noLoadCurrentW, 30);
  if (noLoadCurrentW) result.noLoadCurrentW = noLoadCurrentW;

  const noLoadRpm = cleanStr(item.noLoadRpm, 30);
  if (noLoadRpm) result.noLoadRpm = noLoadRpm;

  const bearingTempC = cleanStr(item.bearingTempC, 20);
  if (bearingTempC) result.bearingTempC = bearingTempC;

  if (noLoadVibrationTemp) result.noLoadVibrationTemp = noLoadVibrationTemp;

  const technicianName = cleanStr(item.technicianName, 100);
  if (technicianName) result.technicianName = technicianName;

  const workOrderNumber = cleanStr(item.workOrderNumber, 60);
  if (workOrderNumber) result.workOrderNumber = workOrderNumber;

  if (overallStatus) result.overallStatus = overallStatus;

  const observations = cleanStr(item.observations, 1000);
  if (observations) result.observations = observations;

  const quoteTotalBrl = cleanStr(item.quoteTotalBrl, 40);
  if (quoteTotalBrl) result.quoteTotalBrl = quoteTotalBrl;

  const warrantyDays = cleanStr(item.warrantyDays, 20);
  if (warrantyDays) result.warrantyDays = warrantyDays;

  const quoteSummaryNote = cleanStr(item.quoteSummaryNote, 1000);
  if (quoteSummaryNote) result.quoteSummaryNote = quoteSummaryNote;

  const testedAt = cleanStr(item.testedAt, 64);
  if (testedAt) result.testedAt = testedAt;

  return Object.keys(result).length > 0 ? result : undefined;
}

function sanitizeMotorForFirestore(
  motor: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
  includePersonalNotes = false
) {
  const payload: Record<string, unknown> = {
    brand: motor.brand.trim().slice(0, 80),
    model: motor.model.trim().slice(0, 100),
    frame: motor.frame.trim().slice(0, 40),
    powerCv: Number(motor.powerCv),
    poles: Math.round(Number(motor.poles)),
    rpm: Math.round(Number(motor.rpm)),
    frequencyHz: motor.frequencyHz === 50 ? 50 : 60,
    phaseType: motor.phaseType,
    voltage: motor.voltage.trim().slice(0, 60),
    slots: Math.round(Number(motor.slots)),
    pitch: motor.pitch.trim().slice(0, 60),
    turnsPerCoil: motor.turnsPerCoil.trim().slice(0, 60),
    wireAwg: motor.wireAwg.trim().slice(0, 60),
    leadsCount: motor.leadsCount,
  };

  if (motor.powerKw !== undefined && !Number.isNaN(motor.powerKw) && motor.powerKw > 0) {
    payload.powerKw = Number(motor.powerKw);
  }
  if (motor.currentA?.trim()) payload.currentA = motor.currentA.trim().slice(0, 60);
  if (motor.coreLengthMm !== undefined && !Number.isNaN(motor.coreLengthMm) && motor.coreLengthMm > 0) {
    payload.coreLengthMm = Number(motor.coreLengthMm);
  }
  if (motor.boreDiameterMm !== undefined && !Number.isNaN(motor.boreDiameterMm) && motor.boreDiameterMm > 0) {
    payload.boreDiameterMm = Number(motor.boreDiameterMm);
  }
  if (motor.windingType?.trim()) payload.windingType = motor.windingType.trim().slice(0, 80);
  if (motor.wireMm?.trim()) payload.wireMm = motor.wireMm.trim().slice(0, 60);
  if (motor.groupsPerPhase && motor.groupsPerPhase > 0) {
    payload.groupsPerPhase = Math.round(Number(motor.groupsPerPhase));
  }
  if (motor.coilsPerGroup && motor.coilsPerGroup > 0) {
    payload.coilsPerGroup = Math.round(Number(motor.coilsPerGroup));
  }
  if (motor.internalConnection?.trim()) {
    payload.internalConnection = motor.internalConnection.trim().slice(0, 60);
  }
  if (motor.insulationClass?.trim()) {
    payload.insulationClass = motor.insulationClass.trim().slice(0, 20);
  }
  if (motor.copperWeightKg !== undefined && !Number.isNaN(motor.copperWeightKg) && motor.copperWeightKg > 0) {
    payload.copperWeightKg = Number(motor.copperWeightKg);
  }
  if (motor.auxPitch?.trim()) payload.auxPitch = motor.auxPitch.trim().slice(0, 60);
  if (motor.auxTurns?.trim()) payload.auxTurns = motor.auxTurns.trim().slice(0, 60);
  if (motor.auxWireAwg?.trim()) payload.auxWireAwg = motor.auxWireAwg.trim().slice(0, 60);
  if (motor.capacitorSpec?.trim()) payload.capacitorSpec = motor.capacitorSpec.trim().slice(0, 80);
  if (motor.notes?.trim()) payload.notes = motor.notes.trim().slice(0, 1000);
  if (includePersonalNotes) {
    if (motor.personalNotes?.trim()) {
      payload.personalNotes = motor.personalNotes.trim().slice(0, 2000);
    }
    const cleanChecklist = sanitizeBenchTestChecklist(motor.benchTestChecklist);
    if (cleanChecklist) {
      payload.benchTestChecklist = cleanChecklist;
    }
  }

  return payload;
}

export async function loadValidatedMotors(): Promise<MotorSpec[]> {
  // Start with built-in catalog + cached Dexie records, then merge live Firestore validated_motors
  const merged = new Map<string, MotorSpec>();
  for (const m of SEED_VALIDATED_MOTORS) {
    merged.set(m.id, m);
  }

  try {
    const cached = await localDb.cachedValidatedMotors.toArray();
    for (const c of cached) {
      merged.set(c.id, { ...c, source: 'validated' });
    }
  } catch {
    // IndexedDB fallback handled gracefully
  }

  try {
    const path = 'validated_motors';
    const q = query(collection(db, path), where('status', '==', 'validated'));
    const snap = await getDocs(q);
    const cloudList: MotorSpec[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const item: MotorSpec = {
        id: d.id,
        brand: String(data.brand ?? ''),
        model: String(data.model ?? ''),
        frame: String(data.frame ?? ''),
        powerCv: Number(data.powerCv ?? 0),
        powerKw: data.powerKw !== undefined ? Number(data.powerKw) : undefined,
        poles: Number(data.poles ?? 4),
        rpm: Number(data.rpm ?? 1750),
        frequencyHz: data.frequencyHz === 50 ? 50 : 60,
        phaseType: data.phaseType === 'monofasico' ? 'monofasico' : 'trifasico',
        voltage: String(data.voltage ?? ''),
        currentA: data.currentA ? String(data.currentA) : undefined,
        slots: Number(data.slots ?? 36),
        coreLengthMm: data.coreLengthMm !== undefined ? Number(data.coreLengthMm) : undefined,
        boreDiameterMm: data.boreDiameterMm !== undefined ? Number(data.boreDiameterMm) : undefined,
        windingType: data.windingType ? String(data.windingType) : undefined,
        pitch: String(data.pitch ?? ''),
        turnsPerCoil: String(data.turnsPerCoil ?? ''),
        wireAwg: String(data.wireAwg ?? ''),
        wireMm: data.wireMm ? String(data.wireMm) : undefined,
        groupsPerPhase: data.groupsPerPhase !== undefined ? Number(data.groupsPerPhase) : undefined,
        coilsPerGroup: data.coilsPerGroup !== undefined ? Number(data.coilsPerGroup) : undefined,
        internalConnection: data.internalConnection ? String(data.internalConnection) : undefined,
        leadsCount: ([3, 4, 6, 9, 12].includes(Number(data.leadsCount))
          ? Number(data.leadsCount)
          : 6) as MotorSpec['leadsCount'],
        insulationClass: data.insulationClass ? String(data.insulationClass) : undefined,
        copperWeightKg: data.copperWeightKg !== undefined ? Number(data.copperWeightKg) : undefined,
        auxPitch: data.auxPitch ? String(data.auxPitch) : undefined,
        auxTurns: data.auxTurns ? String(data.auxTurns) : undefined,
        auxWireAwg: data.auxWireAwg ? String(data.auxWireAwg) : undefined,
        capacitorSpec: data.capacitorSpec ? String(data.capacitorSpec) : undefined,
        notes: data.notes ? String(data.notes) : undefined,
        source: 'validated',
        createdAt: formatTimestamp(data.createdAt),
        updatedAt: formatTimestamp(data.updatedAt),
      };
      merged.set(item.id, item);
      cloudList.push(item);
    });

    if (cloudList.length > 0) {
      await localDb.cachedValidatedMotors.bulkPut(cloudList);
    }
  } catch (err) {
    // Offline or network error keeps local/seed motors available without blocking
    console.warn('Carregamento online de validated_motors indisponível, usando cache local:', err);
  }

  return Array.from(merged.values());
}

export async function seedValidatedCatalogToFirestore(): Promise<number> {
  if (!isUserAdmin()) {
    throw new Error('Apenas administradores verificados podem sincronizar o catálogo base.');
  }
  const path = 'validated_motors';
  try {
    const chunkSize = 400;
    for (let i = 0; i < SEED_VALIDATED_MOTORS.length; i += chunkSize) {
      const slice = SEED_VALIDATED_MOTORS.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const m of slice) {
        const ref = doc(db, path, m.id);
        batch.set(
          ref,
          {
            ...sanitizeMotorForFirestore(m),
            status: 'validated',
            approvedBy: auth.currentUser!.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
      }
      await batch.commit();
    }
    await localDb.cachedValidatedMotors.bulkPut(SEED_VALIDATED_MOTORS);
    return SEED_VALIDATED_MOTORS.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadLocalMotors(): Promise<LocalMotorRecord[]> {
  const localRecords = await localDb.localMotors.orderBy('updatedAt').reverse().toArray();
  const user = auth.currentUser;
  if (!user) return localRecords;

  const cloudPath = `users/${user.uid}/local_motors`;
  try {
    const q = query(
      collection(db, cloudPath),
      where('ownerId', '==', user.uid)
    );
    const snap = await getDocs(q);
    const byId = new Map<string, LocalMotorRecord>();
    for (const r of localRecords) byId.set(r.id, r);
    snap.forEach((d) => {
      const data = d.data();
      const cloudRecord: LocalMotorRecord = {
        id: d.id,
        brand: String(data.brand ?? ''),
        model: String(data.model ?? ''),
        frame: String(data.frame ?? ''),
        powerCv: Number(data.powerCv ?? 0),
        powerKw: data.powerKw !== undefined ? Number(data.powerKw) : undefined,
        poles: Number(data.poles ?? 4),
        rpm: Number(data.rpm ?? 1750),
        frequencyHz: data.frequencyHz === 50 ? 50 : 60,
        phaseType: data.phaseType === 'monofasico' ? 'monofasico' : 'trifasico',
        voltage: String(data.voltage ?? ''),
        currentA: data.currentA ? String(data.currentA) : undefined,
        slots: Number(data.slots ?? 36),
        coreLengthMm: data.coreLengthMm !== undefined ? Number(data.coreLengthMm) : undefined,
        boreDiameterMm: data.boreDiameterMm !== undefined ? Number(data.boreDiameterMm) : undefined,
        windingType: data.windingType ? String(data.windingType) : undefined,
        pitch: String(data.pitch ?? ''),
        turnsPerCoil: String(data.turnsPerCoil ?? ''),
        wireAwg: String(data.wireAwg ?? ''),
        wireMm: data.wireMm ? String(data.wireMm) : undefined,
        groupsPerPhase: data.groupsPerPhase !== undefined ? Number(data.groupsPerPhase) : undefined,
        coilsPerGroup: data.coilsPerGroup !== undefined ? Number(data.coilsPerGroup) : undefined,
        internalConnection: data.internalConnection ? String(data.internalConnection) : undefined,
        leadsCount: ([3, 4, 6, 9, 12].includes(Number(data.leadsCount))
          ? Number(data.leadsCount)
          : 6) as MotorSpec['leadsCount'],
        insulationClass: data.insulationClass ? String(data.insulationClass) : undefined,
        copperWeightKg: data.copperWeightKg !== undefined ? Number(data.copperWeightKg) : undefined,
        auxPitch: data.auxPitch ? String(data.auxPitch) : undefined,
        auxTurns: data.auxTurns ? String(data.auxTurns) : undefined,
        auxWireAwg: data.auxWireAwg ? String(data.auxWireAwg) : undefined,
        capacitorSpec: data.capacitorSpec ? String(data.capacitorSpec) : undefined,
        notes: data.notes ? String(data.notes) : undefined,
        personalNotes: data.personalNotes ? String(data.personalNotes) : undefined,
        benchTestChecklist: sanitizeBenchTestChecklist(data.benchTestChecklist),
        source: 'local',
        syncedToCloud: true,
        createdAt: formatTimestamp(data.createdAt),
        updatedAt: formatTimestamp(data.updatedAt),
      };
      const existingLocal = byId.get(cloudRecord.id);
      if (
        !existingLocal ||
        existingLocal.syncedToCloud !== false ||
        (cloudRecord.updatedAt || '') > (existingLocal.updatedAt || '')
      ) {
        byId.set(cloudRecord.id, {
          ...cloudRecord,
          // Preserve offline-only workshop history fields from local IndexedDB
          customerName: existingLocal?.customerName,
          workOrderNumber: existingLocal?.workOrderNumber,
          rewoundDate: existingLocal?.rewoundDate,
          wireUsedNote: existingLocal?.wireUsedNote,
          materialsUsedNote: existingLocal?.materialsUsedNote,
          workshopStatus: existingLocal?.workshopStatus,
          workshopPhotos: existingLocal?.workshopPhotos,
        });
      }
    });
    return Array.from(byId.values()).sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
  } catch (err) {
    console.warn('Falha ao sincronizar motores locais da nuvem:', err);
    return localRecords;
  }
}

function inferPhotoStage(label: string, rawStage: unknown): WorkshopPhotoStage {
  if (rawStage === 'antes' || rawStage === 'durante' || rawStage === 'depois') {
    return rawStage;
  }
  const lower = label.toLowerCase();
  if (lower.includes('depois') || lower.includes('pronto') || lower.includes('envernizado')) {
    return 'depois';
  }
  if (lower.includes('durante') || lower.includes('ranhura') || lower.includes('bobina')) {
    return 'durante';
  }
  return 'antes';
}

function sanitizeWorkshopPhotos(raw: unknown): WorkshopPhoto[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: WorkshopPhoto[] = [];
  for (const item of raw.slice(0, 9)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `ph-${Date.now().toString(36)}-${cleaned.length}`;
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 80) : 'Foto de bancada';
    const stage = inferPhotoStage(label, obj.stage);
    const dataUrl = typeof obj.dataUrl === 'string' && obj.dataUrl.startsWith('data:image/') ? obj.dataUrl : '';
    const createdAt = typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.trim().slice(0, 64) : new Date().toISOString();
    if (dataUrl && dataUrl.length <= 1_500_000) {
      cleaned.push({ id, label, stage, dataUrl, createdAt });
    }
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export async function saveLocalMotor(
  input: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<LocalMotorRecord> {
  const nowIso = new Date().toISOString();
  const id =
    existingId ||
    `local-${slugifyId(`${input.brand}-${input.powerCv}cv-${input.poles}p-${input.frame}`)}-${Date.now().toString(36)}`;

  const existingLocal = existingId ? await localDb.localMotors.get(existingId) : undefined;
  const trimmedPersonalNotes = input.personalNotes?.trim()
    ? input.personalNotes.trim().slice(0, 2000)
    : undefined;
  const sanitizedChecklist = sanitizeBenchTestChecklist(
    input.benchTestChecklist ?? existingLocal?.benchTestChecklist
  );
  const sanitizedPhotos = sanitizeWorkshopPhotos(
    input.workshopPhotos !== undefined ? input.workshopPhotos : existingLocal?.workshopPhotos
  );
  const workshopStatusRaw = input.workshopStatus ?? existingLocal?.workshopStatus;
  const cleanWorkshopStatus: WorkshopStatus | undefined =
    workshopStatusRaw === 'em_bancada' ||
    workshopStatusRaw === 'pronto' ||
    workshopStatusRaw === 'entregue' ||
    workshopStatusRaw === 'garantia'
      ? workshopStatusRaw
      : undefined;

  const record: LocalMotorRecord = {
    ...input,
    personalNotes: trimmedPersonalNotes,
    customerName: (input.customerName ?? existingLocal?.customerName)?.trim().slice(0, 100) || undefined,
    workOrderNumber: (input.workOrderNumber ?? existingLocal?.workOrderNumber)?.trim().slice(0, 60) || undefined,
    rewoundDate: (input.rewoundDate ?? existingLocal?.rewoundDate)?.trim().slice(0, 40) || undefined,
    wireUsedNote: (input.wireUsedNote ?? existingLocal?.wireUsedNote)?.trim().slice(0, 140) || undefined,
    materialsUsedNote: (input.materialsUsedNote ?? existingLocal?.materialsUsedNote)?.trim().slice(0, 300) || undefined,
    workshopStatus: cleanWorkshopStatus,
    workshopPhotos: sanitizedPhotos,
    benchTestChecklist: sanitizedChecklist,
    id,
    source: 'local',
    createdAt: existingLocal?.createdAt || nowIso,
    updatedAt: nowIso,
    syncedToCloud: false,
    submissionId: existingLocal?.submissionId,
  };

  await localDb.localMotors.put(record);

  const user = auth.currentUser;
  if (user && user.emailVerified) {
    const cloudPath = `users/${user.uid}/local_motors`;
    const ref = doc(db, cloudPath, id);
    try {
      const payload = sanitizeMotorForFirestore(
        {
          ...input,
          personalNotes: trimmedPersonalNotes,
          benchTestChecklist: sanitizedChecklist,
        },
        true
      );
      if (existingId) {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            ...payload,
            personalNotes: trimmedPersonalNotes ?? deleteField(),
            benchTestChecklist: sanitizedChecklist ?? deleteField(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ownerId: user.uid,
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(ref, {
          ownerId: user.uid,
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      record.syncedToCloud = true;
      await localDb.localMotors.put(record);
    } catch (err) {
      // Offline or rules error shouldn't block local workshop saving
      console.warn('Salvo offline no dispositivo; sync em nuvem pendente:', err);
    }
  }

  return record;
}

export async function updateLocalMotorPersonalNotes(
  motor: MotorSpec,
  personalNotes: string
): Promise<LocalMotorRecord> {
  const { id, source, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = motor;
  const targetId = source === 'local' ? id : undefined;
  return saveLocalMotor(
    {
      ...rest,
      personalNotes: personalNotes.trim() ? personalNotes.trim().slice(0, 2000) : undefined,
    },
    targetId
  );
}

export async function updateLocalMotorWorkshopLog(
  motor: MotorSpec,
  patch: Partial<
    Pick<
      MotorSpec,
      | 'brand'
      | 'model'
      | 'frame'
      | 'powerCv'
      | 'poles'
      | 'rpm'
      | 'voltage'
      | 'currentA'
      | 'coreLengthMm'
      | 'boreDiameterMm'
      | 'initialDiagnosis'
      | 'personalNotes'
      | 'customerName'
      | 'workOrderNumber'
      | 'rewoundDate'
      | 'wireUsedNote'
      | 'materialsUsedNote'
      | 'workshopStatus'
      | 'workshopPhotos'
      | 'copperWeightKg'
      | 'benchTestChecklist'
    >
  >
): Promise<LocalMotorRecord> {
  const { id, source, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = motor;
  const targetId = source === 'local' ? id : undefined;
  return saveLocalMotor(
    {
      ...rest,
      ...patch,
    },
    targetId
  );
}

export async function duplicateMotorForNewService(
  motor: MotorSpec
): Promise<LocalMotorRecord> {
  const {
    id: _id,
    source: _source,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    workOrderNumber: _os,
    customerName: _customer,
    workshopPhotos: _photos,
    benchTestChecklist: _checklist,
    ...rest
  } = motor;
  const today = new Date().toISOString().slice(0, 10);
  return saveLocalMotor({
    ...rest,
    rewoundDate: today,
    workshopStatus: 'em_bancada',
  });
}

export function buildSingleMotorExportPayload(motor: MotorSpec): WorkshopBackupPayload {
  const nowIso = new Date().toISOString();
  const record: LocalMotorRecord = {
    ...motor,
    source: 'local',
    createdAt: motor.createdAt || nowIso,
    updatedAt: motor.updatedAt || nowIso,
  };
  return {
    version: 1,
    app: 'BobinaPro',
    exportedAt: nowIso,
    localMotors: [record],
    referenceBooks: [],
  };
}

export function buildMotorShareSummaryText(motor: MotorSpec): string {
  const statusLabel =
    motor.workshopStatus === 'entregue'
      ? 'Finalizado / Entregue'
      : motor.workshopStatus === 'garantia'
      ? 'Em Garantia'
      : motor.workshopStatus === 'pronto'
      ? 'Em Teste / Pronto'
      : 'Em Andamento';

  const lines: string[] = [
    `*BobinaPro — Registro de Oficina*`,
    `*Motor:* ${motor.brand} ${motor.model} — ${motor.powerCv} CV (${motor.poles} Polos / ${motor.rpm} RPM)`,
    `*Carcaça:* ${motor.frame} | *Fase:* ${motor.phaseType === 'trifasico' ? 'Trifásico (3~)' : 'Monofásico (1~)'} | *Tensão:* ${motor.voltage} (${motor.frequencyHz} Hz)`,
    `*Status:* ${statusLabel}`,
  ];

  if (motor.workOrderNumber || motor.customerName || motor.rewoundDate) {
    const metaParts: string[] = [];
    if (motor.workOrderNumber) metaParts.push(`OS #${motor.workOrderNumber}`);
    if (motor.customerName) metaParts.push(`Cliente: ${motor.customerName}`);
    if (motor.rewoundDate) metaParts.push(`Data: ${motor.rewoundDate}`);
    lines.push(`*Atendimento:* ${metaParts.join(' · ')}`);
  }
  if (motor.initialDiagnosis) {
    lines.push(`*Diagnóstico de Entrada:* ${motor.initialDiagnosis}`);
  }

  lines.push(
    '',
    `*Dados de Bobinagem:*`,
    `• Ranhuras: ${motor.slots}R | Pontas: ${motor.leadsCount} | Ligação: ${motor.internalConnection || 'Série'}`,
    `• Passo: ${motor.pitch} | Espiras: ${motor.turnsPerCoil}`,
    `• Fio Original: ${motor.wireAwg}${motor.wireMm ? ` (${motor.wireMm})` : ''}`
  );

  if (motor.wireUsedNote) {
    lines.push(`• *Bitola Usada na Oficina:* ${motor.wireUsedNote}`);
  }
  if (motor.copperWeightKg) {
    lines.push(`• *Peso de Cobre:* ${motor.copperWeightKg} kg`);
  }
  if (motor.materialsUsedNote) {
    lines.push(`• *Materiais Aplicados:* ${motor.materialsUsedNote}`);
  }
  if (motor.phaseType === 'monofasico' && (motor.auxPitch || motor.auxTurns || motor.capacitorSpec)) {
    lines.push(
      `• *Auxiliar:* Passo ${motor.auxPitch || '—'} | Esp. ${motor.auxTurns || '—'} | Fio ${motor.auxWireAwg || '—'}${motor.capacitorSpec ? ` | Cap: ${motor.capacitorSpec}` : ''}`
    );
  }
  if (motor.personalNotes) {
    lines.push('', `*Anotações do Rebobinador:*`, motor.personalNotes);
  }
  if (motor.benchTestChecklist?.testedAt) {
    const ck = motor.benchTestChecklist;
    lines.push(
      '',
      `*Checklist de Testes (${ck.overallStatus?.toUpperCase() || 'REGISTRADO'}):*`
    );
    if (ck.meggerPhaseToGroundMohm) {
      lines.push(`• Megômetro Massa: ${ck.meggerPhaseToGroundMohm} MΩ (${ck.meggerTestVoltageV || '500'} V)`);
    }
    if (ck.ohmPhaseU || ck.ohmPhaseV || ck.ohmPhaseW) {
      lines.push(`• Resistência Ôhmica: U=${ck.ohmPhaseU || '—'}Ω / V=${ck.ohmPhaseV || '—'}Ω / W=${ck.ohmPhaseW || '—'}Ω`);
    }
    if (ck.noLoadCurrentU || ck.noLoadCurrentV || ck.noLoadCurrentW) {
      lines.push(`• Corrente a Vazio (${ck.noLoadVoltageV || '—'}V): U=${ck.noLoadCurrentU || '—'}A / V=${ck.noLoadCurrentV || '—'}A / W=${ck.noLoadCurrentW || '—'}A`);
    }
  }
  if (motor.workshopPhotos && motor.workshopPhotos.length > 0) {
    lines.push(`• *Fotos anexadas:* ${motor.workshopPhotos.length} foto(s) (Antes/Durante/Depois)`);
  }

  return lines.join('\n');
}

export async function updateLocalMotorCopperWeight(
  motor: MotorSpec,
  copperWeightKg: number
): Promise<LocalMotorRecord> {
  const { id, source, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = motor;
  const rounded = Math.round(copperWeightKg * 100) / 100;
  const targetId = source === 'local' ? id : undefined;
  return saveLocalMotor(
    {
      ...rest,
      copperWeightKg: rounded > 0 ? rounded : undefined,
    },
    targetId
  );
}

export async function updateLocalMotorTestChecklist(
  motor: MotorSpec,
  checklist: BenchTestChecklist
): Promise<LocalMotorRecord> {
  const { id, source, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = motor;
  const cleanChecklist = sanitizeBenchTestChecklist({
    ...checklist,
    testedAt: new Date().toISOString(),
  });
  const targetId = source === 'local' ? id : undefined;
  const nextStatus =
    cleanChecklist?.overallStatus === 'aprovado' &&
    (!rest.workshopStatus ||
      rest.workshopStatus === 'em_bancada' ||
      rest.workshopStatus === 'pronto')
      ? 'entregue'
      : cleanChecklist?.overallStatus === 'ressalvas' &&
        (!rest.workshopStatus || rest.workshopStatus === 'em_bancada')
      ? 'pronto'
      : rest.workshopStatus;

  return saveLocalMotor(
    {
      ...rest,
      workOrderNumber: cleanChecklist?.workOrderNumber || rest.workOrderNumber,
      workshopStatus: nextStatus,
      benchTestChecklist: cleanChecklist,
    },
    targetId
  );
}

export async function deleteLocalMotor(id: string): Promise<void> {
  await localDb.localMotors.delete(id);
  const user = auth.currentUser;
  if (user && user.emailVerified) {
    try {
      await deleteDoc(doc(db, `users/${user.uid}/local_motors`, id));
    } catch (err) {
      console.warn('Removido localmente; falha ao excluir da nuvem:', err);
    }
  }
}

export interface WorkshopBackupPayload {
  version: 1;
  app: 'BobinaPro';
  exportedAt: string;
  localMotors: LocalMotorRecord[];
  referenceBooks: PinnedDriveBook[];
}

export async function exportWorkshopBackup(): Promise<WorkshopBackupPayload> {
  const [localMotors, referenceBooks] = await Promise.all([
    localDb.localMotors.orderBy('updatedAt').reverse().toArray(),
    localDb.referenceBooks.orderBy('pinnedAt').reverse().toArray(),
  ]);

  const exportedAt = new Date().toISOString();
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LAST_BACKUP_STORAGE_KEY, exportedAt);
    }
  } catch {
    // Ignore storage quota or private mode errors
  }

  return {
    version: 1,
    app: 'BobinaPro',
    exportedAt,
    localMotors,
    referenceBooks,
  };
}

function sanitizeImportedMotor(
  raw: unknown,
  index: number
): LocalMotorRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  const brand = typeof item.brand === 'string' ? item.brand.trim().slice(0, 80) : '';
  const model = typeof item.model === 'string' ? item.model.trim().slice(0, 100) : '';
  const frame = typeof item.frame === 'string' ? item.frame.trim().slice(0, 40) : '';
  if (!brand && !model && !frame) return null;

  const powerCv = Number(item.powerCv);
  const poles = Math.round(Number(item.poles));
  const slots = Math.round(Number(item.slots));
  if (!Number.isFinite(powerCv) || powerCv <= 0) return null;
  if (!Number.isFinite(poles) || poles <= 0) return null;
  if (!Number.isFinite(slots) || slots <= 0) return null;

  const nowIso = new Date().toISOString();
  const rawId = typeof item.id === 'string' ? item.id.trim() : '';
  const safeId =
    rawId && /^[a-zA-Z0-9_-]{3,120}$/.test(rawId)
      ? rawId
      : `local-${slugifyId(`${brand || 'motor'}-${powerCv}cv-${poles}p-${frame || 'custom'}`)}-${Date.now().toString(36)}-${index}`;

  const leadsRaw = Number(item.leadsCount);
  const leadsCount = ([3, 4, 6, 9, 12].includes(leadsRaw)
    ? leadsRaw
    : 6) as MotorSpec['leadsCount'];

  const optionalPositiveNumber = (v: unknown): number | undefined => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const optionalString = (v: unknown, maxLen: number): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const trimmed = v.trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
  };
  const statusRaw = item.workshopStatus;
  const workshopStatus: WorkshopStatus | undefined =
    statusRaw === 'em_bancada' ||
    statusRaw === 'pronto' ||
    statusRaw === 'entregue' ||
    statusRaw === 'garantia'
      ? statusRaw
      : undefined;

  return {
    id: safeId,
    brand: brand || 'Sem Marca',
    model: model || 'Motor Local',
    frame: frame || '—',
    powerCv,
    powerKw: optionalPositiveNumber(item.powerKw),
    poles,
    rpm: Number.isFinite(Number(item.rpm)) && Number(item.rpm) > 0 ? Math.round(Number(item.rpm)) : 1750,
    frequencyHz: Number(item.frequencyHz) === 50 ? 50 : 60,
    phaseType: item.phaseType === 'monofasico' ? 'monofasico' : 'trifasico',
    voltage: optionalString(item.voltage, 60) || '220/380 V',
    currentA: optionalString(item.currentA, 60),
    slots,
    coreLengthMm: optionalPositiveNumber(item.coreLengthMm),
    boreDiameterMm: optionalPositiveNumber(item.boreDiameterMm),
    windingType: optionalString(item.windingType, 80),
    pitch: optionalString(item.pitch, 60) || '1-8',
    turnsPerCoil: optionalString(item.turnsPerCoil, 60) || '—',
    wireAwg: optionalString(item.wireAwg, 60) || '—',
    wireMm: optionalString(item.wireMm, 60),
    groupsPerPhase: optionalPositiveNumber(item.groupsPerPhase),
    coilsPerGroup: optionalPositiveNumber(item.coilsPerGroup),
    internalConnection: optionalString(item.internalConnection, 60),
    leadsCount,
    insulationClass: optionalString(item.insulationClass, 20),
    copperWeightKg: optionalPositiveNumber(item.copperWeightKg),
    auxPitch: optionalString(item.auxPitch, 60),
    auxTurns: optionalString(item.auxTurns, 60),
    auxWireAwg: optionalString(item.auxWireAwg, 60),
    capacitorSpec: optionalString(item.capacitorSpec, 80),
    notes: optionalString(item.notes, 1000),
    initialDiagnosis: optionalString(item.initialDiagnosis, 400),
    personalNotes: optionalString(item.personalNotes, 2000),
    customerName: optionalString(item.customerName, 100),
    workOrderNumber: optionalString(item.workOrderNumber, 60),
    rewoundDate: optionalString(item.rewoundDate, 40),
    wireUsedNote: optionalString(item.wireUsedNote, 140),
    materialsUsedNote: optionalString(item.materialsUsedNote, 300),
    workshopStatus,
    workshopStatusHistory: sanitizeStatusHistory(item.workshopStatusHistory),
    workshopPhotos: sanitizeWorkshopPhotos(item.workshopPhotos),
    benchTestChecklist: sanitizeBenchTestChecklist(item.benchTestChecklist),
    source: 'local',
    syncedToCloud: false,
    submissionId: optionalString(item.submissionId, 120),
    createdAt: optionalString(item.createdAt, 64) || nowIso,
    updatedAt: nowIso,
  };
}

function sanitizeImportedBook(raw: unknown): PinnedDriveBook | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = typeof item.id === 'string' ? item.id.trim().slice(0, 128) : '';
  const name = typeof item.name === 'string' ? item.name.trim().slice(0, 200) : '';
  if (!id || !name) return null;

  return {
    id,
    name,
    mimeType:
      typeof item.mimeType === 'string' && item.mimeType.trim()
        ? item.mimeType.trim().slice(0, 120)
        : 'application/pdf',
    size: typeof item.size === 'string' ? item.size.trim().slice(0, 40) : undefined,
    webViewLink:
      typeof item.webViewLink === 'string' && item.webViewLink.startsWith('https://')
        ? item.webViewLink.slice(0, 500)
        : undefined,
    pinnedAt:
      typeof item.pinnedAt === 'string' && item.pinnedAt.trim()
        ? item.pinnedAt.trim().slice(0, 64)
        : new Date().toISOString(),
  };
}

export async function importWorkshopBackup(
  raw: unknown
): Promise<{ motorsImported: number; booksImported: number }> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Arquivo de backup inválido. Selecione um JSON exportado pelo BobinaPro.');
  }

  const parsed = raw as Record<string, unknown>;
  if (parsed.app !== undefined && parsed.app !== 'BobinaPro') {
    throw new Error('Este arquivo JSON não pertence ao formato de backup do BobinaPro.');
  }

  if (!Array.isArray(parsed.localMotors) && !Array.isArray(parsed.referenceBooks)) {
    throw new Error('O arquivo JSON não contém motores ou referências válidas para importação.');
  }

  const motorsToPut: LocalMotorRecord[] = Array.isArray(parsed.localMotors)
    ? parsed.localMotors
        .map((m, idx) => sanitizeImportedMotor(m, idx))
        .filter((m): m is LocalMotorRecord => m !== null)
    : [];

  const booksToPut: PinnedDriveBook[] = Array.isArray(parsed.referenceBooks)
    ? parsed.referenceBooks
        .map((b) => sanitizeImportedBook(b))
        .filter((b): b is PinnedDriveBook => b !== null)
    : [];

  if (motorsToPut.length === 0 && booksToPut.length === 0) {
    throw new Error('Nenhum registro válido foi encontrado dentro do arquivo de backup.');
  }

  if (motorsToPut.length > 0) {
    await localDb.localMotors.bulkPut(motorsToPut);
  }
  if (booksToPut.length > 0) {
    await localDb.referenceBooks.bulkPut(booksToPut);
  }

  const user = auth.currentUser;
  if (user && user.emailVerified && motorsToPut.length > 0) {
    const cloudPath = `users/${user.uid}/local_motors`;
    try {
      const syncedRecords: LocalMotorRecord[] = [];
      for (const rec of motorsToPut) {
        const {
          id,
          source: _source,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          syncedToCloud: _synced,
          submissionId: _subId,
          ...rest
        } = rec;
        await setDoc(
          doc(db, cloudPath, id),
          {
            ownerId: user.uid,
            ...sanitizeMotorForFirestore(rest, true),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        syncedRecords.push({ ...rec, syncedToCloud: true });
      }
      await localDb.localMotors.bulkPut(syncedRecords);
    } catch (err) {
      console.warn('Backup restaurado localmente; sincronização em nuvem pendente:', err);
    }
  }

  return {
    motorsImported: motorsToPut.length,
    booksImported: booksToPut.length,
  };
}

export async function submitMotorForEvaluation(
  input: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
  localIdToLink?: string
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Faça login com sua conta Google verificada para enviar um motor para avaliação.');
  }

  const submissionId = `sub-${slugifyId(`${input.brand}-${input.powerCv}cv-${input.frame}`)}-${Date.now().toString(36)}`;
  const path = 'motor_submissions';

  try {
    await setDoc(doc(db, path, submissionId), {
      authorId: user.uid,
      authorName: (user.displayName || user.email?.split('@')[0] || 'Técnico').slice(0, 100),
      status: 'pending',
      ...sanitizeMotorForFirestore(input),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (localIdToLink) {
      const existingLocal = await localDb.localMotors.get(localIdToLink);
      if (existingLocal) {
        await localDb.localMotors.put({
          ...existingLocal,
          submissionId,
        });
      }
    }

    return submissionId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadMySubmissions(): Promise<MotorSubmission[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = 'motor_submissions';
  try {
    const q = query(
      collection(db, path),
      where('authorId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSubmissionDoc(d.id, d.data()));
  } catch (err) {
    // Fallback without orderBy if composite index isn't built yet
    try {
      const qFallback = query(collection(db, path), where('authorId', '==', user.uid));
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => mapSubmissionDoc(d.id, d.data()))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, path);
    }
  }
}

export async function loadAllSubmissionsForAdmin(): Promise<MotorSubmission[]> {
  if (!isUserAdmin()) return [];
  const path = 'motor_submissions';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs
      .map((d) => mapSubmissionDoc(d.id, d.data()))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function reviewSubmission(
  submission: MotorSubmission,
  decision: 'approved' | 'rejected',
  reviewerNote: string
): Promise<void> {
  if (!isUserAdmin()) {
    throw new Error('Acesso restrito à equipe de curadoria.');
  }

  const adminUid = auth.currentUser!.uid;
  const subPath = 'motor_submissions';
  const valPath = 'validated_motors';

  try {
    const batch = writeBatch(db);
    const subRef = doc(db, subPath, submission.id);

    if (decision === 'approved') {
      const validatedId =
        submission.validatedMotorId ||
        `val-${slugifyId(`${submission.brand}-${submission.powerCv}cv-${submission.poles}p-${submission.frame}`)}-${submission.id.slice(-4)}`;
      const valRef = doc(db, valPath, validatedId);

      batch.set(valRef, {
        ...sanitizeMotorForFirestore(submission),
        status: 'validated',
        approvedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(subRef, {
        status: 'approved',
        reviewerNote: reviewerNote.trim().slice(0, 500) || 'Aprovado e publicado no banco validado.',
        validatedMotorId: validatedId,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(subRef, {
        status: 'rejected',
        reviewerNote:
          reviewerNote.trim().slice(0, 500) ||
          'Dados incompletos para validação. Revise passo, fio e ranhuras.',
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, subPath);
  }
}

function mapSubmissionDoc(id: string, data: Record<string, unknown>): MotorSubmission {
  return {
    id,
    authorId: String(data.authorId ?? ''),
    authorName: String(data.authorName ?? 'Técnico'),
    status: (['pending', 'approved', 'rejected'].includes(String(data.status))
      ? String(data.status)
      : 'pending') as SubmissionStatus,
    brand: String(data.brand ?? ''),
    model: String(data.model ?? ''),
    frame: String(data.frame ?? ''),
    powerCv: Number(data.powerCv ?? 0),
    powerKw: data.powerKw !== undefined ? Number(data.powerKw) : undefined,
    poles: Number(data.poles ?? 4),
    rpm: Number(data.rpm ?? 1750),
    frequencyHz: data.frequencyHz === 50 ? 50 : 60,
    phaseType: data.phaseType === 'monofasico' ? 'monofasico' : 'trifasico',
    voltage: String(data.voltage ?? ''),
    currentA: data.currentA ? String(data.currentA) : undefined,
    slots: Number(data.slots ?? 36),
    coreLengthMm: data.coreLengthMm !== undefined ? Number(data.coreLengthMm) : undefined,
    boreDiameterMm: data.boreDiameterMm !== undefined ? Number(data.boreDiameterMm) : undefined,
    windingType: data.windingType ? String(data.windingType) : undefined,
    pitch: String(data.pitch ?? ''),
    turnsPerCoil: String(data.turnsPerCoil ?? ''),
    wireAwg: String(data.wireAwg ?? ''),
    wireMm: data.wireMm ? String(data.wireMm) : undefined,
    groupsPerPhase: data.groupsPerPhase !== undefined ? Number(data.groupsPerPhase) : undefined,
    coilsPerGroup: data.coilsPerGroup !== undefined ? Number(data.coilsPerGroup) : undefined,
    internalConnection: data.internalConnection ? String(data.internalConnection) : undefined,
    leadsCount: ([3, 4, 6, 9, 12].includes(Number(data.leadsCount))
      ? Number(data.leadsCount)
      : 6) as MotorSpec['leadsCount'],
    insulationClass: data.insulationClass ? String(data.insulationClass) : undefined,
    copperWeightKg: data.copperWeightKg !== undefined ? Number(data.copperWeightKg) : undefined,
    auxPitch: data.auxPitch ? String(data.auxPitch) : undefined,
    auxTurns: data.auxTurns ? String(data.auxTurns) : undefined,
    auxWireAwg: data.auxWireAwg ? String(data.auxWireAwg) : undefined,
    capacitorSpec: data.capacitorSpec ? String(data.capacitorSpec) : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    reviewerNote: data.reviewerNote ? String(data.reviewerNote) : undefined,
    validatedMotorId: data.validatedMotorId ? String(data.validatedMotorId) : undefined,
    createdAt: formatTimestamp(data.createdAt),
    updatedAt: formatTimestamp(data.updatedAt),
  };
}

const COMMON_WORKSHOP_POWERS = new Set([0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 7.5, 10, 12.5, 15]);
const COMMON_WORKSHOP_BRANDS = new Set(['weg', 'eberle', 'kohlbach', 'voges', 'hercules', 'nova']);

export function isCommonBenchMotor(motor: MotorSpec): boolean {
  const brandNorm = motor.brand.trim().toLowerCase();
  const isTopBrand = Array.from(COMMON_WORKSHOP_BRANDS).some((b) => brandNorm.includes(b));
  const isStandardPoles = motor.poles === 2 || motor.poles === 4;
  const isStandardSlots = motor.slots === 24 || motor.slots === 36;
  const isStandardPower = COMMON_WORKSHOP_POWERS.has(motor.powerCv);
  return isTopBrand && isStandardPoles && isStandardSlots && isStandardPower;
}

export async function startRewindingFromCatalogMotor(
  motor: MotorSpec
): Promise<LocalMotorRecord> {
  if (motor.source === 'local') {
    return duplicateMotorForNewService(motor);
  }
  const {
    id: _id,
    source: _source,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...rest
  } = motor;
  const today = new Date().toISOString().slice(0, 10);
  return saveLocalMotor({
    ...rest,
    rewoundDate: today,
    workshopStatus: 'em_bancada',
  });
}

interface PrecomputedMotorIndex {
  haystack: string;
  brandLower: string;
  frameLower: string;
  isCommon: boolean;
}

const motorSearchIndexCache = new WeakMap<MotorSpec, PrecomputedMotorIndex>();

function getMotorSearchIndex(m: MotorSpec): PrecomputedMotorIndex {
  const cached = motorSearchIndexCache.get(m);
  if (cached) return cached;

  const brandLower = m.brand.trim().toLowerCase();
  const frameLower = m.frame.trim().toLowerCase();
  const isCommon = isCommonBenchMotor(m);
  const haystack = [
    m.brand,
    m.model,
    m.frame,
    `${m.powerCv}cv`,
    `${m.powerCv} cv`,
    `${m.powerKw ?? ''}kw`,
    `${m.poles}p`,
    `${m.poles} polos`,
    `${m.rpm}rpm`,
    m.voltage,
    `${m.slots}r`,
    `${m.slots} ranhuras`,
    m.wireAwg,
    m.pitch,
    `passo ${m.pitch}`,
    m.phaseType,
    m.notes ?? '',
    m.initialDiagnosis ?? '',
    m.personalNotes ?? '',
    m.customerName ?? '',
    m.workOrderNumber ?? '',
    m.wireUsedNote ?? '',
    m.materialsUsedNote ?? '',
    m.rewoundDate ?? '',
    m.benchTestChecklist?.workOrderNumber ?? '',
    m.benchTestChecklist?.technicianName ?? '',
  ]
    .join(' ')
    .toLowerCase();

  const entry: PrecomputedMotorIndex = {
    haystack,
    brandLower,
    frameLower,
    isCommon,
  };
  motorSearchIndexCache.set(m, entry);
  return entry;
}

function matchesPowerFilter(motorCv: number, rawFilter: string): boolean {
  const trimmed = rawFilter.trim().replace(',', '.');
  if (!trimmed) return true;

  // Support range filters like "0.5-1", "1.5-2", "3-5", "7.5-10", "12.5-20", "25+"
  if (trimmed.endsWith('+')) {
    const min = Number(trimmed.slice(0, -1));
    return Number.isFinite(min) ? motorCv >= min : true;
  }
  if (trimmed.includes('-')) {
    const [minStr, maxStr] = trimmed.split('-');
    const min = Number(minStr);
    const max = Number(maxStr);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return motorCv >= min - 0.01 && motorCv <= max + 0.01;
    }
  }

  const exact = Number(trimmed);
  if (!Number.isFinite(exact)) return true;
  return Math.abs(motorCv - exact) <= 0.25;
}

export function searchAndRankMotors(
  motors: MotorSpec[],
  filters: SearchFilters
): MotorSpec[] {
  const q = filters.query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const brandFilter = filters.brand.trim().toLowerCase();
  const frameFilter = filters.frame.trim().toLowerCase();
  const polesFilter = filters.poles ? Number(filters.poles) : null;
  const slotsFilter = filters.slots ? Number(filters.slots) : null;
  const powerRaw = filters.powerCv.trim();
  const commonOnly = Boolean(filters.commonOnly);
  const sortBy = filters.sortBy || 'relevance';

  const scored: Array<{ motor: MotorSpec; score: number }> = [];

  for (let i = 0; i < motors.length; i++) {
    const m = motors[i];
    if (filters.sourceFilter !== 'all' && m.source !== filters.sourceFilter) continue;
    if (filters.phaseType !== 'all' && m.phaseType !== filters.phaseType) continue;
    if (polesFilter && m.poles !== polesFilter) continue;
    if (slotsFilter && m.slots !== slotsFilter) continue;
    if (powerRaw && !matchesPowerFilter(m.powerCv, powerRaw)) continue;

    const idx = getMotorSearchIndex(m);
    if (commonOnly && !idx.isCommon) continue;
    if (brandFilter && !idx.brandLower.includes(brandFilter)) continue;
    if (frameFilter && !idx.frameLower.includes(frameFilter)) continue;

    if (tokens.length > 0) {
      let allMatch = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!idx.haystack.includes(tokens[t])) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }

    let score = m.source === 'validated' ? 10 : 5;
    if (idx.isCommon) score += 8;
    if (brandFilter && idx.brandLower === brandFilter) score += 20;
    if (frameFilter && idx.frameLower === frameFilter) score += 25;
    if (slotsFilter && m.slots === slotsFilter) score += 20;
    if (polesFilter && m.poles === polesFilter) score += 20;
    if (powerRaw) score += 22;

    scored.push({ motor: m, score });
  }

  scored.sort((a, b) => {
    if (sortBy === 'power_asc') {
      return a.motor.powerCv - b.motor.powerCv || a.motor.poles - b.motor.poles;
    }
    if (sortBy === 'power_desc') {
      return b.motor.powerCv - a.motor.powerCv || a.motor.poles - b.motor.poles;
    }
    if (sortBy === 'slots_asc') {
      return a.motor.slots - b.motor.slots || a.motor.powerCv - b.motor.powerCv;
    }
    if (sortBy === 'brand') {
      return (
        a.motor.brand.localeCompare(b.motor.brand, 'pt-BR') ||
        a.motor.powerCv - b.motor.powerCv
      );
    }
    return b.score - a.score || a.motor.powerCv - b.motor.powerCv;
  });

  return scored.map((s) => s.motor);
}


export type PhaseType = 'trifasico' | 'monofasico';

export type MotorSource = 'validated' | 'local' | 'submission';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export type TestOverallStatus = 'pendente' | 'aprovado' | 'ressalvas' | 'reprovado';
export type MechanicalConditionStatus = 'normal' | 'atencao' | 'reprovado';
export type WorkshopStatus = 'em_bancada' | 'pronto' | 'entregue' | 'garantia';
export type WorkshopPhotoStage = 'antes' | 'durante' | 'depois';

export interface WorkshopStatusHistoryEntry {
  status: WorkshopStatus;
  changedAt: string;
  note?: string;
}

export interface WorkshopPhoto {
  id: string;
  label: string;
  stage?: WorkshopPhotoStage;
  dataUrl: string;
  createdAt: string;
}

export interface BenchTestChecklist {
  coreCleanedAndTested?: boolean;
  slotInsulationVerified?: boolean;
  leadsAndJumpersVerified?: boolean;
  surgeTestApproved?: boolean;
  varnishAndBakeCompleted?: boolean;
  bearingsAndMechanicalOk?: boolean;
  meggerTestVoltageV?: string;
  meggerPhaseToGroundMohm?: string;
  meggerBetweenPhasesMohm?: string;
  meggerTempC?: string;
  ohmPhaseU?: string;
  ohmPhaseV?: string;
  ohmPhaseW?: string;
  noLoadVoltageV?: string;
  noLoadCurrentU?: string;
  noLoadCurrentV?: string;
  noLoadCurrentW?: string;
  noLoadRpm?: string;
  bearingTempC?: string;
  noLoadVibrationTemp?: MechanicalConditionStatus;
  technicianName?: string;
  workOrderNumber?: string;
  overallStatus?: TestOverallStatus;
  observations?: string;
  quoteTotalBrl?: string;
  warrantyDays?: string;
  quoteSummaryNote?: string;
  testedAt?: string;
}

export interface MotorSpec {
  id: string;
  brand: string;
  model: string;
  frame: string;
  powerCv: number;
  powerKw?: number;
  poles: number;
  rpm: number;
  frequencyHz: 50 | 60;
  phaseType: PhaseType;
  voltage: string;
  currentA?: string;
  slots: number;
  coreLengthMm?: number;
  boreDiameterMm?: number;
  windingType?: string;
  pitch: string;
  turnsPerCoil: string;
  wireAwg: string;
  wireMm?: string;
  groupsPerPhase?: number;
  coilsPerGroup?: number;
  internalConnection?: string;
  leadsCount: 3 | 4 | 6 | 9 | 12;
  insulationClass?: string;
  copperWeightKg?: number;
  auxPitch?: string;
  auxTurns?: string;
  auxWireAwg?: string;
  capacitorSpec?: string;
  notes?: string;
  initialDiagnosis?: string;
  personalNotes?: string;
  customerName?: string;
  workOrderNumber?: string;
  rewoundDate?: string;
  wireUsedNote?: string;
  materialsUsedNote?: string;
  workshopStatus?: WorkshopStatus;
  workshopStatusHistory?: WorkshopStatusHistoryEntry[];
  workshopPhotos?: WorkshopPhoto[];
  benchTestChecklist?: BenchTestChecklist;
  source: MotorSource;
  createdAt?: string;
  updatedAt?: string;
}

export interface MotorSubmission extends Omit<MotorSpec, 'source'> {
  authorId: string;
  authorName: string;
  status: SubmissionStatus;
  reviewerNote?: string;
  validatedMotorId?: string;
}

export interface NameplateOcrResult {
  brand?: string;
  model?: string;
  frame?: string;
  powerCv?: number | null;
  powerKw?: number | null;
  poles?: number | null;
  rpm?: number | null;
  frequencyHz?: number | null;
  phaseType?: PhaseType | null;
  voltage?: string;
  currentA?: string;
  leadsCount?: number | null;
  insulationClass?: string;
  confidenceNote?: string;
}

export type CatalogSortBy =
  | 'relevance'
  | 'power_asc'
  | 'power_desc'
  | 'slots_asc'
  | 'brand';

export interface SearchFilters {
  query: string;
  brand: string;
  phaseType: 'all' | PhaseType;
  poles: string;
  powerCv: string;
  frame: string;
  slots?: string;
  commonOnly?: boolean;
  sortBy?: CatalogSortBy;
  sourceFilter: 'all' | 'validated' | 'local';
}


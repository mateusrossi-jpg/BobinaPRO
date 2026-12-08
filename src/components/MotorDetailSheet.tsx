import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Braces,
  Calculator,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  CopyPlus,
  DollarSign,
  Download,
  Edit3,
  FileText,
  HardDrive,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Printer,
  Save,
  Send,
  Share2,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type {
  BenchTestChecklist,
  MotorSpec,
  WorkshopPhoto,
  WorkshopPhotoStage,
  WorkshopStatus,
} from '../types/motor';
import { buildMotorTechnicalJson } from '../lib/motorJsonSpec';
import type { CalculatorToolId } from './CalculatorsHubView';
import { MotorTechnicalJsonModal } from './MotorTechnicalJsonModal';
import { PlanifiedWindingDiagram } from './PlanifiedWindingDiagram';
import { WindingDiagrams } from './WindingDiagrams';
import { MeggerReferenceSection } from './MeggerReferenceSection';
import { CommonFaultsSection } from './CommonFaultsSection';
import { BenchTestChecklistTab } from './BenchTestChecklistTab';
import { QuickQuoteTab } from './QuickQuoteTab';

export type WorkshopLogPatch = Partial<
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
>;

interface MotorDetailSheetProps {
  motor: MotorSpec;
  localMotors?: MotorSpec[];
  onBack?: () => void;
  onSelectMotorId?: (id: string) => void;
  onSendForReview?: (motor: MotorSpec) => void;
  onEditLocal?: (motor: MotorSpec) => void;
  onDeleteLocal?: (motor: MotorSpec) => void;
  onSavePersonalNotes?: (motor: MotorSpec, personalNotes: string) => Promise<void>;
  onSaveWorkshopLog?: (motor: MotorSpec, patch: WorkshopLogPatch) => Promise<void>;
  onSaveTestChecklist?: (motor: MotorSpec, checklist: BenchTestChecklist) => Promise<void>;
  onSaveCopyToLocal?: (motor: MotorSpec) => void;
  onStartRewinding?: (motor: MotorSpec) => Promise<void>;
  onDuplicateForNewService?: (motor: MotorSpec) => void;
  onExportSingleMotor?: (motor: MotorSpec) => void;
  onShareMotorRecord?: (motor: MotorSpec) => void;
  onOpenCalculators?: (toolId?: CalculatorToolId) => void;
  onOpenScanner?: () => void;
}

type WorkflowStepId = 'arrival' | 'winding' | 'diagrams' | 'delivery';

type DiagramTabMode = 'planified' | 'closure' | 'unifilar' | 'multifilar';

type DeliverySubTab = 'checklist' | 'megger-ref' | 'quote';

const WORKFLOW_STEPS: Array<{
  id: WorkflowStepId;
  stepNum: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'arrival',
    stepNum: '1',
    label: 'Chegada',
    subtitle: 'Dados da placa (manual/OCR), diagnóstico inicial, fotos e cliente/OS',
    icon: Wrench,
  },
  {
    id: 'winding',
    stepNum: '2',
    label: 'Bobinagem',
    subtitle: 'Passo, espiras, bitola e materiais usados na bancada',
    icon: FileText,
  },
  {
    id: 'diagrams',
    stepNum: '3',
    label: 'Esquemas',
    subtitle: 'Planificado de ranhuras, fechamento e ligações',
    icon: Layers,
  },
  {
    id: 'delivery',
    stepNum: '4',
    label: 'Entrega',
    subtitle: 'Checklist de testes, resultado, laudo simples, orçamento/OS e salvar',
    icon: ClipboardCheck,
  },
];

const QUICK_ARRIVAL_DIAGNOSTICS = [
  'Queima por falta de fase',
  'Curto entre espiras / fases',
  'Sobrecarga / rotor travado',
  'Umidade / entrada de água',
  'Rolamento dianteiro/traseiro ruim',
  'Trocar capacitor / centrífugo',
  'Folga em tampa / alojamento',
];

const QUICK_MATERIALS_CHIPS = [
  'Isolação Poliéster + Nomex',
  'Filme Poliéster 0,19mm',
  'Verniz + Secagem em Estufa',
  'Espaguete Silicone + Cadarço',
  'Rolamentos Novos (Diant./Tras.)',
  'Capacitor Novo',
  'Cabos de Saída / Pontas Novas',
  'Retentor / Selo Mecânico Novo',
];

const PHOTO_STAGE_PRESETS: Array<{
  stage: WorkshopPhotoStage;
  shortLabel: string;
  defaultLabel: string;
  badgeClass: string;
}> = [
  {
    stage: 'antes',
    shortLabel: 'Antes',
    defaultLabel: 'Antes · Chegada / Ligação Original',
    badgeClass:
      'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
  },
  {
    stage: 'durante',
    shortLabel: 'Durante',
    defaultLabel: 'Durante · Ranhuras / Isolação / Bobinas',
    badgeClass:
      'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
  },
  {
    stage: 'depois',
    shortLabel: 'Depois',
    defaultLabel: 'Depois · Estator Pronto / Envernizado',
    badgeClass:
      'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
  },
];

export const WORKSHOP_STATUS_OPTIONS: Array<{
  id: WorkshopStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
}> = [
  {
    id: 'em_bancada',
    label: 'Em Andamento',
    shortLabel: 'Em Andamento',
    badgeClass:
      'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
  },
  {
    id: 'pronto',
    label: 'Em Teste / Pronto',
    shortLabel: 'Pronto p/ Teste',
    badgeClass:
      'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
  },
  {
    id: 'entregue',
    label: 'Finalizado',
    shortLabel: 'Finalizado ✓',
    badgeClass:
      'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
  },
  {
    id: 'garantia',
    label: 'Garantia',
    shortLabel: 'Garantia',
    badgeClass:
      'bg-rose-100 text-rose-950 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
  },
];

async function compressWorkshopPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const maxSide = 960;
        let width = img.width;
        let height = img.height;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Falha ao comprimir imagem no navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const MotorDetailSheet: React.FC<MotorDetailSheetProps> = ({
  motor,
  localMotors = [],
  onBack,
  onSelectMotorId,
  onSendForReview,
  onEditLocal,
  onDeleteLocal,
  onSavePersonalNotes,
  onSaveWorkshopLog,
  onSaveTestChecklist,
  onSaveCopyToLocal,
  onStartRewinding,
  onDuplicateForNewService,
  onExportSingleMotor,
  onShareMotorRecord,
  onOpenCalculators,
  onOpenScanner,
}) => {
  const isLocal = motor.source === 'local';
  const [workflowStep, setWorkflowStep] = useState<WorkflowStepId>('winding');
  const [startingRewinding, setStartingRewinding] = useState(false);
  const [diagramMode, setDiagramMode] = useState<DiagramTabMode>('planified');
  const [selectedVoltageId, setSelectedVoltageId] = useState<string>('');
  const [deliverySubTab, setDeliverySubTab] = useState<DeliverySubTab>('checklist');

  // Arrival Step 1.1: Nameplate inline manual edit state
  const [isEditingNameplate, setIsEditingNameplate] = useState(false);
  const [draftBrand, setDraftBrand] = useState(motor.brand);
  const [draftModel, setDraftModel] = useState(motor.model);
  const [draftFrame, setDraftFrame] = useState(motor.frame);
  const [draftPowerCv, setDraftPowerCv] = useState(String(motor.powerCv));
  const [draftPoles, setDraftPoles] = useState(String(motor.poles));
  const [draftRpm, setDraftRpm] = useState(String(motor.rpm));
  const [draftVoltage, setDraftVoltage] = useState(motor.voltage);
  const [draftCurrentA, setDraftCurrentA] = useState(motor.currentA || '');
  const [draftCoreLengthMm, setDraftCoreLengthMm] = useState(
    motor.coreLengthMm ? String(motor.coreLengthMm) : ''
  );
  const [draftBoreDiameterMm, setDraftBoreDiameterMm] = useState(
    motor.boreDiameterMm ? String(motor.boreDiameterMm) : ''
  );

  // Arrival & Workshop Log state
  const [draftCustomerName, setDraftCustomerName] = useState(motor.customerName || '');
  const [draftWorkOrder, setDraftWorkOrder] = useState(
    motor.workOrderNumber || motor.benchTestChecklist?.workOrderNumber || ''
  );
  const [draftRewoundDate, setDraftRewoundDate] = useState(
    motor.rewoundDate || new Date().toISOString().slice(0, 10)
  );
  const [draftWorkshopStatus, setDraftWorkshopStatus] = useState<WorkshopStatus>(
    motor.workshopStatus || 'em_bancada'
  );
  const [draftInitialDiagnosis, setDraftInitialDiagnosis] = useState(
    motor.initialDiagnosis || ''
  );
  const [draftPersonalNotes, setDraftPersonalNotes] = useState(motor.personalNotes || '');
  const [draftPhotos, setDraftPhotos] = useState<WorkshopPhoto[]>(motor.workshopPhotos || []);
  const [pendingPhotoStage, setPendingPhotoStage] = useState<WorkshopPhotoStage>('antes');
  const [customPhotoCaption, setCustomPhotoCaption] = useState('');
  const [previewPhoto, setPreviewPhoto] = useState<WorkshopPhoto | null>(null);
  const [savingArrivalLog, setSavingArrivalLog] = useState(false);

  // Winding bench record state (Step 2: Bitola real usada + materiais + peso real)
  const [draftWireUsed, setDraftWireUsed] = useState(motor.wireUsedNote || '');
  const [draftMaterialsUsed, setDraftMaterialsUsed] = useState(motor.materialsUsedNote || '');
  const [draftCopperKg, setDraftCopperKg] = useState(
    motor.copperWeightKg ? String(motor.copperWeightKg) : ''
  );
  const [savingWindingLog, setSavingWindingLog] = useState(false);

  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedVoltageId('');
    setIsEditingNameplate(false);
    setDraftBrand(motor.brand);
    setDraftModel(motor.model);
    setDraftFrame(motor.frame);
    setDraftPowerCv(String(motor.powerCv));
    setDraftPoles(String(motor.poles));
    setDraftRpm(String(motor.rpm));
    setDraftVoltage(motor.voltage);
    setDraftCurrentA(motor.currentA || '');
    setDraftCoreLengthMm(motor.coreLengthMm ? String(motor.coreLengthMm) : '');
    setDraftBoreDiameterMm(motor.boreDiameterMm ? String(motor.boreDiameterMm) : '');
    setDraftCustomerName(motor.customerName || '');
    setDraftWorkOrder(
      motor.workOrderNumber || motor.benchTestChecklist?.workOrderNumber || ''
    );
    setDraftRewoundDate(motor.rewoundDate || new Date().toISOString().slice(0, 10));
    setDraftWorkshopStatus(motor.workshopStatus || 'em_bancada');
    setDraftInitialDiagnosis(motor.initialDiagnosis || '');
    setDraftPersonalNotes(motor.personalNotes || '');
    setDraftPhotos(motor.workshopPhotos || []);
    setDraftWireUsed(motor.wireUsedNote || '');
    setDraftMaterialsUsed(motor.materialsUsedNote || '');
    setDraftCopperKg(motor.copperWeightKg ? String(motor.copperWeightKg) : '');
  }, [
    motor.id,
    motor.brand,
    motor.model,
    motor.frame,
    motor.powerCv,
    motor.poles,
    motor.rpm,
    motor.voltage,
    motor.currentA,
    motor.coreLengthMm,
    motor.boreDiameterMm,
    motor.customerName,
    motor.workOrderNumber,
    motor.rewoundDate,
    motor.workshopStatus,
    motor.initialDiagnosis,
    motor.personalNotes,
    motor.workshopPhotos,
    motor.wireUsedNote,
    motor.materialsUsedNote,
    motor.copperWeightKg,
    motor.benchTestChecklist?.workOrderNumber,
  ]);

  // "Memória da Oficina": find previous local records of this same motor spec (same CV + poles + frame or slots)
  const similarPastRecords = useMemo(() => {
    const normFrame = motor.frame.trim().toLowerCase();
    return localMotors
      .filter((loc) => {
        if (loc.id === motor.id) return false;
        const samePowerAndPoles =
          loc.powerCv === motor.powerCv &&
          loc.poles === motor.poles &&
          loc.phaseType === motor.phaseType;
        if (!samePowerAndPoles) return false;
        const sameFrame = loc.frame.trim().toLowerCase() === normFrame;
        const sameSlots = loc.slots === motor.slots;
        return sameFrame || sameSlots;
      })
      .slice(0, 3);
  }, [localMotors, motor.id, motor.powerCv, motor.poles, motor.phaseType, motor.frame, motor.slots]);

  const handlePrintDiagramOnly = () => {
    document.body.dataset.printMode = 'diagram-only';
    const cleanup = () => {
      delete document.body.dataset.printMode;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 600);
    }, 60);
  };

  const handleQuickStatusSwitch = async (nextStatus: WorkshopStatus) => {
    setDraftWorkshopStatus(nextStatus);
    if (onSaveWorkshopLog) {
      await onSaveWorkshopLog(motor, {
        workshopStatus: nextStatus,
      });
    }
  };

  const buildArrivalPatch = (): WorkshopLogPatch => {
    const parsedCv = Number(draftPowerCv.replace(',', '.'));
    const parsedPoles = Number(draftPoles);
    const parsedRpm = Number(draftRpm);
    const parsedL = Number(draftCoreLengthMm.replace(',', '.'));
    const parsedDi = Number(draftBoreDiameterMm.replace(',', '.'));

    return {
      brand: draftBrand.trim() || motor.brand,
      model: draftModel.trim() || motor.model,
      frame: draftFrame.trim() || motor.frame,
      powerCv: Number.isFinite(parsedCv) && parsedCv > 0 ? parsedCv : motor.powerCv,
      poles: Number.isFinite(parsedPoles) && parsedPoles > 0 ? parsedPoles : motor.poles,
      rpm: Number.isFinite(parsedRpm) && parsedRpm > 0 ? parsedRpm : motor.rpm,
      voltage: draftVoltage.trim() || motor.voltage,
      currentA: draftCurrentA.trim() || undefined,
      coreLengthMm:
        Number.isFinite(parsedL) && parsedL > 0 ? Math.round(parsedL) : undefined,
      boreDiameterMm:
        Number.isFinite(parsedDi) && parsedDi > 0 ? Math.round(parsedDi) : undefined,
      customerName: draftCustomerName.trim() || undefined,
      workOrderNumber: draftWorkOrder.trim() || undefined,
      rewoundDate: draftRewoundDate.trim() || undefined,
      workshopStatus: draftWorkshopStatus,
      initialDiagnosis: draftInitialDiagnosis.trim() || undefined,
      personalNotes: draftPersonalNotes.trim() || undefined,
      workshopPhotos: draftPhotos,
    };
  };

  const handleSaveArrivalWorkshopLog = async () => {
    setSavingArrivalLog(true);
    try {
      if (onSaveWorkshopLog) {
        await onSaveWorkshopLog(motor, buildArrivalPatch());
        setIsEditingNameplate(false);
      } else if (onSavePersonalNotes) {
        await onSavePersonalNotes(motor, draftPersonalNotes);
      }
    } finally {
      setSavingArrivalLog(false);
    }
  };

  const handleSaveArrivalAndAdvance = async () => {
    await handleSaveArrivalWorkshopLog();
    setWorkflowStep('winding');
  };

  const handleSaveWindingBenchRecord = async () => {
    if (!onSaveWorkshopLog) return;
    setSavingWindingLog(true);
    try {
      const parsedKg = Number(draftCopperKg.replace(',', '.'));
      await onSaveWorkshopLog(motor, {
        wireUsedNote: draftWireUsed.trim() || undefined,
        materialsUsedNote: draftMaterialsUsed.trim() || undefined,
        copperWeightKg:
          Number.isFinite(parsedKg) && parsedKg > 0
            ? Math.round(parsedKg * 100) / 100
            : motor.copperWeightKg,
      });
    } finally {
      setSavingWindingLog(false);
    }
  };

  const triggerPhotoCaptureForStage = (stage: WorkshopPhotoStage) => {
    setPendingPhotoStage(stage);
    photoInputRef.current?.click();
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (draftPhotos.length >= 9) return;
      const compressedDataUrl = await compressWorkshopPhotoFile(file);
      const stagePreset =
        PHOTO_STAGE_PRESETS.find((p) => p.stage === pendingPhotoStage) ||
        PHOTO_STAGE_PRESETS[0];
      const finalLabel = customPhotoCaption.trim()
        ? `${stagePreset.shortLabel} · ${customPhotoCaption.trim()}`
        : stagePreset.defaultLabel;
      const newPhoto: WorkshopPhoto = {
        id: `ph-${Date.now().toString(36)}`,
        stage: pendingPhotoStage,
        label: finalLabel,
        dataUrl: compressedDataUrl,
        createdAt: new Date().toISOString(),
      };
      const updatedPhotos = [...draftPhotos, newPhoto];
      setDraftPhotos(updatedPhotos);
      setCustomPhotoCaption('');
      if (onSaveWorkshopLog) {
        await onSaveWorkshopLog(motor, {
          workshopPhotos: updatedPhotos,
          customerName: draftCustomerName.trim() || undefined,
          workOrderNumber: draftWorkOrder.trim() || undefined,
          personalNotes: draftPersonalNotes.trim() || undefined,
          workshopStatus: draftWorkshopStatus,
        });
      }
    } finally {
      e.target.value = '';
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    const updatedPhotos = draftPhotos.filter((p) => p.id !== photoId);
    setDraftPhotos(updatedPhotos);
    if (previewPhoto?.id === photoId) {
      setPreviewPhoto(null);
    }
    if (onSaveWorkshopLog) {
      await onSaveWorkshopLog(motor, {
        workshopPhotos: updatedPhotos,
      });
    }
  };

  const appendDiagnosticTag = (tag: string) => {
    setDraftInitialDiagnosis((prev) => {
      const parts = prev
        .split('·')
        .map((p) => p.trim())
        .filter(Boolean);
      const exists = parts.some((p) => p.toLowerCase() === tag.toLowerCase());
      if (exists) {
        return parts.filter((p) => p.toLowerCase() !== tag.toLowerCase()).join(' · ');
      }
      return [...parts, tag].join(' · ');
    });
  };

  const appendMaterialChip = (chip: string) => {
    setDraftMaterialsUsed((prev) => {
      if (prev.toLowerCase().includes(chip.toLowerCase())) return prev;
      const sep = prev.trim() ? ' · ' : '';
      return `${prev.trim()}${sep}${chip}`;
    });
  };

  const hasArrivalRecord = Boolean(
    motor.initialDiagnosis ||
      motor.personalNotes ||
      motor.customerName ||
      motor.workOrderNumber ||
      (motor.workshopPhotos && motor.workshopPhotos.length > 0)
  );
  const hasWindingRecord = Boolean(
    motor.wireUsedNote || motor.materialsUsedNote || motor.copperWeightKg
  );
  const hasSavedChecklist = Boolean(
    motor.benchTestChecklist?.testedAt || motor.workshopStatus === 'entregue'
  );

  const currentStepMeta =
    WORKFLOW_STEPS.find((s) => s.id === workflowStep) ?? WORKFLOW_STEPS[1];

  const activeStatusMeta = WORKSHOP_STATUS_OPTIONS.find(
    (s) => s.id === (motor.workshopStatus || draftWorkshopStatus)
  );

  const photosCountByStage = useMemo(() => {
    const counts = { antes: 0, durante: 0, depois: 0 };
    draftPhotos.forEach((p) => {
      const st = p.stage || 'antes';
      counts[st] = (counts[st] || 0) + 1;
    });
    return counts;
  }, [draftPhotos]);

  return (
    <div className="space-y-4 md:space-y-5 print-only-sheet min-w-0">
      {/* Print-Only Workshop Order Header */}
      <div className="hidden print:flex items-center justify-between pb-3 border-b-2 border-zinc-900">
        <div>
          <p className="text-xs font-bold text-zinc-900">
            BobinaPro — Roteiro e Ficha Técnica de Bancada
          </p>
          <p className="text-xs text-zinc-600">
            Emitido em {new Date().toLocaleDateString('pt-BR')} · Ordem de Rebobinamento
          </p>
        </div>
        <div className="text-right font-mono text-xs text-zinc-700">
          <span>
            OS: {motor.workOrderNumber || '__________'} · Cliente:{' '}
            {motor.customerName || '____________________'}
          </span>
        </div>
      </div>

      {/* Compact Identity Header + Fixed 4-Step Workflow Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0">
        <div className="p-4 md:p-5 space-y-3.5 min-w-0">
          {/* Top line: Back button (mobile/tablet) + origin & OS status + quick link to Calculadoras */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="no-print lg:hidden min-h-[40px] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors duration-150"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar</span>
                </button>
              )}

              {isLocal ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-100/90 dark:bg-amber-500/20 text-[11px] font-semibold text-amber-950 dark:text-amber-300">
                  <HardDrive className="w-3 h-3 shrink-0" />
                  <span>Minha Oficina</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-100/90 dark:bg-emerald-500/20 text-[11px] font-semibold text-emerald-900 dark:text-emerald-300">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>Banco Validado</span>
                </span>
              )}

              {isLocal && activeStatusMeta && (
                <span
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${activeStatusMeta.badgeClass}`}
                >
                  {activeStatusMeta.label}
                </span>
              )}

              {(motor.workOrderNumber || motor.customerName) && (
                <span className="text-xs font-mono font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                  {motor.workOrderNumber ? `OS #${motor.workOrderNumber}` : ''}
                  {motor.workOrderNumber && motor.customerName ? ' · ' : ''}
                  {motor.customerName || ''}
                </span>
              )}

              <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                {motor.phaseType === 'trifasico' ? '3~' : '1~'} · Carc. {motor.frame} ·{' '}
                {motor.frequencyHz} Hz
              </span>
            </div>

            <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
              {onOpenCalculators && (
                <button
                  type="button"
                  onClick={() => onOpenCalculators('wire-stock')}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300/90 dark:border-amber-700/70 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="Abrir Central de Calculadoras com os dados deste motor"
                >
                  <Calculator className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Calculadoras</span>
                </button>
              )}

              {onShareMotorRecord && (
                <button
                  type="button"
                  onClick={() => onShareMotorRecord(motor)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="Compartilhar resumo completo da ficha e histórico (WhatsApp / Texto)"
                >
                  <Share2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Compartilhar</span>
                </button>
              )}

              {onExportSingleMotor && (
                <button
                  type="button"
                  onClick={() => onExportSingleMotor(motor)}
                  className="min-h-[38px] px-2.5 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-xl inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="Exportar registro completo deste motor em arquivo .json"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Exportar</span>
                </button>
              )}

              {isLocal && onSendForReview && (
                <button
                  type="button"
                  onClick={() => onSendForReview(motor)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="Enviar para avaliação no banco oficial"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              )}
              {isLocal && onDeleteLocal && (
                <button
                  type="button"
                  onClick={() => onDeleteLocal(motor)}
                  className="min-h-[38px] min-w-[38px] p-1.5 text-rose-600 dark:text-rose-400 bg-white dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center justify-center cursor-pointer transition-colors duration-150"
                  title="Excluir registro local"
                  aria-label="Excluir registro local"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Title + Large Primary CTA ("Usar este motor / Iniciar rebobinamento") */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 min-w-0">
            <div className="min-w-0">
              <h2 className="text-lg md:text-xl font-bold text-zinc-900 dark:text-zinc-100 tracking-tight leading-snug min-w-0 break-words tabular-nums">
                {motor.brand} {motor.model} — {motor.powerCv} CV ({motor.poles} Polos · {motor.rpm} RPM)
              </h2>
              <p className="mt-0.5 text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                Tensão {motor.voltage}
                {motor.currentA ? ` · In ${motor.currentA}` : ''} · Carcaça {motor.frame}
                {motor.coreLengthMm
                  ? ` · Pacote ${motor.coreLengthMm}×${motor.boreDiameterMm || '—'} mm`
                  : ''}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              {!isLocal && (onStartRewinding || onSaveCopyToLocal) && (
                <button
                  type="button"
                  disabled={startingRewinding}
                  onClick={async () => {
                    if (onStartRewinding) {
                      setStartingRewinding(true);
                      try {
                        await onStartRewinding(motor);
                        setWorkflowStep('arrival');
                      } finally {
                        setStartingRewinding(false);
                      }
                    } else if (onSaveCopyToLocal) {
                      onSaveCopyToLocal(motor);
                    }
                  }}
                  className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-amber-600 hover:bg-amber-700 active:scale-[0.99] rounded-xl shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-all duration-150"
                  title="Criar Ordem de Serviço na Minha Oficina com os dados deste motor e iniciar o roteiro de bancada"
                >
                  {startingRewinding ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Wrench className="w-4 h-4 shrink-0" />
                  )}
                  <span>Usar este Motor / Iniciar Rebobinamento</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}

              {!isLocal && onSaveCopyToLocal && onStartRewinding && (
                <button
                  type="button"
                  onClick={() => onSaveCopyToLocal(motor)}
                  className="min-h-[44px] px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="Personalizar dados antes de salvar na Minha Oficina"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Personalizar Cópia</span>
                </button>
              )}

              {isLocal && onEditLocal && (
                <button
                  type="button"
                  onClick={() => onEditLocal(motor)}
                  className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Editar Dados</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Imprimir</span>
              </button>

              <button
                type="button"
                onClick={() => setJsonModalOpen(true)}
                className="min-h-[44px] px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
              >
                <Braces className="w-3.5 h-3.5 shrink-0" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          {/* Immediate 4-Column Key Bench Data Strip (Passo + Bitola + Espiras + Ranhuras/Ligação) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-zinc-200/90 dark:border-zinc-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-zinc-200/90 dark:divide-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/60">
            <div className="px-3.5 py-2.5 min-w-0">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Passo de Bobina
              </span>
              <span className="font-mono text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 tabular-nums block truncate">
                {motor.pitch}
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block truncate">
                {motor.windingType || 'Concêntrico / Imbricado'}
              </span>
            </div>

            <div className="px-3.5 py-2.5 min-w-0">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Bitola / Fio
              </span>
              <span className="font-mono text-base sm:text-lg font-bold text-amber-800 dark:text-amber-400 tabular-nums block truncate">
                {motor.wireUsedNote || motor.wireAwg}
              </span>
              <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 block truncate">
                {motor.wireMm ? motor.wireMm : motor.copperWeightKg ? `${motor.copperWeightKg.toFixed(2)} kg Cu` : 'Padrão de fábrica'}
              </span>
            </div>

            <div className="px-3.5 py-2.5 min-w-0">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Espiras / Bobina
              </span>
              <span className="font-mono text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 tabular-nums block truncate">
                {motor.turnsPerCoil}
              </span>
              <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 block truncate">
                {motor.groupsPerPhase ?? motor.poles} grupos/fase
              </span>
            </div>

            <div className="px-3.5 py-2.5 min-w-0">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
                Ranhuras / Ligação
              </span>
              <span className="font-mono text-base sm:text-lg font-bold text-zinc-950 dark:text-zinc-50 tabular-nums block truncate">
                {motor.slots}R · {motor.leadsCount} pontas
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block truncate">
                Interna: {motor.internalConnection || 'Série'}
              </span>
            </div>
          </div>

          {/* Local Motor Quick Status Bar, Status History Trail & "Novo Serviço a partir deste Motor" */}
          {isLocal && (
            <div className="no-print pt-3 border-t border-zinc-200/80 dark:border-zinc-800 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-1">
                    Status:
                  </span>
                  {WORKSHOP_STATUS_OPTIONS.map((st) => {
                    const active = (motor.workshopStatus || draftWorkshopStatus) === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleQuickStatusSwitch(st.id)}
                        className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer transition-colors duration-150 ${
                          active
                            ? st.badgeClass
                            : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>

                {onDuplicateForNewService && (
                  <button
                    type="button"
                    onClick={() => onDuplicateForNewService(motor)}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/80 hover:bg-amber-200/80 dark:hover:bg-amber-900/60 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    title="Criar uma nova Ordem de Serviço para outro motor igual, aproveitando os dados técnicos, bitola e materiais usados"
                  >
                    <CopyPlus className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span>Iniciar Novo Rebobinamento com este Modelo</span>
                  </button>
                )}
              </div>

              {motor.workshopStatusHistory && motor.workshopStatusHistory.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Histórico de status:
                  </span>
                  {motor.workshopStatusHistory.map((entry, idx) => {
                    const meta =
                      WORKSHOP_STATUS_OPTIONS.find((s) => s.id === entry.status) ||
                      WORKSHOP_STATUS_OPTIONS[0];
                    return (
                      <React.Fragment key={`${entry.status}-${entry.changedAt}-${idx}`}>
                        {idx > 0 && (
                          <span className="text-zinc-400 dark:text-zinc-500">→</span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 font-mono">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {meta.shortLabel}
                          </span>
                          <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                            ({new Date(entry.changedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})
                          </span>
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* MEMÓRIA DA SUA OFICINA: Recalls previous jobs on this same motor model/frame/power */}
          {similarPastRecords.length > 0 && (
            <div className="no-print p-3.5 rounded-xl bg-amber-50/85 dark:bg-amber-950/35 border border-amber-300/90 dark:border-amber-800/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-950 dark:text-amber-200">
                  <History className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>
                    Memória da Sua Oficina: Você já tem {similarPastRecords.length}{' '}
                    {similarPastRecords.length === 1
                      ? 'registro anterior deste motor'
                      : 'registros anteriores deste motor'}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-amber-800 dark:text-amber-300">
                  {motor.powerCv} CV · {motor.poles}P · Carc. {motor.frame}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {similarPastRecords.map((rec) => {
                  const recStatus =
                    WORKSHOP_STATUS_OPTIONS.find((s) => s.id === rec.workshopStatus) ||
                    WORKSHOP_STATUS_OPTIONS[0];
                  return (
                    <div
                      key={rec.id}
                      className="p-2.5 rounded-lg bg-white/95 dark:bg-zinc-900/90 border border-amber-200/90 dark:border-amber-800/60 flex flex-col justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {rec.customerName || rec.brand} {rec.workOrderNumber ? `(OS #${rec.workOrderNumber})` : ''}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${recStatus.badgeClass}`}
                          >
                            {recStatus.shortLabel}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-zinc-700 dark:text-zinc-300 flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>Fio usado: {rec.wireUsedNote || rec.wireAwg}</span>
                          {rec.rewoundDate && <span>· Data: {rec.rewoundDate}</span>}
                        </div>
                        {rec.materialsUsedNote && (
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 truncate">
                            Mat.: {rec.materialsUsedNote}
                          </p>
                        )}
                        {rec.personalNotes && (
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-1 italic">
                            &ldquo;{rec.personalNotes.replace(/\s+/g, ' ')}&rdquo;
                          </p>
                        )}
                      </div>

                      {onSelectMotorId && (
                        <button
                          type="button"
                          onClick={() => onSelectMotorId(rec.id)}
                          className="self-start min-h-[30px] px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/40 hover:bg-amber-200/80 dark:hover:bg-amber-900/60 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <span>Abrir este registro</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Roteiro de Trabalho Banner + Fixed 4-Step Bar (grid-cols-4, zero truncation) */}
        <div className="no-print px-4 md:px-5 py-2 bg-zinc-100/80 dark:bg-zinc-950/70 border-t border-zinc-200/90 dark:border-zinc-800 flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
          <span className="font-semibold text-zinc-800 dark:text-zinc-200">
            Roteiro de Bancada ({currentStepMeta.stepNum}/4): {currentStepMeta.label}
          </span>
          <span className="hidden sm:inline truncate">{currentStepMeta.subtitle}</span>
        </div>

        <div
          role="tablist"
          aria-label="Roteiro de trabalho do motor: da chegada até a entrega"
          className="no-print grid grid-cols-4 border-t border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40"
        >
          {WORKFLOW_STEPS.map((step) => {
            const Icon = step.icon;
            const active = workflowStep === step.id;
            const stepHasData =
              (step.id === 'arrival' && hasArrivalRecord) ||
              (step.id === 'winding' && hasWindingRecord) ||
              (step.id === 'delivery' && hasSavedChecklist);

            return (
              <button
                key={step.id}
                id={`tab-${step.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${step.id}`}
                onClick={() => setWorkflowStep(step.id)}
                className={`min-h-[54px] sm:min-h-[50px] px-1 py-2 text-[11px] sm:text-xs font-semibold border-b-2 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 cursor-pointer transition-colors duration-150 ${
                  active
                    ? 'border-amber-600 dark:border-amber-400 bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200 hover:bg-zinc-100/60 dark:hover:bg-zinc-900/50'
                }`}
              >
                <div className="inline-flex items-center gap-1">
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0 tabular-nums ${
                      active
                        ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-zinc-950'
                        : stepHasData
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {step.stepNum}
                  </span>
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 hidden sm:inline ${
                      active ? 'text-amber-600 dark:text-amber-400' : ''
                    }`}
                  />
                </div>
                <span className="whitespace-nowrap leading-tight inline-flex items-center gap-0.5">
                  <span>{step.label}</span>
                  {stepHasData && (
                    <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      ✓
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* STEP 1: CHEGADA (1.1 Placa Manual/OCR, 1.2 Cliente/OS, 1.3 Diag., 1.4 Fotos) */}
      {/* ================================================================= */}
      <div
        id="panel-arrival"
        role="tabpanel"
        aria-labelledby="tab-arrival"
        className={`no-print-in-diagram-mode ${
          workflowStep === 'arrival' ? 'space-y-4 md:space-y-5' : 'hidden'
        }`}
      >
        {/* 1.1 Dados da Placa (Manual ou OCR pela Câmera) */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-zinc-200/90 dark:border-zinc-800">
            <div>
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
                Etapa 1.1 · Chegada do Motor na Bancada
              </span>
              <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                Dados da Placa (Manual ou Leitura OCR pela Câmera)
              </h3>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2">
              {onOpenScanner && (
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/80 hover:bg-amber-200/80 dark:hover:bg-amber-900/70 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                  title="Fotografar a placa de identificação do motor para leitura automática OCR"
                >
                  <Camera className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Ler Placa (OCR)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsEditingNameplate((v) => !v)}
                className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                  isEditingNameplate
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>{isEditingNameplate ? 'Fechar Edição da Placa' : 'Editar Placa Manual'}</span>
              </button>

              <button
                type="button"
                onClick={() => setWorkflowStep('winding')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
              >
                <span>2. Ir p/ Bobinagem</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Read-only 4-card summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400 block">Potência / Rotação</span>
              <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100 text-sm tabular-nums mt-0.5 block">
                {draftPowerCv || motor.powerCv} CV · {draftRpm || motor.rpm} RPM
              </span>
            </div>
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400 block">Tensão / Corrente</span>
              <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100 text-sm tabular-nums mt-0.5 block">
                {draftVoltage || motor.voltage} {draftCurrentA ? `· ${draftCurrentA}` : ''}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400 block">Carcaça / Polos</span>
              <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100 text-sm tabular-nums mt-0.5 block">
                {draftFrame || motor.frame} · {draftPoles || motor.poles} Polos
              </span>
            </div>
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400 block">Pacote (L × Di)</span>
              <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100 text-sm tabular-nums mt-0.5 block">
                {draftCoreLengthMm ? `${draftCoreLengthMm} mm` : '—'} ×{' '}
                {draftBoreDiameterMm ? `${draftBoreDiameterMm} mm` : '—'}
              </span>
            </div>
          </div>

          {/* Inline Manual Nameplate Editor */}
          {isEditingNameplate && (
            <div className="no-print p-3.5 sm:p-4 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-300/80 dark:border-amber-800/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
                  Ajustar Dados da Placa e Pacote Magnético (Salvo na Minha Oficina)
                </span>
                {isLocal && onEditLocal && (
                  <button
                    type="button"
                    onClick={() => onEditLocal(motor)}
                    className="text-xs font-semibold text-amber-800 dark:text-amber-300 underline cursor-pointer"
                  >
                    Abrir Editor Completo (Passo/Espiras/Fio)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Fabricante
                  </label>
                  <input
                    type="text"
                    value={draftBrand}
                    onChange={(e) => setDraftBrand(e.target.value)}
                    placeholder="WEG"
                    className="w-full min-h-[38px] px-2.5 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Modelo / Linha
                  </label>
                  <input
                    type="text"
                    value={draftModel}
                    onChange={(e) => setDraftModel(e.target.value)}
                    placeholder="W22 IR3"
                    className="w-full min-h-[38px] px-2.5 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Carcaça (ABNT/IEC)
                  </label>
                  <input
                    type="text"
                    value={draftFrame}
                    onChange={(e) => setDraftFrame(e.target.value)}
                    placeholder="90S"
                    className="w-full min-h-[38px] px-2.5 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Potência (CV)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draftPowerCv}
                    onChange={(e) => setDraftPowerCv(e.target.value)}
                    placeholder="2"
                    className="w-full min-h-[38px] px-2.5 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Polos / RPM
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={draftPoles}
                      onChange={(e) => setDraftPoles(e.target.value)}
                      placeholder="4"
                      title="Polos"
                      className="w-full min-h-[38px] px-2 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={draftRpm}
                      onChange={(e) => setDraftRpm(e.target.value)}
                      placeholder="1740"
                      title="RPM"
                      className="w-full min-h-[38px] px-2 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                    />
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Tensão Nominal (V)
                  </label>
                  <input
                    type="text"
                    value={draftVoltage}
                    onChange={(e) => setDraftVoltage(e.target.value)}
                    placeholder="220/380 V"
                    className="w-full min-h-[38px] px-2.5 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Corrente In (A)
                  </label>
                  <input
                    type="text"
                    value={draftCurrentA}
                    onChange={(e) => setDraftCurrentA(e.target.value)}
                    placeholder="5,8 / 3,4 A"
                    className="w-full min-h-[38px] px-2.5 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Pacote L (mm)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={draftCoreLengthMm}
                    onChange={(e) => setDraftCoreLengthMm(e.target.value)}
                    placeholder="95"
                    className="w-full min-h-[38px] px-2.5 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Diâmetro Di (mm)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={draftBoreDiameterMm}
                    onChange={(e) => setDraftBoreDiameterMm(e.target.value)}
                    placeholder="85"
                    className="w-full min-h-[38px] px-2.5 font-mono bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 1.2 Cliente / OS (Opcional), 1.3 Diagnóstico Inicial & 1.4 Fotos de Entrada */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-zinc-200/90 dark:border-zinc-800">
            <div>
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
                Etapas 1.2 · 1.3 · 1.4 — Ordem de Serviço, Diagnóstico Inicial e Fotos de Entrada
              </span>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                Cliente / OS (Opcional), Causa da Queima e Fotos (Antes, Durante e Depois)
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                {isLocal
                  ? 'Tudo o que você registrar aqui fica salvo offline no histórico de Minha Oficina.'
                  : 'Preencha e clique em Salvar para criar automaticamente o registro deste serviço em Minha Oficina.'}
              </p>
            </div>

            <div className="no-print flex flex-wrap items-center gap-1.5">
              {WORKSHOP_STATUS_OPTIONS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDraftWorkshopStatus(st.id)}
                  className={`min-h-[34px] px-2.5 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer transition-colors duration-150 ${
                    draftWorkshopStatus === st.id
                      ? st.badgeClass
                      : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* 1.2 Customer, OS Number & Date Row */}
          <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                1.2 Cliente / Empresa (Opcional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={draftCustomerName}
                onChange={(e) => setDraftCustomerName(e.target.value)}
                placeholder="Ex: Frigorífico São João / Bomba 2"
                className="w-full min-h-[42px] px-3 text-xs bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Nº da Ordem de Serviço / OS (Opcional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={draftWorkOrder}
                onChange={(e) => setDraftWorkOrder(e.target.value)}
                placeholder="Ex: 2026-0418"
                className="w-full min-h-[42px] px-3 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Data de Entrada na Oficina
              </label>
              <input
                type="date"
                value={draftRewoundDate}
                onChange={(e) => setDraftRewoundDate(e.target.value)}
                className="w-full min-h-[42px] px-3 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 tabular-nums"
              />
            </div>
          </div>

          {/* 1.3 Diagnóstico Inicial de Chegada (1-Tap Toggle Chips + Quick Input + Free Notes) */}
          <div className="no-print space-y-2.5 pt-1">
            <div>
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                1.3 Diagnóstico Inicial Simples (Toque nos defeitos constatados na chegada ou digite abaixo):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ARRIVAL_DIAGNOSTICS.map((tag) => {
                  const isSelected = draftInitialDiagnosis
                    .toLowerCase()
                    .includes(tag.toLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => appendDiagnosticTag(tag)}
                      className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150 ${
                        isSelected
                          ? 'bg-amber-600 text-white border-amber-600 dark:bg-amber-500 dark:text-zinc-950 dark:border-amber-500 shadow-2xs'
                          : 'text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 border-zinc-300/80 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {isSelected ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span>{tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Resumo do Diagnóstico Inicial (Causa da Queima / Defeito de Entrada)
              </label>
              <input
                type="text"
                maxLength={300}
                value={draftInitialDiagnosis}
                onChange={(e) => setDraftInitialDiagnosis(e.target.value)}
                placeholder="Ex: Queima por falta de fase · Rolamento dianteiro travado"
                className="w-full min-h-[42px] px-3 text-xs font-medium bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Anotações Livres da Desmontagem (Lado de saída dos cabos, estado do pacote, calços, rolamentos)
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={draftPersonalNotes}
                onChange={(e) => setDraftPersonalNotes(e.target.value)}
                placeholder="Ex: Ligação original saía pelo lado do ventilador; camada dupla c/ calço de bambu; rolamentos 6205-ZZ e 6204-ZZ..."
                className="w-full p-3.5 text-sm bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors duration-150"
              />
            </div>
          </div>

          {/* 1.4 Fotos de Entrada (Antes, Durante, Depois) */}
          <div className="no-print pt-3 border-t border-zinc-200/80 dark:border-zinc-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    1.4 Fotos de Entrada e Evolução: Antes, Durante e Depois (Offline · {draftPhotos.length}/9)
                  </span>
                </h4>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Fotografe o motor na chegada (placa e ligação antes de cortar), durante a isolação e depois de pronto.
                </p>
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoFileSelected}
                className="hidden"
              />
            </div>

            {/* 3 Direct Capture Buttons: Antes / Durante / Depois + Optional Caption */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-4">
                <input
                  type="text"
                  maxLength={60}
                  value={customPhotoCaption}
                  onChange={(e) => setCustomPhotoCaption(e.target.value)}
                  placeholder="Legenda opcional (ex: Lado ventilador)"
                  className="w-full min-h-[40px] px-3 text-xs bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="sm:col-span-8 grid grid-cols-3 gap-2">
                {PHOTO_STAGE_PRESETS.map((preset) => {
                  const count = photosCountByStage[preset.stage] || 0;
                  return (
                    <button
                      key={preset.stage}
                      type="button"
                      disabled={draftPhotos.length >= 9}
                      onClick={() => triggerPhotoCaptureForStage(preset.stage)}
                      className={`min-h-[42px] px-2.5 py-2 text-xs font-bold rounded-xl border inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors duration-150 ${preset.badgeClass}`}
                    >
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span>+ {preset.shortLabel}</span>
                      {count > 0 && (
                        <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-md bg-black/10 dark:bg-white/10">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {draftPhotos.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {draftPhotos.map((ph) => {
                  const st = ph.stage || 'antes';
                  const stageMeta =
                    PHOTO_STAGE_PRESETS.find((p) => p.stage === st) || PHOTO_STAGE_PRESETS[0];
                  return (
                    <div
                      key={ph.id}
                      className="group relative rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-950"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(ph)}
                        className="w-full text-left cursor-pointer block"
                      >
                        <div className="relative">
                          <img
                            src={ph.dataUrl}
                            alt={ph.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-28 object-cover"
                          />
                          <span
                            className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border shadow-xs ${stageMeta.badgeClass}`}
                          >
                            {stageMeta.shortLabel}
                          </span>
                        </div>
                        <div className="p-2 bg-white dark:bg-zinc-900">
                          <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 truncate block">
                            {ph.label}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                            {new Date(ph.createdAt).toLocaleDateString('pt-BR')}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(ph.id)}
                        className="absolute top-1.5 right-1.5 min-h-[30px] min-w-[30px] rounded-lg bg-zinc-950/80 text-white hover:bg-rose-600 inline-flex items-center justify-center cursor-pointer"
                        aria-label={`Remover foto ${ph.label}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-4 text-center text-xs text-zinc-500 dark:text-zinc-400 flex items-center justify-center gap-2">
                <ImageIcon className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>
                  Nenhuma foto de entrada registrada. Toque em + Antes para fotografar o motor na chegada.
                </span>
              </div>
            )}
          </div>

          {/* Save Arrival Log Action + Linear Advance to Step 2 */}
          <div className="no-print pt-3 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
              {draftPersonalNotes.length}/2000 caracteres · Salvo 100% offline na Minha Oficina
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={savingArrivalLog}
                onClick={handleSaveArrivalWorkshopLog}
                className="min-h-[44px] px-4 py-2.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors duration-150"
              >
                {savingArrivalLog ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>Salvar Chegada</span>
              </button>

              <button
                type="button"
                disabled={savingArrivalLog}
                onClick={handleSaveArrivalAndAdvance}
                className="min-h-[44px] px-5 py-2.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors duration-150"
              >
                {savingArrivalLog ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Salvar Chegada e Ir p/ 2. Bobinagem</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Common Faults & Mechanical Diagnostics for this Carcaça */}
        <CommonFaultsSection motor={motor} />

        {/* Bottom Step Thumb Navigation */}
        <div className="no-print flex items-center justify-end pt-1">
          <button
            type="button"
            onClick={() => setWorkflowStep('winding')}
            className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
          >
            <span>Avançar para Etapa 2: Bobinagem</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* STEP 2: BOBINAGEM (Dados de Corte, Fio, Bitola e Materiais Usados) */}
      {/* ================================================================= */}
      <div
        id="panel-winding"
        role="tabpanel"
        aria-labelledby="tab-winding"
        className={`no-print-in-diagram-mode ${
          workflowStep === 'winding'
            ? 'space-y-4 md:space-y-5'
            : 'hidden print:block space-y-4'
        }`}
      >
        {/* 2x2 High-Contrast Primary Winding Metrics Card */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
          <div className="px-4 sm:px-5 py-3 bg-zinc-50/80 dark:bg-zinc-950/40 border-b border-zinc-200/90 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Etapa 2 do Roteiro · Corte, Formas, Bitola e Materiais Usados
              </span>
            </div>
            {onOpenCalculators && (
              <button
                type="button"
                onClick={() => onOpenCalculators('wire-stock')}
                className="no-print min-h-[34px] px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-700/70 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Converter Bitola / Estoque</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 divide-x divide-y divide-zinc-200/90 dark:divide-zinc-800">
            <div className="p-4 sm:p-5">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                Passo de Bobina
              </span>
              <span className="mt-1.5 text-xl sm:text-2xl font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums block break-words">
                {motor.pitch}
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 block">
                {motor.windingType || 'Imbricado / Concêntrico'}
              </span>
            </div>

            <div className="p-4 sm:p-5">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                Espiras por Bobina
              </span>
              <span className="mt-1.5 text-xl sm:text-2xl font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums block break-words">
                {motor.turnsPerCoil}
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 block">
                {motor.groupsPerPhase ?? motor.poles} grupos/fase ·{' '}
                {motor.coilsPerGroup ?? '—'} bob./grupo
              </span>
            </div>

            <div className="p-4 sm:p-5">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                Fio Original (Ficha)
              </span>
              <span className="mt-1.5 text-lg sm:text-xl font-mono font-bold text-amber-800 dark:text-amber-400 tabular-nums block break-words">
                {motor.wireAwg}
              </span>
              {motor.wireMm && (
                <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums block mt-0.5">
                  {motor.wireMm}
                </span>
              )}
              {motor.wireUsedNote && (
                <span className="mt-1.5 text-xs font-mono font-bold text-emerald-800 dark:text-emerald-300 block">
                  Usado na oficina: {motor.wireUsedNote}
                </span>
              )}
            </div>

            <div className="p-4 sm:p-5">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400 block">
                Ranhuras / Pontas
              </span>
              <span className="mt-1.5 text-xl sm:text-2xl font-mono font-bold text-zinc-950 dark:text-zinc-50 tabular-nums block">
                {motor.slots}R · {motor.leadsCount}P
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 block">
                Ligação interna: {motor.internalConnection || 'Série'}
              </span>
            </div>
          </div>
        </section>

        {/* Practical Bench Record: Actual Wire Gauge Used, Real Copper Weight & Materials Used */}
        {onSaveWorkshopLog && (
          <section className="no-print bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Bitolas e Materiais Realmente Usados neste Motor
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Anote a bitola do seu estoque, o peso real de cobre e os materiais aplicados (isolação, verniz, rolamentos, capacitor, cabos) para o app lembrar nos próximos serviços.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Bitola Realmente Usada (Principal e/ou Auxiliar)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={draftWireUsed}
                  onChange={(e) => setDraftWireUsed(e.target.value)}
                  placeholder={`Ex: ${motor.wireAwg} ou equivalente 2x AWG 22 + 1x AWG 23`}
                  className="w-full min-h-[42px] px-3 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Peso Real de Cobre (kg)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  maxLength={12}
                  value={draftCopperKg}
                  onChange={(e) => setDraftCopperKg(e.target.value)}
                  placeholder={
                    motor.copperWeightKg ? motor.copperWeightKg.toFixed(2) : 'Ex: 1.85'
                  }
                  className="w-full min-h-[42px] px-3 text-xs font-mono bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 tabular-nums"
                />
              </div>
            </div>

            {/* Quick Material Chips + Materials Input */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Materiais e Componentes Aplicados (Isolação, Verniz, Rolamentos, Capacitor, Cabos)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_MATERIALS_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => appendMaterialChip(chip)}
                    className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 border border-zinc-300/80 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-1 cursor-pointer transition-colors duration-150"
                  >
                    <Plus className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{chip}</span>
                  </button>
                ))}
              </div>
              <input
                type="text"
                maxLength={500}
                value={draftMaterialsUsed}
                onChange={(e) => setDraftMaterialsUsed(e.target.value)}
                placeholder="Ex: Poliéster 0,19mm + Nomex · Verniz WEG Lacktherm · Rolamentos 6205-2RS SKF · Cabo Silicone 2,5mm²"
                className="w-full min-h-[42px] px-3 text-xs bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                disabled={savingWindingLog}
                onClick={handleSaveWindingBenchRecord}
                className="w-full sm:w-auto min-h-[42px] px-5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors duration-150"
              >
                {savingWindingLog ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Salvar Bitola e Materiais Usados</span>
              </button>
            </div>
          </section>
        )}

        {/* Single-Phase Auxiliary Winding Card */}
        {(motor.phaseType === 'monofasico' || motor.auxPitch || motor.capacitorSpec) && (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 pb-2.5 border-b border-zinc-200/90 dark:border-zinc-800">
              Enrolamento Auxiliar (Partida) e Capacitor
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3.5 text-sm">
              <div className="min-w-0">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                  Passo Auxiliar
                </span>
                <span className="font-mono text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums break-words mt-0.5 block">
                  {motor.auxPitch || '—'}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                  Espiras Auxiliar
                </span>
                <span className="font-mono text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums break-words mt-0.5 block">
                  {motor.auxTurns || '—'}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                  Fio Auxiliar
                </span>
                <span className="font-mono text-base font-bold text-zinc-900 dark:text-zinc-100 tabular-nums break-words mt-0.5 block">
                  {motor.auxWireAwg || '—'}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                  Capacitor / Centrífugo
                </span>
                <span className="font-mono text-base font-bold text-amber-800 dark:text-amber-400 tabular-nums break-words mt-0.5 block">
                  {motor.capacitorSpec || '—'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Nameplate & Core + Complementary Winding Details */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5 min-w-0">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 pb-2.5 border-b border-zinc-200/90 dark:border-zinc-800">
              Dados da Placa e Pacote Magnético
            </h3>
            <dl className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
              <SpecRow
                label="Potência Nominal"
                value={`${motor.powerCv} CV ${motor.powerKw ? `(${motor.powerKw} kW)` : ''}`}
                mono
              />
              <SpecRow
                label="Polos / Rotação"
                value={`${motor.poles} Polos · ${motor.rpm} RPM`}
                mono
              />
              <SpecRow label="Tensão Nominal" value={motor.voltage} mono />
              <SpecRow
                label="Corrente Nominal"
                value={motor.currentA || 'Não informada'}
                mono
              />
              <SpecRow
                label="Comprimento do Pacote (L)"
                value={motor.coreLengthMm ? `${motor.coreLengthMm} mm` : '—'}
                mono
              />
              <SpecRow
                label="Diâmetro Interno (Di)"
                value={motor.boreDiameterMm ? `${motor.boreDiameterMm} mm` : '—'}
                mono
              />
              <SpecRow
                label="Classe de Isolação"
                value={
                  motor.insulationClass ? `Classe ${motor.insulationClass}` : 'Classe F'
                }
              />
            </dl>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 pb-2.5 border-b border-zinc-200/90 dark:border-zinc-800">
              Geometria de Bobinagem e Ligação
            </h3>
            <dl className="divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
              <SpecRow
                label="Tipo de Enrolamento"
                value={motor.windingType || 'Imbricado / Concêntrico'}
              />
              <SpecRow
                label="Grupos / Bobinas"
                value={`${motor.groupsPerPhase ?? motor.poles} grupos/fase · ${
                  motor.coilsPerGroup ?? '—'
                } bob./grupo`}
                mono
              />
              <SpecRow
                label="Ligação Interna dos Grupos"
                value={motor.internalConnection || 'Série'}
              />
              <SpecRow
                label="Peso de Cobre"
                value={
                  motor.copperWeightKg ? `${motor.copperWeightKg.toFixed(2)} kg` : '—'
                }
                mono
              />
            </dl>
          </div>
        </div>

        {/* Workshop Technical Notes */}
        {motor.notes && (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-2">
              Observações Técnicas da Ficha
            </h3>
            <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {motor.notes}
            </p>
          </div>
        )}

        {/* Bottom Step Thumb Navigation */}
        <div className="no-print grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setWorkflowStep('arrival')}
            className="min-h-[46px] px-4 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>1. Chegada & Fotos</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkflowStep('diagrams')}
            className="min-h-[46px] px-4 py-2.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
          >
            <span>3. Ver Esquemas</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* STEP 3: ESQUEMAS (Single Segmented Switcher -> Context Preserved)  */}
      {/* ================================================================= */}
      <div
        id="panel-diagrams"
        role="tabpanel"
        aria-labelledby="tab-diagrams"
        className={
          workflowStep === 'diagrams'
            ? 'space-y-4 min-w-0'
            : 'hidden print:block space-y-4'
        }
      >
        <div className="no-print bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 block">
                Etapa 3 do Roteiro · Esquemas de Inserção, Laços e Fechamento
              </span>
              <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
                {motor.slots} ranhuras · {motor.poles} polos · Passo {motor.pitch} · {motor.leadsCount} pontas · {motor.internalConnection || 'Série'}
              </span>
            </div>

            <button
              type="button"
              onClick={handlePrintDiagramOnly}
              className="min-h-[42px] px-3.5 py-2 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/80 rounded-xl hover:bg-amber-200/80 dark:hover:bg-amber-900/70 inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
              title="Abrir modo impressão ou salvar PDF apenas do esquema ativo com sua tabela de fechamento"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Imprimir Esquema / PDF</span>
            </button>
          </div>

          <div
            role="group"
            aria-label="Alternar entre os esquemas do motor sem perder contexto"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700 rounded-xl"
          >
            {(
              [
                { id: 'planified', label: '1. Planificado', sub: `${motor.slots} Ranhuras` },
                { id: 'closure', label: '2. Fechamento', sub: `${motor.leadsCount} Pontas` },
                { id: 'unifilar', label: '3. Unifilar', sub: 'Rede / Placa' },
                { id: 'multifilar', label: '4. Multifilar', sub: 'Grupos / Fases' },
              ] as const
            ).map((opt) => {
              const active = diagramMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDiagramMode(opt.id)}
                  className={`min-h-[46px] px-2 py-1.5 rounded-lg transition-colors duration-150 cursor-pointer flex flex-col items-center justify-center ${
                    active
                      ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-xs ring-1 ring-amber-500/40'
                      : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-white/50 dark:hover:bg-zinc-900/50'
                  }`}
                >
                  <span className="text-xs font-extrabold whitespace-nowrap">{opt.label}</span>
                  <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                    {opt.sub}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Both diagram engines remain mounted so switching tabs preserves zoom, pan, phase filter, and selected voltage */}
        <div className={diagramMode === 'planified' ? 'block' : 'hidden'}>
          <PlanifiedWindingDiagram
            motor={motor}
            onPrintDiagram={handlePrintDiagramOnly}
            activeDiagramMode={diagramMode}
            onSelectDiagramMode={setDiagramMode}
          />
        </div>

        <div className={diagramMode !== 'planified' ? 'block' : 'hidden'}>
          <WindingDiagrams
            motor={motor}
            controlledMode={
              diagramMode === 'closure'
                ? 'simplificado'
                : diagramMode === 'unifilar'
                ? 'unifilar'
                : 'multifilar'
            }
            selectedVoltageId={selectedVoltageId}
            onSelectVoltageId={setSelectedVoltageId}
            onPrintDiagram={handlePrintDiagramOnly}
            activeDiagramMode={diagramMode}
            onSelectDiagramMode={setDiagramMode}
          />
        </div>

        {/* Bottom Step Thumb Navigation */}
        <div className="no-print grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setWorkflowStep('winding')}
            className="min-h-[46px] px-4 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>2. Dados de Bobinagem</span>
          </button>
          <button
            type="button"
            onClick={() => setWorkflowStep('delivery')}
            className="min-h-[46px] px-4 py-2.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
          >
            <span>4. Testes & Entrega</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* STEP 4: ENTREGA (Checklist Pós-Rebobinamento | Ref. Megger | Orçamento) */}
      {/* ================================================================= */}
      <div
        id="panel-delivery"
        role="tabpanel"
        aria-labelledby="tab-delivery"
        className={`no-print-in-diagram-mode ${
          workflowStep === 'delivery'
            ? 'space-y-4 min-w-0'
            : 'hidden print:block space-y-4'
        }`}
      >
        <div className="no-print bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Etapa 4 do Roteiro · Ensaios Finais, Orçamento e Liberação para Entrega
            </span>
          </div>

          <div
            role="group"
            aria-label="Sub-etapas de entrega e ensaios"
            className="grid grid-cols-3 gap-1.5 p-1 bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700 rounded-xl"
          >
            {(
              [
                { id: 'checklist', label: 'Ensaios & Laudo', icon: ClipboardCheck },
                { id: 'megger-ref', label: 'Tabela Megger', icon: ShieldAlert },
                { id: 'quote', label: 'Orçamento / OS', icon: DollarSign },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = deliverySubTab === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDeliverySubTab(opt.id)}
                  className={`min-h-[42px] px-2 py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-colors duration-150 cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                      : 'text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 hidden sm:inline" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Render strictly ONE focused view at a time on screen */}
        {deliverySubTab === 'checklist' && onSaveTestChecklist && (
          <div className="no-print">
            <BenchTestChecklistTab
              motor={motor}
              onSaveChecklist={onSaveTestChecklist}
              onOpenQuoteTab={() => setDeliverySubTab('quote')}
            />
          </div>
        )}

        {deliverySubTab === 'megger-ref' && (
          <div className="no-print">
            <MeggerReferenceSection motor={motor} />
          </div>
        )}

        {deliverySubTab === 'quote' && (
          <div className="no-print">
            <QuickQuoteTab
              motor={motor}
              onSaveWorkshopLog={onSaveWorkshopLog}
            />
          </div>
        )}

        {/* Bottom Step Thumb Navigation */}
        <div className="no-print flex items-center justify-start pt-1">
          <button
            type="button"
            onClick={() => setWorkflowStep('diagrams')}
            className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Voltar para Etapa 3: Esquemas</span>
          </button>
        </div>

        {/* Print-Only Bench Sign-off Checklist */}
        <div className="hidden print:block border border-zinc-300 rounded-lg p-4 space-y-3">
          <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wide">
            Conferência Final de Bancada (Uso na Oficina)
          </h4>
          <div className="grid grid-cols-2 gap-2.5 text-xs text-zinc-800">
            <span>
              [{motor.benchTestChecklist?.coreCleanedAndTested ? 'X' : ' '}] Núcleo estator limpo e sem curto entre chapas
            </span>
            <span>
              [{motor.benchTestChecklist?.slotInsulationVerified ? 'X' : ' '}] Isolação de ranhura / entre fases conferida
            </span>
            <span>
              [{motor.benchTestChecklist?.leadsAndJumpersVerified ? 'X' : ' '}] Ligação interna e numeração das pontas conferida
            </span>
            <span>
              [{motor.benchTestChecklist?.meggerPhaseToGroundMohm ? 'X' : ' '}] Megômetro:{' '}
              {motor.benchTestChecklist?.meggerPhaseToGroundMohm
                ? `${motor.benchTestChecklist.meggerPhaseToGroundMohm} MΩ (${motor.benchTestChecklist.meggerTestVoltageV || '500 V'})`
                : '≥ valor de referência'}
            </span>
            <span>
              [{motor.benchTestChecklist?.varnishAndBakeCompleted ? 'X' : ' '}] Impregnação com verniz e estufa concluídas
            </span>
            <span>
              [{motor.benchTestChecklist?.noLoadCurrentU ? 'X' : ' '}] Teste em vazio:{' '}
              {motor.benchTestChecklist?.noLoadCurrentU
                ? `${motor.benchTestChecklist.noLoadCurrentU} / ${motor.benchTestChecklist.noLoadCurrentV || '—'} / ${motor.benchTestChecklist.noLoadCurrentW || '—'} A`
                : 'corrente por fase balanceada (_____ A)'}
            </span>
          </div>
          <div className="pt-3 border-t border-zinc-200 flex justify-between text-xs text-zinc-600 font-mono">
            <span>
              Bobinador: {motor.benchTestChecklist?.technicianName || '___________________________'}
            </span>
            <span>
              OS: {motor.workOrderNumber || motor.benchTestChecklist?.workOrderNumber || '____________'} · Data:{' '}
              {motor.benchTestChecklist?.testedAt
                ? new Date(motor.benchTestChecklist.testedAt).toLocaleDateString('pt-BR')
                : '____/____/______'}
            </span>
          </div>
        </div>
      </div>

      {/* Offline Workshop Photo Lightbox Modal */}
      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewPhoto.label}
          className="no-print fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="max-w-2xl w-full bg-zinc-900 border border-zinc-700 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">{previewPhoto.label}</h4>
                <p className="text-xs font-mono text-zinc-400">
                  Registrada em {new Date(previewPhoto.createdAt).toLocaleString('pt-BR')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-zinc-800 text-zinc-200 hover:bg-zinc-700 inline-flex items-center justify-center cursor-pointer"
                aria-label="Fechar visualização"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-zinc-950 flex items-center justify-center">
              <img
                src={previewPhoto.dataUrl}
                alt={previewPhoto.label}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      <MotorTechnicalJsonModal
        open={jsonModalOpen}
        title={`${motor.brand} ${motor.model} — ${motor.powerCv} CV (${motor.poles} Polos)`}
        spec={jsonModalOpen ? buildMotorTechnicalJson(motor) : null}
        onClose={() => setJsonModalOpen(false)}
      />
    </div>
  );
};

function SpecRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="py-2.5 flex items-center justify-between gap-4 min-w-0">
      <dt className="text-zinc-600 dark:text-zinc-400 shrink-0">{label}</dt>
      <dd
        className={`text-right font-semibold text-zinc-900 dark:text-zinc-100 break-words min-w-0 ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

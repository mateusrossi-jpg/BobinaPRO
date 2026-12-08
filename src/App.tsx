import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Database,
  Download,
  Edit3,
  HardDrive,
  Home,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  signInWithGoogleWorkspace,
  signOutAccount,
  testFirestoreConnection,
} from './lib/firebase';
import { useTheme } from './lib/theme';
import {
  LAST_BACKUP_STORAGE_KEY,
  buildMotorShareSummaryText,
  buildSingleMotorExportPayload,
  deleteLocalMotor,
  duplicateMotorForNewService,
  exportWorkshopBackup,
  importWorkshopBackup,
  isCommonBenchMotor,
  isUserAdmin,
  loadAllSubmissionsForAdmin,
  loadLocalMotors,
  loadValidatedMotors,
  reviewSubmission,
  saveLocalMotor,
  searchAndRankMotors,
  seedValidatedCatalogToFirestore,
  startRewindingFromCatalogMotor,
  submitMotorForEvaluation,
  updateLocalMotorCopperWeight,
  updateLocalMotorPersonalNotes,
  updateLocalMotorTestChecklist,
  updateLocalMotorWorkshopLog,
} from './services/motorService';
import type {
  BenchTestChecklist,
  CatalogSortBy,
  MotorSpec,
  MotorSubmission,
  NameplateOcrResult,
  SearchFilters,
  WorkshopPhoto,
  WorkshopPhotoStage,
  WorkshopStatus,
} from './types/motor';
import {
  CalculatorsHubView,
  type CalculatorToolId,
} from './components/CalculatorsHubView';
import {
  MotorDetailSheet,
  WORKSHOP_STATUS_OPTIONS,
  type WorkshopLogPatch,
} from './components/MotorDetailSheet';
import { MotorFormModal } from './components/MotorFormModal';
import { NameplateScannerModal } from './components/NameplateScannerModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SubmissionsAndCurationView } from './components/SubmissionsAndCurationView';

type ActiveTab = 'search' | 'local' | 'calculators' | 'curation';
type WorkshopHistoryFilter =
  | 'all'
  | 'em_bancada'
  | 'pronto'
  | 'concluidos'
  | 'garantia'
  | 'com_fotos'
  | 'com_checklist'
  | 'com_bitola_notas';
type WorkshopSortMode = 'recent' | 'customer' | 'power';

const RECENT_MOTORS_STORAGE_KEY = 'bobinapro_recent_motors';

function readRecentMotorIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_MOTORS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, 3);
  } catch {
    return [];
  }
}

const DEFAULT_FILTERS: SearchFilters = {
  query: '',
  brand: '',
  phaseType: 'all',
  poles: '',
  powerCv: '',
  slots: '',
  frame: '',
  sourceFilter: 'all',
  commonOnly: false,
  sortBy: 'relevance',
};

const CATALOG_PAGE_SIZE = 30;

const POWER_FILTER_PRESETS = [
  { id: '', label: 'Todas CV' },
  { id: '0.5-1', label: '0.5–1 CV' },
  { id: '1.5-2', label: '1.5–2 CV' },
  { id: '3-5', label: '3–5 CV' },
  { id: '7.5-10', label: '7.5–10 CV' },
  { id: '12.5-20', label: '12.5–20 CV' },
  { id: '25+', label: '25+ CV' },
] as const;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('search');

  const [validatedMotors, setValidatedMotors] = useState<MotorSpec[]>([]);
  const [localMotors, setLocalMotors] = useState<MotorSpec[]>([]);
  const [adminSubmissions, setAdminSubmissions] = useState<MotorSubmission[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [visibleCatalogCount, setVisibleCatalogCount] = useState<number>(CATALOG_PAGE_SIZE);
  const [workshopHistoryFilter, setWorkshopHistoryFilter] =
    useState<WorkshopHistoryFilter>('all');
  const [workshopSortMode, setWorkshopSortMode] = useState<WorkshopSortMode>('recent');
  const [showFullCatalog, setShowFullCatalog] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [selectedMotorId, setSelectedMotorId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [activeCalculatorTool, setActiveCalculatorTool] =
    useState<CalculatorToolId>('wire-stock');
  const [recentMotorIds, setRecentMotorIds] = useState<string[]>(() => readRecentMotorIds());

  const [scannerOpen, setScannerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingMotor, setEditingMotor] = useState<MotorSpec | null>(null);
  const [ocrPrefill, setOcrPrefill] = useState<NameplateOcrResult | null>(null);
  const [ocrBanner, setOcrBanner] = useState<string | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPhotoTarget, setQuickPhotoTarget] = useState<{
    motor: MotorSpec;
    stage: WorkshopPhotoStage;
  } | null>(null);
  const [quickEditMotorId, setQuickEditMotorId] = useState<string | null>(null);
  const [quickEditWire, setQuickEditWire] = useState('');
  const [quickEditMaterials, setQuickEditMaterials] = useState('');
  const [quickEditDiagnosis, setQuickEditDiagnosis] = useState('');
  const [quickEditSaving, setQuickEditSaving] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const { theme, toggleTheme } = useTheme();

  const admin = Boolean(user && isUserAdmin());

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [valList, locList] = await Promise.all([
        loadValidatedMotors(),
        loadLocalMotors(),
      ]);
      setValidatedMotors(valList);
      setLocalMotors(locList);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const refreshSubmissions = useCallback(async () => {
    if (!auth.currentUser || !isUserAdmin()) {
      setAdminSubmissions([]);
      return;
    }
    setLoadingSubmissions(true);
    try {
      const all = await loadAllSubmissionsForAdmin();
      setAdminSubmissions(all);
    } catch (err) {
      console.error('Erro ao carregar fila de curadoria:', err);
    } finally {
      setLoadingSubmissions(false);
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      refreshCatalog();
      refreshSubmissions();
    });
    return () => unsub();
  }, [refreshCatalog, refreshSubmissions]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (activeTab !== 'search' && activeTab !== 'local') {
          setActiveTab('search');
        }
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }

      if (!isEditable && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (activeTab !== 'search' && activeTab !== 'local') {
          setActiveTab('search');
        }
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeTab]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogleWorkspace();
      showToast('success', 'Sessão Google conectada com sucesso.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Não foi possível concluir o login.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    if (activeTab === 'curation') setActiveTab('search');
    showToast('success', 'Você saiu da conta.');
  };

  const recordRecentMotor = useCallback((motorId: string) => {
    setRecentMotorIds((prev) => {
      const next = [motorId, ...prev.filter((id) => id !== motorId)].slice(0, 3);
      try {
        window.localStorage.setItem(RECENT_MOTORS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota or private mode errors
      }
      return next;
    });
  }, []);

  const openMotorSheet = useCallback(
    (motorId: string, trackRecent = true) => {
      setSelectedMotorId(motorId);
      setMobileShowDetail(true);
      if (trackRecent) {
        recordRecentMotor(motorId);
      }
    },
    [recordRecentMotor]
  );

  const openCalculatorsTab = useCallback((toolId?: CalculatorToolId) => {
    if (toolId) {
      setActiveCalculatorTool(toolId);
    }
    setActiveTab('calculators');
  }, []);

  const resetToHub = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setShowFullCatalog(false);
    setShowAdvancedFilters(false);
    setOcrBanner(null);
    setOcrPrefill(null);
    setSelectedMotorId(null);
    setMobileShowDetail(false);
  }, []);

  const allMotors = useMemo(() => {
    return [...localMotors, ...validatedMotors];
  }, [localMotors, validatedMotors]);

  const recentMotors = useMemo(() => {
    const byId = new Map(allMotors.map((m) => [m.id, m]));
    return recentMotorIds
      .map((id) => byId.get(id))
      .filter((m): m is MotorSpec => Boolean(m))
      .slice(0, 3);
  }, [allMotors, recentMotorIds]);

  const effectiveFilters = useMemo<SearchFilters>(() => {
    if (activeTab === 'local') {
      return { ...filters, sourceFilter: 'local' };
    }
    return filters;
  }, [activeTab, filters]);

  const deferredFilters = useDeferredValue(effectiveFilters);

  useEffect(() => {
    setVisibleCatalogCount(CATALOG_PAGE_SIZE);
  }, [
    activeTab,
    filters.query,
    filters.brand,
    filters.phaseType,
    filters.poles,
    filters.powerCv,
    filters.slots,
    filters.frame,
    filters.commonOnly,
    filters.sortBy,
    workshopHistoryFilter,
    workshopSortMode,
  ]);

  const filteredMotors = useMemo(() => {
    const base = searchAndRankMotors(allMotors, deferredFilters);
    if (activeTab !== 'local') {
      return base;
    }
    const filtered =
      workshopHistoryFilter === 'all'
        ? base
        : base.filter((m) => {
            if (workshopHistoryFilter === 'em_bancada') {
              return !m.workshopStatus || m.workshopStatus === 'em_bancada';
            }
            if (workshopHistoryFilter === 'pronto') {
              return m.workshopStatus === 'pronto';
            }
            if (workshopHistoryFilter === 'concluidos') {
              return m.workshopStatus === 'entregue';
            }
            if (workshopHistoryFilter === 'garantia') {
              return m.workshopStatus === 'garantia';
            }
            if (workshopHistoryFilter === 'com_fotos') {
              return Boolean(m.workshopPhotos && m.workshopPhotos.length > 0);
            }
            if (workshopHistoryFilter === 'com_checklist') {
              return Boolean(m.benchTestChecklist?.testedAt);
            }
            if (workshopHistoryFilter === 'com_bitola_notas') {
              return Boolean(
                m.wireUsedNote ||
                  m.materialsUsedNote ||
                  m.initialDiagnosis ||
                  m.personalNotes
              );
            }
            return true;
          });

    if (deferredFilters.query.trim()) {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      if (workshopSortMode === 'power') {
        return b.powerCv - a.powerCv || a.brand.localeCompare(b.brand);
      }
      if (workshopSortMode === 'customer') {
        const custA = (a.customerName || a.workOrderNumber || 'zzz').toLowerCase();
        const custB = (b.customerName || b.workOrderNumber || 'zzz').toLowerCase();
        return custA.localeCompare(custB, 'pt-BR');
      }
      const dateA = a.rewoundDate || a.updatedAt || a.createdAt || '';
      const dateB = b.rewoundDate || b.updatedAt || b.createdAt || '';
      return dateB.localeCompare(dateA);
    });
  }, [allMotors, deferredFilters, activeTab, workshopHistoryFilter, workshopSortMode]);

  const visibleMotors = useMemo(() => {
    return filteredMotors.slice(0, visibleCatalogCount);
  }, [filteredMotors, visibleCatalogCount]);

  const selectedMotor = useMemo(() => {
    if (selectedMotorId) {
      const found = filteredMotors.find((m) => m.id === selectedMotorId);
      if (found) return found;
      const anyFound = allMotors.find((m) => m.id === selectedMotorId);
      if (anyFound && activeTab === 'search') return anyFound;
    }
    return filteredMotors[0] || null;
  }, [selectedMotorId, filteredMotors, allMotors, activeTab]);

  const availableBrands = useMemo(() => {
    const set = new Set<string>();
    allMotors.forEach((m) => set.add(m.brand));
    return Array.from(set).sort();
  }, [allMotors]);

  const availableSlots = useMemo(() => {
    const set = new Set<number>();
    allMotors.forEach((m) => {
      if (m.slots > 0) set.add(m.slots);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [allMotors]);

  const commonBenchMotors = useMemo(() => {
    return validatedMotors.filter((m) => isCommonBenchMotor(m)).slice(0, 6);
  }, [validatedMotors]);

  const handleApplyOcr = (ocr: NameplateOcrResult) => {
    setOcrPrefill(ocr);
    const nextFilters: SearchFilters = {
      ...DEFAULT_FILTERS,
      brand: ocr.brand || '',
      phaseType: ocr.phaseType || 'all',
      poles: ocr.poles ? String(ocr.poles) : '',
      powerCv: ocr.powerCv ? String(ocr.powerCv) : '',
      frame: ocr.frame || '',
    };
    setFilters(nextFilters);
    setActiveTab('search');
    setShowAdvancedFilters(true);

    const matches = searchAndRankMotors(allMotors, nextFilters);
    if (matches.length > 0) {
      openMotorSheet(matches[0].id);
      setOcrBanner(
        `Placa lida: ${ocr.brand || ''} ${ocr.powerCv ? `${ocr.powerCv} CV` : ''} ${
          ocr.poles ? `${ocr.poles}P` : ''
        } ${ocr.frame ? `Carcaça ${ocr.frame}` : ''}. ${matches.length} resultado(s) encontrado(s).`
      );
    } else {
      // Relax frame/brand to try broader match by CV + poles
      const relaxed = searchAndRankMotors(allMotors, {
        ...DEFAULT_FILTERS,
        powerCv: ocr.powerCv ? String(ocr.powerCv) : '',
        poles: ocr.poles ? String(ocr.poles) : '',
        phaseType: ocr.phaseType || 'all',
      });
      if (relaxed.length > 0) {
        setFilters({
          ...DEFAULT_FILTERS,
          powerCv: ocr.powerCv ? String(ocr.powerCv) : '',
          poles: ocr.poles ? String(ocr.poles) : '',
          phaseType: ocr.phaseType || 'all',
        });
        openMotorSheet(relaxed[0].id);
        setOcrBanner(
          `Nenhum cadastro exato para ${ocr.brand || 'este modelo'} carcaça ${
            ocr.frame || '—'
          }. Exibindo equivalentes por potência e polos, ou cadastre este motor localmente.`
        );
      } else {
        setOcrBanner(
          'Placa lida, mas este equipamento ainda não está no banco validado. Clique em "Cadastrar Motor" para salvar os dados preenchidos.'
        );
      }
    }
  };

  const handleRegisterFromNameplate = (ocr: NameplateOcrResult) => {
    setOcrPrefill(ocr);
    setEditingMotor(null);
    setFormOpen(true);
  };

  const handleSaveLocalOnly = async (
    payload: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const saved = await saveLocalMotor(payload, existingId);
    await refreshCatalog();
    openMotorSheet(saved.id);
    setOcrPrefill(null);
    setEditingMotor(null);
    showToast('success', 'Motor salvo localmente na sua oficina (acesso offline ativo).');
  };

  const handleSaveAndSubmit = async (
    payload: Omit<MotorSpec, 'id' | 'source' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => {
    const saved = await saveLocalMotor(payload, existingId);
    await submitMotorForEvaluation(payload, saved.id);
    await Promise.all([refreshCatalog(), refreshSubmissions()]);
    openMotorSheet(saved.id);
    setOcrPrefill(null);
    setEditingMotor(null);
    showToast(
      'success',
      'Motor salvo localmente e enviado para nossa avaliação de entrada no banco validado.'
    );
  };

  const handleSendExistingLocalForReview = async (motor: MotorSpec) => {
    try {
      if (!user) {
        await handleSignIn();
      }
      await submitMotorForEvaluation(motor, motor.id);
      await refreshSubmissions();
      showToast('success', 'Motor enviado para avaliação da equipe técnica.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao enviar motor para avaliação.'
      );
    }
  };

  const handleDeleteLocal = async (motor: MotorSpec) => {
    await deleteLocalMotor(motor.id);
    await refreshCatalog();
    setRecentMotorIds((prev) => {
      const next = prev.filter((id) => id !== motor.id);
      try {
        window.localStorage.setItem(RECENT_MOTORS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    if (selectedMotorId === motor.id) {
      setSelectedMotorId(null);
      setMobileShowDetail(false);
    }
    showToast('success', 'Cadastro local removido deste dispositivo.');
  };

  const handleSavePersonalNotes = async (motor: MotorSpec, personalNotes: string) => {
    const updated = await updateLocalMotorPersonalNotes(motor, personalNotes);
    await refreshCatalog();
    setSelectedMotorId(updated.id);
    recordRecentMotor(updated.id);
    showToast('success', 'Notas pessoais atualizadas no motor local.');
  };

  const handleSaveWorkshopLog = async (motor: MotorSpec, patch: WorkshopLogPatch) => {
    const wasLocal = motor.source === 'local';
    const updated = await updateLocalMotorWorkshopLog(motor, patch);
    await refreshCatalog();
    setSelectedMotorId(updated.id);
    recordRecentMotor(updated.id);
    showToast(
      'success',
      wasLocal
        ? 'Histórico da bancada (OS, fotos, notas e bitola usada) salvo em Minha Oficina.'
        : 'Ficha clonada e salva em Minha Oficina com seu registro de bancada.'
    );
  };

  const handleSaveCopperWeight = async (motor: MotorSpec, copperWeightKg: number) => {
    const updated = await updateLocalMotorCopperWeight(motor, copperWeightKg);
    await refreshCatalog();
    setSelectedMotorId(updated.id);
    showToast('success', `Peso de cobre (${copperWeightKg.toFixed(2)} kg) salvo na ficha local.`);
  };

  const handleSaveTestChecklist = async (motor: MotorSpec, checklist: BenchTestChecklist) => {
    const wasLocal = motor.source === 'local';
    const updated = await updateLocalMotorTestChecklist(motor, checklist);
    await refreshCatalog();
    setSelectedMotorId(updated.id);
    showToast(
      'success',
      wasLocal
        ? 'Checklist de testes pós-rebobinamento salvo no motor local.'
        : 'Cópia local criada na sua oficina com o checklist de testes registrado.'
    );
  };

  const handleReviewSubmission = async (
    sub: MotorSubmission,
    decision: 'approved' | 'rejected',
    note: string
  ) => {
    await reviewSubmission(sub, decision, note);
    await Promise.all([refreshSubmissions(), refreshCatalog()]);
  };

  const handleSeedCatalog = async () => {
    const count = await seedValidatedCatalogToFirestore();
    await refreshCatalog();
    showToast('success', `${count} motores validados sincronizados na nuvem.`);
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportWorkshopBackup();
      setLastBackupAt(payload.exportedAt);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bobinapro-oficina-backup-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(
        'success',
        `Backup seguro exportado com sucesso (${payload.localMotors.length} motor(es) salvos).`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Não foi possível exportar o backup local.'
      );
    }
  };

  const openQuickEditForMotor = (motor: MotorSpec, e: React.MouseEvent) => {
    e.stopPropagation();
    if (quickEditMotorId === motor.id) {
      setQuickEditMotorId(null);
      return;
    }
    setQuickEditMotorId(motor.id);
    setQuickEditWire(motor.wireUsedNote || motor.wireAwg || '');
    setQuickEditMaterials(motor.materialsUsedNote || '');
    setQuickEditDiagnosis(motor.initialDiagnosis || '');
  };

  const handleSaveQuickEditMotor = async (motor: MotorSpec, e: React.MouseEvent) => {
    e.stopPropagation();
    setQuickEditSaving(true);
    try {
      await updateLocalMotorWorkshopLog(motor, {
        wireUsedNote: quickEditWire.trim() || undefined,
        materialsUsedNote: quickEditMaterials.trim() || undefined,
        initialDiagnosis: quickEditDiagnosis.trim() || undefined,
      });
      await refreshCatalog();
      setQuickEditMotorId(null);
      showToast('success', 'Bitola, materiais e diagnóstico atualizados na Minha Oficina.');
    } finally {
      setQuickEditSaving(false);
    }
  };

  const handleQuickStatusChangeOnCard = async (
    motor: MotorSpec,
    nextStatus: WorkshopStatus,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    await updateLocalMotorWorkshopLog(motor, {
      workshopStatus: nextStatus,
    });
    await refreshCatalog();
    showToast('success', 'Status atualizado e registrado no histórico do motor.');
  };

  const triggerQuickPhotoForCard = (
    motor: MotorSpec,
    stage: WorkshopPhotoStage,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    setQuickPhotoTarget({ motor, stage });
    quickPhotoInputRef.current?.click();
  };

  const handleQuickPhotoFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const target = quickPhotoTarget;
    if (!file || !target) return;
    try {
      const existingPhotos = target.motor.workshopPhotos || [];
      if (existingPhotos.length >= 9) {
        showToast('error', 'Este motor já possui o limite de 9 fotos.');
        return;
      }
      const compressedDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Erro ao ler imagem.'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Imagem inválida.'));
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
              reject(new Error('Erro de compressão.'));
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.72));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });

      const stageLabel =
        target.stage === 'antes'
          ? 'Antes · Chegada / Entrada'
          : target.stage === 'durante'
          ? 'Durante · Bancada / Isolação'
          : 'Depois · Finalizado';
      const newPhoto: WorkshopPhoto = {
        id: `ph-${Date.now().toString(36)}`,
        stage: target.stage,
        label: stageLabel,
        dataUrl: compressedDataUrl,
        createdAt: new Date().toISOString(),
      };
      await updateLocalMotorWorkshopLog(target.motor, {
        workshopPhotos: [...existingPhotos, newPhoto],
      });
      await refreshCatalog();
      showToast('success', `Foto (${stageLabel}) adicionada ao histórico do motor!`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao salvar foto.'
      );
    } finally {
      setQuickPhotoTarget(null);
      e.target.value = '';
    }
  };

  const handleExportSingleMotor = (motor: MotorSpec) => {
    try {
      const payload = buildSingleMotorExportPayload(motor);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const slug = `${motor.brand}-${motor.model}-${motor.powerCv}cv`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const link = document.createElement('a');
      link.href = url;
      link.download = `bobinapro-motor-${slug || 'registro'}-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(
        'success',
        `Registro de ${motor.brand} ${motor.model} exportado em .json.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao exportar o registro do motor.'
      );
    }
  };

  const handleShareMotorRecord = async (motor: MotorSpec) => {
    const text = buildMotorShareSummaryText(motor);
    const title = `BobinaPro — ${motor.brand} ${motor.model} (${motor.powerCv} CV)`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text });
        showToast('success', 'Registro técnico compartilhado com sucesso.');
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      showToast(
        'success',
        'Resumo completo copiado! Cole no WhatsApp, bloco de notas ou envie ao cliente.'
      );
    } catch {
      showToast('error', 'Não foi possível copiar o resumo automaticamente.');
    }
  };

  const handleDuplicateForNewService = async (motor: MotorSpec) => {
    try {
      const created = await duplicateMotorForNewService(motor);
      await refreshCatalog();
      setActiveTab('local');
      openMotorSheet(created.id);
      showToast(
        'success',
        'Novo serviço criado na Minha Oficina reaproveitando dados, bitola e materiais deste motor!'
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao criar novo serviço a partir deste motor.'
      );
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingBackup(true);
    try {
      const rawText = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new Error('Arquivo JSON malformado. Selecione um backup válido do BobinaPro.');
      }
      const { motorsImported } = await importWorkshopBackup(parsed);
      await refreshCatalog();
      showToast(
        'success',
        `Backup importado: ${motorsImported} motor(es) restaurado(s).`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao importar o arquivo de backup.'
      );
    } finally {
      setImportingBackup(false);
      e.target.value = '';
    }
  };

  const handleStartRewindingFromCatalog = async (motor: MotorSpec) => {
    try {
      const created = await startRewindingFromCatalogMotor(motor);
      await refreshCatalog();
      openMotorSheet(created.id);
      showToast(
        'success',
        `Motor ${motor.brand} ${motor.model} (${motor.powerCv} CV) iniciado em Minha Oficina!`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao iniciar rebobinamento deste motor.'
      );
    }
  };

  const pendingAdminCount = adminSubmissions.filter((s) => s.status === 'pending').length;
  const activeAdvancedFiltersCount = [
    filters.brand,
    filters.poles,
    filters.powerCv,
    filters.slots,
    filters.frame,
    filters.commonOnly ? 'common' : '',
  ].filter(Boolean).length;
  const hasActiveAdvancedFilters = activeAdvancedFiltersCount > 0;
  const isSearching =
    filters.query.trim().length > 0 ||
    filters.phaseType !== 'all' ||
    hasActiveAdvancedFilters ||
    showFullCatalog;
  const hasAnyActiveFilter = Boolean(
    filters.query ||
      filters.brand ||
      filters.poles ||
      filters.powerCv ||
      filters.slots ||
      filters.frame ||
      filters.commonOnly ||
      filters.phaseType !== 'all'
  );
  const isHubMode = activeTab === 'search' && !isSearching;
  const isViewingDirectMotorFromHub = Boolean(isHubMode && mobileShowDetail && selectedMotor);
  const isEmptyLocalTab = activeTab === 'local' && localMotors.length === 0;
  const hideSearchOnMobile = Boolean(mobileShowDetail && selectedMotor);

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex flex-col bg-zinc-100 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 pb-22 md:pb-10">
      {/* Top Bar Contract: 3 zones */}
      <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200/90 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-5 md:px-6 h-14 flex items-center justify-between gap-3 md:gap-8 min-w-0">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('search');
              resetToHub();
            }}
            className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            BobinaPro
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('search');
                resetToHub();
              }}
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 cursor-pointer ${
                activeTab === 'search'
                  ? 'border-amber-600 dark:border-amber-500 text-zinc-950 dark:text-zinc-100 font-semibold'
                  : 'border-transparent hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              Início
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('local')}
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 cursor-pointer tabular-nums ${
                activeTab === 'local'
                  ? 'border-amber-600 dark:border-amber-500 text-zinc-950 dark:text-zinc-100 font-semibold'
                  : 'border-transparent hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              Minha Oficina ({localMotors.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calculators')}
              className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 cursor-pointer ${
                activeTab === 'calculators'
                  ? 'border-amber-600 dark:border-amber-500 text-zinc-950 dark:text-zinc-100 font-semibold'
                  : 'border-transparent hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              Calculadoras
            </button>
            {admin && (
              <button
                type="button"
                onClick={() => setActiveTab('curation')}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 cursor-pointer tabular-nums ${
                  activeTab === 'curation'
                    ? 'border-amber-600 dark:border-amber-500 text-zinc-950 dark:text-zinc-100 font-semibold'
                    : 'border-transparent hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                Curadoria ({pendingAdminCount})
              </button>
            )}
          </nav>

          {/* Zone 3: Theme switcher + primary account action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
              aria-pressed={theme === 'dark'}
              title={theme === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro de oficina'}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-zinc-800 bg-zinc-100 border border-zinc-300/90 hover:bg-zinc-200 dark:text-zinc-200 dark:bg-zinc-800 dark:border-zinc-700 dark:hover:bg-zinc-700 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-zinc-700" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
            </button>

            {!authReady ? (
              <span className="text-xs text-zinc-500 dark:text-zinc-500">...</span>
            ) : user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-zinc-800 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 border border-zinc-300/90 dark:border-zinc-700 rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                title="Sair da conta Google"
              >
                <span className="max-w-[110px] sm:max-w-[130px] truncate">
                  {user.displayName || user.email?.split('@')[0]}
                </span>
                <LogOut className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto z-50 sm:max-w-sm"
        >
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${
              toast.type === 'success'
                ? 'bg-emerald-900 border-emerald-700 text-white'
                : 'bg-rose-900 border-rose-700 text-white'
            }`}
          >
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3.5 sm:px-5 md:px-6 py-4 md:py-6 space-y-4 md:space-y-5">
        {(activeTab === 'search' || activeTab === 'local') && (
          <>
            {/* Compact Search & Filter Bar (hidden on mobile when inspecting a motor, hidden in empty Oficina, and hidden when viewing a direct recent motor from Hub) */}
            {!isEmptyLocalTab && !isViewingDirectMotorFromHub && (
              <section
                className={`no-print bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 md:p-5 space-y-3.5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0 ${
                  hideSearchOnMobile ? 'hidden lg:block' : 'block'
                }`}
              >
                {isHubMode && (
                  <div className="flex items-baseline justify-between gap-3 pb-0.5 min-w-0">
                    <div className="min-w-0">
                      <h1 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        Central da Bancada
                      </h1>
                      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
                        Busque por modelo, potência ou ranhuras, leia a placa ou acesse seus registros.
                      </p>
                    </div>
                  </div>
                )}

                {/* Row 1: Search input + Filters button on one line */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={filters.query}
                      onChange={(e) =>
                        setFilters((f) => ({ ...f, query: e.target.value }))
                      }
                      placeholder="Buscar fabricante, CV, polos, carcaça ou ranhuras..."
                      className="w-full min-h-[44px] pl-10 pr-9 text-sm bg-zinc-50 dark:bg-zinc-950 border border-zinc-300/90 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-500 rounded-xl focus:outline-none focus:bg-white dark:focus:bg-zinc-950 focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600 transition-colors duration-150"
                    />
                    {filters.query ? (
                      <button
                        type="button"
                        onClick={() => setFilters((f) => ({ ...f, query: '' }))}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 rounded-lg cursor-pointer"
                        aria-label="Limpar busca"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <kbd
                        aria-hidden="true"
                        title="Pressione / ou Ctrl+K para focar na busca"
                        className="hidden sm:inline-flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-md select-none pointer-events-none"
                      >
                        /
                      </kbd>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAdvancedFilters((v) => !v)}
                    aria-expanded={showAdvancedFilters}
                    className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-xl border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                      showAdvancedFilters || activeAdvancedFiltersCount > 0
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span>Filtros</span>
                    {activeAdvancedFiltersCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[11px] leading-none font-mono font-bold rounded-md bg-amber-500 text-zinc-950 tabular-nums">
                        {activeAdvancedFiltersCount}
                      </span>
                    )}
                  </button>

                  {!isHubMode && (
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="hidden md:inline-flex min-h-[44px] px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-xl items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                    >
                      <Camera className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>Ler Placa</span>
                    </button>
                  )}

                  <div className="hidden sm:flex shrink-0">
                    <PWAInstallButton />
                  </div>
                </div>

                {/* Row 2: Hub Quick Filter Chips vs. Search/Catalog Quick Filter Rails */}
                {isHubMode ? (
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowFullCatalog(true);
                        setFilters((f) => ({ ...f, commonOnly: true }));
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 hover:bg-amber-200/80 dark:hover:bg-amber-500/30 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                    >
                      <span>★ Mais Comuns na Bancada</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFilters((f) => ({ ...f, phaseType: 'trifasico' }))
                      }
                      className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-300/90 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50/70 dark:hover:border-amber-500/70 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-150"
                    >
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">3~</span>
                      <span>Trifásico (3~)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFilters((f) => ({ ...f, phaseType: 'monofasico' }))
                      }
                      className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-300/90 dark:border-zinc-700 hover:border-amber-500 hover:bg-amber-50/70 dark:hover:border-amber-500/70 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-150"
                    >
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">1~</span>
                      <span>Monofásico (1~)</span>
                    </button>

                    {(['2', '4'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setFilters((f) => ({ ...f, poles: p }))}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-mono font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-300/90 dark:border-zinc-700 hover:border-amber-500 rounded-xl whitespace-nowrap cursor-pointer transition-colors duration-150"
                      >
                        {p} Polos
                      </button>
                    ))}

                    {(['24', '36'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setFilters((f) => ({ ...f, slots: s }))}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-mono font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-300/90 dark:border-zinc-700 hover:border-amber-500 rounded-xl whitespace-nowrap cursor-pointer transition-colors duration-150"
                      >
                        {s} Ranhuras
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl">
                          {(
                            [
                              { id: 'all', label: 'Todos', aria: 'Todas as fases' },
                              { id: 'trifasico', label: '3~ Trifásico', aria: 'Trifásico (3~)' },
                              { id: 'monofasico', label: '1~ Monofásico', aria: 'Monofásico (1~)' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              aria-label={opt.aria}
                              onClick={() =>
                                setFilters((f) => ({ ...f, phaseType: opt.id }))
                              }
                              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                                filters.phaseType === opt.id
                                  ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-2xs border border-zinc-200/80 dark:border-zinc-700'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 border border-transparent'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {activeTab === 'search' && (
                          <button
                            type="button"
                            onClick={() =>
                              setFilters((f) => ({ ...f, commonOnly: !f.commonOnly }))
                            }
                            className={`min-h-[36px] px-3 py-1 text-xs font-bold rounded-xl border transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                              filters.commonOnly
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700/70 hover:bg-amber-100 dark:hover:bg-amber-900/40'
                            }`}
                          >
                            ★ Mais Comuns
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 ml-auto min-w-0">
                        {activeTab === 'search' && (
                          <select
                            aria-label="Ordenar catálogo"
                            value={filters.sortBy || 'relevance'}
                            onChange={(e) =>
                              setFilters((f) => ({
                                ...f,
                                sortBy: e.target.value as CatalogSortBy,
                              }))
                            }
                            className="min-h-[36px] px-2.5 text-xs font-semibold bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                          >
                            <option value="relevance">Relevância / Mais comuns</option>
                            <option value="power_asc">Potência: Menor → Maior (CV)</option>
                            <option value="power_desc">Potência: Maior → Menor (CV)</option>
                            <option value="slots_asc">Nº de Ranhuras (24R, 36R...)</option>
                            <option value="brand">Fabricante (A–Z)</option>
                          </select>
                        )}

                        <span
                          aria-live="polite"
                          className="text-xs font-mono font-medium text-zinc-600 dark:text-zinc-400 tabular-nums whitespace-nowrap"
                        >
                          {filteredMotors.length} {filteredMotors.length === 1 ? 'motor' : 'motores'}
                        </span>

                        {hasAnyActiveFilter && (
                          <button
                            type="button"
                            onClick={() => {
                              setFilters(DEFAULT_FILTERS);
                              setOcrBanner(null);
                              setOcrPrefill(null);
                            }}
                            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap cursor-pointer"
                          >
                            Limpar filtros
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingMotor(null);
                            setFormOpen(true);
                          }}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Cadastrar</span>
                        </button>
                      </div>
                    </div>

                    {/* Quick 1-Tap Filter Rails for Polos, Ranhuras, Potência & Fabricante */}
                    <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-800/80 flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-1">
                        Polos:
                      </span>
                      {(['2', '4', '6', '8'] as const).map((poleVal) => {
                        const active = filters.poles === poleVal;
                        return (
                          <button
                            key={poleVal}
                            type="button"
                            onClick={() =>
                              setFilters((f) => ({
                                ...f,
                                poles: f.poles === poleVal ? '' : poleVal,
                              }))
                            }
                            className={`min-h-[30px] px-2.5 py-0.5 text-xs font-mono font-semibold rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                                : 'bg-zinc-50 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-amber-500'
                            }`}
                          >
                            {poleVal}P
                          </button>
                        );
                      })}

                      <span className="text-zinc-300 dark:text-zinc-700 mx-1" aria-hidden="true">
                        |
                      </span>

                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-1">
                        Ranhuras:
                      </span>
                      {availableSlots.map((slotNum) => {
                        const slotStr = String(slotNum);
                        const active = filters.slots === slotStr;
                        return (
                          <button
                            key={slotStr}
                            type="button"
                            onClick={() =>
                              setFilters((f) => ({
                                ...f,
                                slots: f.slots === slotStr ? '' : slotStr,
                              }))
                            }
                            className={`min-h-[30px] px-2.5 py-0.5 text-xs font-mono font-semibold rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                                : 'bg-zinc-50 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-amber-500'
                            }`}
                          >
                            {slotStr}R
                          </button>
                        );
                      })}

                      <span className="text-zinc-300 dark:text-zinc-700 mx-1" aria-hidden="true">
                        |
                      </span>

                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-1">
                        Potência:
                      </span>
                      {POWER_FILTER_PRESETS.slice(1).map((preset) => {
                        const active = filters.powerCv === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setFilters((f) => ({
                                ...f,
                                powerCv: f.powerCv === preset.id ? '' : preset.id,
                              }))
                            }
                            className={`min-h-[30px] px-2.5 py-0.5 text-xs font-mono font-semibold rounded-lg border cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-zinc-50 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-amber-500'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Expandable Technical Filters */}
                {showAdvancedFilters && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3.5 border-t border-zinc-200 dark:border-zinc-800">
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Fabricante
                      </label>
                      <select
                        value={filters.brand}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, brand: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                      >
                        <option value="">Todos</option>
                        {availableBrands.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Polos
                      </label>
                      <select
                        value={filters.poles}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, poles: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                      >
                        <option value="">Todos</option>
                        <option value="2">2 Polos (~3500 RPM)</option>
                        <option value="4">4 Polos (~1750 RPM)</option>
                        <option value="6">6 Polos (~1150 RPM)</option>
                        <option value="8">8 Polos (~880 RPM)</option>
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Nº de Ranhuras
                      </label>
                      <select
                        value={filters.slots || ''}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, slots: e.target.value }))
                        }
                        className="w-full min-h-[42px] px-3 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                      >
                        <option value="">Todas as ranhuras</option>
                        {availableSlots.map((s) => (
                          <option key={s} value={String(s)}>
                            {s} Ranhuras
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Potência (CV exata ou faixa)
                      </label>
                      <input
                        type="text"
                        value={filters.powerCv}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, powerCv: e.target.value }))
                        }
                        placeholder="Ex: 5, 7.5 ou 3-5"
                        className="w-full min-h-[42px] px-3 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Carcaça
                      </label>
                      <input
                        type="text"
                        value={filters.frame}
                        onChange={(e) =>
                          setFilters((f) => ({ ...f, frame: e.target.value }))
                        }
                        placeholder="Ex: 112M, 90S"
                        className="w-full min-h-[42px] px-3 text-xs bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-500 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                {ocrBanner && (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800/70 text-xs text-amber-950 dark:text-amber-200 flex items-center justify-between gap-2.5">
                    <span className="min-w-0 leading-relaxed">{ocrBanner}</span>
                    <button
                      type="button"
                      onClick={() => setOcrBanner(null)}
                      className="p-1.5 text-amber-800 dark:text-amber-400 hover:text-amber-950 dark:hover:text-amber-200 rounded-lg shrink-0 cursor-pointer"
                      aria-label="Dispensar aviso"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* CLEAN ORIENTATION HUB (activeTab === 'search' && !isSearching) */}
            {isHubMode && !isViewingDirectMotorFromHub && (
              <div className="space-y-4 md:space-y-5 min-w-0">
                {/* 2x2 Quick-Access Grid (4-col on lg desktop) */}
                <section aria-label="Acesso rápido da bancada" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:border-amber-500/80 dark:hover:border-amber-500/60 hover:-translate-y-0.5 active:translate-y-0 rounded-2xl p-4 sm:p-5 text-left shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-3.5 min-h-[124px] min-w-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-100/90 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                      <Camera className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        Foto da Placa
                      </div>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-snug">
                        Ler dados pela câmera
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingMotor(null);
                      setOcrPrefill(null);
                      setFormOpen(true);
                    }}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:border-amber-500/80 dark:hover:border-amber-500/60 hover:-translate-y-0.5 active:translate-y-0 rounded-2xl p-4 sm:p-5 text-left shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-3.5 min-h-[124px] min-w-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-zinc-900 dark:bg-zinc-100 flex items-center justify-center shrink-0">
                      <Plus className="w-5 h-5 text-white dark:text-zinc-950" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        Cadastrar Motor
                      </div>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-snug">
                        Novo registro local
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('local');
                      setMobileShowDetail(false);
                    }}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:border-amber-500/80 dark:hover:border-amber-500/60 hover:-translate-y-0.5 active:translate-y-0 rounded-2xl p-4 sm:p-5 text-left shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-3.5 min-h-[124px] min-w-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
                      <HardDrive className="w-5 h-5 text-zinc-800 dark:text-zinc-200" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        Minha Oficina
                      </div>
                      <div className="text-xs font-mono font-semibold text-zinc-700 dark:text-zinc-300 mt-1 tabular-nums">
                        {localMotors.length} {localMotors.length === 1 ? 'motor salvo' : 'motores salvos'}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowFullCatalog(true)}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 hover:border-amber-500/80 dark:hover:border-amber-500/60 hover:-translate-y-0.5 active:translate-y-0 rounded-2xl p-4 sm:p-5 text-left shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none transition-colors duration-150 cursor-pointer flex flex-col justify-between gap-3.5 min-h-[124px] min-w-0"
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-100/90 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                      <Database className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        Catálogo Validado
                      </div>
                      <div className="text-xs font-mono font-semibold text-emerald-800 dark:text-emerald-400 mt-1 tabular-nums">
                        {loadingCatalog ? 'Carregando...' : `${validatedMotors.length} motores`}
                      </div>
                    </div>
                  </button>
                </section>

                {/* Dedicated Calculators Banner in Orientation Hub */}
                <section
                  aria-label="Central de Calculadoras"
                  className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-100/90 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                      <Calculator className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        Calculadoras de Bancada (14 ferramentas 100% offline)
                      </h2>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                        Conversão de bitola/estoque, mudança de tensão/frequência, cálculo de estator sem ficha, enchimento de ranhura e capacitores.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCalculatorsTab('wire-stock')}
                    className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>Abrir Calculadoras</span>
                  </button>
                </section>

                {/* Motores Mais Comuns na Bancada (Direct 1-Tap Access in Hub) */}
                {commonBenchMotors.length > 0 && (
                  <section
                    aria-label="Motores Mais Comuns na Bancada"
                    className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0"
                  >
                    <div className="px-4 sm:px-5 py-3 border-b border-zinc-200/90 dark:border-zinc-800 flex items-center justify-between gap-2 bg-amber-50/50 dark:bg-amber-950/20">
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Motores Mais Comuns na Bancada (Catálogo Validado)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowFullCatalog(true)}
                        className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Ver catálogo completo ({validatedMotors.length}) →
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-zinc-200/70 dark:bg-zinc-800">
                      {commonBenchMotors.map((motor) => (
                        <div
                          key={motor.id}
                          className="bg-white dark:bg-zinc-900 px-4 py-3 flex items-center justify-between gap-3 min-w-0"
                        >
                          <button
                            type="button"
                            onClick={() => openMotorSheet(motor.id)}
                            className="flex-1 min-w-0 text-left cursor-pointer group"
                          >
                            <div className="flex items-baseline justify-between gap-2 min-w-0">
                              <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-amber-700 dark:group-hover:text-amber-400 truncate">
                                {motor.brand} {motor.model}
                              </span>
                              <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                                {motor.powerCv} CV · {motor.poles}P
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                              <span className="font-bold text-zinc-900 dark:text-zinc-100">
                                Passo {motor.pitch}
                              </span>
                              <span className="text-zinc-300 dark:text-zinc-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-bold text-amber-800 dark:text-amber-300">
                                Fio {motor.wireAwg} ({motor.turnsPerCoil} esp.)
                              </span>
                              <span className="text-zinc-300 dark:text-zinc-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                                {motor.slots}R (Carc. {motor.frame})
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStartRewindingFromCatalog(motor)}
                            title="Usar este motor e iniciar rebobinamento na Minha Oficina"
                            className="min-h-[36px] px-3 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 rounded-xl shrink-0 cursor-pointer transition-colors"
                          >
                            Usar
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Recentes na Bancada (up to 3 recently opened motors from localStorage) */}
                {recentMotors.length > 0 && (
                  <section
                    aria-label="Recentes na Bancada"
                    className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0"
                  >
                    <div className="px-4 sm:px-5 py-3 border-b border-zinc-200/90 dark:border-zinc-800 flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-zinc-950/30">
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Recentes na Bancada</span>
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {recentMotors.length} {recentMotors.length === 1 ? 'ficha' : 'fichas'}
                      </span>
                    </div>

                    <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
                      {recentMotors.map((motor) => (
                        <button
                          key={motor.id}
                          type="button"
                          onClick={() => openMotorSheet(motor.id)}
                          className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3.5 min-w-0"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                {motor.brand} {motor.model}
                              </span>
                              <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                                {motor.powerCv} CV · {motor.poles}P
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                              <span className="font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                                Passo {motor.pitch}
                              </span>
                              <span className="text-zinc-300 dark:text-zinc-600" aria-hidden="true">·</span>
                              <span className="font-semibold text-amber-800 dark:text-amber-300">
                                Fio {motor.wireUsedNote || motor.wireAwg} ({motor.turnsPerCoil} esp.)
                              </span>
                              <span className="text-zinc-300 dark:text-zinc-600" aria-hidden="true">·</span>
                              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                                {motor.slots}R (Carc. {motor.frame})
                              </span>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* DIRECT MOTOR SHEET OPENED FROM HUB (Recentes na Bancada / Mais Comuns) */}
            {isViewingDirectMotorFromHub && selectedMotor && (
              <div className="space-y-4 min-w-0">
                <div className="no-print hidden lg:flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileShowDetail(false);
                      setSelectedMotorId(null);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-150"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar ao Início</span>
                  </button>
                </div>

                <MotorDetailSheet
                  motor={selectedMotor}
                  localMotors={localMotors}
                  onBack={() => {
                    setMobileShowDetail(false);
                    setSelectedMotorId(null);
                  }}
                  onSelectMotorId={(id) => openMotorSheet(id)}
                  onStartRewinding={handleStartRewindingFromCatalog}
                  onSendForReview={handleSendExistingLocalForReview}
                  onEditLocal={(m) => {
                    setEditingMotor(m);
                    setFormOpen(true);
                  }}
                  onDeleteLocal={handleDeleteLocal}
                  onSavePersonalNotes={handleSavePersonalNotes}
                  onSaveWorkshopLog={handleSaveWorkshopLog}
                  onSaveTestChecklist={handleSaveTestChecklist}
                  onSaveCopyToLocal={(m) => {
                    setEditingMotor(m);
                    setFormOpen(true);
                  }}
                  onDuplicateForNewService={handleDuplicateForNewService}
                  onExportSingleMotor={handleExportSingleMotor}
                  onShareMotorRecord={handleShareMotorRecord}
                  onOpenCalculators={openCalculatorsTab}
                  onOpenScanner={() => setScannerOpen(true)}
                />
              </div>
            )}

            {/* Workshop Empty State (Minha Oficina with 0 saved motors) */}
            {isEmptyLocalTab && (
              <section className="no-print bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-6 sm:p-10 text-center space-y-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center mx-auto">
                  <Wrench className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                </div>
                <div className="max-w-md mx-auto space-y-2">
                  <h2 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                    Seu caderno de bancada em Minha Oficina está vazio
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Salve motores do catálogo validado com suas fotos de antes/depois, bitola usada do estoque e anotações de serviço, ou cadastre um novo motor abaixo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMotor(null);
                    setFormOpen(true);
                  }}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
                >
                  <Plus className="w-4 h-4" />
                  <span>Cadastrar Motor</span>
                </button>
              </section>
            )}

            {/* Minha Oficina Personal History Dashboard + Offline Backup Bar */}
            {activeTab === 'local' && (
              <section
                aria-label="Histórico e Backup Offline da Oficina"
                className={`no-print bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-4 md:p-5 space-y-4 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none min-w-0 ${
                  hideSearchOnMobile ? 'hidden lg:block' : 'block'
                }`}
              >
                <input
                  ref={quickPhotoInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleQuickPhotoFileSelected}
                  className="hidden"
                />

                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100">
                        Minha Oficina — Memória e Histórico Pessoal do Técnico
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${
                          lastBackupAt
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/70'
                            : 'bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700/70'
                        }`}
                      >
                        {lastBackupAt
                          ? `Último backup: ${new Date(lastBackupAt).toLocaleDateString('pt-BR')} às ${new Date(lastBackupAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                          : 'Backup pendente: exporte seus dados em .json'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      O app lembra de cada motor que passou pela sua bancada: ficha técnica completa, bitola e materiais usados, fotos (antes/durante/depois), histórico de status, checklist de testes e OS.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full lg:w-auto shrink-0">
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportBackupFile}
                      className="hidden"
                      aria-label="Selecionar arquivo JSON de backup"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMotor(null);
                        setFormOpen(true);
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Novo Motor na Oficina</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="w-full min-h-[42px] px-3.5 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/80 rounded-xl hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                      title="Salvar arquivo .json com todos os motores, fotos, bitolas e laudos da Minha Oficina"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>Salvar Backup (.json)</span>
                    </button>
                    <button
                      type="button"
                      disabled={importingBackup}
                      onClick={() => backupInputRef.current?.click()}
                      className="w-full min-h-[42px] px-3.5 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-zinc-300/90 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors duration-150"
                      title="Restaurar ou mesclar registros a partir de um arquivo .json do BobinaPro"
                    >
                      <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{importingBackup ? 'Restaurando...' : 'Restaurar Backup (.json)'}</span>
                    </button>
                  </div>
                </div>

                {/* Workshop Memory KPI Summary Strip */}
                {localMotors.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800">
                      <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block">
                        Registros na Oficina
                      </span>
                      <span className="font-mono text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5 block">
                        {localMotors.length}{' '}
                        <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                          ({localMotors.reduce((acc, m) => acc + (m.workshopPhotos?.length || 0), 0)} fotos)
                        </span>
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/60">
                      <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-300 block">
                        Em Andamento / Teste
                      </span>
                      <span className="font-mono text-base sm:text-lg font-bold text-amber-950 dark:text-amber-200 tabular-nums mt-0.5 block">
                        {
                          localMotors.filter(
                            (m) =>
                              !m.workshopStatus ||
                              m.workshopStatus === 'em_bancada' ||
                              m.workshopStatus === 'pronto'
                          ).length
                        }
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/60">
                      <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-300 block">
                        Finalizados / Entregues
                      </span>
                      <span className="font-mono text-base sm:text-lg font-bold text-emerald-950 dark:text-emerald-200 tabular-nums mt-0.5 block">
                        {localMotors.filter((m) => m.workshopStatus === 'entregue').length}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-800/60">
                      <span className="text-[11px] font-semibold text-rose-900 dark:text-rose-300 block">
                        Retorno / Garantia
                      </span>
                      <span className="font-mono text-base sm:text-lg font-bold text-rose-950 dark:text-rose-200 tabular-nums mt-0.5 block">
                        {localMotors.filter((m) => m.workshopStatus === 'garantia').length}
                      </span>
                    </div>
                  </div>
                )}

                {/* Quick Filter Buttons + Sorting for Workshop History */}
                {localMotors.length > 0 && (
                  <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          {
                            id: 'all',
                            label: `Todos (${localMotors.length})`,
                          },
                          {
                            id: 'em_bancada',
                            label: `Em Andamento (${
                              localMotors.filter(
                                (m) => !m.workshopStatus || m.workshopStatus === 'em_bancada'
                              ).length
                            })`,
                          },
                          {
                            id: 'pronto',
                            label: `Em Teste / Pronto (${
                              localMotors.filter((m) => m.workshopStatus === 'pronto').length
                            })`,
                          },
                          {
                            id: 'concluidos',
                            label: `Finalizados (${
                              localMotors.filter((m) => m.workshopStatus === 'entregue')
                                .length
                            })`,
                          },
                          {
                            id: 'garantia',
                            label: `Garantia (${
                              localMotors.filter((m) => m.workshopStatus === 'garantia')
                                .length
                            })`,
                          },
                          {
                            id: 'com_fotos',
                            label: `Com Fotos (${
                              localMotors.filter(
                                (m) => m.workshopPhotos && m.workshopPhotos.length > 0
                              ).length
                            })`,
                          },
                          {
                            id: 'com_checklist',
                            label: `Com Laudo (${
                              localMotors.filter((m) =>
                                Boolean(m.benchTestChecklist?.testedAt)
                              ).length
                            })`,
                          },
                          {
                            id: 'com_bitola_notas',
                            label: `Bitola / Materiais (${
                              localMotors.filter(
                                (m) =>
                                  m.wireUsedNote ||
                                  m.materialsUsedNote ||
                                  m.initialDiagnosis ||
                                  m.personalNotes
                              ).length
                            })`,
                          },
                        ] as const
                      ).map((f) => {
                        const active = workshopHistoryFilter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setWorkshopHistoryFilter(f.id)}
                            className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl border cursor-pointer transition-colors duration-150 tabular-nums whitespace-nowrap ${
                              active
                                ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                                : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-300 border-zinc-200/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                        Ordenar:
                      </label>
                      <select
                        value={workshopSortMode}
                        onChange={(e) =>
                          setWorkshopSortMode(e.target.value as WorkshopSortMode)
                        }
                        className="min-h-[36px] px-2.5 text-xs font-semibold bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-300/90 dark:border-zinc-700 rounded-xl"
                      >
                        <option value="recent">Mais recentes</option>
                        <option value="customer">Por Cliente / OS</option>
                        <option value="power">Por Potência (CV)</option>
                      </select>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Discreet Results Header with "← Limpar / Início" when searching or viewing full catalog */}
            {activeTab === 'search' && isSearching && (
              <div
                className={`no-print flex items-center justify-between gap-2.5 px-1 min-w-0 ${
                  hideSearchOnMobile ? 'hidden lg:flex' : 'flex'
                }`}
              >
                <span className="text-xs font-mono font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                  {filteredMotors.length}{' '}
                  {filteredMotors.length === 1 ? 'motor encontrado' : 'motores encontrados'}
                </span>
                <button
                  type="button"
                  onClick={resetToHub}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-900 border border-zinc-300/90 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>Limpar / Início</span>
                </button>
              </div>
            )}

            {/* Asymmetric Split Workspace: Catalog List + Detailed Sheet & Diagrams (only when searching or in non-empty Oficina) */}
            {!isEmptyLocalTab && !isHubMode && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5 items-start min-w-0">
                {/* Left Column: Sticky Scrollable Motor Index */}
                <div
                  className={`no-print lg:col-span-4 lg:sticky lg:top-20 min-w-0 ${
                    hideSearchOnMobile ? 'hidden lg:block' : 'block'
                  }`}
                >
                  {loadingCatalog ? (
                    <div
                      aria-busy="true"
                      aria-label="Carregando catálogo de motores"
                      className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-200/80 dark:divide-zinc-800"
                    >
                      {[1, 2, 3, 4, 5, 6].map((idx) => (
                        <div key={idx} className="px-4 py-3.5 space-y-2 animate-pulse">
                          <div className="flex items-center justify-between gap-2">
                            <div className="h-4 w-40 bg-zinc-200 dark:bg-zinc-800 rounded-md" />
                            <div className="h-5 w-14 bg-zinc-200 dark:bg-zinc-800 rounded-md" />
                          </div>
                          <div className="h-3.5 w-56 bg-zinc-100 dark:bg-zinc-800/70 rounded-md" />
                        </div>
                      ))}
                    </div>
                  ) : filteredMotors.length === 0 ? (
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-6 text-center space-y-3.5 shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
                      <Wrench className="w-7 h-7 text-amber-600 dark:text-amber-400 mx-auto" />
                      <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        Nenhum motor encontrado neste filtro
                      </h3>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        {activeTab === 'local' && workshopHistoryFilter !== 'all'
                          ? 'Limpe o filtro do histórico acima ou cadastre um novo motor.'
                          : 'Você pode cadastrar este motor localmente para sua oficina e enviá-lo para nossa equipe avaliar e publicar no banco oficial.'}
                      </p>
                      {activeTab === 'local' && workshopHistoryFilter !== 'all' ? (
                        <button
                          type="button"
                          onClick={() => setWorkshopHistoryFilter('all')}
                          className="w-full min-h-[44px] px-4 py-2.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
                        >
                          <span>Mostrar Todos da Oficina</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMotor(null);
                            setFormOpen(true);
                          }}
                          className="w-full min-h-[44px] px-4 py-2.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Cadastrar Motor</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(24,24,27,0.04)] dark:shadow-none">
                      <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800 lg:max-h-[calc(100vh-13.5rem)] lg:overflow-y-auto">
                        {visibleMotors.map((motor) => {
                          const isActive = selectedMotor?.id === motor.id;
                          const isCommon = isCommonBenchMotor(motor);
                          const photoCount = motor.workshopPhotos?.length ?? 0;
                          const firstPhoto = motor.workshopPhotos?.[0];
                          const hasBenchCheck = Boolean(motor.benchTestChecklist?.testedAt);
                          const isQuickEditing = quickEditMotorId === motor.id;
                          const statusBadge =
                            motor.workshopStatus === 'entregue'
                              ? {
                                  text: 'Finalizado ✓',
                                  cls: 'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
                                }
                              : motor.workshopStatus === 'garantia'
                              ? {
                                  text: 'Garantia',
                                  cls: 'bg-rose-100 text-rose-950 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
                                }
                              : motor.workshopStatus === 'pronto'
                              ? {
                                  text: 'Em Teste / Pronto',
                                  cls: 'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
                                }
                              : {
                                  text: 'Em Andamento',
                                  cls: 'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
                                };

                          return (
                            <div
                              key={motor.id}
                              className={`transition-colors duration-150 min-w-0 ${
                                isActive
                                  ? 'bg-amber-50/90 dark:bg-zinc-800/95 ring-1 ring-inset ring-amber-400/70 dark:ring-amber-500/50'
                                  : 'bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                              }`}
                            >
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => openMotorSheet(motor.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openMotorSheet(motor.id);
                                  }
                                }}
                                className="w-full text-left px-3.5 py-2.5 cursor-pointer min-w-0"
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  {motor.source === 'local' && firstPhoto && (
                                    <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-700 shrink-0 bg-zinc-100 dark:bg-zinc-950 mt-0.5">
                                      <img
                                        src={firstPhoto.dataUrl}
                                        alt={firstPhoto.label}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                      {photoCount > 1 && (
                                        <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/75 text-[9px] font-mono font-bold text-white">
                                          +{photoCount - 1}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  <div className="flex-1 min-w-0">
                                    {/* Line 1: Manufacturer / Model + Common highlight + Power & Poles */}
                                    <div className="flex items-baseline justify-between gap-2 min-w-0">
                                      <div className="flex items-baseline gap-1.5 min-w-0 truncate">
                                        <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-snug truncate">
                                          {motor.brand} {motor.model}
                                        </span>
                                        {isCommon && motor.source === 'validated' && (
                                          <span
                                            title="Motor de alta frequência na bancada"
                                            className="text-[11px] font-bold text-amber-700 dark:text-amber-400 shrink-0"
                                          >
                                            ★ Comum
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-mono text-xs font-bold text-amber-800 dark:text-amber-300 shrink-0 tabular-nums">
                                        {motor.powerCv} CV · {motor.poles}P ·{' '}
                                        {motor.phaseType === 'trifasico' ? '3~' : '1~'}
                                      </span>
                                    </div>

                                    {/* Line 2: Dense Scannable Strip — PASSO + BITOLA + RANHURAS */}
                                    <div className="mt-1 grid grid-cols-3 gap-1.5 px-2 py-1 rounded-lg bg-zinc-100/85 dark:bg-zinc-950/75 border border-zinc-200/70 dark:border-zinc-800/90 text-[11px] font-mono tabular-nums min-w-0">
                                      <div className="truncate">
                                        <span className="text-zinc-500 dark:text-zinc-400">Passo </span>
                                        <span className="font-bold text-zinc-950 dark:text-zinc-100">
                                          {motor.pitch}
                                        </span>
                                      </div>
                                      <div className="truncate">
                                        <span className="text-zinc-500 dark:text-zinc-400">Fio </span>
                                        <span className="font-bold text-amber-800 dark:text-amber-300">
                                          {motor.wireUsedNote || motor.wireAwg}
                                        </span>
                                      </div>
                                      <div className="truncate text-right">
                                        <span className="font-bold text-zinc-900 dark:text-zinc-100">
                                          {motor.slots}R
                                        </span>
                                        <span className="text-zinc-500 dark:text-zinc-400">
                                          {' '}
                                          · {motor.frame}
                                        </span>
                                      </div>
                                    </div>

                                    {/* Line 3: Personal Workshop Log Summary (Status, History, OS, Customer, Date, Diagnosis, Materials, Checklist, Quick Action Bar) */}
                                    {motor.source === 'local' && (
                                      <div className="mt-1.5 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                                          <span
                                            className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${statusBadge.cls}`}
                                          >
                                            {statusBadge.text}
                                          </span>

                                          {(motor.workOrderNumber || motor.customerName) && (
                                            <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200 truncate max-w-[200px]">
                                              {motor.workOrderNumber ? `OS #${motor.workOrderNumber}` : ''}
                                              {motor.workOrderNumber && motor.customerName ? ' · ' : ''}
                                              {motor.customerName || ''}
                                            </span>
                                          )}

                                          {motor.rewoundDate && (
                                            <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                                              {motor.rewoundDate}
                                            </span>
                                          )}

                                          {hasBenchCheck && (
                                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                              · Laudo{' '}
                                              {motor.benchTestChecklist?.overallStatus === 'reprovado'
                                                ? 'Reprovado'
                                                : 'OK'}
                                              {motor.benchTestChecklist?.meggerPhaseToGroundMohm
                                                ? ` (${motor.benchTestChecklist.meggerPhaseToGroundMohm} MΩ)`
                                                : ''}
                                            </span>
                                          )}
                                        </div>

                                        {/* Status History Trail if > 1 transition */}
                                        {motor.workshopStatusHistory &&
                                          motor.workshopStatusHistory.length > 1 && (
                                            <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                                              <span className="font-semibold text-zinc-600 dark:text-zinc-300">
                                                Histórico:
                                              </span>
                                              {motor.workshopStatusHistory.slice(-3).map((h, idx) => {
                                                const stMeta =
                                                  WORKSHOP_STATUS_OPTIONS.find(
                                                    (s) => s.id === h.status
                                                  ) || WORKSHOP_STATUS_OPTIONS[0];
                                                return (
                                                  <React.Fragment
                                                    key={`${h.status}-${h.changedAt}-${idx}`}
                                                  >
                                                    {idx > 0 && <span>→</span>}
                                                    <span className="px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                                                      {stMeta.shortLabel}
                                                    </span>
                                                  </React.Fragment>
                                                );
                                              })}
                                            </div>
                                          )}

                                        {(motor.initialDiagnosis ||
                                          motor.materialsUsedNote ||
                                          motor.personalNotes) && (
                                          <div className="text-[11px] text-zinc-600 dark:text-zinc-400 space-y-0.5">
                                            {motor.initialDiagnosis && (
                                              <p className="truncate font-semibold text-amber-800 dark:text-amber-300">
                                                Defeito: {motor.initialDiagnosis}
                                              </p>
                                            )}
                                            {motor.materialsUsedNote && (
                                              <p className="truncate font-medium text-zinc-700 dark:text-zinc-300">
                                                Mat.: {motor.materialsUsedNote}
                                              </p>
                                            )}
                                            {motor.personalNotes && (
                                              <p className="truncate text-zinc-500 dark:text-zinc-400 italic">
                                                &ldquo;{motor.personalNotes.replace(/\s+/g, ' ')}&rdquo;
                                              </p>
                                            )}
                                          </div>
                                        )}

                                        {/* Quick Action Strip right on the card (1-Tap Photos + Quick Edit Wire/Materials/Status) */}
                                        <div className="pt-1 flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={(e) =>
                                              triggerQuickPhotoForCard(motor, 'antes', e)
                                            }
                                            className="min-h-[28px] px-2 py-0.5 text-[10px] font-bold rounded-md border bg-amber-50/90 text-amber-900 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700/70 hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                                            title="Adicionar foto de chegada (Antes)"
                                          >
                                            <Camera className="w-3 h-3" />
                                            <span>+Antes</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) =>
                                              triggerQuickPhotoForCard(motor, 'durante', e)
                                            }
                                            className="min-h-[28px] px-2 py-0.5 text-[10px] font-bold rounded-md border bg-sky-50/90 text-sky-900 border-sky-300 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-700/70 hover:bg-sky-100 inline-flex items-center gap-1 cursor-pointer"
                                            title="Adicionar foto na bancada (Durante)"
                                          >
                                            <Camera className="w-3 h-3" />
                                            <span>+Durante</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={(e) =>
                                              triggerQuickPhotoForCard(motor, 'depois', e)
                                            }
                                            className="min-h-[28px] px-2 py-0.5 text-[10px] font-bold rounded-md border bg-emerald-50/90 text-emerald-900 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/70 hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                                            title="Adicionar foto pronto (Depois)"
                                          >
                                            <Camera className="w-3 h-3" />
                                            <span>+Depois</span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={(e) => openQuickEditForMotor(motor, e)}
                                            className={`min-h-[28px] px-2 py-0.5 text-[10px] font-bold rounded-md border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                              isQuickEditing
                                                ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                                                : 'bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700 hover:bg-zinc-200'
                                            }`}
                                          >
                                            <Edit3 className="w-3 h-3" />
                                            <span>
                                              {isQuickEditing
                                                ? 'Fechar Edição'
                                                : 'Editar Bitola / Mat. / Status'}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Inline Quick-Edit Drawer for Bitola, Materiais, Diagnóstico & Status */}
                              {motor.source === 'local' && isQuickEditing && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="mx-3.5 mb-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-amber-300 dark:border-amber-700/70 space-y-2.5 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-amber-900 dark:text-amber-300">
                                      Edição Rápida da Memória da Oficina
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                      {WORKSHOP_STATUS_OPTIONS.map((st) => {
                                        const active =
                                          (motor.workshopStatus || 'em_bancada') === st.id;
                                        return (
                                          <button
                                            key={st.id}
                                            type="button"
                                            onClick={(e) =>
                                              handleQuickStatusChangeOnCard(motor, st.id, e)
                                            }
                                            className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                              active
                                                ? st.badgeClass
                                                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                                            }`}
                                          >
                                            {st.shortLabel}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 gap-2">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-0.5">
                                        Bitola Realmente Usada (Estoque)
                                      </label>
                                      <input
                                        type="text"
                                        value={quickEditWire}
                                        onChange={(e) => setQuickEditWire(e.target.value)}
                                        placeholder={`Ex: ${motor.wireAwg} ou 2x AWG 22`}
                                        className="w-full min-h-[34px] px-2.5 font-mono text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-0.5">
                                        Materiais Usados (Isolação, Verniz, Rolamentos, Capacitor)
                                      </label>
                                      <input
                                        type="text"
                                        value={quickEditMaterials}
                                        onChange={(e) => setQuickEditMaterials(e.target.value)}
                                        placeholder="Ex: Poliéster + Nomex · Verniz WEG · Rolamentos 6205"
                                        className="w-full min-h-[34px] px-2.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 mb-0.5">
                                        Diagnóstico Inicial / Causa da Queima
                                      </label>
                                      <input
                                        type="text"
                                        value={quickEditDiagnosis}
                                        onChange={(e) => setQuickEditDiagnosis(e.target.value)}
                                        placeholder="Ex: Queima por falta de fase"
                                        className="w-full min-h-[34px] px-2.5 text-xs bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700 rounded-lg"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-end gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setQuickEditMotorId(null)}
                                      className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      disabled={quickEditSaving}
                                      onClick={(e) => handleSaveQuickEditMotor(motor, e)}
                                      className="min-h-[34px] px-3 py-1 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                    >
                                      <Save className="w-3.5 h-3.5" />
                                      <span>Salvar Rápido</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {visibleCatalogCount < filteredMotors.length && (
                          <div className="p-3 bg-zinc-50 dark:bg-zinc-950/60 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleCatalogCount((c) => c + CATALOG_PAGE_SIZE)
                              }
                              className="w-full min-h-[40px] px-4 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 hover:border-amber-500 rounded-xl cursor-pointer transition-colors"
                            >
                              Mostrar mais motores (+
                              {Math.min(
                                CATALOG_PAGE_SIZE,
                                filteredMotors.length - visibleCatalogCount
                              )}{' '}
                              de {filteredMotors.length - visibleCatalogCount} restantes)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column: Selected Motor Rewinding Sheet & Diagrams */}
                <div
                  className={`lg:col-span-8 min-w-0 ${
                    mobileShowDetail && selectedMotor ? 'block' : 'hidden lg:block'
                  }`}
                >
                  {selectedMotor ? (
                    <MotorDetailSheet
                      motor={selectedMotor}
                      localMotors={localMotors}
                      onBack={() => setMobileShowDetail(false)}
                      onSelectMotorId={(id) => openMotorSheet(id)}
                      onStartRewinding={handleStartRewindingFromCatalog}
                      onSendForReview={handleSendExistingLocalForReview}
                      onEditLocal={(m) => {
                        setEditingMotor(m);
                        setFormOpen(true);
                      }}
                      onDeleteLocal={handleDeleteLocal}
                      onSavePersonalNotes={handleSavePersonalNotes}
                      onSaveWorkshopLog={handleSaveWorkshopLog}
                      onSaveTestChecklist={handleSaveTestChecklist}
                      onSaveCopyToLocal={(m) => {
                        setEditingMotor(m);
                        setFormOpen(true);
                      }}
                      onDuplicateForNewService={handleDuplicateForNewService}
                      onExportSingleMotor={handleExportSingleMotor}
                      onShareMotorRecord={handleShareMotorRecord}
                      onOpenCalculators={openCalculatorsTab}
                      onOpenScanner={() => setScannerOpen(true)}
                    />
                  ) : (
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-600 dark:text-zinc-400">
                      Selecione um motor da lista ou faça uma busca pela placa de identificação para visualizar os dados de rebobinamento e diagramas.
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'calculators' && (
          <CalculatorsHubView
            allMotors={allMotors}
            selectedMotor={selectedMotor}
            activeCalculator={activeCalculatorTool}
            onSelectCalculator={setActiveCalculatorTool}
            onSelectMotorId={(id) => setSelectedMotorId(id)}
            onSaveCopperWeight={handleSaveCopperWeight}
          />
        )}

        {activeTab === 'curation' && (
          <SubmissionsAndCurationView
            mode="admin"
            isSignedIn={Boolean(user)}
            isAdmin={admin}
            mySubmissions={[]}
            adminSubmissions={adminSubmissions}
            loading={loadingSubmissions}
            onSignIn={handleSignIn}
            onReview={handleReviewSubmission}
            onSeedCatalog={handleSeedCatalog}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (15% Sticky Cap <= 64px) */}
      <nav
        className={`no-print md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200/90 dark:border-zinc-800 grid ${
          admin ? 'grid-cols-5' : 'grid-cols-4'
        } items-center`}
      >
        <button
          type="button"
          onClick={() => {
            setActiveTab('search');
            resetToHub();
          }}
          className={`flex flex-col items-center justify-center gap-0.5 h-full px-1 text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
            activeTab === 'search' ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <Home className="w-5 h-5 shrink-0" />
          <span className="whitespace-nowrap">Início</span>
        </button>

        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 h-full px-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer transition-colors duration-150"
        >
          <Camera className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="whitespace-nowrap">Placa</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('calculators');
            setMobileShowDetail(false);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 h-full px-1 text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
            activeTab === 'calculators'
              ? 'text-amber-700 dark:text-amber-400 font-semibold'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <Calculator className="w-5 h-5 shrink-0" />
          <span className="whitespace-nowrap">Cálculos</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('local');
            setMobileShowDetail(false);
          }}
          className={`flex flex-col items-center justify-center gap-0.5 h-full px-1 text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
            activeTab === 'local' ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          <HardDrive className="w-5 h-5 shrink-0" />
          <span className="whitespace-nowrap">Oficina</span>
        </button>

        {admin && (
          <button
            type="button"
            onClick={() => setActiveTab('curation')}
            className={`flex flex-col items-center justify-center gap-0.5 h-full px-1 text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
              activeTab === 'curation'
                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span className="whitespace-nowrap">Curadoria</span>
          </button>
        )}
      </nav>

      {/* Modals */}
      <NameplateScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onApplyExtracted={handleApplyOcr}
        onRegisterFromNameplate={handleRegisterFromNameplate}
      />

      <MotorFormModal
        open={formOpen}
        initialMotor={editingMotor}
        prefillOcr={editingMotor ? null : ocrPrefill}
        isSignedIn={Boolean(user)}
        onRequestSignIn={handleSignIn}
        onClose={() => {
          setFormOpen(false);
          setEditingMotor(null);
        }}
        onSaveLocalOnly={handleSaveLocalOnly}
        onSaveAndSubmit={handleSaveAndSubmit}
      />

      <OfflineIndicator />
    </div>
  );
}

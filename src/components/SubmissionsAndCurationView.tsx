import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Info,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { MotorSpec, MotorSubmission } from '../types/motor';
import {
  validateWinding,
  type WindingValidationResult,
} from '../lib/windingEngine';
import { PlanifiedWindingDiagram } from './PlanifiedWindingDiagram';
import { WindingDiagrams } from './WindingDiagrams';

interface SubmissionsAndCurationViewProps {
  mode: 'mine' | 'admin';
  isSignedIn: boolean;
  isAdmin: boolean;
  mySubmissions: MotorSubmission[];
  adminSubmissions: MotorSubmission[];
  loading: boolean;
  onSignIn: () => Promise<void>;
  onReview: (
    submission: MotorSubmission,
    decision: 'approved' | 'rejected',
    note: string
  ) => Promise<void>;
  onSeedCatalog: () => Promise<void>;
}

export const SubmissionsAndCurationView: React.FC<SubmissionsAndCurationViewProps> = ({
  mode,
  isSignedIn,
  isAdmin,
  mySubmissions,
  adminSubmissions,
  loading,
  onSignIn,
  onReview,
  onSeedCatalog,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmInvalidApproval, setConfirmInvalidApproval] = useState(false);

  const list = mode === 'admin' ? adminSubmissions : mySubmissions;
  const validationMap = useMemo(() => {
    const map = new Map<string, WindingValidationResult>();
    for (const sub of list) {
      map.set(
        sub.id,
        validateWinding({
          ...sub,
          source: 'submission',
        } as MotorSpec)
      );
    }
    return map;
  }, [list]);

  const selectedSubmission = list.find((s) => s.id === selectedId) || list[0] || null;
  const selectedValidation = selectedSubmission
    ? validationMap.get(selectedSubmission.id) || null
    : null;

  useEffect(() => {
    setConfirmInvalidApproval(false);
  }, [selectedSubmission?.id]);

  if (!isSignedIn) {
    return (
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-8 text-center max-w-xl mx-auto my-8 space-y-4">
        <ShieldCheck className="w-9 h-9 text-amber-700 dark:text-amber-400 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-zinc-100">
          {mode === 'admin' ? 'Curadoria do Banco Validado' : 'Acompanhe Seus Envios'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          Entre com sua conta Google para enviar motores não catalogados para nossa equipe técnica e acompanhar o status de aprovação.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-slate-900 dark:bg-zinc-100 dark:text-zinc-950 rounded-md hover:bg-slate-800 dark:hover:bg-zinc-200 cursor-pointer"
        >
          Entrar com Google
        </button>
      </div>
    );
  }

  if (mode === 'admin' && !isAdmin) {
    return (
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-8 text-center max-w-xl mx-auto my-8 space-y-2">
        <h2 className="text-base font-bold text-slate-900 dark:text-zinc-100">Acesso Restrito</h2>
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          A fila de curadoria é exclusiva para revisores autorizados do banco de dados validado.
        </p>
      </div>
    );
  }

  const handleDecision = async (
    sub: MotorSubmission,
    decision: 'approved' | 'rejected'
  ) => {
    const subValidation = validationMap.get(sub.id);
    if (decision === 'approved' && subValidation?.status === 'invalid' && !confirmInvalidApproval) {
      return;
    }
    setBusyId(sub.id);
    setFeedback(null);
    try {
      await onReview(sub, decision, reviewNote);
      setReviewNote('');
      setConfirmInvalidApproval(false);
      setFeedback(
        decision === 'approved'
          ? `Motor ${sub.brand} ${sub.powerCv} CV aprovado e publicado no banco validado.`
          : 'Envio devolvido com parecer técnico.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      await onSeedCatalog();
      setFeedback('Catálogo validado inicial sincronizado com o Firestore.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-zinc-100">
            {mode === 'admin'
              ? 'Curadoria e Avaliação de Motores'
              : 'Meus Envios para Validação'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            {mode === 'admin'
              ? 'Valide os dados de rebobinamento enviados pelos técnicos antes de publicar no catálogo oficial.'
              : 'Acompanhe os cadastros enviados por você para inclusão no banco de dados validado.'}
          </p>
        </div>

        {mode === 'admin' && (
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-lg hover:bg-slate-50 dark:hover:bg-zinc-700 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {seeding ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Database className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
            <span>Sincronizar Catálogo Base na Nuvem</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
          Carregando registros...
        </div>
      ) : list.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-zinc-100">
            {mode === 'admin'
              ? 'Nenhuma solicitação recebida até o momento.'
              : 'Você ainda não enviou nenhum motor para avaliação.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Quando cadastrar um equipamento não encontrado na busca, use a opção "Enviar para Avaliação".
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Submission list */}
          <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg divide-y divide-slate-100 dark:divide-zinc-800 overflow-hidden">
            {list.map((sub) => {
              const isSelected = selectedSubmission?.id === sub.id;
              const subValidation = validationMap.get(sub.id);
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedId(sub.id)}
                  className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-zinc-800/90'
                      : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
                      {sub.brand} {sub.model} · {sub.powerCv} CV
                    </span>
                    <StatusLabel status={sub.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 font-mono">
                    <span>{sub.poles}P</span>
                    <span aria-hidden="true">·</span>
                    <span>Carcaça {sub.frame}</span>
                    <span aria-hidden="true">·</span>
                    <span>Passo {sub.pitch}</span>
                    <span aria-hidden="true">·</span>
                    <span>{sub.wireAwg}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    {subValidation && <AuditStatusBadge validation={subValidation} />}
                    {mode === 'admin' && (
                      <span className="text-xs text-slate-500 dark:text-zinc-400">
                        Enviado por {sub.authorName}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail & Review Panel */}
          {selectedSubmission && (
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <StatusLabel status={selectedSubmission.status} />
                      {selectedValidation && (
                        <>
                          <span aria-hidden="true" className="text-slate-300 dark:text-zinc-700">|</span>
                          <AuditStatusBadge validation={selectedValidation} />
                        </>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-zinc-100 mt-1">
                      {selectedSubmission.brand} {selectedSubmission.model} —{' '}
                      {selectedSubmission.powerCv} CV ({selectedSubmission.poles} Polos)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Enviado por {selectedSubmission.authorName} · Carcaça{' '}
                      {selectedSubmission.frame} · {selectedSubmission.voltage}
                    </p>
                  </div>
                </div>

                {/* Automatic Electromagnetic Audit Card */}
                {selectedValidation && (
                  <div
                    className={`p-3.5 rounded-lg border text-xs space-y-2 ${
                      selectedValidation.status === 'valid' &&
                      selectedValidation.warnings.length === 0
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                        : selectedValidation.status === 'valid'
                        ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                        : selectedValidation.status === 'invalid'
                        ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
                        : 'bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">Auditoria Eletromagnética Automática</span>
                      {selectedValidation.status === 'valid' && (
                        <span className="font-mono text-[11px] tabular-nums">
                          {selectedValidation.topologyLabel} · q={selectedValidation.qValue}
                          {selectedValidation.windingFactorKw !== null
                            ? ` · kw=${selectedValidation.windingFactorKw.toFixed(3)}`
                            : ''}
                          {selectedValidation.phaseSeparationDeg !== null
                            ? ` · Δφ=${selectedValidation.phaseSeparationDeg.toFixed(1)}°`
                            : ''}
                        </span>
                      )}
                    </div>

                    {selectedValidation.status === 'unsupported' && (
                      <p className="leading-relaxed">
                        {selectedValidation.unsupportedReason ||
                          'Topologia especial fora do escopo de validação automática; revisar manualmente na bancada.'}
                      </p>
                    )}

                    {selectedValidation.errors.length > 0 && (
                      <ul className="space-y-1.5 pl-1">
                        {selectedValidation.errors.map((err, idx) => (
                          <li key={`${err.code}-${idx}`} className="leading-relaxed">
                            <span className="font-mono font-bold mr-1">[{err.code}]</span>
                            <span className="font-mono font-semibold mr-1">({err.parameter}):</span>
                            <span>{err.message}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {selectedValidation.warnings.length > 0 && (
                      <ul className="space-y-1 pl-1">
                        {selectedValidation.warnings.map((w, idx) => (
                          <li key={`${w.code}-${idx}`} className="leading-relaxed">
                            <span className="font-mono font-semibold mr-1">[{w.code}]</span>
                            <span>{w.message}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <InfoCell label="Ranhuras" value={String(selectedSubmission.slots)} />
                  <InfoCell label="Passo" value={selectedSubmission.pitch} />
                  <InfoCell label="Espiras" value={selectedSubmission.turnsPerCoil} />
                  <InfoCell label="Fio AWG" value={selectedSubmission.wireAwg} />
                  <InfoCell label="Pontas" value={`${selectedSubmission.leadsCount} pontas`} />
                  <InfoCell
                    label="Ligação"
                    value={selectedSubmission.internalConnection || 'Série'}
                  />
                </div>

                {selectedSubmission.notes && (
                  <p className="text-xs text-slate-600 dark:text-zinc-300 bg-slate-50 dark:bg-zinc-800/70 p-3 rounded-lg border border-slate-200 dark:border-zinc-700">
                    {selectedSubmission.notes}
                  </p>
                )}

                {selectedSubmission.reviewerNote && (
                  <div className="text-xs p-3 rounded-lg bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-800 dark:text-zinc-200">
                    <span className="font-bold block mb-0.5">Parecer da Curadoria:</span>
                    {selectedSubmission.reviewerNote}
                  </div>
                )}

                {mode === 'admin' && selectedSubmission.status === 'pending' && (
                  <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-1">
                        Parecer Técnico (Opcional na aprovação / recomendado na recusa)
                      </label>
                      <textarea
                        rows={2}
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Ex: Dados conferidos em bancada; aprovado para catálogo oficial."
                        className="w-full p-2.5 text-sm bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 border border-slate-300 dark:border-zinc-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    {selectedValidation?.status === 'invalid' && (
                      <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 space-y-1.5">
                        <div className="font-bold flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          <span>Atenção: ficha reprovada na auditoria eletromagnética</span>
                        </div>
                        <label className="flex items-start gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={confirmInvalidApproval}
                            onChange={(e) => setConfirmInvalidApproval(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-rose-400 text-rose-600 focus:ring-rose-500 cursor-pointer"
                          />
                          <span>
                            Confirmo que verifiquei os dados fisicamente na bancada e assumo o risco de publicar esta ficha inconsistente no catálogo validado.
                          </span>
                        </label>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={
                          busyId === selectedSubmission.id ||
                          (selectedValidation?.status === 'invalid' && !confirmInvalidApproval)
                        }
                        onClick={() => handleDecision(selectedSubmission, 'approved')}
                        className={`min-h-[44px] px-4 py-2 text-xs font-semibold text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          selectedValidation?.status === 'invalid'
                            ? 'bg-rose-700 hover:bg-rose-800'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {selectedValidation?.status === 'invalid' ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>
                          {selectedValidation?.status === 'invalid'
                            ? 'Aprovar Mesmo com Inconsistência'
                            : 'Aprovar e Publicar no Banco Validado'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === selectedSubmission.id}
                        onClick={() => handleDecision(selectedSubmission, 'rejected')}
                        className="min-h-[44px] px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Devolver / Recusar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <PlanifiedWindingDiagram
                motor={{
                  ...selectedSubmission,
                  source: 'submission',
                } as MotorSpec}
              />

              <WindingDiagrams
                motor={{
                  ...selectedSubmission,
                  source: 'submission',
                } as MotorSpec}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function StatusLabel({ status }: { status: MotorSubmission['status'] }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5" /> Aprovado
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
        <XCircle className="w-3.5 h-3.5" /> Revisão Solicitada
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
      <Clock className="w-3.5 h-3.5" /> Em Avaliação
    </span>
  );
}

function AuditStatusBadge({ validation }: { validation: WindingValidationResult }) {
  if (validation.status === 'invalid') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        Inconsistente ({validation.errors.length})
      </span>
    );
  }
  if (validation.status === 'unsupported') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
        <Info className="w-3.5 h-3.5 shrink-0" />
        Fora do escopo
      </span>
    );
  }
  if (validation.warnings.length > 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Com avisos ({validation.warnings.length})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      Válido
    </span>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700">
      <span className="text-slate-500 dark:text-zinc-400 block">{label}</span>
      <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{value}</span>
    </div>
  );
}

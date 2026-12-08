import React, { useMemo } from 'react';
import { AlertTriangle, CheckSquare, Wrench } from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { getCommonFaultsForMotor, type FaultSeverity } from '../lib/commonFaults';

interface CommonFaultsSectionProps {
  motor: MotorSpec;
}

function SeverityBadge({ severity }: { severity: FaultSeverity }) {
  if (severity === 'critica') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Crítica
      </span>
    );
  }
  if (severity === 'alta') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <Wrench className="w-3.5 h-3.5 shrink-0" />
        Frequente
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-zinc-400 whitespace-nowrap">
      <CheckSquare className="w-3.5 h-3.5 shrink-0" />
      Preventiva
    </span>
  );
}

export const CommonFaultsSection: React.FC<CommonFaultsSectionProps> = ({ motor }) => {
  const profile = useMemo(() => getCommonFaultsForMotor(motor), [motor]);

  return (
    <section
      aria-label="Falhas Comuns e Diagnóstico Técnico"
      className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
            Falhas Comuns e Diagnóstico de Bancada
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Pontos críticos mapeados para{' '}
            <span className="font-semibold text-slate-700 dark:text-zinc-200">
              {profile.frameClassLabel}
            </span>{' '}
            ·{' '}
            <span className="font-mono text-slate-700 dark:text-zinc-200">
              {profile.motorTypeSummary}
            </span>
          </p>
        </div>
      </div>

      {/* Mechanical & Bearing Baseline Note */}
      <div className="px-3.5 py-2.5 rounded-md bg-slate-50 dark:bg-zinc-950/60 border border-slate-200 dark:border-zinc-800 text-xs text-slate-700 dark:text-zinc-300">
        <span className="font-semibold text-slate-900 dark:text-zinc-100">
          Referência Mecânica da Carcaça:{' '}
        </span>
        <span>{profile.bearingHint}</span>
      </div>

      {/* Diagnostics List */}
      <div className="divide-y divide-slate-200 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-md overflow-hidden">
        {profile.diagnostics.map((item) => (
          <article
            key={item.id}
            className="p-3.5 md:p-4 bg-white dark:bg-zinc-900 space-y-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 block">
                  {item.categoria}
                </span>
                <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {item.titulo}
                </h4>
              </div>
              <SeverityBadge severity={item.severidade} />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 text-xs leading-relaxed">
              <div>
                <span className="font-semibold text-slate-800 dark:text-zinc-200 block mb-0.5">
                  Sintoma observado
                </span>
                <p className="text-slate-600 dark:text-zinc-400">{item.sintoma}</p>
              </div>

              <div>
                <span className="font-semibold text-slate-800 dark:text-zinc-200 block mb-0.5">
                  Causa provável
                </span>
                <p className="text-slate-600 dark:text-zinc-400">{item.causaProvavel}</p>
              </div>

              <div>
                <span className="font-semibold text-slate-800 dark:text-zinc-200 block mb-0.5">
                  Verificação recomendada
                </span>
                <p className="text-slate-700 dark:text-zinc-300">{item.verificacaoBancada}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};

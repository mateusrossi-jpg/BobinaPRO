import React, { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import { getMeggerReference } from '../lib/meggerReference';

interface MeggerReferenceSectionProps {
  motor: MotorSpec;
}

export const MeggerReferenceSection: React.FC<MeggerReferenceSectionProps> = ({ motor }) => {
  const ref = useMemo(() => getMeggerReference(motor), [motor]);

  return (
    <section
      aria-label="Ensaio de Isolamento com Megômetro e Segurança"
      className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg p-4 md:p-5 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
            Ensaio de Isolamento (Megômetro) e Segurança
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Valores de referência conforme IEEE 43 / NBR 17094 para tensão de trabalho{' '}
            <span className="font-mono font-semibold text-slate-700 dark:text-zinc-200">
              {ref.voltageLabel}
            </span>{' '}
            (máx. <span className="font-mono tabular-nums">{ref.highestRatedVoltageV} V</span>).
          </p>
        </div>
      </div>

      {/* Primary Recommended Test Parameters Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <span className="text-xs text-slate-500 dark:text-zinc-400 block">
            Tensão de Ensaio (CC)
          </span>
          <span className="text-lg font-mono font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {ref.testVoltageVdc}
          </span>
        </div>

        <div>
          <span className="text-xs text-slate-500 dark:text-zinc-400 block">
            Tempo de Aplicação
          </span>
          <span className="text-sm font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums mt-0.5 block">
            {ref.testDuration}
          </span>
        </div>

        <div>
          <span className="text-xs text-slate-500 dark:text-zinc-400 block">
            Mínimo Aceitável (40 °C)
          </span>
          <span className="text-lg font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
            {ref.minimumAcceptableMohm}
          </span>
        </div>

        <div>
          <span className="text-xs text-slate-500 dark:text-zinc-400 block">
            Ideal Pós-Estufa / Verniz
          </span>
          <span className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {ref.idealRewoundMohm}
          </span>
        </div>
      </div>

      {/* Interpretation Bands Table */}
      <div className="pt-4 border-t border-slate-100 dark:border-zinc-800 space-y-2.5">
        <h4 className="text-xs font-bold text-slate-800 dark:text-zinc-200">
          Faixas de Interpretação na Bancada (Estator Frio / ≤ 40 °C)
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
                <th className="py-2 pr-4 font-semibold">Leitura no Megômetro</th>
                <th className="py-2 pr-4 font-semibold">Diagnóstico</th>
                <th className="py-2 font-semibold">Ação Recomendada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              <tr>
                <td className="py-2.5 pr-4 font-mono font-bold text-rose-700 dark:text-rose-400 whitespace-nowrap tabular-nums">
                  &lt; 5 MΩ
                </td>
                <td className="py-2.5 pr-4 font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                  Reprovado — Risco de Curto
                </td>
                <td className="py-2.5 text-slate-700 dark:text-zinc-300">
                  Não energizar. Verificar umidade excessiva, falha de filme isolante na ranhura, ponte de verniz úmido ou contato de cabeça de bobina com a carcaça.
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-mono font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap tabular-nums">
                  {ref.attentionRangeMohm}
                </td>
                <td className="py-2.5 pr-4 font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                  Atenção — Marginal
                </td>
                <td className="py-2.5 text-slate-700 dark:text-zinc-300">
                  Para motor recém-rebobinado, o valor está baixo: retornar à estufa para cura adicional do verniz ou lavar/secar caso seja manutenção preventiva.
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                  {ref.idealRewoundMohm}
                </td>
                <td className="py-2.5 pr-4 font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  Aprovado — Isolamento Íntegro
                </td>
                <td className="py-2.5 text-slate-700 dark:text-zinc-300">
                  Liberado para fechamento das pontas e teste em vazio. Conferir Índice de Absorção Dielétrica (DAR {ref.darMin}) e Índice de Polarização (IP {ref.polarizationIndexMin}).
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed pt-1">
          {ref.insulationClassNote}
        </p>
      </div>

      {/* Measurement Points & Safety Precautions Split */}
      <div className="pt-4 border-t border-slate-100 dark:border-zinc-800 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-800 dark:text-zinc-200">
            Pontos de Medição para este Motor ({motor.phaseType === 'monofasico' ? 'Monofásico' : `${motor.leadsCount} pontas`})
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-700 dark:text-zinc-300 list-disc pl-4 leading-relaxed">
            {ref.measurementPairs.map((pair) => (
              <li key={pair}>{pair}</li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Recomendações de Segurança no Ensaio</span>
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-700 dark:text-zinc-300 list-disc pl-4 leading-relaxed">
            {ref.safetyChecklist.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

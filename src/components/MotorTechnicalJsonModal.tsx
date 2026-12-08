import React, { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import type { MotorTechnicalJsonSpec } from '../lib/motorJsonSpec';

interface MotorTechnicalJsonModalProps {
  open: boolean;
  title: string;
  spec: MotorTechnicalJsonSpec | null;
  onClose: () => void;
}

export const MotorTechnicalJsonModal: React.FC<MotorTechnicalJsonModalProps> = ({
  open,
  title,
  spec,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open || !spec) return null;

  const formattedJson = JSON.stringify(spec, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard unavailable
    }
  };

  const handleDownload = () => {
    const slug = `${spec.parametros_fisicos_bobinagem.fabricante}-${spec.parametros_fisicos_bobinagem.carcaca}-${spec.parametros_fisicos_bobinagem.potencia_cv}cv`
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-');
    const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `especificacao-${slug}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate">
              Especificação Técnica Estruturada (JSON)
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
              {title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            aria-label="Fechar JSON"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 bg-slate-950">
          <pre className="text-xs font-mono text-zinc-100 leading-relaxed whitespace-pre-wrap break-words">
            {formattedJson}
          </pre>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Parâmetros físicos, fechamentos simplificados e lógica planar por ranhura.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 rounded-md hover:bg-slate-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'JSON Copiado' : 'Copiar JSON'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar .json</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

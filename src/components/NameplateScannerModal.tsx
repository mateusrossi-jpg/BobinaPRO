import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardEdit,
  Info,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { NameplateOcrResult } from '../types/motor';

interface NameplateScannerModalProps {
  open: boolean;
  onClose: () => void;
  onApplyExtracted: (result: NameplateOcrResult) => void;
  onRegisterFromNameplate?: (result: NameplateOcrResult) => void;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024;

function isSupportedImageFile(file: File): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime) {
    return ALLOWED_IMAGE_MIMES.has(mime);
  }
  return ALLOWED_IMAGE_EXTENSIONS.test(file.name);
}

function estimateBase64Bytes(dataUrl: string): number {
  const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

function getExtractedPhotoFields(result: NameplateOcrResult): string[] {
  const fields: string[] = [];
  if (result.brand) fields.push('Fabricante');
  if (result.model) fields.push('Modelo');
  if (result.frame) fields.push('Carcaça');
  if (result.powerCv) fields.push('Potência (CV)');
  if (result.powerKw) fields.push('Potência (kW)');
  if (result.poles) fields.push('Polos');
  if (result.rpm) fields.push('RPM');
  if (result.frequencyHz) fields.push('Frequência');
  if (result.phaseType) fields.push('Fase');
  if (result.voltage) fields.push('Tensão');
  if (result.currentA) fields.push('Corrente');
  if (result.leadsCount) fields.push('Pontas');
  if (result.insulationClass) fields.push('Isolação');
  return fields;
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Falha ao preparar imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        if (estimateBase64Bytes(dataUrl) > MAX_UPLOAD_BYTES) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        }
        if (estimateBase64Bytes(dataUrl) > MAX_UPLOAD_BYTES) {
          reject(new Error('A imagem excede o limite máximo de 6 MB após compressão.'));
          return;
        }
        resolve({ base64: dataUrl, mimeType: 'image/jpeg' });
      };
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Erro ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

export const NameplateScannerModal: React.FC<NameplateScannerModalProps> = ({
  open,
  onClose,
  onApplyExtracted,
  onRegisterFromNameplate,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NameplateOcrResult | null>(null);

  if (!open) return null;

  const handleFileSelected = async (file?: File) => {
    if (!file) return;
    setError(null);
    setResult(null);

    if (!isSupportedImageFile(file)) {
      setError('Formato não suportado. Envie apenas imagens JPG, PNG ou WebP.');
      return;
    }

    if (file.size > MAX_RAW_FILE_BYTES) {
      setError('Arquivo muito grande. Escolha uma foto menor que 20 MB.');
      return;
    }

    setLoading(true);
    try {
      const { base64, mimeType } = await compressImageToBase64(file);
      setPreviewUrl(base64);

      const response = await fetch('/api/ocr-nameplate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Não foi possível ler os dados da placa.');
      }
      setResult(data.extracted as NameplateOcrResult);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao processar foto da placa. Tente uma foto mais nítida.'
      );
    } finally {
      setLoading(false);
    }
  };

  const resetState = () => {
    setPreviewUrl(null);
    setResult(null);
    setError(null);
    setLoading(false);
  };

  const extractedFields = result ? getExtractedPhotoFields(result) : [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg w-full max-w-xl overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-zinc-100">
              Leitura da Placa de Identificação
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              Tire uma foto nítida da plaqueta metálica (JPG, PNG ou WebP) para buscar no catálogo validado.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetState();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              handleFileSelected(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={loading}
              className="min-h-[48px] px-4 py-2.5 rounded-md bg-amber-700 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-amber-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-4 h-4" />
              <span>Tirar Foto com Câmera</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="min-h-[48px] px-4 py-2.5 rounded-md bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-100 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>Escolher da Galeria</span>
            </button>
          </div>

          {previewUrl && (
            <div className="relative rounded-lg border border-slate-200 dark:border-zinc-800 overflow-hidden bg-slate-950">
              <img
                src={previewUrl}
                alt="Pré-visualização da placa do motor"
                className="w-full max-h-56 object-contain mx-auto"
                referrerPolicy="no-referrer"
              />
              {loading && (
                <div className="absolute inset-0 bg-slate-900/70 flex flex-col items-center justify-center gap-2 text-white">
                  <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                  <span className="text-sm font-medium">Lendo dados da placa...</span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">Não foi possível concluir a leitura</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {result && (
            <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-800/70 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>Dados identificados na placa (somente leitura — nada foi salvo)</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block">Fabricante</span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">{result.brand || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block">Modelo</span>
                  <span className="font-semibold text-slate-900 dark:text-zinc-100">{result.model || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block">Carcaça</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">{result.frame || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block">Potência</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                    {result.powerCv ? `${result.powerCv} CV` : result.powerKw ? `${result.powerKw} kW` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block">Polos / RPM</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">
                    {result.poles ? `${result.poles}P` : '—'} {result.rpm ? `(${result.rpm})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block">Tensão / Fase</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100">
                    {result.voltage || '—'} {result.phaseType === 'monofasico' ? '1~' : result.phaseType === 'trifasico' ? '3~' : ''}
                  </span>
                </div>
              </div>

              {/* Short visual notice about field origin & mandatory bench verification */}
              <div className="p-3 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Campos lidos da foto:{' '}
                    <span className="font-normal">
                      {extractedFields.length > 0 ? extractedFields.join(', ') : 'nenhum campo legível'}.
                    </span>
                  </p>
                  <p className="text-amber-800 dark:text-amber-300/90 leading-relaxed">
                    Os dados internos de bobinagem (ranhuras, passo, espiras e bitola do fio) não constam na placa metálica e devem ser conferidos no estator ou puxados do catálogo validado.
                  </p>
                </div>
              </div>

              {result.confidenceNote && (
                <p className="text-xs text-slate-600 dark:text-zinc-300 border-t border-slate-200 dark:border-zinc-700 pt-2.5">
                  {result.confidenceNote}
                </p>
              )}
            </div>
          )}
        </div>

        {result && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={resetState}
              className="min-h-[42px] px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800 rounded-md cursor-pointer"
            >
              Nova Foto
            </button>
            {onRegisterFromNameplate && (
              <button
                type="button"
                onClick={() => {
                  onRegisterFromNameplate(result);
                  resetState();
                  onClose();
                }}
                className="min-h-[42px] px-4 py-2 text-sm font-semibold text-slate-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardEdit className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>Cadastrar Novo com Placa</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onApplyExtracted(result);
                resetState();
                onClose();
              }}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>Buscar no Catálogo Validado</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Move,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface SvgDiagramTooltip {
  /** X coordinate in SVG viewBox units (optional; falls back to top-center banner if omitted) */
  svgX?: number;
  /** Y coordinate in SVG viewBox units */
  svgY?: number;
  /** Short category badge, e.g. "Jumper Série", "Jumper Paralelo", "Ponta / Terminal" */
  kindLabel: string;
  /** Accent hex color for badge & border */
  accentColor: string;
  /** Primary title, e.g. "Fase U · G1 → G2" or "Ponta 1 (U1)" */
  title: string;
  /** Monospace connection formula, e.g. "Ranhura 1 (Sup) ──▶ Ranhura 10 (Inf)" */
  connection: string;
  /** Technical explanation */
  detail?: string;
  /** Whether the tooltip is pinned by click/tap (shows close button) */
  pinned?: boolean;
  onClose?: () => void;
}

interface InteractiveSvgViewportProps {
  baseWidth: number;
  baseHeight: number;
  ariaLabel: string;
  children: React.ReactNode;
  resetKey?: string | number;
  className?: string;
  tooltip?: SvgDiagramTooltip | null;
  expanded?: boolean;
  onToggleExpand?: () => void;
  extraControls?: React.ReactNode;
  /** Optional filename prefix when exporting high-res PNG image of the diagram */
  exportFileName?: string;
  /** Optional print / PDF callback surfaced right in the viewport toolbar */
  onPrintDiagram?: () => void;
  /** Optional total slot count to display slot range on the horizontal pan slider */
  slotCount?: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4.5;

const SVG_CSS_VAR_NAMES = [
  '--svg-paper',
  '--svg-surface',
  '--svg-surface-alt',
  '--svg-border',
  '--svg-border-soft',
  '--svg-ink',
  '--svg-muted',
  '--svg-text-sec',
  '--svg-l1-text',
  '--svg-l2-text',
  '--svg-amber-box',
  '--svg-amber-stroke',
  '--svg-amber-text',
  '--svg-amber-text-deep',
  '--svg-grp-1',
  '--svg-grp-2',
  '--svg-grp-3',
  '--svg-grp-4',
  '--svg-grp-5',
  '--svg-grp-6',
  '--svg-grp-7',
  '--svg-grp-8',
] as const;

export const InteractiveSvgViewport: React.FC<InteractiveSvgViewportProps> = ({
  baseWidth,
  baseHeight,
  ariaLabel,
  children,
  resetKey,
  className = '',
  tooltip = null,
  expanded = false,
  onToggleExpand,
  extraControls,
  exportFileName = 'bobinapro-esquema',
  onPrintDiagram,
  slotCount,
}) => {
  const isWideDiagram = baseWidth / Math.max(1, baseHeight) >= 1.85;
  const getInitialZoom = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 640 && isWideDiagram) {
      return 1.75;
    }
    return 1;
  };

  const [zoom, setZoom] = useState<number>(getInitialZoom);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const panSliderId = useId();

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragOriginRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const pinchStateRef = useRef<{
    initialDistance: number;
    initialZoom: number;
    centerSvgX: number;
    centerSvgY: number;
  } | null>(null);

  useEffect(() => {
    setZoom(getInitialZoom());
    setPan({ x: 0, y: 0 });
    activePointersRef.current.clear();
    dragOriginRef.current = null;
    pinchStateRef.current = null;
    setIsDragging(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, baseWidth, baseHeight]);

  useEffect(() => {
    if (!expanded || !onToggleExpand) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggleExpand();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [expanded, onToggleExpand]);

  const clampPan = (nextX: number, nextY: number, nextZoom: number) => {
    const viewW = baseWidth / nextZoom;
    const viewH = baseHeight / nextZoom;
    const maxX = Math.max(0, baseWidth - viewW);
    const maxY = Math.max(0, baseHeight - viewH);
    return {
      x: Math.min(maxX, Math.max(0, nextX)),
      y: Math.min(maxY, Math.max(0, nextY)),
    };
  };

  const zoomAroundPoint = (
    targetZoomRaw: number,
    normX = 0.5,
    normY = 0.5
  ) => {
    const nextZoom = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, Number(targetZoomRaw.toFixed(2)))
    );
    setZoom((prevZoom) => {
      if (nextZoom === prevZoom) return prevZoom;
      setPan((prevPan) => {
        if (nextZoom === 1) return { x: 0, y: 0 };
        const prevW = baseWidth / prevZoom;
        const prevH = baseHeight / prevZoom;
        const targetSvgX = prevPan.x + normX * prevW;
        const targetSvgY = prevPan.y + normY * prevH;
        const nextW = baseWidth / nextZoom;
        const nextH = baseHeight / nextZoom;
        return clampPan(
          targetSvgX - normX * nextW,
          targetSvgY - normY * nextH,
          nextZoom
        );
      });
      return nextZoom;
    });
  };

  const stepPanHorizontal = (direction: -1 | 1) => {
    if (zoom <= 1.02) {
      const targetZoom = 1.85;
      setZoom(targetZoom);
      const nextVw = baseWidth / targetZoom;
      const step = nextVw * 0.35 * direction;
      setPan(clampPan(step, 0, targetZoom));
      return;
    }
    const vw = baseWidth / zoom;
    const step = vw * 0.38 * direction;
    setPan((prev) => clampPan(prev.x + step, prev.y, zoom));
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleMobileFocusSlots = () => {
    const target = zoom > 1.35 ? 1 : 2.0;
    setZoom(target);
    setPan({ x: 0, y: 0 });
  };

  const handleExportPng = async () => {
    const sourceSvg = svgRef.current;
    if (!sourceSvg || isExportingPng) return;

    setIsExportingPng(true);
    try {
      const clone = sourceSvg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('viewBox', `0 0 ${baseWidth} ${baseHeight}`);
      clone.setAttribute('width', String(baseWidth * 2));
      clone.setAttribute('height', String(baseHeight * 2));

      const rootStyle = window.getComputedStyle(document.documentElement);
      const varMap: Record<string, string> = {};
      for (const varName of SVG_CSS_VAR_NAMES) {
        const val = rootStyle.getPropertyValue(varName).trim();
        if (val) {
          varMap[varName] = val;
        }
      }

      let svgMarkup = new XMLSerializer().serializeToString(clone);
      for (const [varName, resolvedValue] of Object.entries(varMap)) {
        const pattern = new RegExp(`var\\(\\s*${varName}\\s*\\)`, 'g');
        svgMarkup = svgMarkup.replace(pattern, resolvedValue);
      }

      const paperBg = varMap['--svg-paper'] || '#ffffff';
      const svgBlob = new Blob([svgMarkup], {
        type: 'image/svg+xml;charset=utf-8',
      });
      const url = URL.createObjectURL(svgBlob);

      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const scale = 2;
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(baseWidth * scale);
            canvas.height = Math.round(baseHeight * scale);
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              reject(new Error('Contexto 2D indisponível'));
              return;
            }
            ctx.fillStyle = paperBg;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            const pngUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            const dateStamp = new Date().toISOString().slice(0, 10);
            const cleanPrefix = exportFileName
              .toLowerCase()
              .replace(/[^a-z0-9-_]+/g, '-')
              .replace(/^-|-$/g, '');
            link.href = pngUrl;
            link.download = `${cleanPrefix || 'bobinapro-esquema'}-${dateStamp}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            resolve();
          } catch (err) {
            reject(err);
          } finally {
            URL.revokeObjectURL(url);
          }
        };
        img.onerror = (err) => {
          URL.revokeObjectURL(url);
          reject(err);
        };
        img.src = url;
      });
    } catch (err) {
      console.error('Erro ao exportar imagem PNG do diagrama:', err);
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey && zoom === 1) {
      return;
    }
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    const normX =
      rect && rect.width > 0
        ? Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
        : 0.5;
    const normY =
      rect && rect.height > 0
        ? Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
        : 0.5;
    const delta = e.deltaY < 0 ? 0.3 : -0.3;
    zoomAroundPoint(zoom + delta, normX, normY);
  };

  const getPointerDistance = (
    p1: { x: number; y: number },
    p2: { x: number; y: number }
  ) => Math.hypot(p2.x - p1.x, p2.y - p1.y);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as Element | null;
    if (target?.closest('[data-interactive-node="true"]')) {
      return;
    }

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = getPointerDistance(pts[0], pts[1]);
      const rect = e.currentTarget.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const normX =
        rect.width > 0 ? Math.min(1, Math.max(0, (midX - rect.left) / rect.width)) : 0.5;
      const normY =
        rect.height > 0 ? Math.min(1, Math.max(0, (midY - rect.top) / rect.height)) : 0.5;
      const viewW = baseWidth / zoom;
      const viewH = baseHeight / zoom;

      pinchStateRef.current = {
        initialDistance: Math.max(10, dist),
        initialZoom: zoom,
        centerSvgX: pan.x + normX * viewW,
        centerSvgY: pan.y + normY * viewH,
      };
      dragOriginRef.current = null;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture issues on synthetic events
      }
      return;
    }

    if (zoom <= 1) return;

    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture errors
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = getPointerDistance(pts[0], pts[1]);
      const scale = dist / pinchStateRef.current.initialDistance;
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Number((pinchStateRef.current.initialZoom * scale).toFixed(2)))
      );

      const rect = e.currentTarget.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const normX =
        rect.width > 0 ? Math.min(1, Math.max(0, (midX - rect.left) / rect.width)) : 0.5;
      const normY =
        rect.height > 0 ? Math.min(1, Math.max(0, (midY - rect.top) / rect.height)) : 0.5;

      const nextW = baseWidth / nextZoom;
      const nextH = baseHeight / nextZoom;
      const nextPan =
        nextZoom === 1
          ? { x: 0, y: 0 }
          : clampPan(
              pinchStateRef.current.centerSvgX - normX * nextW,
              pinchStateRef.current.centerSvgY - normY * nextH,
              nextZoom
            );

      setZoom(nextZoom);
      setPan(nextPan);
      return;
    }

    if (!dragOriginRef.current || zoom <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const viewW = baseWidth / zoom;
    const viewH = baseHeight / zoom;
    const dxSvg =
      ((e.clientX - dragOriginRef.current.clientX) / rect.width) * viewW;
    const dySvg =
      ((e.clientY - dragOriginRef.current.clientY) / rect.height) * viewH;

    setPan(
      clampPan(
        dragOriginRef.current.panX - dxSvg,
        dragOriginRef.current.panY - dySvg,
        zoom
      )
    );
  };

  const endPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (activePointersRef.current.size === 1 && zoom > 1) {
      const remaining = Array.from(activePointersRef.current.values())[0];
      dragOriginRef.current = {
        clientX: remaining.x,
        clientY: remaining.y,
        panX: pan.x,
        panY: pan.y,
      };
    } else if (activePointersRef.current.size === 0) {
      dragOriginRef.current = null;
      setIsDragging(false);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const viewW = baseWidth / zoom;
  const viewH = baseHeight / zoom;
  const maxPanX = Math.max(0, baseWidth - viewW);
  const panProgressPct = maxPanX > 0 ? Math.round((pan.x / maxPanX) * 100) : 0;

  const approxStartSlot =
    slotCount && slotCount > 1
      ? Math.max(1, Math.min(slotCount, Math.round((pan.x / baseWidth) * slotCount) + 1))
      : null;
  const approxEndSlot =
    slotCount && slotCount > 1
      ? Math.max(
          approxStartSlot || 1,
          Math.min(slotCount, Math.round(((pan.x + viewW) / baseWidth) * slotCount))
        )
      : null;

  const computeTooltipPosition = () => {
    if (!tooltip) return null;
    if (typeof tooltip.svgX !== 'number' || typeof tooltip.svgY !== 'number') {
      return { leftPct: 50, topPct: 10, placement: 'top-banner' as const };
    }
    const rawX = ((tooltip.svgX - pan.x) / viewW) * 100;
    const rawY = ((tooltip.svgY - pan.y) / viewH) * 100;
    const leftPct = Math.min(82, Math.max(18, rawX));
    const placeBelow = rawY < 32;
    const topPct = placeBelow
      ? Math.min(86, Math.max(12, rawY + 7))
      : Math.min(88, Math.max(10, rawY - 6));
    return {
      leftPct,
      topPct,
      placement: placeBelow ? ('below' as const) : ('above' as const),
    };
  };

  const tooltipPos = computeTooltipPosition();

  return (
    <div
      className={`relative bg-white dark:bg-zinc-900 select-none ${
        expanded ? 'flex-1 flex flex-col min-h-0' : ''
      } ${className}`}
      onWheel={handleWheel}
    >
      {/* Large Mobile-Friendly Diagram Control Bar (44px+ hit targets) */}
      <div className="no-print border-b border-zinc-200 dark:border-zinc-800 bg-zinc-100/95 dark:bg-zinc-900/95 px-2.5 sm:px-3.5 py-2 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Left: Quick Horizontal Pan & Zoom Controls */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => stepPanHorizontal(-1)}
                aria-label="Deslizar diagrama para a esquerda"
                title="Deslizar para as ranhuras à esquerda"
                className="min-h-[42px] min-w-[42px] px-2 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="px-2 text-[11px] font-mono font-bold text-zinc-700 dark:text-zinc-200 select-none whitespace-nowrap">
                {approxStartSlot && approxEndSlot && zoom > 1.05
                  ? `Ranh. ${approxStartSlot}–${approxEndSlot}`
                  : zoom > 1.02
                  ? 'Arraste'
                  : '100%'}
              </span>
              <button
                type="button"
                onClick={() => stepPanHorizontal(1)}
                aria-label="Deslizar diagrama para a direita"
                title="Deslizar para as ranhuras à direita"
                className="min-h-[42px] min-w-[42px] px-2 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Zoom Stepper + 1-Tap Zoom Cycle */}
            <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => zoomAroundPoint(zoom - 0.4)}
                disabled={zoom <= MIN_ZOOM}
                aria-label="Diminuir zoom"
                title="Reduzir zoom (-)"
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() =>
                  zoomAroundPoint(zoom >= 2.3 ? 1 : zoom >= 1.5 ? 2.5 : 1.75)
                }
                title="Toque para alternar nível de zoom rápido (100% / 175% / 250%)"
                className="min-h-[42px] px-2.5 font-mono text-xs font-extrabold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg tabular-nums cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>

              <button
                type="button"
                onClick={() => zoomAroundPoint(zoom + 0.4)}
                disabled={zoom >= MAX_ZOOM}
                aria-label="Aumentar zoom"
                title="Ampliar zoom (+)"
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {isWideDiagram && (
              <button
                type="button"
                onClick={handleMobileFocusSlots}
                className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-amber-950 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/80 rounded-xl hover:bg-amber-200/80 dark:hover:bg-amber-900/70 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Alternar entre visão panorâmica 100% e zoom focado nas ranhuras"
              >
                {zoom > 1.35 ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Ver 100%</span>
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-3.5 h-3.5 shrink-0" />
                    <span>Zoom Ranhuras (200%)</span>
                  </>
                )}
              </button>
            )}

            {zoom > 1.02 && !isWideDiagram && (
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[42px] px-3 py-1.5 text-xs font-bold rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 inline-flex items-center gap-1.5 cursor-pointer"
                title="Resetar visualização para 100%"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>100%</span>
              </button>
            )}
          </div>

          {/* Right: PNG Image Download, PDF/Print, Extra Controls & Fullscreen Button */}
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            {extraControls}

            <button
              type="button"
              onClick={handleExportPng}
              disabled={isExportingPng}
              className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shadow-2xs"
              title="Baixar imagem PNG em alta resolução do esquema completo"
            >
              <Download className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{isExportingPng ? 'Gerando...' : 'Baixar PNG'}</span>
            </button>

            {onPrintDiagram && (
              <button
                type="button"
                onClick={onPrintDiagram}
                className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                title="Gerar PDF ou imprimir o esquema técnico para a bancada"
              >
                <Printer className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="hidden sm:inline">Gerar PDF / Imprimir</span>
                <span className="sm:hidden">PDF</span>
              </button>
            )}

            {onToggleExpand && (
              <button
                type="button"
                onClick={onToggleExpand}
                className={`min-h-[42px] px-3.5 py-1.5 text-xs font-bold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs ${
                  expanded
                    ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-500'
                    : 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100 hover:bg-zinc-800 dark:hover:bg-zinc-200'
                }`}
                title={expanded ? 'Fechar Tela Cheia (Esc)' : 'Abrir diagrama em Tela Cheia'}
              >
                {expanded ? (
                  <>
                    <Minimize2 className="w-4 h-4 shrink-0" />
                    <span>Fechar Tela Cheia</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4 shrink-0" />
                    <span>Tela Cheia</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Thumb Slider when zoomed in for effortless 1-finger panning across 24/36/48 slots */}
        {maxPanX > 4 && (
          <div className="flex items-center gap-2.5 pt-1.5 border-t border-zinc-200/80 dark:border-zinc-800">
            <label
              htmlFor={panSliderId}
              className="text-[11px] font-mono font-bold text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1 shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                {slotCount
                  ? `Correr Ranhuras (1 ↔ ${slotCount}):`
                  : 'Deslizar Horizontal:'}
              </span>
            </label>
            <input
              id={panSliderId}
              type="range"
              min={0}
              max={Math.round(maxPanX)}
              value={Math.round(pan.x)}
              onChange={(e) => {
                const nextX = Number(e.target.value);
                setPan((prev) => clampPan(nextX, prev.y, zoom));
              }}
              className="flex-1 h-2.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg accent-amber-600 cursor-pointer"
            />
            <span className="text-[11px] font-mono font-bold text-amber-800 dark:text-amber-300 tabular-nums shrink-0 inline-flex items-center gap-1">
              <Move className="w-3 h-3 hidden sm:inline" />
              {panProgressPct}%
            </span>
          </div>
        )}
      </div>

      {/* Interactive SVG Canvas + Floating Pop-Up Tooltip */}
      <div
        className={`relative overflow-hidden ${
          expanded ? 'flex-1 flex items-center justify-center p-2 sm:p-4' : 'p-1.5 sm:p-3'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={`${pan.x} ${pan.y} ${viewW} ${viewH}`}
          className={`w-full block ${
            expanded
              ? 'h-full max-h-[82vh]'
              : isWideDiagram
              ? 'h-auto min-h-[290px] sm:min-h-[380px]'
              : 'h-auto min-h-[250px] sm:min-h-[330px]'
          } ${
            zoom > 1
              ? isDragging
                ? 'cursor-grabbing'
                : 'cursor-grab'
              : 'cursor-default'
          }`}
          style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
          role="img"
          aria-label={ariaLabel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
        >
          {children}
        </svg>

        {/* Contextual Pop-Up Tooltip Overlay */}
        {tooltip && tooltipPos && (
          <div
            style={
              tooltipPos.placement === 'top-banner'
                ? { left: '50%', top: '8px', transform: 'translateX(-50%)' }
                : {
                    left: `${tooltipPos.leftPct}%`,
                    top: `${tooltipPos.topPct}%`,
                    transform:
                      tooltipPos.placement === 'above'
                        ? 'translate(-50%, -100%)'
                        : 'translate(-50%, 0)',
                  }
            }
            className="no-print absolute z-20 w-68 sm:w-80 max-w-[92%] bg-slate-900/95 text-white rounded-xl shadow-xl border border-slate-700/90 p-3 text-xs pointer-events-auto backdrop-blur-xs transition-all duration-150"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: tooltip.accentColor }}
                />
                {tooltip.kindLabel}
              </span>
              {tooltip.onClose && (
                <button
                  type="button"
                  onClick={tooltip.onClose}
                  className="text-slate-400 hover:text-white p-1 rounded cursor-pointer"
                  aria-label="Fechar detalhe"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="font-bold text-white text-xs leading-snug">
              {tooltip.title}
            </div>

            <div
              className="mt-1.5 font-mono text-[11px] font-semibold px-2 py-1 rounded bg-slate-950/90 border-l-2 text-amber-200 tabular-nums"
              style={{ borderLeftColor: tooltip.accentColor }}
            >
              {tooltip.connection}
            </div>

            {tooltip.detail && (
              <p className="mt-1.5 text-[11px] text-slate-300 leading-relaxed">
                {tooltip.detail}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

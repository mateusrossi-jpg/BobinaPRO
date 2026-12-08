import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  Palette,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import {
  buildWindingPlan,
  PHASE_COLORS,
  type PhysicalCoil,
  type SlotTerminal,
  type WindingPhaseId,
} from '../lib/windingEngine';
import { InteractiveSvgViewport, type SvgDiagramTooltip } from './InteractiveSvgViewport';

type ColorMode = 'phase' | 'group';

const GROUP_PALETTE = [
  'var(--svg-grp-1)',
  'var(--svg-grp-2)',
  'var(--svg-grp-3)',
  'var(--svg-grp-4)',
  'var(--svg-grp-5)',
  'var(--svg-grp-6)',
  'var(--svg-grp-7)',
  'var(--svg-grp-8)',
];

function getGroupColor(orderGroupIdx: number, phase: WindingPhaseId): string {
  const phaseOffset = phase === 'U' ? 0 : phase === 'V' ? 2 : phase === 'W' ? 4 : 3;
  return GROUP_PALETTE[(orderGroupIdx + phaseOffset) % GROUP_PALETTE.length];
}

function formatTerminalHint(t: SlotTerminal, isDoubleLayer: boolean, isMono: boolean): string {
  if (!isDoubleLayer || t.side === 'single') return `Ranhura ${t.slot}`;
  if (isMono) {
    return `Ranhura ${t.slot} (${t.side === 'top' ? 'Principal' : 'Auxiliar'})`;
  }
  return `Ranhura ${t.slot} (${t.side === 'top' ? 'Cam. Superior' : 'Cam. Inferior'})`;
}

export type BenchDiagramMode = 'planified' | 'closure' | 'unifilar' | 'multifilar';

export const PlanifiedWindingDiagram: React.FC<{
  motor: MotorSpec;
  onPrintDiagram?: () => void;
  activeDiagramMode?: BenchDiagramMode;
  onSelectDiagramMode?: (mode: BenchDiagramMode) => void;
}> = ({
  motor,
  onPrintDiagram,
  activeDiagramMode = 'planified',
  onSelectDiagramMode,
}) => {
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | 'U' | 'V' | 'W'>('ALL');
  const [colorMode, setColorMode] = useState<ColorMode>('phase');
  const [showInternalLoops, setShowInternalLoops] = useState(true);
  const [showJumpersLayer, setShowJumpersLayer] = useState(true);
  const [emphasizeLoops, setEmphasizeLoops] = useState(false);
  const [selectedJumperId, setSelectedJumperId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [selectedSlotNum, setSelectedSlotNum] = useState<number | null>(null);
  const [hoveredJumperId, setHoveredJumperId] = useState<string | null>(null);
  const [hoveredLeadId, setHoveredLeadId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const plan = useMemo(() => buildWindingPlan(motor), [motor]);
  const { validation } = plan;
  const isMono = motor.phaseType === 'monofasico';

  const activeJumperId = hoveredJumperId || selectedJumperId;
  const activeLeadId = !activeJumperId ? hoveredLeadId || selectedLeadId : null;
  const activeJumper = plan.jumpers.find((j) => j.id === activeJumperId) || null;
  const activeLead = plan.leads.find((l) => l.id === activeLeadId) || null;
  const activeSlotOcc =
    selectedSlotNum !== null
      ? plan.slotOccupations.find((o) => o.slot === selectedSlotNum) || null
      : null;

  const { slots, jumpers, leads } = plan;
  const safeSlots = Math.max(6, slots || 24);
  const slotSpacing =
    safeSlots <= 24 ? 38 : safeSlots <= 32 ? 32 : safeSlots <= 36 ? 28 : 24;
  const layerOffset = safeSlots <= 24 ? 4.8 : safeSlots <= 36 ? 4.1 : 3.4;
  const marginX = 58;
  const svgWidth = marginX * 2 + (safeSlots - 1) * slotSpacing;

  const ySlotTop = 186;
  const ySlotNum = 207;
  const yArrows = 232;
  const ySlotExit = yArrows + 9;
  const yLoopTier = ySlotExit + 18;

  const slotX = (slotNum: number) => marginX + (slotNum - 1) * slotSpacing;
  const terminalX = (t: SlotTerminal) => {
    const cx = slotX(t.slot);
    if (!plan.isDoubleLayer || t.side === 'single') return cx;
    return t.side === 'top' ? cx - layerOffset : cx + layerOffset;
  };

  // Dynamic vertical sizing based on real jumper lanes and horizontal lead crowding
  const maxLane = Math.max(...jumpers.map((j) => j.lane), 0);
  const laneStep = maxLane >= 8 ? 19 : 18;
  const yJumperBase = yLoopTier + 24;
  const jumperBandHeight = jumpers.length > 0 ? (maxLane + 1) * laneStep : 0;
  const yLeadBar = yJumperBase + jumperBandHeight + 40;

  const leadRowMap = useMemo(() => {
    const map = new Map<string, number>();
    const rowLastX: number[] = [];
    const minLeadGap = 32;
    const sorted = [...leads].sort(
      (a, b) => terminalX(a.terminal) - terminalX(b.terminal)
    );
    for (const lead of sorted) {
      const lx = terminalX(lead.terminal);
      let assignedRow = -1;
      for (let r = 0; r < rowLastX.length; r++) {
        if (lx - rowLastX[r] >= minLeadGap) {
          assignedRow = r;
          rowLastX[r] = lx;
          break;
        }
      }
      if (assignedRow === -1) {
        assignedRow = rowLastX.length;
        rowLastX.push(lx);
      }
      map.set(lead.id, assignedRow);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads, plan.isDoubleLayer, safeSlots, slotSpacing, layerOffset]);

  const leadRowStep = 40;
  const maxLeadRow = Math.max(...Array.from(leadRowMap.values()), 0);
  const svgHeight = yLeadBar + maxLeadRow * leadRowStep + 60;

  const xSeamLeft = slotX(1) - slotSpacing * 0.55;
  const xSeamRight = slotX(safeSlots) + slotSpacing * 0.55;

  const isPhaseActive = (phase: WindingPhaseId) => {
    if (phaseFilter === 'ALL') return true;
    if (isMono && phaseFilter === 'V') return phase === 'AUX';
    return phase === phaseFilter;
  };

  const resolveCoilColor = (coil: PhysicalCoil) =>
    colorMode === 'group'
      ? getGroupColor(coil.orderGroupIdx, coil.phase)
      : PHASE_COLORS[coil.phase];

  const isCoilHighlighted = (coil: PhysicalCoil) => {
    if (!isPhaseActive(coil.phase)) return false;
    if (selectedSlotNum !== null) {
      return coil.fromSlot === selectedSlotNum || coil.toSlot === selectedSlotNum;
    }
    if (activeJumper) {
      return (
        coil.phase === activeJumper.phase &&
        (coil.orderGroupIdx === activeJumper.fromGroupIdx ||
          coil.orderGroupIdx === activeJumper.toGroupIdx)
      );
    }
    if (activeLead) {
      return coil.phase === activeLead.phase;
    }
    return true;
  };

  const formatPhaseLabel = (phase: WindingPhaseId) =>
    isMono
      ? phase === 'AUX'
        ? 'Auxiliar (Partida)'
        : 'Principal (Trabalho)'
      : `Fase ${phase}`;

  const activeTooltip: SvgDiagramTooltip | null = useMemo(() => {
    if (validation.status !== 'valid') return null;

    if (activeSlotOcc) {
      const x = slotX(activeSlotOcc.slot);
      const topSide = activeSlotOcc.topLayer;
      const botSide = activeSlotOcc.bottomLayer;
      const describeSide = (
        side: NonNullable<typeof topSide>,
        layerName: string
      ) =>
        `${layerName}: ${formatPhaseLabel(side.phase)} (G${side.orderGroupIndex + 1}, ${
          side.direction === '+' ? 'Entrada ↑' : 'Saída ↓'
        })`;

      const connectionLines: string[] = [];
      if (plan.isDoubleLayer) {
        if (topSide) {
          connectionLines.push(
            describeSide(topSide, isMono ? 'Principal' : 'Cam. Sup')
          );
        }
        if (botSide) {
          connectionLines.push(
            describeSide(botSide, isMono ? 'Auxiliar' : 'Cam. Inf')
          );
        }
      } else if (topSide) {
        connectionLines.push(describeSide(topSide, 'Camada Única'));
      } else if (botSide) {
        connectionLines.push(describeSide(botSide, 'Camada Única'));
      }

      const connectedCoils = plan.coils.filter(
        (c) => c.fromSlot === activeSlotOcc.slot || c.toSlot === activeSlotOcc.slot
      );
      const coilSteps = connectedCoils
        .map((c) => `R${c.fromSlot}→R${c.toSlot} (passo 1-${c.spanSlots + 1})`)
        .join(' · ');

      return {
        svgX: x,
        svgY: ySlotNum - 14,
        kindLabel: `Inspeção da Ranhura #${activeSlotOcc.slot}`,
        accentColor: topSide ? PHASE_COLORS[topSide.phase] : '#D97706',
        title: `Ranhura ${activeSlotOcc.slot} de ${safeSlots}`,
        connection:
          connectionLines.length > 0
            ? connectionLines.join(' | ')
            : 'Ranhura vazia (sem condutores ativos)',
        detail: coilSteps ? `Bobinas conectadas: ${coilSteps}` : undefined,
        pinned: true,
        onClose: () => setSelectedSlotNum(null),
      };
    }

    if (activeJumper) {
      const xA = terminalX(activeJumper.from);
      const xB = terminalX(activeJumper.to);
      const yBus = yJumperBase + activeJumper.lane * laneStep;
      const isParallel = activeJumper.kind === 'parallel';
      const fromTxt = formatTerminalHint(activeJumper.from, plan.isDoubleLayer, isMono);
      const toTxt = formatTerminalHint(activeJumper.to, plan.isDoubleLayer, isMono);
      return {
        svgX: (xA + xB) / 2,
        svgY: yBus,
        kindLabel: isParallel
          ? 'Fechamento Paralelo'
          : plan.isConsequentPoles
          ? 'Fechamento Série (Polos Consequentes F→I)'
          : 'Fechamento Série (Polos Alternados)',
        accentColor: isParallel ? '#7C3AED' : '#EA580C',
        title: `${isMono ? (activeJumper.phase === 'AUX' ? 'Auxiliar' : 'Principal') : `Fase ${activeJumper.phase}`} · ${activeJumper.label}`,
        connection: `${fromTxt} ${isParallel ? '══' : '──▶'} ${toTxt}`,
        detail: isParallel
          ? 'Une ramos em paralelo para divisão de corrente ou nó comum interno.'
          : plan.isConsequentPoles
          ? 'Ligação Fim-com-Início (P-C) mantendo o mesmo sentido de corrente para formar polos consequentes.'
          : 'Fecha o grupo anterior ao seguinte invertendo o sentido da corrente para alternar polaridade N-S.',
        pinned: selectedJumperId === activeJumper.id,
        onClose: () => setSelectedJumperId(null),
      };
    }

    if (activeLead) {
      const x = terminalX(activeLead.terminal);
      const leadRow = leadRowMap.get(activeLead.id) ?? 0;
      const yLead = yLeadBar + leadRow * leadRowStep;
      const termTxt = formatTerminalHint(activeLead.terminal, plan.isDoubleLayer, isMono);
      return {
        svgX: x,
        svgY: yLead - 24,
        kindLabel: 'Saída da Ponta (Terminal)',
        accentColor: '#0284C7',
        title: `Ponta ${activeLead.label} (${activeLead.subLabel}) · ${
          isMono ? (activeLead.phase === 'AUX' ? 'Auxiliar' : 'Principal') : `Fase ${activeLead.phase}`
        }`,
        connection: `${activeLead.direction === 'in' ? 'Entrada' : 'Saída'} em ${termTxt}`,
        detail: `Terminal ${activeLead.label} conforme distribuição real das ranhuras e ligações internas.`,
        pinned: selectedLeadId === activeLead.id,
        onClose: () => setSelectedLeadId(null),
      };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeSlotOcc,
    activeJumper,
    activeLead,
    isMono,
    laneStep,
    leadRowMap,
    leadRowStep,
    plan.coils,
    plan.isConsequentPoles,
    plan.isDoubleLayer,
    safeSlots,
    selectedJumperId,
    selectedLeadId,
    validation.status,
    yJumperBase,
    yLeadBar,
    ySlotNum,
  ]);

  // =========================================================================
  // HONEST GUARDRAIL VIEW: UNSUPPORTED TOPOLOGY OR INVALID PARAMETERS
  // =========================================================================
  if (validation.status !== 'valid') {
    const isUnsupported = validation.status === 'unsupported';
    return (
      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900">
          <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
            Diagrama Planificado Interativo — Validação Eletromagnética
          </h3>
          <p className="text-[11px] font-mono text-slate-600 dark:text-zinc-400 mt-0.5 tabular-nums">
            {plan.subtitle}
          </p>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3">
            {isUnsupported ? (
              <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                {isUnsupported
                  ? 'Diagrama automático indisponível para esta topologia'
                  : 'Diagrama bloqueado — inconsistência eletromagnética detectada'}
              </h4>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
                {isUnsupported
                  ? validation.unsupportedReason ||
                    'Esta configuração especial não faz parte das 4 topologias padronizadas de bancada suportadas pelo motor de cálculo.'
                  : 'Para evitar erro de execução na bancada, o BobinaPro não desenha esquemas aproximados quando a matemática do estator falha na verificação de ocupação ou simetria fasorial.'}
              </p>
            </div>
          </div>

          {validation.errors.length > 0 && (
            <div className="border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30 rounded-lg p-4 space-y-2">
              <div className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                Erros de validação eletromagnética ({validation.errors.length})
              </div>
              <ul className="space-y-2 text-xs text-rose-800 dark:text-rose-300">
                {validation.errors.map((err, idx) => (
                  <li key={`${err.code}-${idx}`} className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2">
                    <span className="font-mono text-[11px] font-bold text-rose-950 dark:text-rose-100 shrink-0">
                      [{err.code}]
                    </span>
                    <span className="font-mono font-semibold text-rose-900 dark:text-rose-200 shrink-0">
                      ({err.parameter}):
                    </span>
                    <span>{err.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-zinc-800 text-xs text-slate-500 dark:text-zinc-400">
            Topologias validadas com precisão eletromagnética: Trifásico Dupla Camada (imbricado, passo encurtado e fracionário simétrico), Trifásico Camada Única Concêntrico (polos alternados e polos consequentes) e Monofásico 2/4 polos com auxiliar em quadratura de 90°.
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VALIDATED ELECTROMAGNETIC DIAGRAM RENDERER
  // =========================================================================
  const renderCoilArch = (coil: PhysicalCoil, idx: number) => {
    const color = resolveCoilColor(coil);
    const highlighted = isCoilHighlighted(coil);
    const hasFocus = Boolean(activeJumper || activeLead || phaseFilter !== 'ALL');
    const opacity = highlighted ? 1 : hasFocus ? 0.12 : 1;

    const x1 = terminalX({ slot: coil.fromSlot, side: coil.fromSide });
    const x2 = terminalX({ slot: coil.toSlot, side: coil.toSide });
    const wraps = coil.toSlot <= coil.fromSlot;
    const spanSlots = wraps ? coil.toSlot + slots - coil.fromSlot : coil.toSlot - coil.fromSlot;

    const yShoulder = ySlotTop - 16;
    const archHeight = Math.min(130, 34 + spanSlots * (slots <= 24 ? 9 : 6.2));
    const yPeak = yShoulder - archHeight;
    const strokeW =
      (slots <= 24 ? 2.6 : 2.2) + (highlighted && (activeJumper || activeLead) ? 0.8 : 0);

    const isEntryBottom = plan.isDoubleLayer && coil.fromSide === 'bottom';
    const isExitBottom = plan.isDoubleLayer && coil.toSide === 'bottom';
    const dashArch = '4.5 2.8';
    const dashStub = '3 2';

    if (!wraps) {
      const xMid = (x1 + x2) / 2;
      return (
        <g key={`coil-${coil.id}-${idx}`} opacity={opacity}>
          {/* Entry half (fromSlot -> peak): continuous for top/single, dashed for bottom */}
          <path
            d={`M ${x1} ${ySlotTop} L ${x1} ${yShoulder} L ${xMid} ${yPeak}`}
            fill="none"
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={isEntryBottom ? dashArch : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Exit half (peak -> toSlot): continuous for top/single, dashed for bottom */}
          <path
            d={`M ${xMid} ${yPeak} L ${x2} ${yShoulder} L ${x2} ${ySlotTop}`}
            fill="none"
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={isExitBottom ? dashArch : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <line
            x1={x1}
            y1={yArrows + 4}
            x2={x1}
            y2={ySlotExit}
            stroke={color}
            strokeWidth={2.0}
            strokeDasharray={isEntryBottom ? dashStub : undefined}
          />
          <line
            x1={x2}
            y1={yArrows + 4}
            x2={x2}
            y2={ySlotExit}
            stroke={color}
            strokeWidth={2.0}
            strokeDasharray={isExitBottom ? dashStub : undefined}
          />
        </g>
      );
    }

    const totalDx = spanSlots * slotSpacing;
    const seamDx = xSeamRight - x1;
    const tSeam = Math.max(0.02, Math.min(0.98, seamDx / totalDx));
    const tentY = (t: number) =>
      t <= 0.5 ? yShoulder - 2 * t * archHeight : yPeak + 2 * (t - 0.5) * archHeight;
    const ySeam = tentY(tSeam);
    const xPeakVirt = x1 + totalDx * 0.5;
    const xPeakLeft = x2 - totalDx * 0.5;

    return (
      <g key={`coil-${coil.id}-${idx}`} opacity={opacity}>
        {tSeam >= 0.5 ? (
          <>
            <path
              d={`M ${x1} ${ySlotTop} L ${x1} ${yShoulder} L ${xPeakVirt} ${yPeak}`}
              fill="none"
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={isEntryBottom ? dashArch : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={`M ${xPeakVirt} ${yPeak} L ${xSeamRight} ${ySeam}`}
              fill="none"
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={isExitBottom ? dashArch : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={`M ${xSeamLeft} ${ySeam} L ${x2} ${yShoulder} L ${x2} ${ySlotTop}`}
              fill="none"
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={isExitBottom ? dashArch : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <path
              d={`M ${x1} ${ySlotTop} L ${x1} ${yShoulder} L ${xSeamRight} ${ySeam}`}
              fill="none"
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={isEntryBottom ? dashArch : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={`M ${xSeamLeft} ${ySeam} L ${xPeakLeft} ${yPeak}`}
              fill="none"
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={isEntryBottom ? dashArch : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path
              d={`M ${xPeakLeft} ${yPeak} L ${x2} ${yShoulder} L ${x2} ${ySlotTop}`}
              fill="none"
              stroke={color}
              strokeWidth={strokeW}
              strokeDasharray={isExitBottom ? dashArch : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </>
        )}
        <line
          x1={x1}
          y1={yArrows + 4}
          x2={x1}
          y2={ySlotExit}
          stroke={color}
          strokeWidth={2.0}
          strokeDasharray={isEntryBottom ? dashStub : undefined}
        />
        <line
          x1={x2}
          y1={yArrows + 4}
          x2={x2}
          y2={ySlotExit}
          stroke={color}
          strokeWidth={2.0}
          strokeDasharray={isExitBottom ? dashStub : undefined}
        />
      </g>
    );
  };

  const renderSlotArrow = (
    ax: number,
    direction: '+' | '-',
    phase: WindingPhaseId,
    orderGroupIdx: number,
    compact: boolean
  ) => {
    const color =
      colorMode === 'group' ? getGroupColor(orderGroupIdx, phase) : PHASE_COLORS[phase];
    const active = isPhaseActive(phase);
    const dx = compact ? 2.2 : 3.2;
    const sw = compact ? 1.45 : 1.7;
    return direction === '+' ? (
      <path
        d={`M ${ax} ${yArrows + 2} L ${ax} ${yArrows - 8} M ${ax - dx} ${yArrows - 4.8} L ${ax} ${yArrows - 8} L ${ax + dx} ${yArrows - 4.8}`}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={active ? 1 : 0.16}
      />
    ) : (
      <path
        d={`M ${ax} ${yArrows - 8} L ${ax} ${yArrows + 2} M ${ax - dx} ${yArrows - 1.2} L ${ax} ${yArrows + 2} L ${ax + dx} ${yArrows - 1.2}`}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={active ? 1 : 0.16}
      />
    );
  };

  const visibleTraces = plan.traces.filter((t) => isPhaseActive(t.phase));

  const windingTypeBadge = plan.isDoubleLayer
    ? 'Dupla Camada'
    : plan.isConsequentPoles
    ? 'Camada Única (Polos Conseq.)'
    : 'Camada Única Concêntrica';

  const exportSlug = `bobinapro-planificado-${motor.brand}-${motor.model}-${safeSlots}r-${motor.poles}p`;

  return (
    <div
      className={
        expanded
          ? 'fixed inset-0 z-50 bg-white dark:bg-zinc-950 flex flex-col p-2.5 sm:p-5 overflow-y-auto'
          : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-2xs min-w-0'
      }
    >
      {/* Fullscreen Mode Switcher Bar (when in Tela Cheia, switch between Planificado/Fechamento/Unifilar/Multifilar in 1 tap) */}
      {expanded && onSelectDiagramMode && (
        <div className="no-print mb-2.5 p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Alternar Esquema em Tela Cheia ({motor.brand} {motor.model} · {motor.powerCv} CV)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 w-full sm:w-auto">
            {(
              [
                { id: 'planified', label: '1. Planificado' },
                { id: 'closure', label: '2. Fechamento' },
                { id: 'unifilar', label: '3. Unifilar' },
                { id: 'multifilar', label: '4. Multifilar' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectDiagramMode(opt.id)}
                className={`min-h-[42px] px-3 py-1.5 text-xs font-extrabold rounded-lg cursor-pointer transition-colors ${
                  activeDiagramMode === opt.id
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 hover:border-amber-500'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Top Bar: Title, Electromagnetic Validation Metrics & Large Mobile Phase / Layer Controls */}
      <div className="flex flex-col gap-3 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 min-w-0">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100 mr-1">
                Diagrama Planificado das Ranhuras (1 a {safeSlots})
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-300/80 dark:border-emerald-800 font-mono text-[11px] font-bold text-emerald-900 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Validado
              </span>
              {validation.phaseSeparationDeg !== null && (
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                  {isMono
                    ? `Δφ 90° (${validation.phaseSeparationDeg.toFixed(1)}°)`
                    : `Δφ ${validation.phaseSeparationDeg.toFixed(1)}°`}
                </span>
              )}
              {validation.windingFactorKw !== null && (
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                  kw {validation.windingFactorKw.toFixed(3)}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                {safeSlots} Ranhuras · {motor.poles} Polos
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 font-mono text-[11px] font-bold text-amber-950 dark:text-amber-300">
                {windingTypeBadge} · Passo {motor.pitch}
              </span>
            </div>
            <p className="text-xs font-mono text-zinc-600 dark:text-zinc-400 tabular-nums">
              {plan.subtitle} · Toque em qualquer número de ranhura (1 a {safeSlots}), ponte ou ponta para inspecionar.
            </p>
          </div>
        </div>

        {/* Large Touch-First Controls: Phase Filters + Intuitive Laços & Fechamento Visual Layers */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
          {/* Phase Filter Buttons (44px touch targets on mobile with vivid phase color indicators) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-0.5">
              Filtrar Fase:
            </span>
            <button
              type="button"
              onClick={() => {
                setPhaseFilter('ALL');
                setSelectedJumperId(null);
                setSelectedLeadId(null);
                setSelectedSlotNum(null);
              }}
              className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-extrabold rounded-xl border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                phaseFilter === 'ALL'
                  ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100 shadow-xs'
                  : 'bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
            >
              Todas ({isMono ? '2' : '3'})
            </button>

            <button
              type="button"
              onClick={() => {
                setPhaseFilter('U');
                setSelectedJumperId(null);
                setSelectedLeadId(null);
                setSelectedSlotNum(null);
              }}
              className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-extrabold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                phaseFilter === 'U'
                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                  : 'bg-white dark:bg-zinc-800 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700/80 hover:bg-amber-50 dark:hover:bg-amber-950/40'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full shrink-0 ${
                  phaseFilter === 'U' ? 'bg-white' : 'bg-amber-500'
                }`}
              />
              <span>{isMono ? 'Principal' : 'Fase U (L1)'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPhaseFilter('V');
                setSelectedJumperId(null);
                setSelectedLeadId(null);
                setSelectedSlotNum(null);
              }}
              className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-extrabold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                phaseFilter === 'V'
                  ? isMono
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-red-600 text-white border-red-600 shadow-xs'
                  : isMono
                  ? 'bg-white dark:bg-zinc-800 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  : 'bg-white dark:bg-zinc-800 text-red-700 dark:text-red-300 border-red-300 dark:border-red-700/80 hover:bg-red-50 dark:hover:bg-red-950/40'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full shrink-0 ${
                  phaseFilter === 'V'
                    ? 'bg-white'
                    : isMono
                    ? 'bg-emerald-500'
                    : 'bg-red-500'
                }`}
              />
              <span>{isMono ? 'Auxiliar' : 'Fase V (L2)'}</span>
            </button>

            {!isMono && (
              <button
                type="button"
                onClick={() => {
                  setPhaseFilter('W');
                  setSelectedJumperId(null);
                  setSelectedLeadId(null);
                  setSelectedSlotNum(null);
                }}
                className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-extrabold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  phaseFilter === 'W'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white dark:bg-zinc-800 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700/80 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                }`}
              >
                <span
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    phaseFilter === 'W' ? 'bg-white' : 'bg-blue-500'
                  }`}
                />
                <span>Fase W (L3)</span>
              </button>
            )}
          </div>

          {/* Intuitive Laços & Fechamento Visualization Toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            {plan.internalLoops.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!showInternalLoops) {
                    setShowInternalLoops(true);
                  } else if (!emphasizeLoops) {
                    setEmphasizeLoops(true);
                  } else {
                    setEmphasizeLoops(false);
                    setShowInternalLoops(false);
                  }
                }}
                className={`min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  emphasizeLoops
                    ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                    : showInternalLoops
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                    : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
                }`}
                title="Alternar visualização dos laços internos entre bobinas do mesmo grupo (Normal → Destacado → Oculto)"
              >
                {showInternalLoops ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                <span>
                  Laços ({plan.internalLoops.length})
                  {emphasizeLoops ? ' · Destaque' : ''}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowJumpersLayer((v) => !v)}
              className={`min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                showJumpersLayer
                  ? 'bg-orange-50 dark:bg-orange-950/50 text-orange-900 dark:text-orange-200 border-orange-300 dark:border-orange-700'
                  : 'bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
              }`}
              title="Mostrar ou ocultar pontes de fechamento (jumpers série/paralelo) entre grupos"
            >
              {showJumpersLayer ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>Fechamento ({plan.jumpers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setColorMode((m) => (m === 'phase' ? 'group' : 'phase'))}
              className={`min-h-[44px] sm:min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                colorMode === 'group'
                  ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                  : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
              title="Alternar cores entre Fase (U/V/W) ou Grupo Individual de Bobinas (G1..Gn)"
            >
              <Palette className="w-4 h-4" />
              <span>Cor: {colorMode === 'phase' ? 'Por Fase' : 'Por Grupo'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Engineering Warnings (if any non-blocking notice exists) */}
      {validation.warnings.length > 0 && (
        <div className="px-3.5 py-2 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            {validation.warnings.map((w, idx) => (
              <p key={`${w.code}-${idx}`}>
                <span className="font-mono text-[11px] font-semibold mr-1.5">[{w.code}]</span>
                <span>{w.message}</span>
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Always-Visible Visual Legend (Compreensível e Sempre Visível na Bancada e na Impressão) */}
      <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-800 dark:text-zinc-200">
        <span className="font-extrabold uppercase tracking-wider text-[10px] text-amber-800 dark:text-amber-400">
          Legenda Fixa:
        </span>

        {/* Phase Swatches */}
        <span className="inline-flex items-center gap-1.5 font-bold">
          <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
          {isMono ? 'Principal (Trabalho)' : 'Fase U (L1)'}
        </span>
        <span className="inline-flex items-center gap-1.5 font-bold">
          <span
            className={`w-3 h-3 rounded-full shrink-0 ${
              isMono ? 'bg-emerald-500' : 'bg-red-500'
            }`}
          />
          {isMono ? 'Auxiliar (Partida)' : 'Fase V (L2)'}
        </span>
        {!isMono && (
          <span className="inline-flex items-center gap-1.5 font-bold">
            <span className="w-3 h-3 rounded-full bg-blue-500 shrink-0" />
            Fase W (L3)
          </span>
        )}

        <span className="text-zinc-300 dark:text-zinc-700">|</span>

        {plan.isDoubleLayer ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <svg width="22" height="8">
                <line x1="0" y1="4" x2="22" y2="4" stroke="var(--svg-ink)" strokeWidth="2.4" />
              </svg>
              {isMono ? 'Principal (esq.)' : 'Camada Sup. (esq.)'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <svg width="22" height="8">
                <line
                  x1="0"
                  y1="4"
                  x2="22"
                  y2="4"
                  stroke="var(--svg-ink)"
                  strokeWidth="2.4"
                  strokeDasharray="4 2.5"
                />
              </svg>
              {isMono ? 'Auxiliar (dir.)' : 'Camada Inf. (dir.)'}
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <svg width="22" height="8">
              <line x1="0" y1="4" x2="22" y2="4" stroke="var(--svg-ink)" strokeWidth="2.4" />
            </svg>
            Camada Única
          </span>
        )}

        {plan.internalLoops.length > 0 && (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <svg width="22" height="8">
              <line
                x1="0"
                y1="4"
                x2="22"
                y2="4"
                stroke="#d97706"
                strokeWidth="2.4"
                strokeDasharray="2.5 2"
              />
            </svg>
            Laço Interno do Grupo
          </span>
        )}

        <span className="inline-flex items-center gap-1.5 font-medium">
          <svg width="22" height="8">
            <line x1="0" y1="4" x2="22" y2="4" stroke="#ea580c" strokeWidth="2.6" />
          </svg>
          {plan.isConsequentPoles ? 'Ponte Série (F→I)' : 'Ponte Série (I→I / F→F)'}
        </span>

        {plan.jumpers.some((j) => j.kind === 'parallel') && (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <svg width="22" height="8">
              <line
                x1="0"
                y1="4"
                x2="22"
                y2="4"
                stroke="#7c3aed"
                strokeWidth="2.6"
                strokeDasharray="5 2.5"
              />
            </svg>
            Ponte Paralela
          </span>
        )}

        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
          <span>↑ Entrada (+)</span>
          <span>·</span>
          <span>↓ Saída (-)</span>
        </span>
      </div>

      {/* Step-by-Step Jumper & Slot Inspector Bar (ideal for following connections on mobile with one thumb) */}
      <div className="no-print px-3 sm:px-3.5 py-2.5 bg-amber-50/85 dark:bg-zinc-900/95 border-b border-amber-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
        {(() => {
          const visibleJumpers = plan.jumpers.filter((j) => isPhaseActive(j.phase));
          const currentIdx = visibleJumpers.findIndex((j) => j.id === selectedJumperId);
          const hasJumperSelection = currentIdx >= 0;

          const stepJumper = (delta: -1 | 1) => {
            if (visibleJumpers.length === 0) return;
            setShowJumpersLayer(true);
            setSelectedLeadId(null);
            setHoveredLeadId(null);
            setSelectedSlotNum(null);
            if (currentIdx === -1) {
              setSelectedJumperId(
                delta > 0
                  ? visibleJumpers[0].id
                  : visibleJumpers[visibleJumpers.length - 1].id
              );
              return;
            }
            const nextIdx =
              (currentIdx + delta + visibleJumpers.length) % visibleJumpers.length;
            setSelectedJumperId(visibleJumpers[nextIdx].id);
          };

          const stepSlot = (delta: -1 | 1) => {
            setSelectedJumperId(null);
            setSelectedLeadId(null);
            setSelectedSlotNum((prev) => {
              if (prev === null) return delta > 0 ? 1 : safeSlots;
              const next = prev + delta;
              if (next < 1) return safeSlots;
              if (next > safeSlots) return 1;
              return next;
            });
          };

          return (
            <>
              <div className="min-w-0 flex-1">
                {activeSlotOcc ? (
                  <div className="font-mono font-bold text-amber-950 dark:text-amber-200 tabular-nums">
                    <span className="inline-block px-1.5 py-0.5 rounded bg-amber-600 text-white mr-1.5">
                      Ranhura #{activeSlotOcc.slot}
                    </span>
                    {activeSlotOcc.topLayer ? (
                      <span>
                        {plan.isDoubleLayer ? (isMono ? 'Prin: ' : 'Cam. Sup: ') : ''}
                        {formatPhaseLabel(activeSlotOcc.topLayer.phase)} (G
                        {activeSlotOcc.topLayer.orderGroupIndex + 1},{' '}
                        {activeSlotOcc.topLayer.direction === '+' ? '↑' : '↓'})
                      </span>
                    ) : null}
                    {activeSlotOcc.topLayer && activeSlotOcc.bottomLayer ? (
                      <span className="mx-1.5 text-zinc-400">|</span>
                    ) : null}
                    {activeSlotOcc.bottomLayer ? (
                      <span>
                        {plan.isDoubleLayer ? (isMono ? 'Aux: ' : 'Cam. Inf: ') : ''}
                        {formatPhaseLabel(activeSlotOcc.bottomLayer.phase)} (G
                        {activeSlotOcc.bottomLayer.orderGroupIndex + 1},{' '}
                        {activeSlotOcc.bottomLayer.direction === '+' ? '↑' : '↓'})
                      </span>
                    ) : null}
                  </div>
                ) : activeJumper ? (
                  <div className="font-mono font-bold text-amber-950 dark:text-amber-200 tabular-nums">
                    <span>
                      [{currentIdx >= 0 ? `${currentIdx + 1}/${visibleJumpers.length}` : 'Fechamento'}]{' '}
                      {isMono
                        ? activeJumper.phase === 'AUX'
                          ? 'Aux'
                          : 'Prin'
                        : `Fase ${activeJumper.phase}`}{' '}
                      · {activeJumper.label}:{' '}
                    </span>
                    <span className="text-zinc-950 dark:text-white underline decoration-amber-500">
                      {formatTerminalHint(activeJumper.from, plan.isDoubleLayer, isMono)} ──▶{' '}
                      {formatTerminalHint(activeJumper.to, plan.isDoubleLayer, isMono)}
                    </span>
                  </div>
                ) : activeLead ? (
                  <div className="font-mono font-bold text-sky-950 dark:text-sky-200 tabular-nums">
                    Ponta {activeLead.label} ({activeLead.subLabel}) ·{' '}
                    {activeLead.direction === 'in' ? 'Entrada' : 'Saída'} em{' '}
                    {formatTerminalHint(activeLead.terminal, plan.isDoubleLayer, isMono)}
                  </div>
                ) : (
                  <span className="text-zinc-800 dark:text-zinc-200 font-semibold">
                    Guia de Bancada: toque em uma ranhura (1–{safeSlots}) ou percorra as pontes passo a passo
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {/* Slot Stepper */}
                <div className="inline-flex items-center rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-0.5 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => stepSlot(-1)}
                    className="min-h-[38px] px-2.5 text-xs font-bold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 rounded-lg inline-flex items-center gap-0.5 cursor-pointer"
                    title="Inspecionar ranhura anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Ranh.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSlot(1)}
                    className="min-h-[38px] px-2.5 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg inline-flex items-center gap-0.5 cursor-pointer"
                    title="Inspecionar próxima ranhura"
                  >
                    <span>{selectedSlotNum ? `R${selectedSlotNum}` : 'R1..N'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Jumper Stepper */}
                {visibleJumpers.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepJumper(-1)}
                      className="min-h-[40px] px-3 py-1 text-xs font-bold text-zinc-900 dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                      title="Ponte de fechamento anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Ponte Ant.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => stepJumper(1)}
                      className="min-h-[40px] px-3.5 py-1 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                      title="Próxima ponte de fechamento"
                    >
                      <span>{hasJumperSelection ? 'Próx. Ponte' : 'Percorrer Pontes'}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}

                {(selectedJumperId || selectedLeadId || selectedSlotNum !== null) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedJumperId(null);
                      setSelectedLeadId(null);
                      setSelectedSlotNum(null);
                    }}
                    className="min-h-[40px] px-2.5 py-1 text-xs font-bold text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700 inline-flex items-center cursor-pointer"
                    aria-label="Limpar seleção"
                    title="Limpar seleção de ranhura/ponte"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </>
          );
        })()}
      </div>

      {/* Interactive Zoom & Pan Vector Canvas */}
      <InteractiveSvgViewport
        baseWidth={svgWidth}
        baseHeight={svgHeight}
        ariaLabel="Diagrama Planificado Interativo de Bobinagem"
        resetKey={`${motor.id}-${slots}-${svgWidth}-${svgHeight}`}
        tooltip={activeTooltip}
        expanded={expanded}
        onToggleExpand={() => setExpanded((v) => !v)}
        exportFileName={exportSlug}
        onPrintDiagram={onPrintDiagram}
        slotCount={safeSlots}
      >
        <rect x={2} y={2} width={svgWidth - 4} height={svgHeight - 4} rx={8} fill="var(--svg-paper)" />

        {/* Embedded SVG Technical Header Strip (appears in PNG & PDF exports too) */}
        <g>
          <rect
            x={16}
            y={10}
            width={svgWidth - 32}
            height={22}
            rx={5}
            fill="var(--svg-surface-alt)"
            stroke="var(--svg-border-soft)"
          />
          <text
            x={26}
            y={25}
            className="font-mono text-[10.5px] font-bold"
            fill="var(--svg-ink)"
          >
            {`${motor.brand.toUpperCase()} ${motor.model.toUpperCase()} · ${motor.powerCv} CV · ${motor.poles}P · ${safeSlots} RANHURAS · PASSO ${motor.pitch} · FIO ${motor.wireUsedNote || motor.wireAwg} (${motor.turnsPerCoil} ESP.) · ${windingTypeBadge.toUpperCase()}`}
          </text>
        </g>

        {/* Subtle Vertical Slot Alignment Guides (from slot header down to jumper terminals) */}
        {plan.slotOccupations.map((occ) => {
          const x = slotX(occ.slot);
          const isMajorSlot = occ.slot === 1 || occ.slot % 6 === 0 || occ.slot === safeSlots;
          const isSelectedSlot = selectedSlotNum === occ.slot;
          return (
            <line
              key={`guide-${occ.slot}`}
              x1={x}
              y1={ySlotTop - 6}
              x2={x}
              y2={ySlotExit + 4}
              stroke={
                isSelectedSlot
                  ? '#d97706'
                  : isMajorSlot
                  ? 'var(--svg-border)'
                  : 'var(--svg-border-soft)'
              }
              strokeWidth={isSelectedSlot ? 2 : isMajorSlot ? 0.9 : 0.45}
              strokeDasharray={isSelectedSlot ? undefined : '2 2'}
              opacity={isSelectedSlot ? 0.9 : 0.65}
            />
          );
        })}

        {/* Coil Arches above slots */}
        {plan.coils.map((coil, idx) => renderCoilArch(coil, idx))}

        {/* Slot Numbers (High-Contrast Interactive Badges + Active Slot Highlights) & Polarity Arrows */}
        {plan.slotOccupations.map((occ) => {
          const x = slotX(occ.slot);
          const hasTop = Boolean(occ.topLayer);
          const hasBottom = Boolean(occ.bottomLayer);
          const isDualCell = plan.isDoubleLayer && hasTop && hasBottom;
          const isMixedPhase = Boolean(
            isDualCell &&
              occ.topLayer &&
              occ.bottomLayer &&
              occ.topLayer.phase !== occ.bottomLayer.phase
          );
          const boxW = isDualCell ? (safeSlots <= 36 ? 22 : 19) : 16;
          const halfW = boxW / 2;
          const arrowDx = Math.min(layerOffset, halfW * 0.52);

          const isJumperSlot = Boolean(
            activeJumper &&
              (activeJumper.from.slot === occ.slot || activeJumper.to.slot === occ.slot)
          );
          const isLeadSlot = Boolean(activeLead && activeLead.terminal.slot === occ.slot);
          const isSelectedSlot = selectedSlotNum === occ.slot;
          const isHighlightedSlot = isSelectedSlot || isJumperSlot || isLeadSlot;

          const numBadgeW = safeSlots <= 24 ? 22 : safeSlots <= 36 ? 20 : 17.5;
          const numBadgeH = 17;

          const topColor = occ.topLayer
            ? colorMode === 'group'
              ? getGroupColor(occ.topLayer.orderGroupIndex, occ.topLayer.phase)
              : PHASE_COLORS[occ.topLayer.phase]
            : 'var(--svg-muted)';
          const bottomColor = occ.bottomLayer
            ? colorMode === 'group'
              ? getGroupColor(occ.bottomLayer.orderGroupIndex, occ.bottomLayer.phase)
              : PHASE_COLORS[occ.bottomLayer.phase]
            : 'var(--svg-muted)';

          return (
            <g
              key={`slot-${occ.slot}`}
              data-interactive-node="true"
              onClick={() => {
                setSelectedJumperId(null);
                setHoveredJumperId(null);
                setSelectedLeadId(null);
                setHoveredLeadId(null);
                setSelectedSlotNum((prev) => (prev === occ.slot ? null : occ.slot));
              }}
              className="cursor-pointer"
            >
              {/* Selection halo around active slot */}
              {isSelectedSlot && (
                <rect
                  x={x - numBadgeW / 2 - 2.5}
                  y={ySlotNum - 15}
                  width={numBadgeW + 5}
                  height={yArrows - ySlotNum + 24}
                  rx={5}
                  fill="#fef3c7"
                  fillOpacity={0.35}
                  stroke="#d97706"
                  strokeWidth={1.8}
                />
              )}

              {/* High-legibility Slot Number Pill */}
              <rect
                x={x - numBadgeW / 2}
                y={ySlotNum - 12.5}
                width={numBadgeW}
                height={numBadgeH}
                rx={4}
                fill={
                  isSelectedSlot
                    ? '#d97706'
                    : isJumperSlot
                    ? '#ea580c'
                    : isLeadSlot
                    ? '#0284c7'
                    : occ.slot === 1 || occ.slot % 6 === 0
                    ? 'var(--svg-surface-alt)'
                    : 'var(--svg-paper)'
                }
                stroke={
                  isHighlightedSlot
                    ? 'var(--svg-ink)'
                    : occ.slot === 1 || occ.slot % 6 === 0
                    ? 'var(--svg-border)'
                    : 'var(--svg-border-soft)'
                }
                strokeWidth={isHighlightedSlot ? 1.6 : 0.95}
              />
              <text
                x={x}
                y={ySlotNum}
                textAnchor="middle"
                className={`font-mono ${
                  safeSlots <= 36 ? 'text-[12px]' : 'text-[11px]'
                } font-extrabold`}
                fill={isHighlightedSlot ? '#ffffff' : 'var(--svg-ink)'}
              >
                {occ.slot}
              </text>
              <rect
                x={x - halfW}
                y={yArrows - 11.5}
                width={boxW}
                height={16}
                rx={2.5}
                fill="var(--svg-surface-alt)"
                stroke={
                  isHighlightedSlot
                    ? '#ea580c'
                    : isMixedPhase
                    ? 'var(--svg-ink)'
                    : 'var(--svg-border)'
                }
                strokeWidth={isHighlightedSlot ? 1.8 : isMixedPhase ? 1.1 : 0.85}
              />
              {isDualCell && occ.topLayer && occ.bottomLayer ? (
                <>
                  {/* Independent half-slot phase tinting so mixed-phase slots stand out immediately */}
                  {isMixedPhase && (
                    <>
                      <rect
                        x={x - halfW + 0.5}
                        y={yArrows - 10.5}
                        width={halfW - 0.5}
                        height={14}
                        rx={1.5}
                        fill={topColor}
                        fillOpacity={isPhaseActive(occ.topLayer.phase) ? 0.18 : 0.03}
                      />
                      <rect
                        x={x}
                        y={yArrows - 10.5}
                        width={halfW - 0.5}
                        height={14}
                        rx={1.5}
                        fill={bottomColor}
                        fillOpacity={isPhaseActive(occ.bottomLayer.phase) ? 0.18 : 0.03}
                      />
                    </>
                  )}
                  {/* Top-layer continuous bar (left) vs Bottom-layer dashed bar (right) */}
                  <line
                    x1={x - halfW + 1}
                    y1={yArrows - 10.5}
                    x2={x - 0.5}
                    y2={yArrows - 10.5}
                    stroke={topColor}
                    strokeWidth={2.2}
                    opacity={isPhaseActive(occ.topLayer.phase) ? 0.98 : 0.16}
                  />
                  <line
                    x1={x + 0.5}
                    y1={yArrows - 10.5}
                    x2={x + halfW - 1}
                    y2={yArrows - 10.5}
                    stroke={bottomColor}
                    strokeWidth={2.2}
                    strokeDasharray="2.2 1.4"
                    opacity={isPhaseActive(occ.bottomLayer.phase) ? 0.98 : 0.16}
                  />
                  <line
                    x1={x}
                    y1={yArrows - 10.5}
                    x2={x}
                    y2={yArrows + 3.5}
                    stroke="var(--svg-border)"
                    strokeWidth={0.75}
                  />
                  {renderSlotArrow(
                    x - arrowDx,
                    occ.topLayer.direction,
                    occ.topLayer.phase,
                    occ.topLayer.orderGroupIndex,
                    true
                  )}
                  {renderSlotArrow(
                    x + arrowDx,
                    occ.bottomLayer.direction,
                    occ.bottomLayer.phase,
                    occ.bottomLayer.orderGroupIndex,
                    true
                  )}
                </>
              ) : occ.topLayer ? (
                <>
                  {plan.isDoubleLayer && (
                    <line
                      x1={x - halfW + 1}
                      y1={yArrows - 10.5}
                      x2={x + halfW - 1}
                      y2={yArrows - 10.5}
                      stroke={topColor}
                      strokeWidth={2.2}
                      opacity={isPhaseActive(occ.topLayer.phase) ? 0.95 : 0.16}
                    />
                  )}
                  {renderSlotArrow(
                    x,
                    occ.topLayer.direction,
                    occ.topLayer.phase,
                    occ.topLayer.orderGroupIndex,
                    false
                  )}
                </>
              ) : occ.bottomLayer ? (
                <>
                  {plan.isDoubleLayer && (
                    <line
                      x1={x - halfW + 1}
                      y1={yArrows - 10.5}
                      x2={x + halfW - 1}
                      y2={yArrows - 10.5}
                      stroke={bottomColor}
                      strokeWidth={2.2}
                      strokeDasharray="2.5 1.5"
                      opacity={isPhaseActive(occ.bottomLayer.phase) ? 0.95 : 0.16}
                    />
                  )}
                  {renderSlotArrow(
                    x,
                    occ.bottomLayer.direction,
                    occ.bottomLayer.phase,
                    occ.bottomLayer.orderGroupIndex,
                    false
                  )}
                </>
              ) : (
                <text
                  x={x}
                  y={yArrows - 1}
                  textAnchor="middle"
                  className="font-mono text-[9px]"
                  fill="var(--svg-muted)"
                >
                  –
                </text>
              )}
            </g>
          );
        })}

        {/* Tier 1: Internal Inter-Coil Bridges ("Laços do Grupo") within the same group */}
        {showInternalLoops &&
          plan.internalLoops.map((lp, idx) => {
            const x1 = terminalX(lp.from);
            const x2 = terminalX(lp.to);
            const active = isPhaseActive(lp.phase);
            const focusMatch = activeJumper
              ? activeJumper.phase === lp.phase &&
                (lp.orderGroupIdx === activeJumper.fromGroupIdx ||
                  lp.orderGroupIdx === activeJumper.toGroupIdx)
              : activeLead
              ? activeLead.phase === lp.phase
              : true;
            const strokeColor =
              colorMode === 'group' ? getGroupColor(lp.orderGroupIdx, lp.phase) : lp.color;
            const yDip = yLoopTier + (idx % 2) * 5.5;
            const loopStrokeW = emphasizeLoops ? 2.7 : 1.8;
            return (
              <g key={`loop-${idx}`} opacity={active && focusMatch ? 0.95 : 0.08}>
                {emphasizeLoops && active && focusMatch && (
                  <path
                    d={`M ${x1} ${ySlotExit} L ${x1} ${yDip} L ${x2} ${yDip} L ${x2} ${ySlotExit}`}
                    fill="none"
                    stroke="#fde68a"
                    strokeWidth={6}
                    opacity={0.65}
                    strokeLinejoin="round"
                  />
                )}
                <path
                  d={`M ${x1} ${ySlotExit} L ${x1} ${yDip} L ${x2} ${yDip} L ${x2} ${ySlotExit}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={loopStrokeW}
                  strokeDasharray="2.8 2"
                />
                <circle cx={x1} cy={ySlotExit} r={emphasizeLoops ? 3 : 2.2} fill={strokeColor} />
                <circle cx={x2} cy={ySlotExit} r={emphasizeLoops ? 3 : 2.2} fill={strokeColor} />
              </g>
            );
          })}

        {/* Tier 2: Staggered Group-to-Group Jumpers ("Fechamento Série / Paralelo") */}
        {showJumpersLayer &&
          plan.jumpers.map((j) => {
            const xA = terminalX(j.from);
            const xB = terminalX(j.to);
            const yBus = yJumperBase + j.lane * laneStep;
            const active = isPhaseActive(j.phase);
            const isHighlighted = activeJumperId === j.id;
            const matchesActiveLead = activeLead ? activeLead.phase === j.phase : false;
            const hasFocus = Boolean(activeJumperId || activeLead);
            const opacity = !active
              ? 0.08
              : isHighlighted || matchesActiveLead
              ? 1
              : hasFocus
              ? 0.14
              : 1;
            const xMid = (xA + xB) / 2;
            const dirRight = xB >= xA;
            const baseJumperColor =
              colorMode === 'group' ? getGroupColor(j.fromGroupIdx, j.phase) : j.color;
            const highlightColor = j.kind === 'parallel' ? '#7C3AED' : '#EA580C';
            const jumperColor = isHighlighted ? highlightColor : baseJumperColor;

            return (
              <g
                key={j.id}
                opacity={opacity}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') setHoveredJumperId(j.id);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'mouse') setHoveredJumperId(null);
                }}
                onClick={() => {
                  setSelectedLeadId(null);
                  setHoveredLeadId(null);
                  setSelectedJumperId((prev) => (prev === j.id ? null : j.id));
                }}
                className="cursor-pointer"
              >
                {isHighlighted && (
                  <path
                    d={`M ${xA} ${ySlotExit} L ${xA} ${yBus} L ${xB} ${yBus} L ${xB} ${ySlotExit}`}
                    fill="none"
                    stroke={j.kind === 'parallel' ? '#C4B5FD' : '#FDBA74'}
                    strokeWidth={8.5}
                    opacity={0.75}
                    strokeLinejoin="round"
                  />
                )}
                <path
                  d={`M ${xA} ${ySlotExit} L ${xA} ${yBus} L ${xB} ${yBus} L ${xB} ${ySlotExit}`}
                  fill="none"
                  stroke="var(--svg-paper)"
                  strokeWidth={5}
                />
                <path
                  d={`M ${xA} ${ySlotExit} L ${xA} ${yBus} L ${xB} ${yBus} L ${xB} ${ySlotExit}`}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                />
                <path
                  d={`M ${xA} ${ySlotExit} L ${xA} ${yBus} L ${xB} ${yBus} L ${xB} ${ySlotExit}`}
                  fill="none"
                  stroke={jumperColor}
                  strokeWidth={isHighlighted ? 3.8 : 2.4}
                  strokeDasharray={j.kind === 'parallel' ? '6 2.5' : undefined}
                  strokeLinejoin="round"
                />
                <path
                  d={
                    dirRight
                      ? `M ${xMid - 4.5} ${yBus - 4} L ${xMid + 3.5} ${yBus} L ${xMid - 4.5} ${yBus + 4}`
                      : `M ${xMid + 4.5} ${yBus - 4} L ${xMid - 3.5} ${yBus} L ${xMid + 4.5} ${yBus + 4}`
                  }
                  fill="none"
                  stroke={jumperColor}
                  strokeWidth={isHighlighted ? 2.6 : 2.1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  cx={xA}
                  cy={ySlotExit}
                  r={isHighlighted ? 5.8 : 3.8}
                  fill={jumperColor}
                  stroke="var(--svg-paper)"
                  strokeWidth={1.6}
                />
                <circle
                  cx={xB}
                  cy={ySlotExit}
                  r={isHighlighted ? 5.8 : 3.8}
                  fill={jumperColor}
                  stroke="var(--svg-paper)"
                  strokeWidth={1.6}
                />
                {(phaseFilter !== 'ALL' || isHighlighted) && (
                  <text
                    x={xMid}
                    y={yBus - 5}
                    textAnchor="middle"
                    className="font-mono text-[10px] font-bold"
                    fill={jumperColor}
                    stroke="var(--svg-paper)"
                    strokeWidth={3.8}
                    paintOrder="stroke"
                  >
                    {j.label} (R{j.from.slot}→R{j.to.slot})
                  </text>
                )}
              </g>
            );
          })}

        {/* Tier 3: Numbered Output Leads (with automatic row staggering to prevent overlap on 48R/12-lead) */}
        {plan.leads.map((lead) => {
          const x = terminalX(lead.terminal);
          const leadRow = leadRowMap.get(lead.id) ?? 0;
          const yLead = yLeadBar + leadRow * leadRowStep;
          const active = isPhaseActive(lead.phase);
          const isSelected = activeLeadId === lead.id;
          const matchesActiveLead = activeLead ? activeLead.phase === lead.phase : false;
          const matchesActiveJumper = activeJumper ? activeJumper.phase === lead.phase : false;
          const hasFocus = Boolean(activeJumperId || activeLeadId);
          const opacity = !active
            ? 0.1
            : isSelected || matchesActiveLead || matchesActiveJumper
            ? 1
            : hasFocus
            ? 0.16
            : 1;
          const baseLeadColor =
            colorMode === 'group' ? getGroupColor(lead.orderGroupIdx, lead.phase) : lead.color;
          const leadColor = isSelected ? '#0284C7' : baseLeadColor;

          return (
            <g
              key={lead.id}
              opacity={opacity}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setHoveredLeadId(lead.id);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') setHoveredLeadId(null);
              }}
              onClick={() => {
                setSelectedJumperId(null);
                setHoveredJumperId(null);
                setSelectedLeadId((prev) => (prev === lead.id ? null : lead.id));
              }}
              className="cursor-pointer"
            >
              {isSelected && (
                <line
                  x1={x}
                  y1={ySlotExit}
                  x2={x}
                  y2={yLead - 12}
                  stroke="#7DD3FC"
                  strokeWidth={8.5}
                  opacity={0.65}
                />
              )}
              <line
                x1={x}
                y1={ySlotExit}
                x2={x}
                y2={yLead - 12}
                stroke="var(--svg-paper)"
                strokeWidth={5.5}
              />
              <line
                x1={x}
                y1={ySlotExit}
                x2={x}
                y2={yLead + 12}
                stroke="transparent"
                strokeWidth={14}
              />
              <line
                x1={x}
                y1={ySlotExit}
                x2={x}
                y2={yLead - 12}
                stroke={leadColor}
                strokeWidth={isSelected ? 3.8 : 2.6}
              />
              <circle
                cx={x}
                cy={ySlotExit}
                r={isSelected ? 5.8 : 4.2}
                fill={leadColor}
                stroke="var(--svg-paper)"
                strokeWidth={1.6}
              />
              <path
                d={
                  lead.direction === 'in'
                    ? `M ${x - 3.5} ${yLead - 17} L ${x} ${yLead - 23} L ${x + 3.5} ${yLead - 17}`
                    : `M ${x - 3.5} ${yLead - 23} L ${x} ${yLead - 17} L ${x + 3.5} ${yLead - 23}`
                }
                fill="none"
                stroke={leadColor}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle
                cx={x}
                cy={yLead}
                r={12}
                fill={isSelected ? leadColor : 'var(--svg-paper)'}
                stroke={leadColor}
                strokeWidth={2.4}
              />
              <text
                x={x}
                y={yLead + 4}
                textAnchor="middle"
                className="font-mono text-[11px] font-bold"
                fill={isSelected ? '#FFFFFF' : 'var(--svg-ink)'}
              >
                {lead.label}
              </text>
              <text
                x={x}
                y={yLead + 22}
                textAnchor="middle"
                className="font-mono text-[9px] font-semibold"
                fill={leadColor}
              >
                {lead.subLabel}
              </text>
            </g>
          );
        })}

        {/* Bottom Caption */}
        <text
          x={svgWidth / 2}
          y={svgHeight - 8}
          textAnchor="middle"
          className="font-sans text-[10px] font-bold tracking-wide"
          fill="var(--svg-muted)"
        >
          TOQUE EM UM JUMPER OU PONTA PARA DESTACAR AS RANHURAS · PINÇA OU + / - PARA ZOOM
        </text>
      </InteractiveSvgViewport>

      {/* Interactive Step-by-Step Winding Closure, Internal Loops & Jumper Guide */}
      <div className="border-t border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-900 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-zinc-100 uppercase tracking-wider">
              Mapa Interativo de Laços, Fechamento (Jumpers) e Saída de Pontas
            </h4>
            <p className="no-print text-[11px] text-slate-500 dark:text-zinc-400">
              Toque em qualquer ponte de fechamento ou ponta abaixo para localizar suas ranhuras no diagrama acima.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
            R = Ranhura{' '}
            {plan.isDoubleLayer
              ? isMono
                ? '· Esq = Principal · Dir = Auxiliar'
                : '· Sup = Camada Superior · Inf = Camada Inferior'
              : ''}
          </span>
        </div>

        <div className={`grid grid-cols-1 ${visibleTraces.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-3`}>
          {visibleTraces.map((trace) => {
            const phaseJumpers = plan.jumpers.filter((j) => j.phase === trace.phase);
            const phaseLeads = plan.leads.filter((l) => l.phase === trace.phase);
            const phaseLoops = plan.internalLoops.filter((lp) => lp.phase === trace.phase);

            return (
              <div
                key={trace.phase}
                className="bg-white dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 rounded-xl p-3 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-zinc-700">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: trace.color }}
                    />
                    <span className="font-bold text-slate-900 dark:text-zinc-100">{trace.title}</span>
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {phaseJumpers.length} pontes · {phaseLeads.length} pontas
                  </span>
                </div>

                <div>
                  <span className="text-[11px] font-bold text-slate-600 dark:text-zinc-300 block">
                    1. Grupos e Bobinas nas Ranhuras:
                  </span>
                  <ul className="font-mono text-[11px] text-slate-800 dark:text-zinc-200 space-y-0.5 mt-1 tabular-nums">
                    {trace.groupsSummary.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                  {phaseLoops.length > 0 && (
                    <div className="mt-1.5 px-2 py-1 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 font-mono text-[10.5px] text-amber-900 dark:text-amber-300 tabular-nums">
                      Laços internos ({phaseLoops.length}):{' '}
                      {phaseLoops.map((lp) => `R${lp.from.slot}→R${lp.to.slot}`).join(' · ')}
                    </div>
                  )}
                </div>

                <div>
                  <span className="text-[11px] font-bold text-slate-600 dark:text-zinc-300 block">
                    2. Fechamento entre Grupos (Toque para destacar):
                  </span>
                  {phaseJumpers.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {phaseJumpers.map((j) => {
                        const isSel = selectedJumperId === j.id;
                        return (
                          <button
                            key={j.id}
                            type="button"
                            onClick={() => {
                              setShowJumpersLayer(true);
                              setSelectedLeadId(null);
                              setSelectedJumperId((prev) => (prev === j.id ? null : j.id));
                            }}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border text-left transition-colors cursor-pointer tabular-nums ${
                              isSel
                                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                : 'bg-zinc-50 dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 hover:border-amber-500'
                            }`}
                          >
                            {j.label}: R{j.from.slot} → R{j.to.slot}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <ul className="font-mono text-[11px] text-slate-800 dark:text-zinc-200 space-y-0.5 mt-0.5 tabular-nums">
                      {trace.jumpersSummary.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <span className="text-[11px] font-bold text-slate-600 dark:text-zinc-300 block">
                    3. Saída das Pontas / Terminais:
                  </span>
                  {phaseLeads.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {phaseLeads.map((l) => {
                        const isSel = selectedLeadId === l.id;
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => {
                              setSelectedJumperId(null);
                              setSelectedLeadId((prev) => (prev === l.id ? null : l.id));
                            }}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border text-left transition-colors cursor-pointer tabular-nums ${
                              isSel
                                ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                : 'bg-zinc-50 dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700 hover:border-sky-500'
                            }`}
                          >
                            Ponta {l.label} ({l.subLabel}) · R{l.terminal.slot}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <ul className="font-mono text-[11px] font-semibold text-slate-900 dark:text-zinc-100 space-y-0.5 mt-0.5 tabular-nums">
                      {trace.leadsSummary.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

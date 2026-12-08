import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Info,
  RotateCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { MotorSpec } from '../types/motor';
import {
  buildWindingPlan,
  detectNineLeadTopology,
  type SlotTerminal,
  type WindingPlan,
} from '../lib/windingEngine';
import { InteractiveSvgViewport, type SvgDiagramTooltip } from './InteractiveSvgViewport';

export type DiagramMode = 'unifilar' | 'multifilar' | 'simplificado';

interface VoltageOption {
  id: string;
  label: string;
  topology: string;
  lines: { name: string; terminals: number[]; color: string }[];
  bridges: { label: string; terminals: number[] }[];
  note?: string;
}

interface HighlightSelection {
  kind: 'line' | 'bridge' | 'terminal';
  label: string;
  terminals: number[];
  color?: string;
  svgX?: number;
  svgY?: number;
  connection?: string;
  detail?: string;
  isParallel?: boolean;
}

function getVoltageOptions(motor: MotorSpec): VoltageOption[] {
  if (motor.phaseType === 'monofasico') {
    if (motor.leadsCount === 3) {
      return [
        {
          id: 'mono-3p',
          label: `${motor.voltage || 'Tensão Única'} (3 Pontas)`,
          topology: 'Comum (1), Trabalho (2) e Auxiliar (3)',
          lines: [
            { name: 'F1 / Comum', terminals: [1], color: '#D97706' },
            { name: 'F2 / Trabalho', terminals: [2], color: '#2563EB' },
            { name: 'Auxiliar (Cap.)', terminals: [3], color: '#059669' },
          ],
          bridges: [],
          note: 'Alimentar Comum (1) e Trabalho (2). O capacitor vai ligado em série entre Trabalho (2) e Auxiliar (3).',
        },
      ];
    }
    if (motor.leadsCount === 4) {
      return [
        {
          id: '110v-p',
          label: '110 / 127V (Paralelo)',
          topology: 'Bobinas Principais em Paralelo',
          lines: [
            { name: 'F1 (L1)', terminals: [1, 3], color: '#D97706' },
            { name: 'N / F2', terminals: [2, 4], color: '#2563EB' },
          ],
          bridges: [],
          note: 'Auxiliar + capacitor ligados internamente em paralelo à bobina 1-2.',
        },
        {
          id: '220v-s',
          label: '220V (Série)',
          topology: 'Bobinas Principais em Série',
          lines: [
            { name: 'F1 (L1)', terminals: [1], color: '#D97706' },
            { name: 'F2 (L2)', terminals: [4], color: '#2563EB' },
          ],
          bridges: [{ label: 'Jumper Série', terminals: [2, 3] }],
          note: 'Em 220V, o enrolamento auxiliar permanece alimentado em 110V através do ponto médio (2-3).',
        },
      ];
    }
    return [
      {
        id: 'mono-low',
        label: motor.voltage.includes('440') ? '220V (Paralelo)' : '110 / 127V (Paralelo)',
        topology: 'Principal em Paralelo + Auxiliar (5-6)',
        lines: [
          { name: 'F1 (L1)', terminals: [1, 3, 5], color: '#D97706' },
          { name: 'N / F2', terminals: [2, 4, 6], color: '#2563EB' },
        ],
        bridges: [],
        note: 'Para inverter o sentido de giro, troque a ponta 5 pela 6.',
      },
      {
        id: 'mono-high',
        label: motor.voltage.includes('440') ? '440V (Série)' : '220V (Série)',
        topology: 'Principal em Série + Auxiliar em Derivação',
        lines: [
          { name: 'F1 (L1)', terminals: [1, 5], color: '#D97706' },
          { name: 'F2 (L2)', terminals: [4], color: '#2563EB' },
        ],
        bridges: [{ label: 'Jumper Série / Ponto Médio', terminals: [2, 3, 6] }],
        note: 'Auxiliar (5-6) recebe metade da tensão da linha entre L1 e o ponto médio (2-3). Troque 5 e 6 para reverter.',
      },
    ];
  }

  if (motor.leadsCount === 12) {
    return [
      {
        id: '220-dd',
        label: '220V (ΔΔ)',
        topology: 'Duplo Triângulo',
        lines: [
          { name: 'L1 (R)', terminals: [1, 6, 7, 12], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2, 4, 8, 10], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3, 5, 9, 11], color: '#059669' },
        ],
        bridges: [],
        note: 'Permite partida Estrela-Triângulo em 220V utilizando YY na partida.',
      },
      {
        id: '380-yy',
        label: '380V (YY)',
        topology: 'Dupla Estrela',
        lines: [
          { name: 'L1 (R)', terminals: [1, 7], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2, 8], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3, 9], color: '#059669' },
        ],
        bridges: [
          { label: 'Estrela 1', terminals: [4, 5, 6] },
          { label: 'Estrela 2', terminals: [10, 11, 12] },
        ],
        note: 'Fechamento padrão industrial 380V com dois pontos estrela isolados entre si.',
      },
      {
        id: '440-d',
        label: '440V (Δ)',
        topology: 'Triângulo Série',
        lines: [
          { name: 'L1 (R)', terminals: [1, 12], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2, 10], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3, 11], color: '#059669' },
        ],
        bridges: [
          { label: 'Jumper Série U', terminals: [4, 7] },
          { label: 'Jumper Série V', terminals: [5, 8] },
          { label: 'Jumper Série W', terminals: [6, 9] },
        ],
        note: 'As duas metades de cada fase ficam em série formando um único triângulo.',
      },
      {
        id: '760-y',
        label: '760V (Y)',
        topology: 'Estrela Série',
        lines: [
          { name: 'L1 (R)', terminals: [1], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3], color: '#059669' },
        ],
        bridges: [
          { label: 'Jumper Série U', terminals: [4, 7] },
          { label: 'Jumper Série V', terminals: [5, 8] },
          { label: 'Jumper Série W', terminals: [6, 9] },
          { label: 'Estrela', terminals: [10, 11, 12] },
        ],
        note: 'Utilizado também como estágio inicial na partida Estrela-Triângulo em 440V.',
      },
    ];
  }

  if (motor.leadsCount === 9) {
    const nineLeadTopology = detectNineLeadTopology(motor);
    if (nineLeadTopology === 'delta') {
      return [
        {
          id: '220-dd-9',
          label: '220V (ΔΔ)',
          topology: 'Duplo Triângulo (9 Pontas Δ Interno)',
          lines: [
            { name: 'L1 (R)', terminals: [1, 6, 7], color: '#D97706' },
            { name: 'L2 (S)', terminals: [2, 4, 8], color: '#2563EB' },
            { name: 'L3 (T)', terminals: [3, 5, 9], color: '#059669' },
          ],
          bridges: [],
          note: 'Motor 9 pontas com Triângulo interno: NUNCA unir 4-5-6 (curto-circuito direto).',
        },
        {
          id: '440-d-9',
          label: '440V (Δ)',
          topology: 'Triângulo Série (9 Pontas Δ Interno)',
          lines: [
            { name: 'L1 (R)', terminals: [1], color: '#D97706' },
            { name: 'L2 (S)', terminals: [2], color: '#2563EB' },
            { name: 'L3 (T)', terminals: [3], color: '#059669' },
          ],
          bridges: [
            { label: 'Jumper Série U', terminals: [4, 7] },
            { label: 'Jumper Série V', terminals: [5, 8] },
            { label: 'Jumper Série W', terminals: [6, 9] },
          ],
          note: 'Triângulo fechado internamente nas extremidades 10-11-12.',
        },
      ];
    }
    return [
      {
        id: '220-yy',
        label: '220V (YY)',
        topology: 'Dupla Estrela (9 Pontas Y Interno NEMA)',
        lines: [
          { name: 'L1 (R)', terminals: [1, 7], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2, 8], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3, 9], color: '#059669' },
        ],
        bridges: [{ label: 'Estrela 1', terminals: [4, 5, 6] }],
        note: 'Exclusivo para 9 pontas Estrela interna (10-11-12 fechados na cabeça de bobina). Nunca unir 4-5-6 em 9 pontas Triângulo interno.',
      },
      {
        id: '440-y',
        label: '440V (Y)',
        topology: 'Estrela Série (9 Pontas Y Interno NEMA)',
        lines: [
          { name: 'L1 (R)', terminals: [1], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3], color: '#059669' },
        ],
        bridges: [
          { label: 'Jumper Série U', terminals: [4, 7] },
          { label: 'Jumper Série V', terminals: [5, 8] },
          { label: 'Jumper Série W', terminals: [6, 9] },
        ],
        note: 'Ponto estrela (10-11-12) permanece fechado internamente na cabeça de bobina.',
      },
    ];
  }

  if (motor.leadsCount === 3) {
    return [
      {
        id: '3p-single',
        label: motor.voltage || 'Tensão Única',
        topology: 'Fechamento Interno (3 Pontas)',
        lines: [
          { name: 'L1 (R)', terminals: [1], color: '#D97706' },
          { name: 'L2 (S)', terminals: [2], color: '#2563EB' },
          { name: 'L3 (T)', terminals: [3], color: '#059669' },
        ],
        bridges: [],
        note: 'Para inverter a rotação, troque duas fases quaisquer na alimentação (ex: L1 com L2).',
      },
    ];
  }

  return [
    {
      id: '220-d',
      label: '220V (Δ)',
      topology: 'Triângulo (Menor Tensão)',
      lines: [
        { name: 'L1 (R / U1)', terminals: [1, 6], color: '#D97706' },
        { name: 'L2 (S / V1)', terminals: [2, 4], color: '#2563EB' },
        { name: 'L3 (T / W1)', terminals: [3, 5], color: '#059669' },
      ],
      bridges: [],
      note: 'Equivalência IEC: 1=U1, 2=V1, 3=W1, 4=U2, 5=V2, 6=W2.',
    },
    {
      id: '380-y',
      label: '380V (Y)',
      topology: 'Estrela (Maior Tensão)',
      lines: [
        { name: 'L1 (R / U1)', terminals: [1], color: '#D97706' },
        { name: 'L2 (S / V1)', terminals: [2], color: '#2563EB' },
        { name: 'L3 (T / W1)', terminals: [3], color: '#059669' },
      ],
      bridges: [{ label: 'Ponte Estrela', terminals: [4, 5, 6] }],
      note: 'Ponte curto-circuitando os terminais 4-5-6 (U2-V2-W2) na caixa de ligação.',
    },
  ];
}

function CoilGraphic({
  x1,
  y1,
  x2,
  y2,
  color,
  highlighted = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  highlighted?: boolean;
}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const midStart = Math.max(20, len / 2 - 36);
  const midEnd = midStart + 72;
  const sw = highlighted ? 3.4 : 2.5;

  return (
    <g transform={`translate(${x1}, ${y1}) rotate(${angle})`}>
      {highlighted && (
        <line x1={0} y1={0} x2={len} y2={0} stroke="#F59E0B" strokeWidth={8} opacity={0.22} />
      )}
      <line x1={0} y1={0} x2={midStart} y2={0} stroke={color} strokeWidth={sw} />
      <path
        d={`M ${midStart} 0 C ${midStart + 4} -14, ${midStart + 14} -14, ${midStart + 18} 0 C ${midStart + 22} -14, ${midStart + 32} -14, ${midStart + 36} 0 C ${midStart + 40} -14, ${midStart + 50} -14, ${midStart + 54} 0 C ${midStart + 58} -14, ${midStart + 68} -14, ${midEnd} 0`}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeLinecap="round"
      />
      <line x1={midEnd} y1={0} x2={len} y2={0} stroke={color} strokeWidth={sw} />
    </g>
  );
}

function TerminalNode({
  cx,
  cy,
  num,
  color = 'var(--svg-ink)',
  highlighted = false,
  dimmed = false,
  onClick,
  onHoverChange,
}: {
  cx: number;
  cy: number;
  num: string | number;
  color?: string;
  highlighted?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  onHoverChange?: (hovering: boolean) => void;
}) {
  return (
    <g
      opacity={dimmed ? 0.25 : 1}
      onClick={onClick}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse' && onHoverChange) onHoverChange(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && onHoverChange) onHoverChange(false);
      }}
      className={onClick ? 'cursor-pointer' : undefined}
    >
      <circle cx={cx} cy={cy} r={22} fill="transparent" />
      {highlighted && (
        <circle cx={cx} cy={cy} r={20} fill="#F59E0B" opacity={0.28} />
      )}
      <circle
        cx={cx}
        cy={cy}
        r={14.5}
        fill={highlighted ? color : 'var(--svg-paper)'}
        stroke={color}
        strokeWidth={highlighted ? 2.8 : 2.2}
      />
      <text
        x={cx}
        y={cy + 4.5}
        textAnchor="middle"
        className="font-mono text-[12px] font-bold"
        fill={highlighted ? '#FFFFFF' : 'var(--svg-ink)'}
      >
        {num}
      </text>
    </g>
  );
}

export type BenchDiagramMode = 'planified' | 'closure' | 'unifilar' | 'multifilar';

export const WindingDiagrams: React.FC<{
  motor: MotorSpec;
  controlledMode?: DiagramMode;
  selectedVoltageId?: string;
  onSelectVoltageId?: (id: string) => void;
  onPrintDiagram?: () => void;
  activeDiagramMode?: BenchDiagramMode;
  onSelectDiagramMode?: (mode: BenchDiagramMode) => void;
}> = ({
  motor,
  controlledMode,
  selectedVoltageId: controlledVoltageId,
  onSelectVoltageId,
  onPrintDiagram,
  activeDiagramMode,
  onSelectDiagramMode,
}) => {
  const [internalMode, setInternalMode] = useState<DiagramMode>('multifilar');
  const mode = controlledMode ?? internalMode;
  const plan = useMemo(() => buildWindingPlan(motor), [motor]);
  const nineLeadTopology = useMemo(
    () => (motor.leadsCount === 9 ? detectNineLeadTopology(motor) : null),
    [motor]
  );
  const options = useMemo(() => getVoltageOptions(motor), [motor]);
  const [internalVoltageId, setInternalVoltageId] = useState<string>(options[0]?.id ?? '');
  const selectedVoltageId = controlledVoltageId || internalVoltageId;
  const setSelectedVoltageId = (id: string) => {
    setInternalVoltageId(id);
    onSelectVoltageId?.(id);
  };
  const [highlight, setHighlight] = useState<HighlightSelection | null>(null);
  const [hoveredHighlight, setHoveredHighlight] = useState<HighlightSelection | null>(null);
  const [expanded, setExpanded] = useState(false);

  const activeOption =
    options.find((o) => o.id === selectedVoltageId) || options[0];

  const isDiagramBlocked =
    plan.validation.status !== 'valid' && (mode === 'unifilar' || mode === 'multifilar');
  const activeHighlight = hoveredHighlight || highlight;

  const toggleHighlight = (next: HighlightSelection) => {
    setHighlight((prev) =>
      prev && prev.label === next.label && prev.kind === next.kind ? null : next
    );
  };

  const activeTooltip = useMemo<SvgDiagramTooltip | null>(() => {
    if (!activeHighlight || mode === 'unifilar') return null;
    if (activeHighlight.svgX === undefined || activeHighlight.svgY === undefined) return null;

    const isPinned = Boolean(
      highlight &&
        !hoveredHighlight &&
        highlight.label === activeHighlight.label &&
        highlight.kind === activeHighlight.kind
    );

    if (activeHighlight.kind === 'bridge') {
      const isParallel = Boolean(activeHighlight.isParallel);
      return {
        svgX: activeHighlight.svgX,
        svgY: activeHighlight.svgY,
        kindLabel: isParallel ? 'Fechamento Paralelo' : 'Fechamento Série / Ponte',
        accentColor: isParallel ? '#7C3AED' : '#EA580C',
        title: activeHighlight.label,
        connection:
          activeHighlight.connection ||
          `Unir terminais [${activeHighlight.terminals.join(' - ')}] e isolar`,
        detail:
          activeHighlight.detail ||
          (isParallel
            ? 'Conexão em paralelo entre conjuntos de bobinas para divisão de corrente na menor tensão.'
            : 'Conexão série/estrela fechada internamente ou na caixa de ligação (não recebe fase direta).'),
        pinned: isPinned,
        onClose: () => setHighlight(null),
      };
    }

    if (activeHighlight.kind === 'line') {
      return {
        svgX: activeHighlight.svgX,
        svgY: activeHighlight.svgY,
        kindLabel: 'Saída / Ligação de Rede',
        accentColor: activeHighlight.color || '#0284C7',
        title: activeHighlight.label,
        connection:
          activeHighlight.connection ||
          `Alimentação nos terminais [${activeHighlight.terminals.join(' + ')}]`,
        detail:
          activeHighlight.detail ||
          `Ligação direta à rede elétrica em ${activeOption.label}.`,
        pinned: isPinned,
        onClose: () => setHighlight(null),
      };
    }

    return {
      svgX: activeHighlight.svgX,
      svgY: activeHighlight.svgY,
      kindLabel: 'Terminal / Ponta',
      accentColor: activeHighlight.color || '#0284C7',
      title: activeHighlight.label,
      connection:
        activeHighlight.connection ||
        `Ponta identificada #${activeHighlight.terminals.join(', ')}`,
      detail:
        activeHighlight.detail ||
        `Terminal correspondente ao fechamento ${activeOption.label}.`,
      pinned: isPinned,
      onClose: () => setHighlight(null),
    };
  }, [activeHighlight, activeOption.label, highlight, hoveredHighlight, mode]);

  const renderSvgContent = () => {
    if (mode === 'unifilar') {
      return {
        width: 680,
        height: motor.phaseType === 'monofasico' ? 280 : 300,
        node: renderUnifilar(motor, activeOption, plan),
      };
    }
    if (mode === 'multifilar') {
      const h =
        motor.phaseType === 'monofasico'
          ? 340
          : motor.leadsCount === 12 || motor.leadsCount === 9
          ? 340
          : 320;
      const w = motor.leadsCount === 12 || motor.leadsCount === 9 ? 710 : 680;
      return {
        width: w,
        height: h,
        node: renderMultifilar(
          motor,
          activeOption,
          plan,
          activeHighlight,
          toggleHighlight,
          setHoveredHighlight
        ),
      };
    }
    return {
      width: 680,
      height: 280,
      node: renderSimplificado(
        motor,
        activeOption,
        activeHighlight,
        toggleHighlight,
        setHoveredHighlight
      ),
    };
  };

  const svgSpec = renderSvgContent();
  const isMono = motor.phaseType === 'monofasico';
  const windingTypeBadge = plan.isDoubleLayer
    ? 'Dupla Camada'
    : plan.isConsequentPoles
    ? 'Camada Única (Polos Conseq.)'
    : 'Camada Única Concêntrica';
  const exportSlug = `bobinapro-${mode}-${motor.brand}-${motor.model}-${motor.leadsCount}p`;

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

      {/* Top Bar: Diagram Mode Title, Validation Badges & Large Mobile Voltage Selector */}
      <div className="flex flex-col gap-3 p-3 sm:p-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 min-w-0">
          {!controlledMode ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-200/80 dark:bg-zinc-800 rounded-xl w-fit">
              {(
                [
                  { id: 'unifilar', label: 'Unifilar' },
                  { id: 'multifilar', label: 'Multifilar' },
                  { id: 'simplificado', label: 'Fechamento' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setInternalMode(tab.id);
                    setHoveredHighlight(null);
                  }}
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === tab.id
                      ? 'bg-white dark:bg-zinc-950 text-zinc-950 dark:text-zinc-100 shadow-2xs'
                      : 'text-zinc-700 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-zinc-100 mr-1">
                  {mode === 'unifilar'
                    ? 'Diagrama Unifilar de Ligação'
                    : mode === 'multifilar'
                    ? 'Diagrama Multifilar dos Grupos e Fases'
                    : `Esquema de Fechamento na Caixa (${motor.leadsCount} Pontas)`}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 font-mono text-[11px] font-bold text-amber-950 dark:text-amber-300">
                  {activeOption.label}
                </span>
                {plan.validation.status === 'valid' && (
                  <>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-300/80 dark:border-emerald-800 font-mono text-[11px] font-bold text-emerald-900 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Validado
                    </span>
                    {plan.validation.phaseSeparationDeg !== null && (
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                        Δφ {plan.validation.phaseSeparationDeg.toFixed(1)}°
                      </span>
                    )}
                    {plan.validation.windingFactorKw !== null && (
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                        kw {plan.validation.windingFactorKw.toFixed(3)}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                      {plan.slots}R · {plan.poles}P · {windingTypeBadge}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs font-mono text-zinc-600 dark:text-zinc-400">
                {activeOption.topology}
              </p>
            </div>
          )}
        </div>

        {/* Large Touch-First Voltage / Connection Option Selector */}
        <div className="no-print flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-0.5">
            Tensão / Ligação:
          </span>
          {options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setSelectedVoltageId(opt.id);
                setHighlight(null);
                setHoveredHighlight(null);
              }}
              className={`min-h-[44px] sm:min-h-[40px] px-3.5 py-1.5 text-xs font-mono font-extrabold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeOption.id === opt.id
                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                  : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Always-Visible Color & Symbol Legend */}
      <div className="px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/70 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-800 dark:text-zinc-200">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px]">
          <span className="font-sans font-extrabold uppercase tracking-wider text-[10px] text-amber-800 dark:text-amber-400">
            Legenda Fixa:
          </span>
          {motor.phaseType === 'monofasico' ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />
                Enrolamento Principal (F1)
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
                Enrolamento Auxiliar / Cap.
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
                Retorno (F2 / N)
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3 h-3 rounded-full bg-amber-500 inline-block" />
                Fase U / Rede L1 (R)
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
                Fase V / Rede L2 (S)
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
                Fase W / Rede L3 (T)
              </span>
              <span className="inline-flex items-center gap-1.5 font-bold">
                <svg width="20" height="8">
                  <line x1="0" y1="4" x2="20" y2="4" stroke="#ea580c" strokeWidth="2.5" />
                </svg>
                Ponte / Curto (Unir e Isolar)
              </span>
            </>
          )}
        </div>
        {mode !== 'unifilar' && (
          <span className="no-print text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
            Toque nas pontes ou terminais para destacar
          </span>
        )}
      </div>

      {/* Assumed-Star 9-Lead Alert & Engine Warnings */}
      {nineLeadTopology === 'assumed-star' && (
        <div className="px-3.5 py-2 bg-amber-50/80 dark:bg-amber-950/35 border-b border-amber-200 dark:border-amber-900/60 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            <span className="font-mono text-[11px] font-semibold mr-1.5">[NINE_LEAD_TOPOLOGY_ASSUMED]</span>
            <span>
              Motor de 9 pontas sem especificação explícita de Estrela (Y) ou Triângulo (Δ) interno: fechamento em <strong>Estrela interna (Y/YY)</strong> foi presumido. Confirme a continuidade na bancada antes de unir 4-5-6 (em 9 pontas Δ interno isso causa curto-circuito).
            </span>
          </p>
        </div>
      )}

      {!isDiagramBlocked &&
        plan.validation.status === 'valid' &&
        plan.validation.warnings.filter((w) => w.code !== 'NINE_LEAD_TOPOLOGY_ASSUMED').length > 0 && (
          <div className="px-3.5 py-2 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              {plan.validation.warnings
                .filter((w) => w.code !== 'NINE_LEAD_TOPOLOGY_ASSUMED')
                .map((w, idx) => (
                  <p key={`${w.code}-${idx}`}>
                    <span className="font-mono text-[11px] font-semibold mr-1.5">[{w.code}]</span>
                    <span>{w.message}</span>
                  </p>
                ))}
            </div>
          </div>
        )}

      {/* Active Highlight Banner */}
      {!isDiagramBlocked && highlight && (
        <div className="no-print px-3.5 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-bold text-amber-950 dark:text-amber-200">
            Destaque: {highlight.label} — Pontas [{highlight.terminals.join(' · ')}]
          </span>
          <button
            type="button"
            onClick={() => setHighlight(null)}
            className="min-h-[34px] px-3 py-1 text-xs font-bold text-amber-900 dark:text-amber-200 bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Limpar</span>
          </button>
        </div>
      )}

      {/* Honest Guardrail View OR Interactive Zoom & Pan SVG Canvas + Pop-Up Tooltip */}
      {isDiagramBlocked ? (
        <div className="p-5 space-y-4 bg-white dark:bg-zinc-900">
          <div className="flex items-start gap-3">
            {plan.validation.status === 'unsupported' ? (
              <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1.5">
              <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {plan.validation.status === 'unsupported'
                  ? `Diagrama ${mode} indisponível para esta topologia`
                  : `Diagrama ${mode} bloqueado — inconsistência eletromagnética detectada`}
              </h4>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
                {plan.validation.status === 'unsupported'
                  ? plan.validation.unsupportedReason ||
                    'Esta configuração especial não é suportada pelo motor eletromagnético determinístico.'
                  : 'Para evitar erro de ligação na bancada, os diagramas unifilar e multifilar não são desenhados quando a validação eletromagnética encontra inconsistências.'}
              </p>
            </div>
          </div>

          {plan.validation.errors.length > 0 && (
            <div className="border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30 rounded-lg p-4 space-y-2">
              <div className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                Erros de validação eletromagnética ({plan.validation.errors.length})
              </div>
              <ul className="space-y-2 text-xs text-rose-800 dark:text-rose-300">
                {plan.validation.errors.map((err, idx) => (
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
        </div>
      ) : (
        <InteractiveSvgViewport
          baseWidth={svgSpec.width}
          baseHeight={svgSpec.height}
          ariaLabel={`Diagrama ${mode} para ${activeOption.label}`}
          resetKey={`${motor.id}`}
          tooltip={activeTooltip}
          expanded={expanded}
          onToggleExpand={() => setExpanded((v) => !v)}
          exportFileName={exportSlug}
          onPrintDiagram={onPrintDiagram}
        >
          {svgSpec.node}
        </InteractiveSvgViewport>
      )}

      {/* Interactive Wiring Table with Stator Slot Correlation */}
      <div className="p-3.5 md:p-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
              Tabela de Fechamento — {activeOption.label} ({motor.leadsCount} pontas)
            </h4>
            <p className="no-print text-[11px] text-zinc-500 dark:text-zinc-400">
              Toque em qualquer linha de alimentação ou ponte abaixo para destacar no esquema.
            </p>
          </div>
          {plan.validation.status === 'valid' && (
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              R = Ranhura de saída no estator
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {activeOption.lines.map((line) => {
            const isSelected =
              highlight?.kind === 'line' && highlight.label === line.name;
            const slotTags =
              plan.validation.status === 'valid'
                ? line.terminals
                    .map((t) => {
                      const tag = formatLeadSlotTag(plan, t, isMono);
                      return tag ? `${t} (${tag})` : String(t);
                    })
                    .join(' + ')
                : null;
            return (
              <button
                key={line.name}
                type="button"
                onClick={() =>
                  toggleHighlight({
                    kind: 'line',
                    label: line.name,
                    terminals: line.terminals,
                    color: line.color,
                  })
                }
                className={`min-h-[48px] flex flex-col justify-center px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-2 ring-amber-400/40'
                    : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800/70 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-zinc-100">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: line.color }}
                    />
                    {line.name}
                  </span>
                  <span className="font-mono text-sm font-extrabold text-slate-950 dark:text-white tabular-nums">
                    [{line.terminals.join(' + ')}]
                  </span>
                </div>
                {slotTags && (
                  <span className="mt-1 font-mono text-[10.5px] text-slate-600 dark:text-zinc-400 tabular-nums">
                    Saída no estator: {slotTags}
                  </span>
                )}
              </button>
            );
          })}
          {activeOption.bridges.map((br) => {
            const isSelected =
              highlight?.kind === 'bridge' && highlight.label === br.label;
            const slotTags =
              plan.validation.status === 'valid'
                ? br.terminals
                    .map((t) => {
                      const tag = formatLeadSlotTag(plan, t, isMono);
                      return tag ? `${t} (${tag})` : String(t);
                    })
                    .join(' - ')
                : null;
            return (
              <button
                key={br.label}
                type="button"
                onClick={() =>
                  toggleHighlight({
                    kind: 'bridge',
                    label: br.label,
                    terminals: br.terminals,
                    color: '#EA580C',
                  })
                }
                className={`min-h-[48px] flex flex-col justify-center px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-orange-600 dark:border-orange-500 bg-orange-100 dark:bg-orange-950/50 ring-2 ring-orange-500/40'
                    : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-bold text-amber-950 dark:text-amber-300">
                    {br.label} (Unir e Isolar)
                  </span>
                  <span className="font-mono text-sm font-extrabold text-amber-950 dark:text-amber-200 tabular-nums">
                    [{br.terminals.join(' - ')}]
                  </span>
                </div>
                {slotTags && (
                  <span className="mt-1 font-mono text-[10.5px] text-amber-800 dark:text-amber-400 tabular-nums">
                    Pontas nas ranhuras: {slotTags}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {activeOption.note && (
          <p className="mt-3 text-xs text-slate-600 dark:text-zinc-400 flex items-start gap-1.5">
            <RotateCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>{activeOption.note}</span>
          </p>
        )}
      </div>
    </div>
  );
};

function formatLeadSlotTag(
  plan: WindingPlan,
  terminalNum: number,
  isMono: boolean
): string | null {
  const lead = plan.leads.find((l) => l.label === String(terminalNum));
  if (!lead) return null;
  const sideHint = (t: SlotTerminal) => {
    if (!plan.isDoubleLayer || t.side === 'single') return '';
    if (isMono) return t.side === 'top' ? ' Prin' : ' Aux';
    return t.side === 'top' ? ' Sup' : ' Inf';
  };
  return `R${lead.terminal.slot}${sideHint(lead.terminal)}`;
}

function renderUnifilar(motor: MotorSpec, option: VoltageOption, plan: WindingPlan) {
  const isMono = motor.phaseType === 'monofasico';
  const occupiedSlots = plan.slotOccupations.filter((o) => o.sidesCount > 0).length;
  const kwText =
    plan.validation.windingFactorKw !== null
      ? `kw=${plan.validation.windingFactorKw.toFixed(3)}`
      : '';
  const sepText =
    plan.validation.phaseSeparationDeg !== null
      ? `Δφ=${plan.validation.phaseSeparationDeg.toFixed(1)}°`
      : '';

  if (isMono) {
    const isThreeLead = motor.leadsCount === 3 || option.id === 'mono-3p';
    const isSeries = option.id.includes('high') || option.id.includes('220v-s');
    const monoModeLabel = isThreeLead
      ? '3 Pontas: Comum (1), Trab (2), Aux (3)'
      : isSeries
      ? 'Série (2-3) · Aux em 1/2 V'
      : 'Paralelo (1-3 / 2-4)';
    return (
      <>
        <rect x={12} y={12} width={656} height={256} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />
        <line x1={60} y1={75} x2={620} y2={75} stroke="#D97706" strokeWidth={3} />
        <text x={36} y={79} className="font-mono text-[13px] font-bold" fill="var(--svg-l1-text)">F1</text>

        <line x1={60} y1={215} x2={620} y2={215} stroke="#2563EB" strokeWidth={3} />
        <text x={32} y={219} className="font-mono text-[13px] font-bold" fill="var(--svg-l2-text)">F2/N</text>

        <circle cx={270} cy={145} r={54} fill="var(--svg-surface)" stroke="var(--svg-ink)" strokeWidth={2.5} />
        <text x={270} y={136} textAnchor="middle" className="font-sans text-[14px] font-bold" fill="var(--svg-ink)">M 1~</text>
        <text x={270} y={154} textAnchor="middle" className="font-mono text-[11px]" fill="var(--svg-muted)">
          {motor.powerCv} CV · {motor.leadsCount}P
        </text>
        <text x={270} y={170} textAnchor="middle" className="font-mono text-[10px]" fill="var(--svg-muted)">
          {plan.coils.length} bob. · {occupiedSlots}/{plan.slots}R
        </text>

        <line x1={270} y1={75} x2={270} y2={91} stroke="#D97706" strokeWidth={2.5} />
        <line x1={270} y1={199} x2={270} y2={215} stroke="#2563EB" strokeWidth={2.5} />

        <line x1={263} y1={81} x2={277} y2={85} stroke="var(--svg-ink)" strokeWidth={1.8} />
        <line x1={263} y1={203} x2={277} y2={207} stroke="var(--svg-ink)" strokeWidth={1.8} />

        <rect x={402} y={98} width={226} height={96} rx={8} fill="var(--svg-amber-box)" stroke="var(--svg-amber-stroke)" strokeWidth={1.5} />
        <text x={416} y={118} className="font-sans text-[12px] font-bold" fill="var(--svg-amber-text)">
          Ramo Auxiliar + Capacitor
        </text>
        <text x={416} y={138} className="font-mono text-[10.5px]" fill="var(--svg-amber-text-deep)">
          {monoModeLabel}
        </text>
        <text x={416} y={156} className="font-mono text-[10.5px]" fill="var(--svg-amber-text-deep)">
          {plan.jumpers.length} jumpers · {sepText} {kwText}
        </text>
        <text x={416} y={176} className="font-mono text-[10.5px]" fill="var(--svg-amber-text-deep)">
          {motor.capacitorSpec ? motor.capacitorSpec.slice(0, 28) : 'Centrífugo + Cap. Partida'}
        </text>
        <line x1={324} y1={145} x2={402} y2={145} stroke="#D97706" strokeWidth={2} strokeDasharray="5 4" />
      </>
    );
  }

  const isDelta = option.label.includes('Δ');
  const isDouble = option.label.includes('ΔΔ') || option.label.includes('YY');

  return (
    <>
      <rect x={12} y={12} width={656} height={276} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />
      <line x1={60} y1={56} x2={620} y2={56} stroke="var(--svg-ink)" strokeWidth={2.5} />
      <text x={70} y={44} className="font-mono text-[12px] font-semibold" fill="var(--svg-ink)">
        REDE TRIFÁSICA (L1 / L2 / L3) — {option.label}
      </text>

      <line x1={230} y1={48} x2={240} y2={64} stroke="var(--svg-ink)" strokeWidth={2} />
      <line x1={238} y1={48} x2={248} y2={64} stroke="var(--svg-ink)" strokeWidth={2} />
      <line x1={246} y1={48} x2={256} y2={64} stroke="var(--svg-ink)" strokeWidth={2} />

      <line x1={340} y1={56} x2={340} y2={135} stroke="var(--svg-ink)" strokeWidth={2.5} />
      <line x1={332} y1={90} x2={348} y2={100} stroke="var(--svg-ink)" strokeWidth={1.8} />
      <line x1={332} y1={97} x2={348} y2={107} stroke="var(--svg-ink)" strokeWidth={1.8} />
      <line x1={332} y1={104} x2={348} y2={114} stroke="var(--svg-ink)" strokeWidth={1.8} />
      <text x={358} y={104} className="font-mono text-[11px]" fill="var(--svg-muted)">
        3 condutores ({plan.leads.length || motor.leadsCount} pontas na caixa)
      </text>

      <circle cx={340} cy={195} r={58} fill="var(--svg-surface)" stroke="var(--svg-ink)" strokeWidth={2.5} />
      <text x={340} y={178} textAnchor="middle" className="font-sans text-[16px] font-bold" fill="var(--svg-ink)">
        M 3~
      </text>
      <text x={340} y={199} textAnchor="middle" className="font-mono text-[14px] font-bold" fill="var(--svg-l1-text)">
        {isDelta ? (isDouble ? 'Δ Δ' : 'Δ') : isDouble ? 'Y Y' : 'Y'}
      </text>
      <text x={340} y={217} textAnchor="middle" className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        {motor.powerCv} CV · {plan.poles}P · {occupiedSlots}R
      </text>
      <text x={340} y={232} textAnchor="middle" className="font-mono text-[9.5px]" fill="var(--svg-muted)">
        {plan.coils.length} bob. · {plan.jumpers.length} jmp
      </text>

      <rect x={436} y={136} width={212} height={116} rx={8} fill="var(--svg-surface)" stroke="var(--svg-border)" />
      <text x={450} y={158} className="font-sans text-[12px] font-bold" fill="var(--svg-ink)">
        Matriz Eletromagnética
      </text>
      <text x={450} y={176} className="font-mono text-[10.5px]" fill="var(--svg-text-sec)">
        {option.topology.slice(0, 29)}
      </text>
      <text x={450} y={194} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        {plan.isDoubleLayer ? 'Dupla Camada' : plan.isConsequentPoles ? 'Camada Única (Conseq.)' : 'Camada Única'} · q={plan.validation.qValue}
      </text>
      <text x={450} y={212} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        {sepText} · {kwText}
      </text>
      <text x={450} y={230} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        {motor.frequencyHz} Hz · Carcaça {motor.frame}
      </text>
    </>
  );
}

function renderMultifilar(
  motor: MotorSpec,
  option: VoltageOption,
  plan: WindingPlan,
  highlight: HighlightSelection | null,
  onToggleHighlight: (h: HighlightSelection) => void,
  onHoverHighlight: (h: HighlightSelection | null) => void
) {
  const hasFocus = Boolean(highlight);
  const isTermHighlighted = (t: number) => Boolean(highlight?.terminals.includes(t));
  const isMono = motor.phaseType === 'monofasico';
  const leadSlotNote = (t: number) => {
    const tag = formatLeadSlotTag(plan, t, isMono);
    return tag ? ` [${tag}]` : '';
  };
  const coilsPerPhaseCount = (phase: 'U' | 'V' | 'W' | 'AUX') =>
    plan.coils.filter((c) => c.phase === phase).length;
  const jumpersPerPhaseCount = (phase: 'U' | 'V' | 'W' | 'AUX') =>
    plan.jumpers.filter((j) => j.phase === phase).length;

  if (motor.phaseType === 'monofasico') {
    if (motor.leadsCount === 3 || option.id === 'mono-3p') {
      return (
        <>
          <rect x={12} y={12} width={656} height={316} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />

          {/* Internal Common Node (1) */}
          <text x={80} y={66} className="font-sans text-[11px] font-semibold" fill="var(--svg-muted)">
            ENROLAMENTO PRINCIPAL (TRABALHO)
          </text>
          <CoilGraphic
            x1={150}
            y1={105}
            x2={410}
            y2={105}
            color="#D97706"
            highlighted={isTermHighlighted(1) || isTermHighlighted(2)}
          />

          <text x={80} y={182} className="font-sans text-[11px] font-semibold" fill="var(--svg-muted)">
            ENROLAMENTO AUXILIAR (PARTIDA)
          </text>
          <CoilGraphic
            x1={150}
            y1={215}
            x2={410}
            y2={215}
            color="#059669"
            highlighted={isTermHighlighted(1) || isTermHighlighted(3)}
          />

          {/* Common Internal Junction linking Principal and Auxiliar to Lead 1 */}
          <path
            d="M 150 105 L 150 215 M 95 160 L 150 160"
            fill="none"
            stroke="#D97706"
            strokeWidth={isTermHighlighted(1) ? 3.2 : 2.2}
          />
          <circle cx={150} cy={160} r={4} fill="#D97706" />

          {/* Capacitor between Trabalho (2) and Auxiliar (3) */}
          <path
            d="M 410 105 L 520 105 L 520 148 M 520 172 L 520 215 L 410 215"
            fill="none"
            stroke="#059669"
            strokeWidth={isTermHighlighted(2) || isTermHighlighted(3) ? 3 : 2}
            strokeDasharray="5 3"
          />
          <line x1={504} y1={148} x2={536} y2={148} stroke="#059669" strokeWidth={3} />
          <line x1={504} y1={172} x2={536} y2={172} stroke="#059669" strokeWidth={3} />
          <text x={546} y={164} className="font-mono text-[11px] font-bold" fill="#059669">
            CAPACITOR
          </text>

          {/* Feed labels */}
          <text x={32} y={164} className="font-mono text-[11px] font-bold" fill="#D97706">
            F1 (L1)
          </text>
          <text x={450} y={96} className="font-mono text-[11px] font-bold" fill="#2563EB">
            F2 / N
          </text>

          <TerminalNode
            cx={95}
            cy={160}
            num={1}
            color="#D97706"
            highlighted={isTermHighlighted(1)}
            dimmed={hasFocus && !isTermHighlighted(1)}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'terminal',
                      label: 'Ponta 1 (Comum)',
                      terminals: [1],
                      color: '#D97706',
                      svgX: 95,
                      svgY: 160,
                      connection: 'Comum interno (Principal + Auxiliar) → Rede F1',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'terminal',
                label: 'Ponta 1 (Comum)',
                terminals: [1],
                color: '#D97706',
                svgX: 95,
                svgY: 160,
                connection: 'Comum interno (Principal + Auxiliar) → Rede F1',
              })
            }
          />

          <TerminalNode
            cx={410}
            cy={105}
            num={2}
            color="#2563EB"
            highlighted={isTermHighlighted(2)}
            dimmed={hasFocus && !isTermHighlighted(2)}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'terminal',
                      label: 'Ponta 2 (Trabalho / Marcha)',
                      terminals: [2],
                      color: '#2563EB',
                      svgX: 410,
                      svgY: 105,
                      connection: 'Rede F2 / Neutro + um lado do Capacitor',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'terminal',
                label: 'Ponta 2 (Trabalho / Marcha)',
                terminals: [2],
                color: '#2563EB',
                svgX: 410,
                svgY: 105,
                connection: 'Rede F2 / Neutro + um lado do Capacitor',
              })
            }
          />

          <TerminalNode
            cx={410}
            cy={215}
            num={3}
            color="#059669"
            highlighted={isTermHighlighted(3)}
            dimmed={hasFocus && !isTermHighlighted(3)}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'terminal',
                      label: 'Ponta 3 (Auxiliar / Partida)',
                      terminals: [3],
                      color: '#059669',
                      svgX: 410,
                      svgY: 215,
                      connection: 'Conectada exclusivamente ao outro terminal do Capacitor',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'terminal',
                label: 'Ponta 3 (Auxiliar / Partida)',
                terminals: [3],
                color: '#059669',
                svgX: 410,
                svgY: 215,
                connection: 'Conectada exclusivamente ao outro terminal do Capacitor',
              })
            }
          />

          <text x={36} y={295} className="font-sans text-[11px]" fill="var(--svg-muted)">
            Ligação 3 pontas (bomba submersa / portão / tanquinho): alimente 1 e 2; capacitor permanente entre 2 e 3.
          </text>
        </>
      );
    }

    const isSeries = option.id.includes('high') || option.id.includes('220v-s');
    const seriesBridgeActive = highlight?.kind === 'bridge' && !highlight.isParallel;
    const parallelBridgeL1Active =
      highlight?.kind === 'bridge' && highlight.label === 'Jumper Paralelo F1';
    const parallelBridgeF2Active =
      highlight?.kind === 'bridge' && highlight.label === 'Jumper Paralelo F2/N';

    const seriesHighlightObj: HighlightSelection = {
      kind: 'bridge',
      label: 'Jumper Série / Ponto Médio',
      terminals: [2, 3, 6],
      svgX: 430,
      svgY: 175,
      connection: 'Unir e isolar pontas [2 - 3 - 6]',
      detail: 'Fecha Principal A e Principal B em série, derivando a auxiliar (6) no ponto médio de 110V.',
      isParallel: false,
    };

    const parallelL1Obj: HighlightSelection = {
      kind: 'bridge',
      label: 'Jumper Paralelo F1',
      terminals: [1, 3],
      svgX: 76,
      svgY: 135,
      connection: 'Jumper Paralelo [1 - 3] → Fase F1',
      detail: 'Coloca as bobinas principais A e B em paralelo para operação na menor tensão.',
      isParallel: true,
    };

    const parallelF2Obj: HighlightSelection = {
      kind: 'bridge',
      label: 'Jumper Paralelo F2/N',
      terminals: [2, 4],
      svgX: 382,
      svgY: 135,
      connection: 'Jumper Paralelo [2 - 4] → Neutro / F2',
      detail: 'Fecha o retorno em paralelo das duas bobinas principais para F2/Neutro.',
      isParallel: true,
    };

    return (
      <>
        <rect x={12} y={12} width={656} height={316} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />

        {/* Principal 1 (1-2) */}
        <text x={145} y={70} className="font-sans text-[11px] font-semibold" fill="var(--svg-muted)">PRINCIPAL A (GRUPO 1)</text>
        <CoilGraphic
          x1={120}
          y1={95}
          x2={340}
          y2={95}
          color="#D97706"
          highlighted={isTermHighlighted(1) || isTermHighlighted(2)}
        />
        <TerminalNode
          cx={120}
          cy={95}
          num={1}
          color="#D97706"
          highlighted={isTermHighlighted(1)}
          dimmed={hasFocus && !isTermHighlighted(1)}
          onHoverChange={(hover) =>
            onHoverHighlight(
              hover
                ? {
                    kind: 'terminal',
                    label: 'Ponta 1 (Principal A)',
                    terminals: [1],
                    color: '#D97706',
                    svgX: 120,
                    svgY: 95,
                    connection: 'Entrada Principal A → Fase F1 (L1)',
                  }
                : null
            )
          }
          onClick={() =>
            onToggleHighlight({
              kind: 'terminal',
              label: 'Ponta 1 (Principal A)',
              terminals: [1],
              color: '#D97706',
              svgX: 120,
              svgY: 95,
              connection: 'Entrada Principal A → Fase F1 (L1)',
            })
          }
        />
        <TerminalNode
          cx={340}
          cy={95}
          num={2}
          color="#2563EB"
          highlighted={isTermHighlighted(2)}
          dimmed={hasFocus && !isTermHighlighted(2)}
          onHoverChange={(hover) =>
            onHoverHighlight(
              hover
                ? {
                    kind: 'terminal',
                    label: 'Ponta 2 (Principal A)',
                    terminals: [2],
                    color: '#2563EB',
                    svgX: 340,
                    svgY: 95,
                    connection: isSeries ? 'Jumper Série [2 - 3 - 6]' : 'Retorno Paralelo [2 - 4]',
                  }
                : null
            )
          }
          onClick={() =>
            onToggleHighlight({
              kind: 'terminal',
              label: 'Ponta 2 (Principal A)',
              terminals: [2],
              color: '#2563EB',
              svgX: 340,
              svgY: 95,
              connection: isSeries ? 'Jumper Série [2 - 3 - 6]' : 'Retorno Paralelo [2 - 4]',
            })
          }
        />

        {/* Principal 2 (3-4) */}
        <text x={145} y={150} className="font-sans text-[11px] font-semibold" fill="var(--svg-muted)">PRINCIPAL B (GRUPO 2)</text>
        <CoilGraphic
          x1={120}
          y1={175}
          x2={340}
          y2={175}
          color="#D97706"
          highlighted={isTermHighlighted(3) || isTermHighlighted(4)}
        />
        <TerminalNode
          cx={120}
          cy={175}
          num={3}
          color="#D97706"
          highlighted={isTermHighlighted(3)}
          dimmed={hasFocus && !isTermHighlighted(3)}
          onHoverChange={(hover) =>
            onHoverHighlight(
              hover
                ? {
                    kind: 'terminal',
                    label: 'Ponta 3 (Principal B)',
                    terminals: [3],
                    color: '#D97706',
                    svgX: 120,
                    svgY: 175,
                    connection: isSeries ? 'Jumper Série [2 - 3 - 6]' : 'Paralelo F1 [1 - 3 - 5]',
                  }
                : null
            )
          }
          onClick={() =>
            onToggleHighlight({
              kind: 'terminal',
              label: 'Ponta 3 (Principal B)',
              terminals: [3],
              color: '#D97706',
              svgX: 120,
              svgY: 175,
              connection: isSeries ? 'Jumper Série [2 - 3 - 6]' : 'Paralelo F1 [1 - 3 - 5]',
            })
          }
        />
        <TerminalNode
          cx={340}
          cy={175}
          num={4}
          color="#2563EB"
          highlighted={isTermHighlighted(4)}
          dimmed={hasFocus && !isTermHighlighted(4)}
          onHoverChange={(hover) =>
            onHoverHighlight(
              hover
                ? {
                    kind: 'terminal',
                    label: 'Ponta 4 (Principal B)',
                    terminals: [4],
                    color: '#2563EB',
                    svgX: 340,
                    svgY: 175,
                    connection: isSeries ? 'Retorno F2 / Neutro [4]' : 'Retorno Paralelo [2 - 4 - 6]',
                  }
                : null
            )
          }
          onClick={() =>
            onToggleHighlight({
              kind: 'terminal',
              label: 'Ponta 4 (Principal B)',
              terminals: [4],
              color: '#2563EB',
              svgX: 340,
              svgY: 175,
              connection: isSeries ? 'Retorno F2 / Neutro [4]' : 'Retorno Paralelo [2 - 4 - 6]',
            })
          }
        />

        {/* Auxiliar (5-6) */}
        <text x={145} y={230} className="font-sans text-[11px] font-semibold" fill="#059669">AUXILIAR + CAPACITOR</text>
        <CoilGraphic
          x1={120}
          y1={260}
          x2={270}
          y2={260}
          color="#059669"
          highlighted={isTermHighlighted(5) || isTermHighlighted(6)}
        />
        <line x1={270} y1={260} x2={300} y2={260} stroke="#059669" strokeWidth={2.5} />
        <line x1={300} y1={244} x2={300} y2={276} stroke="#059669" strokeWidth={3} />
        <line x1={310} y1={244} x2={310} y2={276} stroke="#059669" strokeWidth={3} />
        <line x1={310} y1={260} x2={340} y2={260} stroke="#059669" strokeWidth={2.5} />
        <TerminalNode
          cx={120}
          cy={260}
          num={5}
          color="#059669"
          highlighted={isTermHighlighted(5)}
          dimmed={hasFocus && !isTermHighlighted(5)}
          onHoverChange={(hover) =>
            onHoverHighlight(
              hover
                ? {
                    kind: 'terminal',
                    label: 'Ponta 5 (Auxiliar)',
                    terminals: [5],
                    color: '#059669',
                    svgX: 120,
                    svgY: 260,
                    connection: 'Entrada Auxiliar → L1 [1, 5] · Trocar 5↔6 reverte giro',
                  }
                : null
            )
          }
          onClick={() =>
            onToggleHighlight({
              kind: 'terminal',
              label: 'Ponta 5 (Auxiliar)',
              terminals: [5],
              color: '#059669',
              svgX: 120,
              svgY: 260,
              connection: 'Entrada Auxiliar → L1 [1, 5] · Trocar 5↔6 reverte giro',
            })
          }
        />
        <TerminalNode
          cx={340}
          cy={260}
          num={6}
          color="#059669"
          highlighted={isTermHighlighted(6)}
          dimmed={hasFocus && !isTermHighlighted(6)}
          onHoverChange={(hover) =>
            onHoverHighlight(
              hover
                ? {
                    kind: 'terminal',
                    label: 'Ponta 6 (Auxiliar)',
                    terminals: [6],
                    color: '#059669',
                    svgX: 340,
                    svgY: 260,
                    connection: isSeries ? 'Ponto Médio [2 - 3 - 6]' : 'Retorno F2 / N [2 - 4 - 6]',
                  }
                : null
            )
          }
          onClick={() =>
            onToggleHighlight({
              kind: 'terminal',
              label: 'Ponta 6 (Auxiliar)',
              terminals: [6],
              color: '#059669',
              svgX: 340,
              svgY: 260,
              connection: isSeries ? 'Ponto Médio [2 - 3 - 6]' : 'Retorno F2 / N [2 - 4 - 6]',
            })
          }
        />

        {isSeries ? (
          <g
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(seriesHighlightObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(seriesHighlightObj)}
            className="cursor-pointer"
          >
            {/* Invisible wider hit zone for easy hover/touch */}
            <path d="M 354 95 L 430 95 L 430 175 L 135 175" fill="none" stroke="transparent" strokeWidth={18} />
            <path d="M 354 260 L 430 260 L 430 175" fill="none" stroke="transparent" strokeWidth={18} />

            {seriesBridgeActive && (
              <>
                <path
                  d="M 354 95 L 430 95 L 430 175 L 135 175"
                  fill="none"
                  stroke="var(--svg-selected-orange-halo)"
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M 354 260 L 430 260 L 430 175"
                  fill="none"
                  stroke="var(--svg-selected-orange-halo)"
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            )}
            <path
              d="M 354 95 L 430 95 L 430 175 L 135 175"
              fill="none"
              stroke={seriesBridgeActive ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              strokeWidth={seriesBridgeActive ? 3.8 : 2.3}
              strokeDasharray={seriesBridgeActive ? undefined : '5 3'}
            />
            <path
              d="M 354 260 L 430 260 L 430 175"
              fill="none"
              stroke={seriesBridgeActive ? 'var(--svg-selected-orange-stroke)' : '#059669'}
              strokeWidth={seriesBridgeActive ? 3.8 : 2.3}
              strokeDasharray={seriesBridgeActive ? undefined : '5 3'}
            />
            <circle
              cx={430}
              cy={175}
              r={seriesBridgeActive ? 6.5 : 4.5}
              fill={seriesBridgeActive ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              stroke="var(--svg-paper)"
              strokeWidth={1.6}
            />
            <text
              x={430}
              y={88}
              textAnchor="middle"
              className="font-mono text-[9px] font-bold"
              fill={seriesBridgeActive ? 'var(--svg-selected-orange-text)' : 'var(--svg-ink)'}
            >
              Jumper Série
            </text>
            <rect x={452} y={120} width={186} height={88} rx={8} fill="var(--svg-surface)" stroke="var(--svg-border)" />
            <text x={466} y={145} className="font-mono text-[12px] font-bold" fill="var(--svg-l1-text)">L1 (Fase): [1, 5]</text>
            <text x={466} y={168} className="font-mono text-[12px] font-bold" fill="var(--svg-l2-text)">L2 (Fase/N): [4]</text>
            <text x={466} y={191} className="font-mono text-[12px] font-bold" fill="var(--svg-ink)">Fechar: [2 - 3 - 6]</text>
          </g>
        ) : (
          <g>
            {/* Jumper Paralelo L1 (1-3) */}
            <g
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') onHoverHighlight(parallelL1Obj);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') onHoverHighlight(null);
              }}
              onClick={() => onToggleHighlight(parallelL1Obj)}
              className="cursor-pointer"
            >
              <path d="M 105 95 L 76 95 L 76 175 L 105 175" fill="none" stroke="transparent" strokeWidth={18} />
              {parallelBridgeL1Active && (
                <path
                  d="M 105 95 L 76 95 L 76 175 L 105 175"
                  fill="none"
                  stroke="var(--svg-selected-purple-halo)"
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              <path
                d="M 105 95 L 76 95 L 76 175 L 105 175"
                fill="none"
                stroke={parallelBridgeL1Active ? 'var(--svg-selected-purple)' : '#D97706'}
                strokeWidth={parallelBridgeL1Active ? 3.8 : 2.3}
              />
              <circle
                cx={76}
                cy={135}
                r={parallelBridgeL1Active ? 5.5 : 3.5}
                fill={parallelBridgeL1Active ? 'var(--svg-selected-purple)' : '#D97706'}
                stroke="var(--svg-paper)"
                strokeWidth={1.2}
              />
            </g>

            {/* Jumper Paralelo F2 (2-4) */}
            <g
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') onHoverHighlight(parallelF2Obj);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') onHoverHighlight(null);
              }}
              onClick={() => onToggleHighlight(parallelF2Obj)}
              className="cursor-pointer"
            >
              <path d="M 354 95 L 382 95 L 382 175 L 354 175" fill="none" stroke="transparent" strokeWidth={18} />
              {parallelBridgeF2Active && (
                <path
                  d="M 354 95 L 382 95 L 382 175 L 354 175"
                  fill="none"
                  stroke="var(--svg-selected-purple-halo)"
                  strokeWidth={9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              <path
                d="M 354 95 L 382 95 L 382 175 L 354 175"
                fill="none"
                stroke={parallelBridgeF2Active ? 'var(--svg-selected-purple)' : '#2563EB'}
                strokeWidth={parallelBridgeF2Active ? 3.8 : 2.3}
              />
              <circle
                cx={382}
                cy={135}
                r={parallelBridgeF2Active ? 5.5 : 3.5}
                fill={parallelBridgeF2Active ? 'var(--svg-selected-purple)' : '#2563EB'}
                stroke="var(--svg-paper)"
                strokeWidth={1.2}
              />
            </g>

            <rect x={450} y={120} width={186} height={88} rx={8} fill="var(--svg-surface)" stroke="var(--svg-border)" />
            <text x={465} y={148} className="font-mono text-[12px] font-bold" fill="var(--svg-l1-text)">L1: [1, 3, 5]</text>
            <text x={465} y={175} className="font-mono text-[12px] font-bold" fill="var(--svg-l2-text)">F2 / N: [2, 4, 6]</text>
            <text x={465} y={198} className="font-mono text-[10px]" fill="var(--svg-muted)">Paralelo (Menor tensão)</text>
          </g>
        )}
      </>
    );
  }

  if (motor.leadsCount === 12 || motor.leadsCount === 9) {
    const isNineLeadDelta = motor.leadsCount === 9 && detectNineLeadTopology(motor) === 'delta';
    const phases: Array<{
      id: 'U' | 'V' | 'W';
      label: string;
      y: number;
      a: [number, number];
      b: [number, number];
      color: string;
      bridgeLabel: string;
    }> = [
      { id: 'U', label: 'FASE U', y: 78, a: [1, 4], b: [7, 10], color: '#D97706', bridgeLabel: 'Jumper Série U' },
      { id: 'V', label: 'FASE V', y: 170, a: [2, 5], b: [8, 11], color: '#2563EB', bridgeLabel: 'Jumper Série V' },
      { id: 'W', label: 'FASE W', y: 262, a: [3, 6], b: [9, 12], color: '#059669', bridgeLabel: 'Jumper Série W' },
    ];
    const isSeriesVolt = option.id.includes('440') || option.id.includes('760');
    const isStarVolt =
      !isNineLeadDelta &&
      (option.id.includes('380') || option.id.includes('760') || option.id.includes('220-yy'));
    const isDoubleStar = !isNineLeadDelta && (option.id === '380-yy' || option.id === '220-yy');

    const star1Active = highlight?.kind === 'bridge' && highlight.label === 'Estrela 1';
    const star2Active =
      highlight?.kind === 'bridge' &&
      (highlight.label === 'Estrela 2' || highlight.label === 'Estrela' || highlight.label === 'Y Int.');

    const star1BridgeObj: HighlightSelection = {
      kind: 'bridge',
      label: 'Estrela 1',
      terminals: [4, 5, 6],
      svgX: 355,
      svgY: 170,
      connection: 'Curto-circuitar e isolar [4 - 5 - 6]',
      detail: 'Primeiro ponto neutro em dupla estrela (YY). Isolar perfeitamente dos terminais de linha.',
      isParallel: false,
    };

    const star2BridgeLabel =
      motor.leadsCount === 9 ? 'Y Int.' : option.id === '380-yy' ? 'Estrela 2' : 'Estrela';
    const star2BridgeObj: HighlightSelection = {
      kind: 'bridge',
      label: star2BridgeLabel,
      terminals: [10, 11, 12],
      svgX: 648,
      svgY: 170,
      connection:
        motor.leadsCount === 9
          ? 'Estrela interna fechada na cabeça [10 - 11 - 12]'
          : 'Curto-circuitar e isolar [10 - 11 - 12]',
      detail:
        motor.leadsCount === 9
          ? 'Em motores NEMA 9 pontas Estrela interna, o segundo ponto estrela já vem fechado internamente no estator.'
          : 'Ponto neutro estrela (Y) fechado e isolado na caixa de ligação.',
      isParallel: false,
    };

    const deltaInternalObj: HighlightSelection = {
      kind: 'bridge',
      label: 'Δ Interno',
      terminals: [10, 11, 12],
      svgX: 648,
      svgY: 170,
      connection: 'Triângulo interno fechado na cabeça [10*→2, 11*→3, 12*→1]',
      detail:
        'Motor 9 pontas com Triângulo interno: NUNCA unir 4-5-6 (curto-circuito direto). Em 220V (ΔΔ): L1=[1+6+7], L2=[2+4+8], L3=[3+5+9].',
      isParallel: false,
    };
    const deltaInternalActive = highlight?.kind === 'bridge' && highlight.label === 'Δ Interno';

    return (
      <>
        <rect x={10} y={10} width={690} height={320} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />

        {phases.map((p) => {
          const phaseActive =
            !hasFocus ||
            p.a.some((t) => isTermHighlighted(t)) ||
            p.b.some((t) => isTermHighlighted(t));
          const isBridgeSelected =
            highlight?.kind === 'bridge' && highlight.label === p.bridgeLabel;

          const bridgeObj: HighlightSelection = {
            kind: 'bridge',
            label: p.bridgeLabel,
            terminals: [p.a[1], p.b[0]],
            svgX: 365,
            svgY: p.y,
            connection: `Jumper Série ${p.label}: Unir [${p.a[1]} - ${p.b[0]}] e isolar`,
            detail: `Liga em série os dois grupos da ${p.label} para operação em maior tensão (${option.label}).`,
            isParallel: false,
          };

          return (
            <g key={p.label} opacity={phaseActive ? 1 : 0.22}>
              <text x={28} y={p.y + 4} className="font-mono text-[12px] font-bold" fill={p.color}>
                {p.label}
              </text>
              <CoilGraphic
                x1={115}
                y1={p.y}
                x2={315}
                y2={p.y}
                color={p.color}
                highlighted={isTermHighlighted(p.a[0]) || isTermHighlighted(p.a[1])}
              />
              <TerminalNode
                cx={115}
                cy={p.y}
                num={p.a[0]}
                color={p.color}
                highlighted={isTermHighlighted(p.a[0])}
                onHoverChange={(hover) =>
                  onHoverHighlight(
                    hover
                      ? {
                          kind: 'terminal',
                          label: `Ponta ${p.a[0]} (${p.label})`,
                          terminals: [p.a[0]],
                          color: p.color,
                          svgX: 115,
                          svgY: p.y,
                          connection: `Início do Grupo A (${p.label}) → Rede`,
                        }
                      : null
                  )
                }
                onClick={() =>
                  onToggleHighlight({
                    kind: 'terminal',
                    label: `Ponta ${p.a[0]} (${p.label})`,
                    terminals: [p.a[0]],
                    color: p.color,
                    svgX: 115,
                    svgY: p.y,
                    connection: `Início do Grupo A (${p.label}) → Rede`,
                  })
                }
              />
              <TerminalNode
                cx={315}
                cy={p.y}
                num={p.a[1]}
                color={p.color}
                highlighted={isTermHighlighted(p.a[1])}
                onHoverChange={(hover) =>
                  onHoverHighlight(
                    hover
                      ? {
                          kind: 'terminal',
                          label: `Ponta ${p.a[1]} (${p.label})`,
                          terminals: [p.a[1]],
                          color: p.color,
                          svgX: 315,
                          svgY: p.y,
                          connection: isSeriesVolt
                            ? `Jumper Série [${p.a[1]} - ${p.b[0]}]`
                            : `Fim do Grupo A (${p.label})`,
                        }
                      : null
                  )
                }
                onClick={() =>
                  onToggleHighlight({
                    kind: 'terminal',
                    label: `Ponta ${p.a[1]} (${p.label})`,
                    terminals: [p.a[1]],
                    color: p.color,
                    svgX: 315,
                    svgY: p.y,
                    connection: isSeriesVolt
                      ? `Jumper Série [${p.a[1]} - ${p.b[0]}]`
                      : `Fim do Grupo A (${p.label})`,
                  })
                }
              />

              <CoilGraphic
                x1={415}
                y1={p.y}
                x2={615}
                y2={p.y}
                color={p.color}
                highlighted={isTermHighlighted(p.b[0]) || isTermHighlighted(p.b[1])}
              />
              <TerminalNode
                cx={415}
                cy={p.y}
                num={p.b[0]}
                color={p.color}
                highlighted={isTermHighlighted(p.b[0])}
                onHoverChange={(hover) =>
                  onHoverHighlight(
                    hover
                      ? {
                          kind: 'terminal',
                          label: `Ponta ${p.b[0]} (${p.label})`,
                          terminals: [p.b[0]],
                          color: p.color,
                          svgX: 415,
                          svgY: p.y,
                          connection: isSeriesVolt
                            ? `Jumper Série [${p.a[1]} - ${p.b[0]}]`
                            : `Início do Grupo B (${p.label})`,
                        }
                      : null
                  )
                }
                onClick={() =>
                  onToggleHighlight({
                    kind: 'terminal',
                    label: `Ponta ${p.b[0]} (${p.label})`,
                    terminals: [p.b[0]],
                    color: p.color,
                    svgX: 415,
                    svgY: p.y,
                    connection: isSeriesVolt
                      ? `Jumper Série [${p.a[1]} - ${p.b[0]}]`
                      : `Início do Grupo B (${p.label})`,
                  })
                }
              />
              <text x={28} y={p.y + 18} className="font-mono text-[9.5px]" fill="var(--svg-muted)">
                {coilsPerPhaseCount(p.id)}b · {jumpersPerPhaseCount(p.id)}j
              </text>
              <TerminalNode
                cx={615}
                cy={p.y}
                num={motor.leadsCount === 9 ? `${p.b[1]}*` : p.b[1]}
                color={p.color}
                highlighted={isTermHighlighted(p.b[1])}
                onHoverChange={(hover) =>
                  onHoverHighlight(
                    hover
                      ? {
                          kind: 'terminal',
                          label: `Ponta ${p.b[1]} (${p.label})${leadSlotNote(p.b[1])}`,
                          terminals: [p.b[1]],
                          color: p.color,
                          svgX: 615,
                          svgY: p.y,
                          connection:
                            motor.leadsCount === 9
                              ? isNineLeadDelta
                                ? `Triângulo interno fechado na cabeça (${p.b[1]}*)`
                                : `Estrela interna fechada na cabeça (${p.b[1]}*)`
                              : `Fim do Grupo B (${p.label})${leadSlotNote(p.b[1])}`,
                        }
                      : null
                  )
                }
                onClick={() =>
                  onToggleHighlight({
                    kind: 'terminal',
                    label: `Ponta ${p.b[1]} (${p.label})${leadSlotNote(p.b[1])}`,
                    terminals: [p.b[1]],
                    color: p.color,
                    svgX: 615,
                    svgY: p.y,
                    connection:
                      motor.leadsCount === 9
                        ? isNineLeadDelta
                          ? `Triângulo interno fechado na cabeça (${p.b[1]}*)`
                          : `Estrela interna fechada na cabeça (${p.b[1]}*)`
                        : `Fim do Grupo B (${p.label})${leadSlotNote(p.b[1])}`,
                  })
                }
              />

              {isSeriesVolt && (
                <g
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') onHoverHighlight(bridgeObj);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') onHoverHighlight(null);
                  }}
                  onClick={() => onToggleHighlight(bridgeObj)}
                  className="cursor-pointer"
                >
                  <line x1={329} y1={p.y} x2={401} y2={p.y} stroke="transparent" strokeWidth={20} />
                  {isBridgeSelected && (
                    <line
                      x1={329}
                      y1={p.y}
                      x2={401}
                      y2={p.y}
                      stroke="var(--svg-selected-orange-halo)"
                      strokeWidth={10}
                      strokeLinecap="round"
                    />
                  )}
                  <line
                    x1={329}
                    y1={p.y}
                    x2={401}
                    y2={p.y}
                    stroke={isBridgeSelected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
                    strokeWidth={isBridgeSelected ? 3.8 : 2.6}
                    strokeDasharray={isBridgeSelected ? undefined : '4 3'}
                  />
                  <circle
                    cx={332}
                    cy={p.y}
                    r={isBridgeSelected ? 5 : 3.5}
                    fill={isBridgeSelected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
                  />
                  <circle
                    cx={398}
                    cy={p.y}
                    r={isBridgeSelected ? 5 : 3.5}
                    fill={isBridgeSelected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
                  />
                  <text
                    x={365}
                    y={p.y - 9}
                    textAnchor="middle"
                    className="font-mono text-[9px] font-bold"
                    fill={isBridgeSelected ? 'var(--svg-selected-orange-text)' : 'var(--svg-ink)'}
                  >
                    SÉRIE {p.a[1]}-{p.b[0]}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Estrela 1 (4-5-6) bus in Dupla Estrela 380V / 220V YY */}
        {isDoubleStar && (
          <g
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(star1BridgeObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(star1BridgeObj)}
            className="cursor-pointer"
          >
            <line x1={355} y1={72} x2={355} y2={268} stroke="transparent" strokeWidth={22} />
            {star1Active && (
              <>
                <line x1={355} y1={78} x2={355} y2={262} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} strokeLinecap="round" />
                <line x1={329} y1={78} x2={355} y2={78} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} />
                <line x1={329} y1={170} x2={355} y2={170} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} />
                <line x1={329} y1={262} x2={355} y2={262} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} />
              </>
            )}
            <line
              x1={355}
              y1={78}
              x2={355}
              y2={262}
              stroke={star1Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              strokeWidth={star1Active ? 3.8 : 2.4}
              strokeDasharray={star1Active ? undefined : '4 3'}
            />
            <line x1={329} y1={78} x2={355} y2={78} stroke={star1Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'} strokeWidth={star1Active ? 3.5 : 2.2} />
            <line x1={329} y1={170} x2={355} y2={170} stroke={star1Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'} strokeWidth={star1Active ? 3.5 : 2.2} />
            <line x1={329} y1={262} x2={355} y2={262} stroke={star1Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'} strokeWidth={star1Active ? 3.5 : 2.2} />
            <circle
              cx={355}
              cy={170}
              r={star1Active ? 5.5 : 4}
              fill={star1Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              stroke="var(--svg-paper)"
              strokeWidth={1.2}
            />
            <text
              x={363}
              y={132}
              className="font-mono text-[9px] font-bold"
              fill={star1Active ? 'var(--svg-selected-orange-text)' : 'var(--svg-ink)'}
            >
              Y1 (4-5-6)
            </text>
          </g>
        )}

        {((motor.leadsCount === 9 && !isNineLeadDelta) || isStarVolt) && (
          <g
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(star2BridgeObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(star2BridgeObj)}
            className="cursor-pointer"
          >
            <line x1={648} y1={72} x2={648} y2={268} stroke="transparent" strokeWidth={24} />
            {star2Active && (
              <>
                <line x1={648} y1={78} x2={648} y2={262} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} strokeLinecap="round" />
                <line x1={629} y1={78} x2={648} y2={78} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} />
                <line x1={629} y1={170} x2={648} y2={170} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} />
                <line x1={629} y1={262} x2={648} y2={262} stroke="var(--svg-selected-orange-halo)" strokeWidth={9} />
              </>
            )}
            <line
              x1={648}
              y1={78}
              x2={648}
              y2={262}
              stroke={star2Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              strokeWidth={star2Active ? 3.8 : 2.5}
            />
            <line x1={629} y1={78} x2={648} y2={78} stroke={star2Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'} strokeWidth={star2Active ? 3.5 : 2.5} />
            <line x1={629} y1={170} x2={648} y2={170} stroke={star2Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'} strokeWidth={star2Active ? 3.5 : 2.5} />
            <line x1={629} y1={262} x2={648} y2={262} stroke={star2Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'} strokeWidth={star2Active ? 3.5 : 2.5} />
            <circle
              cx={648}
              cy={170}
              r={star2Active ? 6 : 4}
              fill={star2Active ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              stroke="var(--svg-paper)"
              strokeWidth={1.2}
            />
            <text
              x={655}
              y={174}
              className="font-mono text-[10px] font-bold"
              fill={star2Active ? 'var(--svg-selected-orange-text)' : 'var(--svg-ink)'}
            >
              {motor.leadsCount === 9 ? 'Y Int.' : 'Estrela'}
            </text>
          </g>
        )}

        {isNineLeadDelta && (
          <g
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(deltaInternalObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(deltaInternalObj)}
            className="cursor-pointer"
          >
            <line x1={648} y1={72} x2={648} y2={268} stroke="transparent" strokeWidth={24} />
            <line
              x1={648}
              y1={78}
              x2={648}
              y2={262}
              stroke={deltaInternalActive ? 'var(--svg-selected-orange-stroke)' : '#D97706'}
              strokeWidth={deltaInternalActive ? 3.6 : 2.2}
              strokeDasharray="4 3"
            />
            <line x1={629} y1={78} x2={648} y2={78} stroke="#D97706" strokeWidth={2} strokeDasharray="3 2" />
            <line x1={629} y1={170} x2={648} y2={170} stroke="#2563EB" strokeWidth={2} strokeDasharray="3 2" />
            <line x1={629} y1={262} x2={648} y2={262} stroke="#059669" strokeWidth={2} strokeDasharray="3 2" />
            <text
              x={655}
              y={168}
              className="font-mono text-[10px] font-bold"
              fill={deltaInternalActive ? 'var(--svg-selected-orange-text)' : '#B45309'}
            >
              Δ Int.
            </text>
            <text x={655} y={181} className="font-mono text-[8.5px]" fill="var(--svg-muted)">
              (≠ 4-5-6)
            </text>
          </g>
        )}

        {(option.id.includes('220') || option.id.includes('380')) && (
          <text x={355} y={312} textAnchor="middle" className="font-mono text-[11px]" fill="var(--svg-muted)">
            {plan.coils.length} bobinas · {plan.jumpers.length} jumpers internos ({option.label}) · Passe o mouse ou toque nos terminais
          </text>
        )}
      </>
    );
  }

  const isStar = option.id.includes('380');
  const starBridgeActive = highlight?.kind === 'bridge';
  const starBridgeObj: HighlightSelection = {
    kind: 'bridge',
    label: 'Ponte Estrela',
    terminals: [4, 5, 6],
    svgX: 260,
    svgY: 175,
    connection: 'Curto-circuitar e isolar [4 - 5 - 6] (U2 - V2 - W2)',
    detail: 'Forma o ponto neutro da ligação Estrela (Y) na caixa de ligação para maior tensão (380V).',
    isParallel: false,
  };

  return (
    <>
      <rect x={12} y={12} width={656} height={296} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />

      {isStar ? (
        <g>
          <CoilGraphic
            x1={260}
            y1={175}
            x2={260}
            y2={52}
            color="#D97706"
            highlighted={isTermHighlighted(1) || starBridgeActive}
          />
          <CoilGraphic
            x1={260}
            y1={175}
            x2={150}
            y2={252}
            color="#2563EB"
            highlighted={isTermHighlighted(2) || starBridgeActive}
          />
          <CoilGraphic
            x1={260}
            y1={175}
            x2={370}
            y2={252}
            color="#059669"
            highlighted={isTermHighlighted(3) || starBridgeActive}
          />

          <TerminalNode
            cx={260}
            cy={52}
            num={1}
            color="#D97706"
            highlighted={isTermHighlighted(1)}
            dimmed={hasFocus && !isTermHighlighted(1) && !starBridgeActive}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'terminal',
                      label: 'Ponta 1 (U1)',
                      terminals: [1],
                      color: '#D97706',
                      svgX: 260,
                      svgY: 52,
                      connection: 'Alimentação Fase L1 (R) → Ponta 1 (U1)',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'terminal',
                label: 'Ponta 1 (U1)',
                terminals: [1],
                color: '#D97706',
                svgX: 260,
                svgY: 52,
                connection: 'Alimentação Fase L1 (R) → Ponta 1 (U1)',
              })
            }
          />
          <TerminalNode
            cx={150}
            cy={252}
            num={2}
            color="#2563EB"
            highlighted={isTermHighlighted(2)}
            dimmed={hasFocus && !isTermHighlighted(2) && !starBridgeActive}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'terminal',
                      label: 'Ponta 2 (V1)',
                      terminals: [2],
                      color: '#2563EB',
                      svgX: 150,
                      svgY: 252,
                      connection: 'Alimentação Fase L2 (S) → Ponta 2 (V1)',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'terminal',
                label: 'Ponta 2 (V1)',
                terminals: [2],
                color: '#2563EB',
                svgX: 150,
                svgY: 252,
                connection: 'Alimentação Fase L2 (S) → Ponta 2 (V1)',
              })
            }
          />
          <TerminalNode
            cx={370}
            cy={252}
            num={3}
            color="#059669"
            highlighted={isTermHighlighted(3)}
            dimmed={hasFocus && !isTermHighlighted(3) && !starBridgeActive}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'terminal',
                      label: 'Ponta 3 (W1)',
                      terminals: [3],
                      color: '#059669',
                      svgX: 370,
                      svgY: 252,
                      connection: 'Alimentação Fase L3 (T) → Ponta 3 (W1)',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'terminal',
                label: 'Ponta 3 (W1)',
                terminals: [3],
                color: '#059669',
                svgX: 370,
                svgY: 252,
                connection: 'Alimentação Fase L3 (T) → Ponta 3 (W1)',
              })
            }
          />

          <g
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(starBridgeObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(starBridgeObj)}
            className="cursor-pointer"
          >
            <circle cx={260} cy={175} r={34} fill="transparent" />
            {starBridgeActive && (
              <circle cx={260} cy={175} r={31} fill="var(--svg-selected-orange-halo)" opacity={0.55} />
            )}
            <circle
              cx={260}
              cy={175}
              r={23}
              fill={starBridgeActive ? '#EA580C' : 'var(--svg-amber-box)'}
              stroke={starBridgeActive ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-ink)'}
              strokeWidth={starBridgeActive ? 3 : 2.4}
            />
            <text
              x={260}
              y={179}
              textAnchor="middle"
              className="font-mono text-[11px] font-bold"
              fill={starBridgeActive ? '#FFFFFF' : 'var(--svg-ink)'}
            >
              4-5-6
            </text>
          </g>

          <text x={284} y={56} className="font-mono text-[13px] font-bold" fill="var(--svg-l1-text)">L1 (U1)</text>
          <text x={126} y={256} textAnchor="end" className="font-mono text-[13px] font-bold" fill="var(--svg-l2-text)">L2 (V1)</text>
          <text x={392} y={256} className="font-mono text-[13px] font-bold" fill="var(--svg-l3-text)">L3 (W1)</text>
        </g>
      ) : (
        <g>
          <CoilGraphic
            x1={260}
            y1={56}
            x2={145}
            y2={246}
            color="#D97706"
            highlighted={isTermHighlighted(1) || isTermHighlighted(4)}
          />
          <CoilGraphic
            x1={145}
            y1={246}
            x2={375}
            y2={246}
            color="#2563EB"
            highlighted={isTermHighlighted(2) || isTermHighlighted(5)}
          />
          <CoilGraphic
            x1={375}
            y1={246}
            x2={260}
            y2={56}
            color="#059669"
            highlighted={isTermHighlighted(3) || isTermHighlighted(6)}
          />

          <TerminalNode
            cx={260}
            cy={56}
            num="1-6"
            color="#D97706"
            highlighted={isTermHighlighted(1) || isTermHighlighted(6)}
            dimmed={hasFocus && !isTermHighlighted(1) && !isTermHighlighted(6)}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'line',
                      label: 'L1 (R / U1)',
                      terminals: [1, 6],
                      color: '#D97706',
                      svgX: 260,
                      svgY: 56,
                      connection: 'Fechamento Triângulo [1 + 6] → Fase L1 (R)',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'line',
                label: 'L1 (R / U1)',
                terminals: [1, 6],
                color: '#D97706',
                svgX: 260,
                svgY: 56,
                connection: 'Fechamento Triângulo [1 + 6] → Fase L1 (R)',
              })
            }
          />
          <TerminalNode
            cx={145}
            cy={246}
            num="2-4"
            color="#2563EB"
            highlighted={isTermHighlighted(2) || isTermHighlighted(4)}
            dimmed={hasFocus && !isTermHighlighted(2) && !isTermHighlighted(4)}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'line',
                      label: 'L2 (S / V1)',
                      terminals: [2, 4],
                      color: '#2563EB',
                      svgX: 145,
                      svgY: 246,
                      connection: 'Fechamento Triângulo [2 + 4] → Fase L2 (S)',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'line',
                label: 'L2 (S / V1)',
                terminals: [2, 4],
                color: '#2563EB',
                svgX: 145,
                svgY: 246,
                connection: 'Fechamento Triângulo [2 + 4] → Fase L2 (S)',
              })
            }
          />
          <TerminalNode
            cx={375}
            cy={246}
            num="3-5"
            color="#059669"
            highlighted={isTermHighlighted(3) || isTermHighlighted(5)}
            dimmed={hasFocus && !isTermHighlighted(3) && !isTermHighlighted(5)}
            onHoverChange={(hover) =>
              onHoverHighlight(
                hover
                  ? {
                      kind: 'line',
                      label: 'L3 (T / W1)',
                      terminals: [3, 5],
                      color: '#059669',
                      svgX: 375,
                      svgY: 246,
                      connection: 'Fechamento Triângulo [3 + 5] → Fase L3 (T)',
                    }
                  : null
              )
            }
            onClick={() =>
              onToggleHighlight({
                kind: 'line',
                label: 'L3 (T / W1)',
                terminals: [3, 5],
                color: '#059669',
                svgX: 375,
                svgY: 246,
                connection: 'Fechamento Triângulo [3 + 5] → Fase L3 (T)',
              })
            }
          />

          <text x={286} y={60} className="font-mono text-[13px] font-bold" fill="var(--svg-l1-text)">L1 (R)</text>
          <text x={121} y={250} textAnchor="end" className="font-mono text-[13px] font-bold" fill="var(--svg-l2-text)">L2 (S)</text>
          <text x={398} y={250} className="font-mono text-[13px] font-bold" fill="var(--svg-l3-text)">L3 (T)</text>
        </g>
      )}

      <rect x={454} y={56} width={196} height={204} rx={8} fill="var(--svg-surface)" stroke="var(--svg-border)" />
      <text x={468} y={80} className="font-sans text-[12px] font-bold" fill="var(--svg-ink)">
        Saídas Reais (ABNT / Estator)
      </text>
      <text x={468} y={106} className="font-mono text-[11px]" fill="var(--svg-l1-text)">
        U: 1{leadSlotNote(1)} — 4{leadSlotNote(4)}
      </text>
      <text x={468} y={130} className="font-mono text-[11px]" fill="var(--svg-l2-text)">
        V: 2{leadSlotNote(2)} — 5{leadSlotNote(5)}
      </text>
      <text x={468} y={154} className="font-mono text-[11px]" fill="var(--svg-l3-text)">
        W: 3{leadSlotNote(3)} — 6{leadSlotNote(6)}
      </text>
      <line x1={468} y1={170} x2={636} y2={170} stroke="var(--svg-border-soft)" />
      <text x={468} y={190} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        Bobinas: {plan.coils.length} ({coilsPerPhaseCount('U')}/fase)
      </text>
      <text x={468} y={208} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        Jumpers int.: {plan.jumpers.length} ({jumpersPerPhaseCount('U')}/fase)
      </text>
      <text x={468} y={226} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        Passo: {motor.pitch} · Esp.: {motor.turnsPerCoil}
      </text>
      <text x={468} y={244} className="font-mono text-[10.5px]" fill="var(--svg-muted)">
        {plan.isDoubleLayer ? 'Dupla Camada' : 'Camada Única'} · {plan.slots}R
      </text>
    </>
  );
}

function renderSimplificado(
  motor: MotorSpec,
  option: VoltageOption,
  highlight: HighlightSelection | null,
  onToggleHighlight: (h: HighlightSelection) => void,
  onHoverHighlight: (h: HighlightSelection | null) => void
) {
  const totalGroups = option.lines.length + option.bridges.length;
  const colWidth = Math.max(120, Math.floor(620 / Math.max(totalGroups, 1)));
  const hasFocus = Boolean(highlight);

  return (
    <>
      <rect x={12} y={12} width={656} height={256} rx={12} fill="var(--svg-paper)" stroke="var(--svg-border-soft)" />

      <rect x={30} y={208} width={620} height={42} rx={8} fill="var(--svg-banner-bg)" />
      <text x={340} y={234} textAnchor="middle" className="font-mono text-[12px] font-semibold" fill="var(--svg-banner-text)">
        SAÍDA DAS PONTAS DA CARCAÇA ({motor.leadsCount} CABOS NUMERADOS)
      </text>

      {option.lines.map((line, idx) => {
        const cx = 30 + idx * colWidth + colWidth / 2;
        const selected = highlight?.kind === 'line' && highlight.label === line.name;
        const lineObj: HighlightSelection = {
          kind: 'line',
          label: line.name,
          terminals: line.terminals,
          color: line.color,
          svgX: cx,
          svgY: 116,
          connection: `Conectar à rede ${line.name}: [${line.terminals.join(' + ')}]`,
          detail: `Grupo de pontas da carcaça ligado diretamente à alimentação em ${option.label}.`,
        };
        return (
          <g
            key={line.name}
            opacity={hasFocus && !selected ? 0.28 : 1}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(lineObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(lineObj)}
            className="cursor-pointer"
          >
            <rect x={cx - 46} y={32} width={92} height={34} rx={6} fill={line.color} />
            <text x={cx} y={53} textAnchor="middle" className="font-mono text-[12px] font-bold" fill="#FFFFFF">
              {line.name}
            </text>

            {selected && (
              <line x1={cx} y1={66} x2={cx} y2={208} stroke={line.color} strokeWidth={10} opacity={0.25} />
            )}
            <line
              x1={cx}
              y1={66}
              x2={cx}
              y2={116}
              stroke={selected ? 'var(--svg-selected-sky)' : line.color}
              strokeWidth={selected ? 4.5 : 3}
            />

            <rect
              x={cx - 48}
              y={116}
              width={96}
              height={54}
              rx={8}
              fill={selected ? 'var(--svg-selected-box)' : 'var(--svg-surface)'}
              stroke={selected ? 'var(--svg-selected-sky)' : line.color}
              strokeWidth={selected ? 3.2 : 2}
            />
            <text x={cx} y={148} textAnchor="middle" className="font-mono text-[15px] font-bold" fill="var(--svg-ink)">
              {line.terminals.join(' · ')}
            </text>

            <line
              x1={cx}
              y1={170}
              x2={cx}
              y2={208}
              stroke={selected ? 'var(--svg-selected-sky)' : 'var(--svg-muted-light)'}
              strokeWidth={selected ? 4 : 2.8}
            />
          </g>
        );
      })}

      {option.bridges.map((br, idx) => {
        const groupIdx = option.lines.length + idx;
        const cx = 30 + groupIdx * colWidth + colWidth / 2;
        const selected = highlight?.kind === 'bridge' && highlight.label === br.label;
        const brObj: HighlightSelection = {
          kind: 'bridge',
          label: br.label,
          terminals: br.terminals,
          color: '#EA580C',
          svgX: cx,
          svgY: 116,
          connection: `Fechar e isolar [${br.terminals.join(' - ')}]`,
          detail: `Jumper de fechamento (${br.label}) para ${option.label}. Não ligar à rede.`,
          isParallel: false,
        };
        return (
          <g
            key={br.label}
            opacity={hasFocus && !selected ? 0.28 : 1}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(brObj);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse') onHoverHighlight(null);
            }}
            onClick={() => onToggleHighlight(brObj)}
            className="cursor-pointer"
          >
            <rect
              x={cx - 46}
              y={32}
              width={92}
              height={34}
              rx={6}
              fill={selected ? '#EA580C' : 'var(--svg-amber-box)'}
              stroke={selected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-amber-stroke)'}
              strokeWidth={selected ? 2.4 : 1.8}
            />
            <text
              x={cx}
              y={53}
              textAnchor="middle"
              className="font-sans text-[11px] font-bold"
              fill={selected ? '#FFFFFF' : 'var(--svg-amber-text)'}
            >
              {br.label}
            </text>

            {selected && (
              <line x1={cx} y1={66} x2={cx} y2={208} stroke="var(--svg-selected-orange-halo)" strokeWidth={10} opacity={0.55} />
            )}
            <line
              x1={cx}
              y1={66}
              x2={cx}
              y2={116}
              stroke={selected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-amber-stroke)'}
              strokeWidth={selected ? 4 : 2.2}
              strokeDasharray={selected ? undefined : '4 3'}
            />

            <rect
              x={cx - 48}
              y={116}
              width={96}
              height={54}
              rx={8}
              fill={selected ? 'var(--svg-selected-orange)' : 'var(--svg-amber-box)'}
              stroke={selected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-amber-stroke)'}
              strokeWidth={selected ? 3.2 : 2}
            />
            <text x={cx} y={148} textAnchor="middle" className="font-mono text-[15px] font-bold" fill="var(--svg-amber-text-deep)">
              {br.terminals.join(' · ')}
            </text>

            <line
              x1={cx}
              y1={170}
              x2={cx}
              y2={208}
              stroke={selected ? 'var(--svg-selected-orange-stroke)' : 'var(--svg-muted-light)'}
              strokeWidth={selected ? 3.8 : 2.5}
            />
          </g>
        );
      })}
    </>
  );
}

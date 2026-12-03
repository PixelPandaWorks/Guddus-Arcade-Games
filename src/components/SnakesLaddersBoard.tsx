import React, { useMemo } from 'react';
import { Crown } from 'lucide-react';
import {
  LADDERS,
  LADDER_MAP,
  SNAKES,
  SNAKE_MAP,
  getBoardSquaresInRenderOrder,
  getPaletteById,
  getSquareCoords,
} from '../utils/snakesLaddersLogic';

export interface BoardPlayerToken {
  id: string;
  name: string;
  colorId: string;
  position: number; // 0 = off-board start, 1..100 = board square
  isBot: boolean;
  isCurrentTurn: boolean;
}

interface SnakesLaddersBoardProps {
  players: BoardPlayerToken[];
  transitionMode: 'hop' | 'glide' | 'instant';
  activeLink?: { kind: 'ladder' | 'snake'; from: number; to: number } | null;
}

const SNAKE_THEMES = [
  { body: '#ef4444', stripe: '#fca5a5', outline: '#450a0a', eye: '#fef08a' },
  { body: '#10b981', stripe: '#a7f3d0', outline: '#022c22', eye: '#fef08a' },
  { body: '#f43f5e', stripe: '#fecdd3', outline: '#4c0519', eye: '#fef08a' },
  { body: '#a855f7', stripe: '#e9d5ff', outline: '#2e1065', eye: '#fef08a' },
];

// Multi-token offsets inside a single square so stacked tokens stay distinct
const STACK_OFFSETS: Record<number, Array<{ dx: number; dy: number }>> = {
  1: [{ dx: 0, dy: 0 }],
  2: [
    { dx: -1.7, dy: 0 },
    { dx: 1.7, dy: 0 },
  ],
  3: [
    { dx: 0, dy: -1.6 },
    { dx: -1.8, dy: 1.5 },
    { dx: 1.8, dy: 1.5 },
  ],
  4: [
    { dx: -1.7, dy: -1.6 },
    { dx: 1.7, dy: -1.6 },
    { dx: -1.7, dy: 1.6 },
    { dx: 1.7, dy: 1.6 },
  ],
};

function buildSnakeGeometry(from: number, to: number, index: number) {
  const start = getSquareCoords(from);
  const end = getSquareCoords(to);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  // Gentle S-curve wave proportional to length
  const sign = index % 2 === 0 ? 1 : -1;
  const amp = Math.min(72, Math.max(32, dist * 0.22)) * sign;

  const p1x = start.x + dx * 0.25 + nx * amp;
  const p1y = start.y + dy * 0.25 + ny * amp;
  const midX = start.x + dx * 0.5;
  const midY = start.y + dy * 0.5;
  const p2x = start.x + dx * 0.75 - nx * amp * 0.85;
  const p2y = start.y + dy * 0.75 - ny * amp * 0.85;

  const d = `M ${start.x} ${start.y} Q ${p1x} ${p1y} ${midX} ${midY} T ${end.x} ${end.y}`;
  const headAngle = (Math.atan2(p1y - start.y, p1x - start.x) * 180) / Math.PI;
  const tailAngle = (Math.atan2(end.y - p2y, end.x - p2x) * 180) / Math.PI;

  return { start, end, d, headAngle, tailAngle };
}

function buildLadderGeometry(from: number, to: number) {
  const start = getSquareCoords(from);
  const end = getSquareCoords(to);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = (-dy / dist) * 13;
  const ny = (dx / dist) * 13;

  const rungCount = Math.max(3, Math.floor(dist / 36));
  const rungs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (let i = 1; i < rungCount; i++) {
    const t = i / rungCount;
    const cx = start.x + dx * t;
    const cy = start.y + dy * t;
    rungs.push({
      x1: cx + nx,
      y1: cy + ny,
      x2: cx - nx,
      y2: cy - ny,
    });
  }

  return {
    railA: { x1: start.x + nx, y1: start.y + ny, x2: end.x + nx, y2: end.y + ny },
    railB: { x1: start.x - nx, y1: start.y - ny, x2: end.x - nx, y2: end.y - ny },
    rungs,
  };
}

export const SnakesLaddersBoard: React.FC<SnakesLaddersBoardProps> = ({
  players,
  transitionMode,
  activeLink,
}) => {
  const squares = useMemo(() => getBoardSquaresInRenderOrder(), []);
  const ladderShapes = useMemo(
    () => LADDERS.map((l) => ({ ...l, geom: buildLadderGeometry(l.from, l.to) })),
    []
  );
  const snakeShapes = useMemo(
    () => SNAKES.map((s, idx) => ({ ...s, idx, geom: buildSnakeGeometry(s.from, s.to, idx) })),
    []
  );

  // Group on-board tokens by square for clean offset placement
  const onBoardPlayers = players.filter((p) => p.position >= 1 && p.position <= 100);
  const groupedBySquare = useMemo(() => {
    const map = new Map<number, BoardPlayerToken[]>();
    for (const p of onBoardPlayers) {
      const list = map.get(p.position) || [];
      list.push(p);
      map.set(p.position, list);
    }
    return map;
  }, [onBoardPlayers]);

  const tokenTransitionClass =
    transitionMode === 'glide'
      ? 'transition-all duration-500 ease-in-out'
      : transitionMode === 'hop'
        ? 'transition-all duration-150 ease-out'
        : '';

  return (
    <div className="relative w-full aspect-square max-w-[540px] mx-auto rounded-2xl overflow-hidden border border-white/15 bg-[#0f131b] shadow-2xl select-none">
      {/* 10x10 Serpentine Grid */}
      <div className="grid grid-cols-10 grid-rows-10 w-full h-full">
        {squares.map((sq) => {
          const coords = getSquareCoords(sq);
          const isEvenTile = (coords.row + coords.col) % 2 === 0;
          const isLadderStart = LADDER_MAP.has(sq);
          const isSnakeHead = SNAKE_MAP.has(sq);
          const isGoal = sq === 100;
          const isStart = sq === 1;

          let bgClass = isEvenTile ? 'bg-[#121722]' : 'bg-[#181f2e]';
          if (isGoal) bgClass = 'bg-amber-500/25';
          else if (isStart) bgClass = 'bg-sky-500/20';
          else if (isLadderStart) bgClass = 'bg-amber-500/12';
          else if (isSnakeHead) bgClass = 'bg-rose-500/14';

          return (
            <div
              key={sq}
              className={`relative border-[0.5px] border-white/[0.06] ${bgClass} flex items-start justify-start p-0.5 sm:p-1`}
            >
              <span
                className={`text-[9px] sm:text-[11px] font-mono tabular-nums font-semibold leading-none ${
                  isGoal
                    ? 'text-amber-300 font-bold'
                    : isStart
                      ? 'text-sky-300 font-bold'
                      : isLadderStart
                        ? 'text-amber-300/90'
                        : isSnakeHead
                          ? 'text-rose-300/90'
                          : 'text-slate-400/75'
                }`}
              >
                {sq}
              </span>
              {isGoal && (
                <Crown
                  size={12}
                  className="text-amber-300/80 absolute bottom-1 right-1 hidden sm:block"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Crisp SVG Ladders & Snakes Overlay */}
      <svg
        viewBox="0 0 1000 1000"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        {/* Ladders */}
        <g>
          {ladderShapes.map(({ from, to, geom }) => {
            const isHighlighted =
              activeLink?.kind === 'ladder' && activeLink.from === from && activeLink.to === to;
            const railColor = isHighlighted ? '#fde68a' : '#f59e0b';
            const rungColor = isHighlighted ? '#fef3c7' : '#fbbf24';
            return (
              <g
                key={`ladder-${from}-${to}`}
                opacity={isHighlighted ? 1 : 0.88}
              >
                {/* Shadow pass */}
                <line
                  x1={geom.railA.x1 + 3}
                  y1={geom.railA.y1 + 4}
                  x2={geom.railA.x2 + 3}
                  y2={geom.railA.y2 + 4}
                  stroke="#020617"
                  strokeWidth="9"
                  strokeLinecap="round"
                  opacity="0.55"
                />
                <line
                  x1={geom.railB.x1 + 3}
                  y1={geom.railB.y1 + 4}
                  x2={geom.railB.x2 + 3}
                  y2={geom.railB.y2 + 4}
                  stroke="#020617"
                  strokeWidth="9"
                  strokeLinecap="round"
                  opacity="0.55"
                />
                {/* Rungs */}
                {geom.rungs.map((r, idx) => (
                  <line
                    key={idx}
                    x1={r.x1}
                    y1={r.y1}
                    x2={r.x2}
                    y2={r.y2}
                    stroke={rungColor}
                    strokeWidth="5.5"
                    strokeLinecap="round"
                  />
                ))}
                {/* Rails */}
                <line
                  x1={geom.railA.x1}
                  y1={geom.railA.y1}
                  x2={geom.railA.x2}
                  y2={geom.railA.y2}
                  stroke={railColor}
                  strokeWidth="7.5"
                  strokeLinecap="round"
                />
                <line
                  x1={geom.railB.x1}
                  y1={geom.railB.y1}
                  x2={geom.railB.x2}
                  y2={geom.railB.y2}
                  stroke={railColor}
                  strokeWidth="7.5"
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </g>

        {/* Snakes */}
        <g>
          {snakeShapes.map(({ from, to, idx, geom }) => {
            const theme = SNAKE_THEMES[idx % SNAKE_THEMES.length];
            const isHighlighted =
              activeLink?.kind === 'snake' && activeLink.from === from && activeLink.to === to;

            return (
              <g
                key={`snake-${from}-${to}`}
                opacity={isHighlighted ? 1 : 0.9}
              >
                {/* Drop shadow */}
                <path
                  d={geom.d}
                  fill="none"
                  stroke="#020617"
                  strokeWidth="22"
                  strokeLinecap="round"
                  opacity="0.45"
                  transform="translate(3, 5)"
                />
                {/* Dark outline */}
                <path
                  d={geom.d}
                  fill="none"
                  stroke={theme.outline}
                  strokeWidth="19"
                  strokeLinecap="round"
                />
                {/* Main serpent body */}
                <path
                  d={geom.d}
                  fill="none"
                  stroke={theme.body}
                  strokeWidth="13"
                  strokeLinecap="round"
                />
                {/* Scale pattern dashes */}
                <path
                  d={geom.d}
                  fill="none"
                  stroke={theme.stripe}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray="6 14"
                  opacity="0.75"
                />
                {/* Tapered tail tip */}
                <g transform={`translate(${geom.end.x}, ${geom.end.y}) rotate(${geom.tailAngle})`}>
                  <polygon
                    points="0,-5 16,0 0,5"
                    fill={theme.body}
                    stroke={theme.outline}
                    strokeWidth="2"
                  />
                </g>
                {/* Head + Eyes + Tongue */}
                <g transform={`translate(${geom.start.x}, ${geom.start.y}) rotate(${geom.headAngle + 180})`}>
                  {/* Forked tongue */}
                  <path
                    d="M 14 0 L 24 0 M 24 0 L 29 -4 M 24 0 L 29 4"
                    stroke="#fda4af"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                  {/* Head oval */}
                  <ellipse
                    cx="2"
                    cy="0"
                    rx="14"
                    ry="10.5"
                    fill={theme.body}
                    stroke={theme.outline}
                    strokeWidth="2.5"
                  />
                  {/* Eyes */}
                  <circle cx="7" cy="-4.5" r="2.8" fill={theme.eye} />
                  <circle cx="7" cy="4.5" r="2.8" fill={theme.eye} />
                  <circle cx="8" cy="-4.5" r="1.2" fill="#09090b" />
                  <circle cx="8" cy="4.5" r="1.2" fill="#09090b" />
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Player Pawns */}
      <div className="absolute inset-0 pointer-events-none">
        {onBoardPlayers.map((player) => {
          const coords = getSquareCoords(player.position);
          const group = groupedBySquare.get(player.position) || [player];
          const slotIdx = group.findIndex((p) => p.id === player.id);
          const offsets = STACK_OFFSETS[Math.min(4, group.length)] || STACK_OFFSETS[1];
          const offset = offsets[slotIdx] || { dx: 0, dy: 0 };
          const palette = getPaletteById(player.colorId);
          const initial = (player.name.trim()[0] || 'P').toUpperCase();

          return (
            <div
              key={player.id}
              style={{
                left: `${coords.xPct + offset.dx}%`,
                top: `${coords.yPct + offset.dy}%`,
                zIndex: player.isCurrentTurn ? 30 : 20,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 ${tokenTransitionClass}`}
            >
              <div
                style={{
                  backgroundColor: palette.hex,
                  boxShadow: player.isCurrentTurn
                    ? `0 0 0 3px #0a0a0c, 0 0 0 5px ${palette.hex}, 0 6px 14px rgba(0,0,0,0.65)`
                    : '0 0 0 2px #0a0a0c, 0 4px 10px rgba(0,0,0,0.6)',
                }}
                className="w-5 h-5 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-extrabold text-slate-950"
              >
                {initial}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Tactile SVG Die Face (1..6)
const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 25],
    [72, 25],
    [28, 50],
    [72, 50],
    [28, 75],
    [72, 75],
  ],
};

interface TactileDieProps {
  value: number;
  rolling: boolean;
  accentHex?: string;
}

export const TactileDie: React.FC<TactileDieProps> = ({ value, rolling, accentHex = '#f59e0b' }) => {
  const safeVal = Math.max(1, Math.min(6, value || 1));
  const pips = PIP_POSITIONS[safeVal] || PIP_POSITIONS[1];

  return (
    <div
      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#181d29] border-2 shadow-lg flex items-center justify-center transition-transform ${
        rolling ? 'animate-spin scale-95' : 'scale-100'
      }`}
      style={{ borderColor: rolling ? accentHex : 'rgba(255,255,255,0.18)' }}
    >
      <svg viewBox="0 0 100 100" className="w-11 h-11 sm:w-12 sm:h-12" aria-label={`Die showing ${safeVal}`}>
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r="9.5"
            fill={safeVal === 6 ? accentHex : '#f8fafc'}
          />
        ))}
      </svg>
    </div>
  );
};

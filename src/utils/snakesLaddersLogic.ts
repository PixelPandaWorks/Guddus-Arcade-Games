export interface BoardLink {
  from: number;
  to: number;
}

export type MoveKind = 'normal' | 'ladder' | 'snake' | 'overshoot' | 'three_sixes' | 'win';

export interface SnakesMoveRecord {
  playerId: string;
  dice: number;
  from: number;
  landed: number;
  to: number;
  kind: MoveKind;
  seq: number;
}

export interface RollResolution {
  from: number;
  landed: number;
  to: number;
  kind: MoveKind;
  nextConsecutiveSixes: number;
  extraTurn: boolean;
  won: boolean;
  eventText: (playerName: string) => string;
}

export interface PlayerColorPalette {
  id: string;
  name: string;
  hex: string;
  ring: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export const PLAYER_PALETTE: PlayerColorPalette[] = [
  {
    id: 'sky',
    name: 'Sky',
    hex: '#38bdf8',
    ring: '#0284c7',
    bgClass: 'bg-sky-500',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-400/50',
  },
  {
    id: 'rose',
    name: 'Rose',
    hex: '#fb7185',
    ring: '#e11d48',
    bgClass: 'bg-rose-500',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-400/50',
  },
  {
    id: 'amber',
    name: 'Amber',
    hex: '#fbbf24',
    ring: '#d97706',
    bgClass: 'bg-amber-400',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/50',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    hex: '#34d399',
    ring: '#059669',
    bgClass: 'bg-emerald-400',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-400/50',
  },
];

export const CPU_BOT_NAMES = ['Byte', 'Nova', 'Pixel'];

export const LADDERS: BoardLink[] = [
  { from: 4, to: 25 },
  { from: 13, to: 46 },
  { from: 33, to: 49 },
  { from: 42, to: 63 },
  { from: 50, to: 69 },
  { from: 62, to: 81 },
  { from: 74, to: 92 },
  { from: 84, to: 96 },
];

export const SNAKES: BoardLink[] = [
  { from: 27, to: 7 },
  { from: 40, to: 3 },
  { from: 43, to: 18 },
  { from: 54, to: 31 },
  { from: 66, to: 45 },
  { from: 76, to: 58 },
  { from: 89, to: 53 },
  { from: 99, to: 41 },
];

export const LADDER_MAP = new Map<number, number>(LADDERS.map((l) => [l.from, l.to]));
export const SNAKE_MAP = new Map<number, number>(SNAKES.map((s) => [s.from, s.to]));

export interface SquareCoords {
  row: number;
  col: number;
  x: number; // 0..1000 SVG space
  y: number; // 0..1000 SVG space
  xPct: number; // 0..100 CSS %
  yPct: number; // 0..100 CSS %
}

/**
 * Serpentine (boustrophedon) 10x10 coordinates:
 * 1 is bottom-left (row 9, col 0), 10 is bottom-right (row 9, col 9),
 * 11 is row 8, col 9 going left to 20 at row 8, col 0, ..., 100 is top-left (row 0, col 0).
 */
export function getSquareCoords(square: number): SquareCoords {
  const clamped = Math.max(1, Math.min(100, Math.round(square)));
  const zeroBased = clamped - 1;
  const rowFromBottom = Math.floor(zeroBased / 10);
  const row = 9 - rowFromBottom;
  const colInRow = zeroBased % 10;
  const col = rowFromBottom % 2 === 0 ? colInRow : 9 - colInRow;

  return {
    row,
    col,
    x: col * 100 + 50,
    y: row * 100 + 50,
    xPct: col * 10 + 5,
    yPct: row * 10 + 5,
  };
}

/**
 * Returns the 100 squares in top-to-bottom, left-to-right visual grid order
 * so CSS grid-cols-10 renders 100..91 on row 0 down to 1..10 on row 9.
 */
export function getBoardSquaresInRenderOrder(): number[] {
  const squares: number[] = [];
  for (let row = 0; row < 10; row++) {
    const rowFromBottom = 9 - row;
    const base = rowFromBottom * 10;
    if (rowFromBottom % 2 === 0) {
      for (let col = 0; col < 10; col++) {
        squares.push(base + col + 1);
      }
    } else {
      for (let col = 9; col >= 0; col--) {
        squares.push(base + col + 1);
      }
    }
  }
  return squares;
}

export function rollDie(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return (arr[0] % 6) + 1;
  }
  return Math.floor(Math.random() * 6) + 1;
}

export function resolveDiceRoll(
  currentPos: number,
  dice: number,
  consecutiveSixes: number
): RollResolution {
  // Rule: Three 6s in a row forfeit the third roll and pass the turn
  if (dice === 6 && consecutiveSixes >= 2) {
    return {
      from: currentPos,
      landed: currentPos,
      to: currentPos,
      kind: 'three_sixes',
      nextConsecutiveSixes: 0,
      extraTurn: false,
      won: false,
      eventText: (name) => `${name} rolled three 6s in a row — turn forfeited!`,
    };
  }

  const target = currentPos + dice;

  // Exact-100 finish rule
  if (target > 100) {
    return {
      from: currentPos,
      landed: currentPos,
      to: currentPos,
      kind: 'overshoot',
      nextConsecutiveSixes: 0,
      extraTurn: false,
      won: false,
      eventText: (name) => `${name} rolled ${dice} — needs ${100 - currentPos} exactly to finish.`,
    };
  }

  if (target === 100) {
    return {
      from: currentPos,
      landed: 100,
      to: 100,
      kind: 'win',
      nextConsecutiveSixes: 0,
      extraTurn: false,
      won: true,
      eventText: (name) => `${name} rolled ${dice} and reached 100 to win!`,
    };
  }

  const ladderDest = LADDER_MAP.get(target);
  if (ladderDest !== undefined) {
    const extraTurn = dice === 6;
    return {
      from: currentPos,
      landed: target,
      to: ladderDest,
      kind: 'ladder',
      nextConsecutiveSixes: extraTurn ? consecutiveSixes + 1 : 0,
      extraTurn,
      won: false,
      eventText: (name) =>
        `${name} rolled ${dice}, climbed ladder ${target} → ${ladderDest}${extraTurn ? ' (+bonus roll!)' : ''}`,
    };
  }

  const snakeDest = SNAKE_MAP.get(target);
  if (snakeDest !== undefined) {
    const extraTurn = dice === 6;
    return {
      from: currentPos,
      landed: target,
      to: snakeDest,
      kind: 'snake',
      nextConsecutiveSixes: extraTurn ? consecutiveSixes + 1 : 0,
      extraTurn,
      won: false,
      eventText: (name) =>
        `${name} rolled ${dice}, slid down snake ${target} → ${snakeDest}${extraTurn ? ' (+bonus roll!)' : ''}`,
    };
  }

  const extraTurn = dice === 6;
  return {
    from: currentPos,
    landed: target,
    to: target,
    kind: 'normal',
    nextConsecutiveSixes: extraTurn ? consecutiveSixes + 1 : 0,
    extraTurn,
    won: false,
    eventText: (name) =>
      `${name} rolled ${dice} → square ${target}${extraTurn ? ' (rolled 6, roll again!)' : ''}`,
  };
}

export function getPaletteById(colorId?: string): PlayerColorPalette {
  return PLAYER_PALETTE.find((p) => p.id === colorId) || PLAYER_PALETTE[0];
}

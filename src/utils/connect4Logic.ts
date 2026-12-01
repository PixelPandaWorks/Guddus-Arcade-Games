export type C4Disc = '' | 'R' | 'Y';

export const C4_ROWS = 6;
export const C4_COLS = 7;

export interface C4Evaluation {
  winner: 'R' | 'Y' | null;
  winningCells: number[];
  isDraw: boolean;
}

export function createEmptyC4Board(): C4Disc[] {
  return Array.from({ length: C4_ROWS * C4_COLS }, () => '');
}

export function c4Index(row: number, col: number): number {
  return row * C4_COLS + col;
}

export function getDropRow(board: C4Disc[], col: number): number {
  if (col < 0 || col >= C4_COLS) return -1;
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    if (board[c4Index(r, col)] === '') return r;
  }
  return -1;
}

export function evaluateC4Board(board: C4Disc[]): C4Evaluation {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const piece = board[c4Index(r, c)];
      if (!piece) continue;
      for (const [dr, dc] of dirs) {
        const endR = r + dr * 3;
        const endC = c + dc * 3;
        if (endR < 0 || endR >= C4_ROWS || endC < 0 || endC >= C4_COLS) continue;
        const line = [
          c4Index(r, c),
          c4Index(r + dr, c + dc),
          c4Index(r + dr * 2, c + dc * 2),
          c4Index(r + dr * 3, c + dc * 3),
        ];
        if (line.every((idx) => board[idx] === piece)) {
          return { winner: piece, winningCells: line, isDraw: false };
        }
      }
    }
  }

  let hasOpen = false;
  for (let c = 0; c < C4_COLS; c++) {
    if (board[c] === '') {
      hasOpen = true;
      break;
    }
  }
  return { winner: null, winningCells: [], isDraw: !hasOpen };
}

function scoreWindow(window: C4Disc[], aiDisc: 'R' | 'Y', oppDisc: 'R' | 'Y'): number {
  let aiCount = 0;
  let oppCount = 0;
  let emptyCount = 0;
  for (const cell of window) {
    if (cell === aiDisc) aiCount++;
    else if (cell === oppDisc) oppCount++;
    else emptyCount++;
  }
  if (aiCount === 4) return 10000;
  if (aiCount === 3 && emptyCount === 1) return 18;
  if (aiCount === 2 && emptyCount === 2) return 4;
  if (oppCount === 3 && emptyCount === 1) return -24;
  if (oppCount === 2 && emptyCount === 2) return -4;
  return 0;
}

function scorePosition(board: C4Disc[], aiDisc: 'R' | 'Y', oppDisc: 'R' | 'Y'): number {
  let score = 0;
  // Center column preference
  const centerCol = 3;
  for (let r = 0; r < C4_ROWS; r++) {
    if (board[c4Index(r, centerCol)] === aiDisc) score += 6;
    else if (board[c4Index(r, centerCol)] === oppDisc) score -= 5;
  }

  // Horizontal
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c <= C4_COLS - 4; c++) {
      score += scoreWindow(
        [board[c4Index(r, c)], board[c4Index(r, c + 1)], board[c4Index(r, c + 2)], board[c4Index(r, c + 3)]],
        aiDisc,
        oppDisc
      );
    }
  }
  // Vertical
  for (let c = 0; c < C4_COLS; c++) {
    for (let r = 0; r <= C4_ROWS - 4; r++) {
      score += scoreWindow(
        [board[c4Index(r, c)], board[c4Index(r + 1, c)], board[c4Index(r + 2, c)], board[c4Index(r + 3, c)]],
        aiDisc,
        oppDisc
      );
    }
  }
  // Positive diagonal
  for (let r = 0; r <= C4_ROWS - 4; r++) {
    for (let c = 0; c <= C4_COLS - 4; c++) {
      score += scoreWindow(
        [
          board[c4Index(r, c)],
          board[c4Index(r + 1, c + 1)],
          board[c4Index(r + 2, c + 2)],
          board[c4Index(r + 3, c + 3)],
        ],
        aiDisc,
        oppDisc
      );
    }
  }
  // Negative diagonal
  for (let r = 3; r < C4_ROWS; r++) {
    for (let c = 0; c <= C4_COLS - 4; c++) {
      score += scoreWindow(
        [
          board[c4Index(r, c)],
          board[c4Index(r - 1, c + 1)],
          board[c4Index(r - 2, c + 2)],
          board[c4Index(r - 3, c + 3)],
        ],
        aiDisc,
        oppDisc
      );
    }
  }
  return score;
}

const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

export function pickBestC4Column(board: C4Disc[], aiDisc: 'R' | 'Y'): number {
  const oppDisc: 'R' | 'Y' = aiDisc === 'R' ? 'Y' : 'R';
  const validCols = COL_ORDER.filter((c) => getDropRow(board, c) !== -1);
  if (validCols.length === 0) return -1;

  // Immediate win check
  for (const col of validCols) {
    const r = getDropRow(board, col);
    const next = [...board];
    next[c4Index(r, col)] = aiDisc;
    if (evaluateC4Board(next).winner === aiDisc) return col;
  }

  // Immediate block check
  for (const col of validCols) {
    const r = getDropRow(board, col);
    const next = [...board];
    next[c4Index(r, col)] = oppDisc;
    if (evaluateC4Board(next).winner === oppDisc) return col;
  }

  const alphaBeta = (b: C4Disc[], depth: number, alpha: number, beta: number, maximizing: boolean): number => {
    const ev = evaluateC4Board(b);
    if (ev.winner === aiDisc) return 100000 + depth * 50;
    if (ev.winner === oppDisc) return -100000 - depth * 50;
    if (ev.isDraw) return 0;
    if (depth === 0) return scorePosition(b, aiDisc, oppDisc);

    if (maximizing) {
      let value = -Infinity;
      for (const col of COL_ORDER) {
        const row = getDropRow(b, col);
        if (row === -1) continue;
        const idx = c4Index(row, col);
        b[idx] = aiDisc;
        value = Math.max(value, alphaBeta(b, depth - 1, alpha, beta, false));
        b[idx] = '';
        alpha = Math.max(alpha, value);
        if (alpha >= beta) break;
      }
      return value;
    } else {
      let value = Infinity;
      for (const col of COL_ORDER) {
        const row = getDropRow(b, col);
        if (row === -1) continue;
        const idx = c4Index(row, col);
        b[idx] = oppDisc;
        value = Math.min(value, alphaBeta(b, depth - 1, alpha, beta, true));
        b[idx] = '';
        beta = Math.min(beta, value);
        if (alpha >= beta) break;
      }
      return value;
    }
  };

  let bestScore = -Infinity;
  let bestCols: number[] = [];
  const copy = [...board];
  for (const col of validCols) {
    const row = getDropRow(copy, col);
    const idx = c4Index(row, col);
    copy[idx] = aiDisc;
    const score = alphaBeta(copy, 4, -Infinity, Infinity, false);
    copy[idx] = '';
    if (score > bestScore) {
      bestScore = score;
      bestCols = [col];
    } else if (score === bestScore) {
      bestCols.push(col);
    }
  }
  return bestCols[0];
}

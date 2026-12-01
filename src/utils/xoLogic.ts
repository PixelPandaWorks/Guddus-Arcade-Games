export type XOMark = '' | 'X' | 'O';
export type XOBoardSize = 3 | 4;

export interface XOEvaluation {
  winner: 'X' | 'O' | null;
  winningLine: number[];
  isDraw: boolean;
}

export function createEmptyXOBoard(size: XOBoardSize): XOMark[] {
  return Array.from({ length: size * size }, () => '');
}

export function getXOWinningLines(size: XOBoardSize): number[][] {
  const lines: number[][] = [];
  // Rows
  for (let r = 0; r < size; r++) {
    const row: number[] = [];
    for (let c = 0; c < size; c++) row.push(r * size + c);
    lines.push(row);
  }
  // Columns
  for (let c = 0; c < size; c++) {
    const col: number[] = [];
    for (let r = 0; r < size; r++) col.push(r * size + c);
    lines.push(col);
  }
  // Main diagonal
  const diag1: number[] = [];
  const diag2: number[] = [];
  for (let i = 0; i < size; i++) {
    diag1.push(i * size + i);
    diag2.push(i * size + (size - 1 - i));
  }
  lines.push(diag1, diag2);
  return lines;
}

export function evaluateXOBoard(board: XOMark[], size: XOBoardSize): XOEvaluation {
  const lines = getXOWinningLines(size);
  for (const line of lines) {
    const first = board[line[0]];
    if (!first) continue;
    if (line.every((idx) => board[idx] === first)) {
      return {
        winner: first,
        winningLine: line,
        isDraw: false,
      };
    }
  }
  const isDraw = board.every((cell) => cell !== '');
  return { winner: null, winningLine: [], isDraw };
}

function scoreLine4x4(board: XOMark[], lines: number[][], aiMark: 'X' | 'O', humanMark: 'X' | 'O'): number {
  let total = 0;
  for (const line of lines) {
    let aiCount = 0;
    let humanCount = 0;
    for (const idx of line) {
      if (board[idx] === aiMark) aiCount++;
      else if (board[idx] === humanMark) humanCount++;
    }
    if (aiCount > 0 && humanCount > 0) continue;
    if (aiCount === 4) return 10000;
    if (humanCount === 4) return -10000;
    if (aiCount === 3) total += 95;
    else if (aiCount === 2) total += 16;
    else if (aiCount === 1) total += 2;
    if (humanCount === 3) total -= 110;
    else if (humanCount === 2) total -= 18;
    else if (humanCount === 1) total -= 2;
  }
  // Center 2x2 preference on 4x4
  const centers = [5, 6, 9, 10];
  for (const c of centers) {
    if (board[c] === aiMark) total += 5;
    else if (board[c] === humanMark) total -= 5;
  }
  return total;
}

export function pickBestXOMove(board: XOMark[], size: XOBoardSize, aiMark: 'X' | 'O'): number {
  const humanMark: 'X' | 'O' = aiMark === 'X' ? 'O' : 'X';
  const emptyIndices: number[] = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] === '') emptyIndices.push(i);
  }
  if (emptyIndices.length === 0) return -1;

  // Immediate win check
  for (const idx of emptyIndices) {
    const next = [...board];
    next[idx] = aiMark;
    if (evaluateXOBoard(next, size).winner === aiMark) return idx;
  }
  // Immediate block check
  for (const idx of emptyIndices) {
    const next = [...board];
    next[idx] = humanMark;
    if (evaluateXOBoard(next, size).winner === humanMark) return idx;
  }

  if (size === 3) {
    const minimax = (b: XOMark[], depth: number, isMax: boolean, alpha: number, beta: number): number => {
      const res = evaluateXOBoard(b, 3);
      if (res.winner === aiMark) return 100 - depth;
      if (res.winner === humanMark) return depth - 100;
      if (res.isDraw) return 0;

      if (isMax) {
        let best = -Infinity;
        for (let i = 0; i < 9; i++) {
          if (b[i] !== '') continue;
          b[i] = aiMark;
          best = Math.max(best, minimax(b, depth + 1, false, alpha, beta));
          b[i] = '';
          alpha = Math.max(alpha, best);
          if (beta <= alpha) break;
        }
        return best;
      } else {
        let best = Infinity;
        for (let i = 0; i < 9; i++) {
          if (b[i] !== '') continue;
          b[i] = humanMark;
          best = Math.min(best, minimax(b, depth + 1, true, alpha, beta));
          b[i] = '';
          beta = Math.min(beta, best);
          if (beta <= alpha) break;
        }
        return best;
      }
    };

    let bestScore = -Infinity;
    let bestMoves: number[] = [];
    const copy = [...board];
    for (const idx of emptyIndices) {
      copy[idx] = aiMark;
      const score = minimax(copy, 0, false, -Infinity, Infinity);
      copy[idx] = '';
      if (score > bestScore) {
        bestScore = score;
        bestMoves = [idx];
      } else if (score === bestScore) {
        bestMoves.push(idx);
      }
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  // 4x4 depth-limited alpha-beta
  const lines = getXOWinningLines(4);
  const maxDepth = emptyIndices.length > 11 ? 3 : emptyIndices.length > 7 ? 4 : 5;

  const alphaBeta4 = (b: XOMark[], depth: number, isMax: boolean, alpha: number, beta: number): number => {
    const res = evaluateXOBoard(b, 4);
    if (res.winner === aiMark) return 10000 - depth * 10;
    if (res.winner === humanMark) return -10000 + depth * 10;
    if (res.isDraw || depth >= maxDepth) return scoreLine4x4(b, lines, aiMark, humanMark);

    if (isMax) {
      let best = -Infinity;
      for (let i = 0; i < 16; i++) {
        if (b[i] !== '') continue;
        b[i] = aiMark;
        best = Math.max(best, alphaBeta4(b, depth + 1, false, alpha, beta));
        b[i] = '';
        alpha = Math.max(alpha, best);
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < 16; i++) {
        if (b[i] !== '') continue;
        b[i] = humanMark;
        best = Math.min(best, alphaBeta4(b, depth + 1, true, alpha, beta));
        b[i] = '';
        beta = Math.min(beta, best);
        if (beta <= alpha) break;
      }
      return best;
    }
  };

  let bestScore = -Infinity;
  let bestMoves: number[] = [];
  const copy = [...board];
  for (const idx of emptyIndices) {
    copy[idx] = aiMark;
    const score = alphaBeta4(copy, 1, false, -Infinity, Infinity);
    copy[idx] = '';
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

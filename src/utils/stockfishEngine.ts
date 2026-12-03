export interface StockfishPreset {
  id: 'beginner' | 'casual' | 'club' | 'master' | 'grandmaster';
  label: string;
  eloLabel: string;
  skillLevel: number; // 0-20
  depth: number;
  movetimeMs: number;
  limitElo: number | null;
}

export const STOCKFISH_PRESETS: StockfishPreset[] = [
  {
    id: 'beginner',
    label: 'Beginner',
    eloLabel: '~800',
    skillLevel: 1,
    depth: 4,
    movetimeMs: 220,
    limitElo: 1320,
  },
  {
    id: 'casual',
    label: 'Casual',
    eloLabel: '~1200',
    skillLevel: 5,
    depth: 7,
    movetimeMs: 400,
    limitElo: 1450,
  },
  {
    id: 'club',
    label: 'Club',
    eloLabel: '~1600',
    skillLevel: 10,
    depth: 10,
    movetimeMs: 650,
    limitElo: 1750,
  },
  {
    id: 'master',
    label: 'Master',
    eloLabel: '~2000',
    skillLevel: 15,
    depth: 13,
    movetimeMs: 950,
    limitElo: 2150,
  },
  {
    id: 'grandmaster',
    label: 'Grandmaster',
    eloLabel: 'Max',
    skillLevel: 20,
    depth: 16,
    movetimeMs: 1350,
    limitElo: null,
  },
];

export interface StockfishEval {
  type: 'cp' | 'mate';
  value: number; // Normalized to White's perspective (+ favors White, - favors Black)
}

export interface StockfishMoveResult {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
  raw: string;
}

export function getSearchParamsForSkill(skillLevel: number): {
  skill: number;
  depth: number;
  movetimeMs: number;
} {
  const clamped = Math.max(0, Math.min(20, Math.round(skillLevel)));
  if (clamped <= 2) return { skill: clamped, depth: 3 + clamped, movetimeMs: 220 };
  if (clamped <= 6) return { skill: clamped, depth: 6 + Math.floor((clamped - 2) / 2), movetimeMs: 380 };
  if (clamped <= 11) return { skill: clamped, depth: 9 + Math.floor((clamped - 6) / 2), movetimeMs: 620 };
  if (clamped <= 16) return { skill: clamped, depth: 12 + Math.floor((clamped - 11) / 2), movetimeMs: 920 };
  return { skill: clamped, depth: 15 + Math.floor((clamped - 16) / 2), movetimeMs: 1300 };
}

export function parseUciMove(raw: string): StockfishMoveResult | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '(none)' || trimmed.length < 4) return null;
  const from = trimmed.slice(0, 2);
  const to = trimmed.slice(2, 4);
  const promoChar = trimmed.length >= 5 ? trimmed[4].toLowerCase() : undefined;
  const promotion =
    promoChar === 'q' || promoChar === 'r' || promoChar === 'b' || promoChar === 'n'
      ? promoChar
      : undefined;
  return { from, to, promotion, raw: trimmed };
}

interface PendingSearch {
  id: number;
  sideToMove: 'w' | 'b';
  resolve: (move: StockfishMoveResult | null) => void;
  onEval?: (ev: StockfishEval) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

/**
 * Single-threaded Stockfish 19 Lite WASM engine wrapper running inside a browser Web Worker.
 * Requires no SharedArrayBuffer / COOP / COEP headers and never blocks the main UI thread.
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private isReady = false;
  private isDestroyed = false;
  private searchSeq = 0;
  private activeSearch: PendingSearch | null = null;
  private lastSkillApplied: number | null = null;

  public init(): Promise<void> {
    if (this.isDestroyed) {
      return Promise.reject(new Error('Stockfish engine has been destroyed.'));
    }
    if (this.isReady && this.worker) {
      return Promise.resolve();
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker('/stockfish/stockfish-19-lite-single.js');
        this.worker = worker;

        let uciConfirmed = false;
        const initTimeout = setTimeout(() => {
          if (!this.isReady) {
            this.readyPromise = null;
            reject(new Error('Stockfish WASM timed out during initialization.'));
          }
        }, 12000);

        worker.onerror = (ev) => {
          clearTimeout(initTimeout);
          if (!this.isReady) {
            this.readyPromise = null;
            reject(new Error(ev.message || 'Stockfish worker failed to load.'));
          }
          this.cancelActiveSearch();
        };

        worker.onmessage = (event: MessageEvent<unknown>) => {
          const line = typeof event.data === 'string' ? event.data.trim() : '';
          if (!line) return;

          if (!uciConfirmed && line === 'uciok') {
            uciConfirmed = true;
            worker.postMessage('isready');
            return;
          }

          if (!this.isReady && line === 'readyok') {
            clearTimeout(initTimeout);
            this.isReady = true;
            resolve();
            return;
          }

          this.handleEngineLine(line);
        };

        worker.postMessage('uci');
      } catch (err) {
        this.readyPromise = null;
        reject(err instanceof Error ? err : new Error('Failed to spawn Stockfish worker.'));
      }
    });

    return this.readyPromise;
  }

  private handleEngineLine(line: string) {
    const search = this.activeSearch;
    if (!search) return;

    if (line.startsWith('info ') && search.onEval) {
      const mateMatch = line.match(/\bscore mate (-?\d+)/);
      const cpMatch = line.match(/\bscore cp (-?\d+)/);
      const sign = search.sideToMove === 'w' ? 1 : -1;

      if (mateMatch) {
        const rawMate = parseInt(mateMatch[1], 10);
        if (!Number.isNaN(rawMate)) {
          search.onEval({ type: 'mate', value: rawMate * sign });
        }
      } else if (cpMatch) {
        const rawCp = parseInt(cpMatch[1], 10);
        if (!Number.isNaN(rawCp)) {
          search.onEval({ type: 'cp', value: rawCp * sign });
        }
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const parts = line.split(/\s+/);
      const bestRaw = parts[1] || '';
      clearTimeout(search.timeoutId);
      this.activeSearch = null;
      search.resolve(parseUciMove(bestRaw));
    }
  }

  public stop(): void {
    if (this.worker && this.isReady) {
      this.worker.postMessage('stop');
    }
    this.cancelActiveSearch();
  }

  private cancelActiveSearch(): void {
    if (this.activeSearch) {
      clearTimeout(this.activeSearch.timeoutId);
      const prev = this.activeSearch;
      this.activeSearch = null;
      prev.resolve(null);
    }
  }

  public async findBestMove(
    fen: string,
    skillLevel: number,
    onEval?: (ev: StockfishEval) => void
  ): Promise<StockfishMoveResult | null> {
    await this.init();
    if (!this.worker || this.isDestroyed) return null;

    // Cancel any previous in-flight search
    this.stop();

    const params = getSearchParamsForSkill(skillLevel);
    const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const seq = ++this.searchSeq;

    if (this.lastSkillApplied !== params.skill) {
      this.worker.postMessage(`setoption name Skill Level value ${params.skill}`);
      this.lastSkillApplied = params.skill;
    }

    return new Promise<StockfishMoveResult | null>((resolve) => {
      const timeoutId = setTimeout(() => {
        if (this.activeSearch?.id === seq) {
          this.worker?.postMessage('stop');
          this.activeSearch = null;
          resolve(null);
        }
      }, Math.max(4500, params.movetimeMs + 3500));

      this.activeSearch = {
        id: seq,
        sideToMove,
        resolve,
        onEval,
        timeoutId,
      };

      this.worker!.postMessage(`position fen ${fen}`);
      this.worker!.postMessage(`go depth ${params.depth} movetime ${params.movetimeMs}`);
    });
  }

  public async getHint(
    fen: string,
    onEval?: (ev: StockfishEval) => void
  ): Promise<StockfishMoveResult | null> {
    await this.init();
    if (!this.worker || this.isDestroyed) return null;

    this.stop();

    const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const seq = ++this.searchSeq;

    // Always use maximum skill for hints
    if (this.lastSkillApplied !== 20) {
      this.worker.postMessage('setoption name Skill Level value 20');
      this.lastSkillApplied = 20;
    }

    return new Promise<StockfishMoveResult | null>((resolve) => {
      const timeoutId = setTimeout(() => {
        if (this.activeSearch?.id === seq) {
          this.worker?.postMessage('stop');
          this.activeSearch = null;
          resolve(null);
        }
      }, 4500);

      this.activeSearch = {
        id: seq,
        sideToMove,
        resolve,
        onEval,
        timeoutId,
      };

      this.worker!.postMessage(`position fen ${fen}`);
      this.worker!.postMessage('go depth 12 movetime 650');
    });
  }

  public newGame(): void {
    this.stop();
    if (this.worker && this.isReady) {
      this.worker.postMessage('ucinewgame');
    }
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.cancelActiveSearch();
    if (this.worker) {
      try {
        this.worker.postMessage('quit');
        this.worker.terminate();
      } catch {
        // ignore termination errors
      }
      this.worker = null;
    }
    this.isReady = false;
    this.readyPromise = null;
  }
}

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Chess, Move, PieceSymbol, Square } from 'chess.js';
import { Chessboard, type Arrow } from 'react-chessboard';
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Bot,
  Wifi,
  RotateCcw,
  Lightbulb,
  ArrowUpDown,
  Flag,
  Play,
  Crown,
  Trophy,
  Undo2,
  Copy,
  Check,
  Link2,
  LogOut,
  Cpu,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DaylightOnlinePanel,
  useTabletopAuth,
  generateRoomCode,
} from './DaylightOnlinePanel';
import {
  StockfishEngine,
  STOCKFISH_PRESETS,
  type StockfishEval,
  type StockfishMoveResult,
} from '../utils/stockfishEngine';
import { gameAudio } from '../utils/gameAudio';

const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

type PlayMode = 'offline' | 'online';
type SideChoice = 'w' | 'b' | 'random';
type PromoPiece = 'q' | 'r' | 'b' | 'n';

interface MoveSnapshot {
  fen: string;
  sanHistory: string[];
  lastMove: { from: string; to: string } | null;
}

interface OnlineChessGameDoc {
  id?: string;
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  fen: string;
  turn: 'w' | 'b';
  winnerId?: string | null;
  draw?: boolean;
  lastMoveFrom?: string | null;
  lastMoveTo?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface PendingPromotion {
  from: string;
  to: string;
  color: 'w' | 'b';
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_GLYPHS: Record<'w' | 'b', Record<PieceSymbol, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const STARTING_COUNTS: Record<PieceSymbol, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
  k: 1,
};

function computeCapturedPieces(fen: string): {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  whiteAdvantage: number;
} {
  const c = new Chess(fen);
  const counts: Record<'w' | 'b', Record<PieceSymbol, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 },
  };
  for (const row of c.board()) {
    for (const cell of row) {
      if (cell) counts[cell.color][cell.type] += 1;
    }
  }

  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const sym of order) {
    const missingBlack = Math.max(0, STARTING_COUNTS[sym] - counts.b[sym]);
    const missingWhite = Math.max(0, STARTING_COUNTS[sym] - counts.w[sym]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(sym);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(sym);
    whiteMat += counts.w[sym] * PIECE_VALUES[sym];
    blackMat += counts.b[sym] * PIECE_VALUES[sym];
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteMat - blackMat,
  };
}

function getGameOverDetails(chessInstance: Chess): {
  over: boolean;
  winnerColor: 'w' | 'b' | null;
  reason: string;
} {
  if (!chessInstance.isGameOver()) {
    return { over: false, winnerColor: null, reason: '' };
  }
  if (chessInstance.isCheckmate()) {
    const winnerColor: 'w' | 'b' = chessInstance.turn() === 'w' ? 'b' : 'w';
    return { over: true, winnerColor, reason: 'Checkmate' };
  }
  if (chessInstance.isStalemate()) {
    return { over: true, winnerColor: null, reason: 'Stalemate' };
  }
  if (chessInstance.isThreefoldRepetition()) {
    return { over: true, winnerColor: null, reason: 'Threefold Repetition' };
  }
  if (chessInstance.isInsufficientMaterial()) {
    return { over: true, winnerColor: null, reason: 'Insufficient Material' };
  }
  return { over: true, winnerColor: null, reason: 'Draw' };
}

function formatEvalBar(ev: StockfishEval | null): {
  whitePercent: number;
  label: string;
  favorsWhite: boolean;
} {
  if (!ev) return { whitePercent: 50, label: '0.0', favorsWhite: true };
  if (ev.type === 'mate') {
    const favorsWhite = ev.value > 0;
    return {
      whitePercent: favorsWhite ? 97 : 3,
      label: `M${Math.abs(ev.value)}`,
      favorsWhite,
    };
  }
  const pawns = ev.value / 100;
  // Smooth logistic mapping for eval bar height
  const pct = Math.max(4, Math.min(96, 50 + 44 * Math.tanh(pawns / 3.5)));
  const sign = pawns > 0.05 ? '+' : '';
  return {
    whitePercent: pct,
    label: `${sign}${pawns.toFixed(1)}`,
    favorsWhite: pawns >= 0,
  };
}

function getPresetLabelForSkill(skill: number): string {
  const exact = STOCKFISH_PRESETS.find((p) => p.skillLevel === skill);
  if (exact) return `${exact.label} · ${exact.eloLabel}`;
  if (skill <= 3) return `Beginner · Skill ${skill}`;
  if (skill <= 7) return `Casual · Skill ${skill}`;
  if (skill <= 12) return `Club · Skill ${skill}`;
  if (skill <= 17) return `Master · Skill ${skill}`;
  return `Grandmaster · Skill ${skill}`;
}

function logFsError(err: unknown, op: OperationType, path: string | null) {
  try {
    handleFirestoreError(err, op, path);
  } catch {
    // structured log emitted
  }
}

export default function ChessGame({ initialJoinId }: { initialJoinId?: string | null }) {
  // --- Mode & Global Preferences ---
  const [playMode, setPlayMode] = useState<PlayMode>(() =>
    initialJoinId ? 'online' : 'offline'
  );
  const [soundEnabled, setSoundEnabled] = useState(true);

  // --- Offline Stockfish State ---
  const [offlineActive, setOfflineActive] = useState(false);
  const [sideChoice, setSideChoice] = useState<SideChoice>('w');
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [skillLevel, setSkillLevel] = useState<number>(10); // Club ~1600 default
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');

  const [fen, setFen] = useState<string>(INITIAL_FEN);
  const [sanHistory, setSanHistory] = useState<string[]>([]);
  const [snapshots, setSnapshots] = useState<MoveSnapshot[]>([
    { fen: INITIAL_FEN, sanHistory: [], lastMove: null },
  ]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [offlineResult, setOfflineResult] = useState<{
    winnerColor: 'w' | 'b' | null;
    reason: string;
  } | null>(null);

  // Selection, promotion, hints & Stockfish status
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [hintMove, setHintMove] = useState<StockfishMoveResult | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [evaluation, setEvaluation] = useState<StockfishEval | null>(null);

  const engineRef = useRef<StockfishEngine | null>(null);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  // --- Online 2-Player State ---
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineGame, setOnlineGame] = useState<OnlineChessGameDoc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [onlineSanLog, setOnlineSanLog] = useState<string[]>([]);
  const autoJoinedRef = useRef(false);

  // Initialize Stockfish Worker when offline mode is active
  useEffect(() => {
    if (playMode !== 'offline') return;
    const engine = new StockfishEngine();
    engineRef.current = engine;
    setEngineError(null);

    engine
      .init()
      .then(() => {
        setEngineReady(true);
      })
      .catch((err) => {
        setEngineReady(false);
        setEngineError(
          err instanceof Error ? err.message : 'Stockfish WASM could not initialize.'
        );
      });

    return () => {
      engine.destroy();
      engineRef.current = null;
      setEngineReady(false);
    };
  }, [playMode]);

  // Auto-scroll move history to latest move
  useEffect(() => {
    if (moveListRef.current) {
      moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
    }
  }, [sanHistory.length, onlineSanLog.length]);

  // Subscribe to active Online Chess room
  useEffect(() => {
    if (playMode !== 'online' || !roomId || !user) {
      setOnlineGame(null);
      return;
    }
    const path = `chess_games/${roomId}`;
    const unsub = onSnapshot(
      doc(db, 'chess_games', roomId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as OnlineChessGameDoc;
          setOnlineGame({ id: snap.id, ...data });
          setFen(data.fen);
          setLastMove(
            data.lastMoveFrom && data.lastMoveTo
              ? { from: data.lastMoveFrom, to: data.lastMoveTo }
              : null
          );
          setSelectedSquare(null);
          setPendingPromotion(null);
        } else {
          setOnlineError('Room no longer exists.');
          setOnlineGame(null);
          setRoomId(null);
        }
      },
      (err) => {
        logFsError(err, OperationType.GET, path);
        setOnlineError('Unable to sync match. Please rejoin.');
      }
    );
    return () => unsub();
  }, [playMode, roomId, user]);

  // Auto-join online chess room if initialJoinId provided
  useEffect(() => {
    if (
      playMode === 'online' &&
      initialJoinId &&
      !roomId &&
      !autoJoinedRef.current
    ) {
      autoJoinedRef.current = true;
      void handleJoinOnlineRoom(initialJoinId, alias || 'Player 2');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playMode, initialJoinId, roomId]);

  // Sync orientation automatically when joining an online room
  useEffect(() => {
    if (playMode === 'online' && onlineGame && user) {
      const myCol = onlineGame.playerIds[0] === user.uid ? 'white' : 'black';
      setOrientation(myCol);
    }
  }, [playMode, onlineGame?.id, onlineGame?.playerIds, user]);

  const activeChess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const playMoveSound = useCallback(
    (move: Move, nextChess: Chess) => {
      if (!soundEnabled) return;
      if (nextChess.isCheckmate()) {
        gameAudio.win();
      } else if (nextChess.inCheck()) {
        gameAudio.check();
      } else if (move.captured) {
        gameAudio.capture();
      } else {
        gameAudio.move();
      }
    },
    [soundEnabled]
  );

  // --- Offline Stockfish Match Controls ---
  const startOfflineMatch = useCallback(() => {
    const resolvedSide: 'w' | 'b' =
      sideChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;

    engineRef.current?.newGame();
    setPlayerColor(resolvedSide);
    setOrientation(resolvedSide === 'w' ? 'white' : 'black');
    setFen(INITIAL_FEN);
    setSanHistory([]);
    setSnapshots([{ fen: INITIAL_FEN, sanHistory: [], lastMove: null }]);
    setLastMove(null);
    setOfflineResult(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHintMove(null);
    setHintLoading(false);
    setAiThinking(false);
    setEvaluation({ type: 'cp', value: 0 });
    setOfflineActive(true);
    if (soundEnabled) gameAudio.click();
  }, [sideChoice, soundEnabled]);

  const commitOfflineMove = useCallback(
    (from: string, to: string, promotion: PromoPiece = 'q'): boolean => {
      if (offlineResult) return false;
      const next = new Chess(fen);
      try {
        const move = next.move({ from, to, promotion });
        if (!move) return false;

        const nextFen = next.fen();
        const nextSan = [...sanHistory, move.san];
        const nextLastMove = { from: move.from, to: move.to };

        setFen(nextFen);
        setSanHistory(nextSan);
        setLastMove(nextLastMove);
        setSnapshots((prev) => [
          ...prev,
          { fen: nextFen, sanHistory: nextSan, lastMove: nextLastMove },
        ]);
        setSelectedSquare(null);
        setPendingPromotion(null);
        setHintMove(null);
        playMoveSound(move, next);

        const overCheck = getGameOverDetails(next);
        if (overCheck.over) {
          setOfflineResult({
            winnerColor: overCheck.winnerColor,
            reason: overCheck.reason,
          });
        }
        return true;
      } catch {
        return false;
      }
    },
    [fen, offlineResult, sanHistory, playMoveSound]
  );

  // Trigger Stockfish automatically whenever it is AI's turn in offline mode
  useEffect(() => {
    if (playMode !== 'offline' || !offlineActive || offlineResult) return;
    const currentTurn = activeChess.turn();
    const aiColor: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
    if (currentTurn !== aiColor || activeChess.isGameOver()) return;

    let cancelled = false;
    setAiThinking(true);
    setHintMove(null);

    const startedAt = Date.now();

    const runSearch = async () => {
      let chosen: StockfishMoveResult | null = null;
      const engine = engineRef.current;

      if (engine && !engineError) {
        try {
          chosen = await engine.findBestMove(fen, skillLevel, (ev) => {
            if (!cancelled) setEvaluation(ev);
          });
        } catch {
          chosen = null;
        }
      }

      if (cancelled) return;

      // Natural pacing minimum 340ms so opponent moves don't teleport instantaneously
      const elapsed = Date.now() - startedAt;
      if (elapsed < 340) {
        await new Promise((r) => setTimeout(r, 340 - elapsed));
      }
      if (cancelled) return;

      const boardCopy = new Chess(fen);
      let applied: Move | null = null;

      if (chosen) {
        try {
          applied = boardCopy.move({
            from: chosen.from,
            to: chosen.to,
            promotion: chosen.promotion ?? 'q',
          });
        } catch {
          applied = null;
        }
      }

      // Safe fallback to a legal move if worker was interrupted or unavailable
      if (!applied) {
        const legal = boardCopy.moves({ verbose: true });
        if (legal.length > 0) {
          const fallback = legal[Math.floor(Math.random() * legal.length)];
          applied = boardCopy.move(fallback);
        }
      }

      if (applied && !cancelled) {
        const nextFen = boardCopy.fen();
        const nextSan = [...sanHistory, applied.san];
        const nextLastMove = { from: applied.from, to: applied.to };

        setFen(nextFen);
        setSanHistory(nextSan);
        setLastMove(nextLastMove);
        setSnapshots((prev) => [
          ...prev,
          { fen: nextFen, sanHistory: nextSan, lastMove: nextLastMove },
        ]);
        playMoveSound(applied, boardCopy);

        const overCheck = getGameOverDetails(boardCopy);
        if (overCheck.over) {
          setOfflineResult({
            winnerColor: overCheck.winnerColor,
            reason: overCheck.reason,
          });
        }
      }

      if (!cancelled) setAiThinking(false);
    };

    void runSearch();

    return () => {
      cancelled = true;
      engineRef.current?.stop();
      setAiThinking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playMode, offlineActive, fen, playerColor, offlineResult, engineError]);

  const handleUndo = () => {
    if (playMode !== 'offline' || !offlineActive) return;
    engineRef.current?.stop();
    setAiThinking(false);
    setHintMove(null);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setOfflineResult(null);

    if (snapshots.length <= 1) return;

    // Pop back to the most recent snapshot where it is the human player's turn
    let targetIdx = snapshots.length - 2;
    while (targetIdx > 0) {
      const snapChess = new Chess(snapshots[targetIdx].fen);
      if (snapChess.turn() === playerColor) break;
      targetIdx -= 1;
    }

    // If player plays Black and we're back at initial position (White's turn), keep index 0 so Stockfish opens again
    const targetSnap = snapshots[targetIdx];
    setSnapshots(snapshots.slice(0, targetIdx + 1));
    setFen(targetSnap.fen);
    setSanHistory(targetSnap.sanHistory);
    setLastMove(targetSnap.lastMove);
    if (soundEnabled) gameAudio.click();
  };

  const handleRequestHint = async () => {
    if (
      playMode !== 'offline' ||
      !offlineActive ||
      offlineResult ||
      aiThinking ||
      hintLoading ||
      activeChess.turn() !== playerColor
    ) {
      return;
    }

    setHintLoading(true);
    setHintMove(null);
    try {
      const engine = engineRef.current;
      let suggested: StockfishMoveResult | null = null;
      if (engine && !engineError) {
        suggested = await engine.getHint(fen, (ev) => setEvaluation(ev));
      }
      if (!suggested) {
        const legal = activeChess.moves({ verbose: true });
        if (legal.length > 0) {
          const pick = legal[0];
          suggested = {
            from: pick.from,
            to: pick.to,
            promotion: pick.promotion as PromoPiece | undefined,
            raw: `${pick.from}${pick.to}`,
          };
        }
      }
      setHintMove(suggested);
      if (suggested && soundEnabled) gameAudio.click();
    } finally {
      setHintLoading(false);
    }
  };

  const handleOfflineResign = () => {
    if (!offlineActive || offlineResult) return;
    engineRef.current?.stop();
    setAiThinking(false);
    setHintMove(null);
    setOfflineResult({
      winnerColor: playerColor === 'w' ? 'b' : 'w',
      reason: 'Resignation',
    });
    if (soundEnabled) gameAudio.error();
  };

  // --- Online 2-Player Handlers ---
  const handleCreateOnlineRoom = async (desiredAlias: string) => {
    if (onlineBusy) return;
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const authInfo = await ensureSignedIn(desiredAlias);
      let code = '';
      for (let i = 0; i < 10; i++) {
        const candidate = generateRoomCode();
        const snap = await getDoc(doc(db, 'chess_games', candidate));
        if (!snap.exists()) {
          code = candidate;
          break;
        }
      }
      if (!code) {
        setOnlineError('Could not generate room code. Try again.');
        return;
      }

      const payload: OnlineChessGameDoc = {
        status: 'waiting',
        hostId: authInfo.uid,
        playerIds: [authInfo.uid],
        playerNames: { [authInfo.uid]: authInfo.name },
        fen: INITIAL_FEN,
        turn: 'w',
        winnerId: null,
        draw: false,
        lastMoveFrom: null,
        lastMoveTo: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const path = `chess_games/${code}`;
      try {
        await setDoc(doc(db, 'chess_games', code), payload);
        setOnlineSanLog([]);
        setRoomId(code);
      } catch (err) {
        logFsError(err, OperationType.CREATE, path);
        setOnlineError('Could not create room.');
      }
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinOnlineRoom = async (rawCode: string, desiredAlias: string) => {
    const code = rawCode.trim().replace(/\D/g, '').slice(0, 6);
    if (!code || onlineBusy) return;
    setOnlineBusy(true);
    setOnlineError(null);

    try {
      const authInfo = await ensureSignedIn(desiredAlias);
      const path = `chess_games/${code}`;
      const ref = doc(db, 'chess_games', code);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        setOnlineError('Room not found. Check the 6-digit code.');
        return;
      }
      const data = snap.data() as OnlineChessGameDoc;
      if (data.playerIds.includes(authInfo.uid)) {
        setRoomId(code);
        return;
      }
      if (data.status !== 'waiting' || data.playerIds.length >= 2) {
        setOnlineError('Room is full or already playing.');
        return;
      }
      try {
        await updateDoc(ref, {
          playerIds: [...data.playerIds, authInfo.uid],
          playerNames: { ...data.playerNames, [authInfo.uid]: authInfo.name },
          status: 'playing',
          updatedAt: serverTimestamp(),
        });
        setOnlineSanLog([]);
        setRoomId(code);
      } catch (err) {
        logFsError(err, OperationType.UPDATE, path);
        setOnlineError('Could not join room.');
      }
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not join room.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const commitOnlineMove = useCallback(
    async (from: string, to: string, promotion: PromoPiece = 'q'): Promise<boolean> => {
      if (!onlineGame || !roomId || !user || onlineGame.status !== 'playing') return false;
      const myCol: 'w' | 'b' = onlineGame.playerIds[0] === user.uid ? 'w' : 'b';
      if (onlineGame.turn !== myCol) return false;

      const next = new Chess(onlineGame.fen);
      let move: Move | null = null;
      try {
        move = next.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!move) return false;

      setFen(next.fen());
      setLastMove({ from: move.from, to: move.to });
      setOnlineSanLog((prev) => [...prev, move!.san]);
      setSelectedSquare(null);
      setPendingPromotion(null);
      playMoveSound(move, next);

      const overCheck = getGameOverDetails(next);
      const updates: Record<string, unknown> = {
        fen: next.fen(),
        turn: next.turn(),
        lastMoveFrom: move.from,
        lastMoveTo: move.to,
        updatedAt: serverTimestamp(),
      };
      if (overCheck.over) {
        updates.status = 'finished';
        if (overCheck.winnerColor === null) {
          updates.draw = true;
          updates.winnerId = null;
        } else {
          updates.draw = false;
          updates.winnerId =
            overCheck.winnerColor === 'w'
              ? onlineGame.playerIds[0]
              : onlineGame.playerIds[1] || null;
        }
      }

      const path = `chess_games/${roomId}`;
      try {
        await updateDoc(doc(db, 'chess_games', roomId), updates);
        return true;
      } catch (err) {
        logFsError(err, OperationType.UPDATE, path);
        setOnlineError('Failed to sync move.');
        return false;
      }
    },
    [onlineGame, roomId, user, playMoveSound]
  );

  const handleOnlineResign = async () => {
    if (!onlineGame || !roomId || !user || onlineGame.status !== 'playing') return;
    const oppId = onlineGame.playerIds.find((id) => id !== user.uid) || null;
    const path = `chess_games/${roomId}`;
    try {
      await updateDoc(doc(db, 'chess_games', roomId), {
        status: 'finished',
        draw: false,
        winnerId: oppId,
        updatedAt: serverTimestamp(),
      });
      if (soundEnabled) gameAudio.error();
    } catch (err) {
      logFsError(err, OperationType.UPDATE, path);
    }
  };

  const handleOnlineRematch = async () => {
    if (!onlineGame || !roomId || !user || onlineGame.playerIds.length < 2) return;
    const path = `chess_games/${roomId}`;
    try {
      await updateDoc(doc(db, 'chess_games', roomId), {
        status: 'playing',
        fen: INITIAL_FEN,
        turn: 'w',
        winnerId: null,
        draw: false,
        lastMoveFrom: null,
        lastMoveTo: null,
        updatedAt: serverTimestamp(),
      });
      setOnlineSanLog([]);
      if (soundEnabled) gameAudio.click();
    } catch (err) {
      logFsError(err, OperationType.UPDATE, path);
    }
  };

  // --- Shared Board Interaction Helpers ---
  const activeHumanColor: 'w' | 'b' | null = useMemo(() => {
    if (playMode === 'offline') {
      return offlineActive && !offlineResult ? playerColor : null;
    }
    if (!onlineGame || !user || onlineGame.status !== 'playing') return null;
    return onlineGame.playerIds[0] === user.uid ? 'w' : 'b';
  }, [playMode, offlineActive, offlineResult, playerColor, onlineGame, user]);

  const canHumanInteract = useMemo(() => {
    if (!activeHumanColor) return false;
    if (playMode === 'offline' && aiThinking) return false;
    return activeChess.turn() === activeHumanColor && !activeChess.isGameOver();
  }, [activeHumanColor, playMode, aiThinking, activeChess]);

  const isPromotionMove = useCallback(
    (from: string, to: string): boolean => {
      const piece = activeChess.get(from as Square);
      if (!piece || piece.type !== 'p') return false;
      const targetRank = to[1];
      return (piece.color === 'w' && targetRank === '8') || (piece.color === 'b' && targetRank === '1');
    },
    [activeChess]
  );

  const attemptHumanMove = useCallback(
    (from: string, to: string): boolean => {
      if (!canHumanInteract || !activeHumanColor) return false;
      const legalMoves = activeChess.moves({ square: from as Square, verbose: true });
      const matching = legalMoves.find((m) => m.to === to);
      if (!matching) return false;

      if (isPromotionMove(from, to)) {
        setPendingPromotion({ from, to, color: activeHumanColor });
        setSelectedSquare(null);
        return true;
      }

      if (playMode === 'offline') {
        return commitOfflineMove(from, to, 'q');
      } else {
        void commitOnlineMove(from, to, 'q');
        return true;
      }
    },
    [
      canHumanInteract,
      activeHumanColor,
      activeChess,
      isPromotionMove,
      playMode,
      commitOfflineMove,
      commitOnlineMove,
    ]
  );

  const handleConfirmPromotion = (piece: PromoPiece) => {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    setPendingPromotion(null);
    if (playMode === 'offline') {
      commitOfflineMove(from, to, piece);
    } else {
      void commitOnlineMove(from, to, piece);
    }
  };

  const handlePieceDrop = useCallback(
    (sourceSquare: string, targetSquare: string | null): boolean => {
      if (!targetSquare || sourceSquare === targetSquare) return false;
      return attemptHumanMove(sourceSquare, targetSquare);
    },
    [attemptHumanMove]
  );

  const handleSquareClick = useCallback(
    (square: string) => {
      if (!canHumanInteract || !activeHumanColor) return;

      if (selectedSquare) {
        if (selectedSquare === square) {
          setSelectedSquare(null);
          return;
        }
        const moved = attemptHumanMove(selectedSquare, square);
        if (moved) return;
      }

      const piece = activeChess.get(square as Square);
      if (piece && piece.color === activeHumanColor) {
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [canHumanInteract, activeHumanColor, selectedSquare, attemptHumanMove, activeChess]
  );

  // --- Computed Square Highlights & Hint Arrows ---
  const computedSquareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};

    // Last move highlight
    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: 'rgba(234, 179, 8, 0.28)' };
      styles[lastMove.to] = { backgroundColor: 'rgba(234, 179, 8, 0.42)' };
    }

    // Hint square highlight
    if (hintMove) {
      styles[hintMove.from] = {
        ...styles[hintMove.from],
        backgroundColor: 'rgba(56, 189, 248, 0.35)',
        boxShadow: 'inset 0 0 0 2px rgba(56, 189, 248, 0.85)',
      };
      styles[hintMove.to] = {
        ...styles[hintMove.to],
        backgroundColor: 'rgba(56, 189, 248, 0.45)',
        boxShadow: 'inset 0 0 0 2px rgba(56, 189, 248, 0.95)',
      };
    }

    // King in check highlight
    if (activeChess.inCheck()) {
      const turnColor = activeChess.turn();
      for (const row of activeChess.board()) {
        for (const cell of row) {
          if (cell && cell.type === 'k' && cell.color === turnColor) {
            styles[cell.square] = {
              background:
                'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(239,68,68,0.45) 60%, transparent 100%)',
            };
          }
        }
      }
    }

    // Selected square & legal move indicators
    if (selectedSquare && canHumanInteract) {
      styles[selectedSquare] = {
        ...styles[selectedSquare],
        backgroundColor: 'rgba(245, 158, 11, 0.48)',
      };
      const moves = activeChess.moves({
        square: selectedSquare as Square,
        verbose: true,
      });
      for (const m of moves) {
        const targetPiece = activeChess.get(m.to as Square);
        styles[m.to] = {
          ...styles[m.to],
          background: targetPiece
            ? 'radial-gradient(circle, transparent 58%, rgba(15, 23, 42, 0.55) 60%, rgba(15, 23, 42, 0.55) 75%, transparent 78%)'
            : 'radial-gradient(circle, rgba(15, 23, 42, 0.48) 22%, transparent 25%)',
        };
      }
    }

    return styles;
  }, [lastMove, hintMove, activeChess, selectedSquare, canHumanInteract]);

  const boardArrows: Arrow[] = useMemo(() => {
    if (!hintMove) return [];
    return [
      {
        startSquare: hintMove.from,
        endSquare: hintMove.to,
        color: 'rgba(56, 189, 248, 0.88)',
      },
    ];
  }, [hintMove]);

  const captured = useMemo(() => computeCapturedPieces(fen), [fen]);
  const evalDisplay = useMemo(() => formatEvalBar(evaluation), [evaluation]);

  // Pair move history into [moveNumber, whiteSan, blackSan?]
  const pairedMoves = useMemo(() => {
    const list = playMode === 'offline' ? sanHistory : onlineSanLog;
    const rows: Array<{ num: number; w: string; b?: string }> = [];
    for (let i = 0; i < list.length; i += 2) {
      rows.push({ num: i / 2 + 1, w: list[i], b: list[i + 1] });
    }
    return rows;
  }, [playMode, sanHistory, onlineSanLog]);

  // Check if we are in the setup hub vs active board
  const inBoardView =
    (playMode === 'offline' && offlineActive) ||
    (playMode === 'online' && Boolean(roomId && onlineGame));

  const copyRoomValue = (kind: 'code' | 'link') => {
    if (!roomId) return;
    const text =
      kind === 'code'
        ? roomId
        : `${window.location.origin}${window.location.pathname}?game=chess&join=${roomId}`;
    navigator.clipboard.writeText(text).then(() => {
      if (kind === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    });
  };

  // ================= SETUP HUB (OFFLINE STOCKFISH / ONLINE 2P) =================
  if (!inBoardView) {
    return (
      <div className="w-full h-full bg-[#0a0a0c] text-white overflow-y-auto select-none">
        <div className="w-full max-w-xl mx-auto px-4 pt-16 pb-12 flex flex-col gap-6">
          {/* Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-400">
              <Crown size={24} />
            </div>
            <h1 className="text-3xl sm:text-4xl font-light tracking-[0.3em] text-white">
              CHESS
            </h1>
            <p className="text-xs text-slate-400 tracking-wide">
              Stockfish WASM Engine · Offline AI &amp; Online 2-Player
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5 bg-[#13161d] p-1.5 rounded-2xl border border-white/10">
            <button
              type="button"
              onClick={() => setPlayMode('offline')}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer ${
                playMode === 'offline'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Bot size={15} />
              <span>vs. Stockfish AI</span>
            </button>
            <button
              type="button"
              onClick={() => setPlayMode('online')}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer ${
                playMode === 'online'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wifi size={15} />
              <span>Online 2-Player</span>
            </button>
          </div>

          {playMode === 'offline' ? (
            <div className="flex flex-col gap-5">
              {/* Side Picker */}
              <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Choose Your Side
                  </span>
                  <span className="text-xs text-slate-500">White moves first</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'w', label: 'White', icon: '♔' },
                      { id: 'random', label: 'Random', icon: '⇄' },
                      { id: 'b', label: 'Black', icon: '♚' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSideChoice(opt.id)}
                      className={`py-3.5 px-3 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1 ${
                        sideChoice === opt.id
                          ? 'bg-amber-400/15 border-amber-400 text-white'
                          : 'bg-[#0c0e13] border-white/10 text-slate-400 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <span className="text-2xl leading-none">{opt.icon}</span>
                      <span className="text-xs font-semibold tracking-wide">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Difficulty Presets + Fine Skill Slider */}
              <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Stockfish Difficulty
                  </span>
                  <span className="text-xs font-mono tabular-nums text-amber-300">
                    {getPresetLabelForSkill(skillLevel)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {STOCKFISH_PRESETS.map((preset) => {
                    const active = skillLevel === preset.skillLevel;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSkillLevel(preset.skillLevel)}
                        className={`py-2.5 px-2 rounded-xl border text-center transition-all cursor-pointer ${
                          active
                            ? 'bg-amber-400 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-[#0c0e13] border-white/10 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <div className="text-xs leading-tight">{preset.label}</div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                            active ? 'text-slate-900/75' : 'text-slate-500'
                          }`}
                        >
                          {preset.eloLabel}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Fine-grained Skill Level Slider */}
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Fine-Tune Skill Level</span>
                    <span className="font-mono tabular-nums text-white">
                      {skillLevel} / 20
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={skillLevel}
                    onChange={(e) => setSkillLevel(Number(e.target.value))}
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>

                {/* Engine readiness */}
                <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                  <span className="flex items-center gap-1.5">
                    <Cpu size={13} className="text-amber-400" />
                    <span>Stockfish 19 Lite WASM</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {engineError
                      ? 'Fallback mode'
                      : engineReady
                        ? 'Ready'
                        : 'Loading engine...'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={startOfflineMatch}
                className="w-full py-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs tracking-[0.22em] uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/15"
              >
                <Play size={16} /> Start Match
              </button>
            </div>
          ) : (
            <DaylightOnlinePanel
              accentBgClass="bg-amber-400 text-slate-950"
              accentHoverClass="hover:bg-amber-300"
              alias={alias}
              onAliasChange={setAlias}
              initialJoinCode={initialJoinId}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateOnlineRoom}
              onJoinRoom={handleJoinOnlineRoom}
              createLabel="Create Chess Room"
            />
          )}
        </div>
      </div>
    );
  }

  // ================= ACTIVE CHESS BOARD VIEW =================
  const isOffline = playMode === 'offline';
  const myCol: 'w' | 'b' = isOffline
    ? playerColor
    : onlineGame && user && onlineGame.playerIds[0] === user.uid
      ? 'w'
      : 'b';

  const topColor: 'w' | 'b' = orientation === 'white' ? 'b' : 'w';
  const bottomColor: 'w' | 'b' = orientation === 'white' ? 'w' : 'b';

  const getPlayerLabel = (col: 'w' | 'b'): string => {
    if (isOffline) {
      return col === playerColor
        ? 'You'
        : `Stockfish (${getPresetLabelForSkill(skillLevel)})`;
    }
    if (!onlineGame) return col === 'w' ? 'White' : 'Black';
    const uid = col === 'w' ? onlineGame.playerIds[0] : onlineGame.playerIds[1];
    if (!uid) return 'Waiting for opponent...';
    return onlineGame.playerNames[uid] || (col === 'w' ? 'White' : 'Black');
  };

  const renderCapturedRow = (col: 'w' | 'b') => {
    const pieces = col === 'w' ? captured.capturedByWhite : captured.capturedByBlack;
    const oppColor: 'w' | 'b' = col === 'w' ? 'b' : 'w';
    const adv =
      col === 'w'
        ? captured.whiteAdvantage > 0
          ? `+${captured.whiteAdvantage}`
          : ''
        : captured.whiteAdvantage < 0
          ? `+${Math.abs(captured.whiteAdvantage)}`
          : '';
    return (
      <div className="flex items-center gap-1 min-h-[18px] text-xs text-slate-300">
        <span className="tracking-tight leading-none">
          {pieces.map((p, idx) => (
            <span key={`${p}-${idx}`}>{PIECE_GLYPHS[oppColor][p]}</span>
          ))}
        </span>
        {adv && (
          <span className="text-[11px] font-mono tabular-nums text-amber-300 ml-1">
            {adv}
          </span>
        )}
      </div>
    );
  };

  const isGameOver = isOffline
    ? Boolean(offlineResult)
    : onlineGame?.status === 'finished';

  const statusText = (() => {
    if (!isOffline && onlineGame?.status === 'waiting') {
      return 'Waiting for opponent to join room...';
    }
    if (isOffline && offlineResult) {
      if (offlineResult.winnerColor === null) return `Draw · ${offlineResult.reason}`;
      return offlineResult.winnerColor === playerColor
        ? `You Win · ${offlineResult.reason}`
        : `Stockfish Wins · ${offlineResult.reason}`;
    }
    if (!isOffline && onlineGame?.status === 'finished') {
      if (onlineGame.draw) return 'Draw · Game Over';
      return onlineGame.winnerId === user?.uid ? 'Victory' : 'Defeat';
    }
    if (isOffline && aiThinking) return 'Stockfish is thinking...';
    const turnLabel = activeChess.turn() === 'w' ? 'White' : 'Black';
    const checkSuffix = activeChess.inCheck() ? ' · Check!' : '';
    return `${turnLabel} to move${checkSuffix}`;
  })();

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-white overflow-y-auto select-none">
      <div className="w-full max-w-5xl mx-auto px-4 pt-14 pb-8 flex flex-col gap-4">
        {/* Top Compact Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3 pr-16">
          <div className="flex items-center gap-3 min-w-0">
            <Crown size={18} className="text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold tracking-wider">
                <span>CHESS</span>
                <span className="text-slate-600">·</span>
                <span className="text-xs font-normal text-slate-400 truncate">
                  {isOffline
                    ? `Stockfish Skill ${skillLevel}/20`
                    : `Online Room ${roomId}`}
                </span>
              </div>
              <div className="text-xs text-amber-300/90 mt-0.5">{statusText}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-2 rounded-lg bg-[#13161d] border border-white/10 text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer"
              title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              aria-label="Toggle sound"
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <button
              type="button"
              onClick={() =>
                setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
              }
              className="px-3 py-2 rounded-lg bg-[#13161d] border border-white/10 text-xs text-slate-300 hover:text-white hover:border-white/25 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpDown size={13} /> Flip
            </button>
            <button
              type="button"
              onClick={() => {
                engineRef.current?.stop();
                setOfflineActive(false);
                setRoomId(null);
                setOnlineGame(null);
                setSelectedSquare(null);
                setHintMove(null);
                setPendingPromotion(null);
              }}
              className="px-3 py-2 rounded-lg bg-[#13161d] border border-white/10 text-xs text-slate-300 hover:text-white hover:border-white/25 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut size={13} /> Setup
            </button>
          </div>
        </div>

        {/* Online Waiting Banner */}
        {!isOffline && onlineGame?.status === 'waiting' && roomId && (
          <div className="bg-[#13161d] border border-amber-400/30 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">
                Share this room code or invite link with your opponent
              </div>
              <div className="font-mono text-2xl font-bold tracking-[0.25em] text-amber-300 mt-0.5 tabular-nums">
                {roomId}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyRoomValue('code')}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCode ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={() => copyRoomValue('link')}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <Check size={14} /> : <Link2 size={14} />}
                {copiedLink ? 'Link Copied' : 'Invite Link'}
              </button>
            </div>
          </div>
        )}

        {/* Main 2-Column Arena */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
          {/* Left: Eval Bar + Board + Player Strips */}
          <div className="flex flex-col items-center gap-2.5 w-full">
            {/* Top Player Strip */}
            <div className="w-full max-w-[548px] flex items-center justify-between bg-[#13161d] border border-white/10 rounded-xl px-4 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-lg leading-none">
                  {topColor === 'w' ? '♔' : '♚'}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {getPlayerLabel(topColor)}
                  </div>
                  {renderCapturedRow(topColor)}
                </div>
              </div>
              <div className="text-[11px] font-mono text-slate-400 shrink-0">
                {activeChess.turn() === topColor && !isGameOver ? 'Active Turn' : 'Waiting'}
              </div>
            </div>

            {/* Eval Bar + Chessboard Container */}
            <div className="w-full max-w-[548px] flex items-stretch gap-2.5">
              {isOffline && (
                <div
                  className="w-6 rounded-lg overflow-hidden border border-white/15 bg-[#1e293b] flex flex-col justify-end relative shrink-0"
                  title={`Engine Evaluation: ${evalDisplay.label}`}
                >
                  <div
                    className="w-full bg-slate-100 transition-all duration-300"
                    style={{
                      height: `${
                        orientation === 'white'
                          ? evalDisplay.whitePercent
                          : 100 - evalDisplay.whitePercent
                      }%`,
                    }}
                  />
                  <span
                    className={`absolute left-1/2 -translate-x-1/2 text-[9px] font-mono font-bold tabular-nums leading-none ${
                      (orientation === 'white' ? evalDisplay.favorsWhite : !evalDisplay.favorsWhite)
                        ? 'bottom-1.5 text-slate-900'
                        : 'top-1.5 text-slate-100'
                    }`}
                  >
                    {evalDisplay.label}
                  </span>
                </div>
              )}

              {/* Board Frame */}
              <div className="flex-1 aspect-square relative rounded-xl overflow-hidden border border-white/15 shadow-2xl">
                <Chessboard
                  options={{
                    id: 'arcadia-chessboard',
                    position: fen,
                    boardOrientation: orientation,
                    allowDragging: canHumanInteract,
                    canDragPiece: ({ piece }) =>
                      canHumanInteract && piece.pieceType[0] === activeHumanColor,
                    onPieceDrop: ({ sourceSquare, targetSquare }) =>
                      handlePieceDrop(sourceSquare, targetSquare),
                    onSquareClick: ({ square }) => handleSquareClick(square),
                    squareStyles: computedSquareStyles,
                    arrows: boardArrows,
                    darkSquareStyle: { backgroundColor: '#334155' },
                    lightSquareStyle: { backgroundColor: '#cbd5e1' },
                    animationDurationInMs: 220,
                    showNotation: true,
                  }}
                />

                {/* Pawn Promotion Picker Overlay */}
                {pendingPromotion && (
                  <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-[#13161d] border border-white/20 rounded-2xl p-5 w-full max-w-xs text-center space-y-4 shadow-2xl">
                      <div className="text-xs font-semibold uppercase tracking-widest text-amber-300">
                        Promote Pawn
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {(['q', 'r', 'b', 'n'] as PromoPiece[]).map((sym) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => handleConfirmPromotion(sym)}
                            className="py-3 rounded-xl bg-white/5 hover:bg-amber-400 hover:text-slate-950 border border-white/15 transition-colors flex flex-col items-center gap-1 cursor-pointer"
                          >
                            <span className="text-3xl leading-none">
                              {PIECE_GLYPHS[pendingPromotion.color][sym]}
                            </span>
                            <span className="text-[10px] font-semibold uppercase">
                              {sym === 'q'
                                ? 'Queen'
                                : sym === 'r'
                                  ? 'Rook'
                                  : sym === 'b'
                                    ? 'Bishop'
                                    : 'Knight'}
                            </span>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingPromotion(null)}
                        className="text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Game Over Overlay */}
                {isGameOver && (
                  <div className="absolute inset-0 z-20 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-[#13161d] border border-white/20 rounded-2xl p-6 max-w-xs w-full text-center space-y-4 shadow-2xl">
                      <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-400/35 text-amber-400">
                        <Trophy size={24} />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-xl font-semibold tracking-wider text-white">
                          {statusText}
                        </h3>
                        <p className="text-xs text-slate-400">
                          {isOffline
                            ? `Played ${sanHistory.length} half-moves against Stockfish`
                            : 'Online match complete'}
                        </p>
                      </div>
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={isOffline ? startOfflineMatch : handleOnlineRematch}
                          className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs tracking-[0.2em] uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <RotateCcw size={14} /> Play Again
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOfflineActive(false);
                            setRoomId(null);
                            setOnlineGame(null);
                          }}
                          className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium cursor-pointer"
                        >
                          Back to Setup
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Player Strip */}
            <div className="w-full max-w-[548px] flex items-center justify-between bg-[#13161d] border border-white/10 rounded-xl px-4 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-lg leading-none">
                  {bottomColor === 'w' ? '♔' : '♚'}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {getPlayerLabel(bottomColor)}
                  </div>
                  {renderCapturedRow(bottomColor)}
                </div>
              </div>
              <div className="text-[11px] font-mono text-amber-300 shrink-0">
                {activeChess.turn() === bottomColor && !isGameOver
                  ? bottomColor === myCol
                    ? 'Your Turn'
                    : 'Active Turn'
                  : 'Waiting'}
              </div>
            </div>
          </div>

          {/* Right Sidebar: Controls, Difficulty, Move History */}
          <div className="flex flex-col gap-4 w-full">
            {/* Action Buttons */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Controls
              </div>
              {isOffline ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={snapshots.length <= 1}
                    className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Undo2 size={14} /> Undo
                  </button>
                  <button
                    type="button"
                    onClick={handleRequestHint}
                    disabled={!canHumanInteract || hintLoading}
                    className="py-2.5 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-medium text-sky-200 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Lightbulb size={14} /> {hintLoading ? 'Thinking...' : 'Hint'}
                  </button>
                  <button
                    type="button"
                    onClick={startOfflineMatch}
                    className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={14} /> Restart
                  </button>
                  <button
                    type="button"
                    onClick={handleOfflineResign}
                    disabled={isGameOver}
                    className="py-2.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-medium text-rose-200 disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Flag size={14} /> Resign
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleOnlineResign}
                    disabled={onlineGame?.status !== 'playing'}
                    className="py-2.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-medium text-rose-200 disabled:opacity-35 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Flag size={14} /> Resign
                  </button>
                  <button
                    type="button"
                    onClick={handleOnlineRematch}
                    disabled={onlineGame?.status !== 'finished'}
                    className="py-2.5 px-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 text-xs font-medium text-amber-200 disabled:opacity-35 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw size={14} /> Rematch
                  </button>
                </div>
              )}

              {hintMove && (
                <div className="text-xs text-sky-300 bg-sky-500/10 border border-sky-400/25 rounded-xl px-3 py-2">
                  Suggested move:{' '}
                  <span className="font-mono font-bold uppercase">
                    {hintMove.from} → {hintMove.to}
                  </span>
                </div>
              )}

              {onlineError && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-xl px-3 py-2">
                  {onlineError}
                </div>
              )}
            </div>

            {/* Live Mid-Game Difficulty Adjustment (Offline) */}
            {isOffline && (
              <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase tracking-wider text-slate-400">
                    AI Strength
                  </span>
                  <span className="font-mono tabular-nums text-amber-300">
                    Skill {skillLevel}/20
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={skillLevel}
                  onChange={(e) => setSkillLevel(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>800</span>
                  <span>1200</span>
                  <span>1600</span>
                  <span>2000</span>
                  <span>Max</span>
                </div>
              </div>
            )}

            {/* Move History */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  Move Log
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {pairedMoves.length} {pairedMoves.length === 1 ? 'turn' : 'turns'}
                </span>
              </div>
              <div
                ref={moveListRef}
                className="h-44 overflow-y-auto space-y-1 pr-1 font-mono text-xs tabular-nums"
              >
                {pairedMoves.length === 0 ? (
                  <div className="text-slate-500 text-xs py-6 text-center font-sans">
                    No moves played yet. Drag or tap a piece to begin.
                  </div>
                ) : (
                  pairedMoves.map((row) => (
                    <div
                      key={row.num}
                      className="grid grid-cols-[32px_1fr_1fr] items-center px-2 py-1 rounded bg-white/[0.03]"
                    >
                      <span className="text-slate-500">{row.num}.</span>
                      <span className="text-white">{row.w}</span>
                      <span className="text-slate-300">{row.b || ''}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

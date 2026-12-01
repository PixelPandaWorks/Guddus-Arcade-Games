import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cpu, LogOut, RotateCcw, Users, Volume2, VolumeX, Wifi } from 'lucide-react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  createEmptyXOBoard,
  evaluateXOBoard,
  pickBestXOMove,
  XOBoardSize,
  XOMark,
} from '../utils/xoLogic';
import { useTabletopAudio } from '../utils/tabletopAudio';
import {
  DaylightOnlinePanel,
  generateRoomCode,
  RoomCodeBar,
  useTabletopAuth,
} from './DaylightOnlinePanel';

type PlayMode = 'pass' | 'ai' | 'online';

interface OnlineXODoc {
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  boardSize: XOBoardSize;
  board: XOMark[];
  symbols: Record<string, 'X' | 'O'>;
  turnId: string;
  winnerId: string | null;
  isDraw: boolean;
  winningLine: number[];
  scores: Record<string, number>;
  roundNumber: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface XOGameProps {
  initialJoinId?: string | null;
}

const MarkGraphic: React.FC<{ mark: XOMark; size: XOBoardSize; highlighted: boolean }> = ({
  mark,
  size,
  highlighted,
}) => {
  if (!mark) return null;
  const strokeWidth = size === 3 ? 11 : 10;

  if (mark === 'X') {
    return (
      <svg viewBox="0 0 100 100" className="w-3/5 h-3/5 overflow-visible" aria-hidden="true">
        <motion.line
          x1="18"
          y1="18"
          x2="82"
          y2="82"
          stroke={highlighted ? '#FCA5A5' : '#EF4444'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
        />
        <motion.line
          x1="82"
          y1="18"
          x2="18"
          y2="82"
          stroke={highlighted ? '#FCA5A5' : '#EF4444'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.16, delay: 0.05, ease: 'easeOut' }}
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 100 100" className="w-3/5 h-3/5 overflow-visible" aria-hidden="true">
      <motion.circle
        cx="50"
        cy="50"
        r="34"
        fill="none"
        stroke={highlighted ? '#93C5FD' : '#3B82F6'}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        initial={{ pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.19, ease: 'easeOut' }}
      />
    </svg>
  );
};

export default function XOGame({ initialJoinId }: XOGameProps) {
  const { muted, toggleMute, audio } = useTabletopAudio();
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();

  const [mode, setMode] = useState<PlayMode>(initialJoinId ? 'online' : 'ai');
  const [boardSize, setBoardSize] = useState<XOBoardSize>(3);

  // Offline state
  const [localBoard, setLocalBoard] = useState<XOMark[]>(() => createEmptyXOBoard(3));
  const [localTurn, setLocalTurn] = useState<'X' | 'O'>('X');
  const [localStarter, setLocalStarter] = useState<'X' | 'O'>('X');
  const [localScores, setLocalScores] = useState({ X: 0, O: 0, draws: 0 });
  const [localRound, setLocalRound] = useState(1);
  const [aiThinking, setAiThinking] = useState(false);

  // Online state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineXODoc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  const localEval = evaluateXOBoard(localBoard, boardSize);
  const localFinished = localEval.winner !== null || localEval.isDraw;

  const resetLocalMatch = (nextSize: XOBoardSize = boardSize, resetScores = false, swapStarter = false) => {
    const starter: 'X' | 'O' = swapStarter ? (localStarter === 'X' ? 'O' : 'X') : 'X';
    setBoardSize(nextSize);
    setLocalBoard(createEmptyXOBoard(nextSize));
    setLocalStarter(starter);
    setLocalTurn(starter);
    setAiThinking(false);
    if (resetScores) {
      setLocalScores({ X: 0, O: 0, draws: 0 });
      setLocalRound(1);
    } else if (swapStarter) {
      setLocalRound((r) => r + 1);
    }
  };

  // Switch modes cleanly
  const handleModeChange = (nextMode: PlayMode) => {
    audio.playClick();
    setMode(nextMode);
    if (nextMode !== 'online') {
      setRoomId(null);
      setOnlineDoc(null);
      setOnlineError(null);
      resetLocalMatch(boardSize, true, false);
    }
  };

  const applyLocalMove = (index: number, mark: 'X' | 'O') => {
    setLocalBoard((prev) => {
      if (prev[index] !== '') return prev;
      const next = [...prev];
      next[index] = mark;
      const ev = evaluateXOBoard(next, boardSize);
      if (ev.winner) {
        audio.playWin();
        setLocalScores((s) => ({ ...s, [ev.winner!]: s[ev.winner!] + 1 }));
      } else if (ev.isDraw) {
        audio.playMiss();
        setLocalScores((s) => ({ ...s, draws: s.draws + 1 }));
      } else {
        audio.playMark(mark === 'X');
        setLocalTurn(mark === 'X' ? 'O' : 'X');
      }
      return next;
    });
  };

  // Computer AI turn in offline AI mode (AI always plays O)
  useEffect(() => {
    if (mode !== 'ai') return;
    if (localFinished || localTurn !== 'O') return;
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const move = pickBestXOMove(localBoard, boardSize, 'O');
      setAiThinking(false);
      if (move >= 0) {
        applyLocalMove(move, 'O');
      }
    }, 420);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, localTurn, localFinished, boardSize, localBoard]);

  // Online Firestore listener
  useEffect(() => {
    if (!roomId || !user) return;
    const ref = doc(db, 'xo_games', roomId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setOnlineError('Room was closed or not found.');
          setRoomId(null);
          setOnlineDoc(null);
          return;
        }
        const data = snap.data() as OnlineXODoc;
        setOnlineDoc(data);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `xo_games/${roomId}`);
      }
    );
    return () => unsub();
  }, [roomId, user]);

  const handleCreateOnlineRoom = async (desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const code = generateRoomCode();
      const ref = doc(db, 'xo_games', code);
      const payload: OnlineXODoc = {
        status: 'waiting',
        hostId: uid,
        playerIds: [uid],
        playerNames: { [uid]: name },
        boardSize,
        board: createEmptyXOBoard(boardSize),
        symbols: { [uid]: 'X' },
        turnId: uid,
        winnerId: null,
        isDraw: false,
        winningLine: [],
        scores: { [uid]: 0, draws: 0 },
        roundNumber: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      audio.playClick();
      setRoomId(code);
    } catch (err) {
      setOnlineError('Could not create room. Please try again.');
      handleFirestoreError(err, OperationType.CREATE, 'xo_games');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinOnlineRoom = async (code: string, desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const ref = doc(db, 'xo_games', code);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        setOnlineError(`Room ${code} does not exist.`);
        setOnlineBusy(false);
        return;
      }
      const existing = snap.data() as OnlineXODoc;
      if (existing.playerIds.includes(uid)) {
        setRoomId(code);
        setOnlineBusy(false);
        return;
      }
      if (existing.status !== 'waiting' || existing.playerIds.length >= 2) {
        setOnlineError('This room is already full or in progress.');
        setOnlineBusy(false);
        return;
      }
      await updateDoc(ref, {
        status: 'playing',
        playerIds: [...existing.playerIds, uid],
        playerNames: { ...existing.playerNames, [uid]: name },
        symbols: { ...existing.symbols, [uid]: 'O' },
        scores: { ...existing.scores, [uid]: 0 },
        updatedAt: serverTimestamp(),
      });
      audio.playClick();
      setRoomId(code);
    } catch (err) {
      setOnlineError('Unable to join room. Check the code and try again.');
      handleFirestoreError(err, OperationType.UPDATE, `xo_games/${code}`);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleOnlineBoardSizeChange = async (nextSize: XOBoardSize) => {
    if (!roomId || !onlineDoc || !user || onlineDoc.hostId !== user.uid || onlineDoc.status !== 'waiting') return;
    try {
      audio.playClick();
      await updateDoc(doc(db, 'xo_games', roomId), {
        boardSize: nextSize,
        board: createEmptyXOBoard(nextSize),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `xo_games/${roomId}`);
    }
  };

  const handleOnlineCellClick = async (idx: number) => {
    if (!roomId || !onlineDoc || !user) return;
    if (onlineDoc.status !== 'playing') return;
    if (onlineDoc.turnId !== user.uid) return;
    if (onlineDoc.board[idx] !== '') return;

    const mySymbol = onlineDoc.symbols[user.uid];
    const opponentId = onlineDoc.playerIds.find((id) => id !== user.uid) || user.uid;
    const nextBoard = [...onlineDoc.board];
    nextBoard[idx] = mySymbol;

    const ev = evaluateXOBoard(nextBoard, onlineDoc.boardSize);
    const nextScores = { ...onlineDoc.scores };

    let nextStatus: 'playing' | 'finished' = 'playing';
    let winnerId: string | null = null;
    if (ev.winner) {
      nextStatus = 'finished';
      winnerId = user.uid;
      nextScores[user.uid] = (nextScores[user.uid] || 0) + 1;
      audio.playWin();
    } else if (ev.isDraw) {
      nextStatus = 'finished';
      nextScores.draws = (nextScores.draws || 0) + 1;
      audio.playMiss();
    } else {
      audio.playMark(mySymbol === 'X');
    }

    try {
      await updateDoc(doc(db, 'xo_games', roomId), {
        status: nextStatus,
        board: nextBoard,
        turnId: nextStatus === 'playing' ? opponentId : onlineDoc.turnId,
        winnerId,
        isDraw: ev.isDraw,
        winningLine: ev.winningLine,
        scores: nextScores,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `xo_games/${roomId}`);
    }
  };

  const handleOnlineRematch = async (nextSize?: XOBoardSize) => {
    if (!roomId || !onlineDoc || !user || onlineDoc.status !== 'finished') return;
    const chosenSize = nextSize || onlineDoc.boardSize;
    const [p1, p2] = onlineDoc.playerIds;
    // Swap X and O on every rematch so starter alternates fairly
    const p1Prev = onlineDoc.symbols[p1];
    const nextSymbols: Record<string, 'X' | 'O'> = {
      [p1]: p1Prev === 'X' ? 'O' : 'X',
      [p2]: p1Prev === 'X' ? 'X' : 'O',
    };
    const nextStarter = nextSymbols[p1] === 'X' ? p1 : p2;

    try {
      audio.playClick();
      await updateDoc(doc(db, 'xo_games', roomId), {
        status: 'playing',
        boardSize: chosenSize,
        board: createEmptyXOBoard(chosenSize),
        symbols: nextSymbols,
        turnId: nextStarter,
        winnerId: null,
        isDraw: false,
        winningLine: [],
        roundNumber: onlineDoc.roundNumber + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `xo_games/${roomId}`);
    }
  };

  const isOnlinePlaying = mode === 'online' && roomId && onlineDoc;
  const activeBoard = isOnlinePlaying ? onlineDoc.board : localBoard;
  const activeSize: XOBoardSize = isOnlinePlaying ? onlineDoc.boardSize : boardSize;
  const activeWinLine = isOnlinePlaying ? onlineDoc.winningLine : localEval.winningLine;

  const p1Label = isOnlinePlaying
    ? onlineDoc.playerNames[onlineDoc.playerIds[0]] || 'Player 1'
    : mode === 'ai'
      ? 'You'
      : 'Player 1';
  const p2Label = isOnlinePlaying
    ? onlineDoc.playerNames[onlineDoc.playerIds[1]] || 'Waiting...'
    : mode === 'ai'
      ? 'Computer'
      : 'Player 2';

  const p1Symbol: 'X' | 'O' = isOnlinePlaying ? onlineDoc.symbols[onlineDoc.playerIds[0]] || 'X' : 'X';
  const p2Symbol: 'X' | 'O' = p1Symbol === 'X' ? 'O' : 'X';

  const p1Score = isOnlinePlaying ? onlineDoc.scores[onlineDoc.playerIds[0]] || 0 : localScores.X;
  const p2Score = isOnlinePlaying
    ? (onlineDoc.playerIds[1] ? onlineDoc.scores[onlineDoc.playerIds[1]] || 0 : 0)
    : localScores.O;
  const drawsScore = isOnlinePlaying ? onlineDoc.scores.draws || 0 : localScores.draws;

  const statusText = (() => {
    if (isOnlinePlaying) {
      if (onlineDoc.status === 'waiting') return 'Waiting for second player to join';
      if (onlineDoc.status === 'finished') {
        if (onlineDoc.isDraw) return 'Match ended in a draw';
        const winName = onlineDoc.winnerId ? onlineDoc.playerNames[onlineDoc.winnerId] : 'Winner';
        const winSym = onlineDoc.winnerId ? onlineDoc.symbols[onlineDoc.winnerId] : '';
        return `${winName} (${winSym}) wins the round`;
      }
      const turnName = onlineDoc.playerNames[onlineDoc.turnId] || 'Player';
      const turnSym = onlineDoc.symbols[onlineDoc.turnId];
      return onlineDoc.turnId === user?.uid ? `Your turn (${turnSym})` : `${turnName}'s turn (${turnSym})`;
    }
    if (localEval.winner) {
      const winnerName =
        mode === 'ai' ? (localEval.winner === 'X' ? 'You win' : 'Computer wins') : `Player ${localEval.winner === 'X' ? '1' : '2'} wins`;
      return `${winnerName} (${localEval.winner})`;
    }
    if (localEval.isDraw) return 'Round ended in a draw';
    if (mode === 'ai') return localTurn === 'X' ? 'Your turn (X)' : 'Computer is thinking (O)...';
    return localTurn === 'X' ? "Player 1's turn (X)" : "Player 2's turn (O)";
  })();

  const activeTurnSymbol: 'X' | 'O' | null = (() => {
    if (isOnlinePlaying) {
      if (onlineDoc.status !== 'playing') return null;
      return onlineDoc.symbols[onlineDoc.turnId] || null;
    }
    if (localFinished) return null;
    return localTurn;
  })();

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-white font-tabletop overflow-y-auto select-none">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-12">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 pr-14 border-b border-white/10">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              X &amp; O
            </h1>
            <p className="text-xs font-medium text-slate-400 font-mono-tabular">
              {activeSize}×{activeSize} Grid · Round {isOnlinePlaying ? onlineDoc.roundNumber : localRound} · {mode === 'online' ? 'Online' : mode === 'ai' ? 'vs. Computer' : 'Pass & Play'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
              className="h-9 w-9 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>
        </header>

        {/* Mode Selector & Board Size Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="inline-flex bg-[#13161d] border border-white/10 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => handleModeChange('pass')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                mode === 'pass' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users size={14} />
              <span>Pass &amp; Play</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('ai')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                mode === 'ai' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cpu size={14} />
              <span>vs. Computer</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('online')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                mode === 'online' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wifi size={14} />
              <span>Online</span>
            </button>
          </div>

          {(!isOnlinePlaying || (onlineDoc.status === 'waiting' && onlineDoc.hostId === user?.uid)) && (
            <div className="inline-flex bg-[#13161d] border border-white/10 p-1 rounded-xl gap-1">
              <button
                type="button"
                onClick={() => {
                  if (isOnlinePlaying) handleOnlineBoardSizeChange(3);
                  else {
                    audio.playClick();
                    resetLocalMatch(3, false, false);
                  }
                }}
                className={`h-9 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeSize === 3 ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                3×3 Classic
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isOnlinePlaying) handleOnlineBoardSizeChange(4);
                  else {
                    audio.playClick();
                    resetLocalMatch(4, false, false);
                  }
                }}
                className={`h-9 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeSize === 4 ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                4×4 Mode
              </button>
            </div>
          )}
        </div>

        {/* Online Entry Hub when not yet inside a room */}
        {mode === 'online' && !roomId ? (
          <div className="mt-2">
            <DaylightOnlinePanel
              accentBgClass="bg-red-500 text-white"
              accentHoverClass="hover:bg-red-400"
              alias={alias}
              onAliasChange={setAlias}
              initialJoinCode={initialJoinId}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateOnlineRoom}
              onJoinRoom={handleJoinOnlineRoom}
              extraLobbyOptions={
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10">
                  <span className="text-xs font-semibold text-slate-300">Board Size</span>
                  <div className="inline-flex bg-[#13161d] border border-white/10 p-0.5 rounded-lg gap-0.5">
                    <button
                      type="button"
                      onClick={() => setBoardSize(3)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        boardSize === 3 ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      3×3
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardSize(4)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        boardSize === 4 ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      4×4
                    </button>
                  </div>
                </div>
              }
            />
          </div>
        ) : (
          <div className="space-y-5">
            {isOnlinePlaying && (
              <div className="space-y-3">
                <RoomCodeBar roomId={roomId} gameKey="xo" />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      setRoomId(null);
                      setOnlineDoc(null);
                    }}
                    className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut size={13} />
                    <span>Leave Room</span>
                  </button>
                </div>
              </div>
            )}

            {/* Compact Scoreboard Strip */}
            <div className="grid grid-cols-3 gap-3 bg-[#13161d] border border-white/10 rounded-2xl p-3.5">
              <div
                className={`rounded-xl px-3 py-2.5 text-center transition-colors ${
                  activeTurnSymbol === p1Symbol ? 'bg-red-500/15 ring-1 ring-red-400/40' : 'bg-[#0a0c10]'
                }`}
              >
                <div className="text-xs font-semibold text-slate-300 truncate">
                  {p1Label} · <span className={p1Symbol === 'X' ? 'text-red-400 font-bold' : 'text-blue-400 font-bold'}>{p1Symbol}</span>
                </div>
                <div className="text-2xl font-extrabold font-mono-tabular text-white mt-0.5">{p1Score}</div>
              </div>
              <div className="rounded-xl px-3 py-2.5 text-center bg-[#0a0c10]">
                <div className="text-xs font-semibold text-slate-400">Draws</div>
                <div className="text-2xl font-extrabold font-mono-tabular text-slate-200 mt-0.5">{drawsScore}</div>
              </div>
              <div
                className={`rounded-xl px-3 py-2.5 text-center transition-colors ${
                  activeTurnSymbol === p2Symbol ? 'bg-blue-500/15 ring-1 ring-blue-400/40' : 'bg-[#0a0c10]'
                }`}
              >
                <div className="text-xs font-semibold text-slate-300 truncate">
                  {p2Label} · <span className={p2Symbol === 'X' ? 'text-red-400 font-bold' : 'text-blue-400 font-bold'}>{p2Symbol}</span>
                </div>
                <div className="text-2xl font-extrabold font-mono-tabular text-white mt-0.5">{p2Score}</div>
              </div>
            </div>

            {/* Active Turn / Result Readout */}
            <div className="text-center">
              <p className="text-sm sm:text-base font-bold text-white">{statusText}</p>
              {activeSize === 4 && (
                <p className="text-xs text-slate-400 mt-0.5">Connect 4 marks in a row, column, or diagonal to win.</p>
              )}
            </div>

            {/* Dark Arcade Board */}
            <div className="flex justify-center">
              <div className="w-full max-w-[390px] bg-[#13161d] border border-white/10 rounded-3xl shadow-2xl p-4 sm:p-5">
                <div
                  className={`grid gap-2.5 sm:gap-3 ${activeSize === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}
                >
                  {activeBoard.map((cell, idx) => {
                    const isWinningCell = activeWinLine.includes(idx);
                    const canPlay = isOnlinePlaying
                      ? onlineDoc.status === 'playing' && onlineDoc.turnId === user?.uid && cell === ''
                      : !localFinished && !aiThinking && cell === '' && !(mode === 'ai' && localTurn === 'O');

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={!canPlay}
                        onClick={() => {
                          if (isOnlinePlaying) {
                            handleOnlineCellClick(idx);
                          } else if (canPlay) {
                            applyLocalMove(idx, localTurn);
                          }
                        }}
                        aria-label={`Row ${Math.floor(idx / activeSize) + 1} Column ${(idx % activeSize) + 1}${cell ? `, ${cell}` : ', empty'}`}
                        className={`aspect-square rounded-2xl border flex items-center justify-center transition-all duration-150 ${
                          isWinningCell
                            ? cell === 'X'
                              ? 'bg-red-500/20 border-red-400/70'
                              : 'bg-blue-500/20 border-blue-400/70'
                            : cell !== ''
                              ? 'bg-[#1a1f2b] border-white/10'
                              : canPlay
                                ? 'bg-[#181c26] border-white/10 hover:bg-[#222836] hover:border-white/25 cursor-pointer active:scale-95'
                                : 'bg-[#141821] border-white/5 cursor-default'
                        }`}
                      >
                        <MarkGraphic mark={cell} size={activeSize} highlighted={isWinningCell} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {isOnlinePlaying ? (
                onlineDoc.status === 'finished' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOnlineRematch(onlineDoc.boardSize)}
                      className="h-11 px-6 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={15} />
                      <span>Play Again ({onlineDoc.boardSize}×{onlineDoc.boardSize})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOnlineRematch(onlineDoc.boardSize === 3 ? 4 : 3)}
                      className="h-11 px-4 rounded-xl bg-[#13161d] border border-white/15 hover:bg-white/10 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Switch to {onlineDoc.boardSize === 3 ? '4×4' : '3×3'}
                    </button>
                  </>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      resetLocalMatch(boardSize, false, true);
                    }}
                    className="h-11 px-5 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span>{localFinished ? 'Next Round (Swap First)' : 'Restart Round'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      resetLocalMatch(boardSize, true, false);
                    }}
                    className="h-11 px-4 rounded-xl bg-[#13161d] border border-white/15 hover:bg-white/10 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Reset Score
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

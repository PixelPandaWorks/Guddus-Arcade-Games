import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cpu, LogOut, RotateCcw, Users, Volume2, VolumeX, Wifi } from 'lucide-react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  C4_COLS,
  C4_ROWS,
  c4Index,
  C4Disc,
  createEmptyC4Board,
  evaluateC4Board,
  getDropRow,
  pickBestC4Column,
} from '../utils/connect4Logic';
import { useTabletopAudio } from '../utils/tabletopAudio';
import {
  DaylightOnlinePanel,
  generateRoomCode,
  RoomCodeBar,
  useTabletopAuth,
} from './DaylightOnlinePanel';

type PlayMode = 'pass' | 'ai' | 'online';

interface LastMove {
  row: number;
  col: number;
  color: 'R' | 'Y';
  seq: number;
}

interface OnlineConnect4Doc {
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  colors: Record<string, 'R' | 'Y'>;
  board: C4Disc[];
  turnId: string;
  lastMove: LastMove | null;
  winnerId: string | null;
  isDraw: boolean;
  winningCells: number[];
  scores: Record<string, number>;
  roundNumber: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface Connect4GameProps {
  initialJoinId?: string | null;
}

export default function Connect4Game({ initialJoinId }: Connect4GameProps) {
  const { muted, toggleMute, audio } = useTabletopAudio();
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();

  const [mode, setMode] = useState<PlayMode>(initialJoinId ? 'online' : 'ai');
  const [hoverCol, setHoverCol] = useState<number | null>(null);

  // Offline state
  const [localBoard, setLocalBoard] = useState<C4Disc[]>(() => createEmptyC4Board());
  const [localTurn, setLocalTurn] = useState<'R' | 'Y'>('R');
  const [localStarter, setLocalStarter] = useState<'R' | 'Y'>('R');
  const [localLastMove, setLocalLastMove] = useState<LastMove | null>(null);
  const [localScores, setLocalScores] = useState({ R: 0, Y: 0, draws: 0 });
  const [localRound, setLocalRound] = useState(1);
  const [aiThinking, setAiThinking] = useState(false);

  // Online state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineConnect4Doc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [lastPlayedSeq, setLastPlayedSeq] = useState<number>(0);

  const localEval = evaluateC4Board(localBoard);
  const localFinished = localEval.winner !== null || localEval.isDraw;

  const resetLocal = (resetScores = false, swapStarter = false) => {
    const starter: 'R' | 'Y' = swapStarter ? (localStarter === 'R' ? 'Y' : 'R') : 'R';
    setLocalBoard(createEmptyC4Board());
    setLocalStarter(starter);
    setLocalTurn(starter);
    setLocalLastMove(null);
    setAiThinking(false);
    if (resetScores) {
      setLocalScores({ R: 0, Y: 0, draws: 0 });
      setLocalRound(1);
    } else if (swapStarter) {
      setLocalRound((r) => r + 1);
    }
  };

  const handleModeChange = (nextMode: PlayMode) => {
    audio.playClick();
    setMode(nextMode);
    if (nextMode !== 'online') {
      setRoomId(null);
      setOnlineDoc(null);
      setOnlineError(null);
      resetLocal(true, false);
    }
  };

  const dropLocalDisc = (col: number, disc: 'R' | 'Y') => {
    const row = getDropRow(localBoard, col);
    if (row === -1) return;
    const next = [...localBoard];
    next[c4Index(row, col)] = disc;
    const nextSeq = (localLastMove?.seq || 0) + 1;
    setLocalBoard(next);
    setLocalLastMove({ row, col, color: disc, seq: nextSeq });

    const ev = evaluateC4Board(next);
    if (ev.winner) {
      audio.playWin();
      setLocalScores((s) => ({ ...s, [ev.winner!]: s[ev.winner!] + 1 }));
    } else if (ev.isDraw) {
      audio.playMiss();
      setLocalScores((s) => ({ ...s, draws: s.draws + 1 }));
    } else {
      audio.playDiscDrop();
      setLocalTurn(disc === 'R' ? 'Y' : 'R');
    }
  };

  // AI move in offline AI mode (AI always plays Yellow)
  useEffect(() => {
    if (mode !== 'ai') return;
    if (localFinished || localTurn !== 'Y') return;
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const col = pickBestC4Column(localBoard, 'Y');
      setAiThinking(false);
      if (col >= 0) {
        dropLocalDisc(col, 'Y');
      }
    }, 520);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, localTurn, localFinished, localBoard]);

  // Online subscription
  useEffect(() => {
    if (!roomId || !user) return;
    const ref = doc(db, 'connect4_games', roomId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setOnlineError('Room not found.');
          setRoomId(null);
          setOnlineDoc(null);
          return;
        }
        const data = snap.data() as OnlineConnect4Doc;
        setOnlineDoc(data);
        if (data.lastMove && data.lastMove.seq > lastPlayedSeq) {
          setLastPlayedSeq(data.lastMove.seq);
          if (data.status === 'finished' && data.winnerId) {
            audio.playWin();
          } else {
            audio.playDiscDrop();
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `connect4_games/${roomId}`);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user, lastPlayedSeq]);

  const handleCreateRoom = async (desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const code = generateRoomCode();
      const payload: OnlineConnect4Doc = {
        status: 'waiting',
        hostId: uid,
        playerIds: [uid],
        playerNames: { [uid]: name },
        colors: { [uid]: 'R' },
        board: createEmptyC4Board(),
        turnId: uid,
        lastMove: null,
        winnerId: null,
        isDraw: false,
        winningCells: [],
        scores: { [uid]: 0, draws: 0 },
        roundNumber: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'connect4_games', code), payload);
      audio.playClick();
      setLastPlayedSeq(0);
      setRoomId(code);
    } catch (err) {
      setOnlineError('Could not create room. Please try again.');
      handleFirestoreError(err, OperationType.CREATE, 'connect4_games');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinRoom = async (code: string, desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const ref = doc(db, 'connect4_games', code);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        setOnlineError(`Room ${code} does not exist.`);
        setOnlineBusy(false);
        return;
      }
      const existing = snap.data() as OnlineConnect4Doc;
      if (existing.playerIds.includes(uid)) {
        setRoomId(code);
        setOnlineBusy(false);
        return;
      }
      if (existing.status !== 'waiting' || existing.playerIds.length >= 2) {
        setOnlineError('This room is already full or active.');
        setOnlineBusy(false);
        return;
      }
      await updateDoc(ref, {
        status: 'playing',
        playerIds: [...existing.playerIds, uid],
        playerNames: { ...existing.playerNames, [uid]: name },
        colors: { ...existing.colors, [uid]: 'Y' },
        scores: { ...existing.scores, [uid]: 0 },
        updatedAt: serverTimestamp(),
      });
      audio.playClick();
      setLastPlayedSeq(existing.lastMove?.seq || 0);
      setRoomId(code);
    } catch (err) {
      setOnlineError('Unable to join room. Check the code and try again.');
      handleFirestoreError(err, OperationType.UPDATE, `connect4_games/${code}`);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleOnlineDrop = async (col: number) => {
    if (!roomId || !onlineDoc || !user) return;
    if (onlineDoc.status !== 'playing' || onlineDoc.turnId !== user.uid) return;
    const row = getDropRow(onlineDoc.board, col);
    if (row === -1) return;

    const myColor = onlineDoc.colors[user.uid];
    const opponentId = onlineDoc.playerIds.find((id) => id !== user.uid) || user.uid;
    const nextBoard = [...onlineDoc.board];
    nextBoard[c4Index(row, col)] = myColor;
    const nextSeq = (onlineDoc.lastMove?.seq || 0) + 1;

    const ev = evaluateC4Board(nextBoard);
    const nextScores = { ...onlineDoc.scores };
    let nextStatus: 'playing' | 'finished' = 'playing';
    let winnerId: string | null = null;
    if (ev.winner) {
      nextStatus = 'finished';
      winnerId = user.uid;
      nextScores[user.uid] = (nextScores[user.uid] || 0) + 1;
    } else if (ev.isDraw) {
      nextStatus = 'finished';
      nextScores.draws = (nextScores.draws || 0) + 1;
    }

    try {
      await updateDoc(doc(db, 'connect4_games', roomId), {
        status: nextStatus,
        board: nextBoard,
        turnId: nextStatus === 'playing' ? opponentId : onlineDoc.turnId,
        lastMove: { row, col, color: myColor, seq: nextSeq },
        winnerId,
        isDraw: ev.isDraw,
        winningCells: ev.winningCells,
        scores: nextScores,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `connect4_games/${roomId}`);
    }
  };

  const handleOnlineRematch = async () => {
    if (!roomId || !onlineDoc || onlineDoc.status !== 'finished') return;
    const [p1, p2] = onlineDoc.playerIds;
    const p1Prev = onlineDoc.colors[p1];
    const nextColors: Record<string, 'R' | 'Y'> = {
      [p1]: p1Prev === 'R' ? 'Y' : 'R',
      [p2]: p1Prev === 'R' ? 'R' : 'Y',
    };
    const nextStarter = nextColors[p1] === 'R' ? p1 : p2;

    try {
      audio.playClick();
      setLastPlayedSeq(0);
      await updateDoc(doc(db, 'connect4_games', roomId), {
        status: 'playing',
        board: createEmptyC4Board(),
        colors: nextColors,
        turnId: nextStarter,
        lastMove: null,
        winnerId: null,
        isDraw: false,
        winningCells: [],
        roundNumber: onlineDoc.roundNumber + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `connect4_games/${roomId}`);
    }
  };

  const isOnlinePlaying = mode === 'online' && roomId && onlineDoc;
  const activeBoard = isOnlinePlaying ? onlineDoc.board : localBoard;
  const activeWinCells = isOnlinePlaying ? onlineDoc.winningCells : localEval.winningCells;
  const activeLastMove = isOnlinePlaying ? onlineDoc.lastMove : localLastMove;

  const canDropNow = isOnlinePlaying
    ? onlineDoc.status === 'playing' && onlineDoc.turnId === user?.uid
    : !localFinished && !aiThinking && !(mode === 'ai' && localTurn === 'Y');

  const previewColor: 'R' | 'Y' = isOnlinePlaying
    ? (user && onlineDoc.colors[user.uid]) || 'R'
    : localTurn;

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

  const p1Color: 'R' | 'Y' = isOnlinePlaying ? onlineDoc.colors[onlineDoc.playerIds[0]] || 'R' : 'R';
  const p2Color: 'R' | 'Y' = p1Color === 'R' ? 'Y' : 'R';

  const p1Score = isOnlinePlaying ? onlineDoc.scores[onlineDoc.playerIds[0]] || 0 : localScores.R;
  const p2Score = isOnlinePlaying
    ? (onlineDoc.playerIds[1] ? onlineDoc.scores[onlineDoc.playerIds[1]] || 0 : 0)
    : localScores.Y;
  const drawsScore = isOnlinePlaying ? onlineDoc.scores.draws || 0 : localScores.draws;

  const activeTurnColor: 'R' | 'Y' | null = isOnlinePlaying
    ? onlineDoc.status === 'playing'
      ? onlineDoc.colors[onlineDoc.turnId] || null
      : null
    : localFinished
      ? null
      : localTurn;

  const statusText = (() => {
    if (isOnlinePlaying) {
      if (onlineDoc.status === 'waiting') return 'Waiting for opponent to join the table';
      if (onlineDoc.status === 'finished') {
        if (onlineDoc.isDraw) return 'Board full — Round ended in a draw';
        const winName = onlineDoc.winnerId ? onlineDoc.playerNames[onlineDoc.winnerId] : 'Winner';
        const winCol = onlineDoc.winnerId ? onlineDoc.colors[onlineDoc.winnerId] : 'R';
        return `${winName} (${winCol === 'R' ? 'Red' : 'Yellow'}) connects 4 and wins!`;
      }
      const turnName = onlineDoc.playerNames[onlineDoc.turnId] || 'Player';
      const turnCol = onlineDoc.colors[onlineDoc.turnId] === 'R' ? 'Red' : 'Yellow';
      return onlineDoc.turnId === user?.uid ? `Your turn · Drop ${turnCol}` : `${turnName}'s turn · ${turnCol}`;
    }
    if (localEval.winner) {
      if (mode === 'ai') return localEval.winner === 'R' ? 'You connect 4 and win! (Red)' : 'Computer wins! (Yellow)';
      return localEval.winner === 'R' ? 'Player 1 wins! (Red)' : 'Player 2 wins! (Yellow)';
    }
    if (localEval.isDraw) return 'Board full — Round ended in a draw';
    if (mode === 'ai') return localTurn === 'R' ? 'Your turn · Drop Red' : 'Computer is thinking (Yellow)...';
    return localTurn === 'R' ? "Player 1's turn · Red" : "Player 2's turn · Yellow";
  })();

  const handleColumnClick = (col: number) => {
    if (!canDropNow) return;
    if (getDropRow(activeBoard, col) === -1) return;
    if (isOnlinePlaying) {
      handleOnlineDrop(col);
    } else {
      dropLocalDisc(col, localTurn);
    }
  };

  return (
    <div className="w-full h-full bg-[#F4F6F9] text-slate-900 font-tabletop overflow-y-auto select-none">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-12">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 pr-14 border-b border-slate-200/90">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              Connect 4
            </h1>
            <p className="text-xs font-medium text-slate-500 font-mono-tabular">
              7×6 Classic Rack · Round {isOnlinePlaying ? onlineDoc.roundNumber : localRound} · {mode === 'online' ? 'Online' : mode === 'ai' ? 'vs. Computer' : 'Pass & Play'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="h-9 w-9 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </header>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="inline-flex bg-slate-200/80 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => handleModeChange('pass')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                mode === 'pass' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users size={14} />
              <span>Pass &amp; Play</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('ai')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                mode === 'ai' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu size={14} />
              <span>vs. Computer</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('online')}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                mode === 'online' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wifi size={14} />
              <span>Online</span>
            </button>
          </div>
        </div>

        {mode === 'online' && !roomId ? (
          <div className="mt-2">
            <DaylightOnlinePanel
              accentBgClass="bg-blue-700 text-white"
              accentHoverClass="hover:bg-blue-800"
              alias={alias}
              onAliasChange={setAlias}
              initialJoinCode={initialJoinId}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {isOnlinePlaying && (
              <div className="space-y-2.5">
                <RoomCodeBar roomId={roomId} gameKey="connect4" />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      setRoomId(null);
                      setOnlineDoc(null);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut size={13} />
                    <span>Leave Room</span>
                  </button>
                </div>
              </div>
            )}

            {/* Score Strip */}
            <div className="grid grid-cols-3 gap-3 bg-white border border-slate-200 rounded-2xl p-3 shadow-xs">
              <div
                className={`rounded-xl px-3 py-2 text-center transition-colors ${
                  activeTurnColor === p1Color
                    ? p1Color === 'R'
                      ? 'bg-red-50 ring-1 ring-red-200'
                      : 'bg-amber-50 ring-1 ring-amber-300'
                    : 'bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 truncate">
                  <span
                    className={`w-3 h-3 rounded-full inline-block shrink-0 ${
                      p1Color === 'R' ? 'bg-red-500 ring-1 ring-red-700/30' : 'bg-yellow-400 ring-1 ring-amber-600/30'
                    }`}
                  />
                  <span className="truncate">{p1Label}</span>
                </div>
                <div className="text-xl font-extrabold font-mono-tabular text-slate-900 mt-0.5">{p1Score}</div>
              </div>
              <div className="rounded-xl px-3 py-2 text-center bg-slate-50">
                <div className="text-xs font-semibold text-slate-500">Draws</div>
                <div className="text-xl font-extrabold font-mono-tabular text-slate-700 mt-0.5">{drawsScore}</div>
              </div>
              <div
                className={`rounded-xl px-3 py-2 text-center transition-colors ${
                  activeTurnColor === p2Color
                    ? p2Color === 'R'
                      ? 'bg-red-50 ring-1 ring-red-200'
                      : 'bg-amber-50 ring-1 ring-amber-300'
                    : 'bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 truncate">
                  <span
                    className={`w-3 h-3 rounded-full inline-block shrink-0 ${
                      p2Color === 'R' ? 'bg-red-500 ring-1 ring-red-700/30' : 'bg-yellow-400 ring-1 ring-amber-600/30'
                    }`}
                  />
                  <span className="truncate">{p2Label}</span>
                </div>
                <div className="text-xl font-extrabold font-mono-tabular text-slate-900 mt-0.5">{p2Score}</div>
              </div>
            </div>

            {/* Active Turn Text */}
            <div className="text-center">
              <p className="text-sm sm:text-base font-bold text-slate-800">{statusText}</p>
            </div>

            {/* Classic Royal Blue Connect 4 Board */}
            <div className="flex flex-col items-center">
              <div className="w-full max-w-[520px]">
                {/* Hover Disc Preview Lane */}
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 px-3 sm:px-4 h-11 sm:h-12 items-center">
                  {Array.from({ length: C4_COLS }).map((_, col) => {
                    const isOpen = getDropRow(activeBoard, col) !== -1;
                    const showPreview = canDropNow && hoverCol === col && isOpen;
                    return (
                      <div key={col} className="flex justify-center items-center h-full">
                        {showPreview && (
                          <motion.div
                            initial={{ y: -8, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ duration: 0.12 }}
                            className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full shadow-md border-2 ${
                              previewColor === 'R'
                                ? 'bg-red-500 border-red-700/40'
                                : 'bg-yellow-400 border-amber-500/50'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Slotted Royal Blue Rack */}
                <div className="relative bg-gradient-to-b from-blue-600 to-blue-700 p-2.5 sm:p-4 rounded-2xl shadow-lg border-b-4 border-blue-900">
                  <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
                    {Array.from({ length: C4_COLS }).map((_, col) => {
                      const openRow = getDropRow(activeBoard, col);
                      const colPlayable = canDropNow && openRow !== -1;
                      return (
                        <div
                          key={col}
                          role="button"
                          tabIndex={colPlayable ? 0 : -1}
                          aria-label={`Drop disc in column ${col + 1}`}
                          onMouseEnter={() => setHoverCol(col)}
                          onMouseLeave={() => setHoverCol((prev) => (prev === col ? null : prev))}
                          onClick={() => handleColumnClick(col)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleColumnClick(col);
                            }
                          }}
                          className={`flex flex-col gap-1.5 sm:gap-2.5 rounded-xl p-0.5 transition-colors ${
                            colPlayable
                              ? 'cursor-pointer hover:bg-blue-500/40 focus:outline-none focus:ring-2 focus:ring-white/80'
                              : 'cursor-default'
                          }`}
                        >
                          {Array.from({ length: C4_ROWS }).map((__, row) => {
                            const idx = c4Index(row, col);
                            const cell = activeBoard[idx];
                            const isWin = activeWinCells.includes(idx);
                            const isLatest =
                              activeLastMove !== null &&
                              activeLastMove.row === row &&
                              activeLastMove.col === col;

                            return (
                              <div
                                key={row}
                                className="aspect-square rounded-full bg-[#E8EEF5] shadow-[inset_0_3px_6px_rgba(15,23,42,0.3)] flex items-center justify-center overflow-hidden p-[3px]"
                              >
                                {cell !== '' && (
                                  <motion.div
                                    key={isLatest ? `drop-${activeLastMove.seq}` : `disc-${idx}-${cell}`}
                                    initial={isLatest ? { y: -(row + 1.5) * 62 } : false}
                                    animate={{ y: 0 }}
                                    transition={
                                      isLatest
                                        ? { type: 'spring', stiffness: 420, damping: 26, mass: 0.7 }
                                        : { duration: 0 }
                                    }
                                    className={`w-full h-full rounded-full relative ${
                                      cell === 'R'
                                        ? 'bg-gradient-to-br from-red-400 via-red-500 to-red-600 shadow-[inset_0_2px_4px_rgba(255,255,255,0.45),inset_0_-3px_5px_rgba(127,29,29,0.45)]'
                                        : 'bg-gradient-to-br from-yellow-300 via-yellow-400 to-amber-500 shadow-[inset_0_2px_4px_rgba(255,255,255,0.6),inset_0_-3px_5px_rgba(180,83,9,0.4)]'
                                    } ${isWin ? 'ring-4 ring-white shadow-lg scale-[1.03]' : ''}`}
                                  >
                                    <div
                                      className={`absolute inset-[16%] rounded-full border ${
                                        cell === 'R' ? 'border-red-300/45' : 'border-yellow-100/60'
                                      }`}
                                    />
                                  </motion.div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Tabletop Blue Stand Feet */}
                <div className="flex justify-between px-4">
                  <div className="w-10 h-3.5 bg-blue-800 rounded-b-lg shadow-sm" />
                  <div className="w-10 h-3.5 bg-blue-800 rounded-b-lg shadow-sm" />
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {isOnlinePlaying ? (
                onlineDoc.status === 'finished' && (
                  <button
                    type="button"
                    onClick={handleOnlineRematch}
                    className="h-11 px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span>Play Again (Swap Colors)</span>
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      resetLocal(false, true);
                    }}
                    className="h-11 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span>{localFinished ? 'Next Round (Swap First)' : 'Restart Board'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      resetLocal(true, false);
                    }}
                    className="h-11 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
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

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Crown,
  Dices,
  Play,
  Plus,
  RotateCcw,
  Trophy,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  Minus,
} from 'lucide-react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  DaylightOnlinePanel,
  RoomCodeBar,
  generateRoomCode,
  useTabletopAuth,
} from './DaylightOnlinePanel';
import {
  BoardPlayerToken,
  SnakesLaddersBoard,
  TactileDie,
} from './SnakesLaddersBoard';
import {
  CPU_BOT_NAMES,
  PLAYER_PALETTE,
  SnakesMoveRecord,
  getPaletteById,
  resolveDiceRoll,
  rollDie,
} from '../utils/snakesLaddersLogic';
import { gameAudio } from '../utils/gameAudio';

interface SnakesLaddersGameProps {
  initialJoinId?: string | null;
}

type Mode = 'offline' | 'online';

interface OfflineSeatConfig {
  id: string;
  name: string;
  isBot: boolean;
  colorId: string;
}

interface OfflineMatchState {
  players: OfflineSeatConfig[];
  positions: Record<string, number>;
  currentTurnIndex: number;
  lastDice: number;
  consecutiveSixes: number;
  lastMove: SnakesMoveRecord | null;
  lastEvent: string;
  winnerId: string | null;
}

interface OnlineSnakesRoom {
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  botIds: string[];
  botNames: Record<string, string>;
  turnOrder: string[];
  playerColors: Record<string, string>;
  positions: Record<string, number>;
  currentTurnIndex: number;
  lastDice: number;
  consecutiveSixes: number;
  lastMove: SnakesMoveRecord | null;
  lastEvent: string;
  winnerId: string | null;
  matchNumber: number;
}

const OFFLINE_NAMES_KEY = 'arcadia_snakes_names_v1';

function loadSavedNames(): string[] {
  try {
    const raw = localStorage.getItem(OFFLINE_NAMES_KEY);
    if (!raw) return ['Player 1', 'CPU Byte', 'Player 3', 'Player 4'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 4) {
      return parsed.map((v, i) => (typeof v === 'string' && v.trim() ? v.slice(0, 20) : `Player ${i + 1}`));
    }
  } catch {
    // ignore storage errors
  }
  return ['Player 1', 'CPU Byte', 'Player 3', 'Player 4'];
}

function saveOfflineNames(names: string[]): void {
  try {
    localStorage.setItem(OFFLINE_NAMES_KEY, JSON.stringify(names.slice(0, 4)));
  } catch {
    // ignore storage errors
  }
}

export default function SnakesLaddersGame({ initialJoinId }: SnakesLaddersGameProps) {
  const [mode, setMode] = useState<Mode>(() => (initialJoinId ? 'online' : 'offline'));
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  // Offline Setup state
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [seatNames, setSeatNames] = useState<string[]>(() => loadSavedNames());
  const [seatIsBot, setSeatIsBot] = useState<boolean[]>([false, true, false, false]);
  const [offlineMatch, setOfflineMatch] = useState<OfflineMatchState | null>(null);

  // Online state
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineSnakesRoom | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  // Shared animation presentation state
  const [displayPositions, setDisplayPositions] = useState<Record<string, number>>({});
  const [transitionMode, setTransitionMode] = useState<'hop' | 'glide' | 'instant'>('hop');
  const [diceRolling, setDiceRolling] = useState(false);
  const [shownDice, setShownDice] = useState(1);
  const [isAnimating, setIsAnimating] = useState(false);
  const [activeLink, setActiveLink] = useState<{ kind: 'ladder' | 'snake'; from: number; to: number } | null>(null);

  const timeoutsRef = useRef<number[]>([]);
  const lastAnimatedSeqRef = useRef<number>(0);
  const lastAnimatedMatchRef = useRef<number>(0);
  const autoJoinedRef = useRef<boolean>(false);

  const clearTimers = useCallback(() => {
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id);
    }
    timeoutsRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  // Run step-by-step dice + hop + ladder/snake glide animation for a move record
  const animateMove = useCallback(
    (
      move: SnakesMoveRecord,
      finalPositions: Record<string, number>,
      onComplete?: () => void
    ) => {
      clearTimers();
      setIsAnimating(true);
      setDiceRolling(true);
      setActiveLink(null);
      gameAudio.dice();

      // Quick dice tumble frames
      for (let t = 0; t < 4; t++) {
        schedule(() => {
          setShownDice(((t * 2 + move.dice) % 6) + 1);
        }, t * 75);
      }

      const rollDoneAt = 340;
      schedule(() => {
        setDiceRolling(false);
        setShownDice(move.dice);

        if (move.kind === 'overshoot' || move.kind === 'three_sixes') {
          gameAudio.error();
          setDisplayPositions({ ...finalPositions });
          schedule(() => {
            setIsAnimating(false);
            onComplete?.();
          }, 340);
          return;
        }

        // Step-by-step hop from move.from to move.landed
        const totalHops = Math.max(0, move.landed - move.from);
        setTransitionMode('hop');

        for (let step = 1; step <= totalHops; step++) {
          const sq = move.from + step;
          schedule(() => {
            gameAudio.step();
            setDisplayPositions((prev) => ({ ...prev, [move.playerId]: sq }));
          }, step * 115);
        }

        const hopsEndAt = totalHops * 115 + 140;

        if (move.kind === 'ladder' || move.kind === 'snake') {
          schedule(() => {
            setActiveLink({ kind: move.kind as 'ladder' | 'snake', from: move.landed, to: move.to });
            setTransitionMode('glide');
            if (move.kind === 'ladder') gameAudio.ladder();
            else gameAudio.snake();
            setDisplayPositions((prev) => ({ ...prev, [move.playerId]: move.to }));

            schedule(() => {
              setActiveLink(null);
              setTransitionMode('hop');
              setDisplayPositions({ ...finalPositions });
              setIsAnimating(false);
              onComplete?.();
            }, 560);
          }, hopsEndAt);
        } else {
          schedule(() => {
            if (move.kind === 'win') {
              gameAudio.win();
            }
            setDisplayPositions({ ...finalPositions });
            setIsAnimating(false);
            onComplete?.();
          }, hopsEndAt);
        }
      }, rollDoneAt);
    },
    [clearTimers, schedule]
  );

  // =====================================
  // OFFLINE LOGIC
  // =====================================
  const startOfflineMatch = () => {
    clearTimers();
    gameAudio.click();
    saveOfflineNames(seatNames);

    const activePlayers: OfflineSeatConfig[] = Array.from({ length: playerCount }, (_, i) => {
      const isBot = i === 0 ? false : seatIsBot[i];
      const rawName = seatNames[i]?.trim();
      const defaultName = isBot ? `CPU ${CPU_BOT_NAMES[(i - 1) % CPU_BOT_NAMES.length]}` : `Player ${i + 1}`;
      return {
        id: `p${i + 1}`,
        name: rawName || defaultName,
        isBot,
        colorId: PLAYER_PALETTE[i].id,
      };
    });

    const initialPositions: Record<string, number> = {};
    for (const p of activePlayers) initialPositions[p.id] = 0;

    lastAnimatedSeqRef.current = 0;
    setTransitionMode('instant');
    setDisplayPositions(initialPositions);
    setShownDice(1);
    setDiceRolling(false);
    setIsAnimating(false);
    setActiveLink(null);

    setOfflineMatch({
      players: activePlayers,
      positions: initialPositions,
      currentTurnIndex: 0,
      lastDice: 0,
      consecutiveSixes: 0,
      lastMove: null,
      lastEvent: `${activePlayers[0].name} rolls first!`,
      winnerId: null,
    });
  };

  const executeOfflineRoll = useCallback(() => {
    if (!offlineMatch || offlineMatch.winnerId || isAnimating) return;

    const currentPlayer = offlineMatch.players[offlineMatch.currentTurnIndex];
    const dice = rollDie();
    const currentPos = offlineMatch.positions[currentPlayer.id] ?? 0;
    const res = resolveDiceRoll(currentPos, dice, offlineMatch.consecutiveSixes);

    const nextPositions = {
      ...offlineMatch.positions,
      [currentPlayer.id]: res.to,
    };
    const nextSeq = (offlineMatch.lastMove?.seq ?? 0) + 1;
    const moveRecord: SnakesMoveRecord = {
      playerId: currentPlayer.id,
      dice,
      from: res.from,
      landed: res.landed,
      to: res.to,
      kind: res.kind,
      seq: nextSeq,
    };

    const nextTurnIdx =
      res.won || res.extraTurn
        ? offlineMatch.currentTurnIndex
        : (offlineMatch.currentTurnIndex + 1) % offlineMatch.players.length;

    const updatedMatch: OfflineMatchState = {
      ...offlineMatch,
      positions: nextPositions,
      currentTurnIndex: nextTurnIdx,
      lastDice: dice,
      consecutiveSixes: res.nextConsecutiveSixes,
      lastMove: moveRecord,
      lastEvent: res.eventText(currentPlayer.name),
      winnerId: res.won ? currentPlayer.id : null,
    };

    animateMove(moveRecord, nextPositions, () => {
      setOfflineMatch(updatedMatch);
    });
  }, [animateMove, isAnimating, offlineMatch]);

  // Auto-roll CPU seat in Offline mode
  useEffect(() => {
    if (mode !== 'offline' || !offlineMatch || offlineMatch.winnerId || isAnimating) return;
    const active = offlineMatch.players[offlineMatch.currentTurnIndex];
    if (!active?.isBot) return;

    const id = window.setTimeout(() => {
      executeOfflineRoll();
    }, 620);
    return () => window.clearTimeout(id);
  }, [executeOfflineRoll, isAnimating, mode, offlineMatch]);

  // =====================================
  // ONLINE FIRESTORE LOGIC
  // =====================================
  const handleCreateRoom = async (desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const code = generateRoomCode();
      const roomRef = doc(db, 'snakes_ladders_games', code);

      await setDoc(roomRef, {
        status: 'waiting',
        hostId: uid,
        playerIds: [uid],
        playerNames: { [uid]: name },
        botIds: [],
        botNames: {},
        turnOrder: [],
        playerColors: { [uid]: PLAYER_PALETTE[0].id },
        positions: { [uid]: 0 },
        currentTurnIndex: 0,
        lastDice: 0,
        consecutiveSixes: 0,
        lastMove: null,
        lastEvent: `${name} opened the room.`,
        winnerId: null,
        matchNumber: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      lastAnimatedSeqRef.current = 0;
      lastAnimatedMatchRef.current = 1;
      setRoomId(code);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not create room.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinRoom = useCallback(
    async (codeRaw: string, desiredName: string) => {
      const code = codeRaw.replace(/\D/g, '').slice(0, 6);
      if (code.length < 4) {
        setOnlineError('Enter a valid 6-digit room code.');
        return;
      }
      setOnlineBusy(true);
      setOnlineError(null);
      try {
        const { uid, name } = await ensureSignedIn(desiredName);
        const roomRef = doc(db, 'snakes_ladders_games', code);
        const snap = await getDoc(roomRef);

        if (!snap.exists()) {
          setOnlineError(`Room ${code} was not found.`);
          return;
        }

        const data = snap.data() as OnlineSnakesRoom;
        const alreadyIn = data.playerIds.includes(uid);

        if (!alreadyIn) {
          if (data.status !== 'waiting') {
            setOnlineError('That match has already started.');
            return;
          }
          if (data.playerIds.length + data.botIds.length >= 4) {
            setOnlineError('That room is already full (4 players max).');
            return;
          }
          const usedColors = new Set(Object.values(data.playerColors || {}));
          const freeColor =
            PLAYER_PALETTE.find((p) => !usedColors.has(p.id))?.id ||
            PLAYER_PALETTE[data.playerIds.length % PLAYER_PALETTE.length].id;

          await updateDoc(roomRef, {
            playerIds: [...data.playerIds, uid],
            playerNames: { ...data.playerNames, [uid]: name },
            playerColors: { ...data.playerColors, [uid]: freeColor },
            positions: { ...data.positions, [uid]: 0 },
            updatedAt: serverTimestamp(),
          });
        }

        lastAnimatedSeqRef.current = data.lastMove?.seq ?? 0;
        lastAnimatedMatchRef.current = data.matchNumber ?? 1;
        setDisplayPositions({ ...(data.positions || {}) });
        setRoomId(code);
      } catch (err) {
        setOnlineError(err instanceof Error ? err.message : 'Could not join room.');
      } finally {
        setOnlineBusy(false);
      }
    },
    [ensureSignedIn]
  );

  // Auto-join if opened via invite URL (?game=snakesladders&join=CODE) and user has a saved alias
  useEffect(() => {
    if (initialJoinId && !autoJoinedRef.current && alias.trim()) {
      autoJoinedRef.current = true;
      handleJoinRoom(initialJoinId, alias);
    }
  }, [alias, handleJoinRoom, initialJoinId]);

  // Real-time room subscription
  useEffect(() => {
    if (mode !== 'online' || !roomId) return;
    const roomRef = doc(db, 'snakes_ladders_games', roomId);
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          setOnlineError('Room no longer exists.');
          setRoomId(null);
          setOnlineRoom(null);
          return;
        }
        const data = snap.data() as OnlineSnakesRoom;
        setOnlineRoom(data);

        // Match reset or initial lobby snapshot -> snap positions immediately
        if (data.matchNumber !== lastAnimatedMatchRef.current || !data.lastMove) {
          clearTimers();
          lastAnimatedMatchRef.current = data.matchNumber;
          lastAnimatedSeqRef.current = data.lastMove?.seq ?? 0;
          setTransitionMode('instant');
          setDisplayPositions({ ...(data.positions || {}) });
          setShownDice(data.lastDice || 1);
          setDiceRolling(false);
          setIsAnimating(false);
          setActiveLink(null);
          return;
        }

        // New move arrived from Firestore -> animate it cleanly
        if (data.lastMove.seq > lastAnimatedSeqRef.current) {
          lastAnimatedSeqRef.current = data.lastMove.seq;
          // Ensure the moving player starts visually from move.from before hopping
          setDisplayPositions((prev) => ({
            ...data.positions,
            ...prev,
            [data.lastMove!.playerId]: data.lastMove!.from,
          }));
          animateMove(data.lastMove, data.positions);
        }
      },
      (err) => {
        setOnlineError(err.message);
      }
    );
    return () => unsub();
  }, [animateMove, clearTimers, mode, roomId]);

  const isOnlineHost = Boolean(onlineRoom && user && onlineRoom.hostId === user.uid);

  const handleHostAddBot = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost || onlineRoom.status !== 'waiting') return;
    const total = onlineRoom.playerIds.length + onlineRoom.botIds.length;
    if (total >= 4) return;

    const botIndex = onlineRoom.botIds.length;
    const botId = `bot_${Date.now().toString(36)}_${botIndex}`;
    const botName = `CPU ${CPU_BOT_NAMES[botIndex % CPU_BOT_NAMES.length]}`;
    const usedColors = new Set(Object.values(onlineRoom.playerColors || {}));
    const freeColor =
      PLAYER_PALETTE.find((p) => !usedColors.has(p.id))?.id ||
      PLAYER_PALETTE[total % PLAYER_PALETTE.length].id;

    try {
      await updateDoc(doc(db, 'snakes_ladders_games', roomId), {
        botIds: [...onlineRoom.botIds, botId],
        botNames: { ...onlineRoom.botNames, [botId]: botName },
        playerColors: { ...onlineRoom.playerColors, [botId]: freeColor },
        positions: { ...onlineRoom.positions, [botId]: 0 },
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to add CPU player.');
    }
  };

  const handleHostRemoveBot = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost || onlineRoom.status !== 'waiting') return;
    if (onlineRoom.botIds.length === 0) return;

    const removedId = onlineRoom.botIds[onlineRoom.botIds.length - 1];
    const nextBotIds = onlineRoom.botIds.slice(0, -1);
    const nextBotNames = { ...onlineRoom.botNames };
    const nextColors = { ...onlineRoom.playerColors };
    const nextPositions = { ...onlineRoom.positions };
    delete nextBotNames[removedId];
    delete nextColors[removedId];
    delete nextPositions[removedId];

    try {
      await updateDoc(doc(db, 'snakes_ladders_games', roomId), {
        botIds: nextBotIds,
        botNames: nextBotNames,
        playerColors: nextColors,
        positions: nextPositions,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to remove CPU player.');
    }
  };

  const handleHostStartOnlineMatch = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    const turnOrder = [...onlineRoom.playerIds, ...onlineRoom.botIds];
    if (turnOrder.length < 2) return;

    const resetPos: Record<string, number> = {};
    for (const id of turnOrder) resetPos[id] = 0;

    const firstName = onlineRoom.playerNames[turnOrder[0]] || onlineRoom.botNames[turnOrder[0]] || 'Player 1';

    try {
      await updateDoc(doc(db, 'snakes_ladders_games', roomId), {
        status: 'playing',
        turnOrder,
        positions: resetPos,
        currentTurnIndex: 0,
        lastDice: 0,
        consecutiveSixes: 0,
        lastMove: null,
        lastEvent: `Match started! ${firstName} rolls first.`,
        winnerId: null,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to start match.');
    }
  };

  const handleHostOnlineRematch = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    const turnOrder =
      onlineRoom.turnOrder.length >= 2
        ? onlineRoom.turnOrder
        : [...onlineRoom.playerIds, ...onlineRoom.botIds];
    const resetPos: Record<string, number> = {};
    for (const id of turnOrder) resetPos[id] = 0;

    const nextMatch = Math.min(1000, (onlineRoom.matchNumber || 1) + 1);
    const firstName = onlineRoom.playerNames[turnOrder[0]] || onlineRoom.botNames[turnOrder[0]] || 'Player 1';

    try {
      await updateDoc(doc(db, 'snakes_ladders_games', roomId), {
        status: 'playing',
        turnOrder,
        positions: resetPos,
        currentTurnIndex: 0,
        lastDice: 0,
        consecutiveSixes: 0,
        lastMove: null,
        lastEvent: `Rematch #${nextMatch}! ${firstName} rolls first.`,
        winnerId: null,
        matchNumber: nextMatch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to start rematch.');
    }
  };

  const commitOnlineRoll = useCallback(
    async (actorId: string) => {
      if (!roomId || !onlineRoom || onlineRoom.status !== 'playing' || isAnimating) return;
      const order = onlineRoom.turnOrder;
      const activeId = order[onlineRoom.currentTurnIndex];
      if (activeId !== actorId) return;

      const actorName = onlineRoom.playerNames[actorId] || onlineRoom.botNames[actorId] || 'Player';
      const dice = rollDie();
      const currentPos = onlineRoom.positions[actorId] ?? 0;
      const res = resolveDiceRoll(currentPos, dice, onlineRoom.consecutiveSixes);

      const nextPositions = {
        ...onlineRoom.positions,
        [actorId]: res.to,
      };
      const nextSeq = Math.min(10000, (onlineRoom.lastMove?.seq ?? 0) + 1);
      const nextMove: SnakesMoveRecord = {
        playerId: actorId,
        dice,
        from: res.from,
        landed: res.landed,
        to: res.to,
        kind: res.kind,
        seq: nextSeq,
      };
      const nextTurnIndex =
        res.won || res.extraTurn
          ? onlineRoom.currentTurnIndex
          : (onlineRoom.currentTurnIndex + 1) % order.length;

      try {
        await updateDoc(doc(db, 'snakes_ladders_games', roomId), {
          status: res.won ? 'finished' : 'playing',
          positions: nextPositions,
          currentTurnIndex: nextTurnIndex,
          lastDice: dice,
          consecutiveSixes: res.nextConsecutiveSixes,
          lastMove: nextMove,
          lastEvent: res.eventText(actorName).slice(0, 180),
          winnerId: res.won ? actorId : null,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        setOnlineError(err instanceof Error ? err.message : 'Could not submit roll.');
      }
    },
    [isAnimating, onlineRoom, roomId]
  );

  // Host executes CPU bot turns automatically in Online mode
  useEffect(() => {
    if (
      mode !== 'online' ||
      !onlineRoom ||
      !isOnlineHost ||
      onlineRoom.status !== 'playing' ||
      isAnimating
    ) {
      return;
    }
    const activeId = onlineRoom.turnOrder[onlineRoom.currentTurnIndex];
    if (!activeId || !onlineRoom.botIds.includes(activeId)) return;

    const id = window.setTimeout(() => {
      commitOnlineRoll(activeId);
    }, 700);
    return () => window.clearTimeout(id);
  }, [commitOnlineRoll, isAnimating, isOnlineHost, mode, onlineRoom]);

  const handleLeaveOnlineRoom = () => {
    clearTimers();
    setRoomId(null);
    setOnlineRoom(null);
    setOnlineError(null);
    setIsAnimating(false);
    setDiceRolling(false);
  };

  const handleSwitchMode = (next: Mode) => {
    if (next === mode) return;
    gameAudio.click();
    clearTimers();
    setIsAnimating(false);
    setDiceRolling(false);
    setActiveLink(null);
    setMode(next);
  };

  // =====================================
  // DERIVED VIEW MODEL FOR ACTIVE GAME
  // =====================================
  const activeBoardView = useMemo(() => {
    if (mode === 'offline' && offlineMatch) {
      const activePlayer = offlineMatch.players[offlineMatch.currentTurnIndex];
      const tokens: BoardPlayerToken[] = offlineMatch.players.map((p, idx) => ({
        id: p.id,
        name: p.name,
        colorId: p.colorId,
        position: displayPositions[p.id] ?? offlineMatch.positions[p.id] ?? 0,
        isBot: p.isBot,
        isCurrentTurn: !offlineMatch.winnerId && idx === offlineMatch.currentTurnIndex,
      }));
      const winner = offlineMatch.winnerId
        ? offlineMatch.players.find((p) => p.id === offlineMatch.winnerId) || null
        : null;

      return {
        tokens,
        activePlayer,
        winnerName: winner?.name || null,
        winnerColorId: winner?.colorId || null,
        lastEvent: offlineMatch.lastEvent,
        canUserRoll: !offlineMatch.winnerId && !isAnimating && !activePlayer.isBot,
        isBotThinking: !offlineMatch.winnerId && activePlayer.isBot,
        onRoll: executeOfflineRoll,
        onRematch: startOfflineMatch,
        onBackToSetup: () => {
          clearTimers();
          setOfflineMatch(null);
          setIsAnimating(false);
        },
        rematchLabel: 'Play Again',
        canRematch: true,
      };
    }

    if (mode === 'online' && onlineRoom && onlineRoom.status !== 'waiting') {
      const order = onlineRoom.turnOrder;
      const tokens: BoardPlayerToken[] = order.map((id, idx) => ({
        id,
        name: onlineRoom.playerNames[id] || onlineRoom.botNames[id] || 'Player',
        colorId: onlineRoom.playerColors[id] || PLAYER_PALETTE[idx % PLAYER_PALETTE.length].id,
        position: displayPositions[id] ?? onlineRoom.positions[id] ?? 0,
        isBot: onlineRoom.botIds.includes(id),
        isCurrentTurn: onlineRoom.status === 'playing' && idx === onlineRoom.currentTurnIndex,
      }));

      const activeToken = tokens[onlineRoom.currentTurnIndex] || tokens[0];
      const winnerToken = onlineRoom.winnerId
        ? tokens.find((t) => t.id === onlineRoom.winnerId) || null
        : null;
      const isMyTurn = Boolean(user && activeToken && activeToken.id === user.uid);

      return {
        tokens,
        activePlayer: activeToken,
        winnerName: winnerToken?.name || null,
        winnerColorId: winnerToken?.colorId || null,
        lastEvent: onlineRoom.lastEvent,
        canUserRoll: onlineRoom.status === 'playing' && !isAnimating && isMyTurn,
        isBotThinking: onlineRoom.status === 'playing' && Boolean(activeToken?.isBot),
        onRoll: () => {
          if (user) commitOnlineRoll(user.uid);
        },
        onRematch: handleHostOnlineRematch,
        onBackToSetup: handleLeaveOnlineRoom,
        rematchLabel: isOnlineHost ? 'Start Rematch' : 'Waiting for Host...',
        canRematch: isOnlineHost,
      };
    }

    return null;
  }, [
    clearTimers,
    commitOnlineRoll,
    displayPositions,
    executeOfflineRoll,
    isAnimating,
    isOnlineHost,
    mode,
    offlineMatch,
    onlineRoom,
    user,
  ]);

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-slate-100 flex flex-col overflow-y-auto select-none">
      {/* Top Bar */}
      <header className="shrink-0 w-full max-w-5xl mx-auto px-4 pt-5 pb-3 pr-20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-[0.18em] text-white leading-tight">
            SNAKES &amp; LADDERS
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'offline' ? 'Pass & Play · CPU Bots · 2–4 Players' : 'Online Rooms · 2–4 Players'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#13161d] border border-white/10 p-1">
            <button
              type="button"
              onClick={() => handleSwitchMode('offline')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'offline' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users size={14} />
              <span>Offline</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('online')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'online' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wifi size={14} />
              <span>Online</span>
            </button>
          </div>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="w-10 h-10 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 pb-16 pt-2 flex flex-col">
        {/* OFFLINE SETUP */}
        {mode === 'offline' && !offlineMatch && (
          <div className="w-full max-w-lg mx-auto my-auto bg-[#13161d] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Offline Match Setup</h2>
                <p className="text-xs text-slate-400">Mix friends and CPU opponents on one screen.</p>
              </div>
              <div className="inline-flex rounded-xl bg-[#0a0c10] border border-white/10 p-1">
                {[2, 3, 4].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      gameAudio.click();
                      setPlayerCount(count);
                    }}
                    className={`w-9 h-8 rounded-lg text-xs font-bold font-mono transition-colors cursor-pointer ${
                      playerCount === count
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {count}P
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {Array.from({ length: playerCount }, (_, idx) => {
                const palette = PLAYER_PALETTE[idx];
                const isBot = idx === 0 ? false : seatIsBot[idx];
                return (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0a0c10] border border-white/10"
                  >
                    <div
                      style={{ backgroundColor: palette.hex }}
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-extrabold text-slate-950"
                    >
                      {idx + 1}
                    </div>
                    <input
                      type="text"
                      value={seatNames[idx]}
                      maxLength={20}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSeatNames((prev) => {
                          const next = [...prev];
                          next[idx] = val;
                          return next;
                        });
                      }}
                      placeholder={`Player ${idx + 1}`}
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#13161d] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                    />
                    {idx === 0 ? (
                      <span className="h-9 px-3 rounded-lg bg-white/5 text-slate-400 text-xs font-semibold flex items-center gap-1.5 shrink-0">
                        <UserIcon size={13} />
                        Human
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.click();
                          setSeatIsBot((prev) => {
                            const next = [...prev];
                            next[idx] = !next[idx];
                            const becomingBot = next[idx];
                            setSeatNames((currNames) => {
                              const updated = [...currNames];
                              if (becomingBot && updated[idx].startsWith('Player ')) {
                                updated[idx] = `CPU ${CPU_BOT_NAMES[(idx - 1) % CPU_BOT_NAMES.length]}`;
                              } else if (!becomingBot && updated[idx].startsWith('CPU ')) {
                                updated[idx] = `Player ${idx + 1}`;
                              }
                              return updated;
                            });
                            return next;
                          });
                        }}
                        className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                          isBot
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                            : 'bg-sky-500/15 border-sky-400/40 text-sky-300'
                        }`}
                      >
                        {isBot ? <Bot size={13} /> : <UserIcon size={13} />}
                        <span>{isBot ? 'CPU' : 'Human'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={startOfflineMatch}
              className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play size={16} />
              <span>Start Match</span>
            </button>
          </div>
        )}

        {/* ONLINE LOBBY / CREATE / JOIN */}
        {mode === 'online' && !roomId && (
          <div className="w-full max-w-lg mx-auto my-auto">
            <DaylightOnlinePanel
              accentBgClass="bg-emerald-500 text-slate-950"
              accentHoverClass="hover:bg-emerald-400"
              alias={alias}
              onAliasChange={setAlias}
              initialJoinCode={initialJoinId}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
              createLabel="Create Room"
            />
          </div>
        )}

        {/* ONLINE WAITING ROOM */}
        {mode === 'online' && roomId && onlineRoom && onlineRoom.status === 'waiting' && (
          <div className="w-full max-w-lg mx-auto my-auto space-y-4">
            <RoomCodeBar roomId={roomId} gameKey="snakesladders" />

            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Waiting Lobby</h2>
                  <p className="text-xs text-slate-400 font-mono tabular-nums">
                    {onlineRoom.playerIds.length + onlineRoom.botIds.length} / 4 Players Ready
                  </p>
                </div>

                {isOnlineHost && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleHostRemoveBot}
                      disabled={onlineRoom.botIds.length === 0}
                      className="h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-35 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Minus size={13} />
                      <span>CPU</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleHostAddBot}
                      disabled={onlineRoom.playerIds.length + onlineRoom.botIds.length >= 4}
                      className="h-9 px-2.5 rounded-lg bg-amber-500/20 border border-amber-400/35 hover:bg-amber-500/30 disabled:opacity-35 text-amber-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={13} />
                      <span>CPU</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {onlineRoom.playerIds.map((pid) => {
                  const palette = getPaletteById(onlineRoom.playerColors[pid]);
                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          style={{ backgroundColor: palette.hex }}
                          className="w-3.5 h-3.5 rounded-full"
                        />
                        <span className="text-sm font-semibold text-white">
                          {onlineRoom.playerNames[pid] || 'Player'}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {pid === onlineRoom.hostId ? 'Host' : 'Joined'}
                      </span>
                    </div>
                  );
                })}
                {onlineRoom.botIds.map((bid) => {
                  const palette = getPaletteById(onlineRoom.playerColors[bid]);
                  return (
                    <div
                      key={bid}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          style={{ backgroundColor: palette.hex }}
                          className="w-3.5 h-3.5 rounded-full"
                        />
                        <span className="text-sm font-semibold text-amber-200">
                          {onlineRoom.botNames[bid] || 'CPU'}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                        CPU Bot
                      </span>
                    </div>
                  );
                })}
              </div>

              {onlineError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                  {onlineError}
                </p>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                {isOnlineHost ? (
                  <button
                    type="button"
                    onClick={handleHostStartOnlineMatch}
                    disabled={onlineRoom.playerIds.length + onlineRoom.botIds.length < 2}
                    className="flex-1 h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Play size={16} />
                    <span>Start Match</span>
                  </button>
                ) : (
                  <div className="flex-1 h-11 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-medium flex items-center justify-center">
                    Waiting for host to start...
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleLeaveOnlineRoom}
                  className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Leave
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ACTIVE MATCH BOARD + HUD */}
        {activeBoardView && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,540px)_minmax(280px,1fr)] gap-5 items-start justify-center">
            {/* Board Column */}
            <div className="w-full space-y-2.5">
              <SnakesLaddersBoard
                players={activeBoardView.tokens}
                transitionMode={transitionMode}
                activeLink={activeLink}
              />

              {/* Off-board Start Tray for players still at Square 0 */}
              {activeBoardView.tokens.some((t) => t.position === 0) && (
                <div className="max-w-[540px] mx-auto px-3.5 py-2 rounded-xl bg-[#13161d] border border-white/10 flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                    Start Tray
                  </span>
                  {activeBoardView.tokens
                    .filter((t) => t.position === 0)
                    .map((t) => {
                      const pal = getPaletteById(t.colorId);
                      return (
                        <div key={t.id} className="flex items-center gap-1.5 text-slate-200 font-medium">
                          <span
                            style={{ backgroundColor: pal.hex }}
                            className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-extrabold text-slate-950"
                          >
                            {(t.name[0] || 'P').toUpperCase()}
                          </span>
                          <span>{t.name}</span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Right Control & Scoreboard Rail */}
            <div className="w-full max-w-[540px] mx-auto lg:mx-0 space-y-3.5">
              {mode === 'online' && roomId && (
                <RoomCodeBar roomId={roomId} gameKey="snakesladders" />
              )}

              {/* Winner Banner OR Active Dice Console */}
              {activeBoardView.winnerName ? (
                <div className="bg-[#13161d] border border-amber-400/40 rounded-2xl p-5 space-y-4 shadow-xl">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                      <Trophy size={22} />
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-amber-300 font-bold">
                        Winner
                      </p>
                      <h2 className="text-xl font-bold text-white leading-tight">
                        {activeBoardView.winnerName}
                      </h2>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300">{activeBoardView.lastEvent}</p>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={activeBoardView.onRematch}
                      disabled={!activeBoardView.canRematch}
                      className="flex-1 h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={16} />
                      <span>{activeBoardView.rematchLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={activeBoardView.onBackToSetup}
                      className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Setup
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                        Active Turn
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span
                          style={{
                            backgroundColor: getPaletteById(activeBoardView.activePlayer?.colorId).hex,
                          }}
                          className="w-3 h-3 rounded-full shrink-0"
                        />
                        <h2 className="text-lg font-bold text-white truncate">
                          {activeBoardView.activePlayer?.name}
                        </h2>
                      </div>
                    </div>

                    <TactileDie
                      value={shownDice}
                      rolling={diceRolling}
                      accentHex={getPaletteById(activeBoardView.activePlayer?.colorId).hex}
                    />
                  </div>

                  <p className="text-xs text-slate-300 bg-[#0a0c10] border border-white/10 rounded-xl px-3.5 py-2.5 min-h-[42px] flex items-center">
                    {activeBoardView.lastEvent}
                  </p>

                  <button
                    type="button"
                    onClick={activeBoardView.onRoll}
                    disabled={!activeBoardView.canUserRoll}
                    className="w-full h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-white/10 disabled:text-slate-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Dices size={18} />
                    <span>
                      {isAnimating
                        ? 'Moving...'
                        : activeBoardView.isBotThinking
                          ? `${activeBoardView.activePlayer?.name} is rolling...`
                          : activeBoardView.canUserRoll
                            ? 'Roll Dice'
                            : `Waiting for ${activeBoardView.activePlayer?.name}...`}
                    </span>
                  </button>
                </div>
              )}

              {/* Standings / Player List */}
              <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Players
                  </span>
                  <span className="text-[11px] text-slate-500">Exact 100 wins · 6 = bonus roll</span>
                </div>

                <div className="space-y-2">
                  {activeBoardView.tokens.map((token) => {
                    const pal = getPaletteById(token.colorId);
                    const isWinner = activeBoardView.winnerName === token.name && token.position === 100;
                    return (
                      <div
                        key={token.id}
                        className={`flex items-center justify-between px-3 py-2.5 rounded-xl border transition-colors ${
                          token.isCurrentTurn
                            ? 'bg-white/[0.06] border-white/25'
                            : 'bg-[#0a0c10] border-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            style={{ backgroundColor: pal.hex }}
                            className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px] font-extrabold text-slate-950"
                          >
                            {(token.name[0] || 'P').toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                              <span>{token.name}</span>
                              {token.isBot && (
                                <span className="text-[10px] font-mono text-amber-300/90">CPU</span>
                              )}
                              {isWinner && <Crown size={13} className="text-amber-300 shrink-0" />}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-bold text-slate-300 shrink-0">
                          {token.position === 0 ? 'Start' : `Sq ${token.position}`}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Legend + Secondary Controls */}
                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                  <span>8 Ladders · 8 Snakes</span>
                  <button
                    type="button"
                    onClick={activeBoardView.onBackToSetup}
                    className="text-slate-400 hover:text-white font-semibold cursor-pointer"
                  >
                    {mode === 'offline' ? 'Change Players' : 'Leave Room'}
                  </button>
                </div>
              </div>

              {onlineError && (
                <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3.5 py-2.5">
                  {onlineError}
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

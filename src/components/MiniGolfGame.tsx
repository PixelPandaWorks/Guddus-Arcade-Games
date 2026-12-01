import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Flag,
  LogOut,
  Play,
  Plus,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BALL_RADIUS,
  COURSE_HEIGHT,
  COURSE_WIDTH,
  CUP_RADIUS,
  MAX_STROKES_PER_HOLE,
  MINI_GOLF_HOLES,
  MiniGolfHole,
  PLAYER_BALL_PALETTE,
  TOTAL_COURSE_PAR,
} from '../data/miniGolfCourses';
import {
  BallPhysicsState,
  computeCpuPuttVector,
  formatParDelta,
  getMovingGateRect,
  MAX_PUTT_SPEED,
  stepBallPhysics,
} from '../utils/miniGolfPhysics';
import { useTabletopAudio } from '../utils/tabletopAudio';
import {
  DaylightOnlinePanel,
  generateRoomCode,
  RoomCodeBar,
  useTabletopAuth,
} from './DaylightOnlinePanel';

type PlayMode = 'pass' | 'ai' | 'online';

interface GolfPlayerConfig {
  id: string;
  name: string;
  isBot: boolean;
  colorIndex: number;
}

interface StoredBall {
  x: number;
  y: number;
  sunk: boolean;
  strokes: number;
}

interface LastShotVector {
  playerId: string;
  hole: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  seq: number;
}

interface OnlineMiniGolfDoc {
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  botIds: string[];
  botNames: Record<string, string>;
  turnOrder: string[];
  playerColors: Record<string, string>;
  currentHole: number;
  turnIndex: number;
  balls: Record<string, StoredBall>;
  lastShot: LastShotVector | null;
  scorecard: Record<string, (number | null)[]>;
  holeSummary: boolean;
  winnerIds: string[];
  matchNumber: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface MiniGolfGameProps {
  initialJoinId?: string | null;
}

function createInitialBalls(ids: string[], hole: MiniGolfHole): Record<string, StoredBall> {
  const map: Record<string, StoredBall> = {};
  ids.forEach((id) => {
    map[id] = { x: hole.tee.x, y: hole.tee.y, sunk: false, strokes: 0 };
  });
  return map;
}

function createInitialScorecard(ids: string[]): Record<string, (number | null)[]> {
  const card: Record<string, (number | null)[]> = {};
  ids.forEach((id) => {
    card[id] = Array.from({ length: MINI_GOLF_HOLES.length }, () => null);
  });
  return card;
}

function findNextUnsunkIndex(
  turnOrder: string[],
  balls: Record<string, StoredBall>,
  currentIdx: number
): number {
  const count = turnOrder.length;
  for (let offset = 1; offset <= count; offset++) {
    const idx = (currentIdx + offset) % count;
    const b = balls[turnOrder[idx]];
    if (b && !b.sunk && b.strokes < MAX_STROKES_PER_HOLE) return idx;
  }
  return -1;
}

function computeWinners(turnOrder: string[], scorecard: Record<string, (number | null)[]>): string[] {
  let best = Infinity;
  const totals: Record<string, number> = {};
  for (const id of turnOrder) {
    const sum = (scorecard[id] || []).reduce<number>((a, v) => a + (v ?? 0), 0);
    totals[id] = sum;
    if (sum < best) best = sum;
  }
  return turnOrder.filter((id) => totals[id] === best);
}

export default function MiniGolfGame({ initialJoinId }: MiniGolfGameProps) {
  const { muted, toggleMute, audio } = useTabletopAudio();
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();

  const [mode, setMode] = useState<PlayMode>(initialJoinId ? 'online' : 'ai');
  const [showScorecard, setShowScorecard] = useState(false);

  // Offline setup state (2 to 4 players)
  const [offlineStarted, setOfflineStarted] = useState(false);
  const [offlinePlayers, setOfflinePlayers] = useState<GolfPlayerConfig[]>([
    { id: 'p1', name: 'Player 1', isBot: false, colorIndex: 0 },
    { id: 'cpu1', name: 'CPU Rory', isBot: true, colorIndex: 1 },
  ]);

  // Offline match state
  const [offlineHole, setOfflineHole] = useState(0);
  const [offlineTurnIdx, setOfflineTurnIdx] = useState(0);
  const [offlineBalls, setOfflineBalls] = useState<Record<string, StoredBall>>(() =>
    createInitialBalls(['p1', 'cpu1'], MINI_GOLF_HOLES[0])
  );
  const [offlineScorecard, setOfflineScorecard] = useState<Record<string, (number | null)[]>>(() =>
    createInitialScorecard(['p1', 'cpu1'])
  );
  const [offlineHoleSummary, setOfflineHoleSummary] = useState(false);
  const [offlineFinished, setOfflineFinished] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string>('Drag back from your ball to aim and putt.');

  // Online state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineMiniGolfDoc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const lastAnimatedSeqRef = useRef<number>(0);

  // Canvas + interactive physics refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeBallPhysRef = useRef<BallPhysicsState | null>(null);
  const activeShotPlayerRef = useRef<string | null>(null);
  const isAnimatingShotRef = useRef<boolean>(false);
  const shotObserverModeRef = useRef<boolean>(false);
  const courseTimeRef = useRef<number>(0);

  // Pull-back drag aiming state
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    anchorX: number;
    anchorY: number;
    currX: number;
    currY: number;
  }>({ active: false, pointerId: -1, anchorX: 0, anchorY: 0, currX: 0, currY: 0 });
  const [powerPct, setPowerPct] = useState<number>(0);

  // Mode switching presets
  const handleModeChange = (nextMode: PlayMode) => {
    audio.playClick();
    setMode(nextMode);
    setShowScorecard(false);
    isAnimatingShotRef.current = false;
    activeBallPhysRef.current = null;
    if (nextMode === 'pass') {
      setRoomId(null);
      setOnlineDoc(null);
      setOfflineStarted(false);
      setOfflinePlayers([
        { id: 'p1', name: 'Player 1', isBot: false, colorIndex: 0 },
        { id: 'p2', name: 'Player 2', isBot: false, colorIndex: 1 },
      ]);
    } else if (nextMode === 'ai') {
      setRoomId(null);
      setOnlineDoc(null);
      setOfflineStarted(false);
      setOfflinePlayers([
        { id: 'p1', name: 'You', isBot: false, colorIndex: 0 },
        { id: 'cpu1', name: 'CPU Rory', isBot: true, colorIndex: 1 },
      ]);
    }
  };

  const addOfflinePlayer = (asBot: boolean) => {
    if (offlinePlayers.length >= 4) return;
    audio.playClick();
    const nextIdx = offlinePlayers.length;
    const cpuNames = ['CPU Rory', 'CPU Maya', 'CPU Tiger'];
    const botCount = offlinePlayers.filter((p) => p.isBot).length;
    const humanCount = offlinePlayers.filter((p) => !p.isBot).length;
    setOfflinePlayers((prev) => [
      ...prev,
      {
        id: asBot ? `cpu_${Date.now()}_${nextIdx}` : `p_${Date.now()}_${nextIdx}`,
        name: asBot ? cpuNames[botCount % cpuNames.length] : `Player ${humanCount + 1}`,
        isBot: asBot,
        colorIndex: nextIdx,
      },
    ]);
  };

  const removeOfflinePlayer = (id: string) => {
    if (offlinePlayers.length <= 2) return;
    audio.playClick();
    setOfflinePlayers((prev) =>
      prev.filter((p) => p.id !== id).map((p, idx) => ({ ...p, colorIndex: idx }))
    );
  };

  const startOfflineCourse = () => {
    audio.playClick();
    const ids = offlinePlayers.map((p) => p.id);
    setOfflineHole(0);
    setOfflineTurnIdx(0);
    setOfflineBalls(createInitialBalls(ids, MINI_GOLF_HOLES[0]));
    setOfflineScorecard(createInitialScorecard(ids));
    setOfflineHoleSummary(false);
    setOfflineFinished(false);
    setOfflineStarted(true);
    setStatusBanner('Hole 1 · Drag backward from your ball to aim and release to putt.');
  };

  // Online Firestore listener
  useEffect(() => {
    if (!roomId || !user) return;
    const ref = doc(db, 'minigolf_games', roomId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setOnlineError('Room not found or closed.');
          setRoomId(null);
          setOnlineDoc(null);
          return;
        }
        const data = snap.data() as OnlineMiniGolfDoc;
        setOnlineDoc(data);

        // Trigger smooth local playback when another player commits a shot
        if (
          data.status === 'playing' &&
          data.lastShot &&
          data.lastShot.seq > lastAnimatedSeqRef.current &&
          data.lastShot.hole === data.currentHole
        ) {
          lastAnimatedSeqRef.current = data.lastShot.seq;
          if (!isAnimatingShotRef.current) {
            const shot = data.lastShot;
            activeShotPlayerRef.current = shot.playerId;
            shotObserverModeRef.current = true;
            activeBallPhysRef.current = {
              x: shot.startX,
              y: shot.startY,
              vx: shot.vx,
              vy: shot.vy,
              startX: shot.startX,
              startY: shot.startY,
              moving: true,
              sunk: false,
              waterHazard: false,
            };
            isAnimatingShotRef.current = true;
            const speedRatio = Math.hypot(shot.vx, shot.vy) / MAX_PUTT_SPEED;
            audio.playPutt(speedRatio);
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `minigolf_games/${roomId}`);
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user]);

  const handleCreateOnlineRoom = async (desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const code = generateRoomCode();
      const payload: OnlineMiniGolfDoc = {
        status: 'waiting',
        hostId: uid,
        playerIds: [uid],
        playerNames: { [uid]: name },
        botIds: [],
        botNames: {},
        turnOrder: [uid],
        playerColors: { [uid]: '0' },
        currentHole: 0,
        turnIndex: 0,
        balls: createInitialBalls([uid], MINI_GOLF_HOLES[0]),
        lastShot: null,
        scorecard: createInitialScorecard([uid]),
        holeSummary: false,
        winnerIds: [],
        matchNumber: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'minigolf_games', code), payload);
      audio.playClick();
      lastAnimatedSeqRef.current = 0;
      setRoomId(code);
    } catch (err) {
      setOnlineError('Could not create Mini Golf room.');
      handleFirestoreError(err, OperationType.CREATE, 'minigolf_games');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinOnlineRoom = async (code: string, desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const ref = doc(db, 'minigolf_games', code);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        setOnlineError(`Room ${code} does not exist.`);
        setOnlineBusy(false);
        return;
      }
      const existing = snap.data() as OnlineMiniGolfDoc;
      if (existing.playerIds.includes(uid)) {
        lastAnimatedSeqRef.current = existing.lastShot?.seq || 0;
        setRoomId(code);
        setOnlineBusy(false);
        return;
      }
      const totalPlayers = existing.playerIds.length + existing.botIds.length;
      if (existing.status !== 'waiting' || totalPlayers >= 4) {
        setOnlineError('This room is full or already playing.');
        setOnlineBusy(false);
        return;
      }
      const nextColor = String(totalPlayers % PLAYER_BALL_PALETTE.length);
      await updateDoc(ref, {
        playerIds: [...existing.playerIds, uid],
        playerNames: { ...existing.playerNames, [uid]: name },
        playerColors: { ...existing.playerColors, [uid]: nextColor },
        updatedAt: serverTimestamp(),
      });
      audio.playClick();
      lastAnimatedSeqRef.current = existing.lastShot?.seq || 0;
      setRoomId(code);
    } catch (err) {
      setOnlineError('Unable to join room.');
      handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${code}`);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleOnlineAddBot = async () => {
    if (!roomId || !onlineDoc || !user || onlineDoc.hostId !== user.uid) return;
    const total = onlineDoc.playerIds.length + onlineDoc.botIds.length;
    if (total >= 4) return;
    const cpuNames = ['CPU Rory', 'CPU Maya', 'CPU Tiger'];
    const botId = `bot_${onlineDoc.botIds.length + 1}_${Date.now().toString().slice(-4)}`;
    const botName = cpuNames[onlineDoc.botIds.length % cpuNames.length];
    try {
      audio.playClick();
      await updateDoc(doc(db, 'minigolf_games', roomId), {
        botIds: [...onlineDoc.botIds, botId],
        botNames: { ...onlineDoc.botNames, [botId]: botName },
        playerColors: { ...onlineDoc.playerColors, [botId]: String(total % 4) },
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${roomId}`);
    }
  };

  const handleOnlineRemoveBot = async (botId: string) => {
    if (!roomId || !onlineDoc || !user || onlineDoc.hostId !== user.uid) return;
    const nextBotIds = onlineDoc.botIds.filter((id) => id !== botId);
    const nextBotNames = { ...onlineDoc.botNames };
    delete nextBotNames[botId];
    try {
      audio.playClick();
      await updateDoc(doc(db, 'minigolf_games', roomId), {
        botIds: nextBotIds,
        botNames: nextBotNames,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${roomId}`);
    }
  };

  const handleOnlineStartCourse = async (isRematch = false) => {
    if (!roomId || !onlineDoc || !user || onlineDoc.hostId !== user.uid) return;
    const allIds = [...onlineDoc.playerIds, ...onlineDoc.botIds];
    if (allIds.length < 2) return;
    const colors: Record<string, string> = {};
    allIds.forEach((id, idx) => {
      colors[id] = String(idx % 4);
    });
    try {
      audio.playClick();
      lastAnimatedSeqRef.current = 0;
      await updateDoc(doc(db, 'minigolf_games', roomId), {
        status: 'playing',
        turnOrder: allIds,
        playerColors: colors,
        currentHole: 0,
        turnIndex: 0,
        balls: createInitialBalls(allIds, MINI_GOLF_HOLES[0]),
        lastShot: null,
        scorecard: createInitialScorecard(allIds),
        holeSummary: false,
        winnerIds: [],
        matchNumber: isRematch ? onlineDoc.matchNumber + 1 : onlineDoc.matchNumber,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${roomId}`);
    }
  };

  // Unified game snapshot for rendering & turn logic
  const isOnlineActive = mode === 'online' && Boolean(roomId && onlineDoc);

  const activeGame = useMemo(() => {
    if (isOnlineActive && onlineDoc) {
      const players: GolfPlayerConfig[] = onlineDoc.turnOrder.map((id, idx) => ({
        id,
        name: onlineDoc.playerNames[id] || onlineDoc.botNames[id] || `Player ${idx + 1}`,
        isBot: onlineDoc.botIds.includes(id),
        colorIndex: Number(onlineDoc.playerColors[id] ?? idx) % PLAYER_BALL_PALETTE.length,
      }));
      return {
        isPlaying: onlineDoc.status === 'playing',
        isFinished: onlineDoc.status === 'finished',
        players,
        holeIndex: onlineDoc.currentHole,
        turnIndex: onlineDoc.turnIndex,
        balls: onlineDoc.balls,
        scorecard: onlineDoc.scorecard,
        holeSummary: onlineDoc.holeSummary,
        winnerIds: onlineDoc.winnerIds,
      };
    }

    const turnOrder = offlinePlayers.map((p) => p.id);
    return {
      isPlaying: offlineStarted && !offlineFinished,
      isFinished: offlineStarted && offlineFinished,
      players: offlinePlayers,
      holeIndex: offlineHole,
      turnIndex: offlineTurnIdx,
      balls: offlineBalls,
      scorecard: offlineScorecard,
      holeSummary: offlineHoleSummary,
      winnerIds: offlineFinished ? computeWinners(turnOrder, offlineScorecard) : [],
    };
  }, [
    isOnlineActive,
    onlineDoc,
    offlinePlayers,
    offlineStarted,
    offlineFinished,
    offlineHole,
    offlineTurnIdx,
    offlineBalls,
    offlineScorecard,
    offlineHoleSummary,
  ]);

  const currentHoleObj = MINI_GOLF_HOLES[activeGame.holeIndex] || MINI_GOLF_HOLES[0];
  const activeTurnPlayer = activeGame.players[activeGame.turnIndex] || activeGame.players[0];

  const canHumanAimNow = (() => {
    if (!activeGame.isPlaying || activeGame.holeSummary) return false;
    if (isAnimatingShotRef.current) return false;
    if (!activeTurnPlayer) return false;
    if (activeTurnPlayer.isBot) return false;
    if (isOnlineActive) {
      return Boolean(user && activeTurnPlayer.id === user.uid);
    }
    return true;
  })();

  // Commit finished shot (for local human, local bot, online human, or host-run online bot)
  const commitShotResult = async (
    shooterId: string,
    settledBall: BallPhysicsState,
    shotMeta: { startX: number; startY: number; vx: number; vy: number }
  ) => {
    const holeIdx = activeGame.holeIndex;
    const prevBall = activeGame.balls[shooterId];
    if (!prevBall) return;

    const penalty = settledBall.waterHazard ? 1 : 0;
    const nextStrokes = Math.min(MAX_STROKES_PER_HOLE, prevBall.strokes + 1 + penalty);
    const reachedMax = !settledBall.sunk && nextStrokes >= MAX_STROKES_PER_HOLE;
    const isBallDone = settledBall.sunk || reachedMax;

    const nextBalls: Record<string, StoredBall> = {
      ...activeGame.balls,
      [shooterId]: {
        x: Math.round(settledBall.x * 10) / 10,
        y: Math.round(settledBall.y * 10) / 10,
        sunk: isBallDone,
        strokes: nextStrokes,
      },
    };

    const nextScorecard: Record<string, (number | null)[]> = {};
    for (const p of activeGame.players) {
      nextScorecard[p.id] = [...(activeGame.scorecard[p.id] || Array(9).fill(null))];
    }
    if (isBallDone) {
      nextScorecard[shooterId][holeIdx] = nextStrokes;
    }

    const turnOrder = activeGame.players.map((p) => p.id);
    const nextTurnIdx = findNextUnsunkIndex(turnOrder, nextBalls, activeGame.turnIndex);
    const allDoneOnHole = nextTurnIdx === -1;

    if (settledBall.sunk) {
      const par = MINI_GOLF_HOLES[holeIdx].par;
      const diff = nextStrokes - par;
      const callout =
        nextStrokes === 1
          ? 'Hole in One!'
          : diff <= -2
            ? 'Eagle!'
            : diff === -1
              ? 'Birdie!'
              : diff === 0
                ? 'Par!'
                : diff === 1
                  ? 'Bogey'
                  : `+${diff}`;
      setStatusBanner(`${activeTurnPlayer?.name || 'Player'} sunk it in ${nextStrokes} (${callout})`);
    } else if (settledBall.waterHazard) {
      setStatusBanner(`Water hazard! +1 penalty stroke for ${activeTurnPlayer?.name || 'Player'}.`);
    } else if (reachedMax) {
      setStatusBanner(`${activeTurnPlayer?.name || 'Player'} reached max ${MAX_STROKES_PER_HOLE} strokes.`);
    } else {
      const nextPlayerName = activeGame.players[nextTurnIdx]?.name || 'Next player';
      setStatusBanner(`${nextPlayerName}'s turn to putt.`);
    }

    if (isOnlineActive && roomId && onlineDoc) {
      const nextSeq = (onlineDoc.lastShot?.seq || 0) + 1;
      lastAnimatedSeqRef.current = nextSeq;
      const isFinalHole = holeIdx === MINI_GOLF_HOLES.length - 1;
      const finishNow = allDoneOnHole && isFinalHole;
      try {
        await updateDoc(doc(db, 'minigolf_games', roomId), {
          status: finishNow ? 'finished' : 'playing',
          turnIndex: allDoneOnHole ? 0 : nextTurnIdx,
          balls: nextBalls,
          lastShot: {
            playerId: shooterId,
            hole: holeIdx,
            startX: Math.round(shotMeta.startX * 10) / 10,
            startY: Math.round(shotMeta.startY * 10) / 10,
            vx: Math.round(shotMeta.vx * 10) / 10,
            vy: Math.round(shotMeta.vy * 10) / 10,
            seq: nextSeq,
          },
          scorecard: nextScorecard,
          holeSummary: allDoneOnHole && !isFinalHole,
          winnerIds: finishNow ? computeWinners(turnOrder, nextScorecard) : [],
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${roomId}`);
      }
      if (finishNow) audio.playWin();
    } else {
      setOfflineBalls(nextBalls);
      setOfflineScorecard(nextScorecard);
      if (allDoneOnHole) {
        if (holeIdx === MINI_GOLF_HOLES.length - 1) {
          audio.playWin();
          setOfflineFinished(true);
        } else {
          setOfflineHoleSummary(true);
        }
      } else {
        setOfflineTurnIdx(nextTurnIdx);
      }
    }
  };

  // Store latest commitShotResult in ref so animation loop always uses fresh state
  const commitShotRef = useRef(commitShotResult);
  commitShotRef.current = commitShotResult;

  const launchShot = (shooterId: string, vx: number, vy: number) => {
    const stored = activeGame.balls[shooterId];
    if (!stored || stored.sunk) return;
    activeShotPlayerRef.current = shooterId;
    shotObserverModeRef.current = false;
    activeBallPhysRef.current = {
      x: stored.x,
      y: stored.y,
      vx,
      vy,
      startX: stored.x,
      startY: stored.y,
      moving: true,
      sunk: false,
      waterHazard: false,
    };
    isAnimatingShotRef.current = true;
    const ratio = Math.min(1, Math.hypot(vx, vy) / MAX_PUTT_SPEED);
    audio.playPutt(ratio);
  };

  // Advance to next hole
  const handleAdvanceHole = async () => {
    const nextHole = activeGame.holeIndex + 1;
    if (nextHole >= MINI_GOLF_HOLES.length) return;
    audio.playClick();
    const ids = activeGame.players.map((p) => p.id);
    const freshBalls = createInitialBalls(ids, MINI_GOLF_HOLES[nextHole]);

    if (isOnlineActive && roomId) {
      try {
        await updateDoc(doc(db, 'minigolf_games', roomId), {
          currentHole: nextHole,
          turnIndex: 0,
          balls: freshBalls,
          lastShot: null,
          holeSummary: false,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${roomId}`);
      }
    } else {
      setOfflineHole(nextHole);
      setOfflineTurnIdx(0);
      setOfflineBalls(freshBalls);
      setOfflineHoleSummary(false);
      setStatusBanner(`Hole ${nextHole + 1} · ${MINI_GOLF_HOLES[nextHole].name} (Par ${MINI_GOLF_HOLES[nextHole].par})`);
    }
  };

  // CPU Golfer auto-putt (offline OR online hosted by room creator)
  useEffect(() => {
    if (!activeGame.isPlaying || activeGame.holeSummary) return;
    if (!activeTurnPlayer || !activeTurnPlayer.isBot) return;
    if (isOnlineActive && (!user || !onlineDoc || onlineDoc.hostId !== user.uid)) return;

    const timer = window.setTimeout(() => {
      if (isAnimatingShotRef.current) return;
      const b = activeGame.balls[activeTurnPlayer.id];
      if (!b || b.sunk) return;
      const { vx, vy } = computeCpuPuttVector({ x: b.x, y: b.y }, currentHoleObj);
      launchShot(activeTurnPlayer.id, vx, vy);
    }, 850);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeGame.isPlaying,
    activeGame.holeSummary,
    activeGame.holeIndex,
    activeGame.turnIndex,
    activeTurnPlayer?.id,
    isOnlineActive,
    onlineDoc?.lastShot?.seq,
  ]);

  // Ref snapshot for Canvas render loop so rAF runs continuously at 60fps without teardown
  const renderStateRef = useRef({
    hole: currentHoleObj,
    players: activeGame.players,
    balls: activeGame.balls,
    activeTurnId: activeTurnPlayer?.id || '',
    canAim: canHumanAimNow,
  });
  renderStateRef.current = {
    hole: currentHoleObj,
    players: activeGame.players,
    balls: activeGame.balls,
    activeTurnId: activeTurnPlayer?.id || '',
    canAim: canHumanAimNow,
  };

  // Main Canvas Physics + Daylight Render Loop
  useEffect(() => {
    if (!activeGame.isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      courseTimeRef.current += dt;

      const { hole, players, balls, activeTurnId } = renderStateRef.current;

      // Step physics if a shot is in motion
      if (isAnimatingShotRef.current && activeBallPhysRef.current) {
        const phys = activeBallPhysRef.current;
        const shotStart = {
          startX: phys.startX,
          startY: phys.startY,
          vx: phys.vx,
          vy: phys.vy,
        };
        const ev = stepBallPhysics(phys, hole, dt, courseTimeRef.current);
        if (ev.bounced) audio.playBounce(ev.bounceIntensity);
        if (ev.water) audio.playWater();
        if (ev.sunk) audio.playCupSink();

        if (ev.settled) {
          isAnimatingShotRef.current = false;
          const shooterId = activeShotPlayerRef.current;
          const isObserver = shotObserverModeRef.current;
          activeBallPhysRef.current = null;
          activeShotPlayerRef.current = null;

          if (!isObserver && shooterId) {
            commitShotRef.current(shooterId, phys, shotStart);
          }
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = COURSE_WIDTH * dpr;
          const targetH = COURSE_HEIGHT * dpr;
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          ctx.save();
          ctx.scale(dpr, dpr);

          // 1. Deep lush rough turf surround
          ctx.fillStyle = '#0f3a23';
          ctx.fillRect(0, 0, COURSE_WIDTH, COURSE_HEIGHT);

          // Subtle diagonal mower pattern on surround
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          for (let x = -COURSE_HEIGHT; x < COURSE_WIDTH + COURSE_HEIGHT; x += 48) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x + 24, 0);
            ctx.lineTo(x + 24 + COURSE_HEIGHT, COURSE_HEIGHT);
            ctx.lineTo(x + COURSE_HEIGHT, COURSE_HEIGHT);
            ctx.closePath();
            ctx.fill();
          }

          // 2. Outer cedar wooden border frame
          const b = hole.bounds;
          const framePad = 14;
          ctx.fillStyle = '#5c280b';
          ctx.beginPath();
          ctx.roundRect(b.x - framePad, b.y - framePad, b.w + framePad * 2, b.h + framePad * 2, 16);
          ctx.fill();

          ctx.fillStyle = '#92400E';
          ctx.beginPath();
          ctx.roundRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20, 12);
          ctx.fill();

          // 3. Classic manicured fairway grass with alternating mower stripes
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(b.x, b.y, b.w, b.h, 6);
          ctx.clip();

          ctx.fillStyle = '#18803d';
          ctx.fillRect(b.x, b.y, b.w, b.h);

          const stripeW = 36;
          ctx.fillStyle = '#146b33';
          for (let sx = b.x; sx < b.x + b.w; sx += stripeW * 2) {
            ctx.fillRect(sx, b.y, stripeW, b.h);
          }

          // 4. Warm Sand Bunkers
          for (const s of hole.sand) {
            ctx.fillStyle = '#d4a94e';
            ctx.beginPath();
            ctx.roundRect(s.x, s.y, s.w, s.h, 14);
            ctx.fill();
            ctx.strokeStyle = '#92400e';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // 5. Water Hazards
          for (const w of hole.water) {
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(w.x, w.y, w.w, w.h);
            ctx.strokeStyle = '#0369a1';
            ctx.lineWidth = 3;
            ctx.strokeRect(w.x, w.y, w.w, w.h);
            // Soft water ripple lines
            ctx.strokeStyle = 'rgba(224,242,254,0.4)';
            ctx.lineWidth = 1.5;
            const waveShift = (courseTimeRef.current * 14) % 36;
            for (let wy = w.y + 18; wy < w.y + w.h - 10; wy += 24) {
              ctx.beginPath();
              ctx.moveTo(w.x + 12 + waveShift * 0.4, wy);
              ctx.lineTo(w.x + Math.min(w.w - 14, 56 + waveShift * 0.4), wy);
              ctx.stroke();
            }
          }

          // 6. Tee Mat
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.roundRect(hole.tee.x - 18, hole.tee.y - 24, 36, 48, 8);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // 7. Internal Cedar Walls
          for (const wall of hole.walls) {
            ctx.fillStyle = '#78350F';
            ctx.beginPath();
            ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 5);
            ctx.fill();
            ctx.fillStyle = '#B45309';
            ctx.beginPath();
            ctx.roundRect(wall.x + 2, wall.y + 2, wall.w - 4, wall.h - 4, 4);
            ctx.fill();
          }

          // 8. Moving Cedar Gates
          for (const gate of hole.movingGates) {
            const rect = getMovingGateRect(gate, courseTimeRef.current);
            // Track groove
            ctx.strokeStyle = 'rgba(15,23,42,0.25)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(gate.x + gate.w / 2, gate.minY);
            ctx.lineTo(gate.x + gate.w / 2, gate.maxY + gate.h);
            ctx.stroke();

            ctx.fillStyle = '#92400E';
            ctx.beginPath();
            ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 5);
            ctx.fill();
            ctx.strokeStyle = '#FEF3C7';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // 9. Angled Bank Segments
          for (const seg of hole.segments) {
            ctx.strokeStyle = '#78350F';
            ctx.lineWidth = 12;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();

            ctx.strokeStyle = '#D97706';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();
          }

          // 10. Round Cedar Bumpers
          for (const bmp of hole.bumpers) {
            ctx.fillStyle = 'rgba(15,23,42,0.2)';
            ctx.beginPath();
            ctx.arc(bmp.x + 3, bmp.y + 4, bmp.r, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#B45309';
            ctx.beginPath();
            ctx.arc(bmp.x, bmp.y, bmp.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#78350F';
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.fillStyle = '#F59E0B';
            ctx.beginPath();
            ctx.arc(bmp.x - bmp.r * 0.2, bmp.y - bmp.r * 0.2, bmp.r * 0.35, 0, Math.PI * 2);
            ctx.fill();
          }

          // 11. Cup & Flagstick
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.arc(hole.cup.x, hole.cup.y, CUP_RADIUS, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          // Flagpole & crimson pennant
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(hole.cup.x, hole.cup.y);
          ctx.lineTo(hole.cup.x, hole.cup.y - 38);
          ctx.stroke();

          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.moveTo(hole.cup.x, hole.cup.y - 38);
          ctx.lineTo(hole.cup.x + 22, hole.cup.y - 30);
          ctx.lineTo(hole.cup.x, hole.cup.y - 22);
          ctx.closePath();
          ctx.fill();

          // 12. Aiming Trajectory Line & Pull-back Guide
          if (dragRef.current.active) {
            const activeBall = balls[activeTurnId];
            if (activeBall && !activeBall.sunk) {
              const pullX = dragRef.current.anchorX - dragRef.current.currX;
              const pullY = dragRef.current.anchorY - dragRef.current.currY;
              const pullDist = Math.hypot(pullX, pullY);
              if (pullDist > 6) {
                const maxPull = 150;
                const clampedPull = Math.min(maxPull, pullDist);
                const power = clampedPull / maxPull;
                const ux = pullX / pullDist;
                const uy = pullY / pullDist;

                // Dotted forward aim line
                const aimLen = 40 + power * 185;
                ctx.save();
                ctx.setLineDash([7, 7]);
                ctx.strokeStyle = power > 0.78 ? '#DC2626' : power > 0.45 ? '#FACC15' : '#FFFFFF';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(activeBall.x, activeBall.y);
                ctx.lineTo(activeBall.x + ux * aimLen, activeBall.y + uy * aimLen);
                ctx.stroke();
                ctx.restore();

                // Pull-back tension line behind ball
                ctx.strokeStyle = 'rgba(255,255,255,0.55)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(activeBall.x, activeBall.y);
                ctx.lineTo(activeBall.x - ux * clampedPull * 0.55, activeBall.y - uy * clampedPull * 0.55);
                ctx.stroke();
              }
            }
          }

          // 13. Player Balls
          players.forEach((p) => {
            const stored = balls[p.id];
            if (!stored || stored.sunk) return;

            const isMovingThis =
              isAnimatingShotRef.current &&
              activeShotPlayerRef.current === p.id &&
              activeBallPhysRef.current;

            const bx = isMovingThis ? activeBallPhysRef.current!.x : stored.x;
            const by = isMovingThis ? activeBallPhysRef.current!.y : stored.y;
            const palette = PLAYER_BALL_PALETTE[p.colorIndex % PLAYER_BALL_PALETTE.length];
            const isCurrentTurn = p.id === activeTurnId;

            // Active turn crisp highlight ring
            if (isCurrentTurn && !isAnimatingShotRef.current) {
              ctx.strokeStyle = 'rgba(255,255,255,0.9)';
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(bx, by, BALL_RADIUS + 5, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Ground shadow
            ctx.fillStyle = 'rgba(15,23,42,0.28)';
            ctx.beginPath();
            ctx.arc(bx + 2, by + 3, BALL_RADIUS, 0, Math.PI * 2);
            ctx.fill();

            // Golf ball body
            ctx.fillStyle = palette.fill;
            ctx.beginPath();
            ctx.arc(bx, by, BALL_RADIUS, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = palette.stroke;
            ctx.lineWidth = 2;
            ctx.stroke();

            // Specular highlight dot
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            ctx.beginPath();
            ctx.arc(bx - 3, by - 3, 2.5, 0, Math.PI * 2);
            ctx.fill();
          });

          ctx.restore(); // end fairway clip
          ctx.restore(); // end DPR scale
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGame.isPlaying]);

  // Pointer helpers mapping client coordinates to logical 800x480 space
  const getLogicalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * COURSE_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * COURSE_HEIGHT,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canHumanAimNow || !activeTurnPlayer) return;
    const pos = getLogicalCoords(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      anchorX: pos.x,
      anchorY: pos.y,
      currX: pos.x,
      currY: pos.y,
    };
    setPowerPct(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const pos = getLogicalCoords(e);
    dragRef.current.currX = pos.x;
    dragRef.current.currY = pos.y;
    const dist = Math.hypot(dragRef.current.anchorX - pos.x, dragRef.current.anchorY - pos.y);
    setPowerPct(Math.min(100, Math.round((dist / 150) * 100)));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const pos = getLogicalCoords(e);
    const pullX = dragRef.current.anchorX - pos.x;
    const pullY = dragRef.current.anchorY - pos.y;
    const dist = Math.hypot(pullX, pullY);

    dragRef.current.active = false;
    dragRef.current.pointerId = -1;
    setPowerPct(0);

    if (dist < 8 || !activeTurnPlayer) return;
    const power = Math.min(1, dist / 150);
    const speed = power * MAX_PUTT_SPEED;
    const vx = (pullX / dist) * speed;
    const vy = (pullY / dist) * speed;
    launchShot(activeTurnPlayer.id, vx, vy);
  };

  const getPlayerTotalStrokes = (id: string) =>
    (activeGame.scorecard[id] || []).reduce<number>((sum, s) => sum + (s ?? 0), 0);

  const getPlayerCompletedPar = (id: string) =>
    (activeGame.scorecard[id] || []).reduce<number>(
      (sum, s, idx) => sum + (s !== null ? MINI_GOLF_HOLES[idx].par : 0),
      0
    );

  const activeBallStrokes = activeTurnPlayer
    ? (activeGame.balls[activeTurnPlayer.id]?.strokes ?? 0) + 1
    : 1;

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-white font-tabletop overflow-y-auto select-none">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-16">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 pr-14 border-b border-white/10">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Mini Golf
            </h1>
            <p className="text-xs font-medium text-slate-400 font-mono-tabular">
              9-Hole Classic Course · Par {TOTAL_COURSE_PAR} · {mode === 'online' ? 'Online' : mode === 'ai' ? 'vs. Computer' : 'Pass & Play'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(activeGame.isPlaying || activeGame.isFinished) && (
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  setShowScorecard((s) => !s);
                }}
                className="h-9 px-3 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <span>Scorecard</span>
                {showScorecard ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            )}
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

        {/* Mode Selector */}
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
        </div>

        {/* OFFLINE LOBBY SETUP (2 to 4 players) */}
        {mode !== 'online' && !offlineStarted && (
          <div className="max-w-xl mx-auto bg-[#13161d] border border-white/10 rounded-2xl shadow-xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">9-Hole Tee Sheet (2–4 Players)</h2>
                <p className="text-xs text-slate-400">Mix local Pass &amp; Play friends and Computer golfers.</p>
              </div>
              <span className="font-mono-tabular text-xs font-bold text-emerald-400">
                {offlinePlayers.length}/4 Golfers
              </span>
            </div>

            <div className="space-y-2.5">
              {offlinePlayers.map((p, idx) => {
                const pal = PLAYER_BALL_PALETTE[p.colorIndex % 4];
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10"
                  >
                    <span
                      className="w-5 h-5 rounded-full shrink-0 border-2"
                      style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                    />
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => {
                        const val = e.target.value.slice(0, 20);
                        setOfflinePlayers((prev) =>
                          prev.map((item) => (item.id === p.id ? { ...item, name: val } : item))
                        );
                      }}
                      className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-white focus:outline-none"
                    />
                    <span className="text-[11px] font-mono-tabular font-semibold text-slate-400">
                      {p.isBot ? 'CPU' : `P${idx + 1}`}
                    </span>
                    {offlinePlayers.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOfflinePlayer(p.id)}
                        aria-label={`Remove ${p.name}`}
                        className="h-7 w-7 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {offlinePlayers.length < 4 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addOfflinePlayer(false)}
                  className="h-9 px-3.5 rounded-xl bg-[#1a1f2b] border border-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Add Human Golfer</span>
                </button>
                <button
                  type="button"
                  onClick={() => addOfflinePlayer(true)}
                  className="h-9 px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-400/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Cpu size={14} />
                  <span>Add CPU Golfer</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={startOfflineCourse}
              className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Flag size={16} />
              <span>Tee Off · Start 9-Hole Match</span>
            </button>
          </div>
        )}

        {/* ONLINE JOIN / CREATE PANEL */}
        {mode === 'online' && !roomId && (
          <div className="max-w-xl mx-auto mt-2">
            <DaylightOnlinePanel
              accentBgClass="bg-emerald-500 text-slate-950"
              accentHoverClass="hover:bg-emerald-400"
              alias={alias}
              onAliasChange={setAlias}
              initialJoinCode={initialJoinId}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateOnlineRoom}
              onJoinRoom={handleJoinOnlineRoom}
            />
          </div>
        )}

        {/* ONLINE ROOM WAITING LOBBY */}
        {isOnlineActive && onlineDoc && onlineDoc.status === 'waiting' && (
          <div className="max-w-xl mx-auto space-y-4">
            <RoomCodeBar roomId={roomId!} gameKey="minigolf" />
            <div className="bg-[#13161d] border border-white/10 rounded-2xl shadow-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Course Lobby (2–4 Players)</h2>
                  <p className="text-xs text-slate-400">Invite friends or add CPU golfers to fill the foursome.</p>
                </div>
                <span className="font-mono-tabular text-xs font-bold text-emerald-400">
                  {onlineDoc.playerIds.length + onlineDoc.botIds.length}/4
                </span>
              </div>

              <div className="space-y-2">
                {onlineDoc.playerIds.map((uid, idx) => {
                  const pal = PLAYER_BALL_PALETTE[idx % 4];
                  return (
                    <div
                      key={uid}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-4 h-4 rounded-full border-2"
                          style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                        />
                        <span className="text-sm font-semibold text-white">
                          {onlineDoc.playerNames[uid]}
                        </span>
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-400">
                        {uid === onlineDoc.hostId ? 'Host' : 'Player'}
                      </span>
                    </div>
                  );
                })}
                {onlineDoc.botIds.map((botId, idx) => {
                  const pal = PLAYER_BALL_PALETTE[(onlineDoc.playerIds.length + idx) % 4];
                  return (
                    <div
                      key={botId}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-4 h-4 rounded-full border-2"
                          style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                        />
                        <span className="text-sm font-semibold text-white">
                          {onlineDoc.botNames[botId]}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono-tabular text-emerald-400 font-semibold">CPU</span>
                        {onlineDoc.hostId === user?.uid && (
                          <button
                            type="button"
                            onClick={() => handleOnlineRemoveBot(botId)}
                            className="h-6 w-6 rounded hover:bg-emerald-500/20 text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {onlineDoc.hostId === user?.uid ? (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {onlineDoc.playerIds.length + onlineDoc.botIds.length < 4 && (
                    <button
                      type="button"
                      onClick={handleOnlineAddBot}
                      className="h-10 px-4 rounded-xl bg-[#1a1f2b] border border-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Cpu size={14} />
                      <span>Add CPU Golfer</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={onlineDoc.playerIds.length + onlineDoc.botIds.length < 2}
                    onClick={() => handleOnlineStartCourse(false)}
                    className="flex-1 h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play size={15} />
                    <span>Start 9-Hole Round</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs text-center text-slate-400 pt-1">
                  Waiting for the host to start the match...
                </p>
              )}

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
          </div>
        )}

        {/* ACTIVE 9-HOLE COURSE GAMEPLAY */}
        {activeGame.isPlaying && (
          <div className="space-y-4">
            {isOnlineActive && roomId && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono-tabular font-semibold text-slate-400">
                  Room {roomId}
                </span>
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
            )}

            {/* Compact Top Course HUD */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center font-mono-tabular font-extrabold text-sm">
                  #{currentHoleObj.number}
                </div>
                <div>
                  <div className="text-sm sm:text-base font-extrabold text-white">
                    {currentHoleObj.name}
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-slate-400">
                    Hole {currentHoleObj.number}/9 · Par {currentHoleObj.par} · Stroke {Math.min(MAX_STROKES_PER_HOLE, activeBallStrokes)}
                  </div>
                </div>
              </div>

              {/* Player Turn & Power Strip */}
              <div className="flex flex-wrap items-center gap-3">
                {activeTurnPlayer && (
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                    <span
                      className="w-3.5 h-3.5 rounded-full border-2 shrink-0"
                      style={{
                        backgroundColor: PLAYER_BALL_PALETTE[activeTurnPlayer.colorIndex % 4].fill,
                        borderColor: PLAYER_BALL_PALETTE[activeTurnPlayer.colorIndex % 4].stroke,
                      }}
                    />
                    <span>
                      {activeTurnPlayer.name}
                      {activeTurnPlayer.isBot ? ' (CPU)' : ''}
                    </span>
                  </div>
                )}

                {/* Live Power Gauge */}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Power
                  </span>
                  <div className="w-24 h-2.5 rounded-full bg-[#0a0c10] border border-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-75"
                      style={{
                        width: `${powerPct}%`,
                        backgroundColor:
                          powerPct > 78 ? '#EF4444' : powerPct > 45 ? '#FACC15' : '#22C55E',
                      }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono-tabular text-[11px] font-bold text-slate-200">
                    {powerPct}%
                  </span>
                </div>
              </div>
            </div>

            {/* Expandable 9-Hole Tabletop Scorecard */}
            {showScorecard && (
              <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 shadow-xl overflow-x-auto">
                <table className="w-full text-xs font-mono-tabular border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="text-left py-2 pr-3 font-tabletop font-bold">Hole</th>
                      {MINI_GOLF_HOLES.map((h) => (
                        <th
                          key={h.number}
                          className={`px-2 py-2 text-center ${
                            h.number - 1 === activeGame.holeIndex ? 'bg-emerald-500/20 text-emerald-300 rounded-t-md' : ''
                          }`}
                        >
                          {h.number}
                        </th>
                      ))}
                      <th className="pl-3 py-2 text-right font-bold text-white">Tot</th>
                    </tr>
                    <tr className="border-b border-white/10 text-slate-500">
                      <td className="py-1.5 pr-3 font-tabletop font-semibold">Par</td>
                      {MINI_GOLF_HOLES.map((h) => (
                        <td key={h.number} className="px-2 py-1.5 text-center">
                          {h.par}
                        </td>
                      ))}
                      <td className="pl-3 py-1.5 text-right font-semibold">{TOTAL_COURSE_PAR}</td>
                    </tr>
                  </thead>
                  <tbody>
                    {activeGame.players.map((p) => {
                      const scores = activeGame.scorecard[p.id] || [];
                      const tot = getPlayerTotalStrokes(p.id);
                      const completedPar = getPlayerCompletedPar(p.id);
                      const pal = PLAYER_BALL_PALETTE[p.colorIndex % 4];
                      return (
                        <tr key={p.id} className="border-b border-white/5 last:border-b-0">
                          <td className="py-2 pr-3 font-tabletop font-bold text-slate-200 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full border"
                                style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                              />
                              <span>{p.name}</span>
                            </span>
                          </td>
                          {MINI_GOLF_HOLES.map((h, idx) => {
                            const val = scores[idx];
                            const isBirdie = val !== null && val < h.par;
                            const isOver = val !== null && val > h.par;
                            return (
                              <td
                                key={h.number}
                                className={`px-2 py-2 text-center font-semibold ${
                                  isBirdie
                                    ? 'text-emerald-400'
                                    : isOver
                                      ? 'text-red-400'
                                      : 'text-slate-200'
                                }`}
                              >
                                {val ?? '–'}
                              </td>
                            );
                          })}
                          <td className="pl-3 py-2 text-right font-extrabold text-white whitespace-nowrap">
                            {tot}{' '}
                            {completedPar > 0 && (
                              <span className="text-[11px] font-semibold text-slate-400">
                                ({formatParDelta(tot, completedPar)})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Main 2D Golf Course Canvas */}
            <div className="relative bg-[#13161d] border border-white/10 rounded-3xl p-2 sm:p-3 shadow-2xl">
              <div className="relative w-full aspect-[5/3] rounded-2xl overflow-hidden bg-[#0f3a23]">
                <canvas
                  ref={canvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{ touchAction: 'none' }}
                  className={`w-full h-full block ${canHumanAimNow ? 'cursor-crosshair' : 'cursor-default'}`}
                />

                {/* Hole Summary Overlay */}
                {activeGame.holeSummary && (
                  <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4">
                    <div className="bg-[#13161d] border border-white/15 rounded-2xl shadow-2xl p-5 sm:p-6 max-w-md w-full space-y-4">
                      <div className="text-center">
                        <p className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-emerald-400">
                          Hole {currentHoleObj.number} Complete · Par {currentHoleObj.par}
                        </p>
                        <h3 className="text-lg font-extrabold text-white mt-0.5">
                          {currentHoleObj.name}
                        </h3>
                      </div>

                      <div className="space-y-2">
                        {activeGame.players.map((p) => {
                          const holeScore = activeGame.scorecard[p.id]?.[activeGame.holeIndex] ?? 0;
                          const pal = PLAYER_BALL_PALETTE[p.colorIndex % 4];
                          return (
                            <div
                              key={p.id}
                              className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#0a0c10] border border-white/10"
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-3.5 h-3.5 rounded-full border"
                                  style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                                />
                                <span className="text-sm font-bold text-slate-100">{p.name}</span>
                              </div>
                              <div className="font-mono-tabular text-sm font-bold text-white">
                                {holeScore}{' '}
                                <span className="text-xs text-slate-400">
                                  ({formatParDelta(holeScore, currentHoleObj.par)})
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={handleAdvanceHole}
                        className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition-colors cursor-pointer"
                      >
                        Next Hole · #{currentHoleObj.number + 1} {MINI_GOLF_HOLES[currentHoleObj.number]?.name}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Compact Instruction / Player Row Under Canvas */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-2.5">
                <p className="text-xs font-medium text-slate-300">{statusBanner}</p>
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular">
                  {activeGame.players.map((p) => {
                    const b = activeGame.balls[p.id];
                    const pal = PLAYER_BALL_PALETTE[p.colorIndex % 4];
                    const isTurn = activeTurnPlayer?.id === p.id;
                    return (
                      <span
                        key={p.id}
                        className={`inline-flex items-center gap-1.5 ${
                          isTurn ? 'font-bold text-white' : 'text-slate-400'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border"
                          style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                        />
                        <span>{p.name}:</span>
                        <span>{b?.sunk ? `Done (${b.strokes})` : `${b?.strokes ?? 0}`}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* FINAL 9-HOLE PODIUM & SCORECARD */}
        {activeGame.isFinished && (
          <div className="bg-[#13161d] border border-white/10 rounded-2xl shadow-xl p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-2">
              <Trophy size={38} className="mx-auto text-amber-400" />
              <p className="text-xs font-mono-tabular font-bold uppercase tracking-wider text-emerald-400">
                9-Hole Championship Complete
              </p>
              <h2 className="text-2xl font-extrabold text-white">
                {activeGame.winnerIds
                  .map((id) => activeGame.players.find((p) => p.id === id)?.name || 'Winner')
                  .join(' & ')}{' '}
                {activeGame.winnerIds.length > 1 ? 'Tie for First!' : 'Wins the Match!'}
              </h2>
            </div>

            {/* Full 9-Hole Final Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono-tabular border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="text-left py-2 pr-3 font-tabletop font-bold">Golfer</th>
                    {MINI_GOLF_HOLES.map((h) => (
                      <th key={h.number} className="px-2 py-2 text-center">
                        H{h.number}
                      </th>
                    ))}
                    <th className="pl-3 py-2 text-right font-bold text-white">Total</th>
                    <th className="pl-3 py-2 text-right font-bold text-white">vs Par</th>
                  </tr>
                </thead>
                <tbody>
                  {[...activeGame.players]
                    .sort((a, b) => getPlayerTotalStrokes(a.id) - getPlayerTotalStrokes(b.id))
                    .map((p) => {
                      const scores = activeGame.scorecard[p.id] || [];
                      const tot = getPlayerTotalStrokes(p.id);
                      const isWinner = activeGame.winnerIds.includes(p.id);
                      const pal = PLAYER_BALL_PALETTE[p.colorIndex % 4];
                      return (
                        <tr
                          key={p.id}
                          className={`border-b border-white/5 ${isWinner ? 'bg-emerald-500/15' : ''}`}
                        >
                          <td className="py-2.5 pr-3 font-tabletop font-bold text-white whitespace-nowrap">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="w-3 h-3 rounded-full border"
                                style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                              />
                              <span>{p.name}</span>
                            </span>
                          </td>
                          {MINI_GOLF_HOLES.map((h, idx) => (
                            <td key={h.number} className="px-2 py-2.5 text-center text-slate-300">
                              {scores[idx] ?? '–'}
                            </td>
                          ))}
                          <td className="pl-3 py-2.5 text-right font-extrabold text-white">{tot}</td>
                          <td className="pl-3 py-2.5 text-right font-bold text-emerald-400">
                            {formatParDelta(tot, TOTAL_COURSE_PAR)}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {isOnlineActive && onlineDoc ? (
                onlineDoc.hostId === user?.uid ? (
                  <button
                    type="button"
                    onClick={() => handleOnlineStartCourse(true)}
                    className="h-11 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span>Play 9 Holes Again</span>
                  </button>
                ) : (
                  <p className="text-xs text-slate-400">Host can start a rematch at any time.</p>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={startOfflineCourse}
                    className="h-11 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw size={15} />
                    <span>Play 9 Holes Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      setOfflineStarted(false);
                      setOfflineFinished(false);
                    }}
                    className="h-11 px-5 rounded-xl bg-[#1a1f2b] border border-white/10 hover:bg-white/15 text-slate-200 text-sm font-semibold cursor-pointer"
                  >
                    Change Golfers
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

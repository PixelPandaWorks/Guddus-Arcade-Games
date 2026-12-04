import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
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
  MAX_PUTT_SPEED,
  stepBallPhysics,
  STOP_SPEED,
} from '../utils/miniGolfPhysics';
import {
  MAX_DRAG_PULL_LOGICAL,
  renderMiniGolfCanvas,
} from '../utils/miniGolfRenderer';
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

const MAX_SHOT_DURATION_SEC = 9.5;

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
  if (count === 0) return -1;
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
    { id: 'p1', name: 'You', isBot: false, colorIndex: 0 },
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
  const [statusBanner, setStatusBanner] = useState<string>('Drag backward anywhere to aim and putt.');

  // Online state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineMiniGolfDoc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const lastAnimatedSeqRef = useRef<number>(0);

  // Real React state mirrored to refs so turn transitions ALWAYS re-render and unlock controls
  const [isAnimatingShot, setIsAnimatingShotState] = useState(false);
  const [isSubmittingShot, setIsSubmittingShotState] = useState(false);
  const isAnimatingShotRef = useRef(false);
  const isSubmittingShotRef = useRef(false);

  const setAnimating = useCallback((val: boolean) => {
    isAnimatingShotRef.current = val;
    setIsAnimatingShotState(val);
  }, []);

  const setSubmitting = useCallback((val: boolean) => {
    isSubmittingShotRef.current = val;
    setIsSubmittingShotState(val);
  }, []);

  // Full-screen responsive canvas container measurements
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 800, h: 480 });
  const isPortrait = stageSize.h > stageSize.w * 1.05;
  const isPortraitRef = useRef(isPortrait);
  isPortraitRef.current = isPortrait;

  // Physics & animation refs
  const activeBallPhysRef = useRef<BallPhysicsState | null>(null);
  const activeShotPlayerRef = useRef<string | null>(null);
  const shotObserverModeRef = useRef<boolean>(false);
  const shotLaunchMetaRef = useRef<{ startX: number; startY: number; vx: number; vy: number } | null>(null);
  const shotElapsedRef = useRef<number>(0);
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

  const resetActiveAnimation = useCallback(() => {
    setAnimating(false);
    setSubmitting(false);
    activeBallPhysRef.current = null;
    activeShotPlayerRef.current = null;
    shotObserverModeRef.current = false;
    shotLaunchMetaRef.current = null;
    shotElapsedRef.current = 0;
    dragRef.current.active = false;
    dragRef.current.pointerId = -1;
    setPowerPct(0);
  }, [setAnimating, setSubmitting]);

  // Mode switching presets
  const handleModeChange = (nextMode: PlayMode) => {
    audio.playClick();
    setMode(nextMode);
    setShowScorecard(false);
    resetActiveAnimation();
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
    resetActiveAnimation();
    const ids = offlinePlayers.map((p) => p.id);
    setOfflineHole(0);
    setOfflineTurnIdx(0);
    setOfflineBalls(createInitialBalls(ids, MINI_GOLF_HOLES[0]));
    setOfflineScorecard(createInitialScorecard(ids));
    setOfflineHoleSummary(false);
    setOfflineFinished(false);
    setOfflineStarted(true);
    setShowScorecard(false);
    setStatusBanner(`${offlinePlayers[0]?.name || 'Player 1'}'s turn — drag back anywhere to putt.`);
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
          resetActiveAnimation();
          return;
        }
        const data = snap.data() as OnlineMiniGolfDoc;
        setOnlineDoc(data);

        // If hole or match reset cleared lastShot, reset sequence tracker & any lingering animation
        if (!data.lastShot) {
          lastAnimatedSeqRef.current = 0;
          if (shotObserverModeRef.current) {
            resetActiveAnimation();
          }
          return;
        }

        // Play smooth local observer animation when another player commits a shot
        if (
          data.status === 'playing' &&
          data.lastShot.seq > lastAnimatedSeqRef.current &&
          data.lastShot.hole === data.currentHole
        ) {
          lastAnimatedSeqRef.current = data.lastShot.seq;
          const shot = data.lastShot;
          const speed = Math.hypot(shot.vx, shot.vy);

          if (!isAnimatingShotRef.current && speed > STOP_SPEED) {
            activeShotPlayerRef.current = shot.playerId;
            shotObserverModeRef.current = true;
            shotElapsedRef.current = 0;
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
            setAnimating(true);
            audio.playPutt(Math.min(1, speed / MAX_PUTT_SPEED));
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `minigolf_games/${roomId}`);
      }
    );
    return () => unsub();
  }, [audio, resetActiveAnimation, roomId, setAnimating, user]);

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
      resetActiveAnimation();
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
        resetActiveAnimation();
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
      resetActiveAnimation();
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
      resetActiveAnimation();
      setShowScorecard(false);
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
  const activeTurnBall = activeTurnPlayer ? activeGame.balls[activeTurnPlayer.id] : undefined;
  const activeTurnBallStrokes = activeTurnBall?.strokes ?? 0;

  // Derived cleanly from real React state so turn handoff NEVER freezes
  const canHumanAimNow = useMemo(() => {
    if (!activeGame.isPlaying || activeGame.holeSummary) return false;
    if (isAnimatingShot || isSubmittingShot) return false;
    if (!activeTurnPlayer || activeTurnPlayer.isBot) return false;
    if (!activeTurnBall || activeTurnBall.sunk) return false;
    if (isOnlineActive) {
      return Boolean(user && activeTurnPlayer.id === user.uid);
    }
    return true;
  }, [
    activeGame.isPlaying,
    activeGame.holeSummary,
    isAnimatingShot,
    isSubmittingShot,
    activeTurnPlayer,
    activeTurnBall,
    isOnlineActive,
    user,
  ]);

  // Keep status banner informative during online turns as well
  useEffect(() => {
    if (!activeGame.isPlaying || !activeTurnPlayer) return;
    if (isAnimatingShot) return;
    if (canHumanAimNow) {
      setStatusBanner(`${activeTurnPlayer.name}'s turn — drag back anywhere to putt.`);
    } else if (activeTurnPlayer.isBot) {
      setStatusBanner(`${activeTurnPlayer.name} is lining up a putt...`);
    } else if (isOnlineActive) {
      setStatusBanner(`Waiting for ${activeTurnPlayer.name} to putt...`);
    }
  }, [activeGame.isPlaying, activeGame.holeIndex, activeTurnPlayer?.id, activeTurnBallStrokes, canHumanAimNow, isAnimatingShot, isOnlineActive, activeTurnPlayer]);

  // Observe full-screen playfield size for crisp responsive desktop & mobile portrait layout
  useEffect(() => {
    if (!activeGame.isPlaying) return;
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeGame.isPlaying]);

  // Commit finished shot (for local human, local bot, online human, or host-run online bot)
  const commitShotResult = async (
    shooterId: string,
    settledBall: BallPhysicsState,
    shotMeta: { startX: number; startY: number; vx: number; vy: number }
  ) => {
    const holeIdx = activeGame.holeIndex;
    const holeObj = MINI_GOLF_HOLES[holeIdx] || MINI_GOLF_HOLES[0];
    const prevBall = activeGame.balls[shooterId];
    if (!prevBall) return;

    const shooterPlayer = activeGame.players.find((p) => p.id === shooterId);
    const shooterName = shooterPlayer?.name || 'Player';
    const penalty = settledBall.waterHazard ? 1 : 0;
    const nextStrokes = Math.min(MAX_STROKES_PER_HOLE, prevBall.strokes + 1 + penalty);
    const reachedMax = !settledBall.sunk && nextStrokes >= MAX_STROKES_PER_HOLE;
    const isBallDone = settledBall.sunk || reachedMax;

    // Clamp settled ball safely inside fairway bounds
    const clampedX = settledBall.sunk
      ? holeObj.cup.x
      : Math.max(holeObj.bounds.x + BALL_RADIUS, Math.min(holeObj.bounds.x + holeObj.bounds.w - BALL_RADIUS, settledBall.x));
    const clampedY = settledBall.sunk
      ? holeObj.cup.y
      : Math.max(holeObj.bounds.y + BALL_RADIUS, Math.min(holeObj.bounds.y + holeObj.bounds.h - BALL_RADIUS, settledBall.y));

    const nextBalls: Record<string, StoredBall> = {
      ...activeGame.balls,
      [shooterId]: {
        x: Math.round(clampedX * 10) / 10,
        y: Math.round(clampedY * 10) / 10,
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
    const shooterTurnIndex = turnOrder.indexOf(shooterId);
    const baseTurnIndex = shooterTurnIndex >= 0 ? shooterTurnIndex : activeGame.turnIndex;
    const nextTurnIdx = findNextUnsunkIndex(turnOrder, nextBalls, baseTurnIndex);
    const allDoneOnHole = nextTurnIdx === -1;

    if (settledBall.sunk) {
      const par = holeObj.par;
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
      setStatusBanner(`${shooterName} sunk it in ${nextStrokes} (${callout})`);
    } else if (settledBall.waterHazard) {
      setStatusBanner(`Water hazard! +1 penalty stroke for ${shooterName}.`);
    } else if (reachedMax) {
      setStatusBanner(`${shooterName} reached max ${MAX_STROKES_PER_HOLE} strokes.`);
    } else {
      const nextPlayerName = activeGame.players[nextTurnIdx]?.name || 'Next player';
      setStatusBanner(`${nextPlayerName}'s turn to putt.`);
    }

    if (isOnlineActive && roomId && onlineDoc) {
      const nextSeq = (onlineDoc.lastShot?.seq || 0) + 1;
      lastAnimatedSeqRef.current = nextSeq;
      const isFinalHole = holeIdx === MINI_GOLF_HOLES.length - 1;
      const finishNow = allDoneOnHole && isFinalHole;
      setSubmitting(true);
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
        if (finishNow) audio.playWin();
      } catch (err) {
        setOnlineError('Shot sync failed — please try putting again.');
        handleFirestoreError(err, OperationType.UPDATE, `minigolf_games/${roomId}`);
      } finally {
        setSubmitting(false);
      }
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

  // Store latest commitShotResult in ref so rAF loop always invokes fresh state
  const commitShotRef = useRef(commitShotResult);
  commitShotRef.current = commitShotResult;

  const launchShot = useCallback(
    (shooterId: string, vx: number, vy: number) => {
      if (isAnimatingShotRef.current || isSubmittingShotRef.current) return;
      const stored = activeGame.balls[shooterId];
      if (!stored || stored.sunk) return;

      activeShotPlayerRef.current = shooterId;
      shotObserverModeRef.current = false;
      shotElapsedRef.current = 0;
      // Preserve TRUE launch velocity for Firestore observer replay
      shotLaunchMetaRef.current = {
        startX: stored.x,
        startY: stored.y,
        vx,
        vy,
      };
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
      setAnimating(true);
      const ratio = Math.min(1, Math.hypot(vx, vy) / MAX_PUTT_SPEED);
      audio.playPutt(ratio);
    },
    [activeGame.balls, audio, setAnimating]
  );

  // Advance to next hole
  const handleAdvanceHole = async () => {
    const nextHole = activeGame.holeIndex + 1;
    if (nextHole >= MINI_GOLF_HOLES.length) return;
    audio.playClick();
    resetActiveAnimation();
    lastAnimatedSeqRef.current = 0;

    const ids = activeGame.players.map((p) => p.id);
    const freshBalls = createInitialBalls(ids, MINI_GOLF_HOLES[nextHole]);

    if (isOnlineActive && roomId) {
      setSubmitting(true);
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
      } finally {
        setSubmitting(false);
      }
    } else {
      setOfflineHole(nextHole);
      setOfflineTurnIdx(0);
      setOfflineBalls(freshBalls);
      setOfflineHoleSummary(false);
      setStatusBanner(`Hole ${nextHole + 1} · ${MINI_GOLF_HOLES[nextHole].name} (Par ${MINI_GOLF_HOLES[nextHole].par})`);
    }
  };

  // CPU Golfer auto-putt (waits for any animation/submission to finish; handles consecutive CPU turns!)
  useEffect(() => {
    if (!activeGame.isPlaying || activeGame.holeSummary) return;
    if (isAnimatingShot || isSubmittingShot) return;
    if (!activeTurnPlayer || !activeTurnPlayer.isBot) return;
    if (isOnlineActive && (!user || !onlineDoc || onlineDoc.hostId !== user.uid)) return;

    const currentBall = activeGame.balls[activeTurnPlayer.id];
    if (!currentBall || currentBall.sunk) return;

    const timer = window.setTimeout(() => {
      if (isAnimatingShotRef.current || isSubmittingShotRef.current) return;
      const { vx, vy } = computeCpuPuttVector({ x: currentBall.x, y: currentBall.y }, currentHoleObj);
      launchShot(activeTurnPlayer.id, vx, vy);
    }, 680);

    return () => window.clearTimeout(timer);
  }, [
    activeGame.isPlaying,
    activeGame.holeSummary,
    activeGame.holeIndex,
    activeGame.turnIndex,
    activeGame.balls,
    activeTurnPlayer,
    activeTurnBallStrokes,
    currentHoleObj,
    isAnimatingShot,
    isSubmittingShot,
    isOnlineActive,
    onlineDoc,
    user,
    launchShot,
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

  // Main Canvas Physics + Responsive Render Loop
  useEffect(() => {
    if (!activeGame.isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      courseTimeRef.current += dt;

      const { hole, players, balls, activeTurnId, canAim } = renderStateRef.current;

      // Step physics if a shot is in motion
      if (isAnimatingShotRef.current && activeBallPhysRef.current) {
        const phys = activeBallPhysRef.current;
        shotElapsedRef.current += dt;
        const ev = stepBallPhysics(phys, hole, dt, courseTimeRef.current);

        // Safety stop so a ball can never oscillate indefinitely
        if (!ev.settled && shotElapsedRef.current >= MAX_SHOT_DURATION_SEC) {
          phys.vx = 0;
          phys.vy = 0;
          phys.moving = false;
          ev.settled = true;
        }

        if (ev.bounced) audio.playBounce(ev.bounceIntensity);
        if (ev.water) audio.playWater();
        if (ev.sunk) audio.playCupSink();

        if (ev.settled) {
          const shooterId = activeShotPlayerRef.current;
          const isObserver = shotObserverModeRef.current;
          const launchMeta = shotLaunchMetaRef.current || {
            startX: phys.startX,
            startY: phys.startY,
            vx: 0,
            vy: 0,
          };

          activeBallPhysRef.current = null;
          activeShotPlayerRef.current = null;
          shotObserverModeRef.current = false;
          shotLaunchMetaRef.current = null;
          shotElapsedRef.current = 0;

          // CRITICAL: Always update React state so observer clients & next players unlock immediately
          setAnimating(false);

          if (!isObserver && shooterId) {
            void commitShotRef.current(shooterId, phys, launchMeta);
          }
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.round(rect.width * dpr);
          const targetH = Math.round(rect.height * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderMiniGolfCanvas({
              ctx,
              canvasWidth: canvas.width,
              canvasHeight: canvas.height,
              dpr,
              isPortrait: isPortraitRef.current,
              courseTimeSec: courseTimeRef.current,
              hole,
              players,
              balls,
              activeTurnId,
              isAnimatingShot: isAnimatingShotRef.current,
              activeShotPlayerId: activeShotPlayerRef.current,
              activeBallPhys: activeBallPhysRef.current,
              drag: dragRef.current,
              canAim,
            });
          }
        }
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeGame.isPlaying, audio, setAnimating]);

  // Pointer helpers mapping client coordinates cleanly to logical 800x480 space in BOTH landscape & portrait
  const getLogicalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const portrait = isPortraitRef.current;
    const dispW = portrait ? COURSE_HEIGHT : COURSE_WIDTH;
    const dispH = portrait ? COURSE_WIDTH : COURSE_HEIGHT;

    const scale = Math.min(rect.width / dispW, rect.height / dispH);
    const offsetX = (rect.width - dispW * scale) * 0.5;
    const offsetY = (rect.height - dispH * scale) * 0.5;

    const dx = (e.clientX - rect.left - offsetX) / scale;
    const dy = (e.clientY - rect.top - offsetY) / scale;

    if (portrait) {
      return {
        x: COURSE_WIDTH - dy,
        y: dx,
      };
    }
    return { x: dx, y: dy };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canHumanAimNow || !activeTurnPlayer || isAnimatingShotRef.current || isSubmittingShotRef.current) {
      return;
    }
    const pos = getLogicalCoords(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture isn't available
    }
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
    setPowerPct(Math.min(100, Math.round((dist / MAX_DRAG_PULL_LOGICAL) * 100)));
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current.active = false;
    dragRef.current.pointerId = -1;
    setPowerPct(0);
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

    if (dist < 10 || !activeTurnPlayer || !canHumanAimNow) return;
    const power = Math.min(1, dist / MAX_DRAG_PULL_LOGICAL);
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
    ? Math.min(MAX_STROKES_PER_HOLE, activeTurnBallStrokes + 1)
    : 1;

  // ================================================================
  // FULL-SCREEN RESPONSIVE GAMEPLAY VIEW (Desktop + Mobile Portrait)
  // ================================================================
  if (activeGame.isPlaying) {
    return (
      <div className="w-full h-full bg-[#0a0a0c] text-white font-tabletop flex flex-col overflow-hidden select-none">
        {/* Ultra-compact Top Gameplay Bar (leaves right clearance for EXIT) */}
        <header className="shrink-0 bg-[#11151d]/95 border-b border-white/10 px-3 sm:px-4 py-2 pr-20 flex items-center justify-between gap-2 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center font-mono-tabular font-extrabold text-xs sm:text-sm shrink-0">
              #{currentHoleObj.number}
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-white truncate leading-tight">
                {currentHoleObj.name}
              </div>
              <div className="text-[11px] font-mono-tabular font-semibold text-slate-400 leading-tight">
                Hole {currentHoleObj.number}/9 · Par {currentHoleObj.par} · Stroke {activeBallStrokes}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isOnlineActive && roomId && (
              <span className="hidden md:inline-block text-[11px] font-mono-tabular font-semibold text-slate-400 mr-1">
                Room {roomId}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                setShowScorecard((s) => !s);
              }}
              aria-label="Toggle scorecard"
              className="h-9 px-2.5 sm:px-3 rounded-lg bg-white/8 border border-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardList size={14} />
              <span className="hidden sm:inline">Scorecard</span>
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
              className="h-9 w-9 rounded-lg bg-white/8 border border-white/10 hover:bg-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                resetActiveAnimation();
                setShowScorecard(false);
                if (isOnlineActive) {
                  setRoomId(null);
                  setOnlineDoc(null);
                } else {
                  setOfflineStarted(false);
                }
              }}
              aria-label={isOnlineActive ? 'Leave room' : 'Back to setup'}
              className="h-9 px-2.5 rounded-lg bg-white/8 border border-white/10 hover:bg-white/15 text-slate-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">{isOnlineActive ? 'Leave' : 'Setup'}</span>
            </button>
          </div>
        </header>

        {/* Full-Screen Golf Course Arena */}
        <div
          ref={stageRef}
          className="flex-1 min-h-0 w-full relative bg-[#0f3a23] overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            style={{ touchAction: 'none' }}
            className={`w-full h-full block ${canHumanAimNow ? 'cursor-crosshair' : 'cursor-default'}`}
          />

          {/* Live Power HUD floating neatly at top-center while aiming */}
          {powerPct > 0 && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 bg-[#0a0c10]/85 border border-white/15 rounded-xl px-3.5 py-1.5 flex items-center gap-2.5 shadow-xl backdrop-blur-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Power
              </span>
              <div className="w-24 sm:w-32 h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-75"
                  style={{
                    width: `${powerPct}%`,
                    backgroundColor:
                      powerPct > 78 ? '#EF4444' : powerPct > 45 ? '#FACC15' : '#22C55E',
                  }}
                />
              </div>
              <span className="w-8 text-right font-mono-tabular text-xs font-bold text-white">
                {powerPct}%
              </span>
            </div>
          )}

          {/* Online Error Toast */}
          {onlineError && (
            <div className="absolute top-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-xs bg-rose-950/95 border border-rose-400/40 text-rose-200 text-xs font-medium px-3.5 py-2 rounded-xl flex items-center justify-between gap-2 shadow-xl">
              <span>{onlineError}</span>
              <button
                type="button"
                onClick={() => setOnlineError(null)}
                className="text-rose-300 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Overlay 9-Hole Scorecard Modal */}
          {showScorecard && (
            <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 z-30">
              <div className="bg-[#13161d] border border-white/15 rounded-2xl p-4 sm:p-5 max-w-2xl w-full shadow-2xl space-y-3 max-h-full overflow-y-auto">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-white">9-Hole Scorecard</h3>
                    <p className="text-xs text-slate-400 font-mono-tabular">Course Par {TOTAL_COURSE_PAR}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScorecard(false)}
                    className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="overflow-x-auto">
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
              </div>
            </div>
          )}

          {/* Hole Summary Overlay */}
          {activeGame.holeSummary && (
            <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4 z-30">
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
                  disabled={isSubmittingShot}
                  onClick={handleAdvanceHole}
                  className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-sm font-bold transition-colors cursor-pointer"
                >
                  Next Hole · #{currentHoleObj.number + 1} {MINI_GOLF_HOLES[currentHoleObj.number]?.name}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Slim Bottom Turn & Player Score Bar (keeps right clearance for How-to-Play trigger) */}
        <footer className="shrink-0 bg-[#11151d]/95 border-t border-white/10 px-3 sm:px-4 py-2 pr-36 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 z-20">
          <div className="flex items-center gap-2 min-w-0">
            {activeTurnPlayer && (
              <span
                className="w-3 h-3 rounded-full border shrink-0"
                style={{
                  backgroundColor: PLAYER_BALL_PALETTE[activeTurnPlayer.colorIndex % 4].fill,
                  borderColor: PLAYER_BALL_PALETTE[activeTurnPlayer.colorIndex % 4].stroke,
                }}
              />
            )}
            <p className="text-xs font-semibold text-slate-200 truncate">{statusBanner}</p>
          </div>

          <div className="flex items-center gap-3 text-[11px] sm:text-xs font-mono-tabular overflow-x-auto">
            {activeGame.players.map((p) => {
              const b = activeGame.balls[p.id];
              const pal = PLAYER_BALL_PALETTE[p.colorIndex % 4];
              const isTurn = activeTurnPlayer?.id === p.id;
              return (
                <span
                  key={p.id}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isTurn ? 'font-bold text-white' : 'text-slate-400'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border shrink-0"
                    style={{ backgroundColor: pal.fill, borderColor: pal.stroke }}
                  />
                  <span>{p.name}:</span>
                  <span>{b?.sunk ? `In (${b.strokes})` : `${b?.strokes ?? 0}`}</span>
                </span>
              );
            })}
          </div>
        </footer>
      </div>
    );
  }

  // ================================================================
  // SETUP / ONLINE LOBBY / FINAL PODIUM VIEW
  // ================================================================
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
                    resetActiveAnimation();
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
                      resetActiveAnimation();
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

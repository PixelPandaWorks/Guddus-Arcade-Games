import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Check,
  Cpu,
  Crosshair,
  Eye,
  LogOut,
  RotateCcw,
  RotateCw,
  Shield,
  Shuffle,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  BS_COL_LABELS,
  BS_GRID_SIZE,
  canPlaceShip,
  cellKey,
  evaluateShotAgainstFleet,
  FLEET_TEMPLATES,
  formatCoordinate,
  generateRandomFleet,
  Orientation,
  pickBattleshipAIMove,
  PlacedShip,
  ShotResult,
} from '../utils/battleshipLogic';
import { useTabletopAudio } from '../utils/tabletopAudio';
import {
  DaylightOnlinePanel,
  generateRoomCode,
  RoomCodeBar,
  useTabletopAuth,
} from './DaylightOnlinePanel';

type PlayMode = 'pass' | 'ai' | 'online';
type OfflineStage = 'setup_p1' | 'handoff_p2_setup' | 'setup_p2' | 'handoff_turn' | 'playing' | 'finished';

interface PendingShot {
  shooterId: string;
  targetId: string;
  row: number;
  col: number;
  seq: number;
}

interface OnlineBattleshipDoc {
  status: 'waiting' | 'setup' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  readyMap: Record<string, boolean>;
  turnId: string | null;
  shotsByPlayer: Record<string, Record<string, ShotResult>>;
  sunkByTarget: Record<string, PlacedShip[]>;
  pendingShot: PendingShot | null;
  lastEvent: string;
  winnerId: string | null;
  revealedFleets: Record<string, PlacedShip[]>;
  matchNumber: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface BattleshipGameProps {
  initialJoinId?: string | null;
}

export default function BattleshipGame({ initialJoinId }: BattleshipGameProps) {
  const { muted, toggleMute, audio } = useTabletopAudio();
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();

  const [mode, setMode] = useState<PlayMode>(initialJoinId ? 'online' : 'ai');
  const [mobileBoardTab, setMobileBoardTab] = useState<'radar' | 'fleet'>('radar');

  // Shared placement editor state
  const [draftFleet, setDraftFleet] = useState<PlacedShip[]>(() => generateRandomFleet());
  const [selectedShipId, setSelectedShipId] = useState<string>(FLEET_TEMPLATES[0].id);
  const [orientation, setOrientation] = useState<Orientation>('H');
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);

  // Offline state
  const [offlineStage, setOfflineStage] = useState<OfflineStage>('setup_p1');
  const [p1Fleet, setP1Fleet] = useState<PlacedShip[]>([]);
  const [p2Fleet, setP2Fleet] = useState<PlacedShip[]>([]);
  const [p1Shots, setP1Shots] = useState<Record<string, ShotResult>>({});
  const [p2Shots, setP2Shots] = useState<Record<string, ShotResult>>({});
  const [p1SunkOnP2, setP1SunkOnP2] = useState<PlacedShip[]>([]);
  const [p2SunkOnP1, setP2SunkOnP1] = useState<PlacedShip[]>([]);
  const [offlineTurn, setOfflineTurn] = useState<1 | 2>(1);
  const [offlineWinner, setOfflineWinner] = useState<1 | 2 | null>(null);
  const [offlineEvent, setOfflineEvent] = useState<string>('Position your 5 ships to begin.');
  const [aiThinking, setAiThinking] = useState(false);

  // Online state
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineDoc, setOnlineDoc] = useState<OnlineBattleshipDoc | null>(null);
  const [myOnlineFleet, setMyOnlineFleet] = useState<PlacedShip[] | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineShotSeq, setOnlineShotSeq] = useState(0);
  const [resolvingShotSeq, setResolvingShotSeq] = useState(0);

  // Keyboard shortcut 'R' to rotate ship during setup
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        setOrientation((o) => (o === 'H' ? 'V' : 'H'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resetOffline = () => {
    setDraftFleet(generateRandomFleet());
    setSelectedShipId(FLEET_TEMPLATES[0].id);
    setOrientation('H');
    setOfflineStage('setup_p1');
    setP1Fleet([]);
    setP2Fleet([]);
    setP1Shots({});
    setP2Shots({});
    setP1SunkOnP2([]);
    setP2SunkOnP1([]);
    setOfflineTurn(1);
    setOfflineWinner(null);
    setOfflineEvent('Position your 5 ships to begin.');
    setAiThinking(false);
    setMobileBoardTab('radar');
  };

  const handleModeChange = (nextMode: PlayMode) => {
    audio.playClick();
    setMode(nextMode);
    if (nextMode !== 'online') {
      setRoomId(null);
      setOnlineDoc(null);
      setMyOnlineFleet(null);
      setOnlineError(null);
      resetOffline();
    }
  };

  // Preview cells while placing ships
  const previewCells = useMemo(() => {
    if (!hoverCell) return { cells: new Set<string>(), valid: false };
    const template = FLEET_TEMPLATES.find((t) => t.id === selectedShipId);
    if (!template) return { cells: new Set<string>(), valid: false };
    const [r, c] = hoverCell;
    const validPlacement = canPlaceShip(draftFleet, template.id, r, c, template.size, orientation);
    if (validPlacement) {
      return { cells: new Set(validPlacement), valid: true };
    }
    const raw: string[] = [];
    for (let i = 0; i < template.size; i++) {
      const rr = orientation === 'V' ? r + i : r;
      const cc = orientation === 'H' ? c + i : c;
      if (rr >= 0 && rr < BS_GRID_SIZE && cc >= 0 && cc < BS_GRID_SIZE) {
        raw.push(cellKey(rr, cc));
      }
    }
    return { cells: new Set(raw), valid: false };
  }, [hoverCell, selectedShipId, orientation, draftFleet]);

  const handlePlaceDraftShip = (row: number, col: number) => {
    const template = FLEET_TEMPLATES.find((t) => t.id === selectedShipId);
    if (!template) return;
    const cells = canPlaceShip(draftFleet, template.id, row, col, template.size, orientation);
    if (!cells) {
      audio.playMiss();
      return;
    }
    audio.playClick();
    const updated = [
      ...draftFleet.filter((s) => s.id !== template.id),
      { id: template.id, name: template.name, size: template.size, cells },
    ];
    setDraftFleet(updated);

    // Auto-advance selection to next unplaced ship
    const nextUnplaced = FLEET_TEMPLATES.find((t) => !updated.some((s) => s.id === t.id));
    if (nextUnplaced) setSelectedShipId(nextUnplaced.id);
  };

  const handleConfirmOfflineFleet = () => {
    if (draftFleet.length !== FLEET_TEMPLATES.length) return;
    audio.playClick();
    if (offlineStage === 'setup_p1') {
      setP1Fleet(draftFleet);
      if (mode === 'ai') {
        setP2Fleet(generateRandomFleet());
        setOfflineStage('playing');
        setOfflineTurn(1);
        setOfflineEvent('Fleets locked. Select coordinates on Enemy Radar to fire.');
      } else {
        setDraftFleet(generateRandomFleet());
        setSelectedShipId(FLEET_TEMPLATES[0].id);
        setOfflineStage('handoff_p2_setup');
      }
    } else if (offlineStage === 'setup_p2') {
      setP2Fleet(draftFleet);
      setOfflineTurn(1);
      setOfflineEvent('Player 1 fires first. Tap coordinates on Target Radar.');
      setOfflineStage('handoff_turn');
    }
  };

  const handleOfflineFire = (row: number, col: number) => {
    if (offlineStage !== 'playing' || offlineWinner || aiThinking) return;
    const key = cellKey(row, col);

    if (offlineTurn === 1) {
      if (p1Shots[key]) return;
      const ev = evaluateShotAgainstFleet(p2Fleet, p1Shots, row, col);
      const nextShots = { ...p1Shots, [key]: ev.result };
      const nextSunk = ev.sunkShip ? [...p1SunkOnP2, ev.sunkShip] : p1SunkOnP2;
      setP1Shots(nextShots);
      setP1SunkOnP2(nextSunk);

      const coord = formatCoordinate(row, col);
      const shooterName = mode === 'ai' ? 'You' : 'Player 1';
      if (ev.allSunk) {
        audio.playWin();
        setOfflineWinner(1);
        setOfflineStage('finished');
        setOfflineEvent(`${shooterName} sunk the ${ev.sunkShip?.name} at ${coord} and won the battle!`);
      } else if (ev.sunkShip) {
        audio.playSunk();
        setOfflineEvent(`${shooterName} fired at ${coord} — Sunk enemy ${ev.sunkShip.name}!`);
        if (mode === 'pass') {
          setOfflineTurn(2);
          setOfflineStage('handoff_turn');
        } else {
          setOfflineTurn(2);
        }
      } else if (ev.result === 'hit') {
        audio.playHit();
        setOfflineEvent(`${shooterName} scored a HIT at ${coord}!`);
        if (mode === 'pass') {
          setOfflineTurn(2);
          setOfflineStage('handoff_turn');
        } else {
          setOfflineTurn(2);
        }
      } else {
        audio.playMiss();
        setOfflineEvent(`${shooterName} fired at ${coord} — Splash (Miss).`);
        if (mode === 'pass') {
          setOfflineTurn(2);
          setOfflineStage('handoff_turn');
        } else {
          setOfflineTurn(2);
        }
      }
    } else if (mode === 'pass') {
      if (p2Shots[key]) return;
      const ev = evaluateShotAgainstFleet(p1Fleet, p2Shots, row, col);
      const nextShots = { ...p2Shots, [key]: ev.result };
      const nextSunk = ev.sunkShip ? [...p2SunkOnP1, ev.sunkShip] : p2SunkOnP1;
      setP2Shots(nextShots);
      setP2SunkOnP1(nextSunk);

      const coord = formatCoordinate(row, col);
      if (ev.allSunk) {
        audio.playWin();
        setOfflineWinner(2);
        setOfflineStage('finished');
        setOfflineEvent(`Player 2 sunk the ${ev.sunkShip?.name} at ${coord} and won the battle!`);
      } else if (ev.sunkShip) {
        audio.playSunk();
        setOfflineEvent(`Player 2 fired at ${coord} — Sunk ${ev.sunkShip.name}!`);
        setOfflineTurn(1);
        setOfflineStage('handoff_turn');
      } else if (ev.result === 'hit') {
        audio.playHit();
        setOfflineEvent(`Player 2 scored a HIT at ${coord}!`);
        setOfflineTurn(1);
        setOfflineStage('handoff_turn');
      } else {
        audio.playMiss();
        setOfflineEvent(`Player 2 fired at ${coord} — Splash (Miss).`);
        setOfflineTurn(1);
        setOfflineStage('handoff_turn');
      }
    }
  };

  // AI turn in offline AI mode
  useEffect(() => {
    if (mode !== 'ai' || offlineStage !== 'playing' || offlineWinner || offlineTurn !== 2) return;
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const [r, c] = pickBattleshipAIMove(p2Shots, p2SunkOnP1);
      const key = cellKey(r, c);
      const ev = evaluateShotAgainstFleet(p1Fleet, p2Shots, r, c);
      const nextShots = { ...p2Shots, [key]: ev.result };
      const nextSunk = ev.sunkShip ? [...p2SunkOnP1, ev.sunkShip] : p2SunkOnP1;
      setP2Shots(nextShots);
      setP2SunkOnP1(nextSunk);
      setAiThinking(false);

      const coord = formatCoordinate(r, c);
      if (ev.allSunk) {
        audio.playSunk();
        setOfflineWinner(2);
        setOfflineStage('finished');
        setOfflineEvent(`Computer sunk your ${ev.sunkShip?.name} at ${coord} and won the match.`);
      } else if (ev.sunkShip) {
        audio.playSunk();
        setOfflineEvent(`Computer fired at ${coord} — Sunk your ${ev.sunkShip.name}! Your turn.`);
        setOfflineTurn(1);
      } else if (ev.result === 'hit') {
        audio.playHit();
        setOfflineEvent(`Computer HIT your fleet at ${coord}! Your turn.`);
        setOfflineTurn(1);
      } else {
        audio.playMiss();
        setOfflineEvent(`Computer missed at ${coord}. Your turn.`);
        setOfflineTurn(1);
      }
    }, 680);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, offlineStage, offlineTurn, offlineWinner]);

  // Online room subscription
  useEffect(() => {
    if (!roomId || !user) return;
    const ref = doc(db, 'battleship_games', roomId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setOnlineError('Room was closed or not found.');
          setRoomId(null);
          setOnlineDoc(null);
          return;
        }
        const data = snap.data() as OnlineBattleshipDoc;
        setOnlineDoc(data);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `battleship_games/${roomId}`);
      }
    );
    return () => unsub();
  }, [roomId, user]);

  // Load own private fleet if rejoining an active online room
  useEffect(() => {
    if (!roomId || !user || !onlineDoc) return;
    if (onlineDoc.status === 'setup' && !onlineDoc.readyMap[user.uid]) {
      setMyOnlineFleet(null);
      return;
    }
    if (myOnlineFleet && myOnlineFleet.length === 5) return;
    const fleetRef = doc(db, 'battleship_games', roomId, 'fleets', user.uid);
    getDoc(fleetRef)
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data() as { ships: PlacedShip[]; matchNumber: number };
          if (d.matchNumber === onlineDoc.matchNumber) {
            setMyOnlineFleet(d.ships);
          }
        }
      })
      .catch((err) => {
        handleFirestoreError(err, OperationType.GET, `battleship_games/${roomId}/fleets/${user.uid}`);
      });
  }, [roomId, user, onlineDoc, myOnlineFleet]);

  // Target client automatically resolves incoming pendingShot against its private fleet
  useEffect(() => {
    if (!roomId || !user || !onlineDoc || onlineDoc.status !== 'playing') return;
    const pending = onlineDoc.pendingShot;
    if (!pending || pending.targetId !== user.uid) return;
    if (pending.seq <= resolvingShotSeq) return;
    if (!myOnlineFleet || myOnlineFleet.length !== 5) return;

    setResolvingShotSeq(pending.seq);
    const shooterShots = onlineDoc.shotsByPlayer[pending.shooterId] || {};
    const key = cellKey(pending.row, pending.col);
    const ev = evaluateShotAgainstFleet(myOnlineFleet, shooterShots, pending.row, pending.col);

    const updatedShotsByPlayer = {
      ...onlineDoc.shotsByPlayer,
      [pending.shooterId]: {
        ...shooterShots,
        [key]: ev.result,
      },
    };
    const prevSunk = onlineDoc.sunkByTarget[user.uid] || [];
    const updatedSunkByTarget = {
      ...onlineDoc.sunkByTarget,
      [user.uid]: ev.sunkShip && !prevSunk.some((s) => s.id === ev.sunkShip!.id)
        ? [...prevSunk, ev.sunkShip]
        : prevSunk,
    };

    const shooterName = onlineDoc.playerNames[pending.shooterId] || 'Opponent';
    const coord = formatCoordinate(pending.row, pending.col);
    let nextEvent = `${shooterName} missed at ${coord}.`;
    if (ev.allSunk) {
      nextEvent = `${shooterName} sunk the ${ev.sunkShip?.name} at ${coord} and won!`;
      audio.playSunk();
    } else if (ev.sunkShip) {
      nextEvent = `${shooterName} sunk ${onlineDoc.playerNames[user.uid]}'s ${ev.sunkShip.name} at ${coord}!`;
      audio.playSunk();
    } else if (ev.result === 'hit') {
      nextEvent = `${shooterName} scored a HIT at ${coord}!`;
      audio.playHit();
    } else {
      audio.playMiss();
    }

    const updatedRevealed = ev.allSunk
      ? { ...onlineDoc.revealedFleets, [user.uid]: myOnlineFleet }
      : onlineDoc.revealedFleets;

    updateDoc(doc(db, 'battleship_games', roomId), {
      status: ev.allSunk ? 'finished' : 'playing',
      turnId: ev.allSunk ? pending.shooterId : user.uid,
      shotsByPlayer: updatedShotsByPlayer,
      sunkByTarget: updatedSunkByTarget,
      pendingShot: null,
      lastEvent: nextEvent,
      winnerId: ev.allSunk ? pending.shooterId : null,
      revealedFleets: updatedRevealed,
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      handleFirestoreError(err, OperationType.UPDATE, `battleship_games/${roomId}`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, user, onlineDoc, myOnlineFleet, resolvingShotSeq]);

  // When game finishes, winner also publishes their fleet into revealedFleets so loser sees post-game layout
  useEffect(() => {
    if (!roomId || !user || !onlineDoc || onlineDoc.status !== 'finished') return;
    if (!myOnlineFleet || myOnlineFleet.length !== 5) return;
    if (onlineDoc.revealedFleets[user.uid]) return;
    updateDoc(doc(db, 'battleship_games', roomId), {
      revealedFleets: {
        ...onlineDoc.revealedFleets,
        [user.uid]: myOnlineFleet,
      },
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  }, [roomId, user, onlineDoc, myOnlineFleet]);

  const handleCreateOnlineRoom = async (desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const code = generateRoomCode();
      const payload: OnlineBattleshipDoc = {
        status: 'waiting',
        hostId: uid,
        playerIds: [uid],
        playerNames: { [uid]: name },
        readyMap: { [uid]: false },
        turnId: uid,
        shotsByPlayer: { [uid]: {} },
        sunkByTarget: { [uid]: [] },
        pendingShot: null,
        lastEvent: 'Waiting for second captain to join...',
        winnerId: null,
        revealedFleets: {},
        matchNumber: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'battleship_games', code), payload);
      audio.playClick();
      setDraftFleet(generateRandomFleet());
      setMyOnlineFleet(null);
      setOnlineShotSeq(0);
      setResolvingShotSeq(0);
      setRoomId(code);
    } catch (err) {
      setOnlineError('Could not create Battleship room.');
      handleFirestoreError(err, OperationType.CREATE, 'battleship_games');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinOnlineRoom = async (code: string, desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const ref = doc(db, 'battleship_games', code);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        setOnlineError(`Room ${code} does not exist.`);
        setOnlineBusy(false);
        return;
      }
      const existing = snap.data() as OnlineBattleshipDoc;
      if (existing.playerIds.includes(uid)) {
        setRoomId(code);
        setOnlineBusy(false);
        return;
      }
      if (existing.status !== 'waiting' || existing.playerIds.length >= 2) {
        setOnlineError('This room is already full or underway.');
        setOnlineBusy(false);
        return;
      }
      await updateDoc(ref, {
        status: 'setup',
        playerIds: [...existing.playerIds, uid],
        playerNames: { ...existing.playerNames, [uid]: name },
        readyMap: { ...existing.readyMap, [uid]: false },
        shotsByPlayer: { ...existing.shotsByPlayer, [uid]: {} },
        sunkByTarget: { ...existing.sunkByTarget, [uid]: [] },
        lastEvent: 'Both captains aboard! Place your 5 ships and lock your fleet.',
        updatedAt: serverTimestamp(),
      });
      audio.playClick();
      setDraftFleet(generateRandomFleet());
      setMyOnlineFleet(null);
      setOnlineShotSeq(0);
      setResolvingShotSeq(0);
      setRoomId(code);
    } catch (err) {
      setOnlineError('Unable to join room.');
      handleFirestoreError(err, OperationType.UPDATE, `battleship_games/${code}`);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleLockOnlineFleet = async () => {
    if (!roomId || !user || !onlineDoc || draftFleet.length !== 5) return;
    setOnlineBusy(true);
    try {
      const fleetRef = doc(db, 'battleship_games', roomId, 'fleets', user.uid);
      await setDoc(fleetRef, {
        ownerId: user.uid,
        matchNumber: onlineDoc.matchNumber,
        ships: draftFleet,
        updatedAt: serverTimestamp(),
      });
      setMyOnlineFleet(draftFleet);

      const nextReadyMap = { ...onlineDoc.readyMap, [user.uid]: true };
      const bothReady =
        onlineDoc.playerIds.length === 2 && onlineDoc.playerIds.every((id) => nextReadyMap[id]);
      const starter = onlineDoc.matchNumber % 2 === 1 ? onlineDoc.playerIds[0] : onlineDoc.playerIds[1];

      await updateDoc(doc(db, 'battleship_games', roomId), {
        status: bothReady ? 'playing' : 'setup',
        readyMap: nextReadyMap,
        turnId: bothReady ? starter : onlineDoc.turnId,
        lastEvent: bothReady
          ? `All fleets locked! ${onlineDoc.playerNames[starter]} fires first.`
          : `${onlineDoc.playerNames[user.uid]} locked their fleet. Waiting for opponent...`,
        updatedAt: serverTimestamp(),
      });
      audio.playClick();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `battleship_games/${roomId}`);
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleOnlineFire = async (row: number, col: number) => {
    if (!roomId || !user || !onlineDoc || onlineDoc.status !== 'playing') return;
    if (onlineDoc.turnId !== user.uid || onlineDoc.pendingShot !== null) return;
    const myShots = onlineDoc.shotsByPlayer[user.uid] || {};
    if (myShots[cellKey(row, col)]) return;

    const opponentId = onlineDoc.playerIds.find((id) => id !== user.uid);
    if (!opponentId) return;
    const nextSeq = Math.max(onlineShotSeq, Object.keys(myShots).length) + 1;
    setOnlineShotSeq(nextSeq);
    audio.playClick();

    try {
      await updateDoc(doc(db, 'battleship_games', roomId), {
        pendingShot: {
          shooterId: user.uid,
          targetId: opponentId,
          row,
          col,
          seq: nextSeq,
        },
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `battleship_games/${roomId}`);
    }
  };

  const handleOnlineRematch = async () => {
    if (!roomId || !onlineDoc || onlineDoc.status !== 'finished') return;
    const resetReady: Record<string, boolean> = {};
    const resetShots: Record<string, Record<string, ShotResult>> = {};
    const resetSunk: Record<string, PlacedShip[]> = {};
    for (const id of onlineDoc.playerIds) {
      resetReady[id] = false;
      resetShots[id] = {};
      resetSunk[id] = [];
    }
    try {
      audio.playClick();
      setMyOnlineFleet(null);
      setDraftFleet(generateRandomFleet());
      setOnlineShotSeq(0);
      setResolvingShotSeq(0);
      await updateDoc(doc(db, 'battleship_games', roomId), {
        status: 'setup',
        readyMap: resetReady,
        turnId: onlineDoc.playerIds[0],
        shotsByPlayer: resetShots,
        sunkByTarget: resetSunk,
        pendingShot: null,
        lastEvent: 'New battle! Position your 5 ships and lock your fleet.',
        winnerId: null,
        revealedFleets: {},
        matchNumber: onlineDoc.matchNumber + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `battleship_games/${roomId}`);
    }
  };

  const isOnlineActive = mode === 'online' && roomId && onlineDoc;
  const opponentIdOnline = isOnlineActive
    ? onlineDoc.playerIds.find((id) => id !== user?.uid) || null
    : null;

  // Derived active grids for battle / finished phase
  const battleView = (() => {
    if (isOnlineActive && user) {
      const myShots = onlineDoc.shotsByPlayer[user.uid] || {};
      const enemyShots = opponentIdOnline ? onlineDoc.shotsByPlayer[opponentIdOnline] || {} : {};
      const enemySunk = opponentIdOnline ? onlineDoc.sunkByTarget[opponentIdOnline] || [] : [];
      const mySunk = onlineDoc.sunkByTarget[user.uid] || [];
      const revealedEnemy = opponentIdOnline ? onlineDoc.revealedFleets[opponentIdOnline] || [] : [];
      return {
        myFleet: myOnlineFleet || [],
        myShots,
        enemyShots,
        enemySunk,
        mySunk,
        revealedEnemyFleet: onlineDoc.status === 'finished' ? revealedEnemy : [],
        canFire: onlineDoc.status === 'playing' && onlineDoc.turnId === user.uid && onlineDoc.pendingShot === null,
        pendingCoord: onlineDoc.pendingShot
          ? cellKey(onlineDoc.pendingShot.row, onlineDoc.pendingShot.col)
          : null,
        bannerText: onlineDoc.lastEvent,
        turnLabel:
          onlineDoc.status === 'finished'
            ? onlineDoc.winnerId === user.uid
              ? 'Victory · Enemy Fleet Destroyed'
              : `${onlineDoc.playerNames[onlineDoc.winnerId || ''] || 'Opponent'} Wins`
            : onlineDoc.turnId === user.uid
              ? 'Your Turn · Fire on Enemy Radar'
              : `${onlineDoc.playerNames[onlineDoc.turnId || ''] || 'Opponent'}'s Turn`,
        isFinished: onlineDoc.status === 'finished',
      };
    }

    // Offline (AI always shows Player 1 view; Pass & Play shows current player's view)
    const viewingPlayer: 1 | 2 = mode === 'pass' ? offlineTurn : 1;
    const myFleet = viewingPlayer === 1 ? p1Fleet : p2Fleet;
    const oppFleet = viewingPlayer === 1 ? p2Fleet : p1Fleet;
    const myShots = viewingPlayer === 1 ? p1Shots : p2Shots;
    const enemyShots = viewingPlayer === 1 ? p2Shots : p1Shots;
    const enemySunk = viewingPlayer === 1 ? p1SunkOnP2 : p2SunkOnP1;
    const mySunk = viewingPlayer === 1 ? p2SunkOnP1 : p1SunkOnP2;

    return {
      myFleet,
      myShots,
      enemyShots,
      enemySunk,
      mySunk,
      revealedEnemyFleet: offlineStage === 'finished' ? oppFleet : [],
      canFire: offlineStage === 'playing' && !aiThinking && !(mode === 'ai' && offlineTurn === 2),
      pendingCoord: null as string | null,
      bannerText: offlineEvent,
      turnLabel:
        offlineStage === 'finished'
          ? mode === 'ai'
            ? offlineWinner === 1
              ? 'Victory · All Enemy Ships Sunk'
              : 'Defeat · Computer Sunk Your Fleet'
            : `Player ${offlineWinner} Wins the Battle!`
          : mode === 'ai'
            ? offlineTurn === 1
              ? 'Your Turn · Select Target Coordinate'
              : 'Computer Targeting...'
            : `Player ${offlineTurn}'s Turn · Select Target Coordinate`,
      isFinished: offlineStage === 'finished',
    };
  })();

  const renderGrid = (
    kind: 'setup' | 'radar' | 'fleet',
    shipsToShow: PlacedShip[],
    shotsMap: Record<string, ShotResult>,
    sunkShips: PlacedShip[],
    onCellClick?: (r: number, c: number) => void,
    disabled = false,
    pendingKey: string | null = null
  ) => {
    const shipCellMap = new Map<string, PlacedShip>();
    for (const s of shipsToShow) {
      for (const c of s.cells) shipCellMap.set(c, s);
    }
    const sunkCellSet = new Set<string>();
    for (const s of sunkShips) {
      for (const c of s.cells) sunkCellSet.add(c);
    }

    return (
      <div className="w-full max-w-[400px] mx-auto">
        {/* Column Headers A-J */}
        <div className="grid grid-cols-11 gap-0.5 mb-1">
          <div />
          {BS_COL_LABELS.map((label) => (
            <div
              key={label}
              className="text-center text-[11px] font-bold font-mono-tabular text-slate-400"
            >
              {label}
            </div>
          ))}
        </div>

        {/* 10x10 Naval Ocean Grid */}
        <div className="bg-[#0b1f36] p-1.5 rounded-xl shadow-lg border border-sky-400/25">
          <div className="space-y-0.5">
            {Array.from({ length: BS_GRID_SIZE }).map((_, r) => (
              <div key={r} className="grid grid-cols-11 gap-0.5 items-center">
                <div className="text-right pr-1 text-[11px] font-bold font-mono-tabular text-sky-300/80">
                  {r + 1}
                </div>
                {Array.from({ length: BS_GRID_SIZE }).map((__, c) => {
                  const key = cellKey(r, c);
                  const ship = shipCellMap.get(key);
                  const shot = shotsMap[key];
                  const isSunk = sunkCellSet.has(key);
                  const isPreview = kind === 'setup' && previewCells.cells.has(key);
                  const isPending = pendingKey === key;

                  let bgClass = 'bg-[#103052] hover:bg-[#174473]';
                  if (kind === 'setup') {
                    if (isPreview) {
                      bgClass = previewCells.valid ? 'bg-emerald-500/85' : 'bg-red-500/85';
                    } else if (ship) {
                      bgClass =
                        ship.id === selectedShipId
                          ? 'bg-slate-300 ring-2 ring-amber-400'
                          : 'bg-slate-400/90';
                    }
                  } else if (kind === 'fleet') {
                    if (isSunk) bgClass = 'bg-red-950/90 ring-1 ring-red-500/40';
                    else if (ship) bgClass = 'bg-slate-400/90';
                    else if (shot === 'miss') bgClass = 'bg-[#0b233d]';
                    else bgClass = 'bg-[#103052]';
                  } else {
                    // radar
                    if (isSunk) bgClass = 'bg-red-950/90 ring-1 ring-red-500/40';
                    else if (ship && !shot) bgClass = 'bg-slate-500/75'; // Post-game unhit enemy reveal
                    else if (shot === 'hit') bgClass = 'bg-red-900/55';
                    else if (shot === 'miss') bgClass = 'bg-[#0b233d]';
                    else bgClass = disabled ? 'bg-[#103052]' : 'bg-[#103052] hover:bg-[#18487a] cursor-pointer';
                  }

                  const clickable =
                    kind === 'setup' ||
                    (kind === 'radar' && !disabled && !shot && !isPending);

                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={!clickable}
                      onMouseEnter={() => kind === 'setup' && setHoverCell([r, c])}
                      onMouseLeave={() => kind === 'setup' && setHoverCell(null)}
                      onClick={() => clickable && onCellClick && onCellClick(r, c)}
                      aria-label={`${formatCoordinate(r, c)}${shot ? ` ${shot}` : ''}`}
                      className={`aspect-square rounded-[4px] flex items-center justify-center transition-colors relative ${bgClass}`}
                    >
                      {shot === 'hit' && (
                        <span
                          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full shadow-sm border border-red-200/70 ${
                            isSunk ? 'bg-red-600' : 'bg-red-500'
                          }`}
                        />
                      )}
                      {shot === 'miss' && (
                        <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-slate-100 border border-sky-300/60 shadow-xs" />
                      )}
                      {isPending && (
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderSetupView = (title: string, subtitle: string, onConfirm: () => void, confirmText: string, waitingForOther = false) => {
    const placedIds = new Set(draftFleet.map((s) => s.id));
    const allPlaced = draftFleet.length === FLEET_TEMPLATES.length;

    return (
      <div className="bg-[#13161d] border border-white/10 rounded-2xl shadow-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">{title}</h2>
            <p className="text-xs text-slate-400">{subtitle}</p>
          </div>
          {!waitingForOther && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  setOrientation((o) => (o === 'H' ? 'V' : 'H'));
                }}
                className="h-9 px-3 rounded-xl bg-[#1a1f2b] border border-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw size={14} />
                <span>{orientation === 'H' ? 'Horizontal' : 'Vertical'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  setDraftFleet(generateRandomFleet());
                }}
                className="h-9 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-400/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Shuffle size={14} />
                <span>Randomize</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  setDraftFleet([]);
                  setSelectedShipId(FLEET_TEMPLATES[0].id);
                }}
                className="h-9 w-9 rounded-xl bg-[#1a1f2b] border border-white/10 hover:bg-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
                aria-label="Clear fleet"
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}
        </div>

        {waitingForOther ? (
          <div className="py-10 text-center space-y-2">
            <Shield size={32} className="mx-auto text-sky-400" />
            <p className="text-base font-bold text-white">Your Fleet is Locked</p>
            <p className="text-xs text-slate-400">Waiting for your opponent to finish placing their 5 ships...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-5 items-start">
            {renderGrid('setup', draftFleet, {}, [], handlePlaceDraftShip)}

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Select Ship (Press R to Rotate)
              </p>
              <div className="space-y-2">
                {FLEET_TEMPLATES.map((t) => {
                  const isPlaced = placedIds.has(t.id);
                  const isSelected = selectedShipId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        audio.playClick();
                        setSelectedShipId(t.id);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-500/15 border-sky-400/50 text-white'
                          : 'bg-[#0a0c10] border-white/10 text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          <span>{t.name}</span>
                          {isPlaced && <Check size={13} className="text-emerald-400" />}
                        </div>
                        <div className="flex gap-1 mt-1">
                          {Array.from({ length: t.size }).map((_, i) => (
                            <span
                              key={i}
                              className={`w-3.5 h-2 rounded-[2px] ${
                                isPlaced ? 'bg-sky-400' : 'bg-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-slate-400">
                        {t.size}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!allPlaced || onlineBusy}
                onClick={onConfirm}
                className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Anchor size={16} />
                <span>{onlineBusy ? 'Locking...' : confirmText}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-white font-tabletop overflow-y-auto select-none">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-16">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-4 pr-14 border-b border-white/10">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Battleship
            </h1>
            <p className="text-xs font-medium text-slate-400 font-mono-tabular">
              10×10 Naval Chart · 5-Ship Fleet · {mode === 'online' ? 'Online' : mode === 'ai' ? 'vs. Computer' : 'Pass & Play'}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="h-9 w-9 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </header>

        {/* Mode Switcher */}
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

        {/* Online Join / Create Hub */}
        {mode === 'online' && !roomId ? (
          <div className="max-w-xl mx-auto mt-2">
            <DaylightOnlinePanel
              accentBgClass="bg-sky-500 text-slate-950"
              accentHoverClass="hover:bg-sky-400"
              alias={alias}
              onAliasChange={setAlias}
              initialJoinCode={initialJoinId}
              busy={onlineBusy}
              error={onlineError}
              onCreateRoom={handleCreateOnlineRoom}
              onJoinRoom={handleJoinOnlineRoom}
            />
          </div>
        ) : (
          <div className="space-y-4">
            {isOnlineActive && (
              <div className="space-y-2.5">
                <RoomCodeBar roomId={roomId} gameKey="battleship" />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      setRoomId(null);
                      setOnlineDoc(null);
                      setMyOnlineFleet(null);
                    }}
                    className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut size={13} />
                    <span>Leave Room</span>
                  </button>
                </div>
              </div>
            )}

            {/* Online Waiting for Opponent */}
            {isOnlineActive && onlineDoc.status === 'waiting' && (
              <div className="bg-[#13161d] border border-white/10 rounded-2xl p-10 text-center space-y-2 shadow-xl">
                <Anchor size={34} className="mx-auto text-sky-400" />
                <h2 className="text-lg font-bold text-white">Waiting for Opponent</h2>
                <p className="text-sm text-slate-400">
                  Share Room Code <span className="font-mono-tabular font-bold text-white">{roomId}</span> or the invite link above to start placing fleets.
                </p>
              </div>
            )}

            {/* Online Setup Phase */}
            {isOnlineActive && onlineDoc.status === 'setup' && user && (
              renderSetupView(
                'Deploy Your Fleet',
                'Your ship coordinates are kept private on your side until the match concludes.',
                handleLockOnlineFleet,
                'Lock Fleet & Ready Up',
                Boolean(onlineDoc.readyMap[user.uid])
              )
            )}

            {/* Offline Setup Phases */}
            {!isOnlineActive && offlineStage === 'setup_p1' && (
              renderSetupView(
                mode === 'ai' ? 'Deploy Your Fleet' : 'Player 1 · Deploy Your Fleet',
                'Click any ship on the right and tap a grid square to place it, or tap Randomize.',
                handleConfirmOfflineFleet,
                mode === 'ai' ? 'Start Battle' : 'Lock Player 1 Fleet'
              )
            )}

            {!isOnlineActive && offlineStage === 'setup_p2' && (
              renderSetupView(
                'Player 2 · Deploy Your Fleet',
                'Player 1 should look away while you position your 5 ships.',
                handleConfirmOfflineFleet,
                'Lock Fleet & Start Battle'
              )
            )}

            {/* Pass & Play Privacy Handoff Curtain */}
            {!isOnlineActive && (offlineStage === 'handoff_p2_setup' || offlineStage === 'handoff_turn') && (
              <div className="bg-[#13161d] border border-white/10 rounded-2xl shadow-xl p-8 sm:p-12 text-center max-w-lg mx-auto space-y-4">
                <Eye size={34} className="mx-auto text-sky-400" />
                <h2 className="text-xl font-extrabold text-white">
                  {offlineStage === 'handoff_p2_setup'
                    ? 'Pass Device to Player 2'
                    : `Pass Device to Player ${offlineTurn}`}
                </h2>
                <p className="text-sm text-slate-300">
                  {offlineStage === 'handoff_p2_setup'
                    ? 'Player 1’s ships are hidden. Tap below when Player 2 is ready to place their fleet.'
                    : offlineEvent}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    audio.playClick();
                    setOfflineStage(offlineStage === 'handoff_p2_setup' ? 'setup_p2' : 'playing');
                  }}
                  className="h-11 px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-bold transition-colors cursor-pointer"
                >
                  {offlineStage === 'handoff_p2_setup' ? 'Ready — Place Player 2 Fleet' : `I'm Player ${offlineTurn} — Show My Radar`}
                </button>
              </div>
            )}

            {/* Active Battle or Finished Phase */}
            {((isOnlineActive && (onlineDoc.status === 'playing' || onlineDoc.status === 'finished')) ||
              (!isOnlineActive && (offlineStage === 'playing' || offlineStage === 'finished'))) && (
              <div className="space-y-4">
                {/* Compact Tactical HUD Strip */}
                <div className="bg-[#13161d] border border-white/10 rounded-2xl px-4 py-3.5 shadow-lg flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm sm:text-base font-bold text-white">{battleView.turnLabel}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{battleView.bannerText}</div>
                  </div>
                  <div className="text-xs font-mono-tabular font-semibold text-slate-300">
                    Enemy Ships Left: <span className="text-red-400 font-bold">{5 - battleView.enemySunk.length}/5</span>
                    {' · '}
                    Your Ships Left: <span className="text-sky-400 font-bold">{5 - battleView.mySunk.length}/5</span>
                  </div>
                </div>

                {/* Mobile Board Switcher */}
                <div className="flex lg:hidden justify-center">
                  <div className="inline-flex bg-[#13161d] border border-white/10 p-1 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => setMobileBoardTab('radar')}
                      className={`h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        mobileBoardTab === 'radar' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Crosshair size={14} />
                      <span>Enemy Radar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileBoardTab('fleet')}
                      className={`h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        mobileBoardTab === 'fleet' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Shield size={14} />
                      <span>Your Fleet</span>
                    </button>
                  </div>
                </div>

                {/* Dual Ocean Grids */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Enemy Radar */}
                  <div
                    className={`bg-[#13161d] border border-white/10 rounded-2xl p-4 shadow-xl space-y-3 ${
                      mobileBoardTab !== 'radar' ? 'hidden lg:block' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Crosshair size={15} className="text-red-400" />
                        <span>Enemy Radar</span>
                      </h3>
                      <span className="text-xs text-slate-400 font-mono-tabular">
                        {battleView.canFire ? 'Tap to fire' : battleView.isFinished ? 'Fleet revealed' : 'Standby'}
                      </span>
                    </div>

                    {renderGrid(
                      'radar',
                      battleView.revealedEnemyFleet,
                      battleView.myShots,
                      battleView.enemySunk,
                      isOnlineActive ? handleOnlineFire : handleOfflineFire,
                      !battleView.canFire,
                      battleView.pendingCoord
                    )}

                    {/* Enemy Fleet Remaining Strip */}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-slate-400">
                      {FLEET_TEMPLATES.map((t) => {
                        const sunk = battleView.enemySunk.some((s) => s.id === t.id);
                        return (
                          <span
                            key={t.id}
                            className={`font-medium ${sunk ? 'line-through text-red-400 font-semibold' : 'text-slate-400'}`}
                          >
                            {t.name} ({t.size})
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Your Fleet */}
                  <div
                    className={`bg-[#13161d] border border-white/10 rounded-2xl p-4 shadow-xl space-y-3 ${
                      mobileBoardTab !== 'fleet' ? 'hidden lg:block' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                        <Shield size={15} className="text-sky-400" />
                        <span>Your Fleet</span>
                      </h3>
                      <span className="text-xs text-slate-400 font-mono-tabular">
                        Red = Hit · White = Miss
                      </span>
                    </div>

                    {renderGrid(
                      'fleet',
                      battleView.myFleet,
                      battleView.enemyShots,
                      battleView.mySunk,
                      undefined,
                      true
                    )}

                    <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-slate-400">
                      {FLEET_TEMPLATES.map((t) => {
                        const sunk = battleView.mySunk.some((s) => s.id === t.id);
                        return (
                          <span
                            key={t.id}
                            className={`font-medium ${sunk ? 'line-through text-red-400 font-semibold' : 'text-slate-400'}`}
                          >
                            {t.name} ({t.size})
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="flex justify-center pt-1">
                  {isOnlineActive ? (
                    onlineDoc.status === 'finished' && (
                      <button
                        type="button"
                        onClick={handleOnlineRematch}
                        className="h-11 px-6 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <RotateCcw size={15} />
                        <span>Play Again (New Fleets)</span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        audio.playClick();
                        resetOffline();
                      }}
                      className="h-11 px-6 rounded-xl bg-white hover:bg-slate-200 text-slate-950 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={15} />
                      <span>{offlineStage === 'finished' ? 'Play New Battle' : 'Restart Battle'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

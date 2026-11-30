import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import {
  Ghost,
  Cpu,
  Users,
  Eye,
  EyeOff,
  Play,
  HelpCircle,
  Shield,
  MessageSquare,
  Crown,
  RotateCcw,
  UserX,
  Shuffle,
  Mic,
  CheckCircle2,
  Copy,
  Check,
  LogOut,
  Wifi,
  Plus,
  ArrowRight,
  PhoneCall,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { signInAnonymously, updateProfile, onAuthStateChanged, User } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { MR_WHITE_WORD_PAIRS, WordCategory } from '../data/mrWhiteWords';
import {
  Player,
  PlayerRole,
  RoleConfigMode,
  WinnerFaction,
  BOT_NAMES,
  pickWordPair,
  getRoleCounts,
  shuffleArray,
  pickFirstSpeaker,
  generateCpuRoundClues,
  isMrWhiteGuessCorrect,
  pickBotMrWhiteGuess,
  checkWinCondition,
} from '../utils/mrWhiteLogic';

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;
const STORAGE_KEY_ALIAS = 'mr_white_online_alias_v1';

const CATEGORIES: WordCategory[] = [
  'ALL',
  'FOOD',
  'ANIMALS',
  'PLACES',
  'TECH',
  'OBJECTS',
  'NATURE',
];

interface PendingMrWhiteGuess {
  playerId: string;
  playerName: string;
  isBot: boolean;
  guess: string | null;
  correct: boolean | null;
}

interface RevealedWords {
  civilian: string;
  civilianIcon: string;
  undercover: string | null;
  undercoverIcon: string | null;
}

interface OnlineMrWhiteGameDoc {
  id?: string;
  status: 'waiting' | 'playing' | 'finished';
  phase: 'lobby' | 'board' | 'elimination' | 'gameover';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  botIds: string[];
  botNames: Record<string, string>;
  roleMode: RoleConfigMode;
  category: WordCategory;
  round: number;
  firstSpeakerId: string | null;
  eliminatedIds: string[];
  revealedRoles: Record<string, PlayerRole>;
  cpuClues: Record<string, string>;
  suspectVotes: Record<string, string>;
  lastEliminatedId: string | null;
  pendingMrWhiteGuess: PendingMrWhiteGuess | null;
  winner: WinnerFaction | null;
  winReason: string;
  revealedWords: RevealedWords | null;
  matchHasUndercover: boolean;
  matchNumber: number;
  createdAt?: any;
  updatedAt?: any;
}

interface PlayerSecretDoc {
  kind: 'player';
  matchNumber: number;
  role: PlayerRole;
  word: string | null;
  wordIcon: string | null;
}

interface HostVaultDoc {
  kind: 'vault';
  matchNumber: number;
  pairId: string;
  civilian: string;
  civilianIcon: string;
  undercover: string;
  undercoverIcon: string;
  roles: Record<string, PlayerRole>;
  usedCpuClues: string[];
  usedPairIds: string[];
}

function CpuBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border border-cyan-400/45 bg-cyan-500/15 font-mono font-semibold tracking-[0.14em] text-cyan-300 uppercase shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-0.5 text-[9px]'
      }`}
      title="Computer Player"
    >
      <Cpu size={compact ? 9 : 10} />
      <span>CPU</span>
    </span>
  );
}

function getRoleBadge(role: PlayerRole) {
  if (role === 'mr_white') {
    return {
      label: 'MR. WHITE',
      cls: 'bg-white text-black border-white shadow-[0_0_20px_rgba(255,255,255,0.35)]',
    };
  }
  if (role === 'undercover') {
    return {
      label: 'UNDERCOVER',
      cls: 'bg-amber-500/20 text-amber-300 border-amber-400/60 shadow-[0_0_20px_rgba(245,158,11,0.2)]',
    };
  }
  return {
    label: 'CIVILIAN',
    cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/50',
  };
}

function loadSavedAlias(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY_ALIAS) || '';
  } catch {
    return '';
  }
}

function logFirestoreError(err: unknown, op: OperationType, path: string | null) {
  try {
    handleFirestoreError(err, op, path);
  } catch {
    // Logged structured FirestoreErrorInfo JSON safely without crashing UI
  }
}

interface MrWhiteOnlineProps {
  initialJoinId?: string | null;
  onOpenRules: () => void;
  onInRoomChange?: (inRoom: boolean) => void;
}

export default function MrWhiteOnline({
  initialJoinId,
  onOpenRules,
  onInRoomChange,
}: MrWhiteOnlineProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [aliasInput, setAliasInput] = useState<string>(
    () => auth.currentUser?.displayName || loadSavedAlias()
  );
  const [aliasSet, setAliasSet] = useState<boolean>(
    () => Boolean(auth.currentUser?.displayName)
  );
  const [authBusy, setAuthBusy] = useState(false);

  const [roomCodeInput, setRoomCodeInput] = useState(initialJoinId || '');
  const [gameId, setGameId] = useState<string | null>(null);
  const [game, setGame] = useState<OnlineMrWhiteGameDoc | null>(null);
  const [mySecret, setMySecret] = useState<PlayerSecretDoc | null>(null);
  const [hostVault, setHostVault] = useState<HostVaultDoc | null>(null);

  const [hideMyWord, setHideMyWord] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [mrWhiteGuessInput, setMrWhiteGuessInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const autoJoinedRef = useRef(false);

  useEffect(() => {
    onInRoomChange?.(Boolean(gameId));
  }, [gameId, onInRoomChange]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u?.displayName) {
        setAliasInput(u.displayName);
        setAliasSet(true);
      }
    });
    return () => unsub();
  }, []);

  // Auto-join from invite link once alias is ready
  useEffect(() => {
    if (initialJoinId && user && aliasSet && !gameId && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      void joinRoom(initialJoinId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialJoinId, user, aliasSet, gameId]);

  // Subscribe to active game room doc
  useEffect(() => {
    if (!gameId || !user || !aliasSet) {
      setGame(null);
      return;
    }
    const path = `mr_white_games/${gameId}`;
    const unsub = onSnapshot(
      doc(db, 'mr_white_games', gameId),
      (snap) => {
        if (snap.exists()) {
          setGame({ id: snap.id, ...(snap.data() as OnlineMrWhiteGameDoc) });
        } else {
          setError('Room no longer exists.');
          setGame(null);
          setGameId(null);
        }
      },
      (err) => {
        logFirestoreError(err, OperationType.GET, path);
        setError('Unable to sync room. Please rejoin.');
      }
    );
    return () => unsub();
  }, [gameId, user, aliasSet]);

  const isHost = Boolean(game && user && game.hostId === user.uid);

  // Subscribe to MY private secret card (only readable by me & host)
  useEffect(() => {
    if (!gameId || !user || !game || game.matchNumber < 1) {
      setMySecret(null);
      return;
    }
    const path = `mr_white_games/${gameId}/secrets/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'mr_white_games', gameId, 'secrets', user.uid),
      (snap) => {
        if (snap.exists()) {
          setMySecret(snap.data() as PlayerSecretDoc);
        } else {
          setMySecret(null);
        }
      },
      (err) => {
        logFirestoreError(err, OperationType.GET, path);
      }
    );
    return () => unsub();
  }, [gameId, user, game?.matchNumber]);

  // Subscribe to host_vault ONLY if I am the host
  useEffect(() => {
    if (!gameId || !user || !game || !isHost || game.matchNumber < 1) {
      setHostVault(null);
      return;
    }
    const path = `mr_white_games/${gameId}/secrets/host_vault`;
    const unsub = onSnapshot(
      doc(db, 'mr_white_games', gameId, 'secrets', 'host_vault'),
      (snap) => {
        if (snap.exists()) {
          setHostVault(snap.data() as HostVaultDoc);
        } else {
          setHostVault(null);
        }
      },
      (err) => {
        logFirestoreError(err, OperationType.GET, path);
      }
    );
    return () => unsub();
  }, [gameId, user, isHost, game?.matchNumber]);

  // Reset local selection / guess input when phase or round changes
  useEffect(() => {
    setSelectedTargetId(null);
    setMrWhiteGuessInput('');
  }, [game?.phase, game?.round, game?.matchNumber]);

  // Unified roster list (humans + CPUs)
  const roster = useMemo(() => {
    if (!game) return [];
    const eliminatedSet = new Set(game.eliminatedIds || []);
    const humans = game.playerIds.map((uid) => ({
      id: uid,
      name: game.playerNames[uid] || 'PLAYER',
      isBot: false,
      isAlive: !eliminatedSet.has(uid),
    }));
    const bots = (game.botIds || []).map((bid) => ({
      id: bid,
      name: game.botNames[bid] || bid.toUpperCase(),
      isBot: true,
      isAlive: !eliminatedSet.has(bid),
    }));
    return [...humans, ...bots];
  }, [game]);

  const aliveRoster = useMemo(() => roster.filter((p) => p.isAlive), [roster]);
  const totalPlayers = roster.length;
  const eliminatedCount = roster.length - aliveRoster.length;

  const firstSpeaker = useMemo(
    () => roster.find((p) => p.id === game?.firstSpeakerId) || null,
    [roster, game?.firstSpeakerId]
  );

  const selectedTarget = useMemo(
    () => roster.find((p) => p.id === selectedTargetId && p.isAlive) || null,
    [roster, selectedTargetId]
  );

  const suspectCounts = useMemo(() => {
    const map: Record<string, string[]> = {};
    if (!game?.suspectVotes) return map;
    const aliveIds = new Set(aliveRoster.map((p) => p.id));
    (Object.entries(game.suspectVotes) as [string, string][]).forEach(
      ([voterUid, targetId]) => {
        if (!aliveIds.has(voterUid) || !aliveIds.has(targetId)) return;
        if (!map[targetId]) map[targetId] = [];
        map[targetId].push(game.playerNames[voterUid] || 'PLAYER');
      }
    );
    return map;
  }, [game?.suspectVotes, game?.playerNames, aliveRoster]);

  // --- Host Automation: Validate Human Mr. White Guess OR Run Bot Mr. White Guess ---
  useEffect(() => {
    if (
      !isHost ||
      !game ||
      !gameId ||
      !hostVault ||
      game.phase !== 'elimination' ||
      !game.pendingMrWhiteGuess
    ) {
      return;
    }

    const pending = game.pendingMrWhiteGuess;

    // Case A: Human Mr. White submitted a guess -> Host verifies it immediately
    if (!pending.isBot && pending.guess !== null && pending.correct === null) {
      const correct = isMrWhiteGuessCorrect(pending.guess, hostVault.civilian);
      const path = `mr_white_games/${gameId}`;
      updateDoc(doc(db, 'mr_white_games', gameId), {
        pendingMrWhiteGuess: {
          ...pending,
          correct,
        },
        updatedAt: serverTimestamp(),
      }).catch((err) => logFirestoreError(err, OperationType.UPDATE, path));
      return;
    }

    // Case B: CPU Mr. White was eliminated -> Host picks a guess after 1.2s
    if (pending.isBot && pending.guess === null && pending.correct === null) {
      const pair =
        MR_WHITE_WORD_PAIRS.find((p) => p.id === hostVault.pairId) || {
          id: hostVault.pairId,
          category: 'OBJECTS' as const,
          civilian: hostVault.civilian,
          undercover: hostVault.undercover,
          civilianIcon: hostVault.civilianIcon,
          undercoverIcon: hostVault.undercoverIcon,
          civilianClues: [],
          undercoverClues: [],
          bluffClues: [],
        };
      const effectivePair = {
        ...pair,
        civilian: hostVault.civilian,
        undercover: hostVault.undercover,
      };

      const timer = setTimeout(() => {
        const botGuess = pickBotMrWhiteGuess(effectivePair, game.round);
        const correct = isMrWhiteGuessCorrect(botGuess, hostVault.civilian);
        const path = `mr_white_games/${gameId}`;
        updateDoc(doc(db, 'mr_white_games', gameId), {
          pendingMrWhiteGuess: {
            ...pending,
            guess: botGuess,
            correct,
          },
          updatedAt: serverTimestamp(),
        }).catch((err) => logFirestoreError(err, OperationType.UPDATE, path));
      }, 1200);

      return () => clearTimeout(timer);
    }
  }, [isHost, game, gameId, hostVault]);

  // --- Auth Handler ---
  const handleSetAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = aliasInput.trim().toUpperCase().slice(0, 14);
    if (!cleaned) {
      setError('Please enter a player name.');
      return;
    }
    setAuthBusy(true);
    setError(null);
    try {
      let authUser = auth.currentUser;
      if (!authUser) {
        const res = await signInAnonymously(auth);
        authUser = res.user;
      }
      await updateProfile(authUser, { displayName: cleaned });
      try {
        window.localStorage.setItem(STORAGE_KEY_ALIAS, cleaned);
      } catch {
        // Ignore storage errors
      }
      setAliasInput(cleaned);
      setUser(authUser);
      setAliasSet(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  // --- Room Actions ---
  const createRoom = async () => {
    if (!user || busyAction) return;
    setBusyAction(true);
    setError(null);
    const displayName = (aliasInput.trim() || user.displayName || 'PLAYER')
      .toUpperCase()
      .slice(0, 14);

    try {
      let code = '';
      let attempts = 0;
      while (attempts < 10) {
        const candidate = Math.floor(100000 + Math.random() * 900000).toString();
        const snap = await getDoc(doc(db, 'mr_white_games', candidate));
        if (!snap.exists()) {
          code = candidate;
          break;
        }
        attempts++;
      }
      if (!code) {
        setError('Could not allocate room code. Please try again.');
        return;
      }

      const payload: OnlineMrWhiteGameDoc = {
        status: 'waiting',
        phase: 'lobby',
        hostId: user.uid,
        playerIds: [user.uid],
        playerNames: { [user.uid]: displayName },
        botIds: [],
        botNames: {},
        roleMode: 'one_white',
        category: 'ALL',
        round: 0,
        firstSpeakerId: null,
        eliminatedIds: [],
        revealedRoles: {},
        cpuClues: {},
        suspectVotes: {},
        lastEliminatedId: null,
        pendingMrWhiteGuess: null,
        winner: null,
        winReason: '',
        revealedWords: null,
        matchHasUndercover: false,
        matchNumber: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const path = `mr_white_games/${code}`;
      try {
        await setDoc(doc(db, 'mr_white_games', code), payload);
        setGameId(code);
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, path);
        setError('Could not create room. Please try again.');
      }
    } catch (err) {
      logFirestoreError(err, OperationType.GET, 'mr_white_games');
      setError('Connection error while creating room.');
    } finally {
      setBusyAction(false);
    }
  };

  const joinRoom = async (rawCode: string) => {
    const code = rawCode.trim().replace(/\D/g, '').slice(0, 6);
    if (!user || !code) {
      setError('Enter a valid 6-digit room code.');
      return;
    }
    setBusyAction(true);
    setError(null);
    const path = `mr_white_games/${code}`;
    const displayName = (aliasInput.trim() || user.displayName || 'PLAYER')
      .toUpperCase()
      .slice(0, 14);

    try {
      const snap = await getDoc(doc(db, 'mr_white_games', code));
      if (!snap.exists()) {
        setError('Room not found. Check the 6-digit code.');
        return;
      }
      const data = snap.data() as OnlineMrWhiteGameDoc;
      const alreadyIn = data.playerIds.includes(user.uid);

      if (!alreadyIn) {
        if (data.status !== 'waiting') {
          setError('This match has already started.');
          return;
        }
        const currentTotal = data.playerIds.length + (data.botIds?.length || 0);
        if (currentTotal >= MAX_PLAYERS) {
          setError(`Room is full (max ${MAX_PLAYERS} players).`);
          return;
        }
        await updateDoc(doc(db, 'mr_white_games', code), {
          playerIds: [...data.playerIds, user.uid],
          playerNames: { ...data.playerNames, [user.uid]: displayName },
          updatedAt: serverTimestamp(),
        });
      }

      setGameId(code);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setError('Could not join room. Please check the code and try again.');
    } finally {
      setBusyAction(false);
    }
  };

  const leaveRoom = async () => {
    if (!gameId || !game || !user) {
      setGameId(null);
      setGame(null);
      return;
    }
    const path = `mr_white_games/${gameId}`;
    if (!isHost && game.status === 'waiting' && game.playerIds.includes(user.uid)) {
      const nextIds = game.playerIds.filter((id) => id !== user.uid);
      const nextNames = { ...game.playerNames };
      delete nextNames[user.uid];
      try {
        await updateDoc(doc(db, 'mr_white_games', gameId), {
          playerIds: nextIds,
          playerNames: nextNames,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, path);
      }
    }
    setGameId(null);
    setGame(null);
    setMySecret(null);
    setHostVault(null);
    setSelectedTargetId(null);
    setError(null);
  };

  const copyInviteLink = () => {
    if (!gameId) return;
    const url = `${window.location.origin}${window.location.pathname}?game=mrwhite&join=${gameId}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  // --- Host Lobby Configuration Updates ---
  const updateLobbyBots = async (delta: number) => {
    if (!isHost || !game || !gameId) return;
    const currentCount = game.botIds.length;
    const maxBots = Math.min(BOT_NAMES.length, MAX_PLAYERS - game.playerIds.length);
    const nextCount = Math.max(0, Math.min(maxBots, currentCount + delta));
    if (nextCount === currentCount) return;

    const nextBotIds = Array.from({ length: nextCount }, (_, i) => `cpu_${i}`);
    const nextBotNames: Record<string, string> = {};
    nextBotIds.forEach((bid, idx) => {
      nextBotNames[bid] = BOT_NAMES[idx % BOT_NAMES.length];
    });

    const nextTotal = game.playerIds.length + nextCount;
    let nextRoleMode = game.roleMode;
    if (nextRoleMode === 'two_whites' && nextTotal <= 6) nextRoleMode = 'one_white';
    if (nextRoleMode === 'white_and_undercover' && nextTotal < 4) nextRoleMode = 'one_white';

    const path = `mr_white_games/${gameId}`;
    try {
      await updateDoc(doc(db, 'mr_white_games', gameId), {
        botIds: nextBotIds,
        botNames: nextBotNames,
        roleMode: nextRoleMode,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setError('Failed to update CPU players.');
    }
  };

  const updateLobbyRoleMode = async (nextMode: RoleConfigMode) => {
    if (!isHost || !game || !gameId) return;
    if (nextMode === 'two_whites' && totalPlayers <= 6) return;
    if (nextMode === 'white_and_undercover' && totalPlayers < 4) return;
    const path = `mr_white_games/${gameId}`;
    try {
      await updateDoc(doc(db, 'mr_white_games', gameId), {
        roleMode: nextMode,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const updateLobbyCategory = async (nextCat: WordCategory) => {
    if (!isHost || !game || !gameId) return;
    const path = `mr_white_games/${gameId}`;
    try {
      await updateDoc(doc(db, 'mr_white_games', gameId), {
        category: nextCat,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // --- Host: Start Match / Play Again ---
  const startOnlineMatch = async () => {
    if (!isHost || !game || !gameId || busyAction) return;
    if (totalPlayers < MIN_PLAYERS || totalPlayers > MAX_PLAYERS) return;

    setBusyAction(true);
    setError(null);
    const path = `mr_white_games/${gameId}`;

    try {
      const prevUsedPairIds = hostVault?.usedPairIds || [];
      const pair = pickWordPair(game.category, prevUsedPairIds);
      const nextUsedPairIds = [...prevUsedPairIds.slice(-20), pair.id];
      const nextMatchNumber = (game.matchNumber || 0) + 1;

      // Normalize roleMode in case player count changed
      let effectiveMode: RoleConfigMode = game.roleMode;
      if (effectiveMode === 'two_whites' && totalPlayers <= 6) effectiveMode = 'one_white';
      if (effectiveMode === 'white_and_undercover' && totalPlayers < 4) {
        effectiveMode = 'one_white';
      }

      const { mrWhiteCount, undercoverCount } = getRoleCounts(totalPlayers, effectiveMode);

      const allEntries = [
        ...game.playerIds.map((uid) => ({
          id: uid,
          name: game.playerNames[uid] || 'PLAYER',
          isBot: false,
        })),
        ...game.botIds.map((bid) => ({
          id: bid,
          name: game.botNames[bid] || bid.toUpperCase(),
          isBot: true,
        })),
      ];

      // Build and randomly shuffle roles across all players (humans + CPUs)
      const roleDeck: PlayerRole[] = [];
      for (let i = 0; i < mrWhiteCount; i++) roleDeck.push('mr_white');
      for (let i = 0; i < undercoverCount; i++) roleDeck.push('undercover');
      while (roleDeck.length < allEntries.length) roleDeck.push('civilian');
      const shuffledRoles = shuffleArray(roleDeck);

      const rolesMap: Record<string, PlayerRole> = {};
      const fullPlayers: Player[] = allEntries.map((entry, idx) => {
        const role = shuffledRoles[idx];
        rolesMap[entry.id] = role;
        const word =
          role === 'mr_white'
            ? null
            : role === 'undercover'
              ? pair.undercover
              : pair.civilian;
        const wordIcon =
          role === 'mr_white'
            ? null
            : role === 'undercover'
              ? pair.undercoverIcon
              : pair.civilianIcon;
        return {
          id: entry.id,
          name: entry.name,
          isBot: entry.isBot,
          role,
          word,
          wordIcon,
          isAlive: true,
        };
      });

      const firstSpeakerId = pickFirstSpeaker(fullPlayers, 1);
      const { clueMap, allUsed } = generateCpuRoundClues(fullPlayers, pair, []);

      // Atomic writeBatch: private secret docs + host vault + public room doc
      const batch = writeBatch(db);

      for (const p of fullPlayers) {
        if (!p.isBot) {
          batch.set(doc(db, 'mr_white_games', gameId, 'secrets', p.id), {
            kind: 'player',
            matchNumber: nextMatchNumber,
            role: p.role,
            word: p.word,
            wordIcon: p.wordIcon,
            updatedAt: serverTimestamp(),
          });
        }
      }

      batch.set(doc(db, 'mr_white_games', gameId, 'secrets', 'host_vault'), {
        kind: 'vault',
        matchNumber: nextMatchNumber,
        pairId: pair.id,
        civilian: pair.civilian,
        civilianIcon: pair.civilianIcon,
        undercover: pair.undercover,
        undercoverIcon: pair.undercoverIcon,
        roles: rolesMap,
        usedCpuClues: allUsed,
        usedPairIds: nextUsedPairIds,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'mr_white_games', gameId), {
        status: 'playing',
        phase: 'board',
        roleMode: effectiveMode,
        round: 1,
        firstSpeakerId,
        eliminatedIds: [],
        revealedRoles: {},
        cpuClues: clueMap,
        suspectVotes: {},
        lastEliminatedId: null,
        pendingMrWhiteGuess: null,
        winner: null,
        winReason: '',
        revealedWords: null,
        matchHasUndercover: undercoverCount > 0,
        matchNumber: nextMatchNumber,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setHideMyWord(false);
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, path);
      setError('Failed to start match. Please try again.');
    } finally {
      setBusyAction(false);
    }
  };

  // --- Player Action: Toggle Suspect Marker on Board ---
  const handleCardClick = async (targetId: string) => {
    if (!game || !gameId || !user) return;
    if (isHost) {
      setSelectedTargetId((prev) => (prev === targetId ? null : targetId));
      return;
    }

    // Non-host alive player can mark who they suspect on the live board
    const amAlive = !game.eliminatedIds.includes(user.uid);
    if (!amAlive || targetId === user.uid) return;

    const nextVotes = { ...(game.suspectVotes || {}) };
    if (nextVotes[user.uid] === targetId) {
      delete nextVotes[user.uid];
    } else {
      nextVotes[user.uid] = targetId;
    }

    const path = `mr_white_games/${gameId}`;
    try {
      await updateDoc(doc(db, 'mr_white_games', gameId), {
        suspectVotes: nextVotes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // --- Host Action: Eliminate Selected Player ---
  const handleEliminateSelected = async () => {
    if (!isHost || !game || !gameId || !hostVault || !selectedTarget || busyAction) return;
    setBusyAction(true);
    setError(null);
    const path = `mr_white_games/${gameId}`;

    try {
      const targetId = selectedTarget.id;
      const role = hostVault.roles[targetId] || 'civilian';
      const nextEliminated = [...game.eliminatedIds, targetId];
      const nextRevealedRoles: Record<string, PlayerRole> = {
        ...game.revealedRoles,
        [targetId]: role,
      };

      const pendingGuess: PendingMrWhiteGuess | null =
        role === 'mr_white'
          ? {
              playerId: targetId,
              playerName: selectedTarget.name,
              isBot: selectedTarget.isBot,
              guess: null,
              correct: null,
            }
          : null;

      await updateDoc(doc(db, 'mr_white_games', gameId), {
        phase: 'elimination',
        eliminatedIds: nextEliminated,
        revealedRoles: nextRevealedRoles,
        lastEliminatedId: targetId,
        pendingMrWhiteGuess: pendingGuess,
        updatedAt: serverTimestamp(),
      });
      setSelectedTargetId(null);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setError('Failed to eliminate player.');
    } finally {
      setBusyAction(false);
    }
  };

  // --- Eliminated Human Mr. White Submits Guess ---
  const submitHumanMrWhiteGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!game || !gameId || !user || !game.pendingMrWhiteGuess || busyAction) return;
    const trimmed = mrWhiteGuessInput.trim().slice(0, 60);
    if (!trimmed) return;

    setBusyAction(true);
    setError(null);
    const path = `mr_white_games/${gameId}`;

    try {
      await updateDoc(doc(db, 'mr_white_games', gameId), {
        pendingMrWhiteGuess: {
          playerId: game.pendingMrWhiteGuess.playerId,
          playerName: game.pendingMrWhiteGuess.playerName,
          isBot: false,
          guess: trimmed,
          correct: null,
        },
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setError('Could not submit guess. Try again.');
    } finally {
      setBusyAction(false);
    }
  };

  // --- Host Action: Continue After Elimination ---
  const handleContinueAfterElimination = async () => {
    if (!isHost || !game || !gameId || !hostVault || busyAction) return;
    setBusyAction(true);
    setError(null);
    const path = `mr_white_games/${gameId}`;

    try {
      const revealedWords: RevealedWords = {
        civilian: hostVault.civilian,
        civilianIcon: hostVault.civilianIcon,
        undercover: game.matchHasUndercover ? hostVault.undercover : null,
        undercoverIcon: game.matchHasUndercover ? hostVault.undercoverIcon : null,
      };

      // Case 1: Eliminated Mr. White guessed correctly -> steals the win!
      if (game.pendingMrWhiteGuess?.correct) {
        await updateDoc(doc(db, 'mr_white_games', gameId), {
          status: 'finished',
          phase: 'gameover',
          winner: 'mr_white',
          winReason: `${game.pendingMrWhiteGuess.playerName} correctly guessed "${hostVault.civilian}" and stole the victory!`,
          revealedRoles: hostVault.roles,
          revealedWords,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      // Build current Player[] snapshot from hostVault to check win condition
      const eliminatedSet = new Set(game.eliminatedIds);
      const currentPlayers: Player[] = roster.map((entry) => ({
        id: entry.id,
        name: entry.name,
        isBot: entry.isBot,
        role: hostVault.roles[entry.id] || 'civilian',
        word: null,
        wordIcon: null,
        isAlive: !eliminatedSet.has(entry.id),
      }));

      const winCheck = checkWinCondition(currentPlayers);
      if (winCheck) {
        await updateDoc(doc(db, 'mr_white_games', gameId), {
          status: 'finished',
          phase: 'gameover',
          winner: winCheck.winner,
          winReason: winCheck.reason,
          revealedRoles: hostVault.roles,
          revealedWords,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      // Case 2: Match continues -> Next Round on Board
      const nextRound = game.round + 1;
      const nextFirstSpeaker = pickFirstSpeaker(currentPlayers, nextRound);

      const basePair = MR_WHITE_WORD_PAIRS.find((p) => p.id === hostVault.pairId);
      const swapped = basePair && basePair.civilian !== hostVault.civilian;
      const effectivePair = basePair
        ? swapped
          ? {
              ...basePair,
              civilian: hostVault.civilian,
              undercover: hostVault.undercover,
              civilianIcon: hostVault.civilianIcon,
              undercoverIcon: hostVault.undercoverIcon,
              civilianClues: basePair.undercoverClues,
              undercoverClues: basePair.civilianClues,
            }
          : basePair
        : {
            id: hostVault.pairId,
            category: 'OBJECTS' as const,
            civilian: hostVault.civilian,
            undercover: hostVault.undercover,
            civilianIcon: hostVault.civilianIcon,
            undercoverIcon: hostVault.undercoverIcon,
            civilianClues: [],
            undercoverClues: [],
            bluffClues: [],
          };

      const { clueMap, allUsed } = generateCpuRoundClues(
        currentPlayers,
        effectivePair,
        hostVault.usedCpuClues || []
      );

      const batch = writeBatch(db);
      batch.set(doc(db, 'mr_white_games', gameId, 'secrets', 'host_vault'), {
        ...hostVault,
        usedCpuClues: allUsed,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'mr_white_games', gameId), {
        phase: 'board',
        round: nextRound,
        firstSpeakerId: nextFirstSpeaker,
        cpuClues: clueMap,
        suspectVotes: {},
        lastEliminatedId: null,
        pendingMrWhiteGuess: null,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, path);
      setError('Failed to advance round.');
    } finally {
      setBusyAction(false);
    }
  };

  // --- Host Action: Back to Lobby ---
  const handleBackToLobby = async () => {
    if (!isHost || !game || !gameId || busyAction) return;
    setBusyAction(true);
    const path = `mr_white_games/${gameId}`;
    try {
      await updateDoc(doc(db, 'mr_white_games', gameId), {
        status: 'waiting',
        phase: 'lobby',
        round: 0,
        firstSpeakerId: null,
        eliminatedIds: [],
        revealedRoles: {},
        cpuClues: {},
        suspectVotes: {},
        lastEliminatedId: null,
        pendingMrWhiteGuess: null,
        winner: null,
        winReason: '',
        revealedWords: null,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, path);
      setError('Could not return to lobby.');
    } finally {
      setBusyAction(false);
    }
  };

  // ================= VIEW 1: ALIAS SETUP =================
  if (!user || !aliasSet) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-5"
      >
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-6 space-y-5 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 mx-auto">
            <PhoneCall size={22} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-light tracking-[0.25em] uppercase">
              Online Call Mode
            </h2>
            <p className="text-xs text-white/50 max-w-sm mx-auto leading-relaxed">
              Everyone gets their secret word privately on their own device. Talk on your
              call, discuss, and eliminate right on the shared board.
            </p>
          </div>

          <form onSubmit={handleSetAlias} className="space-y-3 max-w-xs mx-auto">
            <input
              type="text"
              value={aliasInput}
              onChange={(e) => setAliasInput(e.target.value.toUpperCase())}
              maxLength={14}
              placeholder="ENTER YOUR NAME"
              autoFocus
              className="w-full bg-black/60 border border-white/20 rounded-xl px-4 py-3.5 text-center text-xs tracking-[0.2em] text-white placeholder:text-white/30 focus:outline-none focus:border-white uppercase"
            />
            {error && <p className="text-xs text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={authBusy || !aliasInput.trim()}
              className="w-full py-3.5 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors disabled:opacity-35"
            >
              {authBusy ? 'CONNECTING...' : 'CONTINUE ONLINE'}
            </button>
          </form>
        </div>
      </motion.div>
    );
  }

  // ================= VIEW 2: CREATE OR JOIN ROOM =================
  if (!gameId || !game) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-4"
      >
        {/* Active Player Pill */}
        <div className="flex items-center justify-between bg-white/[0.03] border border-white/10 rounded-xl px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wifi size={14} className="text-emerald-400 shrink-0" />
            <span className="text-[10px] tracking-[0.18em] text-white/45 uppercase">
              Playing as
            </span>
            <span className="text-xs font-semibold tracking-[0.18em] text-white truncate">
              {user.displayName || aliasInput}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAliasSet(false)}
            className="text-[10px] tracking-[0.18em] text-white/45 hover:text-white uppercase transition-colors shrink-0"
          >
            Change
          </button>
        </div>

        {/* Create Room Card */}
        <div className="bg-white/[0.03] border border-white/15 rounded-2xl p-5 space-y-4">
          <div className="space-y-1">
            <div className="text-xs tracking-[0.2em] uppercase text-white font-medium">
              Host a New Room
            </div>
            <p className="text-[11px] text-white/50">
              Create a 6-digit room for 3–12 players and share the invite link on your
              call.
            </p>
          </div>
          <button
            type="button"
            onClick={createRoom}
            disabled={busyAction}
            className="w-full py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.26em] uppercase hover:bg-gray-200 transition-colors disabled:opacity-40 flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(255,255,255,0.14)]"
          >
            <Plus size={16} /> {busyAction ? 'CREATING...' : 'CREATE ONLINE ROOM'}
          </button>
        </div>

        {/* Join Room Card */}
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5 space-y-3">
          <div className="text-xs tracking-[0.2em] uppercase text-white/80 font-medium">
            Join with Room Code
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void joinRoom(roomCodeInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              inputMode="numeric"
              value={roomCodeInput}
              onChange={(e) =>
                setRoomCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="6-DIGIT CODE"
              maxLength={6}
              className="flex-1 bg-black/60 border border-white/15 rounded-xl px-4 py-3 text-center font-mono text-sm tracking-[0.3em] text-white placeholder:text-white/25 focus:outline-none focus:border-white"
            />
            <button
              type="submit"
              disabled={busyAction || roomCodeInput.length < 6}
              className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white hover:text-black border border-white/20 text-xs font-semibold tracking-[0.2em] uppercase transition-colors disabled:opacity-30 flex items-center gap-1.5"
            >
              JOIN <ArrowRight size={14} />
            </button>
          </form>
        </div>

        {error && (
          <div className="text-center text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-xl py-2.5 px-4">
            {error}
          </div>
        )}
      </motion.div>
    );
  }

  // ================= VIEW 3: ONLINE LOBBY =================
  if (game.phase === 'lobby') {
    const canUseUndercover = totalPlayers >= 4;
    const canUseTwoWhites = totalPlayers > 6;
    const { civilianCount, mrWhiteCount, undercoverCount } = getRoleCounts(
      totalPlayers,
      game.roleMode
    );
    const canStartOnline = totalPlayers >= MIN_PLAYERS && totalPlayers <= MAX_PLAYERS;

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-4"
      >
        {/* Room Code & Invite Header */}
        <div className="bg-white/[0.04] border border-white/15 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-[10px] tracking-[0.22em] text-white/45 uppercase">
              Online Room Code
            </div>
            <div className="font-mono text-3xl font-bold tracking-[0.28em] text-white mt-0.5">
              {game.id}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyInviteLink}
              className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] tracking-[0.16em] uppercase transition-colors flex items-center justify-center gap-2"
            >
              {copiedLink ? (
                <>
                  <Check size={14} className="text-emerald-400" /> Copied Link
                </>
              ) : (
                <>
                  <Copy size={14} /> Copy Invite
                </>
              )}
            </button>
            <button
              type="button"
              onClick={leaveRoom}
              className="p-2.5 rounded-xl border border-white/15 text-white/55 hover:text-red-400 hover:border-red-400/40 transition-colors"
              title="Leave Room"
              aria-label="Leave Room"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>

        {/* Joined Players Roster */}
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs tracking-[0.2em] text-white/75 uppercase">
              <Users size={15} />
              <span>
                Players ({totalPlayers}/{MAX_PLAYERS})
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenRules}
              className="text-white/45 hover:text-white transition-colors"
              aria-label="How to play"
            >
              <HelpCircle size={15} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {roster.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="text-xs tracking-[0.15em] text-white truncate">
                    {p.name}
                  </span>
                  {p.isBot && <CpuBadge compact />}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {p.id === game.hostId && (
                    <span className="px-1.5 py-0.5 rounded bg-white/15 text-[8px] tracking-[0.14em] text-white uppercase">
                      HOST
                    </span>
                  )}
                  {p.id === user.uid && (
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-[8px] tracking-[0.14em] text-cyan-300 uppercase">
                      YOU
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CPU Players Control (Host Editable, Guests Read-Only) */}
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu size={18} className={game.botIds.length > 0 ? 'text-cyan-400' : 'text-white/40'} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs tracking-[0.18em] uppercase text-white">
                  Computer Players
                </span>
                <CpuBadge compact />
              </div>
              <div className="text-[10px] text-white/45 mt-0.5">
                {game.botIds.length > 0
                  ? `${game.botIds.length} CPU player${game.botIds.length > 1 ? 's' : ''} added`
                  : 'Optional AI players to fill empty slots'}
              </div>
            </div>
          </div>

          {isHost ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => updateLobbyBots(-1)}
                disabled={game.botIds.length <= 0}
                className="w-8 h-8 rounded-lg border border-white/20 hover:bg-white/10 flex items-center justify-center text-sm disabled:opacity-30"
              >
                -
              </button>
              <span className="font-mono text-xs w-12 text-center text-cyan-300">
                {game.botIds.length} CPU
              </span>
              <button
                type="button"
                onClick={() => updateLobbyBots(1)}
                disabled={totalPlayers >= MAX_PLAYERS}
                className="w-8 h-8 rounded-lg border border-white/20 hover:bg-white/10 flex items-center justify-center text-sm disabled:opacity-30"
              >
                +
              </button>
            </div>
          ) : (
            <span className="font-mono text-xs text-cyan-300">
              {game.botIds.length} CPU
            </span>
          )}
        </div>

        {/* Role Configuration */}
        <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-white/75" />
              <span className="text-xs tracking-[0.18em] uppercase text-white">
                Infiltrator Roles
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] tracking-[0.12em] text-white/45 uppercase">
              <Shuffle size={11} /> Random Selection
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => isHost && updateLobbyRoleMode('one_white')}
              disabled={!isHost}
              className={`p-3 rounded-xl border text-left transition-all ${
                game.roleMode === 'one_white'
                  ? 'bg-white text-black border-white font-semibold'
                  : 'bg-black/40 border-white/15 text-white/75 hover:border-white/35'
              } ${!isHost ? 'cursor-default' : ''}`}
            >
              <div className="text-[11px] tracking-[0.14em] uppercase">1 Mr. White</div>
              <div
                className={`text-[9px] mt-0.5 ${
                  game.roleMode === 'one_white' ? 'text-black/65' : 'text-white/45'
                }`}
              >
                Classic mode
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                isHost && canUseUndercover && updateLobbyRoleMode('white_and_undercover')
              }
              disabled={!isHost || !canUseUndercover}
              className={`p-3 rounded-xl border text-left transition-all disabled:opacity-35 ${
                game.roleMode === 'white_and_undercover'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400 font-semibold'
                  : 'bg-black/40 border-white/15 text-white/75 hover:border-white/35'
              }`}
            >
              <div className="text-[11px] tracking-[0.14em] uppercase">
                1 White + 1 UC
              </div>
              <div className="text-[9px] mt-0.5 text-white/50">
                {canUseUndercover ? '1 Mr. White & 1 UC' : 'Needs 4+ players'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => isHost && canUseTwoWhites && updateLobbyRoleMode('two_whites')}
              disabled={!isHost || !canUseTwoWhites}
              className={`p-3 rounded-xl border text-left transition-all disabled:opacity-35 ${
                game.roleMode === 'two_whites'
                  ? 'bg-white/20 text-white border-white font-semibold'
                  : 'bg-black/40 border-white/15 text-white/75 hover:border-white/35'
              }`}
            >
              <div className="text-[11px] tracking-[0.14em] uppercase">2 Mr. Whites</div>
              <div className="text-[9px] mt-0.5 text-white/50">
                {canUseTwoWhites ? 'Double bluff mode' : 'Needs >6 players'}
              </div>
            </button>
          </div>

          {/* Distribution Summary */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-center">
            <div className="bg-cyan-500/10 border border-cyan-500/25 rounded-xl py-2 px-1">
              <div className="text-base font-mono font-bold text-cyan-300">
                {civilianCount}
              </div>
              <div className="text-[9px] tracking-[0.15em] text-cyan-200/70 uppercase">
                Civilians
              </div>
            </div>
            <div className="bg-white/10 border border-white/30 rounded-xl py-2 px-1">
              <div className="text-base font-mono font-bold text-white">
                {mrWhiteCount}
              </div>
              <div className="text-[9px] tracking-[0.15em] text-white/80 uppercase">
                {mrWhiteCount > 1 ? 'Mr. Whites' : 'Mr. White'}
              </div>
            </div>
            <div
              className={`rounded-xl py-2 px-1 border ${
                undercoverCount > 0
                  ? 'bg-amber-500/15 border-amber-400/40'
                  : 'bg-white/[0.02] border-white/5 opacity-40'
              }`}
            >
              <div
                className={`text-base font-mono font-bold ${
                  undercoverCount > 0 ? 'text-amber-300' : 'text-white/40'
                }`}
              >
                {undercoverCount}
              </div>
              <div className="text-[9px] tracking-[0.15em] text-white/70 uppercase">
                Undercover
              </div>
            </div>
          </div>
        </div>

        {/* Category */}
        <div className="space-y-2">
          <div className="text-[10px] tracking-[0.2em] text-white/45 uppercase px-1">
            Word Category
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => isHost && updateLobbyCategory(cat)}
                disabled={!isHost}
                className={`px-3 py-1.5 rounded-full text-[10px] tracking-[0.18em] transition-all border ${
                  game.category === cat
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-white/[0.03] text-white/60 border-white/10 hover:border-white/30 hover:text-white'
                } ${!isHost ? 'cursor-default' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="text-center text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-xl py-2.5 px-4">
            {error}
          </div>
        )}

        {/* Start or Waiting Banner */}
        {isHost ? (
          <>
            {!canStartOnline && (
              <div className="text-center text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-xl py-2.5 px-4">
                Need at least <strong>{MIN_PLAYERS} players</strong> (max {MAX_PLAYERS})
                to start. Share room code <span className="font-mono">{game.id}</span> or
                add CPU players.
              </div>
            )}
            <button
              type="button"
              onClick={startOnlineMatch}
              disabled={!canStartOnline || busyAction}
              className="w-full py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.28em] uppercase hover:bg-gray-200 transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_0_28px_rgba(255,255,255,0.18)]"
            >
              <Play size={16} />{' '}
              {busyAction ? 'DEALING WORDS...' : `START GAME (${totalPlayers} PLAYERS)`}
            </button>
          </>
        ) : (
          <div className="text-center py-4 px-4 rounded-xl bg-white/[0.04] border border-white/10 text-xs tracking-[0.18em] text-white/60 uppercase">
            Waiting for host to start the game...
          </div>
        )}
      </motion.div>
    );
  }

  // ================= VIEW 4: ONLINE BOARD (VOICE-CALL DISCUSSION & ELIMINATION) =================
  if (game.phase === 'board') {
    const amEliminated = game.eliminatedIds.includes(user.uid);
    const mySuspectId = game.suspectVotes?.[user.uid] || null;

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-5 flex-1"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-2 text-[10px] tracking-[0.22em] text-white/45 uppercase">
              <span>Round {game.round}</span>
              <span>•</span>
              <span className="font-mono text-white/60">ROOM {game.id}</span>
            </div>
            <h2 className="text-2xl font-light tracking-[0.22em]">
              DISCUSSION &amp; VOTE
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] tracking-[0.14em] font-mono">
              {aliveRoster.length} IN
            </span>
            {eliminatedCount > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-[10px] tracking-[0.14em] font-mono">
                {eliminatedCount} OUT
              </span>
            )}
            <button
              type="button"
              onClick={onOpenRules}
              className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-white/60 hover:text-white transition-colors"
              aria-label="Rules"
            >
              <HelpCircle size={15} />
            </button>
          </div>
        </div>

        {/* MY PRIVATE SECRET WORD CARD (Only visible on my device) */}
        <div
          className={`rounded-2xl border p-4 transition-all ${
            !mySecret || hideMyWord
              ? 'bg-white/[0.03] border-white/15'
              : mySecret.role === 'mr_white'
                ? 'bg-gradient-to-r from-white/15 to-white/[0.04] border-white/45'
                : 'bg-gradient-to-r from-cyan-500/15 to-black/60 border-cyan-400/40'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {hideMyWord || !mySecret ? (
                <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                  <EyeOff size={18} className="text-white/60" />
                </div>
              ) : mySecret.role === 'mr_white' ? (
                <div className="w-10 h-10 rounded-xl bg-white text-black flex items-center justify-center shrink-0">
                  <Ghost size={20} />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/45 flex items-center justify-center shrink-0">
                  <span className="text-xl leading-none" aria-hidden="true">
                    {mySecret.wordIcon}
                  </span>
                </div>
              )}

              <div className="min-w-0">
                <div className="text-[9px] tracking-[0.22em] text-white/50 uppercase">
                  {amEliminated ? 'Your Word (Eliminated)' : 'Your Secret Word'}
                </div>
                {hideMyWord ? (
                  <div className="text-sm tracking-[0.2em] text-white/45 uppercase mt-0.5">
                    HIDDEN • TAP SHOW
                  </div>
                ) : !mySecret ? (
                  <div className="text-sm tracking-[0.18em] text-white/50 mt-0.5">
                    Loading...
                  </div>
                ) : mySecret.role === 'mr_white' ? (
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-lg font-bold tracking-[0.2em] text-white">
                      MR. WHITE
                    </span>
                    <span className="text-[9px] tracking-[0.16em] px-2 py-0.5 rounded bg-black/50 border border-white/20 text-white/70">
                      NO WORD
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-lg leading-none" aria-hidden="true">
                      {mySecret.wordIcon}
                    </span>
                    <span className="text-xl font-semibold tracking-[0.12em] text-white truncate">
                      {mySecret.word}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setHideMyWord((prev) => !prev)}
              className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 hover:border-white/40 text-[10px] tracking-[0.16em] text-white/75 uppercase flex items-center gap-1.5 shrink-0"
            >
              {hideMyWord ? (
                <>
                  <Eye size={13} /> Show
                </>
              ) : (
                <>
                  <EyeOff size={13} /> Hide
                </>
              )}
            </button>
          </div>
        </div>

        {/* Voice Call Speaker Prompt */}
        {firstSpeaker && (
          <div className="flex items-center justify-between gap-3 bg-white/[0.03] border border-white/10 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Mic size={15} className="text-cyan-400 shrink-0" />
              <div className="text-xs text-white/75 truncate">
                <span className="text-white/45 uppercase tracking-[0.14em] text-[10px] mr-2">
                  Starts Round {game.round}:
                </span>
                <span className="font-semibold tracking-[0.14em] text-white">
                  {firstSpeaker.name}
                </span>
              </div>
              {firstSpeaker.isBot && <CpuBadge compact />}
            </div>
            <span className="text-[10px] tracking-[0.12em] text-white/40 uppercase shrink-0 hidden sm:inline">
              Speak on call
            </span>
          </div>
        )}

        {/* All Players Listed Together */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {roster.map((player) => {
            const isEliminated = !player.isAlive;
            const isHostSelected = isHost && selectedTargetId === player.id && player.isAlive;
            const isMySuspect = !isHost && mySuspectId === player.id && player.isAlive;
            const revealedRole = game.revealedRoles[player.id];
            const roleBadge = revealedRole ? getRoleBadge(revealedRole) : null;
            const botClue = player.isBot ? game.cpuClues?.[player.id] : null;
            const votersForPlayer = suspectCounts[player.id] || [];

            if (isEliminated) {
              return (
                <div
                  key={player.id}
                  className="p-4 rounded-2xl border border-red-500/70 bg-red-500/15 text-left flex flex-col gap-2.5 shadow-[0_0_20px_rgba(239,68,68,0.12)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserX size={15} className="text-red-400 shrink-0" />
                      <span className="text-sm font-semibold tracking-[0.16em] text-red-200 line-through truncate">
                        {player.name}
                      </span>
                      {player.isBot && <CpuBadge compact />}
                    </div>
                    <span className="px-2 py-0.5 rounded bg-red-500/30 border border-red-400/60 text-[9px] font-bold tracking-[0.16em] text-red-200 uppercase shrink-0">
                      ELIMINATED
                    </span>
                  </div>

                  {roleBadge && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-red-500/25">
                      <span className="text-[10px] tracking-[0.16em] text-red-300/70 uppercase">
                        Revealed Role
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[9px] tracking-[0.16em] font-semibold ${roleBadge.cls}`}
                      >
                        {roleBadge.label}
                      </span>
                    </div>
                  )}
                </div>
              );
            }

            const canClick =
              isHost || (!amEliminated && player.id !== user.uid);

            return (
              <button
                key={player.id}
                type="button"
                disabled={!canClick}
                onClick={() => handleCardClick(player.id)}
                className={`p-4 rounded-2xl border text-left transition-all flex flex-col gap-2.5 ${
                  isHostSelected
                    ? 'bg-red-500/15 border-red-400 text-white shadow-[0_0_24px_rgba(239,68,68,0.25)] scale-[1.01]'
                    : isMySuspect
                      ? 'bg-amber-500/15 border-amber-400/70 text-white'
                      : 'bg-white/[0.04] border-white/15 text-white hover:border-white/40 hover:bg-white/[0.07]'
                } ${!canClick ? 'cursor-default' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isHostSelected
                          ? 'bg-red-400 animate-pulse'
                          : 'bg-emerald-400'
                      }`}
                    />
                    <span className="text-sm font-medium tracking-[0.16em] truncate">
                      {player.name}
                    </span>
                    {player.isBot && <CpuBadge compact />}
                    {player.id === user.uid && (
                      <span className="text-[8px] px-1.5 py-0.5 rounded bg-white/10 text-white/60 tracking-[0.14em] uppercase shrink-0">
                        YOU
                      </span>
                    )}
                  </div>

                  {isHostSelected ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500 text-white text-[9px] font-bold tracking-[0.14em] uppercase shrink-0">
                      <CheckCircle2 size={10} /> Selected
                    </span>
                  ) : isMySuspect ? (
                    <span className="px-2 py-0.5 rounded bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[9px] font-semibold tracking-[0.14em] uppercase shrink-0">
                      Suspect
                    </span>
                  ) : (
                    <span className="text-[9px] tracking-[0.16em] text-white/35 uppercase shrink-0">
                      ALIVE
                    </span>
                  )}
                </div>

                {/* CPU Clue Display */}
                {player.isBot && botClue && (
                  <div className="flex items-center gap-2 bg-black/45 border border-cyan-500/25 rounded-lg px-2.5 py-1.5 w-full">
                    <MessageSquare size={12} className="text-cyan-400 shrink-0" />
                    <span className="text-[10px] tracking-[0.12em] text-white/50 uppercase">
                      R{game.round} Clue:
                    </span>
                    <span className="text-xs font-medium text-cyan-300 truncate">
                      &ldquo;{botClue}&rdquo;
                    </span>
                  </div>
                )}

                {/* Live Suspect Marks from Call Members */}
                {votersForPlayer.length > 0 && (
                  <div className="flex items-center flex-wrap gap-1 pt-1 border-t border-white/10 w-full">
                    <span className="text-[9px] tracking-[0.12em] text-amber-300/80 uppercase mr-1">
                      Suspected by:
                    </span>
                    {votersForPlayer.map((voterName, idx) => (
                      <span
                        key={`${voterName}-${idx}`}
                        className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[8px] tracking-[0.1em] text-amber-200"
                      >
                        {voterName}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="text-center text-xs text-red-300 bg-red-500/15 border border-red-500/40 rounded-xl py-2.5 px-4">
            {error}
          </div>
        )}

        {/* Elimination Action Bar */}
        <div className="mt-auto pt-4 border-t border-white/10 space-y-3">
          {isHost ? (
            selectedTarget ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-center gap-2 text-xs text-white/75">
                  <span className="text-white/50">Selected for elimination:</span>
                  <span className="font-semibold tracking-[0.16em] text-red-300">
                    {selectedTarget.name}
                  </span>
                  {selectedTarget.isBot && <CpuBadge compact />}
                </div>
                <button
                  type="button"
                  onClick={handleEliminateSelected}
                  disabled={busyAction}
                  className="w-full py-4 rounded-xl bg-red-500 text-white font-semibold text-xs tracking-[0.26em] uppercase hover:bg-red-400 transition-colors disabled:opacity-40 flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(239,68,68,0.3)]"
                >
                  <UserX size={16} />{' '}
                  {busyAction ? 'ELIMINATING...' : `ELIMINATE ${selectedTarget.name}`}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="text-center text-xs text-white/45 py-1">
                  Discuss on call, then click a player&apos;s name and click Eliminate.
                </div>
                <button
                  type="button"
                  disabled
                  className="w-full py-4 rounded-xl bg-white/5 border border-white/10 text-white/30 font-semibold text-xs tracking-[0.26em] uppercase cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <UserX size={16} /> ELIMINATE PLAYER
                </button>
              </div>
            )
          ) : (
            <div className="text-center text-xs text-white/50 bg-white/[0.03] border border-white/10 rounded-xl py-3.5 px-4">
              {amEliminated
                ? 'You have been eliminated. Watch the remaining rounds live!'
                : 'Discuss on call • Tap any player to mark your suspect • Host confirms elimination'}
            </div>
          )}

          <div className="flex items-center justify-center gap-4">
            {isHost && (
              <button
                type="button"
                onClick={handleBackToLobby}
                className="py-2 text-[10px] tracking-[0.2em] text-white/35 hover:text-white/75 uppercase transition-colors"
              >
                Return Room to Lobby
              </button>
            )}
            <button
              type="button"
              onClick={leaveRoom}
              className="py-2 text-[10px] tracking-[0.2em] text-white/35 hover:text-red-400 uppercase transition-colors"
            >
              Leave Room
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  // ================= VIEW 5: ONLINE ELIMINATION & MR. WHITE LAST CHANCE =================
  if (game.phase === 'elimination' && game.lastEliminatedId) {
    const eliminatedEntry = roster.find((p) => p.id === game.lastEliminatedId);
    const revealedRole = game.revealedRoles[game.lastEliminatedId] || 'civilian';
    const roleBadge = getRoleBadge(revealedRole);
    const pending = game.pendingMrWhiteGuess;
    const isMyMrWhiteGuess =
      Boolean(pending && !pending.isBot && pending.playerId === user.uid && pending.guess === null);
    const guessResolved = !pending || pending.correct !== null;

    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex-1 flex flex-col items-center justify-center text-center gap-6 py-6"
      >
        <div className="text-[10px] tracking-[0.28em] text-red-400/90 uppercase">
          Player Eliminated
        </div>

        <div className="w-full max-w-sm bg-white/[0.04] border border-red-500/40 rounded-3xl p-8 space-y-5 shadow-2xl">
          <div className="flex items-center justify-center gap-2 text-white/70 text-xs tracking-[0.2em]">
            <span className="text-red-300 font-semibold">
              {eliminatedEntry?.name || 'PLAYER'}
            </span>
            {eliminatedEntry?.isBot && <CpuBadge compact />}
            <span>WAS</span>
          </div>

          <div
            className={`inline-block px-6 py-2.5 rounded-full border text-sm font-bold tracking-[0.28em] ${roleBadge.cls}`}
          >
            {roleBadge.label}
          </div>

          {revealedRole === 'mr_white' && pending ? (
            <div className="pt-4 border-t border-white/10 space-y-4">
              <div className="text-xs tracking-[0.2em] uppercase text-white/80 font-medium">
                Mr. White&apos;s Last Chance
              </div>

              {pending.guess === null ? (
                isMyMrWhiteGuess ? (
                  <form onSubmit={submitHumanMrWhiteGuess} className="space-y-3">
                    <p className="text-xs text-white/55">
                      Guess the Civilians&apos; secret word correctly to steal the win!
                    </p>
                    <input
                      type="text"
                      value={mrWhiteGuessInput}
                      onChange={(e) => setMrWhiteGuessInput(e.target.value)}
                      maxLength={60}
                      placeholder="Enter your guess..."
                      autoFocus
                      className="w-full bg-black/60 border border-white/30 rounded-xl px-4 py-3 text-center text-sm tracking-[0.15em] text-white placeholder:text-white/30 focus:outline-none focus:border-white"
                    />
                    <button
                      type="submit"
                      disabled={!mrWhiteGuessInput.trim() || busyAction}
                      className="w-full py-3.5 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors disabled:opacity-30"
                    >
                      {busyAction ? 'SUBMITTING...' : 'LOCK IN GUESS'}
                    </button>
                  </form>
                ) : (
                  <div className="py-4 space-y-3">
                    <div className="flex justify-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-white animate-bounce" />
                      <span
                        className="w-2 h-2 rounded-full bg-white animate-bounce"
                        style={{ animationDelay: '0.15s' }}
                      />
                      <span
                        className="w-2 h-2 rounded-full bg-white animate-bounce"
                        style={{ animationDelay: '0.3s' }}
                      />
                    </div>
                    <p className="text-xs text-white/60">
                      Waiting for <strong>{pending.playerName}</strong> to guess the
                      secret word...
                    </p>
                  </div>
                )
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4"
                >
                  <div className="bg-black/50 border border-white/15 rounded-xl p-4">
                    <div className="text-[10px] tracking-[0.2em] text-white/45 uppercase mb-1">
                      Submitted Guess
                    </div>
                    <div className="text-lg font-semibold tracking-[0.15em] text-white">
                      &ldquo;{pending.guess}&rdquo;
                    </div>
                  </div>

                  {pending.correct === null ? (
                    <div className="text-xs tracking-[0.18em] uppercase text-white/60">
                      Verifying guess...
                    </div>
                  ) : pending.correct ? (
                    <div className="text-xs font-semibold tracking-[0.2em] uppercase text-emerald-400">
                      EXACT MATCH! MR. WHITE STEALS THE WIN!
                    </div>
                  ) : (
                    <div className="text-xs font-semibold tracking-[0.2em] uppercase text-red-400">
                      WRONG GUESS! MR. WHITE IS OUT!
                    </div>
                  )}
                </motion.div>
              )}
            </div>
          ) : (
            <div className="pt-4 border-t border-white/10">
              <p className="text-xs text-white/55">
                {revealedRole === 'undercover'
                  ? 'An Undercover agent has been exposed!'
                  : 'An innocent Civilian was eliminated.'}
              </p>
            </div>
          )}

          {guessResolved && (
            <div className="pt-2">
              {isHost ? (
                <button
                  type="button"
                  onClick={handleContinueAfterElimination}
                  disabled={busyAction}
                  className="w-full py-3.5 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors disabled:opacity-40"
                >
                  {busyAction ? 'UPDATING...' : 'CONTINUE'}
                </button>
              ) : (
                <div className="text-[11px] tracking-[0.16em] text-white/45 uppercase">
                  Waiting for host to continue...
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  // ================= VIEW 6: ONLINE GAME OVER =================
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col gap-5 my-auto"
    >
      {/* Winner Banner */}
      <div className="text-center bg-white/[0.04] border border-white/15 rounded-3xl p-7 space-y-3 shadow-2xl">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 border border-white/20 mb-1">
          {game.winner === 'mr_white' ? (
            <Ghost size={28} className="text-white" />
          ) : (
            <Crown
              size={28}
              className={
                game.winner === 'civilians' ? 'text-cyan-400' : 'text-amber-400'
              }
            />
          )}
        </div>
        <div className="text-[10px] tracking-[0.3em] text-white/50 uppercase">
          Protocol Complete
        </div>
        <h2 className="text-3xl font-light tracking-[0.28em] uppercase">
          {game.winner === 'civilians'
            ? 'CIVILIANS WIN'
            : game.winner === 'mr_white'
              ? 'MR. WHITE WINS'
              : game.winner === 'undercover'
                ? 'UNDERCOVER WINS'
                : 'INFILTRATORS WIN'}
        </h2>
        <p className="text-xs text-white/65 max-w-sm mx-auto">{game.winReason}</p>
      </div>

      {/* Secret Words Reveal with Small Icons */}
      {game.revealedWords && (
        <div
          className={`grid gap-3 ${
            game.matchHasUndercover && game.revealedWords.undercover
              ? 'grid-cols-2'
              : 'grid-cols-1'
          }`}
        >
          <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-2xl p-4 text-center">
            <div className="text-[10px] tracking-[0.22em] text-cyan-300/75 uppercase mb-1.5">
              Civilian Word
            </div>
            <div className="flex items-center justify-center gap-2 text-xl font-semibold tracking-[0.12em] text-white">
              <span className="text-xl leading-none" aria-hidden="true">
                {game.revealedWords.civilianIcon}
              </span>
              <span>{game.revealedWords.civilian}</span>
            </div>
          </div>
          {game.matchHasUndercover && game.revealedWords.undercover && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-center">
              <div className="text-[10px] tracking-[0.22em] text-amber-300/75 uppercase mb-1.5">
                Undercover Word
              </div>
              <div className="flex items-center justify-center gap-2 text-xl font-semibold tracking-[0.12em] text-white">
                <span className="text-xl leading-none" aria-hidden="true">
                  {game.revealedWords.undercoverIcon}
                </span>
                <span>{game.revealedWords.undercover}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full Dossier */}
      <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-4 space-y-2">
        <div className="text-[10px] tracking-[0.22em] text-white/45 uppercase mb-2">
          Full Dossier
        </div>
        {roster.map((p) => {
          const role = game.revealedRoles[p.id] || 'civilian';
          const badge = getRoleBadge(role);
          return (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 border ${
                p.isAlive
                  ? 'bg-black/40 border-white/10'
                  : 'bg-red-500/15 border-red-500/45'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`text-xs tracking-[0.15em] truncate ${
                    p.isAlive ? 'text-white' : 'text-red-300 line-through'
                  }`}
                >
                  {p.name}
                </span>
                {p.isBot && <CpuBadge compact />}
                {!p.isAlive && (
                  <span className="text-[8px] font-bold tracking-[0.14em] text-red-400 uppercase shrink-0">
                    OUT
                  </span>
                )}
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[9px] tracking-[0.18em] font-semibold shrink-0 ${badge.cls}`}
              >
                {badge.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Actions */}
      {isHost ? (
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={startOnlineMatch}
            disabled={busyAction}
            className="flex-1 py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
          >
            <RotateCcw size={15} /> {busyAction ? 'DEALING...' : 'PLAY AGAIN'}
          </button>
          <button
            type="button"
            onClick={handleBackToLobby}
            disabled={busyAction}
            className="flex-1 py-4 rounded-xl border border-white/20 text-white/80 hover:bg-white/10 text-xs tracking-[0.25em] uppercase transition-colors"
          >
            BACK TO LOBBY
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-center py-3.5 px-4 rounded-xl bg-white/[0.04] border border-white/10 text-xs tracking-[0.16em] text-white/55 uppercase">
            Waiting for host to start another match...
          </div>
          <button
            type="button"
            onClick={leaveRoom}
            className="w-full py-3 rounded-xl border border-white/15 text-white/60 hover:text-red-400 hover:border-red-400/40 text-xs tracking-[0.2em] uppercase transition-colors"
          >
            LEAVE ROOM
          </button>
        </div>
      )}
    </motion.div>
  );
}

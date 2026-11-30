import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Ghost,
  Cpu,
  Users,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  Play,
  HelpCircle,
  X,
  Shield,
  MessageSquare,
  Crown,
  RotateCcw,
  UserX,
  Shuffle,
  Mic,
  CheckCircle2,
  Wifi,
  Smartphone,
} from 'lucide-react';
import { WordCategory, WordPair } from '../data/mrWhiteWords';
import {
  Player,
  RoleConfigMode,
  WinnerFaction,
  BOT_NAMES,
  pickWordPair,
  getRoleCounts,
  assignRoles,
  pickFirstSpeaker,
  generateCpuRoundClues,
  isMrWhiteGuessCorrect,
  pickBotMrWhiteGuess,
  checkWinCondition,
} from '../utils/mrWhiteLogic';
import MrWhiteOnline from './MrWhiteOnline';

type GamePhase = 'SETUP' | 'REVEAL' | 'BOARD' | 'ELIMINATION' | 'GAMEOVER';

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;
const STORAGE_KEY_NAMES = 'mr_white_saved_human_names_v1';

const CATEGORIES: WordCategory[] = [
  'ALL',
  'FOOD',
  'ANIMALS',
  'PLACES',
  'TECH',
  'OBJECTS',
  'NATURE',
];

function loadSavedNames(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_NAMES);
    if (!raw) return ['PLAYER 1', 'PLAYER 2', 'PLAYER 3'];
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length >= 1 &&
      parsed.length <= MAX_PLAYERS &&
      parsed.every((item) => typeof item === 'string')
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return ['PLAYER 1', 'PLAYER 2', 'PLAYER 3'];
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

export default function MrWhiteGame({
  initialJoinId,
}: {
  initialJoinId?: string | null;
}) {
  // --- Mode State (Offline Pass & Play vs Online Multiplayer) ---
  const [playMode, setPlayMode] = useState<'offline' | 'online'>(() =>
    initialJoinId ? 'online' : 'offline'
  );
  const [onlineInRoom, setOnlineInRoom] = useState(false);

  // --- Setup State (Offline) ---
  const [humanNames, setHumanNames] = useState<string[]>(loadSavedNames);
  const [enableBots, setEnableBots] = useState(false);
  const [botCount, setBotCount] = useState(1);
  const [roleMode, setRoleMode] = useState<RoleConfigMode>('one_white');
  const [category, setCategory] = useState<WordCategory>('ALL');
  const [showRules, setShowRules] = useState(false);
  const [usedPairIds, setUsedPairIds] = useState<string[]>([]);

  // --- Active Match State ---
  const [phase, setPhase] = useState<GamePhase>('SETUP');
  const [wordPair, setWordPair] = useState<WordPair | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [round, setRound] = useState(1);

  // Reveal Phase
  const [revealIndex, setRevealIndex] = useState(0);
  const [cardRevealed, setCardRevealed] = useState(false);

  // Unified Player Board Phase
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [firstSpeakerId, setFirstSpeakerId] = useState<string | null>(null);
  const [cpuClues, setCpuClues] = useState<Record<string, string>>({});
  const [usedCpuClues, setUsedCpuClues] = useState<string[]>([]);

  // Elimination & Mr. White Final Guess
  const [eliminatedPlayer, setEliminatedPlayer] = useState<Player | null>(null);
  const [mrWhiteGuessInput, setMrWhiteGuessInput] = useState('');
  const [mrWhiteGuessResult, setMrWhiteGuessResult] = useState<{
    guess: string;
    correct: boolean;
  } | null>(null);

  // Winner
  const [winner, setWinner] = useState<WinnerFaction | null>(null);
  const [winReason, setWinReason] = useState('');

  // Persist previous human player names
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_NAMES, JSON.stringify(humanNames));
    } catch {
      // Ignore storage errors
    }
  }, [humanNames]);

  // Derived setup metrics
  const activeBots = enableBots ? botCount : 0;
  const totalPlayers = humanNames.length + activeBots;
  const canUseUndercover = totalPlayers >= 4;
  const canUseTwoWhites = totalPlayers > 6;

  // Keep roleMode valid if player count changes
  useEffect(() => {
    if (roleMode === 'two_whites' && totalPlayers <= 6) {
      setRoleMode('one_white');
    } else if (roleMode === 'white_and_undercover' && totalPlayers < 4) {
      setRoleMode('one_white');
    }
  }, [totalPlayers, roleMode]);

  // Keep botCount within MAX_PLAYERS if human count grows
  useEffect(() => {
    if (enableBots && humanNames.length + botCount > MAX_PLAYERS) {
      const allowed = Math.max(0, MAX_PLAYERS - humanNames.length);
      if (allowed === 0) {
        setEnableBots(false);
        setBotCount(1);
      } else {
        setBotCount(allowed);
      }
    }
  }, [humanNames.length, enableBots, botCount]);

  const { civilianCount, mrWhiteCount, undercoverCount } = useMemo(
    () => getRoleCounts(totalPlayers, roleMode),
    [totalPlayers, roleMode]
  );

  const canStart = totalPlayers >= MIN_PLAYERS && totalPlayers <= MAX_PLAYERS;

  const alivePlayers = useMemo(() => players.filter((p) => p.isAlive), [players]);
  const eliminatedCount = players.length - alivePlayers.length;
  const humanPlayers = useMemo(() => players.filter((p) => !p.isBot), [players]);
  const hasBotsInMatch = useMemo(() => players.some((p) => p.isBot), [players]);
  const matchHasUndercover = useMemo(
    () => players.some((p) => p.role === 'undercover'),
    [players]
  );

  const selectedPlayer = useMemo(
    () => players.find((p) => p.id === selectedPlayerId && p.isAlive) || null,
    [players, selectedPlayerId]
  );

  const firstSpeaker = useMemo(
    () => players.find((p) => p.id === firstSpeakerId) || null,
    [players, firstSpeakerId]
  );

  // --- Setup Handlers ---
  const addHuman = () => {
    if (totalPlayers >= MAX_PLAYERS) return;
    setHumanNames((prev) => [...prev, `PLAYER ${prev.length + 1}`]);
  };

  const removeHuman = (idx: number) => {
    if (humanNames.length <= 1) return;
    setHumanNames((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateHumanName = (idx: number, val: string) => {
    setHumanNames((prev) => prev.map((n, i) => (i === idx ? val.toUpperCase() : n)));
  };

  const toggleBots = () => {
    setEnableBots((prev) => {
      const next = !prev;
      if (next) {
        const maxAllowed = Math.max(0, MAX_PLAYERS - humanNames.length);
        if (maxAllowed === 0) return false;
        if (botCount > maxAllowed) setBotCount(maxAllowed);
      }
      return next;
    });
  };

  const adjustBotCount = (delta: number) => {
    const maxBots = Math.min(BOT_NAMES.length, MAX_PLAYERS - humanNames.length);
    setBotCount((prev) => Math.max(1, Math.min(maxBots, prev + delta)));
  };

  // --- Start Match ---
  const openBoardForRound = (
    currentPlayers: Player[],
    pair: WordPair,
    nextRound: number,
    prevUsedCpuClues: string[]
  ) => {
    const { clueMap, allUsed } = generateCpuRoundClues(
      currentPlayers,
      pair,
      prevUsedCpuClues
    );
    setRound(nextRound);
    setFirstSpeakerId(pickFirstSpeaker(currentPlayers, nextRound));
    setCpuClues(clueMap);
    setUsedCpuClues(allUsed);
    setSelectedPlayerId(null);
    setEliminatedPlayer(null);
    setMrWhiteGuessInput('');
    setMrWhiteGuessResult(null);
    setPhase('BOARD');
  };

  const startMatch = () => {
    if (!canStart) return;
    const pair = pickWordPair(category, usedPairIds);
    const assigned = assignRoles(humanNames, activeBots, roleMode, pair);

    setUsedPairIds((prev) => [...prev.slice(-20), pair.id]);
    setWordPair(pair);
    setPlayers(assigned);
    setRound(1);
    setRevealIndex(0);
    setCardRevealed(false);
    setSelectedPlayerId(null);
    setCpuClues({});
    setUsedCpuClues([]);
    setEliminatedPlayer(null);
    setMrWhiteGuessInput('');
    setMrWhiteGuessResult(null);
    setWinner(null);
    setWinReason('');
    setPhase('REVEAL');
  };

  // --- Reveal Phase Handlers ---
  const handleNextReveal = () => {
    setCardRevealed(false);
    if (revealIndex + 1 < humanPlayers.length) {
      setRevealIndex((prev) => prev + 1);
    } else if (wordPair) {
      openBoardForRound(players, wordPair, 1, []);
    }
  };

  // --- Board Elimination Handler ---
  const handleEliminateSelected = () => {
    if (!selectedPlayer) return;
    const targetId = selectedPlayer.id;

    const updatedPlayers = players.map((p) =>
      p.id === targetId ? { ...p, isAlive: false } : p
    );
    setPlayers(updatedPlayers);
    setEliminatedPlayer({ ...selectedPlayer, isAlive: false });
    setSelectedPlayerId(null);
    setMrWhiteGuessInput('');
    setMrWhiteGuessResult(null);
    setPhase('ELIMINATION');
  };

  // --- Bot Mr. White Last Chance Effect ---
  useEffect(() => {
    if (
      phase !== 'ELIMINATION' ||
      !eliminatedPlayer ||
      eliminatedPlayer.role !== 'mr_white' ||
      !eliminatedPlayer.isBot ||
      mrWhiteGuessResult !== null ||
      !wordPair
    ) {
      return;
    }

    const timer = setTimeout(() => {
      const botGuess = pickBotMrWhiteGuess(wordPair, round);
      const correct = isMrWhiteGuessCorrect(botGuess, wordPair.civilian);
      setMrWhiteGuessResult({ guess: botGuess, correct });
    }, 1200);

    return () => clearTimeout(timer);
  }, [phase, eliminatedPlayer, mrWhiteGuessResult, wordPair, round]);

  const submitMrWhiteGuess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wordPair || !mrWhiteGuessInput.trim()) return;
    const guess = mrWhiteGuessInput.trim();
    const correct = isMrWhiteGuessCorrect(guess, wordPair.civilian);
    setMrWhiteGuessResult({ guess, correct });
  };

  const resolveAfterElimination = () => {
    if (eliminatedPlayer?.role === 'mr_white' && mrWhiteGuessResult?.correct) {
      setWinner('mr_white');
      setWinReason(
        `${eliminatedPlayer.name} correctly guessed "${wordPair?.civilian}" and stole the victory!`
      );
      setPhase('GAMEOVER');
      return;
    }

    const winCheck = checkWinCondition(players);
    if (winCheck) {
      setWinner(winCheck.winner);
      setWinReason(winCheck.reason);
      setPhase('GAMEOVER');
    } else if (wordPair) {
      openBoardForRound(players, wordPair, round + 1, usedCpuClues);
    }
  };

  // --- Helper Styles ---
  const getRoleBadge = (role: Player['role']) => {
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
  };

  return (
    <div className="w-full h-full bg-[#08080b] text-white font-sans overflow-y-auto select-none relative">
      {/* Subtle Ambient Background */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[540px] h-[280px] bg-white/[0.04] blur-[110px] rounded-full" />
      </div>

      {/* Rules Modal */}
      <AnimatePresence>
        {showRules && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowRules(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#101015] border border-white/15 rounded-2xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Ghost size={18} className="text-white" />
                  <h3 className="text-sm tracking-[0.25em] font-medium uppercase">
                    How to Play
                  </h3>
                </div>
                <button
                  onClick={() => setShowRules(false)}
                  className="text-white/50 hover:text-white p-1"
                  aria-label="Close rules"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-3 text-xs text-white/75 leading-relaxed">
                <p>
                  <strong className="text-cyan-300">Civilians</strong> all receive the{' '}
                  <span className="text-white">same secret word</span>.
                </p>
                <p>
                  <strong className="text-white">Mr. White</strong> receives{' '}
                  <span className="text-white">no word at all</span> and must bluff by
                  listening to everyone else. For more than 6 players, you can add{' '}
                  <span className="text-white">2 Mr. Whites</span> or{' '}
                  <span className="text-white">1 Mr. White + 1 Undercover</span>.
                </p>
                <p>
                  <strong className="text-amber-300">Undercover</strong> gets a{' '}
                  <span className="text-white">closely related word</span>—and doesn&apos;t
                  know they are Undercover! Roles are assigned randomly every match.
                </p>
                <p>
                  <strong className="text-white">Playing Together:</strong> Once everyone
                  has seen their word, all players appear together on the board. Give
                  clues aloud around the room (CPU players display their clues on their
                  cards), then tap a player&apos;s name and hit{' '}
                  <span className="text-red-400">Eliminate</span>.
                </p>
                <p>
                  <strong className="text-white">Last Chance:</strong> If Mr. White is
                  eliminated, they get <span className="text-white">one guess</span> at
                  the Civilians&apos; word to steal the win!
                </p>
              </div>
              <button
                onClick={() => setShowRules(false)}
                className="w-full py-3 bg-white text-black text-xs font-semibold tracking-[0.25em] rounded-xl hover:bg-gray-200 transition-colors"
              >
                GOT IT
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Wrapper */}
      <div className="relative z-10 w-full max-w-xl mx-auto px-4 pt-16 pb-12 min-h-full flex flex-col">
        {/* Shared Header & Mode Switcher (shown on Setup / Online Home) */}
        {((playMode === 'offline' && phase === 'SETUP') ||
          (playMode === 'online' && !onlineInRoom)) && (
          <div className="flex flex-col gap-5 mb-5">
            <div className="text-center relative">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-white/10 border border-white/20 mb-3 shadow-[0_0_25px_rgba(255,255,255,0.12)]">
                <Ghost size={24} className="text-white" />
              </div>
              <h1 className="text-3xl sm:text-4xl font-light tracking-[0.35em] text-white">
                MR. WHITE
              </h1>
              <div className="flex items-center justify-center gap-3 mt-2">
                <p className="text-white/45 text-[11px] tracking-[0.22em] uppercase">
                  {playMode === 'online'
                    ? `Online Multiplayer • ${MIN_PLAYERS}–${MAX_PLAYERS} Players`
                    : `Pass & Play • ${MIN_PLAYERS}–${MAX_PLAYERS} Players`}
                </p>
                <button
                  onClick={() => setShowRules(true)}
                  className="text-white/50 hover:text-white transition-colors"
                  title="How to Play"
                  aria-label="How to Play"
                >
                  <HelpCircle size={15} />
                </button>
              </div>
            </div>

            {/* Offline vs Online Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 bg-white/[0.04] p-1.5 rounded-2xl border border-white/15">
              <button
                type="button"
                onClick={() => setPlayMode('offline')}
                className={`py-2.5 px-3 rounded-xl text-[11px] tracking-[0.18em] uppercase transition-all flex items-center justify-center gap-2 ${
                  playMode === 'offline'
                    ? 'bg-white text-black font-semibold shadow'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                <Smartphone size={14} />
                <span>Offline</span>
              </button>
              <button
                type="button"
                onClick={() => setPlayMode('online')}
                className={`py-2.5 px-3 rounded-xl text-[11px] tracking-[0.18em] uppercase transition-all flex items-center justify-center gap-2 ${
                  playMode === 'online'
                    ? 'bg-white text-black font-semibold shadow'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                <Wifi size={14} />
                <span>Online</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= ONLINE MULTIPLAYER MODE ================= */}
        {playMode === 'online' && (
          <MrWhiteOnline
            initialJoinId={initialJoinId}
            onOpenRules={() => setShowRules(true)}
            onInRoomChange={setOnlineInRoom}
          />
        )}

        {/* ================= OFFLINE SETUP PHASE ================= */}
        {playMode === 'offline' && phase === 'SETUP' && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-5"
          >

            {/* Human Players Card */}
            <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs tracking-[0.2em] text-white/70 uppercase">
                  <Users size={15} />
                  <span>
                    Human Players ({humanNames.length})
                  </span>
                </div>
                <button
                  onClick={addHuman}
                  disabled={totalPlayers >= MAX_PLAYERS}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] tracking-[0.15em] uppercase transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <Plus size={13} /> Add Player
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                {humanNames.map((name, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 bg-black/50 border border-white/10 rounded-xl px-3 py-2 focus-within:border-white/40 transition-colors"
                  >
                    <span className="text-[10px] font-mono text-white/30 w-5">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => updateHumanName(idx, e.target.value)}
                      maxLength={14}
                      placeholder={`PLAYER ${idx + 1}`}
                      className="flex-1 bg-transparent text-xs tracking-[0.15em] text-white focus:outline-none uppercase min-w-0"
                    />
                    {humanNames.length > 1 && (
                      <button
                        onClick={() => removeHuman(idx)}
                        className="text-white/30 hover:text-red-400 transition-colors p-1"
                        aria-label={`Remove ${name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="text-[10px] text-white/35 tracking-[0.12em]">
                Names are saved automatically for your next game. Total slots:{' '}
                <span className="text-white/65 font-mono">
                  {totalPlayers}/{MAX_PLAYERS}
                </span>
              </div>
            </div>

            {/* Computer Players Option */}
            <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Cpu size={18} className={enableBots ? 'text-cyan-400' : 'text-white/40'} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs tracking-[0.18em] uppercase text-white">
                        Computer Players
                      </span>
                      <CpuBadge compact />
                    </div>
                    <div className="text-[10px] text-white/45 mt-0.5">
                      {enableBots
                        ? 'CPU players are marked with a CPU tag and display clues'
                        : 'Pure Pass & Play with human players only'}
                    </div>
                  </div>
                </div>
                <button
                  onClick={toggleBots}
                  disabled={!enableBots && humanNames.length >= MAX_PLAYERS}
                  className={`w-12 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 disabled:opacity-30 ${
                    enableBots ? 'bg-cyan-500 justify-end' : 'bg-white/15 justify-start'
                  }`}
                  aria-label="Toggle computer players"
                >
                  <div className="w-5 h-5 rounded-full bg-white shadow" />
                </button>
              </div>

              {enableBots && (
                <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: botCount }).map((_, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/50 border border-cyan-500/30 text-[10px] tracking-[0.12em] text-white/85 font-mono"
                      >
                        <span>{BOT_NAMES[idx]}</span>
                        <CpuBadge compact />
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => adjustBotCount(-1)}
                      disabled={botCount <= 1}
                      className="w-8 h-8 rounded-lg border border-white/20 hover:bg-white/10 flex items-center justify-center text-sm disabled:opacity-30"
                    >
                      -
                    </button>
                    <span className="font-mono text-xs w-14 text-center text-cyan-300">
                      {botCount} CPU
                    </span>
                    <button
                      onClick={() => adjustBotCount(1)}
                      disabled={
                        botCount >=
                        Math.min(BOT_NAMES.length, MAX_PLAYERS - humanNames.length)
                      }
                      className="w-8 h-8 rounded-lg border border-white/20 hover:bg-white/10 flex items-center justify-center text-sm disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Roles Option */}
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

              {/* Role Mode Selector Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  onClick={() => setRoleMode('one_white')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    roleMode === 'one_white'
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-black/40 border-white/15 text-white/75 hover:border-white/35'
                  }`}
                >
                  <div className="text-[11px] tracking-[0.14em] uppercase">
                    1 Mr. White
                  </div>
                  <div
                    className={`text-[9px] mt-0.5 ${
                      roleMode === 'one_white' ? 'text-black/65' : 'text-white/45'
                    }`}
                  >
                    Classic mode
                  </div>
                </button>

                <button
                  onClick={() => canUseUndercover && setRoleMode('white_and_undercover')}
                  disabled={!canUseUndercover}
                  className={`p-3 rounded-xl border text-left transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                    roleMode === 'white_and_undercover'
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400 font-semibold shadow-[0_0_18px_rgba(245,158,11,0.2)]'
                      : 'bg-black/40 border-white/15 text-white/75 hover:border-white/35'
                  }`}
                >
                  <div className="text-[11px] tracking-[0.14em] uppercase">
                    1 White + 1 UC
                  </div>
                  <div className="text-[9px] mt-0.5 text-white/50">
                    {canUseUndercover ? '1 Mr. White & 1 Undercover' : 'Needs 4+ players'}
                  </div>
                </button>

                <button
                  onClick={() => canUseTwoWhites && setRoleMode('two_whites')}
                  disabled={!canUseTwoWhites}
                  className={`p-3 rounded-xl border text-left transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                    roleMode === 'two_whites'
                      ? 'bg-white/20 text-white border-white font-semibold shadow-[0_0_18px_rgba(255,255,255,0.2)]'
                      : 'bg-black/40 border-white/15 text-white/75 hover:border-white/35'
                  }`}
                >
                  <div className="text-[11px] tracking-[0.14em] uppercase">
                    2 Mr. Whites
                  </div>
                  <div className="text-[9px] mt-0.5 text-white/50">
                    {canUseTwoWhites ? 'Double bluff mode' : 'Needs >6 players'}
                  </div>
                </button>
              </div>

              {/* Role Distribution Summary */}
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

            {/* Word Category Selector */}
            <div className="space-y-2">
              <div className="text-[10px] tracking-[0.2em] text-white/45 uppercase px-1">
                Word Category
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-[10px] tracking-[0.18em] transition-all border ${
                      category === cat
                        ? 'bg-white text-black border-white font-semibold'
                        : 'bg-white/[0.03] text-white/60 border-white/10 hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Validation Warning */}
            {!canStart && (
              <div className="text-center text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded-xl py-2.5 px-4">
                Minimum <strong>{MIN_PLAYERS} players</strong> (max {MAX_PLAYERS}) required
                to play. Add a player or enable Computer Players.
              </div>
            )}

            {/* Start Button */}
            <button
              onClick={startMatch}
              disabled={!canStart}
              className="w-full py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.3em] uppercase hover:bg-gray-200 transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_0_30px_rgba(255,255,255,0.18)]"
            >
              <Play size={16} /> START GAME ({totalPlayers} PLAYERS)
            </button>
          </motion.div>
        )}

        {/* ================= PASS & REVEAL PHASE ================= */}
        {playMode === 'offline' && phase === 'REVEAL' && humanPlayers[revealIndex] && (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
            <div className="text-[10px] tracking-[0.25em] text-white/45 uppercase mb-6">
              Secret Word Distribution • {revealIndex + 1} / {humanPlayers.length}
            </div>

            <AnimatePresence mode="wait">
              {!cardRevealed ? (
                <motion.div
                  key={`pass-${revealIndex}`}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  className="w-full max-w-sm bg-white/[0.03] border border-white/15 rounded-3xl p-8 flex flex-col items-center gap-6 shadow-2xl"
                >
                  <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center">
                    <EyeOff size={28} className="text-white/80" />
                  </div>
                  <div className="space-y-2">
                    <div className="text-[11px] tracking-[0.25em] text-white/50 uppercase">
                      Pass Device To
                    </div>
                    <h2 className="text-3xl font-light tracking-[0.25em] text-white break-words">
                      {humanPlayers[revealIndex].name}
                    </h2>
                  </div>
                  <p className="text-xs text-white/45 leading-relaxed">
                    Make sure nobody else can see the screen before tapping reveal.
                  </p>
                  <button
                    onClick={() => setCardRevealed(true)}
                    className="w-full py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors flex items-center justify-center gap-2"
                  >
                    <Eye size={16} /> REVEAL MY WORD
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key={`card-${revealIndex}`}
                  initial={{ opacity: 0, rotateY: -25, scale: 0.94 }}
                  animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 220, damping: 20 }}
                  className={`w-full max-w-sm rounded-3xl p-8 flex flex-col items-center gap-6 border shadow-2xl ${
                    humanPlayers[revealIndex].role === 'mr_white'
                      ? 'bg-gradient-to-b from-white/15 to-white/[0.04] border-white/50 shadow-[0_0_50px_rgba(255,255,255,0.15)]'
                      : 'bg-gradient-to-b from-cyan-500/15 to-black/60 border-cyan-400/40 shadow-[0_0_50px_rgba(6,182,212,0.15)]'
                  }`}
                >
                  <div className="text-[10px] tracking-[0.25em] uppercase text-white/60">
                    {humanPlayers[revealIndex].name}
                  </div>

                  {humanPlayers[revealIndex].role === 'mr_white' ? (
                    <>
                      <div className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-[0_0_25px_rgba(255,255,255,0.5)]">
                        <Ghost size={30} />
                      </div>
                      <div className="space-y-2">
                        <div className="text-[10px] tracking-[0.3em] uppercase text-white/60">
                          You Are
                        </div>
                        <div className="text-3xl font-bold tracking-[0.25em] text-white">
                          MR. WHITE
                        </div>
                        <div className="inline-block mt-1 px-3 py-1 rounded-full bg-black/50 border border-white/20 text-[10px] tracking-[0.2em] text-white/70">
                          NO SECRET WORD
                        </div>
                      </div>
                      <p className="text-xs text-white/70 leading-relaxed">
                        Listen closely to other players&apos; clues, blend in, and figure
                        out the secret word.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-400/45 flex items-center justify-center shadow-[0_0_25px_rgba(6,182,212,0.2)]">
                        <span
                          className="text-3xl leading-none"
                          role="img"
                          aria-label={humanPlayers[revealIndex].word || 'Word icon'}
                        >
                          {humanPlayers[revealIndex].wordIcon}
                        </span>
                      </div>
                      <div className="space-y-2">
                        <div className="text-[10px] tracking-[0.3em] uppercase text-cyan-300/80">
                          Your Secret Word
                        </div>
                        <div className="flex items-center justify-center gap-2.5 py-1">
                          <span className="text-2xl leading-none" aria-hidden="true">
                            {humanPlayers[revealIndex].wordIcon}
                          </span>
                          <span className="text-3xl sm:text-4xl font-semibold tracking-[0.12em] text-white">
                            {humanPlayers[revealIndex].word}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-white/65 leading-relaxed">
                        Give a subtle clue so allies trust you—without giving the word
                        away to Mr. White.
                      </p>
                    </>
                  )}

                  <button
                    onClick={handleNextReveal}
                    className="w-full py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors"
                  >
                    {revealIndex + 1 < humanPlayers.length
                      ? 'HIDE & PASS TO NEXT'
                      : 'HIDE & SHOW ALL PLAYERS'}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {hasBotsInMatch && (
              <div className="mt-6 text-[10px] tracking-[0.2em] text-white/40 uppercase flex items-center gap-2">
                <CpuBadge compact />
                <span>Computer players received their roles secretly</span>
              </div>
            )}
          </div>
        )}

        {/* ================= UNIFIED PLAYERS BOARD PHASE ================= */}
        {playMode === 'offline' && phase === 'BOARD' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-5 flex-1"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <div className="text-[10px] tracking-[0.25em] text-white/45 uppercase">
                  Round {round} • Discussion &amp; Elimination
                </div>
                <h2 className="text-2xl font-light tracking-[0.25em]">ALL PLAYERS</h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] tracking-[0.16em] font-mono">
                  {alivePlayers.length} IN
                </span>
                {eliminatedCount > 0 && (
                  <span className="px-3 py-1 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-[10px] tracking-[0.16em] font-mono">
                    {eliminatedCount} OUT
                  </span>
                )}
                <button
                  onClick={() => setShowRules(true)}
                  className="p-2 rounded-full bg-white/5 hover:bg-white/15 text-white/60 hover:text-white transition-colors"
                  aria-label="Rules"
                >
                  <HelpCircle size={15} />
                </button>
              </div>
            </div>

            {/* Round First Speaker Prompt */}
            {firstSpeaker && (
              <div className="flex items-center justify-between gap-3 bg-white/[0.03] border border-white/10 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mic size={15} className="text-cyan-400 shrink-0" />
                  <div className="text-xs text-white/75 truncate">
                    <span className="text-white/45 uppercase tracking-[0.15em] text-[10px] mr-2">
                      Starts Round {round}:
                    </span>
                    <span className="font-semibold tracking-[0.14em] text-white">
                      {firstSpeaker.name}
                    </span>
                  </div>
                  {firstSpeaker.isBot && <CpuBadge compact />}
                </div>
                <span className="text-[10px] tracking-[0.14em] text-white/40 uppercase shrink-0 hidden sm:inline">
                  Tap a name to eliminate
                </span>
              </div>
            )}

            {/* All Players Listed Together */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {players.map((player) => {
                const isEliminated = !player.isAlive;
                const isSelected = selectedPlayerId === player.id && player.isAlive;
                const roleBadge = getRoleBadge(player.role);
                const botClue = player.isBot ? cpuClues[player.id] : null;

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
                    </div>
                  );
                }

                return (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() =>
                      setSelectedPlayerId((prev) =>
                        prev === player.id ? null : player.id
                      )
                    }
                    className={`p-4 rounded-2xl border text-left transition-all flex flex-col gap-2.5 ${
                      isSelected
                        ? 'bg-red-500/15 border-red-400 text-white shadow-[0_0_24px_rgba(239,68,68,0.25)] scale-[1.01]'
                        : 'bg-white/[0.04] border-white/15 text-white hover:border-white/40 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isSelected ? 'bg-red-400 animate-pulse' : 'bg-emerald-400'
                          }`}
                        />
                        <span className="text-sm font-medium tracking-[0.16em] truncate">
                          {player.name}
                        </span>
                        {player.isBot && <CpuBadge compact />}
                      </div>

                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500 text-white text-[9px] font-bold tracking-[0.14em] uppercase shrink-0">
                          <CheckCircle2 size={10} /> Selected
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
                          R{round} Clue:
                        </span>
                        <span className="text-xs font-medium text-cyan-300 truncate">
                          &ldquo;{botClue}&rdquo;
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Eliminate Action Bar */}
            <div className="mt-auto pt-4 border-t border-white/10 space-y-3">
              {selectedPlayer ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-center gap-2 text-xs text-white/75">
                    <span className="text-white/50">Selected for elimination:</span>
                    <span className="font-semibold tracking-[0.16em] text-red-300">
                      {selectedPlayer.name}
                    </span>
                    {selectedPlayer.isBot && <CpuBadge compact />}
                  </div>
                  <button
                    type="button"
                    onClick={handleEliminateSelected}
                    className="w-full py-4 rounded-xl bg-red-500 text-white font-semibold text-xs tracking-[0.26em] uppercase hover:bg-red-400 transition-colors flex items-center justify-center gap-2 shadow-[0_0_25px_rgba(239,68,68,0.3)]"
                  >
                    <UserX size={16} /> ELIMINATE {selectedPlayer.name}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-center text-xs text-white/45 py-1">
                    Click a player&apos;s name above, then click Eliminate.
                  </div>
                  <button
                    type="button"
                    disabled
                    className="w-full py-4 rounded-xl bg-white/5 border border-white/10 text-white/30 font-semibold text-xs tracking-[0.26em] uppercase cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    <UserX size={16} /> ELIMINATE PLAYER
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setPhase('SETUP')}
                className="w-full py-2.5 text-[10px] tracking-[0.22em] text-white/35 hover:text-white/75 uppercase transition-colors"
              >
                End Match &amp; Return to Setup
              </button>
            </div>
          </motion.div>
        )}

        {/* ================= ELIMINATION & MR. WHITE GUESS ================= */}
        {playMode === 'offline' && phase === 'ELIMINATION' && eliminatedPlayer && (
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
                <span className="text-red-300 font-semibold">{eliminatedPlayer.name}</span>
                {eliminatedPlayer.isBot && <CpuBadge compact />}
                <span>WAS</span>
              </div>

              <div
                className={`inline-block px-6 py-2.5 rounded-full border text-sm font-bold tracking-[0.28em] ${
                  getRoleBadge(eliminatedPlayer.role).cls
                }`}
              >
                {getRoleBadge(eliminatedPlayer.role).label}
              </div>

              {/* Mr. White Final Guess Flow */}
              {eliminatedPlayer.role === 'mr_white' ? (
                <div className="pt-4 border-t border-white/10 space-y-4">
                  <div className="text-xs tracking-[0.2em] uppercase text-white/80 font-medium">
                    Mr. White&apos;s Last Chance
                  </div>

                  {!mrWhiteGuessResult ? (
                    eliminatedPlayer.isBot ? (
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
                          {eliminatedPlayer.name} is guessing the secret word...
                        </p>
                      </div>
                    ) : (
                      <form onSubmit={submitMrWhiteGuess} className="space-y-3">
                        <p className="text-xs text-white/55">
                          Guess the Civilians&apos; secret word correctly to steal the
                          win!
                        </p>
                        <input
                          type="text"
                          value={mrWhiteGuessInput}
                          onChange={(e) => setMrWhiteGuessInput(e.target.value)}
                          placeholder="Enter your guess..."
                          autoFocus
                          className="w-full bg-black/60 border border-white/30 rounded-xl px-4 py-3 text-center text-sm tracking-[0.15em] text-white placeholder:text-white/30 focus:outline-none focus:border-white"
                        />
                        <button
                          type="submit"
                          disabled={!mrWhiteGuessInput.trim()}
                          className="w-full py-3.5 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors disabled:opacity-30"
                        >
                          LOCK IN GUESS
                        </button>
                      </form>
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
                          &ldquo;{mrWhiteGuessResult.guess}&rdquo;
                        </div>
                      </div>

                      {mrWhiteGuessResult.correct ? (
                        <div className="text-xs font-semibold tracking-[0.2em] uppercase text-emerald-400">
                          EXACT MATCH! MR. WHITE STEALS THE WIN!
                        </div>
                      ) : (
                        <div className="text-xs font-semibold tracking-[0.2em] uppercase text-red-400">
                          WRONG GUESS! MR. WHITE IS OUT!
                        </div>
                      )}

                      <button
                        onClick={resolveAfterElimination}
                        className="w-full py-3.5 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors"
                      >
                        {mrWhiteGuessResult.correct || checkWinCondition(players)
                          ? 'VIEW FINAL RESULTS'
                          : 'BACK TO PLAYERS'}
                      </button>
                    </motion.div>
                  )}
                </div>
              ) : (
                <div className="pt-4 border-t border-white/10 space-y-4">
                  <p className="text-xs text-white/55">
                    {eliminatedPlayer.role === 'undercover'
                      ? 'An Undercover agent has been exposed!'
                      : 'An innocent Civilian was eliminated.'}
                  </p>
                  <button
                    onClick={resolveAfterElimination}
                    className="w-full py-3.5 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors"
                  >
                    {checkWinCondition(players)
                      ? 'VIEW FINAL RESULTS'
                      : 'BACK TO PLAYERS'}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ================= GAME OVER PHASE ================= */}
        {playMode === 'offline' && phase === 'GAMEOVER' && wordPair && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-5 my-auto"
          >
            {/* Winner Banner */}
            <div className="text-center bg-white/[0.04] border border-white/15 rounded-3xl p-7 space-y-3 shadow-2xl">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 border border-white/20 mb-1">
                {winner === 'mr_white' ? (
                  <Ghost size={28} className="text-white" />
                ) : (
                  <Crown
                    size={28}
                    className={
                      winner === 'civilians' ? 'text-cyan-400' : 'text-amber-400'
                    }
                  />
                )}
              </div>
              <div className="text-[10px] tracking-[0.3em] text-white/50 uppercase">
                Protocol Complete
              </div>
              <h2 className="text-3xl font-light tracking-[0.28em] uppercase">
                {winner === 'civilians'
                  ? 'CIVILIANS WIN'
                  : winner === 'mr_white'
                    ? 'MR. WHITE WINS'
                    : winner === 'undercover'
                      ? 'UNDERCOVER WINS'
                      : 'INFILTRATORS WIN'}
              </h2>
              <p className="text-xs text-white/65 max-w-sm mx-auto">{winReason}</p>
            </div>

            {/* Secret Words Reveal with Small Icons */}
            <div
              className={`grid gap-3 ${
                matchHasUndercover ? 'grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-2xl p-4 text-center">
                <div className="text-[10px] tracking-[0.22em] text-cyan-300/75 uppercase mb-1.5">
                  Civilian Word
                </div>
                <div className="flex items-center justify-center gap-2 text-xl font-semibold tracking-[0.12em] text-white">
                  <span className="text-xl leading-none" aria-hidden="true">
                    {wordPair.civilianIcon}
                  </span>
                  <span>{wordPair.civilian}</span>
                </div>
              </div>
              {matchHasUndercover && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-center">
                  <div className="text-[10px] tracking-[0.22em] text-amber-300/75 uppercase mb-1.5">
                    Undercover Word
                  </div>
                  <div className="flex items-center justify-center gap-2 text-xl font-semibold tracking-[0.12em] text-white">
                    <span className="text-xl leading-none" aria-hidden="true">
                      {wordPair.undercoverIcon}
                    </span>
                    <span>{wordPair.undercover}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Full Player Roster */}
            <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-4 space-y-2">
              <div className="text-[10px] tracking-[0.22em] text-white/45 uppercase mb-2">
                Full Dossier
              </div>
              {players.map((p) => {
                const badge = getRoleBadge(p.role);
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
                          p.isAlive
                            ? 'text-white'
                            : 'text-red-300 line-through'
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
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={startMatch}
                className="flex-1 py-4 rounded-xl bg-white text-black font-semibold text-xs tracking-[0.25em] uppercase hover:bg-gray-200 transition-colors flex items-center justify-center gap-2"
              >
                <RotateCcw size={15} /> PLAY AGAIN
              </button>
              <button
                onClick={() => setPhase('SETUP')}
                className="flex-1 py-4 rounded-xl border border-white/20 text-white/80 hover:bg-white/10 text-xs tracking-[0.25em] uppercase transition-colors"
              >
                CHANGE SETUP
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}

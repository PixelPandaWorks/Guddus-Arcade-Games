import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  Clapperboard,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Film,
  Flame,
  Loader2,
  MessageSquareQuote,
  Minus,
  Music,
  Music2,
  Package,
  Pause,
  PawPrint,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wand2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  CHARADES_THEMES,
  CharadesCard,
  CharadesThemeId,
  buildCharadesDeck,
} from '../data/charadesDecks';
import {
  generateCustomThemeCards,
  generateFreshThemeCards,
} from '../utils/charadesAiGenerator';
import { gameAudio } from '../utils/gameAudio';

type PlayMode = 'teams' | 'quick';
type Phase = 'setup' | 'handoff' | 'countdown' | 'playing' | 'turn_summary' | 'game_over';
type CardOutcome = 'correct' | 'skipped' | 'timeout';

interface Team {
  id: string;
  name: string;
  score: number;
}

interface TurnEntry {
  card: CharadesCard;
  outcome: CardOutcome;
}

interface AiDeckPack {
  id: string;
  label: string;
  cards: CharadesCard[];
  enabled: boolean;
}

const DEFAULT_TEAM_NAMES = ['Team Alpha', 'Team Beta', 'Team Gamma', 'Team Delta'];
const TIMER_OPTIONS = [45, 60, 90, 120] as const;
const ROUNDS_OPTIONS = [1, 2, 3, 5] as const;
const CUSTOM_TOPIC_IDEAS = [
  '90s Bollywood',
  'Marvel Heroes',
  'Cricket Legends',
  'Harry Potter',
  'Anime',
  'Wedding Chaos',
] as const;

const AI_CUSTOM_META = {
  accentText: 'text-indigo-300',
  accentBorder: 'border-indigo-400/40',
  accentBg: 'bg-indigo-500/15',
};

function renderThemeIcon(id: CharadesThemeId | 'ai_custom', size = 16) {
  switch (id) {
    case 'hollywood':
      return <Clapperboard size={size} />;
    case 'bollywood':
      return <Film size={size} />;
    case 'songs_en':
      return <Music size={size} />;
    case 'songs_hi':
      return <Music2 size={size} />;
    case 'sports':
      return <Trophy size={size} />;
    case 'animals':
      return <PawPrint size={size} />;
    case 'objects':
      return <Package size={size} />;
    case 'idioms':
      return <MessageSquareQuote size={size} />;
    case 'actions':
      return <Briefcase size={size} />;
    case 'food':
      return <UtensilsCrossed size={size} />;
    case 'ai_custom':
      return <Wand2 size={size} />;
  }
}

function getThemeMeta(id: CharadesThemeId | 'ai_custom') {
  if (id === 'ai_custom') return AI_CUSTOM_META;
  return CHARADES_THEMES.find((t) => t.id === id) || CHARADES_THEMES[0];
}

export default function CharadesGame() {
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  // Setup state
  const [phase, setPhase] = useState<Phase>('setup');
  const [playMode, setPlayMode] = useState<PlayMode>('teams');
  const [selectedThemes, setSelectedThemes] = useState<CharadesThemeId[]>([
    'hollywood',
    'bollywood',
    'songs_en',
    'songs_hi',
  ]);
  const [roundSeconds, setRoundSeconds] = useState<number>(60);
  const [roundsPerTeam, setRoundsPerTeam] = useState<number>(3);
  const [skipLimit, setSkipLimit] = useState<number | null>(null); // null = unlimited
  const [teamCount, setTeamCount] = useState<number>(2);
  const [teamNameDrafts, setTeamNameDrafts] = useState<string[]>([...DEFAULT_TEAM_NAMES]);

  // Match state
  const [teams, setTeams] = useState<Team[]>([]);
  const [currentTeamIdx, setCurrentTeamIdx] = useState<number>(0);
  const [currentRound, setCurrentRound] = useState<number>(1);
  const [quickBestScore, setQuickBestScore] = useState<number>(0);
  const [totalCorrectAllMatch, setTotalCorrectAllMatch] = useState<number>(0);

  // Deck state
  const [deck, setDeck] = useState<CharadesCard[]>([]);
  const [deckCursor, setDeckCursor] = useState<number>(0);

  // AI custom & fresh packs state
  const [aiPacks, setAiPacks] = useState<AiDeckPack[]>([]);
  const [customTopicInput, setCustomTopicInput] = useState<string>('');
  const [aiBusy, setAiBusy] = useState<'custom' | 'fresh' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Active turn state
  const [countdownVal, setCountdownVal] = useState<number>(3);
  const [timeLeft, setTimeLeft] = useState<number>(60);
  const [paused, setPaused] = useState<boolean>(false);
  const [hideWord, setHideWord] = useState<boolean>(false);
  const [skipsUsed, setSkipsUsed] = useState<number>(0);
  const [turnEntries, setTurnEntries] = useState<TurnEntry[]>([]);
  const [flashState, setFlashState] = useState<'correct' | 'skip' | null>(null);

  const flashTimerRef = useRef<number | null>(null);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  const activeAiCards = useMemo(
    () => aiPacks.filter((p) => p.enabled).flatMap((p) => p.cards),
    [aiPacks]
  );

  const selectedPromptCount = useMemo(() => {
    const set = new Set(selectedThemes);
    const builtInCount = CHARADES_THEMES.reduce(
      (sum, theme) => (set.has(theme.id) ? sum + theme.prompts.length : sum),
      0
    );
    return builtInCount + activeAiCards.length;
  }, [activeAiCards.length, selectedThemes]);

  const currentCard: CharadesCard | null = deck[deckCursor] ?? null;
  const remainingCardsInSession = Math.max(0, deck.length - deckCursor);

  const drawNextCard = useCallback(() => {
    setDeckCursor((prev) => {
      if (prev + 1 < deck.length) {
        return prev + 1;
      }
      // All cards in this active session were played—reshuffle seamlessly so play never stalls
      const fresh = buildCharadesDeck(selectedThemes, activeAiCards);
      setDeck(fresh);
      return 0;
    });
  }, [activeAiCards, deck.length, selectedThemes]);

  const triggerFlash = useCallback((kind: 'correct' | 'skip') => {
    if (flashTimerRef.current) {
      window.clearTimeout(flashTimerRef.current);
    }
    setFlashState(kind);
    flashTimerRef.current = window.setTimeout(() => {
      setFlashState(null);
    }, 240);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  // =====================================
  // SETUP HANDLERS
  // =====================================
  const toggleTheme = (id: CharadesThemeId) => {
    gameAudio.click();
    setSelectedThemes((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectThemePreset = (ids: CharadesThemeId[]) => {
    gameAudio.click();
    setSelectedThemes(ids);
  };

  const collectKnownCardTexts = useCallback((): string[] => {
    const builtIn = CHARADES_THEMES.filter((t) => selectedThemes.includes(t.id)).flatMap(
      (t) => t.prompts
    );
    const existingAi = aiPacks.flatMap((p) => p.cards.map((c) => c.text));
    return [...builtIn, ...existingAi];
  }, [aiPacks, selectedThemes]);

  const handleGenerateCustomDeck = async (topicOverride?: string) => {
    const topic = (topicOverride ?? customTopicInput).trim().slice(0, 48);
    if (!topic || aiBusy) return;
    setAiBusy('custom');
    setAiError(null);
    try {
      const cards = await generateCustomThemeCards(topic, 30, collectKnownCardTexts());
      gameAudio.win();
      setAiPacks((prev) => [
        {
          id: `pack_${Date.now().toString(36)}`,
          label: topic,
          cards,
          enabled: true,
        },
        ...prev,
      ]);
      setCustomTopicInput('');
    } catch (err) {
      gameAudio.error();
      setAiError(err instanceof Error ? err.message : 'Could not generate custom theme cards.');
    } finally {
      setAiBusy(null);
    }
  };

  const handleGenerateFreshForSelected = async () => {
    if (selectedThemes.length === 0 || aiBusy) return;
    setAiBusy('fresh');
    setAiError(null);
    try {
      const cards = await generateFreshThemeCards(selectedThemes, 30, collectKnownCardTexts());
      gameAudio.win();
      const label =
        selectedThemes.length === 1
          ? `Fresh ${CHARADES_THEMES.find((t) => t.id === selectedThemes[0])?.shortLabel || 'Cards'}`
          : `Fresh Mix (${selectedThemes.length} themes)`;
      setAiPacks((prev) => [
        {
          id: `fresh_${Date.now().toString(36)}`,
          label,
          cards,
          enabled: true,
        },
        ...prev,
      ]);
    } catch (err) {
      gameAudio.error();
      setAiError(err instanceof Error ? err.message : 'Could not generate fresh cards.');
    } finally {
      setAiBusy(null);
    }
  };

  const toggleAiPack = (packId: string) => {
    gameAudio.click();
    setAiPacks((prev) =>
      prev.map((p) => (p.id === packId ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const removeAiPack = (packId: string) => {
    gameAudio.click();
    setAiPacks((prev) => prev.filter((p) => p.id !== packId));
  };

  const startNewGame = () => {
    if (selectedPromptCount === 0) return;
    gameAudio.click();
    const freshDeck = buildCharadesDeck(selectedThemes, activeAiCards);
    setDeck(freshDeck);
    setDeckCursor(0);
    setTotalCorrectAllMatch(0);

    if (playMode === 'teams') {
      const nextTeams: Team[] = Array.from({ length: teamCount }, (_, i) => ({
        id: `t_${i}`,
        name: teamNameDrafts[i]?.trim().slice(0, 20) || DEFAULT_TEAM_NAMES[i],
        score: 0,
      }));
      setTeams(nextTeams);
      setCurrentTeamIdx(0);
      setCurrentRound(1);
    } else {
      setTeams([]);
      setCurrentTeamIdx(0);
      setCurrentRound(1);
    }

    setTurnEntries([]);
    setSkipsUsed(0);
    setHideWord(false);
    setPaused(false);
    setPhase('handoff');
  };

  const beginCountdown = () => {
    gameAudio.click();
    setTurnEntries([]);
    setSkipsUsed(0);
    setHideWord(false);
    setPaused(false);
    setTimeLeft(roundSeconds);
    setCountdownVal(3);
    setPhase('countdown');
  };

  // =====================================
  // 3-2-1 COUNTDOWN EFFECT
  // =====================================
  useEffect(() => {
    if (phase !== 'countdown') return;
    if (countdownVal <= 0) {
      gameAudio.win();
      setPhase('playing');
      return;
    }
    const id = window.setTimeout(() => {
      if (countdownVal > 1) {
        gameAudio.click();
      }
      setCountdownVal((c) => c - 1);
    }, 650);
    return () => window.clearTimeout(id);
  }, [countdownVal, phase]);

  // =====================================
  // ACTIVE TURN TIMER EFFECT
  // =====================================
  const finishTurn = useCallback(
    (includeTimeoutCard: boolean) => {
      gameAudio.error();
      setPaused(false);
      setHideWord(false);
      if (includeTimeoutCard && currentCard) {
        setTurnEntries((prev) => [...prev, { card: currentCard, outcome: 'timeout' }]);
        drawNextCard();
      }
      setPhase('turn_summary');
    },
    [currentCard, drawNextCard]
  );

  useEffect(() => {
    if (phase !== 'playing' || paused) return;
    if (timeLeft <= 0) {
      finishTurn(true);
      return;
    }
    const id = window.setTimeout(() => {
      if (timeLeft <= 6 && timeLeft > 1) {
        gameAudio.click();
      }
      setTimeLeft((t) => Math.max(0, t - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [finishTurn, paused, phase, timeLeft]);

  // =====================================
  // ACTING ACTIONS (GOT IT / SKIP)
  // =====================================
  const skipsRemaining = skipLimit === null ? null : Math.max(0, skipLimit - skipsUsed);
  const canSkip = skipsRemaining === null || skipsRemaining > 0;

  const handleGotIt = useCallback(() => {
    if (phase !== 'playing' || paused || !currentCard) return;
    gameAudio.win();
    triggerFlash('correct');
    setHideWord(false);
    setTurnEntries((prev) => [...prev, { card: currentCard, outcome: 'correct' }]);
    drawNextCard();
  }, [currentCard, drawNextCard, paused, phase, triggerFlash]);

  const handleSkip = useCallback(() => {
    if (phase !== 'playing' || paused || !currentCard || !canSkip) return;
    gameAudio.click();
    triggerFlash('skip');
    setHideWord(false);
    setSkipsUsed((s) => s + 1);
    setTurnEntries((prev) => [...prev, { card: currentCard, outcome: 'skipped' }]);
    drawNextCard();
  }, [canSkip, currentCard, drawNextCard, paused, phase, triggerFlash]);

  // Keyboard shortcuts during play (desktop convenience)
  useEffect(() => {
    if (phase !== 'playing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        handleGotIt();
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleGotIt, handleSkip, phase]);

  // =====================================
  // TURN SUMMARY & SCORING
  // =====================================
  const turnScore = useMemo(
    () => turnEntries.filter((entry) => entry.outcome === 'correct').length,
    [turnEntries]
  );

  const toggleSummaryEntry = (index: number) => {
    gameAudio.click();
    setTurnEntries((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        return {
          ...item,
          outcome: item.outcome === 'correct' ? 'skipped' : 'correct',
        };
      })
    );
  };

  const commitTurnAndAdvance = () => {
    gameAudio.click();
    setTotalCorrectAllMatch((n) => n + turnScore);

    if (playMode === 'quick') {
      setQuickBestScore((best) => Math.max(best, turnScore));
      setCurrentRound((r) => r + 1);
      setPhase('handoff');
      return;
    }

    // Update current team's score
    setTeams((prev) =>
      prev.map((t, idx) => (idx === currentTeamIdx ? { ...t, score: t.score + turnScore } : t))
    );

    const isLastTeamInRound = currentTeamIdx + 1 >= teams.length;
    const isFinalRound = currentRound >= roundsPerTeam;

    if (isLastTeamInRound && isFinalRound) {
      gameAudio.win();
      setPhase('game_over');
      return;
    }

    if (isLastTeamInRound) {
      setCurrentTeamIdx(0);
      setCurrentRound((r) => r + 1);
    } else {
      setCurrentTeamIdx((idx) => idx + 1);
    }
    setPhase('handoff');
  };

  const activeTeam = teams[currentTeamIdx] ?? null;

  const sortedTeams = useMemo(
    () => [...teams].sort((a, b) => b.score - a.score),
    [teams]
  );
  const topScore = sortedTeams[0]?.score ?? 0;
  const winners = useMemo(
    () => sortedTeams.filter((t) => t.score === topScore),
    [sortedTeams, topScore]
  );

  const timerProgressPct = roundSeconds > 0 ? Math.max(0, Math.min(100, (timeLeft / roundSeconds) * 100)) : 0;
  const isUrgentTime = timeLeft <= 10;

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-slate-100 flex flex-col overflow-y-auto select-none">
      {/* Compact Header (leaves right clearance for EXIT) */}
      <header className="shrink-0 w-full max-w-3xl mx-auto px-4 pt-5 pb-3 pr-20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-[0.18em] text-white leading-tight">
            CHARADES
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {phase === 'setup'
              ? 'Act It Out · No Talking Allowed'
              : playMode === 'teams' && activeTeam
                ? `${activeTeam.name} · Round ${currentRound} of ${roundsPerTeam}`
                : `Quick Play · Turn ${currentRound}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {phase !== 'setup' && (
            <button
              type="button"
              onClick={() => {
                gameAudio.click();
                setPaused(false);
                setPhase('setup');
              }}
              className="h-10 px-3 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings2 size={14} />
              <span>Setup</span>
            </button>
          )}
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pb-20 pt-2 flex flex-col">
        {/* ============================================================
            PHASE 1: SETUP — THEMES, MODE, TIMER & TEAMS
           ============================================================ */}
        {phase === 'setup' && (
          <div className="w-full max-w-2xl mx-auto space-y-5">
            {/* Theme Selector Card */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 space-y-4 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-white">Choose Themes</h2>
                  <p className="text-xs text-slate-400">
                    Pick one theme or mix several together ({selectedPromptCount} cards ready)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectThemePreset(CHARADES_THEMES.map((t) => t.id))}
                    className="h-8 px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    All ({CHARADES_THEMES.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => selectThemePreset(['hollywood', 'bollywood'])}
                    className="h-8 px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    Movies
                  </button>
                  <button
                    type="button"
                    onClick={() => selectThemePreset(['songs_en', 'songs_hi'])}
                    className="h-8 px-2.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] font-semibold text-slate-200 cursor-pointer"
                  >
                    Songs
                  </button>
                  <button
                    type="button"
                    onClick={() => selectThemePreset([])}
                    className="h-8 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {CHARADES_THEMES.map((theme) => {
                  const active = selectedThemes.includes(theme.id);
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => toggleTheme(theme.id)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[82px] ${
                        active
                          ? `${theme.accentBg} ${theme.accentBorder} shadow-md`
                          : 'bg-[#0a0c10] border-white/10 hover:border-white/25 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={active ? theme.accentText : 'text-slate-400'}>
                          {renderThemeIcon(theme.id, 17)}
                        </span>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                            active
                              ? 'bg-white text-slate-950 border-white'
                              : 'border-white/20 text-transparent'
                          }`}
                        >
                          <Check size={12} strokeWidth={3} />
                        </span>
                      </div>
                      <div className="mt-2">
                        <div className="text-xs sm:text-sm font-bold text-white leading-tight">
                          {theme.label}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {theme.prompts.length} cards
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Fresh Cards & Custom Theme Generator Card */}
            <div className="bg-[#13161d] border border-indigo-400/25 rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-300">
                    <Wand2 size={13} />
                    <span>Unlimited AI Deck Generator</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-white mt-0.5">
                    Create Any Custom Theme or Add Fresh Cards
                  </h3>
                </div>

                <button
                  type="button"
                  disabled={selectedThemes.length === 0 || aiBusy !== null}
                  onClick={handleGenerateFreshForSelected}
                  className="h-9 px-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 disabled:opacity-40 border border-indigo-400/35 text-indigo-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {aiBusy === 'fresh' ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Generating...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} />
                      <span>+30 Fresh for Selected</span>
                    </>
                  )}
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenerateCustomDeck();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={customTopicInput}
                  onChange={(e) => {
                    setCustomTopicInput(e.target.value.slice(0, 48));
                    setAiError(null);
                  }}
                  placeholder="Custom theme (e.g. 90s Bollywood, Marvel, Cricket)..."
                  maxLength={48}
                  className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
                />
                <button
                  type="submit"
                  disabled={!customTopicInput.trim() || aiBusy !== null}
                  className="h-11 px-4 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {aiBusy === 'custom' ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 size={14} />
                      <span>Generate</span>
                    </>
                  )}
                </button>
              </form>

              {/* One-tap Custom Topic Ideas */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 mr-1">Try:</span>
                {CUSTOM_TOPIC_IDEAS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={() => void handleGenerateCustomDeck(idea)}
                    className="h-7 px-2.5 rounded-lg bg-[#0a0c10] hover:bg-white/10 disabled:opacity-40 border border-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    + {idea}
                  </button>
                ))}
              </div>

              {/* Generated AI Deck Packs */}
              {aiPacks.length > 0 && (
                <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                  {aiPacks.map((pack) => (
                    <div
                      key={pack.id}
                      className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        pack.enabled
                          ? 'bg-indigo-500/20 border-indigo-400/45 text-indigo-100'
                          : 'bg-[#0a0c10] border-white/10 text-slate-400 opacity-65'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleAiPack(pack.id)}
                        className="inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles size={12} className="text-indigo-300 shrink-0" />
                        <span>{pack.label}</span>
                        <span className="text-[10px] font-mono text-indigo-300/90">
                          ({pack.cards.length})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeAiPack(pack.id)}
                        aria-label={`Remove ${pack.label}`}
                        className="w-5 h-5 rounded-md hover:bg-white/15 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {aiError && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 text-rose-200 text-xs">
                  <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                  <span>{aiError}</span>
                </div>
              )}
            </div>

            {/* Game Settings Card */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 space-y-5 shadow-xl">
              {/* Mode Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Game Mode</h3>
                  <p className="text-xs text-slate-400">
                    {playMode === 'teams'
                      ? '2–4 teams take turns and compete for the trophy'
                      : 'Fast solo or group rounds with no team setup'}
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-[#0a0c10] border border-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.click();
                      setPlayMode('teams');
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      playMode === 'teams' ? 'bg-fuchsia-500 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Users size={13} />
                    <span>Teams</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.click();
                      setPlayMode('quick');
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      playMode === 'quick' ? 'bg-fuchsia-500 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Zap size={13} />
                    <span>Quick Play</span>
                  </button>
                </div>
              </div>

              {/* Teams Configuration */}
              {playMode === 'teams' && (
                <div className="pt-4 border-t border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Teams
                      </span>
                      <div className="inline-flex items-center gap-1 bg-[#0a0c10] border border-white/10 rounded-lg p-0.5">
                        <button
                          type="button"
                          disabled={teamCount <= 2}
                          onClick={() => {
                            gameAudio.click();
                            setTeamCount((c) => Math.max(2, c - 1));
                          }}
                          aria-label="Remove team"
                          className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="w-6 text-center text-xs font-mono font-bold text-white">
                          {teamCount}
                        </span>
                        <button
                          type="button"
                          disabled={teamCount >= 4}
                          onClick={() => {
                            gameAudio.click();
                            setTeamCount((c) => Math.min(4, c + 1));
                          }}
                          aria-label="Add team"
                          className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-30 flex items-center justify-center text-slate-200 cursor-pointer"
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Rounds
                      </span>
                      <div className="inline-flex rounded-lg bg-[#0a0c10] border border-white/10 p-0.5 gap-0.5">
                        {ROUNDS_OPTIONS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => {
                              gameAudio.click();
                              setRoundsPerTeam(r);
                            }}
                            className={`h-7 w-7 rounded-md text-xs font-mono font-bold cursor-pointer transition-colors ${
                              roundsPerTeam === r
                                ? 'bg-white text-slate-950'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Array.from({ length: teamCount }, (_, i) => (
                      <input
                        key={i}
                        type="text"
                        value={teamNameDrafts[i] ?? DEFAULT_TEAM_NAMES[i]}
                        maxLength={20}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, 20);
                          setTeamNameDrafts((prev) => {
                            const next = [...prev];
                            next[i] = val;
                            return next;
                          });
                        }}
                        placeholder={DEFAULT_TEAM_NAMES[i]}
                        className="h-10 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-fuchsia-400"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Timer & Skips Row */}
              <div className="pt-4 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Clock size={13} className="text-fuchsia-400" />
                    <span>Turn Timer</span>
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TIMER_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          gameAudio.click();
                          setRoundSeconds(sec);
                        }}
                        className={`h-9 rounded-xl text-xs font-mono font-bold border cursor-pointer transition-colors ${
                          roundSeconds === sec
                            ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-200'
                            : 'bg-[#0a0c10] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <SkipForward size={13} className="text-amber-400" />
                    <span>Skips per Turn</span>
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.click();
                        setSkipLimit(null);
                      }}
                      className={`h-9 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                        skipLimit === null
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0a0c10] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      Unlimited
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.click();
                        setSkipLimit(3);
                      }}
                      className={`h-9 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                        skipLimit === 3
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0a0c10] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      Max 3 Skips
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={selectedPromptCount === 0}
                onClick={startNewGame}
                className="w-full h-12 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-fuchsia-500/20"
              >
                <Play size={16} fill="currentColor" />
                <span>
                  {selectedPromptCount === 0
                    ? 'Select or Generate at Least One Theme'
                    : `Start Charades (${selectedPromptCount} Unique Cards)`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            PHASE 2: HANDOFF — PASS DEVICE TO THE ACTOR
           ============================================================ */}
        {phase === 'handoff' && (
          <div className="w-full max-w-md mx-auto my-auto space-y-4">
            <div className="bg-[#13161d] border border-white/10 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-300 flex items-center justify-center">
                <Flame size={32} />
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-mono uppercase tracking-[0.2em] text-fuchsia-300 font-semibold">
                  {playMode === 'teams'
                    ? `Round ${currentRound} of ${roundsPerTeam}`
                    : `Turn #${currentRound}${quickBestScore > 0 ? ` · Best ${quickBestScore}` : ''}`}
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                  {playMode === 'teams' && activeTeam ? activeTeam.name : 'Actor Up!'}
                </h2>
                <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                  Hand the screen to the actor so guessers cannot see. You have{' '}
                  <span className="text-white font-semibold">{roundSeconds} seconds</span> to act out as many cards as you can—no speaking or lip-syncing!
                </p>
                <p className="text-[11px] font-mono text-slate-500">
                  {remainingCardsInSession} unplayed cards left in this session
                </p>
              </div>

              {playMode === 'teams' && teams.length > 0 && (
                <div className="grid grid-cols-2 gap-2 text-left">
                  {teams.map((t, idx) => (
                    <div
                      key={t.id}
                      className={`px-3 py-2 rounded-xl border flex items-center justify-between text-xs ${
                        idx === currentTeamIdx
                          ? 'bg-fuchsia-500/15 border-fuchsia-400/45 text-white'
                          : 'bg-[#0a0c10] border-white/10 text-slate-300'
                      }`}
                    >
                      <span className="font-semibold truncate">{t.name}</span>
                      <span className="font-mono font-bold text-fuchsia-300 shrink-0 ml-2">
                        {t.score}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={beginCountdown}
                className="w-full h-14 rounded-2xl bg-fuchsia-500 hover:bg-fuchsia-400 text-white font-extrabold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-fuchsia-500/25"
              >
                <Play size={18} fill="currentColor" />
                <span>I&apos;m Ready — Start!</span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            PHASE 3: 3-2-1 GET READY COUNTDOWN
           ============================================================ */}
        {phase === 'countdown' && (
          <div className="w-full max-w-md mx-auto my-auto text-center space-y-4">
            <p className="text-xs font-mono uppercase tracking-[0.25em] text-fuchsia-300 font-semibold">
              Get Ready to Act
            </p>
            <div className="text-8xl sm:text-9xl font-black font-mono tabular-nums text-white drop-shadow-[0_0_30px_rgba(217,70,239,0.45)]">
              {countdownVal > 0 ? countdownVal : 'GO!'}
            </div>
            <p className="text-xs text-slate-400">Keep the screen facing away from your team</p>
          </div>
        )}

        {/* ============================================================
            PHASE 4: ACTIVE ACTING STAGE
           ============================================================ */}
        {phase === 'playing' && currentCard && (
          <div className="w-full max-w-xl mx-auto my-auto space-y-4">
            {/* Timer & Round Score Top Bar */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-2xl sm:text-3xl font-black font-mono tabular-nums ${
                      isUrgentTime ? 'text-rose-400 animate-pulse' : 'text-white'
                    }`}
                  >
                    {timeLeft}s
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.click();
                      setPaused((p) => !p);
                    }}
                    className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {paused ? <Play size={13} /> : <Pause size={13} />}
                    <span>{paused ? 'Resume' : 'Pause'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-mono font-bold tabular-nums">
                    +{turnScore} Got It
                  </div>
                  <button
                    type="button"
                    onClick={() => finishTurn(false)}
                    className="h-9 px-3 rounded-xl bg-white/5 hover:bg-white/12 text-slate-400 hover:text-white text-xs font-semibold cursor-pointer"
                  >
                    End Turn
                  </button>
                </div>
              </div>

              {/* Smooth Timer Bar */}
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    isUrgentTime ? 'bg-rose-500' : 'bg-gradient-to-r from-fuchsia-500 to-amber-400'
                  }`}
                  style={{ width: `${timerProgressPct}%` }}
                />
              </div>
            </div>

            {/* Giant Prompt Card */}
            {(() => {
              const themeMeta = getThemeMeta(currentCard.themeId);
              return (
                <div
                  className={`relative rounded-3xl border p-6 sm:p-10 min-h-[250px] sm:min-h-[290px] flex flex-col justify-between transition-all duration-200 shadow-2xl ${
                    flashState === 'correct'
                      ? 'bg-emerald-500/20 border-emerald-400'
                      : flashState === 'skip'
                        ? 'bg-amber-500/15 border-amber-400/70'
                        : 'bg-[#13161d] border-white/15'
                  }`}
                >
                  {/* Top Badges Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold uppercase tracking-wider ${themeMeta.accentBg} ${themeMeta.accentBorder} ${themeMeta.accentText}`}
                    >
                      {renderThemeIcon(currentCard.themeId, 13)}
                      <span>{currentCard.themeLabel}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/10 text-[11px] font-mono font-bold text-slate-300">
                        {currentCard.wordCount}{' '}
                        {currentCard.wordCount === 1 ? 'WORD' : 'WORDS'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.click();
                          setHideWord((h) => !h);
                        }}
                        aria-label={hideWord ? 'Show prompt' : 'Hide prompt'}
                        className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
                      >
                        {hideWord ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                    </div>
                  </div>

                  {/* Center Giant Prompt */}
                  <div className="my-auto py-8 text-center">
                    {paused ? (
                      <div className="space-y-2">
                        <div className="text-2xl font-bold text-slate-400">Paused</div>
                        <p className="text-xs text-slate-500">
                          Tap Resume to continue your turn
                        </p>
                      </div>
                    ) : hideWord ? (
                      <div className="space-y-2">
                        <div className="text-3xl font-mono font-bold tracking-[0.3em] text-slate-500">
                          ••••••
                        </div>
                        <p className="text-xs text-slate-500">Tap the eye icon to peek</p>
                      </div>
                    ) : (
                      <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight break-words">
                        {currentCard.text}
                      </h2>
                    )}
                  </div>

                  {/* Bottom Hint Footer */}
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {skipsRemaining === null
                        ? 'Unlimited skips'
                        : `${skipsRemaining} skip${skipsRemaining === 1 ? '' : 's'} left`}
                    </span>
                    <span className="hidden sm:inline font-mono">
                      Space = Got It · S = Skip
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Giant Thumb-Friendly Action Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={paused || !canSkip}
                onClick={handleSkip}
                className="h-16 sm:h-18 rounded-2xl bg-[#1a1f2b] hover:bg-[#242b3c] disabled:opacity-35 border border-white/15 text-amber-300 font-extrabold text-base sm:text-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <SkipForward size={20} />
                <span>{canSkip ? 'PASS' : 'NO SKIPS'}</span>
              </button>

              <button
                type="button"
                disabled={paused}
                onClick={handleGotIt}
                className="h-16 sm:h-18 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 text-slate-950 font-black text-base sm:text-lg flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-emerald-500/25"
              >
                <CheckCircle2 size={22} />
                <span>GOT IT! +1</span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            PHASE 5: TURN SUMMARY (WITH TAP-TO-FIX REVIEW)
           ============================================================ */}
        {phase === 'turn_summary' && (
          <div className="w-full max-w-xl mx-auto my-auto space-y-4">
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl">
              <div className="text-center space-y-1">
                <p className="text-xs font-mono uppercase tracking-[0.2em] text-fuchsia-300 font-semibold">
                  Time&apos;s Up!
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                  {playMode === 'teams' && activeTeam ? `${activeTeam.name} ` : ''}
                  Scored +{turnScore}
                </h2>
                <p className="text-xs text-slate-400">
                  Tap any card below to toggle its result if there was a close call at the buzzer.
                </p>
              </div>

              {turnEntries.length === 0 ? (
                <div className="py-6 px-4 rounded-xl bg-[#0a0c10] border border-white/10 text-center text-xs text-slate-400">
                  No cards were completed this turn.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {turnEntries.map((entry, idx) => {
                    const isCorrect = entry.outcome === 'correct';
                    return (
                      <button
                        key={`${entry.card.id}_${idx}`}
                        type="button"
                        onClick={() => toggleSummaryEntry(idx)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isCorrect
                            ? 'bg-emerald-500/12 border-emerald-400/35'
                            : 'bg-[#0a0c10] border-white/10 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {entry.card.text}
                          </div>
                          <div className="text-[10px] font-mono uppercase text-slate-400">
                            {entry.card.themeLabel}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold">
                          {isCorrect ? (
                            <>
                              <CheckCircle2 size={16} className="text-emerald-400" />
                              <span className="text-emerald-300">+1</span>
                            </>
                          ) : (
                            <>
                              <XCircle size={16} className="text-slate-500" />
                              <span className="text-slate-400">
                                {entry.outcome === 'timeout' ? 'Time' : 'Pass'}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={commitTurnAndAdvance}
                className="w-full h-12 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Sparkles size={16} />
                <span>
                  {playMode === 'quick'
                    ? 'Next Turn'
                    : currentTeamIdx + 1 >= teams.length && currentRound >= roundsPerTeam
                      ? 'See Final Results'
                      : 'Next Team Up'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ============================================================
            PHASE 6: FINAL PODIUM & RESULTS
           ============================================================ */}
        {phase === 'game_over' && (
          <div className="w-full max-w-lg mx-auto my-auto space-y-4">
            <div className="bg-[#13161d] border border-fuchsia-400/35 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 flex items-center justify-center">
                <Crown size={34} />
              </div>

              <div className="space-y-1">
                <p className="text-xs font-mono uppercase tracking-[0.22em] text-amber-300 font-semibold">
                  Final Results
                </p>
                <h2 className="text-3xl font-black text-white">
                  {winners.length > 1
                    ? "It's a Tie!"
                    : `${winners[0]?.name || 'Winner'} Wins!`}
                </h2>
                <p className="text-xs text-slate-400">
                  {totalCorrectAllMatch} total cards guessed across {roundsPerTeam}{' '}
                  {roundsPerTeam === 1 ? 'round' : 'rounds'}
                </p>
              </div>

              <div className="space-y-2 text-left">
                {sortedTeams.map((team, idx) => {
                  const isChamp = team.score === topScore;
                  return (
                    <div
                      key={team.id}
                      className={`px-4 py-3 rounded-xl border flex items-center justify-between ${
                        isChamp
                          ? 'bg-amber-500/12 border-amber-400/40 text-white'
                          : 'bg-[#0a0c10] border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xs font-mono font-bold text-slate-400 w-5">
                          #{idx + 1}
                        </span>
                        <span className="text-sm font-bold truncate">{team.name}</span>
                      </div>
                      <span className="text-base font-mono font-black text-amber-300 shrink-0">
                        {team.score} pts
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="h-12 rounded-xl bg-fuchsia-500 hover:bg-fuchsia-400 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw size={15} />
                  <span>Play Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.click();
                    setPhase('setup');
                  }}
                  className="h-12 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Settings2 size={15} />
                  <span>Change Themes</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

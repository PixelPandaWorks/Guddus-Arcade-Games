import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Delete,
  Lightbulb,
  RotateCcw,
  Shuffle,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  WordLength,
  WordLadderHint,
  WordLadderPuzzle,
  differsByOneLetter,
  generateWordLadderPuzzle,
  getChangedLetterIndex,
  getLiveHint,
  isValidDictionaryWord,
} from '../data/wordLadderDict';
import { gameAudio } from '../utils/gameAudio';

const STATS_STORAGE_KEY = 'arcadia_word_ladder_stats_v1';

interface ModeStats {
  solved: number;
  streak: number;
}

type AllStats = Record<WordLength, ModeStats>;

const DEFAULT_STATS: AllStats = {
  3: { solved: 0, streak: 0 },
  4: { solved: 0, streak: 0 },
  5: { solved: 0, streak: 0 },
};

function loadStats(): AllStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw);
    return {
      3: { solved: Number(parsed?.[3]?.solved) || 0, streak: Number(parsed?.[3]?.streak) || 0 },
      4: { solved: Number(parsed?.[4]?.solved) || 0, streak: Number(parsed?.[4]?.streak) || 0 },
      5: { solved: Number(parsed?.[5]?.solved) || 0, streak: Number(parsed?.[5]?.streak) || 0 },
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveStats(stats: AllStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

const KEYBOARD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
];

export default function WordLadderGame() {
  const [wordLength, setWordLength] = useState<WordLength>(4);
  const [puzzle, setPuzzle] = useState<WordLadderPuzzle>(() => generateWordLadderPuzzle(4));
  const [rungs, setRungs] = useState<string[]>(() => [puzzle.startWord]);
  const [draft, setDraft] = useState<string[]>(() => Array(4).fill(''));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; tone: 'error' | 'hint' | 'info' } | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const [hintStage, setHintStage] = useState<0 | 1 | 2>(0);
  const [activeHint, setActiveHint] = useState<WordLadderHint | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [solved, setSolved] = useState(false);
  const [muted, setMuted] = useState(() => gameAudio.isMuted());
  const [stats, setStats] = useState<AllStats>(() => loadStats());

  const ladderScrollRef = useRef<HTMLDivElement | null>(null);

  const currentWord = rungs[rungs.length - 1];
  const stepsTaken = rungs.length - 1;
  const parSteps = puzzle.optimalPath.length - 1;
  const modeStats = stats[wordLength];

  // Auto-scroll ladder list to keep active row visible
  useEffect(() => {
    const el = ladderScrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [rungs.length, solved]);

  const startFreshPuzzle = useCallback(
    (len: WordLength, currentKey?: string) => {
      const next = generateWordLadderPuzzle(len, currentKey);
      setWordLength(len);
      setPuzzle(next);
      setRungs([next.startWord]);
      setDraft(Array(len).fill(''));
      setSelectedSlot(null);
      setStatusMessage(null);
      setHintStage(0);
      setActiveHint(null);
      setHintsUsed(0);
      setSolved(false);
    },
    []
  );

  const handleLengthChange = (len: WordLength) => {
    if (len === wordLength) return;
    gameAudio.click();
    startFreshPuzzle(len);
  };

  const handleNewPuzzle = () => {
    gameAudio.click();
    startFreshPuzzle(wordLength, `${puzzle.startWord}->${puzzle.targetWord}`);
  };

  const handleReset = () => {
    if (rungs.length <= 1 && draft.every((c) => !c)) return;
    gameAudio.click();
    setRungs([puzzle.startWord]);
    setDraft(Array(wordLength).fill(''));
    setSelectedSlot(null);
    setStatusMessage(null);
    setHintStage(0);
    setActiveHint(null);
    setSolved(false);
  };

  const handleUndo = () => {
    if (rungs.length <= 1 || solved) return;
    gameAudio.click();
    setRungs((prev) => prev.slice(0, -1));
    setDraft(Array(wordLength).fill(''));
    setSelectedSlot(null);
    setStatusMessage(null);
    setHintStage(0);
    setActiveHint(null);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  const triggerError = useCallback((msg: string) => {
    gameAudio.error();
    setStatusMessage({ text: msg, tone: 'error' });
    setShakeTick((t) => t + 1);
  }, []);

  const handleSlotTap = (index: number) => {
    if (solved) return;
    gameAudio.click();
    setStatusMessage(null);
    // Pre-fill from currentWord so tapping a slot lets the player replace just that 1 letter
    const base = currentWord.split('');
    base[index] = '';
    setDraft(base);
    setSelectedSlot(index);
  };

  const handleLetterInput = useCallback(
    (letter: string) => {
      if (solved) return;
      const ch = letter.toUpperCase();
      if (!/^[A-Z]$/.test(ch)) return;
      gameAudio.click();
      setStatusMessage(null);

      setDraft((prev) => {
        const next = [...prev];
        if (selectedSlot !== null) {
          next[selectedSlot] = ch;
          return next;
        }
        const emptyIdx = next.findIndex((c) => c === '');
        if (emptyIdx !== -1) {
          next[emptyIdx] = ch;
        }
        return next;
      });
      if (selectedSlot !== null) {
        setSelectedSlot(null);
      }
    },
    [selectedSlot, solved]
  );

  const handleBackspace = useCallback(() => {
    if (solved) return;
    gameAudio.click();
    setStatusMessage(null);

    if (selectedSlot !== null) {
      setDraft((prev) => {
        if (prev[selectedSlot] !== '') {
          const next = [...prev];
          next[selectedSlot] = '';
          return next;
        }
        return Array(wordLength).fill('');
      });
      setSelectedSlot(null);
      return;
    }

    setDraft((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i >= 0; i--) {
        if (next[i] !== '') {
          next[i] = '';
          break;
        }
      }
      return next;
    });
  }, [selectedSlot, solved, wordLength]);

  const handleSubmit = useCallback(() => {
    if (solved) return;
    const candidate = draft.join('').toUpperCase();
    if (candidate.length < wordLength) {
      triggerError(`Enter all ${wordLength} letters`);
      return;
    }
    if (candidate === currentWord) {
      triggerError('Change 1 letter to make a new word');
      return;
    }
    if (!differsByOneLetter(currentWord, candidate)) {
      triggerError(`Change only 1 letter from ${currentWord}`);
      return;
    }
    if (rungs.includes(candidate)) {
      triggerError(`${candidate} is already in your ladder`);
      return;
    }
    if (!isValidDictionaryWord(candidate, wordLength)) {
      triggerError(`${candidate} is not in the word list`);
      return;
    }

    const nextRungs = [...rungs, candidate];
    setRungs(nextRungs);
    setDraft(Array(wordLength).fill(''));
    setSelectedSlot(null);
    setStatusMessage(null);
    setHintStage(0);
    setActiveHint(null);

    if (candidate === puzzle.targetWord) {
      setSolved(true);
      gameAudio.win();
      setStats((prev) => {
        const currentMode = prev[wordLength];
        const updated: AllStats = {
          ...prev,
          [wordLength]: {
            solved: currentMode.solved + 1,
            streak: currentMode.streak + 1,
          },
        };
        saveStats(updated);
        return updated;
      });
    } else {
      gameAudio.step();
    }
  }, [currentWord, draft, puzzle.targetWord, rungs, solved, triggerError, wordLength]);

  const handleHint = () => {
    if (solved) return;
    const live = getLiveHint(currentWord, puzzle.targetWord, wordLength);
    if (!live) {
      triggerError('No path found from here — try Undo');
      return;
    }

    gameAudio.click();
    setActiveHint(live);

    if (hintStage === 0) {
      setHintStage(1);
      setHintsUsed((h) => h + 1);
      const prefilled = currentWord.split('');
      prefilled[live.changedIndex] = '';
      setDraft(prefilled);
      setSelectedSlot(live.changedIndex);
      setStatusMessage({
        text: `Change letter #${live.changedIndex + 1} (${currentWord[live.changedIndex]}) — tap Hint again to reveal word`,
        tone: 'hint',
      });
    } else {
      setHintStage(2);
      if (hintStage === 1) {
        setHintsUsed((h) => h + 1);
      }
      setDraft(live.nextWord.split(''));
      setSelectedSlot(null);
      setStatusMessage({
        text: `Try ${live.nextWord} — press Enter to step forward`,
        tone: 'hint',
      });
    }
  };

  // Physical keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        handleLetterInput(e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleLetterInput, handleSubmit]);

  const diffFromTarget = useMemo(() => {
    let diff = 0;
    for (let i = 0; i < currentWord.length; i++) {
      if (currentWord[i] !== puzzle.targetWord[i]) diff++;
    }
    return diff;
  }, [currentWord, puzzle.targetWord]);

  const tileSizeClass =
    wordLength === 5
      ? 'w-11 h-11 sm:w-13 sm:h-13 text-lg sm:text-xl'
      : 'w-12 h-12 sm:w-14 sm:h-14 text-xl sm:text-2xl';

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Compact Header */}
      <header className="shrink-0 w-full max-w-2xl mx-auto px-4 pt-5 pb-3 pr-20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-[0.18em] text-white leading-tight">
            WORD LADDER
          </h1>
          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            Steps {stepsTaken} · Par {parSteps} · Streak {modeStats.streak}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#13161d] border border-white/10 p-1">
            {([3, 4, 5] as WordLength[]).map((len) => (
              <button
                key={len}
                type="button"
                onClick={() => handleLengthChange(len)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold tracking-wider transition-colors cursor-pointer ${
                  wordLength === len
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {len}L
              </button>
            ))}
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

      {/* Center Ladder Workspace */}
      <main className="flex-1 min-h-0 w-full max-w-xl mx-auto px-4 flex flex-col">
        {/* Start -> Target summary bar */}
        <div className="shrink-0 mb-3 flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#13161d] border border-white/10 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500 uppercase tracking-wider font-semibold">Goal</span>
            <span className="font-mono font-bold tracking-[0.2em] text-amber-300">
              {puzzle.startWord}
            </span>
            <span className="text-slate-500">→</span>
            <span className="font-mono font-bold tracking-[0.2em] text-emerald-400">
              {puzzle.targetWord}
            </span>
          </div>
          <span className="text-slate-400 font-mono tabular-nums">
            {solved ? 'Solved!' : `${diffFromTarget} letter${diffFromTarget === 1 ? '' : 's'} away`}
          </span>
        </div>

        {/* Scrollable Rungs Stack */}
        <div
          ref={ladderScrollRef}
          className="flex-1 min-h-0 overflow-y-auto px-1 py-2 flex flex-col items-center gap-2"
        >
          {rungs.map((word, rungIdx) => {
            const isStart = rungIdx === 0;
            const isTargetReached = word === puzzle.targetWord && solved;
            const prevWord = rungIdx > 0 ? rungs[rungIdx - 1] : null;
            const changedIdx = prevWord ? getChangedLetterIndex(prevWord, word) : -1;

            return (
              <div key={`${rungIdx}-${word}`} className="flex items-center gap-3">
                <span className="w-7 text-right text-[11px] font-mono tabular-nums text-slate-500">
                  {isStart ? 'ST' : `#${rungIdx}`}
                </span>
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {word.split('').map((ch, letterIdx) => {
                    const isChanged = letterIdx === changedIdx;
                    const matchesTarget = ch === puzzle.targetWord[letterIdx];

                    let tileStyle = 'bg-[#13161d] border-white/15 text-slate-100';
                    if (isTargetReached) {
                      tileStyle = 'bg-emerald-500/20 border-emerald-400 text-emerald-200';
                    } else if (isChanged) {
                      tileStyle = 'bg-amber-500/20 border-amber-400 text-amber-200';
                    } else if (matchesTarget) {
                      tileStyle = 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200';
                    }

                    return (
                      <div
                        key={letterIdx}
                        className={`${tileSizeClass} rounded-xl border font-mono font-bold flex items-center justify-center transition-colors ${tileStyle}`}
                      >
                        {ch}
                      </div>
                    );
                  })}
                </div>
                <span className="w-7" />
              </div>
            );
          })}

          {/* Active Editable Input Row */}
          {!solved && (
            <div
              key={`input-${shakeTick}`}
              className={`flex items-center gap-3 pt-1 ${shakeTick > 0 ? 'animate-[shake_0.28s_ease-in-out]' : ''}`}
            >
              <span className="w-7 text-right text-[11px] font-mono tabular-nums text-amber-400 font-semibold">
                #{rungs.length}
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                {draft.map((ch, idx) => {
                  const isHintSlot = hintStage === 1 && activeHint?.changedIndex === idx;
                  const isFocused =
                    selectedSlot === idx ||
                    (selectedSlot === null && draft.findIndex((c) => c === '') === idx);
                  const isDiffFromCurrent = ch !== '' && ch !== currentWord[idx];

                  let slotClass = 'bg-[#0f131b] border-white/20 text-white';
                  if (isHintSlot) {
                    slotClass = 'bg-amber-500/15 border-amber-400 ring-2 ring-amber-400/40 text-amber-200';
                  } else if (isFocused) {
                    slotClass = 'bg-[#171d29] border-amber-400/80 ring-2 ring-amber-400/25 text-white';
                  } else if (isDiffFromCurrent) {
                    slotClass = 'bg-amber-500/15 border-amber-400/70 text-amber-200';
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSlotTap(idx)}
                      aria-label={`Edit letter ${idx + 1}`}
                      className={`${tileSizeClass} rounded-xl border-2 font-mono font-bold flex items-center justify-center transition-all cursor-pointer ${slotClass}`}
                    >
                      {ch || (
                        <span className="text-slate-600 font-normal text-base">
                          {currentWord[idx]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <span className="w-7" />
            </div>
          )}

          {/* Target Word Pinned Below Active Row */}
          {!solved && (
            <div className="flex flex-col items-center gap-1.5 pt-1 pb-2">
              <ArrowDown size={14} className="text-slate-600" />
              <div className="flex items-center gap-3">
                <span className="w-7 text-right text-[11px] font-mono text-emerald-400 font-semibold">
                  END
                </span>
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {puzzle.targetWord.split('').map((ch, idx) => {
                    const matchedNow = currentWord[idx] === ch;
                    return (
                      <div
                        key={idx}
                        className={`${tileSizeClass} rounded-xl border border-dashed font-mono font-bold flex items-center justify-center ${
                          matchedNow
                            ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-300'
                            : 'bg-[#11151d] border-emerald-500/35 text-emerald-400/90'
                        }`}
                      >
                        {ch}
                      </div>
                    );
                  })}
                </div>
                <span className="w-7" />
              </div>
            </div>
          )}
        </div>

        {/* Inline Status / Feedback Line */}
        <div className="shrink-0 h-7 flex items-center justify-center text-center">
          {statusMessage ? (
            <p
              className={`text-xs font-medium ${
                statusMessage.tone === 'error'
                  ? 'text-rose-400'
                  : statusMessage.tone === 'hint'
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              {statusMessage.text}
            </p>
          ) : !solved ? (
            <p className="text-[11px] text-slate-500">
              Tap any slot to swap 1 letter, or type a word and press Enter
            </p>
          ) : null}
        </div>
      </main>

      {/* Bottom Controls + Keyboard OR Victory Card */}
      <footer className="shrink-0 w-full max-w-xl mx-auto px-3 sm:px-4 pb-5 pt-1 space-y-2.5">
        {solved ? (
          <div className="bg-[#13161d] border border-emerald-500/35 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300">
                <Sparkles size={18} />
                <h2 className="text-base font-bold text-white">
                  {stepsTaken <= parSteps
                    ? 'Optimal Ladder!'
                    : `Solved in ${stepsTaken} Steps`}
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                Par {parSteps} · {hintsUsed === 0 ? 'No hints' : `${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}`}
              </span>
            </div>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                Shortest Path ({parSteps} steps)
              </div>
              <div className="text-xs sm:text-sm font-mono tracking-wider text-slate-200 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                {puzzle.optimalPath.map((w, i) => (
                  <React.Fragment key={`${w}-${i}`}>
                    <span
                      className={
                        i === 0
                          ? 'text-amber-300 font-bold'
                          : i === puzzle.optimalPath.length - 1
                            ? 'text-emerald-400 font-bold'
                            : 'text-slate-200'
                      }
                    >
                      {w}
                    </span>
                    {i < puzzle.optimalPath.length - 1 && (
                      <span className="text-slate-600">→</span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleNewPuzzle}
                className="flex-1 h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Shuffle size={16} />
                <span>Next Puzzle</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw size={15} />
                <span>Replay</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Action Controls Row */}
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={handleHint}
                className="h-11 rounded-xl bg-amber-500/15 border border-amber-400/35 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Lightbulb size={15} />
                <span>{hintStage === 1 ? 'Reveal' : 'Hint'}</span>
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={rungs.length <= 1}
                className="h-11 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 disabled:opacity-35 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Undo2 size={15} />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={rungs.length <= 1 && draft.every((c) => !c)}
                className="h-11 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 disabled:opacity-35 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw size={15} />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleNewPuzzle}
                className="h-11 rounded-xl bg-[#13161d] border border-white/10 hover:bg-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Shuffle size={15} />
                <span>New</span>
              </button>
            </div>

            {/* Tactile On-Screen Keyboard */}
            <div className="space-y-1.5">
              {KEYBOARD_ROWS.map((row, rowIdx) => (
                <div key={rowIdx} className="flex items-center justify-center gap-1 sm:gap-1.5">
                  {row.map((key) => {
                    if (key === 'ENTER') {
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={handleSubmit}
                          className="h-11 px-2.5 sm:px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] sm:text-xs tracking-wider transition-colors cursor-pointer shrink-0"
                        >
                          ENTER
                        </button>
                      );
                    }
                    if (key === 'BACK') {
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={handleBackspace}
                          aria-label="Backspace"
                          className="h-11 px-3 sm:px-3.5 rounded-lg bg-white/12 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Delete size={17} />
                        </button>
                      );
                    }
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleLetterInput(key)}
                        className="flex-1 max-w-[44px] h-11 rounded-lg bg-[#171b24] hover:bg-[#232938] active:bg-amber-500/30 border border-white/10 text-slate-100 font-semibold text-sm transition-colors cursor-pointer"
                      >
                        {key}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </>
        )}
      </footer>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          50% { transform: translateX(6px); }
          75% { transform: translateX(-4px); }
        }
      `}</style>
    </div>
  );
}

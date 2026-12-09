/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, type ReactNode } from 'react';
import { Activity, Dna, Infinity as InfinityIcon, Moon, Lock, Dices, Grid3x3, CircleDashed, Terminal, Layers } from 'lucide-react';
import SonarGame from './components/SonarGame';
import SymbiosisGame from './components/SymbiosisGame';
import ParadoxGame from './components/ParadoxGame';
import UmbraGame from './components/UmbraGame';
import CipherGame from './components/CipherGame';
import YahtzeeGame from './components/YahtzeeGame';
import SudokuGame from './components/SudokuGame';
import EclipseGame from './components/EclipseGame';
import EnigmaGame from './components/EnigmaGame';
import OverrideGame from './components/OverrideGame';
import LudoGame from './components/LudoGame';
import ChessGame from './components/ChessGame';
import MrWhiteGame from './components/MrWhiteGame';
import BattleshipGame from './components/BattleshipGame';
import Connect4Game from './components/Connect4Game';
import XOGame from './components/XOGame';
import MiniGolfGame from './components/MiniGolfGame';
import WordLadderGame from './components/WordLadderGame';
import SnakesLaddersGame from './components/SnakesLaddersGame';
import SecretSantaGame from './components/SecretSantaGame';
import CharadesGame from './components/CharadesGame';
import { HowToPlayModal, HowToPlayTrigger } from './components/HowToPlayModal';
import { HOW_TO_PLAY_GUIDES, HowToPlayGameId } from './data/howToPlayData';
import { Target, Crown, Ghost, Anchor, CircleDot, Hash, Flag, ArrowUpDown, TrendingUp, Gift, Clapperboard } from 'lucide-react'; // For Ludo/Chess/Mr. White/Tabletop icons

type ActiveGameId =
  | 'menu'
  | 'sonar'
  | 'symbiosis'
  | 'paradox'
  | 'umbra'
  | 'cipher'
  | 'yahtzee'
  | 'sudoku'
  | 'eclipse'
  | 'enigma'
  | 'override'
  | 'ludo'
  | 'chess'
  | 'mrwhite'
  | 'battleship'
  | 'connect4'
  | 'xo'
  | 'minigolf'
  | 'wordladder'
  | 'snakesladders'
  | 'secretsanta'
  | 'charades';

function isHowToPlayGame(game: ActiveGameId): game is HowToPlayGameId {
  return game in HOW_TO_PLAY_GUIDES;
}

export default function App() {
  const [activeGame, setActiveGame] = useState<ActiveGameId>(() => {
    const params = new URLSearchParams(window.location.search);
    const gameParam = params.get('game');
    const validGames = ['sonar', 'symbiosis', 'paradox', 'umbra', 'cipher', 'yahtzee', 'sudoku', 'eclipse', 'enigma', 'override', 'ludo', 'chess', 'mrwhite', 'battleship', 'connect4', 'xo', 'minigolf', 'wordladder', 'snakesladders', 'secretsanta', 'charades'];
    if (gameParam && validGames.includes(gameParam)) {
      return gameParam as ActiveGameId;
    }
    return 'menu';
  });

  const [howToPlayOpen, setHowToPlayOpen] = useState<boolean>(() => isHowToPlayGame(activeGame));

  const [joinId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('join');
  });

  const [challengeId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('challenge');
  });

  useEffect(() => {
    setHowToPlayOpen(isHowToPlayGame(activeGame));
  }, [activeGame]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('join') || params.has('game') || params.has('challenge')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      url.searchParams.delete('game');
      url.searchParams.delete('challenge');
      window.history.replaceState({}, '', url.pathname);
    }
  }, []);

  const renderGameShell = (
    gameId: Exclude<ActiveGameId, 'menu'>,
    bgClass: string,
    exitVariant: 'dark' | 'umbra' | 'tabletop',
    content: ReactNode
  ) => {
    const hasGuide = isHowToPlayGame(gameId);
    const guideTheme = hasGuide ? HOW_TO_PLAY_GUIDES[gameId].theme : 'dark';

    return (
      <div className={`w-full h-screen ${bgClass} overflow-hidden relative`}>
        <button
          onClick={() => setActiveGame('menu')}
          className={
            exitVariant === 'tabletop'
              ? 'absolute top-6 right-5 z-50 text-white/55 hover:text-white text-xs font-semibold tracking-[0.18em] transition-colors cursor-pointer'
              : exitVariant === 'umbra'
                ? 'absolute top-8 right-8 z-50 text-black/50 hover:text-black text-xs tracking-[0.2em] transition-colors cursor-pointer'
                : 'absolute top-8 right-8 z-50 text-white/50 hover:text-white text-xs tracking-[0.2em] transition-colors cursor-pointer'
          }
        >
          EXIT
        </button>

        {hasGuide && (
          <HowToPlayTrigger
            theme={guideTheme}
            onClick={() => setHowToPlayOpen(true)}
            className={
              exitVariant === 'tabletop'
                ? 'fixed bottom-4 right-4 bg-[#13161d]/95 border border-white/15 shadow-lg px-3.5 h-9 rounded-xl hover:bg-[#1b202b]'
                : 'absolute top-8 right-24'
            }
          />
        )}

        {content}

        {hasGuide && (
          <HowToPlayModal
            gameId={gameId}
            open={howToPlayOpen}
            onClose={() => setHowToPlayOpen(false)}
          />
        )}
      </div>
    );
  };

  if (activeGame === 'sonar') return renderGameShell('sonar', 'bg-black', 'dark', <SonarGame />);
  if (activeGame === 'symbiosis') return renderGameShell('symbiosis', 'bg-black', 'dark', <SymbiosisGame />);
  if (activeGame === 'paradox') return renderGameShell('paradox', 'bg-black', 'dark', <ParadoxGame />);
  if (activeGame === 'umbra') return renderGameShell('umbra', 'bg-white', 'umbra', <UmbraGame />);
  if (activeGame === 'cipher') return renderGameShell('cipher', 'bg-black', 'dark', <CipherGame />);
  if (activeGame === 'yahtzee') return renderGameShell('yahtzee', 'bg-black', 'dark', <YahtzeeGame initialJoinId={joinId} />);
  if (activeGame === 'sudoku') return renderGameShell('sudoku', 'bg-black', 'dark', <SudokuGame />);
  if (activeGame === 'eclipse') return renderGameShell('eclipse', 'bg-black', 'dark', <EclipseGame />);
  if (activeGame === 'enigma') return renderGameShell('enigma', 'bg-black', 'dark', <EnigmaGame initialChallenge={challengeId} />);
  if (activeGame === 'override') return renderGameShell('override', 'bg-black', 'dark', <OverrideGame initialJoinId={joinId} />);
  if (activeGame === 'ludo') return renderGameShell('ludo', 'bg-[#0a0a0c]', 'dark', <LudoGame initialJoinId={joinId} />);
  if (activeGame === 'chess') return renderGameShell('chess', 'bg-[#0a0a0c]', 'dark', <ChessGame initialJoinId={joinId} />);
  if (activeGame === 'mrwhite') return renderGameShell('mrwhite', 'bg-[#08080b]', 'dark', <MrWhiteGame initialJoinId={joinId} />);
  if (activeGame === 'battleship') return renderGameShell('battleship', 'bg-[#0a0a0c]', 'tabletop', <BattleshipGame initialJoinId={joinId} />);
  if (activeGame === 'connect4') return renderGameShell('connect4', 'bg-[#0a0a0c]', 'tabletop', <Connect4Game initialJoinId={joinId} />);
  if (activeGame === 'xo') return renderGameShell('xo', 'bg-[#0a0a0c]', 'tabletop', <XOGame initialJoinId={joinId} />);
  if (activeGame === 'minigolf') return renderGameShell('minigolf', 'bg-[#0a0a0c]', 'tabletop', <MiniGolfGame initialJoinId={joinId} />);
  if (activeGame === 'wordladder') return renderGameShell('wordladder', 'bg-[#0a0a0c]', 'tabletop', <WordLadderGame />);
  if (activeGame === 'snakesladders') return renderGameShell('snakesladders', 'bg-[#0a0a0c]', 'tabletop', <SnakesLaddersGame initialJoinId={joinId} />);
  if (activeGame === 'secretsanta') return renderGameShell('secretsanta', 'bg-[#0a0a0c]', 'tabletop', <SecretSantaGame initialJoinId={joinId} />);
  if (activeGame === 'charades') return renderGameShell('charades', 'bg-[#0a0a0c]', 'tabletop', <CharadesGame />);

  return (
    <div className="w-full h-screen bg-black font-sans text-white select-none overflow-x-hidden overflow-y-auto">
      <div className="w-full min-h-full flex flex-col">
        <div className="m-auto flex flex-col items-center py-16 px-4 w-full max-w-2xl">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-light tracking-[0.3em] mb-4 text-center leading-tight drop-shadow-md">
            GUDDU'S <br className="md:hidden" /> ARCADIA
          </h1>
          <p className="text-gray-500 text-xs tracking-[0.2em] mb-12 uppercase text-center">Select Protocol</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
        <button 
          onClick={() => setActiveGame('sonar')}
          className="px-6 py-4 border border-white/30 text-xs tracking-[0.3em] rounded-xl hover:bg-white hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Activity size={18} className="opacity-50 group-hover:opacity-100" />
            <span>SONAR</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('symbiosis')}
          className="px-6 py-4 border border-white/30 text-xs tracking-[0.3em] rounded-xl hover:bg-white hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Dna size={18} className="opacity-50 group-hover:opacity-100" />
            <span>SYMBIOSIS</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('paradox')}
          className="px-6 py-4 border border-white/30 text-xs tracking-[0.3em] rounded-xl hover:bg-white hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <InfinityIcon size={18} className="opacity-50 group-hover:opacity-100" />
            <span>PARADOX</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('umbra')}
          className="px-6 py-4 border border-white/30 text-xs tracking-[0.3em] rounded-xl hover:bg-white hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Moon size={18} className="opacity-50 group-hover:opacity-100" />
            <span>UMBRA</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('cipher')}
          className="px-6 py-4 border border-white/30 text-xs tracking-[0.3em] rounded-xl hover:bg-white hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Lock size={18} className="opacity-50 group-hover:opacity-100" />
            <span>CIPHER</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('yahtzee')}
          className="px-6 py-4 border border-green-500/50 text-green-400 text-xs tracking-[0.3em] rounded-xl hover:bg-green-500 hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Dices size={18} className="opacity-50 group-hover:opacity-100" />
            <span>YAHTZEE</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('sudoku')}
          className="px-6 py-4 border border-blue-500/50 text-blue-400 text-xs tracking-[0.3em] rounded-xl hover:bg-blue-500 hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Grid3x3 size={18} className="opacity-50 group-hover:opacity-100" />
            <span>SUDOKU</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('eclipse')}
          className="px-6 py-4 border border-cyan-500/50 text-cyan-400 text-xs tracking-[0.3em] rounded-xl hover:bg-cyan-500 hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <CircleDashed size={18} className="opacity-50 group-hover:opacity-100" />
            <span>ECLIPSE</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('enigma')}
          className="px-6 py-4 border border-fuchsia-500/50 text-fuchsia-400 text-xs tracking-[0.3em] rounded-xl hover:bg-fuchsia-500 hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Terminal size={18} className="opacity-50 group-hover:opacity-100" />
            <span>ENIGMA</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('override')}
          className="px-6 py-4 border border-purple-500/50 text-purple-400 text-xs tracking-[0.3em] rounded-xl hover:bg-purple-500 hover:text-black transition-all duration-300 flex justify-between items-center group shadow-[0_0_15px_rgba(168,85,247,0.2)]"
        >
          <div className="flex items-center gap-3">
            <Layers size={18} className="opacity-50 group-hover:opacity-100" />
            <span>OVERRIDE</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('ludo')}
          className="px-6 py-4 border border-red-500/50 text-red-500 text-xs tracking-[0.3em] rounded-xl hover:bg-red-500 hover:text-white transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Target size={18} className="opacity-50 group-hover:opacity-100" />
            <span>LUDO</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('chess')}
          className="px-6 py-4 border border-yellow-500/50 text-yellow-500 text-xs tracking-[0.3em] rounded-xl hover:bg-yellow-500 hover:text-black transition-all duration-300 flex justify-between items-center group"
        >
          <div className="flex items-center gap-3">
            <Crown size={18} className="opacity-50 group-hover:opacity-100" />
            <span>CHESS</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button 
          onClick={() => setActiveGame('mrwhite')}
          className="px-6 py-4 border border-white/60 text-white text-xs tracking-[0.3em] rounded-xl hover:bg-white hover:text-black transition-all duration-300 flex justify-between items-center group sm:col-span-2 shadow-[0_0_18px_rgba(255,255,255,0.12)]"
        >
          <div className="flex items-center gap-3">
            <Ghost size={18} className="opacity-60 group-hover:opacity-100" />
            <span>MR. WHITE</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('battleship')}
          className="px-6 py-4 border border-sky-400/60 text-sky-300 text-xs tracking-[0.3em] rounded-xl hover:bg-sky-500 hover:text-white transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Anchor size={18} className="opacity-60 group-hover:opacity-100" />
            <span>BATTLESHIP</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('connect4')}
          className="px-6 py-4 border border-blue-400/60 text-blue-300 text-xs tracking-[0.3em] rounded-xl hover:bg-blue-600 hover:text-white transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <CircleDot size={18} className="opacity-60 group-hover:opacity-100" />
            <span>CONNECT 4</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('xo')}
          className="px-6 py-4 border border-rose-400/60 text-rose-300 text-xs tracking-[0.3em] rounded-xl hover:bg-rose-600 hover:text-white transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Hash size={18} className="opacity-60 group-hover:opacity-100" />
            <span>X &amp; O</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('minigolf')}
          className="px-6 py-4 border border-emerald-400/60 text-emerald-300 text-xs tracking-[0.3em] rounded-xl hover:bg-emerald-600 hover:text-white transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Flag size={18} className="opacity-60 group-hover:opacity-100" />
            <span>MINI GOLF</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('wordladder')}
          className="px-6 py-4 border border-amber-400/60 text-amber-300 text-xs tracking-[0.3em] rounded-xl hover:bg-amber-500 hover:text-black transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <ArrowUpDown size={18} className="opacity-60 group-hover:opacity-100" />
            <span>WORD LADDER</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('snakesladders')}
          className="px-6 py-4 border border-lime-400/60 text-lime-300 text-xs tracking-[0.3em] rounded-xl hover:bg-lime-500 hover:text-black transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <TrendingUp size={18} className="opacity-60 group-hover:opacity-100" />
            <span>SNAKES &amp; LADDERS</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('secretsanta')}
          className="px-6 py-4 border border-rose-400/60 text-rose-300 text-xs tracking-[0.3em] rounded-xl hover:bg-rose-500 hover:text-white transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Gift size={18} className="opacity-60 group-hover:opacity-100" />
            <span>SECRET SANTA</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
        <button
          onClick={() => setActiveGame('charades')}
          className="px-6 py-4 border border-fuchsia-400/60 text-fuchsia-300 text-xs tracking-[0.3em] rounded-xl hover:bg-fuchsia-500 hover:text-white transition-all duration-300 flex justify-between items-center group cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Clapperboard size={18} className="opacity-60 group-hover:opacity-100" />
            <span>CHARADES</span>
          </div>
          <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
        </button>
      </div>
      </div>
      </div>
    </div>
  );
}

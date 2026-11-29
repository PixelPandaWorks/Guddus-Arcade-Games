import React, { useState, useEffect, useCallback } from 'react';
import { auth, db } from '../firebase';
import { signInAnonymously, updateProfile, onAuthStateChanged, User } from 'firebase/auth';
import { doc, setDoc, onSnapshot, updateDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { Chess, Move } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { User as UserIcon, Play, Plus, Crown, Bot, Trophy, Check, Copy } from 'lucide-react';

interface ChessGameState {
  id?: string;
  status: 'waiting' | 'playing' | 'finished';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  fen: string;
  turn: 'w' | 'b';
  winnerId?: string | null;
  draw?: boolean;
  botLevel?: number; // 1-5
  createdAt?: any;
  updatedAt?: any;
}

export default function ChessGame({ initialJoinId }: { initialJoinId?: string | null }) {
  const [user, setUser] = useState<User | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [aliasSet, setAliasSet] = useState(false);
  const [game, setGame] = useState<ChessGameState | null>(null);
  const [gameId, setGameId] = useState<string | null>(initialJoinId || null);
  const [chess] = useState(new Chess());
  const [fen, setFen] = useState(chess.fen());
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [moveFrom, setMoveFrom] = useState<string | null>(null);
  const [optionSquares, setOptionSquares] = useState<Record<string, React.CSSProperties>>({});

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u?.displayName) {
        setUsernameInput(u.displayName);
        setAliasSet(true);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!gameId || !user || !aliasSet) return;
    const unsubscribe = onSnapshot(doc(db, 'chess_games', gameId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as ChessGameState;
        setGame({ id: docSnap.id, ...data });
        if (data.fen !== chess.fen()) {
          chess.load(data.fen);
          setFen(chess.fen());
        }
      } else {
        setGame(null);
        setGameId(null);
      }
    }, (err) => {
      setError(err.message);
    });
    return () => unsubscribe();
  }, [gameId, user, aliasSet, chess]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) {
      setError("Alias is required.");
      return;
    }
    setError(null);
    try {
      let authUser = auth.currentUser;
      if (!authUser) {
        const res = await signInAnonymously(auth);
        authUser = res.user;
      }
      await updateProfile(authUser, { displayName: usernameInput.trim().toUpperCase() });
      setUser(authUser);
      setAliasSet(true);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const createGame = async (botLvl?: number) => {
    if (!user) return;
    setError(null);
    try {
      let code = '';
      let exists = true;
      let docRef;
      while (exists) {
        code = Math.floor(100000 + Math.random() * 900000).toString();
        docRef = doc(db, 'chess_games', code);
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          exists = false;
        }
      }

      const playerNamesObj: Record<string, string> = { [user.uid]: user.displayName || 'PLAYER M' };
      const playerIds = [user.uid];
      
      let status: 'waiting' | 'playing' = 'waiting';
      
      if (botLvl) {
        playerIds.push('bot');
        playerNamesObj['bot'] = `BOT LVL ${botLvl}`;
        status = 'playing';
      }

      const newGame: Partial<ChessGameState> & { createdAt: any, updatedAt: any } = {
        status,
        hostId: user.uid,
        playerIds,
        playerNames: playerNamesObj,
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        turn: 'w',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      
      if (botLvl !== undefined) {
        newGame.botLevel = botLvl;
      }
      
      chess.reset();
      setFen(chess.fen());

      await setDoc(docRef!, newGame);
      setGameId(code);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const joinGame = async (code: string) => {
    if (!user) return;
    setError(null);
    try {
      const gameRef = doc(db, 'chess_games', code);
      const gameSnap = await getDoc(gameRef);
      if (!gameSnap.exists()) {
        setError("Network not found or closed.");
        return;
      }
      
      const data = gameSnap.data() as ChessGameState;
      if (data.playerIds.includes(user.uid)) {
        setGameId(code);
        return;
      }

      if (data.playerIds.length >= 2 || data.status !== 'waiting') {
        setError("Network is full or already active.");
        return;
      }

      await updateDoc(gameRef, {
        playerIds: [...data.playerIds, user.uid],
        [`playerNames.${user.uid}`]: user.displayName || 'PLAYER',
        status: 'playing',
        updatedAt: serverTimestamp()
      });
      setGameId(code);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const leaveGame = async () => {
    setGame(null);
    setGameId(null);
  };

  const makeRandomMove = () => {
    const possibleMoves = chess.moves();
    if (possibleMoves.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * possibleMoves.length);
    return possibleMoves[randomIndex];
  };

  // Simple min-max engine logic for levels
  const evaluateBoard = (c: Chess) => {
    let totalEvaluation = 0;
    const pieceValues: Record<string, number> = { p: 10, r: 50, n: 30, b: 30, q: 90, k: 900 };
    const board = c.board();
    for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
            const piece = board[i][j];
            if (piece) {
                totalEvaluation += pieceValues[piece.type] * (piece.color === 'w' ? 1 : -1);
            }
        }
    }
    return totalEvaluation;
  };

  const minimaxRoot = (depth: number, c: Chess, isMaximisingPlayer: boolean) => {
    const newGameMoves = c.moves();
    // Sort moves to optimize alpha-beta slightly, optionally
    newGameMoves.sort(() => 0.5 - Math.random()); 

    let bestMove = isMaximisingPlayer ? -9999 : 9999;
    let bestMoveFound: string | null = null;
    let fallbackMove = newGameMoves[0];

    for (let i = 0; i < newGameMoves.length; i++) {
        const newGameMove = newGameMoves[i];
        c.move(newGameMove);
        const value = minimax(depth - 1, c, -10000, 10000, !isMaximisingPlayer);
        c.undo();
        
        if (isMaximisingPlayer) {
            if (value >= bestMove) {
                bestMove = value;
                bestMoveFound = newGameMove;
            }
        } else {
            if (value <= bestMove) {
                bestMove = value;
                bestMoveFound = newGameMove;
            }
        }
    }
    return bestMoveFound || fallbackMove;
  };

  const minimax = (depth: number, c: Chess, alpha: number, beta: number, isMaximisingPlayer: boolean) => {
    if (depth === 0 || c.isGameOver()) {
        return evaluateBoard(c);
    }

    const newGameMoves = c.moves();

    if (isMaximisingPlayer) {
        let bestVal = -9999;
        for (let i = 0; i < newGameMoves.length; i++) {
            c.move(newGameMoves[i]);
            bestVal = Math.max(bestVal, minimax(depth - 1, c, alpha, beta, !isMaximisingPlayer));
            c.undo();
            alpha = Math.max(alpha, bestVal);
            if (beta <= alpha) {
                break;
            }
        }
        return bestVal;
    } else {
        let bestVal = 9999;
        for (let i = 0; i < newGameMoves.length; i++) {
            c.move(newGameMoves[i]);
            bestVal = Math.min(bestVal, minimax(depth - 1, c, alpha, beta, !isMaximisingPlayer));
            c.undo();
            beta = Math.min(beta, bestVal);
            if (beta <= alpha) {
                break;
            }
        }
        return bestVal;
    }
  };

  const makeBotMove = useCallback(() => {
    if (!game || game.status !== 'playing') return;
    setBotThinking(true);

    setTimeout(async () => {
      const level = game.botLevel || 1;
      let moveString: string | null = null;

      // depth by level
      const depths = [1, 2, 2, 3, 3];
      const depth = depths[level - 1] || 1;

      // Simple implementation: lower levels mostly random, higher levels deeper minimax
      if (level === 1) {
         moveString = makeRandomMove();
      } else {
         // Level 2 adds some randomness so it's not perfect
         if (level === 2 && Math.random() < 0.3) {
            moveString = makeRandomMove();
         } else {
            // Minimax. Black wants to MINIMIZE the score, White wants to MAXIMIZE
            const isMaximising = chess.turn() === 'w';
            moveString = minimaxRoot(depth, chess, isMaximising);
         }
      }

      if (moveString) {
         chess.move(moveString);
         setFen(chess.fen());
         
         const isGameOver = chess.isGameOver();
         const updates: Partial<ChessGameState> = {
            fen: chess.fen(),
            turn: chess.turn() === 'w' ? 'w' : 'b',
            updatedAt: serverTimestamp()
         };

         if (isGameOver) {
            updates.status = 'finished';
            if (chess.isDraw()) {
               updates.draw = true;
            } else {
               updates.winnerId = 'bot';
            }
         }

         try {
            await updateDoc(doc(db, 'chess_games', game.id!), updates);
         } catch(e) {}
      }
      setBotThinking(false);
    }, 500); // Small delay to feel natural
  }, [game, chess]);

  useEffect(() => {
    if (game?.status === 'playing' && game.playerIds.includes('bot')) {
      const isBotTurn = (game.playerIds[0] === 'bot' && game.turn === 'w') || (game.playerIds[1] === 'bot' && game.turn === 'b');
      if (isBotTurn && !botThinking && !chess.isGameOver()) {
         makeBotMove();
      }
    }
  }, [game?.status, game?.turn, game?.playerIds, botThinking, makeBotMove, chess]);

  const onDrop = (sourceSquare: string, targetSquare: string, piece: string) => {
    if (!game || game.status !== 'playing') return false;
    
    const myColor = game.playerIds[0] === user?.uid ? 'w' : 'b';
    if (game.turn !== myColor) return false;
    
    try {
      const move = chess.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: piece[1].toLowerCase() ?? 'q',
      });
      
      if (move === null) return false;
      
      setFen(chess.fen());
      setMoveFrom(null);
      setOptionSquares({});
      
      const isGameOver = chess.isGameOver();
      const updates: Partial<ChessGameState> = {
        fen: chess.fen(),
        turn: chess.turn() === 'w' ? 'w' : 'b',
        updatedAt: serverTimestamp()
      };

      if (isGameOver) {
        updates.status = 'finished';
        if (chess.isDraw()) {
          updates.draw = true;
        } else {
          updates.winnerId = user?.uid;
        }
      }

      updateDoc(doc(db, 'chess_games', game.id!), updates).catch(console.error);
      
      return true;
    } catch (e) {
      return false;
    }
  };

  function getMoveOptions(square: string) {
    const moves = chess.moves({
      square,
      verbose: true,
    }) as Move[];
    if (moves.length === 0) {
      setOptionSquares({});
      return;
    }

    const newSquares: Record<string, React.CSSProperties> = {};
    moves.map((move: Move) => {
      newSquares[move.to] = {
        background:
          chess.get(move.to as any) && chess.get(move.to as any).color !== chess.get(square as any).color
            ? 'radial-gradient(circle, rgba(0,0,0,.3) 85%, transparent 85%)'
            : 'radial-gradient(circle, rgba(0,0,0,.3) 25%, transparent 25%)',
        borderRadius: '50%',
      };
      return move;
    });
    newSquares[square] = {
      background: 'rgba(255, 255, 0, 0.4)',
    };
    setOptionSquares(newSquares);
  }

  const onSquareClick = (square: string) => {
    if (!game || game.status !== 'playing') return;
    const myColor = game.playerIds[0] === user?.uid ? 'w' : 'b';
    if (game.turn !== myColor) return;

    if (moveFrom === null) {
      const piece = chess.get(square as any);
      if (piece && piece.color === myColor) {
        setMoveFrom(square);
        getMoveOptions(square);
      }
      return;
    }

    // Try to make a move
    try {
      const move = chess.move({
        from: moveFrom,
        to: square,
        promotion: 'q',
      });

      if (move) {
        setFen(chess.fen());
        setMoveFrom(null);
        setOptionSquares({});
        
        const isGameOver = chess.isGameOver();
        const updates: Partial<ChessGameState> = {
          fen: chess.fen(),
          turn: chess.turn() === 'w' ? 'w' : 'b',
          updatedAt: serverTimestamp()
        };

        if (isGameOver) {
          updates.status = 'finished';
          if (chess.isDraw()) {
            updates.draw = true;
          } else {
            updates.winnerId = user?.uid;
          }
        }

        updateDoc(doc(db, 'chess_games', game.id!), updates).catch(console.error);
        return;
      }
    } catch (e) {
      // invalid move
    }

    // click on another piece to select it
    const piece = chess.get(square as any);
    if (piece && piece.color === myColor) {
      setMoveFrom(square);
      getMoveOptions(square);
    } else {
      setMoveFrom(null);
      setOptionSquares({});
    }
  };

  if (!user || !aliasSet) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 bg-[#0a0a0c] text-white">
        <h2 className="text-3xl font-light tracking-[0.3em] mb-2 text-center text-gray-200">GRANDMASTER</h2>
        <p className="text-gray-500 text-xs tracking-[0.2em] mb-12 uppercase text-center">Establish Connection</p>
        
        <div className="w-full max-w-sm">
          <form onSubmit={handleLogin} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <label className="text-xs text-gray-400 tracking-[0.1em] uppercase">Alias</label>
              <input 
                type="text" 
                value={usernameInput}
                onChange={e => setUsernameInput(e.target.value.toUpperCase())}
                className="bg-transparent border-b border-white/20 px-0 py-2 text-white focus:outline-none focus:border-gray-300 transition-colors placeholder:text-white/20 uppercase"
                placeholder="e.g. KASPAROV"
                maxLength={12}
                required
              />
            </div>
            {error && <p className="text-red-400 text-xs">{error}</p>}
            <button 
              type="submit"
              className="mt-4 bg-white text-black py-4 rounded font-bold tracking-[0.2em] uppercase hover:bg-gray-200 transition-colors flex items-center justify-center gap-2"
            >
              <UserIcon size={18} /> INITIALIZE
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="flex flex-col items-center justify-center h-full px-6 py-12 max-w-2xl mx-auto w-full bg-[#0a0a0c] text-white">
        <h2 className="text-3xl font-light tracking-[0.3em] mb-12 text-center">GRANDMASTER</h2>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full mb-8">
          <button 
            onClick={() => createGame()}
            className="flex flex-col items-center justify-center gap-4 p-8 border border-white/20 text-gray-300 font-medium tracking-[0.2em] rounded-xl hover:border-gray-300 hover:bg-white/5 transition-all w-full"
          >
            <Plus size={32} />
            <span className="text-xs text-center">HOST MULTIPLAYER</span>
          </button>

          <div className="flex flex-col gap-2 w-full p-6 border border-white/10 rounded-xl bg-black/40">
             <div className="text-[10px] tracking-[0.2em] text-white/40 mb-2 uppercase text-center">Join Network</div>
             <div className="flex w-full">
               <input 
                 id="chessJoinCode"
                 placeholder="CODE" 
                 maxLength={6}
                 className="w-full bg-white/5 border border-white/20 p-4 rounded-l-xl text-center text-white placeholder:text-white/30 tracking-[0.2em] font-mono font-bold text-xl uppercase focus:outline-none focus:border-gray-400"
                 onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                       joinGame(e.currentTarget.value.trim().toUpperCase());
                    }
                 }}
               />
               <button 
                  onClick={() => {
                    const el = document.getElementById('chessJoinCode') as HTMLInputElement;
                    joinGame(el.value.trim().toUpperCase());
                  }}
                  className="px-6 rounded-r-xl border-y border-r border-white/20 hover:border-gray-400 bg-white/5 flex items-center justify-center gap-2 text-gray-300"
               >
                  <Play size={20} />
               </button>
             </div>
             {error && <p className="text-red-400 text-xs mt-2 text-center">{error}</p>}
          </div>
        </div>

        <div className="w-full p-6 border border-white/10 rounded-xl bg-black/20 flex flex-col items-center">
            <div className="text-[10px] tracking-[0.2em] text-white/40 mb-4 uppercase text-center">Play vs Computer</div>
            <div className="flex flex-wrap justify-center gap-2">
                {[1, 2, 3, 4, 5].map((lvl) => (
                   <button 
                      key={lvl}
                      onClick={() => createGame(lvl)}
                      className="px-4 py-3 border border-white/10 rounded-lg hover:border-gray-400 hover:bg-white/5 transition-colors flex items-center gap-2"
                   >
                     <Bot size={16} className="text-gray-400" />
                     <span className="font-mono text-xs">LVL {lvl}</span>
                   </button>
                ))}
            </div>
        </div>
      </div>
    );
  }

  const isHost = game.hostId === user.uid;
  const myColor = isHost ? 'w' : 'b';
  const oppId = game.playerIds.find(id => id !== user.uid);
  const oppName = oppId ? game.playerNames[oppId] : 'WAITING...';

  return (
    <div className="flex flex-col items-center h-full px-4 py-8 max-w-4xl mx-auto w-full bg-[#0a0a0c] text-white overflow-hidden">
      
      {/* Header */}
      <div className="w-full flex items-center justify-between mb-8 pb-4 border-b border-white/10">
         <div className="flex flex-col">
            <h2 className="text-xl font-light tracking-[0.3em]">GRANDMASTER</h2>
            {game.status === 'waiting' && <span className="text-yellow-500/70 text-[10px] tracking-widest uppercase">Waiting for Opponent</span>}
         </div>
         <div className="flex items-center gap-4">
             {game.status === 'waiting' && (
                <div 
                   className="bg-black/50 border border-white/20 px-4 py-2 rounded flex items-center gap-3 cursor-pointer hover:bg-white/10 transition-colors"
                   onClick={() => {
                        navigator.clipboard.writeText(game.id!);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                   }}
                >
                    <span className="font-mono text-lg text-gray-200 tracking-wider font-bold">{game.id}</span>
                    {copiedLink ? <Check size={14} className="text-green-400" /> : <Copy size={14} className="text-white/50" />}
                </div>
             )}
             <button 
               onClick={leaveGame}
               className="text-white/40 hover:text-white text-[10px] tracking-[0.2em] uppercase transition-colors"
             >
               Leave
             </button>
         </div>
      </div>

      <div className="flex flex-col lg:flex-row items-center gap-8 w-full max-h-full">
          {/* Player Info (Opponent) */}
          <div className="flex lg:flex-col justify-between lg:justify-start w-full lg:w-48 gap-4 flex-shrink-0">
             <div className="flex items-center gap-3 bg-white/5 p-4 rounded-xl border border-white/10">
                 <div className={`w-3 h-3 rounded-full ${game.turn !== myColor && game.status === 'playing' ? 'bg-green-500 shadow-[0_0_8px_#22c55e]' : 'bg-white/20'}`} />
                 <div className="flex flex-col">
                    <span className="text-[10px] text-white/50 tracking-wider">OPPONENT</span>
                    <span className="text-sm font-bold tracking-widest uppercase truncate max-w-[100px]">{oppName}</span>
                 </div>
             </div>
             
             {/* Player Info (You) */}
             <div className="flex items-center gap-3 bg-white/5 p-4 rounded-xl border border-white/10">
                 <div className={`w-3 h-3 rounded-full ${game.turn === myColor && game.status === 'playing' ? 'bg-green-500 shadow-[0_0_8px_#22c55e]' : 'bg-white/20'}`} />
                 <div className="flex flex-col">
                    <span className="text-[10px] text-white/50 tracking-wider">YOU</span>
                    <span className="text-sm font-bold tracking-widest uppercase truncate max-w-[100px]">{user.displayName}</span>
                 </div>
             </div>
          </div>

          {/* Board */}
          <div className="w-full max-w-[min(100vw-32px,60vh,500px)] aspect-square flex-shrink-0 relative">
             <div className="absolute inset-0 rounded-sm ring-4 ring-white/5 bg-white/5 pointer-events-none z-10" />
             <Chessboard 
                position={fen} 
                onPieceDrop={onDrop}
                onSquareClick={onSquareClick}
                customSquareStyles={optionSquares}
                boardOrientation={myColor === 'w' ? 'white' : 'black'}
                customDarkSquareStyle={{ backgroundColor: '#4b5563' }}
                customLightSquareStyle={{ backgroundColor: '#e5e7eb' }}
                animationDuration={300}
                arePiecesDraggable={game.status === 'playing' && game.turn === myColor}
             />
             
             {game.status === 'finished' && (
                 <div className="absolute inset-0 z-20 bg-black/80 flex flex-col items-center justify-center backdrop-blur-sm rounded-sm scale-105">
                     {game.draw ? (
                         <>
                             <div className="text-2xl font-light tracking-[0.4em] mb-2 text-white">DRAW</div>
                             <p className="text-white/50 text-[10px] tracking-widest uppercase">Stalemate</p>
                         </>
                     ) : (
                         <>
                             <Trophy size={48} className={`mb-4 ${game.winnerId === user.uid ? 'text-yellow-500' : 'text-red-500'}`} />
                             <div className="text-2xl font-light tracking-[0.4em] mb-2">
                                {game.winnerId === user.uid ? 'VICTORY' : 'DEFEAT'}
                             </div>
                             <p className="text-white/50 text-[10px] tracking-widest uppercase">
                                Checkmate
                             </p>
                         </>
                     )}
                 </div>
             )}
          </div>
      </div>

    </div>
  );
}
